export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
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
        serif: ['"Playfair Display"', 'Georgia', 'serif'],
        sans: ['Inter', 'Poppins', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
