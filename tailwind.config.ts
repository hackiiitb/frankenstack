import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          "Inter",
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "Roboto",
          "sans-serif",
        ],
        mono: [
          "JetBrains Mono",
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "Monaco",
          "Consolas",
          "monospace",
        ],
      },
      colors: {
        lab: {
          950: "#07090c",
          900: "#0c0f14",
          850: "#11151b",
          800: "#161b22",
          700: "#222a35",
          600: "#2f3a48",
        },
        bolt: {
          DEFAULT: "#a3e635",
          dim: "#65a30d",
        },
      },
      boxShadow: {
        stitch: "0 0 0 1px rgba(163, 230, 53, 0.15), 0 0 24px -6px rgba(163, 230, 53, 0.35)",
      },
      keyframes: {
        pulseLine: {
          "0%, 100%": { opacity: "0.35" },
          "50%": { opacity: "1" },
        },
        heartbeat: {
          "0%, 100%": { transform: "scale(1)" },
          "15%": { transform: "scale(1.18)" },
          "30%": { transform: "scale(1)" },
          "45%": { transform: "scale(1.1)" },
        },
        flow: {
          "0%": { strokeDashoffset: "24" },
          "100%": { strokeDashoffset: "0" },
        },
      },
      animation: {
        "pulse-line": "pulseLine 2.4s ease-in-out infinite",
        heartbeat: "heartbeat 1.6s ease-in-out infinite",
        flow: "flow 1.2s linear infinite",
      },
    },
  },
  plugins: [],
};

export default config;
