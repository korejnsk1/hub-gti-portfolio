export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  darkMode: "class",
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      // Escala de texto: micro 11 · xs 12 · sm 14 · lg 18 (títulos de página). `micro` só define o
      // tamanho (a altura de linha continua a do contexto), para selo e contador não mudarem de altura.
      fontSize: {
        micro: "0.6875rem",
      },
      colors: {
        // Menu lateral (azul-marinho) e fundo da página no modo claro
        navy: { DEFAULT: "rgb(var(--navy, 20 33 61) / <alpha-value>)", line: "rgb(var(--navy-line, 34 51 90) / <alpha-value>)" },
        gray: {
          50: "rgb(var(--gray-50, 246 247 251) / <alpha-value>)", 100: "rgb(var(--gray-100, 238 240 246) / <alpha-value>)", 200: "rgb(var(--gray-200, 223 227 236) / <alpha-value>)", 300: "rgb(var(--gray-300, 199 205 219) / <alpha-value>)", 400: "rgb(var(--gray-400, 170 178 197) / <alpha-value>)",
          500: "rgb(var(--gray-500, 139 147 168) / <alpha-value>)", 600: "rgb(var(--gray-600, 90 98 122) / <alpha-value>)", 700: "rgb(var(--gray-700, 42 48 68) / <alpha-value>)", 800: "rgb(var(--gray-800, 30 35 51) / <alpha-value>)", 900: "rgb(var(--gray-900, 21 25 37) / <alpha-value>)", 950: "rgb(var(--gray-950, 11 14 22) / <alpha-value>)",
        },
        canvas: { DEFAULT: "rgb(var(--canvas, 230 234 242) / <alpha-value>)", deep: "rgb(var(--canvas-deep, 217 223 236) / <alpha-value>)" },
        // Linhas (bordas e divisores) com o modo escuro embutido: `border-line` no lugar do par
        // `border-slate-200 dark:border-gray-700`. Os valores ficam no index.css (:root e .dark).
        line: {
          DEFAULT: "rgb(var(--line) / <alpha-value>)",   // borda de controle e de painel
          soft: "rgb(var(--line-soft) / <alpha-value>)", // divisor dentro de um cartão
          strong: "rgb(var(--line-strong) / <alpha-value>)", // borda que precisa aparecer (hover, tracejado)
        },
        // Cores com variável e o valor normal de fallback: um tema de época (features/seasonal) troca só as variáveis
        brand: {
          50:  "rgb(var(--brand-50, 239 246 255) / <alpha-value>)",
          100: "rgb(var(--brand-100, 219 234 254) / <alpha-value>)",
          200: "rgb(var(--brand-200, 191 219 254) / <alpha-value>)",
          300: "rgb(var(--brand-300, 147 197 253) / <alpha-value>)",
          400: "rgb(var(--brand-400, 96 165 250) / <alpha-value>)",
          500: "rgb(var(--brand-500, 59 130 246) / <alpha-value>)",
          600: "rgb(var(--brand-600, 37 99 235) / <alpha-value>)",
          700: "rgb(var(--brand-700, 29 78 216) / <alpha-value>)",
          800: "rgb(var(--brand-800, 30 64 175) / <alpha-value>)",
          900: "rgb(var(--brand-900, 30 58 138) / <alpha-value>)",
          950: "rgb(var(--brand-950, 23 37 84) / <alpha-value>)",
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
