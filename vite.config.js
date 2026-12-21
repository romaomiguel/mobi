import { defineConfig } from "vite";
import preact from "@preact/preset-vite";

// O código-fonte fica em web/ e a build sai em docs/ (o GitHub Pages publica essa pasta).
export default defineConfig({
  root: "web",
  base: "./",
  plugins: [
    preact(),
    {
      // Em "npm run dev" o app conversa com o server.js local, não com o Supabase
      name: "mobi-api-local",
      apply: "serve",
      configureServer(server) {
        server.middlewares.use("/config.js", (_req, res) => {
          res.setHeader("Content-Type", "text/javascript");
          res.end("window.MOBI_API = '/api/sessao';");
        });
      },
    },
  ],
  build: { outDir: "../docs", emptyOutDir: true, target: "es2020" },
  server: { proxy: { "/api": "http://localhost:3000" } },
});
