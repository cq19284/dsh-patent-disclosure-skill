import assert from 'node:assert/strict';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  apply,
  BUNDLED_SKILL_RANK,
  createProvider,
  parseFrontmatter,
  PROVIDER_NAME,
  SKILL_DIR,
  SKILL_FILE,
} from '../lib/index.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

function packagePath(...parts) {
  return join(ROOT, ...parts);
}

const SUB_SKILLS = [
  'patent-disclosure',
  'patent-layout',
  'patent-application',
  'patent-docket',
  'patent-distill',
  'patent-search',
  'patent-reader',
  'patent-chart',
  'patent-map',
  'patent-oa',
  'patent-exam-policy',
];

test('parseFrontmatter reads the scalar fields used by the upstream skill', () => {
  const { attrs, body } = parseFrontmatter(
    '\uFEFF---\r\n'
      + 'name: "demo-skill"\r\n'
      + 'description: "A demo: with punctuation and 中文."\r\n'
      + 'version: "1.2.3"\r\n'
      + 'user-invocable: false\r\n'
      + 'disable-model-invocation: true\r\n'
      + '---\r\n'
      + '\r\n'
      + '# Body\r\n',
  );

  assert.equal(attrs.name, 'demo-skill');
  assert.equal(attrs.description, 'A demo: with punctuation and 中文.');
  assert.equal(attrs.version, '1.2.3');
  assert.equal(attrs['user-invocable'], 'false');
  assert.equal(attrs['disable-model-invocation'], 'true');
  assert.equal(body, '\r\n# Body\r\n');
});

test('parseFrontmatter tolerates a missing block and single-quoted scalars', () => {
  assert.deepEqual(parseFrontmatter('# No frontmatter'), {
    attrs: {},
    body: '# No frontmatter',
  });

  const { attrs } = parseFrontmatter("---\nname: 'demo'\ndescription: 'It''s fine'\n---\nBody");
  assert.equal(attrs.name, 'demo');
  assert.equal(attrs.description, "It's fine");
});

test('provider lists the vendored patent-disclosure-skill candidate', async () => {
  const provider = createProvider();
  assert.equal(provider.name, PROVIDER_NAME);

  const listed = await provider.list({});
  assert.equal(listed.length, 1);
  const candidate = listed[0];

  assert.equal(candidate.name, 'patent-disclosure-skill');
  assert.equal(candidate.provider, PROVIDER_NAME);
  assert.equal(candidate.source, 'bundled');
  assert.equal(candidate.rank, BUNDLED_SKILL_RANK);
  assert.equal(candidate.path, SKILL_FILE);
  assert.deepEqual(candidate.resourceBase, { kind: 'directory', path: SKILL_DIR });
  assert.deepEqual(candidate.invocation, { modelInvocable: true, userInvocable: true });
  assert.match(candidate.description, /China patents/);
  assert.equal(candidate.metadata?.version, '5.7.0');
  assert.ok(statSync(candidate.path).isFile());
});

