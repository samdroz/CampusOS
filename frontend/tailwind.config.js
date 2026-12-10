/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        app: 'var(--bg)',
        paper: 'var(--bg)',
        surface: {
          DEFAULT: 'var(--surface)',
          soft: 'var(--surface-soft)',
          elevated: 'var(--surface-soft)',
          hover: 'var(--surface-hover)',
        },
        input: 'var(--surface)',
        border: {
          subtle: 'var(--border)',
          DEFAULT: 'var(--border)',
          strong: 'var(--border-strong)',
          focus: 'var(--primary)',
        },
        ink: {
          DEFAULT: 'var(--ink)',
          2: 'var(--ink-2)',
          muted: 'var(--muted)',
        },
        txt: {
          primary: 'var(--ink)',
          secondary: 'var(--ink-2)',
          muted: 'var(--muted)',
        },
        primary: {
          DEFAULT: 'var(--primary)',
          hover: 'var(--primary-hover)',
          ink: 'var(--primary-ink)',
          tint: 'var(--primary-tint)',
          bg: 'var(--primary-bg)',
        },
        accent: {
          DEFAULT: 'var(--primary)',
          hover: 'var(--primary-hover)',
          subtle: 'var(--primary-bg)',
          text: 'var(--primary)',
        },
        saffron: {
          DEFAULT: 'var(--saffron)',
          bg: 'var(--saffron-bg)',
          ink: 'var(--saffron-ink)',
        },
        good: {
          DEFAULT: 'var(--good)',
          bg: 'var(--good-bg)',
        },
        warn: {
          DEFAULT: 'var(--warn)',
          bg: 'var(--warn-bg)',
        },
        risk: {
          DEFAULT: 'var(--risk)',
          bg: 'var(--risk-bg)',
        },
        semantic: {
          success: 'var(--good)',
          'success-subtle': 'var(--good-bg)',
          warning: 'var(--warn)',
          'warning-subtle': 'var(--warn-bg)',
          danger: 'var(--risk)',
          'danger-subtle': 'var(--risk-bg)',
        },
      },
      borderRadius: {
        card: '22px',
        inner: '14px',
        pill: '999px',
      },
      fontFamily: {
        display: ['"Space Grotesk"', '"Inter"', 'sans-serif'],
        sans: ['"Inter"', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'sans-serif'],
        mono: ['"Cascadia Code"', 'Consolas', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0', transform: 'translateY(4px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        slideDown: {
          '0%': { opacity: '0', transform: 'translateY(-4px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        fadeIn: 'fadeIn 0.18s ease-out',
        slideDown: 'slideDown 0.18s ease-out',
      },
    },
  },
  plugins: [],
};
