const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        bg: token('bg'),
        surface: token('surface'),
        sunken: token('sunken'),
        line: token('line'),
        ink: token('ink'),
        muted: token('muted'),
        faint: token('faint'),
        accent: token('accent'),
        'accent-deep': token('accent-deep'),
        'accent-ink': token('accent-ink'),
        'accent-soft': token('accent-soft'),
        personal: token('personal'),
        professional: token('professional'),
        good: token('good'),
        warning: token('warning'),
        serious: token('serious'),
        critical: token('critical')
      },
      fontFamily: { sans: ['"Inter Variable"', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'] },
      boxShadow: {
        card: 'var(--shadow-card)',
        hover: 'var(--shadow-hover)',
        pop: 'var(--shadow-pop)'
      },
      // Every radius reads a design token, so the whole app's softness changes in index.css.
      borderRadius: {
        sm: 'var(--radius-sm)',
        md: 'var(--radius-sm)',
        lg: 'var(--radius-md)',
        xl: 'var(--radius-lg)',
        xl2: 'var(--radius-lg)',
        '2xl': 'var(--radius-xl)',
        full: 'var(--radius-pill)'
      },
      transitionTimingFunction: { soft: 'var(--ease)' }
    }
  },
  plugins: []
};
