/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      fontFamily: {
        display: ["'Space Grotesk'", "system-ui", "sans-serif"],
        body: ["'Source Sans 3'", "system-ui", "sans-serif"],
      },
      colors: {
        ink: {
          50: "#f7f8f9",
          100: "#e7eaee",
          200: "#cfd5dd",
          300: "#a9b3c1",
          400: "#7a879a",
          500: "#5a6678",
          600: "#465060",
          700: "#2f3744",
          800: "#1c222b",
          900: "#0f141a",
        },
        ember: {
          500: "#f97316",
          600: "#ea580c",
        },
        mint: {
          500: "#10b981",
          600: "#059669",
        },
      },
      boxShadow: {
        glow: "0 20px 40px -20px rgba(16, 185, 129, 0.5)",
      },
      keyframes: {
        pop: {
          "0%": { transform: "scale(0.98)", opacity: "0.7" },
          "100%": { transform: "scale(1)", opacity: "1" },
        },
        floaty: {
          "0%": { transform: "translateY(0px)" },
          "50%": { transform: "translateY(-6px)" },
          "100%": { transform: "translateY(0px)" },
        },
      },
      animation: {
        pop: "pop 220ms ease-out",
        floaty: "floaty 6s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
