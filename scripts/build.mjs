import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');

// Explicit public release allowlist. Everything not listed stays out of dist.
const ALLOWLIST = [
  'index.html',
  'CNAME',
  'planner/index.html',
  'plans/index.html',
  'styles.css',
  'assets/fonts/xcharter-roman.woff2',
  'assets/fonts/xcharter-bold.woff2',
  'assets/fonts/xcharter-italic.woff2',
  'assets/fonts/inter-regular.woff2',
  'assets/fonts/inter-medium.woff2',
  'assets/fonts/inter-semibold.woff2',
  'assets/fonts/LICENSE-XCharter.txt',
  'assets/fonts/LICENSE-Inter.txt',
  'assets/fonts/SOURCE.md',
  'ATTRIBUTION.md',
  'src/calc.js',
  'src/state.js',
  'src/csv.js',
  'src/angled-map.js',
  'src/app.js',
  'src/plans.js',
  'src/home.js',
  'src/store.js',
  'vendor/leaflet/leaflet.js',
  'vendor/leaflet/leaflet.css',
  'vendor/leaflet/LICENSE',
  'vendor/leaflet/SOURCE.md',
  'vendor/leaflet/images/layers.png',
  'vendor/leaflet/images/layers-2x.png',
  'vendor/leaflet/images/marker-icon.png',
  'vendor/leaflet/images/marker-icon-2x.png',
  'vendor/leaflet/images/marker-shadow.png',
  'data/maitidevi-buildings.geojson',
  'data/maitidevi-roads.geojson',
  'data/manifest.json',
  'data/README.md',
];

const FORBIDDEN = [
  /(^|\/)(\.git|workflow|evidence|tests|scripts|node_modules)(\/|$)/,
  /(^|\/)\.env(\.|$)/,
  /\.local\.json$/,
  /\.(key|pem|log)$/,
  /(^|\/)STOP$/,
];

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

function git(args, fallback) {
  try {
    return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
  } catch {
    return fallback;
  }
}

async function main() {
  const pkg = JSON.parse(await fs.readFile(path.join(ROOT, 'package.json'), 'utf8'));
  const manifest = JSON.parse(await fs.readFile(path.join(ROOT, 'data/manifest.json'), 'utf8'));
  const commit = git(['rev-parse', 'HEAD'], 'unknown');
  const commitShort = git(['rev-parse', '--short', 'HEAD'], 'unknown');
  const dirty = git(['status', '--porcelain'], '').split('\n').some((line) => line && !line.includes('dist/'));

  await fs.rm(DIST, { recursive: true, force: true });
  await fs.mkdir(DIST, { recursive: true });

  const hashes = {};
  const sizes = {};
  let totalBytes = 0;
  for (const relative of ALLOWLIST) {
    if (FORBIDDEN.some((pattern) => pattern.test(relative))) {
      throw new Error(`Allowlisted path is forbidden in a release: ${relative}`);
    }
    const source = path.join(ROOT, relative);
    const stat = await fs.stat(source);
    if (!stat.isFile()) throw new Error(`Not a file: ${relative}`);
    const buffer = await fs.readFile(source);
    const target = path.join(DIST, relative);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, buffer);
    hashes[relative] = sha256(buffer);
    sizes[relative] = buffer.byteLength;
    totalBytes += buffer.byteLength;
  }

  const version = {
    name: pkg.name,
    version: pkg.version,
    commit,
    commitShort,
    dirty,
    builtAt: new Date().toISOString(),
    dataDate: manifest.retrieved_utc.slice(0, 10),
    dataSource: manifest.attribution,
    dataLicense: manifest.license,
    files: hashes,
  };
  await fs.writeFile(path.join(DIST, 'version.json'), `${JSON.stringify(version, null, 2)}\n`);

  // Prove the release contains only public, allowlisted files.
  const found = [];
  async function walk(dir, prefix = '') {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isSymbolicLink()) throw new Error(`Symlink in release: ${relative}`);
      if (entry.isDirectory()) {
        await walk(path.join(dir, entry.name), relative);
      } else {
        found.push(relative);
      }
    }
  }
  await walk(DIST);
  const expected = new Set([...ALLOWLIST, 'version.json']);
  for (const relative of found) {
    if (!expected.has(relative)) throw new Error(`Unexpected file in release: ${relative}`);
    if (FORBIDDEN.some((pattern) => pattern.test(relative))) {
      throw new Error(`Forbidden file in release: ${relative}`);
    }
  }
  for (const relative of expected) {
    if (!found.includes(relative)) throw new Error(`Missing from release: ${relative}`);
  }

  // Every local href/src in every page must resolve inside dist, relative to
  // that document. Directory links resolve to their index.html.
  const pages = ['index.html', 'planner/index.html', 'plans/index.html'];
  for (const page of pages) {
    const html = await fs.readFile(path.join(DIST, page), 'utf8');
    const refs = [...html.matchAll(/(?:href|src)="([^"]+)"/g)].map((match) => match[1]);
    for (const ref of refs) {
      if (/^(https?:|data:|#|mailto:)/.test(ref)) continue;
      let cleaned = ref.split('?')[0].split('#')[0];
      if (cleaned === '' || cleaned.endsWith('/')) cleaned += 'index.html';
      const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(page), cleaned));
      if (resolved.startsWith('..')) throw new Error(`${page} references a path outside dist: ${ref}`);
      if (!found.includes(resolved)) throw new Error(`${page} references missing public file: ${ref}`);
    }
  }

  const versionBytes = (await fs.stat(path.join(DIST, 'version.json'))).size;
  console.log(`Built dist/ from ${ALLOWLIST.length} allowlisted files (${totalBytes} bytes + ${versionBytes} byte version.json).`);
  console.log(`Release ${commitShort}${dirty ? ' (source tree dirty)' : ' (clean source tree)'} · data ${version.dataDate}`);
  console.log(`Files: ${found.length}; largest: ${found.sort((a, b) => (sizes[b] ?? 0) - (sizes[a] ?? 0)).slice(0, 3).join(', ')}`);
  if (dirty) console.warn('WARNING: uncommitted source changes. Commit before deployment.');
}

main().catch((error) => {
  console.error(`Build failed: ${error.message}`);
  process.exitCode = 1;
});
