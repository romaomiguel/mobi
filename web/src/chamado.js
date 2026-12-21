// Chamar dizendo "Mobi". Usa o reconhecimento de voz do navegador: funciona com o app aberto e a tela ligada.
// Se a pessoa já fala junto ("Mobi, que dia é hoje?"), a pergunta vai direto.
import { dados, salvarDados } from "./dados.js";
import { normalizar } from "./util.js";

const Reconhecimento = typeof window !== "undefined" && (window.SpeechRecognition || window.webkitSpeechRecognition);
const PALAVRA = /\b(mobi|moby|mobe|mobbi|mobil|mob)\b/;
const PALAVRA_ORIGINAL = /^.*?\b(mobi|moby|mobe|mobbi|mobil|mob|móbi)\b[\s,.!?]*/i;

let rec = null, querOuvir = false, aoChamar = null;
let reinicios = [], esperaReinicio = 400, relogioReinicio = null;

export const chamadoDisponivel = () => Boolean(Reconhecimento);
export function chamadoLigado() {
  return chamadoDisponivel() && dados.chamarPorVoz !== false && dados.micLiberado === true && dados.configurado;
}

export function configurarChamado(fn) { aoChamar = fn; }

export function ouvirChamado() {
  if (!chamadoLigado() || rec || document.hidden || !aoChamar) return;
  querOuvir = true;
  const r = new Reconhecimento();
  rec = r;
  r.lang = "pt-BR";
  r.continuous = true;
  r.interimResults = true;
  let ouviuMobi = false, espera = null;
  const comecouEm = Date.now();

  const disparar = (texto) => {
    clearTimeout(espera);
    const depois = normalizar(texto).split(PALAVRA).pop().replace(/^[\s,.!?]+/, "").trim();
    pararChamado();
    aoChamar(depois.length > 3 ? texto.replace(PALAVRA_ORIGINAL, "").trim() : "");
  };

  r.onresult = (ev) => {
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      const texto = ev.results[i][0].transcript;
      if (!PALAVRA.test(normalizar(texto))) continue;
      if (ev.results[i].isFinal) return disparar(texto);
      if (!ouviuMobi) { // espera um pouquinho para pegar a pergunta junto
        ouviuMobi = true;
        espera = setTimeout(() => disparar(texto), 1800);
      }
    }
  };
  r.onerror = (ev) => {
    if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
      dados.micLiberado = false;
      salvarDados();
      querOuvir = false;
    }
  };
  r.onend = () => {
    if (rec === r) rec = null;
    if (!querOuvir) return;
    // o navegador para sozinho de tempos em tempos; se parar rápido demais, espera mais (evita bipes seguidos)
    const agora = Date.now();
    reinicios = [...reinicios.filter((t) => agora - t < 60000), agora];
    esperaReinicio = agora - comecouEm < 3000 ? Math.min(esperaReinicio * 2, 30000) : 400;
    if (reinicios.length > 12) esperaReinicio = Math.max(esperaReinicio, 15000);
    clearTimeout(relogioReinicio);
    relogioReinicio = setTimeout(ouvirChamado, esperaReinicio);
  };
  try { r.start(); } catch { rec = null; }
}

export function pararChamado() {
  querOuvir = false;
  clearTimeout(relogioReinicio);
  if (rec) { try { rec.abort(); } catch {} rec = null; }
}

export const ouvindoChamado = () => Boolean(rec);

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { const quer = querOuvir; pararChamado(); querOuvir = quer; }
    else if (querOuvir || chamadoLigado()) setTimeout(ouvirChamado, 300);
  });
}
