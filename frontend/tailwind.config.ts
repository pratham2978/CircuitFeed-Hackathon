import type { Config } from "tailwindcss";
import animate from "tailwindcss-animate";

// Light "tactile paper" theme: these Tailwind scales are remapped so existing utility classes
// (text-slate-100 = strongest ink, bg-slate-900 = paper, sky = lime/olive accent) follow the Kavach palette.
const slate = { 50: "#18181B", 100: "#1F1F23", 200: "#27272A", 300: "#3F3F46", 400: "#52525B", 500: "#71717A", 600: "#A1A1AA", 700: "#D4D2C9", 800: "#EFECE3", 900: "#F7F6F1", 950: "#FFFFFF" };
const sky = { 50: "#18181B", 100: "#18181B", 200: "#27272A", 300: "#3F6212", 400: "#4D7C0F", 500: "#84CC16", 600: "#65A30D", 700: "#4D7C0F", 800: "#3F6212", 900: "#1A2E05" };
const emerald = { 200: "#14532D", 300: "#15803D", 400: "#16A34A", 500: "#22C55E" };
const amber = { 200: "#92400E", 300: "#B45309", 400: "#F59E0B", 500: "#F59E0B" };
const red = { 200: "#991B1B", 300: "#B91C1C", 400: "#EE6A55", 500: "#EE6A55" };
const indigo = { 300: "#6D28D9", 400: "#8B5CF6", 500: "#8B5CF6" };

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    container: { center: true, padding: "1.5rem", screens: { "2xl": "1400px" } },
    extend: {
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
        display: ["var(--font-display)", "Georgia", "serif"],
      },
      colors: {
        slate, sky, emerald, amber, red, indigo,
        ink: "#18181B",
        paper: "#F7F6F1",
        lime: { DEFAULT: "#DFFF3A", soft: "#D2F87A" },
        coral: { DEFAULT: "#EE6A55", soft: "#FFE2DC" },
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: { DEFAULT: "hsl(var(--primary))", foreground: "hsl(var(--primary-foreground))" },
        secondary: { DEFAULT: "hsl(var(--secondary))", foreground: "hsl(var(--secondary-foreground))" },
        destructive: { DEFAULT: "hsl(var(--destructive))", foreground: "hsl(var(--destructive-foreground))" },
        muted: { DEFAULT: "hsl(var(--muted))", foreground: "hsl(var(--muted-foreground))" },
        accent: { DEFAULT: "hsl(var(--accent))", foreground: "hsl(var(--accent-foreground))" },
        popover: { DEFAULT: "hsl(var(--popover))", foreground: "hsl(var(--popover-foreground))" },
        card: { DEFAULT: "hsl(var(--card))", foreground: "hsl(var(--card-foreground))" },
        outline: "hsl(var(--outline))",
      },
      borderRadius: { lg: "20px", md: "14px", sm: "8px" },
      boxShadow: {
        card: "0 4px 20px -2px rgba(24,24,27,0.05)",
        candy: "0 2px 0 rgba(0,0,0,0.06), inset 0 1px 0 rgba(255,255,255,0.7)",
        tactile: "0 2px 0 rgba(0,0,0,0.28), inset 0 1px 0 rgba(255,255,255,0.18)",
      },
      keyframes: {
        pulseDot: { "0%,100%": { opacity: "1" }, "50%": { opacity: "0.35" } },
      },
      animation: { "pulse-dot": "pulseDot 2s ease-in-out infinite" },
    },
  },
  plugins: [animate],
};

export default config;
