/** @type {import('tailwindcss').Config} */
const c = (name) => `rgb(var(--${name}) / <alpha-value>)`

export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ground: c('ground'),
        panel: c('panel'),
        panel2: c('panel-2'),
        ink: c('ink'),
        ink2: c('ink-2'),
        ink3: c('ink-3'),
        line: c('line'),
        line2: c('line-2'),
        sign: c('sign'),
        sign2: c('sign-2'),
        signink: c('sign-ink'),
        signink2: c('sign-ink-2'),
        signal: c('signal'),
        signalhover: c('signal-hover'),
        onsignal: c('on-signal'),
        signalsoft: c('signal-soft'),
        signalink: c('signal-ink'),
        ok: c('ok'),
        changed: c('changed'),
        failed: c('failed'),
        skipped: c('skipped'),
        // Solid chips and bands with white text on them: dark enough in both themes.
        okfill: c('ok-fill'),
        changedfill: c('changed-fill'),
        failedfill: c('failed-fill'),
      },
      fontFamily: {
        sans: ['Atkinson Hyperlegible', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'Consolas', 'monospace'],
      },
      borderRadius: { DEFAULT: '2px', sm: '2px', md: '3px' },
      // DESIGN.md: only floating things get a shadow, and always this one.
      boxShadow: { lg: '0 12px 28px -10px rgb(0 0 0 / 0.4)' },
      fontSize: {
        xs: ['12px', '16px'],
        sm: ['13px', '18px'],
        base: ['14px', '20px'],
        lg: ['16px', '22px'],
        xl: ['20px', '26px'],
        '2xl': ['26px', '30px'],
      },
    },
  },
  plugins: [],
}
