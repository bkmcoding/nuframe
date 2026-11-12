import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const packagesDir = path.join(rootDir, 'packages');
const releaseDir = path.join(rootDir, 'release');

const REQUIRED_PACKAGES = ['nuframe', 'nucards', 'nuconsole', 'nunav'];
const EXPECTED_AUTHOR = 'Michael Hannan';

function verifyAllPackages() {
  console.log('Verifying all NuPanel suite packages...');

  if (!fs.existsSync(packagesDir)) {
    throw new Error(`Packages directory not found at: ${packagesDir}`);
  }

  if (!fs.existsSync(releaseDir)) {
    throw new Error(`Release directory not found at: ${releaseDir}`);
  }

  const seenIds = new Set();
  const checkedPackages = [];

  for (const pkgName of REQUIRED_PACKAGES) {
    const pkgDir = path.join(packagesDir, pkgName);
    console.log(`\nChecking package: ${pkgName} (${pkgDir})...`);

    // 1. Check directory exists
    if (!fs.existsSync(pkgDir) || !fs.statSync(pkgDir).isDirectory()) {
      throw new Error(`Package directory missing: ${pkgDir}`);
    }

    // 2. Check package.json
    const pkgJsonPath = path.join(pkgDir, 'package.json');
    if (!fs.existsSync(pkgJsonPath)) {
      throw new Error(`package.json missing in ${pkgName}`);
    }
    let pkgJson;
    try {
      pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf-8'));
    } catch (e) {
      throw new Error(`Invalid package.json in ${pkgName}: ${e.message}`);
    }
    if (!pkgJson.name || !pkgJson.version) {
      throw new Error(`package.json in ${pkgName} missing name or version`);
    }

    // 3. Check vite.config.ts
    const viteConfigPath = path.join(pkgDir, 'vite.config.ts');
    if (!fs.existsSync(viteConfigPath) || fs.statSync(viteConfigPath).size === 0) {
      throw new Error(`vite.config.ts missing or empty in ${pkgName}`);
    }

    // 4. Check extension.json
    const extJsonPath = path.join(pkgDir, 'extension.json');
    if (!fs.existsSync(extJsonPath)) {
      throw new Error(`extension.json missing in ${pkgName}`);
    }
    let extJson;
    try {
      extJson = JSON.parse(fs.readFileSync(extJsonPath, 'utf-8'));
    } catch (e) {
      throw new Error(`Invalid extension.json in ${pkgName}: ${e.message}`);
    }

    // Check author
    if (extJson.author !== EXPECTED_AUTHOR) {
      throw new Error(
        `Invalid author in ${pkgName}/extension.json: expected "${EXPECTED_AUTHOR}", got "${extJson.author}"`
      );
    }

    // Check unique ID
    if (!extJson.id || typeof extJson.id !== 'string') {
      throw new Error(`Missing or invalid id in ${pkgName}/extension.json`);
    }
    if (seenIds.has(extJson.id)) {
      throw new Error(`Duplicate extension id detected: "${extJson.id}" in ${pkgName}`);
    }
    seenIds.add(extJson.id);

    // 5. Check dist/client.js
    const clientJsPath = path.join(pkgDir, 'dist', 'client.js');
    if (!fs.existsSync(clientJsPath) || fs.statSync(clientJsPath).size === 0) {
      throw new Error(`dist/client.js missing or empty in ${pkgName}`);
    }

    // 6. Check .pteroext bundle in release/
    const bundleName = `${extJson.id}.pteroext`;
    const releaseBundlePath = path.join(releaseDir, bundleName);
    if (!fs.existsSync(releaseBundlePath) || fs.statSync(releaseBundlePath).size === 0) {
      throw new Error(`Release bundle missing or empty at: release/${bundleName}`);
    }

    const bundleSize = (fs.statSync(releaseBundlePath).size / 1024).toFixed(2);
    console.log(
      `✓ ${pkgName}: id="${extJson.id}", author="${extJson.author}", bundle=release/${bundleName} (${bundleSize} KB)`
    );

    checkedPackages.push({
      pkgName,
      id: extJson.id,
      bundle: bundleName,
      sizeKb: bundleSize,
    });
  }

  console.log('\n--- Verification Summary ---');
  console.log(`Total packages verified: ${checkedPackages.length}/${REQUIRED_PACKAGES.length}`);
  for (const p of checkedPackages) {
    console.log(`- [x] ${p.pkgName} (${p.id}) -> release/${p.bundle} (${p.sizeKb} KB)`);
  }
  console.log('\nAll 4 packages verified successfully!');
}

try {
  verifyAllPackages();
  process.exit(0);
} catch (err) {
  console.error(`\n❌ Verification failed: ${err.message}`);
  process.exit(1);
}
