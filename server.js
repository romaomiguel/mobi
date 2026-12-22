// Mobi — servidor para testar no seu PC.
// Na internet o app fica no GitHub Pages e a chave fica na função do Supabase.
// Antes: "npm run build" (gera docs/). Para mexer na tela com recarga automática, use "npm run dev".
import "dotenv/config";
import express from "express";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:https";
import { networkInterfaces } from "node:os";
import { atender, VOZES_MICROSOFT, vozMicrosoft, limparParaMicrosoft } from "./supabase/functions/mobi-sessao/config.js";

// Vozes da Microsoft no PC: com AZURE_FALA_CHAVE e AZURE_FALA_REGIAO no .env, usa o Azure (igual à função
// do Supabase). Sem eles, e com VOZ_EDGE preenchido, usa o Edge: grátis e sem cota, mas não oficial.
const AZURE = { chave: process.env.AZURE_FALA_CHAVE?.trim(), regiao: process.env.AZURE_FALA_REGIAO?.trim(), velocidade: process.env.AZURE_FALA_VELOCIDADE };
const USAR_EDGE = !(AZURE.chave && AZURE.regiao) && !!process.env.VOZ_EDGE?.trim();
async function falarEdge(texto, voz) {
  const { MsEdgeTTS, OUTPUT_FORMAT } = await import("msedge-tts");
  const tts = new MsEdgeTTS();
  await tts.setMetadata(voz, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);
  const { audioStream } = tts.toStream(limparParaMicrosoft(texto), { rate: process.env.VOZ_EDGE_VELOCIDADE || "+0%", pitch: process.env.VOZ_EDGE_TOM || "+0Hz" });
  const partes = [];
  for await (const c of audioStream) partes.push(c);
  tts.close?.();
  const audio = Buffer.concat(partes);
  if (!audio.length) throw new Error("Edge não devolveu áudio");
  return { audio: audio.toString("base64"), mime: "audio/mpeg", modelo: `edge:${voz}` };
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
    if (USAR_EDGE && req.body?.acao === "vozes") return res.json({ vozes: VOZES_MICROSOFT });
    const vozEdge = USAR_EDGE && vozMicrosoft(req.body?.voz);
    if (vozEdge && req.body?.acao === "falar" && String(req.body.texto || "").trim()) {
      try { return res.json(await falarEdge(req.body.texto, vozEdge)); }
      catch (e) { console.error("Voz do Edge falhou, usando a do Gemini:", e?.message || e); }
    }
    res.json(await atender(req.body, {
      chave: process.env.GEMINI_API_KEY,
      modeloAoVivo: process.env.GEMINI_MODEL,
      usarBusca: process.env.USAR_BUSCA !== "false",
      chaveDireta: process.env.PERMITIR_CHAVE_DIRETA === "true",
      azure: AZURE,
    }));
  } catch (erro) {
    console.error(`Falha (${req.body?.acao}):`, erro?.message || erro);
    const status = erro?.status === 429 ? 429 : erro?.publico ? erro.status : 500;
    res.status(status).json({ erro: String(erro?.message || erro).slice(0, 300) });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Mobi rodando em http://localhost:${PORT}${AZURE.chave && AZURE.regiao ? " | vozes da Microsoft: Azure" : USAR_EDGE ? " | vozes da Microsoft: Edge (teste)" : ""}`));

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
