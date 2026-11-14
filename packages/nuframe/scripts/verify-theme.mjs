#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'extension.json'), 'utf8'));
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const sourcePath = path.join(root, 'src', 'theme.css');
const outputPath = path.join(root, 'dist', 'theme.css');
const failures = [];
const manifestSchemaUrl =
  'https://raw.githubusercontent.com/pterodactyl/panel/v2.0.0-beta.2/packages/sdk/manifest.schema.json';

const fail = (message) => {
  failures.push(message);
};

const expect = (condition, message) => {
  if (!condition) fail(message);
};

const normalizeSelector = (selector) => selector.trim().replace(/\s+/g, ' ').replace(/"/g, "'");

const declarationsFor = (rule) => {
  const declarations = new Map();
  for (const node of rule.nodes ?? []) {
    if (node.type === 'decl') {
      declarations.set(node.prop, node.value.trim());
    }
  }
  return declarations;
};

const readRules = (css, from) => {
  const parsed = postcss.parse(css, { from });
  const rules = new Map();

  parsed.walkAtRules((atRule) => {
    if (atRule.name === 'layer') fail(`${from} contains @layer, which loses to the panel's unlayered tokens`);
  });
  parsed.walkDecls((declaration) => {
    if (declaration.important) fail(`${from} uses !important on ${declaration.prop}`);
  });
  parsed.walkRules((rule) => {
    for (const selector of rule.selectors) {
      rules.set(normalizeSelector(selector), declarationsFor(rule));
    }
  });

  return { parsed, rules };
};

const requireTokens = (tokens, selector, names) => {
  for (const name of names) {
    expect(tokens.has(name), `${selector} is missing ${name}`);
  }
};

const isHex = (value) => /^#[0-9a-f]{6}$/i.test(value.trim());

const resolveHex = (tokens, name, context) => {
  const seen = new Set();
  let value = tokens.get(name);

  expect(value !== undefined, `${context} is missing ${name}`);
  if (value === undefined) return null;

  while (/^var\(/.test(value.trim())) {
    const match = /^var\((--[a-z0-9-]+)\)$/i.exec(value.trim());
    if (!match) {
      fail(`${context}: ${name} is not a plain token reference (${value})`);
      return null;
    }
    if (seen.has(match[1])) {
      fail(`${context}: circular token reference at ${name}`);
      return null;
    }
    seen.add(match[1]);
    value = tokens.get(match[1]);
    if (value === undefined) {
      fail(`${context}: ${name} references missing ${match[1]}`);
      return null;
    }
  }

  if (!isHex(value)) {
    fail(`${context}: ${name} is not a hex colour for audit (${value})`);
    return null;
  }

  return value.toLowerCase();
};

const luminance = (hex) => {
  const channels = [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255);
  const linear = channels.map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  );
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
};

const contrast = (foreground, background) => {
  const first = luminance(foreground);
  const second = luminance(background);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
};

const audit = (tokens, tone, foreground, background, minimum) => {
  const foregroundHex = resolveHex(tokens, foreground, `${tone} ${foreground}`);
  const backgroundHex = resolveHex(tokens, background, `${tone} ${background}`);
  if (foregroundHex === null || backgroundHex === null) return 0;

  const ratio = contrast(foregroundHex, backgroundHex);
  if (ratio + 1e-9 < minimum) {
    fail(`${tone}: ${foreground} on ${background} is ${ratio.toFixed(2)}:1; needs ${minimum}:1`);
  }
  return 1;
};

const allowedSettingFields = new Set([
  'type',
  'label',
  'help',
  'tab',
  'default',
  'token',
  'attribute',
  'options',
]);

const assertSetting = (key, expectedAttribute, expectedDefault, expectedOptions) => {
  const setting = manifest.theme?.settings?.[key];
  expect(setting !== undefined, `theme.settings.${key} is missing`);
  if (!setting) return;
  expect(setting.type === 'select', `theme.settings.${key}.type must be select`);
  expect(setting.attribute === expectedAttribute, `theme.settings.${key}.attribute must be ${expectedAttribute}`);
  expect(
    typeof setting.attribute === 'string' && /^data-[a-z][a-z0-9-]{0,58}$/.test(setting.attribute),
    `theme.settings.${key}.attribute must match the panel's data attribute pattern`
  );
  expect(typeof setting.label === 'string' && setting.label.trim().length > 0, `theme.settings.${key}.label is required`);
  expect(typeof setting.help === 'string' && setting.help.trim().length > 0, `theme.settings.${key}.help is required`);
  expect(typeof setting.tab === 'string' && setting.tab.trim().length > 0, `theme.settings.${key}.tab is required`);
  expect(setting.default === expectedDefault, `theme.settings.${key}.default must be ${expectedDefault}`);
  expect(
    setting.options !== null && typeof setting.options === 'object' && !Array.isArray(setting.options),
    `theme.settings.${key}.options must be an object`
  );
  expect(
    Object.hasOwn(setting.options ?? {}, expectedDefault),
    `theme.settings.${key}.default must be one of its options`
  );
  expect(
    JSON.stringify(Object.keys(setting.options ?? {})) === JSON.stringify(expectedOptions),
    `theme.settings.${key}.options must be exactly ${expectedOptions.join(', ')}`
  );
  for (const field of Object.keys(setting)) {
    expect(allowedSettingFields.has(field), `theme.settings.${key}.${field} is not allowed by the SDK schema`);
  }
};

// Manifest and build checks.
expect(manifest.$schema === manifestSchemaUrl, `extension.json $schema must be ${manifestSchemaUrl}`);
expect(manifest.id === 'nuframe', 'extension.json id must be nuframe');
expect(manifest.type === 'theme', 'extension.json type must be theme');
expect(manifest.version === '2.0.0', 'extension.json version must be 2.0.0');
expect(packageJson.version === '2.0.0', 'package.json version must be 2.0.0');
expect(manifest.theme !== undefined, 'extension.json is missing theme');
expect(manifest.theme?.extends === 'classic', 'theme.extends must be classic');
expect(manifest.theme?.stylesheet === 'dist/theme.css', 'theme.stylesheet must be dist/theme.css');
expect(
  JSON.stringify(manifest.theme?.schemes) === JSON.stringify(['dark']),
  'theme.schemes must be ["dark"]'
);
expect(manifest.ui === undefined, 'a theme manifest must not define ui');
for (const field of Object.keys(manifest.theme ?? {})) {
  expect(
    ['extends', 'stylesheet', 'schemes', 'settings'].includes(field),
    `theme.${field} is not allowed by the SDK schema`
  );
}

assertSetting('tone', 'data-nf-tone', 'rosy', ['rosy', 'ebony', 'taupe', 'indigo', 'lavender']);
assertSetting('background', 'data-nf-bg', 'wash', ['wash', 'grid', 'weave', 'glow', 'none']);
assertSetting('density', 'data-nf-density', 'comfortable', ['comfortable', 'compact']);

const emittedAttributes = Object.values(manifest.theme?.settings ?? {}).map((setting) => setting.attribute);
expect(
  JSON.stringify(emittedAttributes) === JSON.stringify(['data-nf-tone', 'data-nf-bg', 'data-nf-density']),
  'the panel must emit data-nf-tone, data-nf-bg and data-nf-density exactly once each'
);

expect(fs.existsSync(sourcePath), 'src/theme.css is missing');
expect(fs.existsSync(outputPath), 'dist/theme.css is missing; run npm run build');

if (!fs.existsSync(outputPath) || !fs.existsSync(sourcePath)) {
  console.error(failures.join('\n'));
  process.exit(1);
}

const outputEntries = fs.readdirSync(path.dirname(outputPath));
expect(!outputEntries.includes('client.js'), 'dist/client.js is stale; the theme must ship dist/theme.css only');
expect(!outputEntries.includes('client.css'), 'dist/client.css is stale; the theme must ship dist/theme.css only');

for (const file of ['theme-source.css', 'classes.txt', 'theme.json']) {
  expect(outputEntries.includes(file), `dist/${file} is missing; child themes need the parent build artifacts`);
}

const childBuildPath = path.join(path.dirname(outputPath), 'theme.json');
if (fs.existsSync(childBuildPath)) {
  try {
    const build = JSON.parse(fs.readFileSync(childBuildPath, 'utf8'));
    expect(Array.isArray(build.parents) && build.parents.length === 0, 'dist/theme.json parents must be empty for the base theme');
  } catch (error) {
    fail(`dist/theme.json is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
}

const classInventoryPath = path.join(path.dirname(outputPath), 'classes.txt');
if (fs.existsSync(classInventoryPath)) {
  const classInventory = fs.readFileSync(classInventoryPath, 'utf8');
  expect(classInventory.includes('nf-surface'), 'dist/classes.txt is missing NuFrame helper classes');
}

const source = fs.readFileSync(sourcePath, 'utf8');
const output = fs.readFileSync(outputPath, 'utf8');
const { parsed, rules } = readRules(source, 'src/theme.css');
const outputRules = readRules(output, 'dist/theme.css').rules;

// The theme may only use host token scopes, its own setting attributes,
// NuFrame helper classes, and NuCards' documented .ncd-card consumer hook.
// Anything else would be a host component-class selector.
const allowedSelector = (selector) =>
  selector === '.dark' ||
  /^\[data-nf-(?:tone|density)='[^']+'\]$/.test(selector) ||
  /^\[data-nf-bg='[^']+'\] \.ncd-card::before$/.test(selector) ||
  /^\.nf-[a-z0-9-]+(?:::before|::-webkit-scrollbar)?$/.test(selector);

for (const selector of new Set([...rules.keys(), ...outputRules.keys()])) {
  expect(allowedSelector(selector), `unsupported/host selector in theme CSS: ${selector}`);
}

expect(parsed.nodes.length > 0, 'src/theme.css is empty');

const base = rules.get('.dark');
expect(base !== undefined, '.dark host-token block is missing');
if (!base) {
  console.error(failures.join('\n'));
  process.exit(1);
}

const rawTokens = [
  '--nf-surface-1',
  '--nf-surface-2',
  '--nf-surface-3',
  '--nf-ink',
  '--nf-ink-muted',
  '--nf-ink-faint',
  '--nf-ink-inverse',
  '--nf-accent',
  '--nf-accent-bar',
  '--nf-status-running',
  '--nf-status-starting',
  '--nf-status-stopping',
  '--nf-status-offline',
  '--nf-status-caution',
  '--nf-font',
  '--nf-radius-card',
  '--nf-radius-well',
  '--nf-radius-control',
  '--nf-space-card',
  '--nf-gap',
];

const hostTokens = [
  '--background',
  '--foreground',
  '--card',
  '--card-foreground',
  '--popover',
  '--popover-foreground',
  '--primary',
  '--primary-foreground',
  '--secondary',
  '--secondary-foreground',
  '--muted',
  '--muted-foreground',
  '--sunken',
  '--accent',
  '--accent-foreground',
  '--ring',
  '--border',
  '--input',
  '--input-border',
  '--destructive',
  '--destructive-foreground',
  '--success',
  '--success-foreground',
  '--warning',
  '--warning-foreground',
  '--caution',
  '--caution-foreground',
  '--state-foreground',
  '--chart-1',
  '--chart-2',
  '--chart-3',
  '--chart-4',
  '--chart-5',
  '--sidebar',
  '--sidebar-foreground',
  '--sidebar-primary',
  '--sidebar-primary-foreground',
  '--sidebar-accent',
  '--sidebar-accent-foreground',
  '--sidebar-border',
  '--sidebar-ring',
  '--terminal-background',
  '--terminal-foreground',
  '--terminal-cursor',
  '--terminal-selection',
  '--terminal-selection-foreground',
  '--terminal-ansi-black',
  '--terminal-ansi-red',
  '--terminal-ansi-green',
  '--terminal-ansi-yellow',
  '--terminal-ansi-blue',
  '--terminal-ansi-magenta',
  '--terminal-ansi-cyan',
  '--terminal-ansi-white',
  '--terminal-ansi-bright-black',
  '--terminal-ansi-bright-red',
  '--terminal-ansi-bright-green',
  '--terminal-ansi-bright-yellow',
  '--terminal-ansi-bright-blue',
  '--terminal-ansi-bright-magenta',
  '--terminal-ansi-bright-cyan',
  '--terminal-ansi-bright-white',
  '--editor-background',
  '--editor-foreground',
  '--editor-muted',
  '--editor-caret',
  '--editor-selection',
  '--editor-selected-foreground',
  '--editor-active-line',
  '--editor-border',
  '--editor-search-match',
  '--editor-search-match-selected',
  '--editor-tooltip',
  '--editor-tooltip-border',
  '--editor-syntax-keyword',
  '--editor-syntax-name',
  '--editor-syntax-function',
  '--editor-syntax-constant',
  '--editor-syntax-definition',
  '--editor-syntax-type',
  '--editor-syntax-operator',
  '--editor-syntax-string',
  '--editor-syntax-invalid',
  '--selection',
  '--selection-foreground',
  '--scrollbar-thumb',
  '--scrollbar-thumb-fill',
  '--scrollbar-track',
  '--theme-color',
];

requireTokens(base, '.dark', [...rawTokens, ...hostTokens]);

const expectedHostMappings = {
  '--background': 'var(--nf-surface-3)',
  '--card': 'var(--nf-surface-1)',
  '--muted': 'var(--nf-surface-1)',
  '--popover': 'var(--nf-surface-2)',
  '--secondary': 'var(--nf-surface-2)',
  '--foreground': 'var(--nf-ink)',
  '--card-foreground': 'var(--nf-ink)',
  '--popover-foreground': 'var(--nf-ink)',
  '--secondary-foreground': 'var(--nf-ink)',
  '--sidebar-foreground': 'var(--nf-ink)',
  '--muted-foreground': 'var(--nf-ink-muted)',
  '--primary': 'var(--nf-accent)',
  '--accent': 'var(--nf-accent)',
  '--ring': 'var(--nf-accent)',
  '--sidebar-primary': 'var(--nf-accent)',
  '--sidebar-ring': 'var(--nf-accent)',
  '--primary-foreground': 'var(--nf-ink-inverse)',
  '--accent-foreground': 'var(--nf-ink-inverse)',
  '--state-foreground': 'var(--nf-ink-inverse)',
  '--destructive': 'var(--nf-status-stopping)',
  '--success': 'var(--nf-status-running)',
  '--warning': 'var(--nf-status-starting)',
  '--caution': 'var(--nf-status-caution)',
  '--sidebar': 'var(--nf-surface-1)',
  '--sidebar-accent': 'var(--nf-surface-2)',
  '--selection': 'var(--nf-accent)',
  '--terminal-selection': 'var(--nf-accent)',
  '--editor-selection': 'var(--nf-accent)',
  '--editor-caret': 'var(--nf-accent)',
};

for (const [name, expected] of Object.entries(expectedHostMappings)) {
  expect(base.get(name) === expected, `.dark maps ${name} to ${base.get(name)}; expected ${expected}`);
  expect(expected.startsWith('var(--nf-'), `.dark maps ${name} to a non-raw value; expected a --nf-* reference`);
}

const expectedTones = {
  rosy: { surface1: '#1b181e', surface2: '#221e25', surface3: '#16131a', accent: '#92828d' },
  ebony: { surface1: '#171a17', surface2: '#1d211c', surface3: '#121512', accent: '#93a08b' },
  taupe: { surface1: '#1c1818', surface2: '#241f1f', surface3: '#161212', accent: '#a89695' },
  indigo: { surface1: '#16151d', surface2: '#1c1b26', surface3: '#111019', accent: '#a79fd6' },
  lavender: { surface1: '#171922', surface2: '#1e2130', surface3: '#11131a', accent: '#9aa4bb' },
};
const expectedToneNames = Object.keys(expectedTones);
const allowedToneTokens = new Set([
  '--nf-surface-1',
  '--nf-surface-2',
  '--nf-surface-3',
  '--nf-accent',
  '--theme-color',
]);

const toneSelectors = [...rules.keys()].filter((selector) => selector.startsWith('[data-nf-tone='));
expect(toneSelectors.length === 5, `expected exactly five tone blocks; found ${toneSelectors.length}`);

let checks = 0;
for (const [tone, expected] of Object.entries(expectedTones)) {
  const selector = `[data-nf-tone='${tone}']`;
  const toneTokens = rules.get(selector);
  expect(toneTokens !== undefined, `${selector} block is missing`);
  expect(outputRules.has(selector), `${selector} is missing from dist/theme.css`);
  if (!toneTokens) continue;

  requireTokens(toneTokens, selector, ['--nf-surface-1', '--nf-surface-2', '--nf-surface-3', '--nf-accent', '--theme-color']);
  for (const name of toneTokens.keys()) {
    expect(allowedToneTokens.has(name), `${selector} sets ${name}; tone blocks may only set raw NuFrame values`);
  }

  const exactToneValues = {
    '--nf-surface-1': expected.surface1,
    '--nf-surface-2': expected.surface2,
    '--nf-surface-3': expected.surface3,
    '--nf-accent': expected.accent,
    '--theme-color': expected.surface3,
  };
  for (const [name, value] of Object.entries(exactToneValues)) {
    expect(toneTokens.get(name) === value, `${selector} must set ${name}: ${value}; got ${toneTokens.get(name)}`);
  }

  const effective = new Map([...base, ...toneTokens]);
  const surface3 = resolveHex(effective, '--nf-surface-3', `${tone} surface-3`);
  const themeColor = resolveHex(effective, '--theme-color', `${tone} theme-color`);
  if (surface3 !== null && themeColor !== null) {
    expect(themeColor === surface3, `${tone}: --theme-color must equal --nf-surface-3 (${surface3})`);
  }

  const surfaces = ['--background', '--card', '--popover', '--secondary'];
  for (const surface of surfaces) {
    checks += audit(effective, tone, '--foreground', surface, 4.5);
    checks += audit(effective, tone, '--muted-foreground', surface, 4.5);
    checks += audit(effective, tone, '--primary', surface, 4.5);
    checks += audit(effective, tone, '--accent', surface, 4.5);
    checks += audit(effective, tone, '--destructive', surface, 4.5);
    checks += audit(effective, tone, '--success', surface, 4.5);
    checks += audit(effective, tone, '--warning', surface, 4.5);
    checks += audit(effective, tone, '--caution', surface, 4.5);
    checks += audit(effective, tone, '--chart-1', surface, 3);
    checks += audit(effective, tone, '--chart-2', surface, 3);
    checks += audit(effective, tone, '--chart-3', surface, 3);
    checks += audit(effective, tone, '--chart-4', surface, 3);
    checks += audit(effective, tone, '--chart-5', surface, 3);
  }

  checks += audit(effective, tone, '--primary-foreground', '--primary', 4.5);
  checks += audit(effective, tone, '--accent-foreground', '--accent', 4.5);
  checks += audit(effective, tone, '--state-foreground', '--destructive', 4.5);
  checks += audit(effective, tone, '--state-foreground', '--success', 4.5);
  checks += audit(effective, tone, '--state-foreground', '--warning', 4.5);
  checks += audit(effective, tone, '--state-foreground', '--caution', 4.5);
  checks += audit(effective, tone, '--selection-foreground', '--selection', 4.5);
  checks += audit(effective, tone, '--terminal-foreground', '--terminal-background', 4.5);
  checks += audit(effective, tone, '--terminal-selection-foreground', '--terminal-selection', 4.5);
  checks += audit(effective, tone, '--editor-foreground', '--editor-background', 4.5);
  checks += audit(effective, tone, '--editor-muted', '--editor-background', 4.5);
  checks += audit(effective, tone, '--editor-selected-foreground', '--editor-selection', 4.5);
  checks += audit(effective, tone, '--scrollbar-thumb', '--card', 3);

  for (const syntax of [
    '--editor-syntax-keyword',
    '--editor-syntax-name',
    '--editor-syntax-function',
    '--editor-syntax-constant',
    '--editor-syntax-definition',
    '--editor-syntax-type',
    '--editor-syntax-operator',
    '--editor-syntax-string',
    '--editor-syntax-invalid',
  ]) {
    checks += audit(effective, tone, syntax, '--editor-background', 3);
  }
}

const expectedDensities = {
  comfortable: { '--nf-space-card': '20px', '--nf-gap': '18px' },
  compact: { '--nf-space-card': '16px', '--nf-gap': '14px' },
};
const densitySelectors = [...rules.keys()].filter((selector) => selector.startsWith('[data-nf-density='));
expect(densitySelectors.length === 2, `expected both density blocks; found ${densitySelectors.length}`);

for (const [density, expected] of Object.entries(expectedDensities)) {
  const selector = `[data-nf-density='${density}']`;
  const rule = rules.get(selector);
  expect(rule !== undefined, `${selector} block is missing`);
  expect(outputRules.has(selector), `${selector} is missing from dist/theme.css`);
  if (!rule) continue;

  expect(rule.size === Object.keys(expected).length, `${selector} must only change spacing tokens`);
  for (const [name, value] of Object.entries(expected)) {
    expect(rule.get(name) === value, `${selector} must set ${name}: ${value}; got ${rule.get(name)}`);
  }
}

const expectedBackgrounds = ['wash', 'grid', 'weave', 'glow', 'none'];
const backgroundSelectors = [...rules.keys()].filter((selector) => selector.startsWith('[data-nf-bg='));
expect(backgroundSelectors.length === 5, `expected exactly five background blocks; found ${backgroundSelectors.length}`);
const backgroundImages = new Map();

// The theme's attribute rule must outrank NuCards' per-egg .ncd-bg-* rule
// even when the extension stylesheet is loaded after the theme.
const selectorSpecificity = (selector) => {
  const ids = (selector.match(/#[\w-]+/g) ?? []).length;
  const classes = (selector.match(/\.[\w-]+|\[[^\]]+\]|:(?!:)[\w-]+/g) ?? []).length;
  const elements = (selector.match(/(^|[\s>+~])[a-z][\w-]*|::[\w-]+/gi) ?? []).length;
  return ids * 10000 + classes * 100 + elements;
};

for (const preset of expectedBackgrounds) {
  const selector = `[data-nf-bg='${preset}'] .ncd-card::before`;
  const helperSelector = `.nf-bg-${preset}::before`;
  const rule = rules.get(selector);
  const helper = rules.get(helperSelector);

  expect(rule !== undefined, `${selector} is missing; the panel setting has no live rule`);
  expect(helper !== undefined, `${helperSelector} helper class is missing`);
  expect(outputRules.has(selector), `${selector} is missing from dist/theme.css`);
  expect(outputRules.has(helperSelector), `${helperSelector} is missing from dist/theme.css`);
  if (!rule) continue;

  const image = rule.get('background-image');
  expect(typeof image === 'string' && image.length > 0, `${selector} has no background-image`);
  expect(rule.has('mask-image'), `${selector} must reset the mask explicitly`);
  expect(rule.has('-webkit-mask-image'), `${selector} must reset the webkit mask explicitly`);
  expect(
    selectorSpecificity(selector) > selectorSpecificity(`.ncd-bg-${preset}::before`),
    `${selector} must outrank the per-egg .ncd-bg-${preset} rule`
  );
  if (helper && image !== undefined) {
    expect(helper.get('background-image') === image, `${helperSelector} must match ${selector}`);
  }

  if (preset === 'none') {
    expect(image === 'none', `${selector} must render a flat surface`);
  } else {
    expect(image !== 'none' && image.includes('gradient'), `${selector} must render a visible gradient`);
    expect(image.includes('var(--nf-accent)'), `${selector} must be built from the active tone accent`);
    expect(!backgroundImages.has(image), `${selector} duplicates the ${backgroundImages.get(image)} treatment`);
    backgroundImages.set(image, preset);
  }
}

expect(backgroundImages.size === 4, 'wash, grid, weave and glow must be four distinct treatments');

// NuCards consumes every emitted attribute through the shared contract:
// data-nf-tone is read directly, data-nf-bg targets .ncd-card::before, and
// data-nf-density supplies the --nf-space-card / --nf-gap tokens.
const nucardsClient = path.resolve(root, '..', 'nucards', 'src', 'client');
const nucardsThemePath = path.join(nucardsClient, 'theme.ts');
const nucardsStylesPath = path.join(nucardsClient, 'styles.css');
const nucardsTheme = fs.existsSync(nucardsThemePath) ? fs.readFileSync(nucardsThemePath, 'utf8') : '';
const nucardsStyles = fs.existsSync(nucardsStylesPath) ? fs.readFileSync(nucardsStylesPath, 'utf8') : '';

expect(fs.existsSync(nucardsThemePath), 'NuCards theme.ts is missing; the consumer contract cannot be verified');
expect(fs.existsSync(nucardsStylesPath), 'NuCards styles.css is missing; the consumer contract cannot be verified');
expect(nucardsTheme.includes("readAttr('data-nf-tone')"), 'NuCards must read data-nf-tone');
expect(nucardsStyles.includes('.ncd-card::before'), 'NuCards must expose the .ncd-card::before hook used by data-nf-bg');
expect(nucardsStyles.includes('var(--nf-space-card'), 'NuCards must consume --nf-space-card from data-nf-density');
expect(nucardsStyles.includes('var(--nf-gap'), 'NuCards must consume --nf-gap from data-nf-density');

if (failures.length > 0) {
  console.error(`NuFrame theme verification failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}

console.log('NuFrame theme verification passed.');
console.log(`- Manifest: theme v${manifest.version}, ${Object.keys(manifest.theme.settings).length} settings`);
console.log(`- Tones: ${expectedToneNames.join(', ')}`);
console.log(`- Backgrounds: ${expectedBackgrounds.join(', ')}`);
console.log(`- Densities: ${Object.keys(expectedDensities).join(', ')}`);
console.log('- NuCards contract: data-nf-tone, data-nf-bg, data-nf-density');
console.log(`- Global tokens: ${hostTokens.length}`);
console.log(`- Contrast checks: ${checks} passed`);
console.log(`- Stylesheet: dist/theme.css (${Buffer.byteLength(output)} bytes)`);
