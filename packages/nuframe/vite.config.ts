import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    lib: {
      entry: resolve(__dirname, 'src/client/index.tsx'),
      name: 'NuFrame',
      formats: ['es'],
      fileName: () => 'client.js',
    },
    rollupOptions: {
      external: [
        '@pterodactyl/sdk',
        'react',
        'react-dom',
        'react/jsx-runtime',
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
  },
});
