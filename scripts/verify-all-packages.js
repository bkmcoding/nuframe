import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const packagesDir = path.join(rootDir, 'packages');
const releaseDir = path.join(rootDir, 'release');

const REQUIRED_PACKAGES = ['nuframe', 'nucards', 'nuconsole', 'nunav'];
const EXPECTED_AUTHOR = 'bkmcoding';

function readJson(file, label) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf-8'));
  } catch (e) {
    throw new Error(`Invalid ${label}: ${e.message}`);
  }
}

function walkFiles(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walkFiles(full));
    else if (entry.isFile()) files.push(full);
  }
  return files;
}

/**
 * PSR-4: the longest matching autoload prefix is replaced by its directory,
 * and the remainder becomes a path with backslashes turned into slashes.
 */
function resolveAutoloadClass(className, autoload, pkgDir) {
  let best = null;

  for (const [prefix, directory] of Object.entries(autoload)) {
    const normalized = prefix.endsWith('\\') ? prefix : `${prefix}\\`;
    if (className.startsWith(normalized) && (!best || normalized.length > best.prefix.length)) {
      best = { prefix: normalized, directory };
    }
  }

  if (!best) return null;

  const relative = `${className.slice(best.prefix.length).replace(/\\/g, '/')}.php`;
  const resolved = path.resolve(pkgDir, best.directory, relative);
  if (!resolved.startsWith(`${path.resolve(pkgDir)}${path.sep}`)) {
    throw new Error(`Autoload path escapes the package: ${best.directory}/${relative}`);
  }

  return resolved;
}

