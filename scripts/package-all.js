import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const packagesDir = path.join(rootDir, 'packages');
const releaseDir = path.join(rootDir, 'release');

// Ensure release directory exists
fs.mkdirSync(releaseDir, { recursive: true });

console.log('Packaging all workspace packages (theme and extensions) into release/...');

if (!fs.existsSync(packagesDir)) {
  console.log('No packages directory found.');
  process.exit(0);
}

const entries = fs.readdirSync(packagesDir, { withFileTypes: true });
const packageDirs = entries
  .filter((e) => e.isDirectory() && e.name !== 'shared')
  .map((e) => e.name);

let packagedCount = 0;

for (const pkgName of packageDirs) {
  const pkgDir = path.join(packagesDir, pkgName);
  const pkgJsonPath = path.join(pkgDir, 'package.json');
  if (!fs.existsSync(pkgJsonPath)) continue;

  const pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf-8'));
  if (pkgJson.scripts && pkgJson.scripts.package) {
    console.log(`\nBuilding and packaging ${pkgJson.name || pkgName}...`);
    execSync('npm run package', { cwd: pkgDir, stdio: 'inherit' });

    // Find generated .pteroext files in pkgDir
    const pkgFiles = fs.readdirSync(pkgDir);
    const pteroextFiles = pkgFiles.filter((f) => f.endsWith('.pteroext'));

    for (const file of pteroextFiles) {
      const srcFile = path.join(pkgDir, file);
      const destFile = path.join(releaseDir, file);
      fs.copyFileSync(srcFile, destFile);
      console.log(`Copied ${file} -> release/${file}`);
      packagedCount++;
    }
  }
}

console.log(`\nPackaged ${packagedCount} package archive(s) into release/`);
