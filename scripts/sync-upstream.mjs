#!/usr/bin/env node
/**
 * Refresh vendor/patent-disclosure-skill from a pinned upstream commit.
 *
 * Usage:
 *   npm run sync:upstream                 # resolve upstream main, download, replace vendor
 *   npm run sync:upstream -- --dry-run    # print the resolved commit and exit
 *   npm run sync:upstream -- --ref v5.7.0 # sync a tag or branch
 *
 * GitHub's commit API resolves the ref to a full SHA first; the tarball is
 * then fetched by SHA, so the recorded provenance cannot drift mid-download.
 * The script uses only Node built-ins plus the `tar` executable.
 */

import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REPO = 'handsomestWei/patent-disclosure-skill';
const TARGET = join(ROOT, 'vendor', 'patent-disclosure-skill');
const PROVENANCE = join(ROOT, 'UPSTREAM.json');

function usage() {
  console.log(`Usage: npm run sync:upstream -- [--ref <branch-or-tag>] [--dry-run]

  --ref <ref>   Upstream branch, tag, or commit (default: main)
  --dry-run     Resolve and print provenance without changing files
  --help        Show this help`);
}

function parseArgs(argv) {
  let ref = 'main';
  let dryRun = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      usage();
      process.exit(0);
    } else if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--ref') {
      ref = argv[++i];
      if (!ref) throw new Error('--ref requires a value');
    } else if (arg.startsWith('--ref=')) {
      ref = arg.slice('--ref='.length);
      if (!ref) throw new Error('--ref requires a value');
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return { ref, dryRun };
}

function headers() {
  /** @type {Record<string, string>} */
  const value = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'dsh-patent-disclosure-skill-sync',
  };
  if (process.env.GITHUB_TOKEN) value.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  return value;
}

async function getJson(url) {
  const response = await fetch(url, { headers: headers() });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`GET ${url} failed (${response.status}): ${body.slice(0, 400)}`);
  }
  return response.json();
}

function skillVersionOf(skillText) {
  const match = /^version:\s*["']?([^"'\r\n]+)["']?\s*$/m.exec(skillText);
  if (!match) throw new Error('Bundled SKILL.md has no top-level version field');
  return match[1].trim();
}

function validateExtracted(dir) {
  const required = [
    'SKILL.md',
    'LICENSE',
    'skills/patent-disclosure/SKILL.md',
    'skills/patent-application/SKILL.md',
    'skills/patent-layout/SKILL.md',
  ];
  for (const relative of required) {
    if (!existsSync(join(dir, ...relative.split('/')))) {
      throw new Error(`Upstream archive is missing ${relative}`);
    }
  }
}

async function main() {
  const { ref, dryRun } = parseArgs(process.argv.slice(2));

  const commit = await getJson(`https://api.github.com/repos/${REPO}/commits/${encodeURIComponent(ref)}`);
  const sha = commit?.sha;
  if (typeof sha !== 'string' || !/^[0-9a-f]{40}$/.test(sha)) {
    throw new Error(`Could not resolve ${ref} to a commit SHA`);
  }
  const committedAt = commit?.commit?.committer?.date ?? commit?.commit?.author?.date ?? null;

  console.log(`Upstream: https://github.com/${REPO}`);
  console.log(`Ref:      ${ref}`);
  console.log(`Commit:   ${sha}`);
  if (committedAt) console.log(`Date:     ${committedAt}`);

  if (dryRun) {
    console.log('Dry run: no files changed.');
    return;
  }

  const temp = mkdtempSync(join(tmpdir(), 'dsh-patent-sync-'));
  const previous = join(ROOT, 'vendor', '.patent-disclosure-skill.previous');
  try {
    const archive = join(temp, 'upstream.tar.gz');
    const response = await fetch(`https://codeload.github.com/${REPO}/tar.gz/${sha}`, {
      headers: { 'User-Agent': 'dsh-patent-disclosure-skill-sync' },
    });
    if (!response.ok) {
      throw new Error(`Tarball download failed (${response.status})`);
    }
    writeFileSync(archive, Buffer.from(await response.arrayBuffer()));

    const extract = join(temp, 'extract');
    mkdirSync(extract);
    const tar = spawnSync('tar', ['-xzf', archive, '-C', extract], { stdio: 'inherit', encoding: 'utf8' });
    if (tar.error) throw new Error(`Could not run tar: ${tar.error.message}`);
    if (tar.status !== 0) throw new Error(`tar exited with status ${tar.status}`);

    const entries = readdirSync(extract, { withFileTypes: true }).filter((entry) => entry.isDirectory());
    if (entries.length !== 1) throw new Error(`Expected one top-level directory in archive, found ${entries.length}`);

    const source = join(extract, entries[0].name);
    validateExtracted(source);

    const skillText = readFileSync(join(source, 'SKILL.md'), 'utf8');
    const skillVersion = skillVersionOf(skillText);

    // Swap the vendor directory only after the download and validation succeed.
    rmSync(previous, { recursive: true, force: true });
    if (existsSync(TARGET)) renameSync(TARGET, previous);
    try {
      cpSync(source, TARGET, { recursive: true });
    } catch (error) {
      rmSync(TARGET, { recursive: true, force: true });
      if (existsSync(previous)) renameSync(previous, TARGET);
      throw error;
    }
    rmSync(previous, { recursive: true, force: true });

    const provenance = {
      repository: `https://github.com/${REPO}`,
      ref,
      commit: sha,
      skillVersion,
      upstreamCommittedAt: committedAt,
    };
    const tempJson = join(ROOT, 'UPSTREAM.json.tmp');
    writeFileSync(tempJson, `${JSON.stringify(provenance, null, 2)}\n`, 'utf8');
    renameSync(tempJson, PROVENANCE);

    console.log(`Synced skill ${skillVersion} to vendor/patent-disclosure-skill`);
    console.log('Next: review git diff, run `npm test`, bump the plugin version if needed, and update CHANGELOG.md.');
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(`sync-upstream failed: ${error.message}`);
  process.exitCode = 1;
});
