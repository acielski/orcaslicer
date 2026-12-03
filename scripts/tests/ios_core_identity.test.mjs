// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, chmodSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { fingerprint, assertCompatible, verifyArtifact } from '../ios_core_identity.mjs';

const script = fileURLToPath(new URL('../ios_core_identity.mjs', import.meta.url));

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'orca-core-identity-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('init', '-q');
  git('config', 'user.name', 'Core identity regression test');
  git('config', 'user.email', 'test@example.invalid');
  const write = (path, data) => {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), data);
  };
  const commit = () => {
    git('add', '.');
    git('commit', '-qm', 'test: source input change');
    return git('rev-parse', 'HEAD');
  };
  write('CMakeLists.txt', 'project(core)\n');
  write('src/mobile/core/engine.cpp', 'int engine = 1;\n');
  write('deps/dependency.cmake', '# dependency\n');
  write('scripts/build_ios_core.sh', '#!/bin/bash\n');
  return { cwd, git, write, commit, base: commit() };
}

test('reuses a core across app, profile and documentation commits', (t) => {
  const { cwd, write, commit, base } = fixture(t);
  const original = fingerprint(base, { cwd });
  write('mobile/apps/orca/app.ts', 'export const app = 1;\n');
  write('resources/profiles/Snapmaker.json', '{}\n');
  write('docs/mobile/build.md', 'Install instructions\n');
  commit();
  assert.match(original, /^[a-f0-9]{64}$/);
  assert.equal(fingerprint('HEAD', { cwd }), original);
  assert.equal(assertCompatible(base, { cwd }), original);
  // CLI also works from an arbitrary checkout and reports the identical hash.
  assert.equal(execFileSync(process.execPath, [script, 'fingerprint'], { cwd, encoding: 'utf8' }).trim(), original);
  assert.equal(execFileSync(process.execPath, [script, 'assert-compatible', base], { cwd, encoding: 'utf8' }).trim(), original);
});

for (const path of [
  'src/mobile/core/engine.cpp',
  'src/mobile/core/new header.hpp',
  'deps/dependency.cmake',
  'deps_src/library/new.cpp',
  'cmake/toolchain.cmake',
  'CMakeLists.txt',
  'version.inc',
  'scripts/build_ios_core.sh',
  '.github/workflows/build_ios.yml',
  '.gitmodules',
  'scripts/ios_core_identity.mjs',
]) {
  test(`rejects stale artifacts after changing ${path}`, (t) => {
    const { cwd, write, commit, base } = fixture(t);
    write(path, 'changed core input\n');
    commit();
    assert.notEqual(fingerprint(base, { cwd }), fingerprint('HEAD', { cwd }));
    assert.throws(() => assertCompatible(base, { cwd }), /rebuild the iOS core/);
  });
}

test('detects removed source and executable mode changes', (t) => {
  const { cwd, git, commit, base } = fixture(t);
  chmodSync(join(cwd, 'scripts/build_ios_core.sh'), 0o755);
  commit();
  assert.throws(() => assertCompatible(base, { cwd }), /differ/);
  const withMode = git('rev-parse', 'HEAD');
  git('rm', 'src/mobile/core/engine.cpp');
  commit();
  assert.throws(() => assertCompatible(withMode, { cwd }), /differ/);
});

test('rejects invalid refs and reports CLI failures', (t) => {
  const { cwd } = fixture(t);
  assert.throws(() => fingerprint('not-a-ref', { cwd }), /Cannot resolve/);
  assert.throws(() => fingerprint('--help', { cwd }), /Expected a commit/);
  assert.throws(() => assertCompatible(undefined, { cwd }), /Expected the core artifact/);
  for (const args of [[], ['assert-compatible'], ['fingerprint', '--help'], ['fingerprint', 'not-a-ref']]) {
    const result = spawnSync(process.execPath, [script, ...args], { cwd, encoding: 'utf8' });
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.ok(result.stderr.trim());
  }
});

function artifactFixture(t) {
  const repo = fixture(t);
  const directory = join(repo.cwd, 'OrcaCore.xcframework');
  const contents = { 'Info.plist': '<plist/>', 'ios-arm64/libOrcaCore.a': 'device archive', 'ios-x86_64-simulator/libOrcaCore.a': 'simulator archive' };
  for (const [path, data] of Object.entries(contents)) repo.write(`OrcaCore.xcframework/${path}`, data);
  const metadata = {
    schema: 1,
    inputs: fingerprint('HEAD', { cwd: repo.cwd }),
    cacheIdentity: 'xcode-test-ios16-plain-v1',
    plugins: false,
    sha256: Object.fromEntries(Object.entries(contents).map(([path, data]) => [path, createHash('sha256').update(data).digest('hex')])),
  };
  const save = () => writeFileSync(join(directory, 'core-build.json'), JSON.stringify(metadata));
  save();
  return { ...repo, directory, metadata, save, options: { cwd: repo.cwd, cacheIdentity: metadata.cacheIdentity } };
}

test('verifies the complete artifact and CLI toolchain identity', async (t) => {
  const { cwd, directory, metadata, options } = artifactFixture(t);
  assert.equal(await verifyArtifact(directory, options), metadata.inputs);
  assert.equal(execFileSync(process.execPath, [script, 'verify', directory], {
    cwd, encoding: 'utf8', env: { ...process.env, IOS_CACHE_ID: options.cacheIdentity },
  }).trim(), metadata.inputs);
});

for (const [name, mutate, pattern] of [
  ['unsupported schema', (a) => { a.metadata.schema = 2; }, /schema/],
  ['plugins enabled', (a) => { a.metadata.plugins = true; }, /plugin/],
  ['stale source', (a) => { a.metadata.inputs = 'stale'; }, /source inputs/],
  ['different toolchain', (a) => { a.metadata.cacheIdentity = 'old'; }, /toolchain identity/],
  ['missing digest map', (a) => { delete a.metadata.sha256; }, /digest map/],
  ['missing device slice', (a) => { delete a.metadata.sha256['ios-arm64/libOrcaCore.a']; }, /missing ios-arm64/],
  ['traversal path', (a) => { a.metadata.sha256['../escape'] = 'a'.repeat(64); }, /Unsafe.*path/],
  ['absolute path', (a) => { a.metadata.sha256['/tmp/escape'] = 'a'.repeat(64); }, /Unsafe.*path/],
  ['backslash path', (a) => { a.metadata.sha256['..\\escape'] = 'a'.repeat(64); }, /Unsafe.*path/],
  ['invalid digest', (a) => { a.metadata.sha256['Info.plist'] = 'bad'; }, /Invalid SHA256/],
  ['corrupt archive', (a) => { writeFileSync(join(a.directory, 'ios-arm64/libOrcaCore.a'), 'corrupt'); }, /SHA256 mismatch/],
  ['unlisted file', (a) => { writeFileSync(join(a.directory, 'extra'), 'unverified'); }, /contents differ/],
  ['missing file', (a) => { rmSync(join(a.directory, 'Info.plist')); }, /contents differ/],
  ['symlink', (a) => { symlinkSync('/tmp', join(a.directory, 'escape')); }, /Symlinks/],
]) {
  test(`rejects artifact with ${name}`, async (t) => {
    const artifact = artifactFixture(t);
    mutate(artifact);
    artifact.save();
    await assert.rejects(verifyArtifact(artifact.directory, artifact.options), pattern);
  });
}

test('requires an explicit artifact toolchain identity', async (t) => {
  const { directory, cwd } = artifactFixture(t);
  await assert.rejects(verifyArtifact(directory, { cwd, cacheIdentity: '' }), /IOS_CACHE_ID/);
});
