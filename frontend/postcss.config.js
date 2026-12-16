// Tailwind v4 adds vendor prefixes and handles @import itself (no autoprefixer).
// The theme lives in src/index.css (@theme), not in a tailwind.config.js.
export default {
  plugins: {
    '@tailwindcss/postcss': {},
  },
}
