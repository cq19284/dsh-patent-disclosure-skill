/**
 * dsh-patent-disclosure-skill — mount the bundled patent skill in DSH.
 *
 * The upstream skill is kept verbatim under vendor/patent-disclosure-skill.
 * This plugin registers one provider on `ctx.skills`, so installing the
 * package is enough: no copy into ~/.dsh/skills or a profile directory is
 * needed. SKILL.md is re-read on each lookup, which keeps local development
 * edits visible without restarting DSH.
 *
 * The provider contract is a plain object and uses only Node built-ins, so
 * this package has no runtime dependencies and no install scripts.
 *
 * @module dsh-patent-disclosure-skill
 */

import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Provider name registered on `ctx.skills`. */
export const PROVIDER_NAME = 'dsh-patent-disclosure-skill';

/** Precedence rank for the packaged candidate (the same tier as bundled skills). */
export const BUNDLED_SKILL_RANK = 600;

const PACKAGE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Root of the verbatim upstream skill bundled in this package. */
export const SKILL_DIR = join(PACKAGE_ROOT, 'vendor', 'patent-disclosure-skill');

/** Instruction file of the bundled skill. */
export const SKILL_FILE = join(SKILL_DIR, 'SKILL.md');

/** Public skill-name grammar: lowercase kebab-case. */
const SKILL_NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const FRONTMATTER_RE = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;
const KEY_RE = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/;

/**
 * Decode one scalar from the small YAML frontmatter subset used by SKILL.md.
 * @param {string} raw - text after the key's colon.
 * @returns {string} decoded scalar.
 */
function parseScalar(raw) {
  const value = raw.trim();
  if (!value) return '';

  if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
    try {
      return JSON.parse(value);
    } catch {
      // Fall through to a conservative unquote rather than rejecting the skill.
      return value.slice(1, -1);
    }
  }

  if (value.startsWith("'") && value.endsWith("'") && value.length >= 2) {
    return value.slice(1, -1).replace(/''/g, "'");
  }

  // A comment only starts after whitespace, so URLs and hashes stay intact.
  return value.replace(/\s+#.*$/, '');
}

/**
 * Parse the top-level scalar fields of a SKILL.md frontmatter block.
 * The upstream frontmatter is single-line `key: value`; block scalars and
 * nested objects are intentionally not interpreted. Tests exercise the
 * fields this provider consumes.
 * @param {string} text - raw file contents.
 * @returns {{ attrs: Record<string, string>, body: string }} parsed parts.
 */
export function parseFrontmatter(text) {
  const clean = String(text).replace(/^\uFEFF/, '');
  const match = FRONTMATTER_RE.exec(clean);
  if (!match) return { attrs: {}, body: clean };

  /** @type {Record<string, string>} */
  const attrs = {};
  for (const line of match[1].split(/\r?\n/)) {
    const pair = KEY_RE.exec(line);
    if (!pair) continue;
    attrs[pair[1]] = parseScalar(pair[2]);
  }
  return { attrs, body: clean.slice(match[0].length) };
}

/**
 * Read and validate the bundled skill from disk.
 * @param {(message: string) => void} warn - warning sink.
 * @param {string} skillDir - directory containing SKILL.md.
 * @returns {{ candidate: object, content: string } | undefined} fresh candidate.
 */
function readSkill(warn, skillDir) {
  const skillFile = join(skillDir, 'SKILL.md');
  let text;
  try {
    text = readFileSync(skillFile, 'utf8');
  } catch (error) {
    warn(`cannot read ${skillFile}: ${error.message}`);
    return undefined;
  }

  const { attrs, body } = parseFrontmatter(text);
  const name = String(attrs.name || '').trim();
  if (!SKILL_NAME_RE.test(name)) {
    warn(`skipping bundled skill: name must be kebab-case, got ${JSON.stringify(attrs.name)}`);
    return undefined;
  }

  const description = String(attrs.description || '').trim();
  if (!description) {
    warn(`skipping ${name}: description is required`);
    return undefined;
  }

  const content = body.replace(/^\s*\n/, '');
  if (!content.trim()) {
    warn(`skipping ${name}: instruction body is empty`);
    return undefined;
  }

  const candidate = {
    name,
    description,
    invocation: {
      modelInvocable: attrs['disable-model-invocation'] !== 'true',
      userInvocable: attrs['user-invocable'] !== 'false',
    },
    source: 'bundled',
    provider: PROVIDER_NAME,
    path: skillFile,
    resourceBase: { kind: 'directory', path: skillDir },
    rank: BUNDLED_SKILL_RANK,
    locator: skillFile,
    ...(attrs.version ? { metadata: { version: attrs.version } } : {}),
  };

  return { candidate, content };
}

/**
 * Create the skill provider registered on `ctx.skills`.
 * The skill is read on every lookup so edits to SKILL.md show up without a
 * restart, matching the behavior of local filesystem providers.
 * @param {(message: string) => void} [warn] - warning sink.
 * @param {{ skillDir?: string }} [options] - test seam for an alternate skill root.
 * @returns {{ name: string, list: Function, get: Function }} provider.
 */
export function createProvider(warn = () => {}, options = {}) {
  const skillDir = resolve(options.skillDir ?? SKILL_DIR);
  const skillFile = join(skillDir, 'SKILL.md');

  return {
    name: PROVIDER_NAME,

    /**
     * List the single bundled skill.
     * @param {{ signal?: AbortSignal }} [lookup] - lookup options.
     * @returns {Promise<object[]>} zero or one candidate.
     */
    async list(lookup = {}) {
      if (lookup?.signal?.aborted) return [];
      const fresh = readSkill(warn, skillDir);
      return fresh ? [fresh.candidate] : [];
    },

    /**
     * Load the complete instruction body for a candidate from this provider.
     * @param {object} candidate - candidate previously returned by list().
     * @param {{ signal?: AbortSignal }} [lookup] - lookup options.
     * @returns {Promise<object | undefined>} full definition, or undefined.
     */
    async get(candidate, lookup = {}) {
      if (lookup?.signal?.aborted) return undefined;
      if (!candidate || candidate.provider !== PROVIDER_NAME) return undefined;
      if (candidate.locator !== skillFile) {
        warn(`refusing to load a candidate outside ${skillFile}`);
        return undefined;
      }

      const fresh = readSkill(warn, skillDir);
      if (!fresh || fresh.candidate.name !== candidate.name) {
        if (fresh) warn(`skipping stale candidate for ${candidate.name}; current skill is ${fresh.candidate.name}`);
        return undefined;
      }

      return { ...fresh.candidate, content: fresh.content };
    },
  };
}

/**
 * Build a warning sink that prefers the Cordis logger and falls back to stderr.
 * @param {object} ctx - Cordis context.
 * @returns {(message: string) => void} warning sink.
 */
function createWarn(ctx) {
  return (message) => {
    try {
      const logger = typeof ctx?.logger === 'function' ? ctx.logger(PROVIDER_NAME) : ctx?.logger;
      if (logger && typeof logger.warn === 'function') {
        logger.warn(message);
        return;
      }
    } catch {
      /* fall through to the console */
    }
    try {
      console.warn(`[${PROVIDER_NAME}] ${message}`);
    } catch {
      /* nothing left to report to */
    }
  };
}

/**
 * Register the bundled skill provider once the skills service is available.
 * @param {object} ctx - Cordis context.
 */
export function apply(ctx) {
  const warn = createWarn(ctx);
  ctx.inject(['skills'], (skillCtx) => {
    skillCtx.skills.registerProvider(() => createProvider(warn));
  });
}
