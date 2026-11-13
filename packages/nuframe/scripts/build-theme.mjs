#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourcePath = path.join(root, 'src', 'theme.css');
const outputDirectory = path.join(root, 'dist');
const outputPath = path.join(outputDirectory, 'theme.css');

if (!fs.existsSync(sourcePath)) {
  console.error(`Missing theme source: ${sourcePath}`);
  process.exit(1);
}

try {
  const source = fs.readFileSync(sourcePath, 'utf8');
  const result = await postcss().process(source, { from: sourcePath, to: outputPath });
  const parsed = postcss.parse(source, { from: sourcePath });
  const classes = new Set();
  parsed.walkRules((rule) => {
    for (const selector of rule.selectors) {
      for (const match of selector.matchAll(/\.([a-zA-Z_][\w-]*)/g)) {
        if (match[1].startsWith('nf-')) classes.add(match[1]);
      }
    }
  });
  const sortedClasses = [...classes].sort();

  fs.rmSync(outputDirectory, { recursive: true, force: true });
  fs.mkdirSync(outputDirectory, { recursive: true });
  fs.writeFileSync(outputPath, result.css);
  // A child theme extending NuFrame needs the parent's own stylesheet and class
  // inventory, exactly as the SDK's defineThemeConfig emits them.
  fs.writeFileSync(path.join(outputDirectory, 'theme-source.css'), result.css);
  fs.writeFileSync(path.join(outputDirectory, 'classes.txt'), `${sortedClasses.join('\n')}\n`);
  fs.writeFileSync(
    path.join(outputDirectory, 'theme.json'),
    `${JSON.stringify({ parents: [] }, null, 4)}\n`
  );

  console.log(`Built ${path.relative(root, outputPath)} (${Buffer.byteLength(result.css)} bytes)`);
  console.log(`Built child-theme inputs: theme-source.css, classes.txt, theme.json`);
} catch (error) {
  console.error(`Theme build failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
