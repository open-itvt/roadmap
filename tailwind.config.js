/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      colors: {
        bg: '#0B0C0E',
        surface: { DEFAULT: '#131418', 2: '#191A20' },
        line: { DEFAULT: '#23252B', strong: '#2A2D35' },
        field: '#0F1013',
        ink: { DEFAULT: '#ECEDEE', muted: '#9A9CA5', faint: '#6B6E78' },
        accent: { DEFAULT: '#7AA2FF', soft: '#A9C1FF' },
        lime: { DEFAULT: '#A9EA10' },
        amber: { soft: '#F0B46E' },
        danger: '#F26D6D',
      },
      borderRadius: { xl: '14px', '2xl': '18px', '3xl': '24px' },
      keyframes: {
        'fade-in': { from: { opacity: '0', transform: 'translateY(4px)' }, to: { opacity: '1', transform: 'none' } },
        'sheet-up': { from: { transform: 'translateY(100%)' }, to: { transform: 'none' } },
        'slide-in': { from: { transform: 'translateX(100%)' }, to: { transform: 'none' } },
      },
      animation: {
        'fade-in': 'fade-in .18s ease-out',
        'sheet-up': 'sheet-up .22s ease-out',
        'slide-in': 'slide-in .22s ease-out',
      },
    },
  },
  plugins: [],
}
