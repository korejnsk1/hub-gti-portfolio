import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import legacy from "@vitejs/plugin-legacy";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const apiHost = env.VITE_API_HOST || "localhost";

  return {
    plugins: [
      react(),
      // Máquinas do órgão com navegador antigo: o bundle padrão (ES2020, <script type="module">) dá
      // SyntaxError e a página fica em branco. O plugin gera um segundo bundle (nomodule) com sintaxe
      // convertida e polyfills, baixado só por quem precisa; `modernPolyfills` cobre funções que faltam
      // em navegadores que já leem o bundle moderno (ex.: Object.hasOwn, String.replaceAll).
      legacy({
        targets: ["defaults", "chrome >= 49", "firefox >= 52", "safari >= 10", "edge >= 15", "not IE 11"],
        modernPolyfills: true,
      }),
    ],
    server: {
      port: 5173,
      host: "0.0.0.0",       // expõe na rede em todos os modos
      proxy: {
        "/api": `http://${apiHost}:3333`,
        "/socket.io": { target: `http://${apiHost}:3333`, ws: true },
      },
    },
  };
});
