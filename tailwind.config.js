/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Source Sans 3"', 'system-ui', 'sans-serif'],
      },
      keyframes: {
        'fade-in': {
          from: { opacity: '0', transform: 'translateY(4px)' },
          to: { opacity: '1', transform: 'none' },
        },
      },
      animation: {
        'fade-in': 'fade-in 300ms ease-out',
      },
      colors: {
        ink: {
          50: '#FFFFFF',
          100: '#E8ECF3',
          200: '#CCD5E5',
          300: '#8AA0C4',
          400: '#5D7FB9',
          500: '#3B62A6',
          600: '#284F98',
          700: '#203F7D',
          800: '#193263',
          900: '#112344',
        },
        paper: {
          50: '#FBFBF8',
          100: '#F2F4F7',
        },
        success: {
          50: '#EDF7F1',
          500: '#3E9B66',
          700: '#2A6B47',
        },
        warning: {
          50: '#FDF6E7',
          500: '#C98A1B',
          700: '#8F6112',
        },
        error: {
          50: '#FCEEEE',
          500: '#C2443F',
          700: '#923230',
        },
      },
    },
  },
  plugins: [],
};
