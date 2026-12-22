// Jeito econômico de conversar.
// O celular grava a fala e percebe sozinho quando a pessoa termina; a IA ouve o áudio e responde em
// texto (Gemini Flash-Lite, barato); a resposta vira voz (Gemini TTS ou, sem cota, a voz do celular).
import { api, relatarErro } from "../api.js";
import { querParar, mobiSeDespediu } from "../despedida.js";
import { dados } from "../dados.js";
import { aparar, textoDe } from "../historico.js";
import { abrirMicrofone, volumeDe, paraWavBase64 } from "../microfone.js";
import { criarVigia } from "../silencio.js";
import { ctxSom, garantirSom, base64ParaPCM, pcmParaBuffer } from "../som.js";
import { estado, mostrarLegenda, mostrarOuvido, status } from "../tela.js";

const FERRAMENTAS_DO_SERVIDOR = ["buscar_na_internet", "ver_tempo"];
const PAUSA_FIM_MS = 1000;   // silêncio que encerra a fala (gente mais velha pausa mais)
const FALA_MAX_MS = 30000;
const ECO_QUADROS = 3;       // ignora os primeiros 300 ms depois que o Mobi para de falar
const LIMITE_DESPEDIDA_MS = 25000;

let ativo = false, ocupado = false, geracao = 0, falaGeracao = 0;
let historico = [], fila = [];
let mic = null, ruido = null;
let vigia = criarVigia(), relogio = null;
let encerrarDepois = false, timerDespedida = null;
let cb = null, falhasSeguidas = 0;
let fonteAtual = null, vozIAPausadaAte = 0, falandoAgora = false;

// ---------- Ciclo ----------
async function iniciar(opcoes) {
  cb = opcoes;
  ativo = true; ocupado = false; geracao++;
  historico = []; fila = []; encerrarDepois = false; falhasSeguidas = 0; ruido = null;
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("Este navegador não libera o microfone.");
  mic = await abrirMicrofone();
  if (!ativo) { mic.fechar(); mic = null; return; }
  vigia.reiniciar();
  relogio = setInterval(vigiar, 2000);
  turno([opcoes.abertura, opcoes.fala].filter(Boolean).join("\n") || "(Oi)");
}

function parar() {
  geracao++; falaGeracao++;
  ativo = false; ocupado = false;
  pararVoz();
  mic?.fechar(); mic = null;
  clearInterval(relogio); relogio = null;
  clearTimeout(timerDespedida); timerDespedida = null;
}

function nota(texto, { daPessoa = false } = {}) {
  if (!ativo) return;
  if (daPessoa) pessoaFalou();
  if (ocupado) fila.push(texto); else turno(texto);
}

function pedirEncerrar() {
  encerrarDepois = true;
  clearTimeout(timerDespedida);
  timerDespedida = setTimeout(() => ativo && cb.encerrar(), LIMITE_DESPEDIDA_MS);
}

// Tocar no Mobi enquanto ele fala: ele para e já escuta
function interromper() {
  if (!ativo || !falandoAgora) return false;
  falaGeracao++;
  pararVoz();
  return true;
}

function pessoaFalou() {
  if (vigia.fase === 2) { encerrarDepois = false; clearTimeout(timerDespedida); }
  vigia.pessoa();
}

// ---------- Um turno: manda o que a pessoa disse, executa ferramentas, fala a resposta ----------
async function turno(entrada) {
  const g = geracao;
  if (mic) mic.ouvinte = null;
  ocupado = true;
  const turnoUsuario = { role: "user", parts: typeof entrada === "string" ? [{ text: entrada }] : entrada };
  historico.push(turnoUsuario);
  estado("pensando", "Pensando…");

  let fala = "";
  try {
    for (let volta = 0; volta < 5; volta++) {
      historico = aparar(historico);
      const r = await api({ acao: "conversar", contents: historico, memoria: cb.memoria() });
      if (g !== geracao) return;
      // o áudio vira texto no histórico: fica leve e a IA lembra do que foi dito
      if (r.transcricao !== undefined && turnoUsuario.parts.some((p) => p.inlineData)) {
        turnoUsuario.parts = [{ text: r.transcricao || "(fala que não deu para entender)" }];
        mostrarOuvido(r.transcricao);
        if (querParar(r.transcricao)) encerrarDepois = true; // não depende da IA lembrar de encerrar
      }
      const novos = Array.isArray(r.novos) ? r.novos : [];
      historico.push(...novos);
      for (const c of novos) if (c.role === "model") { const t = textoDe(c); if (t) fala += (fala ? " " : "") + t; }
      fala = fala.replace(/\[sil[eê]ncio\]/gi, "").trim(); // risada ou barulho: o Mobi fica quieto e segue ouvindo

      const ultimo = novos[novos.length - 1];
      if (!ultimo || ultimo.role !== "model") break;
      const chamadas = (ultimo.parts || []).filter((p) => p.functionCall && !FERRAMENTAS_DO_SERVIDOR.includes(p.functionCall.name));
      if (!chamadas.length) break;
      const respostas = [
        ...(r.respostasPendentes || []),
        ...chamadas.map(({ functionCall: fc }) => ({
          functionResponse: { ...(fc.id ? { id: fc.id } : {}), name: fc.name, response: cb.ferramenta({ name: fc.name, args: fc.args || {} }) },
        })),
      ];
      historico.push({ role: "user", parts: respostas });
      if (fala && chamadas.every((p) => p.functionCall.name === "encerrar_conversa")) break;
    }
    falhasSeguidas = 0;
  } catch (erro) {
    if (g !== geracao) return;
    console.error(erro);
    falhasSeguidas++;
    historico = historico.slice(0, Math.max(0, historico.indexOf(turnoUsuario)));
    if (erro.status === 429 || erro.status === 403 || erro.status === 413 || falhasSeguidas >= 2) {
      cb.encerrar(undefined, erro);
      return;
    }
    // uma falha só não derruba a conversa: pede para repetir e continua ouvindo
    fala = "";
    await falar("Desculpa, a internet falhou aqui. Pode falar de novo?", g, { soCelular: true });
  }

  if (fala && mobiSeDespediu(fala)) encerrarDepois = true;
  if (encerrarDepois && !fala) fala = `Tá bom${dados.nome ? ", " + dados.nome : ""}! É só chamar “Mobi” quando quiser.`;
  if (fala) await falar(fala, g);
  if (g !== geracao) return;
  ocupado = false;
  vigia.mobiFalando(false);

  if (encerrarDepois) return cb.encerrar();
  if (fila.length) return turno(fila.shift());
  ouvir();
}

