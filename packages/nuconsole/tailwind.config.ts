import type { Config } from 'tailwindcss';

export default {
  prefix: 'nc-',
  content: ['./src/**/*.{ts,tsx,html}'],
  theme: {
    extend: {
      colors: {
        nu: {
          bg: '#0a0c10',
          secondary: '#12161f',
          accent: '#06b6d4',
        },
      },
    },
  },
  plugins: [],
} satisfies Config;
