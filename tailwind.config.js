/** Colour names for the screens. The values are in src/index.css, once for dark and once for light. */
const named = (group, names) => Object.fromEntries(names.map(n => [n, `var(--${group}-${n})`]));

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: named('bg', ['main', 'sidebar', 'card', 'input', 'active']),
        text: named('text', ['primary', 'secondary', 'tertiary']),
        border: named('border', ['subtle', 'muted']),
        accent: { primary: 'rgb(var(--accent) / <alpha-value>)' },
      },
    },
  },
};
