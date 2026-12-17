/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        mono: ['"Courier New"', 'Courier', 'monospace'],
        sans: ['"Inter"', 'system-ui', 'sans-serif'],
      },
      colors: {
        bg: 'var(--color-bg)',
        panel: 'var(--color-panel)',
        border: 'var(--color-border)',
        accent: 'var(--color-accent)',
        accentHover: 'var(--color-accent-hover)',
        text: 'var(--color-text)',
        textDim: 'var(--color-text-dim)',

        // Tracker Specific
        note: '#FFCC66',
        inst: '#73DACA',
        vol: '#7DCFFF',
        fx: '#F7768E',
        rowHighlight: 'rgba(255, 255, 255, 0.05)',
        rowCurrent: 'var(--color-accent)',
      }
    },
  },
  plugins: [],
}
