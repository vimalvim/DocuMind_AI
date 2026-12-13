/** Palette: ink-blue text, a single teal action colour, and a highlighter yellow reserved for
 *  cited passages (the product's signature: evidence is marked like text in a printed report). */
module.exports = {
  content: ["./src/**/*.{ts,tsx}"],
  corePlugins: { preflight: false }, // MUI's CssBaseline handles the reset
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: "#0F1B2D", soft: "#3C4A5E", faint: "#6B778A" },
        paper: { DEFAULT: "#F2F5F9", card: "#FFFFFF", line: "#D5DCE6" },
        teal: { DEFAULT: "#0B6E69", dark: "#07514D", tint: "#E1F1EF" },
        mark: { DEFAULT: "#FFE45C", tint: "#FFF6BF" },
        signal: "#B8322A",
      },
      fontFamily: {
        sans: ['"IBM Plex Sans"', "system-ui", "sans-serif"],
        serif: ['"Newsreader Variable"', "Georgia", "serif"],
      },
    },
  },
};
