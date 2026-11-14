import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/**
 * Vite extracts imported CSS into a sibling file. The Panel loads the entry as
 * a native module, which does not fetch that file, so the entry waits for it
 * before setup. This mirrors the SDK's own Vite preset.
 */
function extensionStyles(): Plugin {
  return {
    name: 'nunav-extension-styles',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const styles = Object.values(bundle)
        .filter((output) => output.type === 'asset' && output.fileName.endsWith('.css'))
        .map((output) => output.fileName);
      const entry = Object.values(bundle).find((output) => output.type === 'chunk' && output.isEntry);

      if (entry?.type === 'chunk' && styles.length > 0) {
        const loader = `await Promise.all(${JSON.stringify(styles)}.map((file) => new Promise((resolve, reject) => {\n    const link = document.createElement('link');\n    link.rel = 'stylesheet';\n    link.href = new URL(file, import.meta.url).href;\n    link.onload = () => resolve();\n    link.onerror = () => { link.remove(); reject(new Error('Unable to load NuNav stylesheet: ' + file)); };\n    document.head.append(link);\n})));\n`;

        entry.code = loader + entry.code;
      }
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), extensionStyles()],
  build: {
    target: 'es2022',
    lib: {
      entry: resolve(__dirname, 'src/client/index.tsx'),
      name: 'NuNav',
      formats: ['es'],
      fileName: () => 'client.js',
    },
    rollupOptions: {
      external: [
        'react',
        'react-dom',
        'react/jsx-runtime',
        '@pterodactyl/sdk',
        '@tanstack/react-query',
      ],
      output: {
        assetFileNames: (assetInfo) => {
          if (assetInfo.name && assetInfo.name.endsWith('.css')) {
            return 'client.css';
          }
          return '[name].[ext]';
        },
        globals: {
          react: 'React',
          'react-dom': 'ReactDOM',
          '@pterodactyl/sdk': 'PterodactylSdk',
        },
      },
    },
    outDir: 'dist',
    emptyOutDir: true,
  },
});