// ---------- Ouvir: percebe sozinho quando a pessoa terminou de falar ----------
function ouvir() {
  if (!ativo || ocupado || !mic) return;
  const g = geracao;
  estado("ouvindo", "Pode falar, estou ouvindo");
  const antes = [], pedacos = [];
  let quadros = 0, acima = 0, falando = false, quadrosDeFala = 0, ultimoSom = 0, inicioFala = 0;

  mic.ouvinte = (q) => {
    if (g !== geracao || !ativo || ocupado) return;
    if (++quadros <= ECO_QUADROS) return;
    const volume = volumeDe(q);
    // o barulho de fundo é aprendido aos poucos e nunca a partir de uma fala alta
    if (ruido === null) ruido = Math.min(volume, 0.025);
    const limiar = Math.min(0.09, Math.max(0.018, ruido * 2.5));
    const agora = Date.now();

    if (!falando) {
      antes.push(q); if (antes.length > 4) antes.shift();
      if (volume < limiar) ruido = ruido * 0.9 + volume * 0.1;
      acima = volume > limiar ? acima + 1 : 0;
      if (acima >= 2) {
        falando = true; inicioFala = agora; ultimoSom = agora; quadrosDeFala = 0;
        pedacos.push(...antes);
        status.value = "Estou ouvindo…";
        pessoaFalou();
      }
      return;
    }
    pedacos.push(q);
    if (volume > limiar * 0.8) { ultimoSom = agora; quadrosDeFala++; pessoaFalou(); }
    if (agora - ultimoSom > PAUSA_FIM_MS || agora - inicioFala > FALA_MAX_MS) {
      if (quadrosDeFala < 3) { // foi só um barulho curto: continua esperando
        falando = false; pedacos.length = 0; acima = 0;
        status.value = "Pode falar, estou ouvindo";
        return;
      }
      mic.ouvinte = null;
      turno([{ inlineData: { mimeType: "audio/wav", data: paraWavBase64(pedacos) } }]);
    }
  };
}

// ---------- Silêncio ----------
function vigiar() {
  if (!ativo || ocupado || encerrarDepois) return;
  const o_que = vigia.tick();
  if (o_que !== "despedir") return;
  // despedida curta e fixa: sem perguntar nada, sem gastar um pedido à IA
  encerrarDepois = true;
  ocupado = true;
  if (mic) mic.ouvinte = null;
  const g = geracao;
  falar(`Tá bom${dados.nome ? ", " + dados.nome : ""}, fico por aqui. Quando quiser, é só chamar “Mobi”.`, g)
    .then(() => { if (g === geracao && ativo) cb.encerrar(); });
}

