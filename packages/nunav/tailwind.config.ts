import type { Config } from 'tailwindcss';

export default {
  // NuNav ships plain, scoped CSS. Preflight must never reset host elements.
  corePlugins: { preflight: false },
  prefix: 'nn-',
  content: ['./src/**/*.{ts,tsx,html}'],
  theme: { extend: {} },
  plugins: [],
} satisfies Config;
