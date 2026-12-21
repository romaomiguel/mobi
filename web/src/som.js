// Áudio de saída (voz do Mobi e sinais). Um só AudioContext, na taxa padrão do aparelho.
let contexto = null;

export function ctxSom() {
  if (!contexto) contexto = new AudioContext();
  return contexto;
}

export function garantirSom() {
  try {
    const c = ctxSom();
    if (c.state === "suspended") c.resume().catch(() => {});
  } catch {}
}

export const somBloqueado = () => contexto?.state === "suspended";

// Toque suave antes de um lembrete ou timer
export function tocarSinal() {
  try {
    garantirSom();
    const c = ctxSom(), t = c.currentTime;
    [660, 880, 660].forEach((f, i) => {
      const o = c.createOscillator(), g = c.createGain(), ini = t + i * 0.28;
      o.frequency.value = f; o.type = "sine";
      g.gain.setValueAtTime(0, ini);
      g.gain.linearRampToValueAtTime(0.28, ini + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, ini + 0.6);
      o.connect(g).connect(c.destination);
      o.start(ini); o.stop(ini + 0.65);
    });
  } catch {}
}

// Base64 <-> PCM
export function base64ParaPCM(base64) {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Int16Array(bytes.buffer, 0, Math.floor(bytes.length / 2));
}

export function bytesParaBase64(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function pcmParaBuffer(pcm, taxa) {
  const c = ctxSom();
  const buf = c.createBuffer(1, pcm.length, taxa);
  const canal = buf.getChannelData(0);
  for (let i = 0; i < pcm.length; i++) canal[i] = pcm[i] / 32768;
  return buf;
}
