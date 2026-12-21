// Mobi — servidor para testar no seu PC
// Na internet o app fica no GitHub Pages e a chave fica na função do Supabase.
import "dotenv/config";
import express from "express";
import { montarSessao, conversar, falar } from "./supabase/functions/mobi-sessao/config.js";

const app = express();
app.use(express.json({ limit: "1mb" }));

// No PC o app usa a rota local abaixo, em vez da função do Supabase
app.get("/config.js", (_req, res) => res.type("js").send("window.MOBI_API = '/api/sessao';"));
app.use(express.static("docs"));

const chave = () => process.env.GEMINI_API_KEY;

app.get("/api/sessao", async (req, res) => {
  try {
    res.json(await montarSessao({
      chave: chave(), modelo: process.env.GEMINI_MODEL, voz: req.query.voz,
      usarBusca: process.env.USAR_BUSCA !== "false",
      chaveDireta: process.env.PERMITIR_CHAVE_DIRETA === "true",
    }));
  } catch (erro) {
    console.error("Falha ao abrir sessão:", erro?.message || erro);
    res.status(500).json({ erro: "Não consegui abrir a conversa agora." });
  }
});

app.post("/api/sessao", async (req, res) => {
  try {
    const { acao } = req.body || {};
    if (acao === "conversar") return res.json(await conversar({ chave: chave(), contents: req.body.contents, memoria: req.body.memoria }));
    if (acao === "falar") return res.json(await falar({ chave: chave(), texto: req.body.texto, voz: req.body.voz }));
    res.status(400).json({ erro: "Ação desconhecida" });
  } catch (erro) {
    console.error("Falha:", erro?.message || erro);
    res.status(erro?.status === 429 ? 429 : 500).json({ erro: String(erro?.message || erro).slice(0, 300) });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Mobi rodando em http://localhost:${PORT}`));
