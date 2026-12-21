// Mobi — servidor para testar no seu PC.
// Na internet o app fica no GitHub Pages e a chave fica na função do Supabase.
// Antes: "npm run build" (gera docs/). Para mexer na tela com recarga automática, use "npm run dev".
import "dotenv/config";
import express from "express";
import { atender } from "./supabase/functions/mobi-sessao/config.js";

const app = express();
app.use(express.json({ limit: "2mb" }));

// No PC o app usa a rota local abaixo, em vez da função do Supabase
app.get("/config.js", (_req, res) => res.type("js").send("window.MOBI_API = '/api/sessao';"));
app.use(express.static("docs"));

app.post("/api/sessao", async (req, res) => {
  try {
    if (String(req.body?.acao || "").startsWith("push-")) return res.json({ chave: null }); // avisos com app fechado: só no Supabase
    res.json(await atender(req.body, {
      chave: process.env.GEMINI_API_KEY,
      modeloAoVivo: process.env.GEMINI_MODEL,
      usarBusca: process.env.USAR_BUSCA !== "false",
      chaveDireta: process.env.PERMITIR_CHAVE_DIRETA === "true",
    }));
  } catch (erro) {
    console.error("Falha:", erro?.message || erro);
    const status = erro?.status === 429 ? 429 : erro?.publico ? erro.status : 500;
    res.status(status).json({ erro: String(erro?.message || erro).slice(0, 300) });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Mobi rodando em http://localhost:${PORT}`));
