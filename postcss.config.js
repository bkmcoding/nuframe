import fs from 'node:fs';

// The workspace has one PostCSS config. Tailwind only runs for packages that
// actually ship a Tailwind config; NuCards is plain CSS.
const usesTailwind = ['tailwind.config.ts', 'tailwind.config.js', 'tailwind.config.mjs'].some((file) =>
  fs.existsSync(file)
);

export default {
  plugins: {
    ...(usesTailwind ? { tailwindcss: {} } : {}),
    autoprefixer: {},
  },
};