// ---------- Falar ----------
function limparTexto(t) {
  return t.replace(/\*+|#+|`+|_{2,}/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim();
}

// Primeira frase separada do resto: a voz começa assim que ela fica pronta.
// Só para as vozes da Microsoft, que não têm a cota pequena da voz do Gemini.
function dividir(texto) {
  const m = texto.match(/^(.{15,160}?[.!?])\s+(.+)$/s);
  return m && texto.length > 70 ? [m[1], m[2]] : [texto];
}

async function falar(texto, g, { soCelular = false } = {}) {
  texto = limparTexto(texto);
  if (!texto) return;
  const fg = ++falaGeracao;
  const vivo = () => g === geracao && fg === falaGeracao;
  // o texto só aparece quando a voz começa: escrito e falado chegam juntos
  let mostrou = false;
  const comecou = () => {
    if (mostrou) return;
    mostrou = true;
    mostrarLegenda(texto);
    estado("falando", "Mobi está falando");
  };
  vigia.mobiFalando(true);
  falandoAgora = true;
  try {
    if (!soCelular && !dados.vozCelular && Date.now() > vozIAPausadaAte) {
      const partes = String(dados.voz).startsWith("ms:") ? dividir(texto) : [texto];
      const pedidos = partes.map((p) => api({ acao: "falar", texto: p, voz: dados.voz }, { tempo: 20000, tentativas: 1 }));
      pedidos.forEach((p) => p.catch(() => {}));
      for (let i = 0; i < partes.length; i++) {
        try {
          const r = await pedidos[i];
          if (!vivo()) return;
          comecou();
          await tocarAudio(r.audio, r.mime);
          if (!vivo()) return;
        } catch (erro) {
          if (!vivo()) return;
          console.warn("Voz da IA indisponível, usando a do celular:", erro.message);
          relatarErro(Object.assign(new Error("Voz natural indisponível, usando a do celular"), { status: erro.status, detalhe: erro.detalhe }));
          vozIAPausadaAte = Date.now() + (erro.status === 429 ? 30 : 5) * 60 * 1000;
          comecou();
          await falarCelular(partes.slice(i).join(" "), vivo);
          return;
        }
      }
      return;
    }
    comecou();
    await falarCelular(texto, vivo);
  } finally {
    falandoAgora = false;
    vigia.mobiFalando(false);
  }
}

// Áudio comprimido (mp3/opus, ex.: voz do Edge no teste local) é decodificado pelo navegador;
// o do Gemini chega em PCM cru.
async function decodificar(base64, mime) {
  if (/mpeg|mp3|ogg|opus|webm/i.test(mime || "")) {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    return ctxSom().decodeAudioData(bytes.buffer);
  }
  const taxa = Number((mime || "").match(/rate=(\d+)/)?.[1]) || 24000;
  let pcm = base64ParaPCM(base64);
  // corta o silêncio do começo e do fim
  let ini = 0, fim = pcm.length;
  while (ini < fim && Math.abs(pcm[ini]) < 400) ini++;
  while (fim > ini && Math.abs(pcm[fim - 1]) < 400) fim--;
  pcm = pcm.subarray(Math.max(0, ini - Math.round(taxa * 0.03)), Math.min(pcm.length, fim + Math.round(taxa * 0.12)));
  return pcm.length ? pcmParaBuffer(pcm, taxa) : null;
}

async function tocarAudio(base64, mime) {
  garantirSom();
  const buf = await decodificar(base64, mime);
  if (!buf) return;
  await new Promise((resolve) => {
    const fonte = ctxSom().createBufferSource();
    fonte.buffer = buf;
    fonte.connect(ctxSom().destination);
    const seguranca = setTimeout(resolve, buf.duration * 1000 + 3000);
    fonte.onended = () => { clearTimeout(seguranca); if (fonteAtual === fonte) fonteAtual = null; resolve(); };
    fonteAtual = fonte;
    fonte.start();
  });
}

// Painel: tocar uma amostra da voz escolhida (fora de conversa)
export async function ouvirVoz(texto) {
  if (ativo) return false;
  try {
    const r = await api({ acao: "falar", texto, voz: dados.voz }, { tempo: 20000, tentativas: 1 });
    pararVoz();
    await tocarAudio(r.audio, r.mime);
    return true;
  } catch (e) {
    console.warn(e);
    return false;
  }
}

let vozDoCelular = null;
function escolherVoz() {
  if (vozDoCelular) return vozDoCelular;
  const vozes = speechSynthesis.getVoices().filter((v) => /^pt(-|_)BR/i.test(v.lang));
  vozDoCelular = vozes.find((v) => /natural|neural|online/i.test(v.name)) || vozes.find((v) => /google/i.test(v.name)) || vozes[0] || null;
  return vozDoCelular;
}
if (typeof speechSynthesis !== "undefined") speechSynthesis.addEventListener?.("voiceschanged", () => { vozDoCelular = null; });

function falarCelular(texto, vivo) {
  return new Promise((resolve) => {
    if (typeof speechSynthesis === "undefined") return resolve();
    speechSynthesis.cancel();
    const frases = texto.match(/[^.!?]+[.!?]*/g) || [texto];
    let i = 0;
    const seguranca = setTimeout(resolve, texto.length * 90 + 4000);
    const proxima = () => {
      if (!vivo() || i >= frases.length) { clearTimeout(seguranca); return resolve(); }
      const u = new SpeechSynthesisUtterance(frases[i++].trim());
      u.lang = "pt-BR"; u.rate = 0.95; u.pitch = 1.05;
      const v = escolherVoz(); if (v) u.voice = v;
      u.onend = proxima; u.onerror = proxima;
      speechSynthesis.speak(u);
    };
    proxima();
  });
}

function pararVoz() {
  try { fonteAtual?.stop(); } catch {}
  fonteAtual = null;
  if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
}

export const MotorEconomico = {
  iniciar, parar, nota, pedirEncerrar, interromper,
  get ativo() { return ativo; },
};