test('provider loads the full instruction body and preserves its base directory', async () => {
  const provider = createProvider();
  const [candidate] = await provider.list({});
  const definition = await provider.get(candidate, {});

  assert.ok(definition);
  assert.equal(definition.name, 'patent-disclosure-skill');
  assert.match(definition.content, /^# 中国专利技能/);
  assert.match(definition.content, /skills\/patent-layout\/SKILL\.md/);
  assert.doesNotMatch(definition.content, /^---/);
  assert.equal(definition.resourceBase.kind, 'directory');
  assert.equal(definition.resourceBase.path, SKILL_DIR);

  for (const sub of SUB_SKILLS) {
    const entry = join(SKILL_DIR, 'skills', sub, 'SKILL.md');
    assert.ok(existsSync(entry), `missing sub-skill ${entry}`);
    assert.ok(definition.content.includes(`skills/${sub}/SKILL.md`), `root body does not route to ${sub}`);
  }
});

test('provider does not answer after its lookup signal is aborted', async () => {
  const provider = createProvider();
  const [candidate] = await provider.list({});
  const aborted = AbortSignal.abort();

  assert.deepEqual(await provider.list({ signal: aborted }), []);
  assert.equal(await provider.get(candidate, { signal: aborted }), undefined);
});

test('provider refuses candidates it did not issue or candidates that went stale', async () => {
  const warnings = [];
  const provider = createProvider((message) => warnings.push(message));
  const [candidate] = await provider.list({});

  assert.equal(await provider.get({ ...candidate, provider: 'someone-else' }, {}), undefined);
  assert.equal(await provider.get({ ...candidate, locator: 'other/SKILL.md' }, {}), undefined);
  assert.match(warnings.join('\n'), /outside/);

  warnings.length = 0;
  assert.equal(await provider.get({ ...candidate, name: 'renamed-skill' }, {}), undefined);
  assert.match(warnings.join('\n'), /stale candidate/);
});

test('provider reports missing or malformed bundled skills as warnings', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-patent-skill-'));
  try {
    const warnings = [];
    const missing = createProvider((message) => warnings.push(message), { skillDir: dir });
    assert.deepEqual(await missing.list({}), []);
    assert.equal(await missing.get({ provider: PROVIDER_NAME, locator: join(dir, 'SKILL.md') }, {}), undefined);
    assert.match(warnings.join('\n'), /cannot read/);

    writeFileSync(join(dir, 'SKILL.md'), '---\nname: "Not Kebab Case"\ndescription: "x"\n---\n# Body\n', 'utf8');
    warnings.length = 0;
    const badName = createProvider((message) => warnings.push(message), { skillDir: dir });
    assert.deepEqual(await badName.list({}), []);
    assert.match(warnings.join('\n'), /kebab-case/);

    writeFileSync(join(dir, 'SKILL.md'), '---\nname: "fixture-skill"\ndescription: ""\n---\n# Body\n', 'utf8');
    warnings.length = 0;
    const noDescription = createProvider((message) => warnings.push(message), { skillDir: dir });
    assert.deepEqual(await noDescription.list({}), []);
    assert.match(warnings.join('\n'), /description is required/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('provider respects invocation flags and re-reads SKILL.md on each lookup', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-patent-skill-'));
  try {
    const file = join(dir, 'SKILL.md');
    writeFileSync(
      file,
      '---\nname: "fixture-skill"\ndescription: "First"\nuser-invocable: false\ndisable-model-invocation: true\n---\n# First\n',
      'utf8',
    );
    const provider = createProvider(undefined, { skillDir: dir });
    const [first] = await provider.list({});
    assert.deepEqual(first.invocation, { modelInvocable: false, userInvocable: false });
    assert.equal((await provider.get(first, {})).content, '# First\n');

    writeFileSync(
      file,
      '---\nname: "fixture-skill"\ndescription: "Second"\nuser-invocable: true\n---\n# Second\n',
      'utf8',
    );
    const [second] = await provider.list({});
    assert.equal(second.description, 'Second');
    assert.deepEqual(second.invocation, { modelInvocable: true, userInvocable: true });
    assert.equal((await provider.get(first, {})).content, '# Second\n');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('apply registers one provider once the skills service is injected', async () => {
  let injectedWith;
  let providerFactory;
  const ctx = {
    inject(deps, callback) {
      injectedWith = deps;
      callback({
        skills: {
          registerProvider(create) {
            providerFactory = create;
          },
        },
      });
    },
  };

  apply(ctx);
  assert.deepEqual(injectedWith, ['skills']);
  assert.equal(typeof providerFactory, 'function');

  const provider = providerFactory({
    signal: new AbortController().signal,
    invalidate() {},
  });
  const [candidate] = await provider.list({});
  assert.equal(candidate.name, 'patent-disclosure-skill');
  assert.equal((await provider.get(candidate, {})).name, 'patent-disclosure-skill');
});

test('UPSTREAM.json and package metadata describe the actual vendored snapshot', () => {
  const upstream = JSON.parse(readFileSync(packagePath('UPSTREAM.json'), 'utf8'));
  const manifest = JSON.parse(readFileSync(packagePath('package.json'), 'utf8'));
  const pkg = readFileSync(packagePath('package.json'), 'utf8');
  const vendorRoot = SKILL_DIR;
  const { attrs } = parseFrontmatter(readFileSync(SKILL_FILE, 'utf8'));

  assert.equal(upstream.repository, 'https://github.com/handsomestWei/patent-disclosure-skill');
  assert.equal(upstream.commit, 'ac443e771652cf9ba986a7bf731e01f73d397cfe');
  assert.match(upstream.upstreamCommittedAt, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(upstream.skillVersion, attrs.version);
  assert.equal(attrs.name, 'patent-disclosure-skill');
  assert.ok(existsSync(join(vendorRoot, 'LICENSE')));
  assert.match(readFileSync(join(vendorRoot, 'LICENSE'), 'utf8'), /MIT License/);
  assert.match(readFileSync(join(vendorRoot, 'LICENSE'), 'utf8'), /handsomestWei/);

  assert.equal(manifest.name, 'dsh-patent-disclosure-skill');
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  assert.equal(manifest.type, 'module');
  assert.equal(manifest.main, 'lib/index.js');
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml');
  assert.equal(manifest.exports['.'], './lib/index.js');
  assert.equal(manifest.exports['./icon'], './icon.svg');
  assert.equal(manifest.exports['./locale/*.json'], './locale/*.json');
  assert.equal(manifest.exports['./package.json'], './package.json');
  assert.match(manifest.engines.dsh, /^\^0\.4\.0-rc\.2$/);
  assert.ok(Number(manifest.engines.node.match(/\d+/)?.[0]) >= 20);
  assert.equal(manifest.dependencies, undefined);
  assert.equal(manifest.optionalDependencies, undefined);
  assert.equal(manifest.peerDependencies, undefined);
  assert.doesNotMatch(pkg, /"(preinstall|install|postinstall|prepare|prepack|postpack)"/);

  const patch = readFileSync(packagePath('cordis.patch.yml'), 'utf8');
  assert.match(patch, /id:\s*dsh-patent-disclosure-skill/);
  assert.match(patch, /name:\s*dsh-patent-disclosure-skill/);
  assert.doesNotMatch(patch, /^\/\/|^#.*insert.*disabled/mi);
});

test('ids and resource paths match what the package manifest advertises', () => {
  const manifest = JSON.parse(readFileSync(packagePath('package.json'), 'utf8'));
  for (const file of [
    'lib/index.js',
    'cordis.patch.yml',
    'icon.svg',
    'README.md',
    'README.zh.md',
    'MAINTAINING.md',
    'CHANGELOG.md',
    'LICENSE',
    'NOTICE.md',
    'UPSTREAM.json',
    'docs/DETAIL.md',
    'docs/DETAIL.zh.md',
    'docs/preview.svg',
  ]) {
    assert.ok(existsSync(packagePath(...file.split('/'))), `missing ${file}`);
  }
  assert.ok(Array.isArray(manifest.files));
  for (const entry of ['lib', 'vendor/patent-disclosure-skill', 'docs', 'icon.svg', 'cordis.patch.yml']) {
    assert.ok(manifest.files.includes(entry), `manifest files is missing ${entry}`);
  }
});

test('English and Chinese metadata point at valid localized detail documents', () => {
  for (const locale of ['en', 'zh']) {
    const meta = JSON.parse(readFileSync(packagePath('locale', `${locale}.json`), 'utf8')).meta;
    assert.equal(typeof meta.title, 'string');
    assert.ok(meta.title.length > 0);
    assert.equal(typeof meta.description, 'string');
    assert.ok(meta.description.length > 60);
    assert.equal(meta.detail, locale === 'en' ? 'docs/DETAIL.md' : 'docs/DETAIL.zh.md');

    const detail = readFileSync(packagePath(...meta.detail.split('/')), 'utf8');
    const imageLines = detail.split(/\r?\n/).filter((line) => line.trim() !== '');
    assert.equal(imageLines.length, 1, `${meta.detail} must contain only one image line`);
    const image = /^!\[([^\]]+)\]\(([^)]+)\)$/.exec(imageLines[0]);
    assert.ok(image, `${meta.detail} is not a Markdown image`);
    assert.ok(image[1].length > 10, 'feature image needs meaningful alt text');
    assert.equal(image[2], 'preview.svg');
    assert.ok(existsSync(packagePath('docs', image[2])));
  }
});

test('icon and feature illustration are self-contained SVGs within size limits', () => {
  const iconPath = packagePath('icon.svg');
  const icon = readFileSync(iconPath, 'utf8');
  assert.ok(statSync(iconPath).size <= 256 * 1024);
  assert.match(icon, /^<svg\b/);
  assert.match(icon, /width="36" height="36" viewBox="0 0 36 36"/);
  assert.doesNotMatch(icon, /<script\b|<style\b|<image\b|<foreignObject\b|\son[a-z]+\s*=/i);
  assert.doesNotMatch(icon, /<text\b|href=|<a\b/i);

  const previewPath = packagePath('docs', 'preview.svg');
  const preview = readFileSync(previewPath, 'utf8');
  assert.ok(statSync(previewPath).size <= 5 * 1024 * 1024);
  assert.match(preview, /^<svg\b/);
  assert.match(preview, /width="640" height="360" viewBox="0 0 640 360"/);
  assert.doesNotMatch(preview, /<script\b|<style\b|<image\b|<foreignObject\b|\son[a-z]+\s*=/i);
  assert.doesNotMatch(preview, /<text\b|href=|<a\b/i);

  assert.ok(existsSync(packagePath('docs', 'preview.svg')));
});

test('the plugin carries no accidental credentials or generated outputs', () => {
  for (const relative of [
    '.env',
    'outputs',
    'node_modules',
    'vendor/patent-disclosure-skill/.env',
  ]) {
    assert.equal(existsSync(packagePath(...relative.split('/'))), false, `unexpected ${relative}`);
  }
  assert.match(readFileSync(packagePath('.gitignore'), 'utf8'), /outputs\//);
});