function listZipEntries(bundlePath) {
  const quoted = bundlePath.replace(/'/g, "'\\''");
  return new Set(
    execSync(`unzip -Z1 '${quoted}'`, { encoding: 'utf-8' })
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
  );
}

/**
 * Checks the PHP half of a manifest and that the archive actually ships it.
 * Frontend-only extensions pass through untouched.
 */
export function verifyPackageBackend(pkgName, pkgDir, extJson, bundlePath) {
  const autoload =
    extJson.autoload && typeof extJson.autoload === 'object' && !Array.isArray(extJson.autoload)
      ? extJson.autoload
      : null;
  const hasProvider = typeof extJson.provider === 'string' && extJson.provider.length > 0;
  const isTheme = extJson.type === 'theme';

  if (isTheme) {
    if (!extJson.theme || typeof extJson.theme !== 'object' || Array.isArray(extJson.theme)) {
      throw new Error(`${pkgName}/extension.json declares type theme without a theme object`);
    }
    if (extJson.theme.stylesheet !== 'dist/theme.css') {
      throw new Error(`${pkgName}/extension.json theme.stylesheet must be dist/theme.css`);
    }
    const stylesheetPath = path.join(pkgDir, 'dist', 'theme.css');
    if (!fs.existsSync(stylesheetPath) || fs.statSync(stylesheetPath).size === 0) {
      throw new Error(`dist/theme.css missing or empty in ${pkgName}`);
    }
  }

  if (extJson.provider !== undefined && !hasProvider) {
    throw new Error(`provider in ${pkgName}/extension.json must be a class name`);
  }
  if (hasProvider && !extJson.provider.includes('\\')) {
    throw new Error(`provider in ${pkgName}/extension.json must be a namespaced class`);
  }
  if (hasProvider && !autoload) {
    throw new Error(`provider declared in ${pkgName}/extension.json but no autoload map exists`);
  }

  const autoloadDirs = [];
  for (const [prefix, directory] of Object.entries(autoload ?? {})) {
    if (typeof directory !== 'string' || directory.length === 0) {
      throw new Error(`autoload entry "${prefix}" in ${pkgName}/extension.json has no directory`);
    }

    const absolute = path.resolve(pkgDir, directory);
    if (!absolute.startsWith(`${path.resolve(pkgDir)}${path.sep}`)) {
      throw new Error(`autoload directory escapes the package: ${directory}`);
    }
    if (!fs.existsSync(absolute) || !fs.statSync(absolute).isDirectory()) {
      throw new Error(`autoload directory missing for "${prefix}": ${directory}/`);
    }

    autoloadDirs.push(absolute);
  }

  const phpFiles = new Set();
  if (hasProvider) {
    const providerPath = resolveAutoloadClass(extJson.provider, autoload, pkgDir);
    if (!providerPath) {
      throw new Error(`provider ${extJson.provider} is not covered by any autoload prefix in ${pkgName}`);
    }
    if (!fs.existsSync(providerPath) || fs.statSync(providerPath).size === 0) {
      throw new Error(`provider file missing or empty: ${path.relative(pkgDir, providerPath)}`);
    }
    phpFiles.add(providerPath);

    for (const dir of autoloadDirs) {
      for (const file of walkFiles(dir)) {
        if (file.endsWith('.php')) phpFiles.add(file);
      }
    }
  }

  const routesDir = path.join(pkgDir, 'routes');
  if (fs.existsSync(routesDir)) {
    if (!hasProvider) {
      throw new Error(`routes/ exists in ${pkgName} but extension.json declares no provider, so they never load`);
    }

    const routeFiles = fs
      .readdirSync(routesDir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith('.php'))
      .map((entry) => path.join(routesDir, entry.name));

    for (const routeFile of routeFiles) {
      phpFiles.add(routeFile);
      const source = fs.readFileSync(routeFile, 'utf-8');

      // Route files reference controllers imported with `use`. A typo, a moved
      // class or a forgotten file shows up as a missing controller here.
      for (const match of source.matchAll(/^\s*use\s+([A-Za-z_][A-Za-z0-9_\\]*)\s*;/gm)) {
        const className = match[1];
        const shortName = className.split('\\').pop();
        if (!new RegExp(`\\b${shortName}\\s*::class`).test(source)) continue;

        const classFile = resolveAutoloadClass(className, autoload, pkgDir);
        if (!classFile) continue;
        if (!fs.existsSync(classFile) || fs.statSync(classFile).size === 0) {
          throw new Error(
            `route ${path.relative(pkgDir, routeFile)} references ${shortName}, but ${path.relative(pkgDir, classFile)} is missing`
          );
        }
        phpFiles.add(classFile);
      }
    }
  }

  const distDir = path.join(pkgDir, 'dist');
  const jsFiles = fs.existsSync(distDir) ? walkFiles(distDir).filter((file) => file.endsWith('.js')) : [];
  const bundle = jsFiles.map((file) => fs.readFileSync(file, 'utf-8')).join('\n');

  // Every screen declared in the manifest must have a matching register() call
  // somewhere in the built JavaScript.
  const screens = extJson.ui?.screens ?? [];
  if (!Array.isArray(screens)) {
    throw new Error(`ui.screens in ${pkgName}/extension.json must be an array`);
  }
  for (const screen of screens) {
    const id = screen?.id;
    if (typeof id !== 'string' || id.length === 0) {
      throw new Error(`A screen in ${pkgName}/extension.json has no id`);
    }
    const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (!new RegExp(`register\\(\\s*["']${escaped}["']`).test(bundle)) {
      throw new Error(
        `screen "${id}" is declared in ${pkgName}/extension.json but screens.register("${id}", …) is missing from dist/`
      );
    }
  }

  // A declared view must be registered during setup, and its extracted entry
  // stylesheet must be loaded by the entry (the Panel does not fetch it).
  const views = extJson.ui?.views ?? [];
  if (!Array.isArray(views)) {
    throw new Error(`ui.views in ${pkgName}/extension.json must be an array`);
  }
  for (const view of views) {
    if (typeof view !== 'string' || view.length === 0) {
      throw new Error(`A view in ${pkgName}/extension.json is not a name`);
    }
    const escaped = view.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (!new RegExp(`override\\(\\s*["']${escaped}["']`).test(bundle)) {
      throw new Error(
        `view "${view}" is declared in ${pkgName}/extension.json but views.override("${view}", …) is missing from dist/`
      );
    }
  }
  if (views.length > 0 && fs.existsSync(path.join(distDir, 'client.css')) && !bundle.includes('client.css')) {
    throw new Error(`${pkgName}/dist/client.js does not load its extracted client.css`);
  }

  if (phpFiles.size > 0 || isTheme) {
    const entries = listZipEntries(bundlePath);
    if (isTheme && !entries.has('dist/theme.css')) {
      throw new Error(`${pkgName} archive is missing dist/theme.css`);
    }
    if (isTheme && entries.has('dist/client.js')) {
      throw new Error(`${pkgName} archive contains a stale dist/client.js`);
    }

    const missing = [...phpFiles]
      .map((file) => path.relative(pkgDir, file).split(path.sep).join('/'))
      .filter((relative) => !entries.has(relative));

    if (missing.length > 0) {
      throw new Error(
        `${pkgName} archive is missing backend files: ${missing.slice(0, 5).join(', ')}${missing.length > 5 ? '…' : ''}`
      );
    }
  }

  return { screens: screens.length, phpFiles: phpFiles.size, theme: isTheme };
}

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
    const pkgJson = readJson(pkgJsonPath, `package.json in ${pkgName}`);
    if (!pkgJson.name || !pkgJson.version) {
      throw new Error(`package.json in ${pkgName} missing name or version`);
    }

    // 3. Check extension.json
    const extJsonPath = path.join(pkgDir, 'extension.json');
    if (!fs.existsSync(extJsonPath)) {
      throw new Error(`extension.json missing in ${pkgName}`);
    }
    const extJson = readJson(extJsonPath, `extension.json in ${pkgName}`);
    const isTheme = extJson.type === 'theme';

    // JS extensions build through Vite; a CSS-only theme deliberately has no bundle.
    if (!isTheme) {
      const viteConfigPath = path.join(pkgDir, 'vite.config.ts');
      if (!fs.existsSync(viteConfigPath) || fs.statSync(viteConfigPath).size === 0) {
        throw new Error(`vite.config.ts missing or empty in ${pkgName}`);
      }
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

    // 5. Check the built frontend: theme.css for a theme, client.js otherwise.
    const frontendPath = path.join(pkgDir, 'dist', isTheme ? 'theme.css' : 'client.js');
    if (!fs.existsSync(frontendPath) || fs.statSync(frontendPath).size === 0) {
      throw new Error(`dist/${isTheme ? 'theme.css' : 'client.js'} missing or empty in ${pkgName}`);
    }

    // 6. Check .pteroext bundle in release/
    const bundleName = `${extJson.id}.pteroext`;
    const releaseBundlePath = path.join(releaseDir, bundleName);
    if (!fs.existsSync(releaseBundlePath) || fs.statSync(releaseBundlePath).size === 0) {
      throw new Error(`Release bundle missing or empty at: release/${bundleName}`);
    }

    // 7. Check manifest/backend wiring and that the archive ships it
    const wiring = verifyPackageBackend(pkgName, pkgDir, extJson, releaseBundlePath);
    const wiringNote = [
      wiring.theme ? 'theme stylesheet archived' : null,
      wiring.screens > 0 ? `${wiring.screens} screen(s) registered` : null,
      wiring.phpFiles > 0 ? `${wiring.phpFiles} PHP file(s) archived` : null,
    ]
      .filter(Boolean)
      .join(', ');

    const bundleSize = (fs.statSync(releaseBundlePath).size / 1024).toFixed(2);
    console.log(
      `✓ ${pkgName}: id="${extJson.id}", author="${extJson.author}", bundle=release/${bundleName} (${bundleSize} KB)${
        wiringNote ? `, ${wiringNote}` : ''
      }`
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

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  try {
    verifyAllPackages();
    process.exit(0);
  } catch (err) {
    console.error(`\n❌ Verification failed: ${err.message}`);
    process.exit(1);
  }
}
