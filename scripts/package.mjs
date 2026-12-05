import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zip from 'bestzip';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(rootDir, 'dist');
const distManifestPath = path.join(distDir, 'manifest.json');
const releasesDir = path.join(rootDir, 'releases');

const originalManifestText = fs.readFileSync(distManifestPath, 'utf8');
const manifest = JSON.parse(originalManifestText);
const hadKey = 'key' in manifest;

const version = manifest.version || process.env.npm_package_version || '0.0.0';
fs.mkdirSync(releasesDir, { recursive: true });
const zipFileName = `swift-jot-${version}.zip`;
const destination = path.join(releasesDir, zipFileName);

try {
  if (hadKey) {
    delete manifest.key;
    fs.writeFileSync(distManifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  }

  await zip({
    source: '*',
    destination,
    cwd: distDir,
  });
} finally {
  if (hadKey) {
    fs.writeFileSync(distManifestPath, originalManifestText, 'utf8');
  }
}

console.log(`Packaged ${path.relative(rootDir, destination)} (without "key"; preserved in dist/manifest.json)`);
