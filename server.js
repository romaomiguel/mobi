// Mobi — servidor para testar no seu PC.
// Na internet o app fica no GitHub Pages e a chave fica na função do Supabase.
// Antes: "npm run build" (gera docs/). Para mexer na tela com recarga automática, use "npm run dev".
import "dotenv/config";
import express from "express";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:https";
import { networkInterfaces } from "node:os";
import { atender } from "./supabase/functions/mobi-sessao/config.js";

// Voz do Edge (Microsoft), só para teste no PC: grátis e sem cota, mas não é um serviço oficial.
// Ligue com VOZ_EDGE no .env (ex.: pt-BR-FranciscaNeural). Se falhar, usa a voz do Gemini.
const VOZ_EDGE = process.env.VOZ_EDGE?.trim();
async function falarEdge(texto) {
  const { MsEdgeTTS, OUTPUT_FORMAT } = await import("msedge-tts");
  const tts = new MsEdgeTTS();
  await tts.setMetadata(VOZ_EDGE, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);
  const seguro = String(texto).slice(0, 1200).replace(/[<>&]/g, " ");
  const { audioStream } = tts.toStream(seguro, { rate: process.env.VOZ_EDGE_VELOCIDADE || "+0%", pitch: process.env.VOZ_EDGE_TOM || "+0Hz" });
  const partes = [];
  for await (const c of audioStream) partes.push(c);
  tts.close?.();
  const audio = Buffer.concat(partes);
  if (!audio.length) throw new Error("Edge não devolveu áudio");
  return { audio: audio.toString("base64"), mime: "audio/mpeg", modelo: `edge:${VOZ_EDGE}` };
}

const app = express();
app.use(express.json({ limit: "2mb" }));

// No PC o app usa a rota local abaixo, em vez da função do Supabase
app.get("/config.js", (_req, res) => res.type("js").send("window.MOBI_API = '/api/sessao';"));
app.use(express.static("docs"));

// Erros que o celular manda durante o teste local
app.post("/api/registro", (req, res) => {
  const { texto, seguro, agente } = req.body || {};
  console.error(`
[celular] ${String(texto).slice(0, 800)}
  seguro=${seguro} | ${String(agente).slice(0, 160)}`);
  res.json({ ok: true });
});

app.post("/api/sessao", async (req, res) => {
  try {
    if (String(req.body?.acao || "").startsWith("push-")) return res.json({ chave: null }); // avisos com app fechado: só no Supabase
    if (VOZ_EDGE && req.body?.acao === "falar" && String(req.body.texto || "").trim()) {
      try { return res.json(await falarEdge(req.body.texto)); }
      catch (e) { console.error("Voz do Edge falhou, usando a do Gemini:", e?.message || e); }
    }
    res.json(await atender(req.body, {
      chave: process.env.GEMINI_API_KEY,
      modeloAoVivo: process.env.GEMINI_MODEL,
      usarBusca: process.env.USAR_BUSCA !== "false",
      chaveDireta: process.env.PERMITIR_CHAVE_DIRETA === "true",
    }));
  } catch (erro) {
    console.error(`Falha (${req.body?.acao}):`, erro?.message || erro);
    const status = erro?.status === 429 ? 429 : erro?.publico ? erro.status : 500;
    res.status(status).json({ erro: String(erro?.message || erro).slice(0, 300) });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Mobi rodando em http://localhost:${PORT}${VOZ_EDGE ? ` | voz: ${VOZ_EDGE} (Edge)` : ""}`));

// Teste no celular pela rede de casa: o microfone só funciona com https.
// Crie o certificado uma vez com "npm run certificado".
const PORTA_HTTPS = process.env.PORTA_HTTPS || 3443;
if (existsSync(".certificado/cert.pem")) {
  const credenciais = { key: readFileSync(".certificado/chave.pem"), cert: readFileSync(".certificado/cert.pem") };
  createServer(credenciais, app).listen(PORTA_HTTPS, () => {
    const ips = Object.values(networkInterfaces()).flat().filter((i) => i && i.family === "IPv4" && !i.internal);
    for (const i of ips) console.log(`No celular (mesmo Wi-Fi): https://${i.address}:${PORTA_HTTPS}`);
  });
}
