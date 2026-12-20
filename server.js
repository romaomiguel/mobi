// Mobi — servidor para testar no seu PC
// Na internet o app fica no GitHub Pages e o token vem da função do Supabase.
import "dotenv/config";
import express from "express";
import { montarSessao } from "./supabase/functions/mobi-sessao/config.js";

const app = express();

// No PC o app usa a rota local abaixo, em vez da função do Supabase
app.get("/config.js", (_req, res) => res.type("js").send("window.MOBI_API = '/api/sessao';"));
app.use(express.static("docs"));

app.get("/api/sessao", async (req, res) => {
  try {
    res.json(await montarSessao({
      chave: process.env.GEMINI_API_KEY,
      modelo: process.env.GEMINI_MODEL,
      voz: req.query.voz,
      usarBusca: process.env.USAR_BUSCA !== "false",
      chaveDireta: process.env.PERMITIR_CHAVE_DIRETA === "true",
    }));
  } catch (erro) {
    console.error("Falha ao abrir sessão:", erro?.message || erro);
    res.status(500).json({ erro: "Não consegui abrir a conversa agora." });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Mobi rodando em http://localhost:${PORT}`));
