import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          crimson: '#ED1C24',
          maroon: '#8B0000',
          gold: '#FFCB05',
          deep: '#00572B',
          fresh: '#39641D',
          soft: '#F2EAE7',
          sand: '#E5CEC0',
          cream: '#FAF8F4',
          accent: '#EA6020',
        },
      },
      fontFamily: {
        serif: ['var(--font-playfair)', 'Georgia', 'serif'],
        sans: ['var(--font-inter)', 'var(--font-poppins)', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

export default config;
