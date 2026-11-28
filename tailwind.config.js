/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      screens: {
        'xs': '480px',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['Fraunces', 'Georgia', 'serif'],
      },
      colors: {
        brand: {
          50:  '#EEF5F2',
          100: '#E3EEE9',
          200: '#C3DBD1',
          300: '#93BDAE',
          400: '#5E9884',
          500: '#2A7A66',
          600: '#1A6352',
          700: '#0E4D3F',
          800: '#0A3A30',
          900: '#082E26',
        },
        // Charte « Pâturage » (v2)
        pin: '#0E4D3F',
        pre: '#E3EEE9',
        ble: { DEFAULT: '#C8922A', light: '#FBF1DC', dark: '#8A5A0B' },
        laine: '#FAF7F1',
        encre: '#1C2321',
        ardoise: '#5B6461',
        filet: '#E7E1D6',
      },
    },
  },
  plugins: [],
};