export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  darkMode: "class",
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      colors: {
        // Menu lateral (azul-marinho) e fundo da página no modo claro
        navy: { DEFAULT: "#14213d", line: "#22335a" },
        gray: {
          50: "#f6f7fb", 100: "#eef0f6", 200: "#dfe3ec", 300: "#c7cddb", 400: "#aab2c5",
          500: "#8b93a8", 600: "#5a627a", 700: "#2a3044", 800: "#1e2333", 900: "#151925", 950: "#0b0e16",
        },
        canvas: { DEFAULT: "#e6eaf2", deep: "#d9dfec" },
        brand: {
          50:  "#eff6ff",
          100: "#dbeafe",
          200: "#bfdbfe",
          300: "#93c5fd",
          400: "#60a5fa",
          500: "#3b82f6",
          600: "#2563eb",
          700: "#1d4ed8",
          800: "#1e40af",
          900: "#1e3a8a",
          950: "#172554",
        },
      },
      boxShadow: {
        card: "0 1px 4px 0 rgb(0 0 0 / .09), 0 1px 2px -1px rgb(0 0 0 / .06)",
        "card-md": "0 4px 8px -1px rgb(0 0 0 / .10), 0 2px 4px -2px rgb(0 0 0 / .08)",
      },
    },
  },
  plugins: [],
};
