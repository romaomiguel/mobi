// Microfone aberto durante a conversa inteira: entrega pedaços de 100 ms em PCM 16 kHz.
// Abrir uma vez só evita o atraso e o "pisca" do microfone a cada turno.
import { dados, salvarDados } from "./dados.js";

const URL_WORKLET = () => new URL("captura-worklet.js?v=2", document.baseURI).href;

export function marcarMicLiberado() {
  if (dados.micLiberado) return;
  dados.micLiberado = true;
  salvarDados();
}

async function montar(stream, taxa) {
  const ctx = taxa ? new AudioContext({ sampleRate: taxa }) : new AudioContext();
  try {
    await ctx.audioWorklet.addModule(URL_WORKLET());
    const no = new AudioWorkletNode(ctx, "captura");
    ctx.createMediaStreamSource(stream).connect(no); // Firefox recusa aqui se a taxa for diferente
    if (ctx.state === "suspended") await ctx.resume().catch(() => {});
    return { ctx, no };
  } catch (erro) {
    ctx.close().catch(() => {});
    throw erro;
  }
}

export async function abrirMicrofone() {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
  });
  marcarMicLiberado();
  let partes;
  try {
    partes = await montar(stream, 16000);
  } catch {
    try {
      partes = await montar(stream, null); // taxa do aparelho; o worklet reamostra
    } catch (erro) {
      stream.getTracks().forEach((t) => t.stop());
      throw erro;
    }
  }
  const mic = {
    ouvinte: null, // função que recebe cada Int16Array de 100 ms
    fechar() {
      mic.ouvinte = null;
      try { partes.no.disconnect(); } catch {}
      stream.getTracks().forEach((t) => t.stop());
      partes.ctx.close().catch(() => {});
    },
  };
  partes.no.port.onmessage = (e) => mic.ouvinte?.(new Int16Array(e.data));
  return mic;
}

export function volumeDe(q) {
  let soma = 0;
  for (let i = 0; i < q.length; i += 4) soma += q[i] * q[i];
  return Math.sqrt(soma / Math.ceil(q.length / 4)) / 32768;
}

export function paraWavBase64(pedacos, taxa = 16000) {
  const total = pedacos.reduce((n, p) => n + p.length, 0);
  const buf = new ArrayBuffer(44 + total * 2);
  const v = new DataView(buf);
  const txt = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  txt(0, "RIFF"); v.setUint32(4, 36 + total * 2, true); txt(8, "WAVE");
  txt(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, taxa, true); v.setUint32(28, taxa * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  txt(36, "data"); v.setUint32(40, total * 2, true);
  let o = 44;
  for (const p of pedacos) { new Int16Array(buf, o, p.length).set(p); o += p.length * 2; }
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
