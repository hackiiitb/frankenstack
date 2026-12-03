import type { Config } from "tailwindcss";

/**
 * FrankenStack theme: "Galvanic". Warm ink-black surfaces, parchment text, a
 * copper accent for actions and selection, and emerald / amber / rose for state.
 *
 * The `zinc` and `lime` ramps are deliberately overridden: every component's
 * neutral (`zinc-*`) and accent (`lime-*`) classes resolve to the Galvanic
 * values, so the palette lives here and nowhere else. See DESIGN.md.
 */
const ash = {
  50: "#f8f4ee",
  100: "#eee7dc",
  200: "#e2d9cc",
  300: "#cdc2b3",
  400: "#b3a797",
  500: "#9a8e80",
  600: "#6b6157",
  700: "#3a332c",
  800: "#2a251f",
  850: "#1f1b17",
  900: "#181512",
  950: "#110f0d",
};

const copper = {
  50: "#fdf3ea",
  100: "#fae4d0",
  200: "#f6d3b5",
  300: "#f0b383",
  400: "#e8925a",
  500: "#d4743a",
  600: "#b05a28",
  700: "#8a4520",
  800: "#66331a",
  900: "#462413",
  950: "#2a150b",
};

const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      colors: {
        zinc: ash,
        lime: copper,
        copper,
        ash,
        lab: {
          950: ash[950],
          900: "#14110f",
          850: ash[850],
          800: ash[800],
          700: ash[700],
          600: ash[600],
        },
      },
      fontSize: {
        // Fixed product scale (ratio ~1.2): 11 · 12 · 14 · 16 · 20 · 24 · 30
        "2xs": ["0.6875rem", { lineHeight: "1rem" }],
      },
      transitionTimingFunction: {
        out: "cubic-bezier(0.16, 1, 0.3, 1)",
      },
      keyframes: {
        rise: {
          from: { opacity: "0", transform: "translateY(4px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        call: {
          "0%": { boxShadow: "0 0 0 0 rgb(var(--call) / 0.55)" },
          "100%": { boxShadow: "0 0 0 10px rgb(var(--call) / 0)" },
        },
      },
      animation: {
        rise: "rise 200ms cubic-bezier(0.16, 1, 0.3, 1) both",
        call: "call 900ms cubic-bezier(0.16, 1, 0.3, 1) 1",
      },
    },
  },
  plugins: [],
};

export default config;
