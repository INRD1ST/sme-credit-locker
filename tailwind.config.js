/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Manrope', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'SFMono-Regular', 'Consolas', 'monospace'],
      },
      colors: {
        navy: {
          50: '#F2F6FB',
          100: '#E4ECF6',
          200: '#C5D5E9',
          300: '#96B0D1',
          400: '#6086B3',
          500: '#3C6494',
          600: '#2A4D79',
          700: '#1E3B61',
          800: '#152D4D',
          900: '#0E213C',
          950: '#08172B',
        },
        ink: '#0F1C2E',
      },
      boxShadow: {
        card: '0 1px 2px rgba(15, 28, 46, 0.04), 0 8px 24px -16px rgba(15, 28, 46, 0.14)',
        lift: '0 2px 4px rgba(15, 28, 46, 0.05), 0 18px 40px -20px rgba(15, 28, 46, 0.25)',
        modal: '0 24px 80px -24px rgba(8, 23, 43, 0.45)',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideUp: {
          '0%': { opacity: '0', transform: 'translateY(12px) scale(0.985)' },
          '100%': { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        slideInRight: {
          '0%': { opacity: '0', transform: 'translateX(18px)' },
          '100%': { opacity: '1', transform: 'translateX(0)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
        pulseSoft: {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.55' },
        },
      },
      animation: {
        fadeIn: 'fadeIn 0.18s ease-out',
        slideUp: 'slideUp 0.22s cubic-bezier(0.16, 1, 0.3, 1)',
        slideInRight: 'slideInRight 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
        shimmer: 'shimmer 1.8s linear infinite',
        pulseSoft: 'pulseSoft 1.8s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
