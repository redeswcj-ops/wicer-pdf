/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: ['selector', '[data-theme="dark"]'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['-apple-system', 'BlinkMacSystemFont', '"SF Pro Text"', '"Segoe UI Variable Text"', '"Segoe UI"', 'system-ui', 'sans-serif'],
        mono: ['ui-monospace', '"SF Mono"', '"Cascadia Mono"', 'Consolas', 'monospace'],
        signature: ['"Dancing Script"', '"Brush Script MT"', 'cursive'],
      },
      // El color de relleno y el de texto difieren para cumplir contraste AA en ambos temas
      textColor: {
        app: {
          accent: 'rgb(var(--ui-accent-text) / <alpha-value>)',
          danger: 'rgb(var(--ui-danger-text) / <alpha-value>)',
        },
      },
      borderRadius: {
        DEFAULT: '8px',
        md: '8px',
        lg: '8px',
        xl: '12px',
        '2xl': '18px',
        '3xl': '18px',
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
          accenthover: 'rgb(var(--ui-accent-hover) / <alpha-value>)',
          danger: 'rgb(var(--ui-danger) / <alpha-value>)',
          dangerhover: 'rgb(var(--ui-danger-hover) / <alpha-value>)',
          dangersoft: 'rgb(var(--ui-danger-soft) / <alpha-value>)',
          warn: 'rgb(var(--ui-warn-text) / <alpha-value>)',
          warnsoft: 'rgb(var(--ui-warn-soft) / <alpha-value>)',
          ok: 'rgb(var(--ui-ok) / <alpha-value>)',
        },
      },
    },
  },
  plugins: [],
};
