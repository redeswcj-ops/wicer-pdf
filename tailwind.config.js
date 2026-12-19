/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'monospace'],
        signature: ['"Dancing Script"', '"Brush Script MT"', 'cursive'],
      },
      colors: {
        app: {
          canvas: 'rgb(var(--ui-canvas) / <alpha-value>)',
          topbar: 'rgb(var(--ui-topbar) / <alpha-value>)',
          panel: 'rgb(var(--ui-panel) / <alpha-value>)',
          card: 'rgb(var(--ui-card) / <alpha-value>)',
          hover: 'rgb(var(--ui-hover) / <alpha-value>)',
          border: 'rgb(var(--ui-border) / <alpha-value>)',
          borderstrong: 'rgb(var(--ui-border-strong) / <alpha-value>)',
          text: 'rgb(var(--ui-text) / <alpha-value>)',
          sec: 'rgb(var(--ui-text-sec) / <alpha-value>)',
          muted: 'rgb(var(--ui-text-muted) / <alpha-value>)',
          accent: 'rgb(var(--ui-accent) / <alpha-value>)',
          accentsoft: 'rgb(var(--ui-accent-soft) / <alpha-value>)',
        },
      },
    },
  },
  plugins: [],
};
