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
        app: 'var(--bg-app)',
        surface: {
          DEFAULT: 'var(--bg-surface)',
          elevated: 'var(--bg-surface-elevated)',
          hover: 'var(--bg-surface-hover)',
        },
        input: 'var(--bg-input)',
        border: {
          subtle: 'var(--border-subtle)',
          DEFAULT: 'var(--border-default)',
          focus: 'var(--border-focus)',
        },
        txt: {
          primary: 'var(--text-primary)',
          secondary: 'var(--text-secondary)',
          muted: 'var(--text-muted)',
        },
        accent: {
          DEFAULT: 'var(--accent-primary)',
          hover: 'var(--accent-hover)',
          subtle: 'var(--accent-subtle)',
          text: 'var(--accent-text)',
        },
        semantic: {
          success: 'var(--success)',
          'success-subtle': 'var(--success-subtle)',
          warning: 'var(--warning)',
          'warning-subtle': 'var(--warning-subtle)',
          danger: 'var(--danger)',
          'danger-subtle': 'var(--danger-subtle)',
        },
        // Legacy palette mapped to new tokens
        campus: {
          950: 'var(--bg-app)',
          900: 'var(--bg-app)',
          850: 'var(--bg-surface)',
          800: 'var(--bg-surface-elevated)',
          750: 'var(--bg-surface-hover)',
          700: 'var(--border-subtle)',
          600: 'var(--border-default)',
        },
        brand: {
          indigo: 'var(--accent-primary)',
          violet: 'var(--accent-primary)',
          blue: 'var(--accent-primary)',
          cyan: 'var(--accent-primary)',
          emerald: 'var(--success)',
          amber: 'var(--warning)',
          rose: 'var(--danger)',
        },
      },
      fontFamily: {
        sans: [
          '"Segoe UI Variable"',
          '"Segoe UI"',
          '-apple-system',
          'BlinkMacSystemFont',
          'Roboto',
          'system-ui',
          'sans-serif',
        ],
        mono: [
          '"Cascadia Code"',
          'Consolas',
          'ui-monospace',
          'SFMono-Regular',
          'Menlo',
          'monospace',
        ],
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
        fadeIn: 'fadeIn 0.18s cubic-bezier(0.22, 1, 0.36, 1)',
        slideDown: 'slideDown 0.18s cubic-bezier(0.22, 1, 0.36, 1)',
      },
    },
  },
  plugins: [],
}
