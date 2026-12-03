// SPDX-License-Identifier: AGPL-3.0-or-later
// Source identity for a prebuilt iOS core. Runtime build options and the Xcode/SDK
// versions must also match before reuse; this hash covers committed source only.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createReadStream, lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// Be conservative about the C++ tree, including desktop headers shared by the
// facade. Profiles, translations and the React Native app are runtime resources,
// so changes to those do not require recompiling the slicing engine.
export const CORE_PATHS = [
  'CMakeLists.txt',
  'cmake',
  'deps',
  'deps_src',
  'src',
  'version.inc',
  'scripts/build_ios_core.sh',
  '.github/workflows/build_ios.yml',
  '.gitmodules',
  'scripts/ios_core_identity.mjs',
];

function git(args, cwd) {
  return execFileSync('git', args, { cwd, maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
}

export function fingerprint(ref = 'HEAD', { cwd = process.cwd() } = {}) {
  if (!ref || ref.startsWith('-')) throw new Error('Expected a commit or ref');
  let commit;
  try {
    commit = git(['rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`], cwd).toString().trim();
  } catch {
    throw new Error(`Cannot resolve core source commit: ${ref}`);
  }
  // NUL-terminated tree records include filenames, executable modes and blob IDs,
  // and do not depend on checkout mtimes, line-ending conversion or host paths.
  const tree = git(['ls-tree', '-r', '-z', '--full-tree', commit, '--', ...CORE_PATHS], cwd);
  if (!tree.length) throw new Error(`No iOS core source inputs found at ${ref}`);
  return createHash('sha256').update('orca-ios-core-inputs-v1\0').update(tree).digest('hex');
}

export function assertCompatible(ref, options) {
  if (!ref) throw new Error('Expected the core artifact source commit');
  const current = fingerprint('HEAD', options);
  if (fingerprint(ref, options) !== current) {
    throw new Error(`Core source inputs at ${ref} differ from HEAD; rebuild the iOS core`);
  }
  return current;
}

export async function verifyArtifact(directory, { cwd = process.cwd(), cacheIdentity = process.env.IOS_CACHE_ID } = {}) {
  if (!directory) throw new Error('Expected the OrcaCore.xcframework directory');
  if (!cacheIdentity) throw new Error('IOS_CACHE_ID is required to verify the core toolchain');
  if (!lstatSync(directory).isDirectory()) throw new Error('Expected a regular framework directory');
  const metadataPath = join(directory, 'core-build.json');
  if (!lstatSync(metadataPath).isFile()) throw new Error('Expected regular core-build.json metadata');
  const metadata = JSON.parse(readFileSync(metadataPath, 'utf8'));
  if (metadata?.schema !== 1 || metadata.plugins !== false) throw new Error('Unsupported core metadata schema or plugin configuration');
  if (metadata.inputs !== fingerprint('HEAD', { cwd })) throw new Error('Core artifact source inputs differ from HEAD');
  if (metadata.cacheIdentity !== cacheIdentity) throw new Error('Core artifact toolchain identity differs from IOS_CACHE_ID');
  const files = metadata.sha256;
  if (!files || typeof files !== 'object' || Array.isArray(files)) throw new Error('Core metadata must contain a file digest map');
  for (const required of ['Info.plist', 'ios-arm64/libOrcaCore.a']) {
    if (!Object.hasOwn(files, required)) throw new Error(`Core metadata is missing ${required}`);
  }
  for (const [path, digest] of Object.entries(files)) {
    if (path.includes('\\') || path.includes('\0') || path.split('/').some((part) => ['', '.', '..'].includes(part)) || path === 'core-build.json') {
      throw new Error(`Unsafe core artifact path: ${path}`);
    }
    if (typeof digest !== 'string' || !/^[a-f0-9]{64}$/.test(digest)) throw new Error(`Invalid SHA256 digest for ${path}`);
  }
  const actual = [];
  function walk(relative = '') {
    for (const name of readdirSync(join(directory, relative))) {
      const path = relative ? `${relative}/${name}` : name;
      const stat = lstatSync(join(directory, path));
      if (stat.isSymbolicLink()) throw new Error(`Symlinks are not allowed in the core artifact: ${path}`);
      if (stat.isDirectory()) walk(path);
      else if (stat.isFile()) {
        if (path !== 'core-build.json') actual.push(path);
      } else throw new Error(`Unsupported core artifact entry: ${path}`);
    }
  }
  walk();
  if (JSON.stringify(actual.sort()) !== JSON.stringify(Object.keys(files).sort())) throw new Error('Core artifact contents differ from the file digest map');
  for (const path of actual) {
    const hash = createHash('sha256');
    for await (const data of createReadStream(join(directory, path))) hash.update(data);
    if (hash.digest('hex') !== files[path]) throw new Error(`Core artifact SHA256 mismatch: ${path}`);
  }
  return metadata.inputs;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [command, ref, ...extra] = process.argv.slice(2);
    if (extra.length || !['fingerprint', 'assert-compatible', 'verify'].includes(command)) {
      throw new Error('Usage: node scripts/ios_core_identity.mjs fingerprint [ref] | assert-compatible <ref> | verify <xcframework-directory>');
    }
    console.log(command === 'fingerprint' ? fingerprint(ref) : command === 'verify' ? await verifyArtifact(ref) : assertCompatible(ref));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
