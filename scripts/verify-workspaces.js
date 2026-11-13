import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

function verify() {
  console.log('Verifying workspace configuration...');
  const rootPkgPath = path.join(rootDir, 'package.json');
  if (!fs.existsSync(rootPkgPath)) {
    throw new Error('Root package.json not found');
  }

  const rootPkg = JSON.parse(fs.readFileSync(rootPkgPath, 'utf-8'));

  // 1. Check the private workspace shell
  if (rootPkg.name !== '@nupanel/workspace' || rootPkg.private !== true) {
    throw new Error('Root package.json must be the private @nupanel/workspace shell');
  }

  for (const script of ['build:all', 'package:all', 'typecheck']) {
    if (!rootPkg.scripts || !rootPkg.scripts[script]) {
      throw new Error(`Root package.json missing "${script}" script`);
    }
  }

  if (Object.keys(rootPkg.dependencies ?? {}).length > 0) {
    throw new Error('Root package.json must not declare runtime dependencies');
  }

  const expectedDevDeps = ['autoprefixer', 'postcss', 'tailwindcss'];
  const actualDevDeps = Object.keys(rootPkg.devDependencies ?? {}).sort();
  if (actualDevDeps.join(',') !== expectedDevDeps.join(',')) {
    throw new Error(
      `Root devDependencies must be exactly ${expectedDevDeps.join(', ')}; found ${actualDevDeps.join(', ') || 'none'}`
    );
  }

  // 2. Check workspaces configuration
  if (!rootPkg.workspaces || !Array.isArray(rootPkg.workspaces)) {
    throw new Error('Root package.json is missing "workspaces" array');
  }

  if (!rootPkg.workspaces.includes('packages/*')) {
    throw new Error('Root package.json workspaces must include "packages/*"');
  }

  // 3. Check packages directory exists
  const packagesDir = path.join(rootDir, 'packages');
  if (!fs.existsSync(packagesDir)) {
    throw new Error('Root "packages" directory does not exist');
  }

  // 4. Check shared SDK types
  const sharedSdkPath = path.join(packagesDir, 'shared', 'pterodactyl-sdk.d.ts');
  if (!fs.existsSync(sharedSdkPath)) {
    throw new Error('Shared SDK types missing at packages/shared/pterodactyl-sdk.d.ts');
  }

  // 5. Check scripts/package-all.js exists
  const packageAllScript = path.join(rootDir, 'scripts', 'package-all.js');
  if (!fs.existsSync(packageAllScript)) {
    throw new Error('Packaging script missing at scripts/package-all.js');
  }

  // 6. Check all workspace package names have prefix @nupanel/
  const entries = fs.readdirSync(packagesDir, { withFileTypes: true });
  let packageCount = 0;
  for (const entry of entries) {
    if (entry.isDirectory() && entry.name !== 'shared') {
      const pkgJsonPath = path.join(packagesDir, entry.name, 'package.json');
      if (fs.existsSync(pkgJsonPath)) {
        const pkg = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf-8'));
        if (!pkg.name || !pkg.name.startsWith('@nupanel/')) {
          throw new Error(`Workspace package in packages/${entry.name} has name "${pkg.name}", must have prefix "@nupanel/"`);
        }
        packageCount++;
      }
    }
  }

  console.log(`Workspace verification passed! (${packageCount} package(s) inspected, workspaces configured properly)`);
}

try {
  verify();
  process.exit(0);
} catch (err) {
  console.error(`Verification FAILED: ${err.message}`);
  process.exit(1);
}
