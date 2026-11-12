import type { Config } from 'tailwindcss';

export default {
  prefix: 'ncd-',
  content: ['./src/**/*.{ts,tsx,html}'],
  theme: {
    extend: {
      colors: {
        'ncd-dark': '#0b0f19',
        'ncd-glass': 'rgba(18, 24, 38, 0.85)',
        'ncd-cyan': '#38bdf8',
      },
    },
  },
  plugins: [],
} satisfies Config;
