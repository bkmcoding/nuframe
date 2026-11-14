import type { Config } from 'tailwindcss';

export default {
  // NuConsole ships plain, scoped CSS. Preflight must never reset host elements.
  corePlugins: { preflight: false },
  prefix: 'nc-',
  content: ['./src/**/*.{ts,tsx,html}'],
  theme: { extend: {} },
  plugins: [],
} satisfies Config;
