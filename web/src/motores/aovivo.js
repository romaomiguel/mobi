// Jeito "ao vivo" de conversar (Gemini Live): voz para voz, mais natural, gasta mais cota.
// A função do Supabase monta a configuração inteira (instruções + memória) e a trava dentro do
// token temporário: quem pegar o token não consegue usar a chave para outra coisa.
import { api } from "../api.js";
import { querParar, mobiSeDespediu } from "../despedida.js";
import { dados } from "../dados.js";
import { abrirMicrofone } from "../microfone.js";
import { criarVigia } from "../silencio.js";
import { ctxSom, garantirSom, base64ParaPCM, pcmParaBuffer, bytesParaBase64, somBloqueado } from "../som.js";
import { estado, mostrarLegenda, mostrarOuvido, status } from "../tela.js";

const WS = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.";
const WS_TOKEN = WS + "BidiGenerateContentConstrained?access_token=";
const WS_CHAVE = WS + "BidiGenerateContent?key="; // só no PC, com PERMITIR_CHAVE_DIRETA=true
const ERRO_COTA = /quota|exceeded|RESOURCE_EXHAUSTED|not found|not supported/i;
const LIMITE_DESPEDIDA_MS = 12000;

let ws = null, mic = null, micAtivo = false;
let proximoInicio = 0, fontes = [], novaFala = true, ignorarAteFimDoTurno = false;
let vigia = criarVigia(), relogio = null;
let encerrarAoTerminar = false, timerDespedida = null;
let cb = null, pedidoInicial = null, conversaAberta = false, reservas = [], legendaAtual = "";

function pedirSessao(modelo) {
  return api({ acao: "sessao", voz: dados.voz, memoria: cb.memoria(), ...(modelo ? { modelo } : {}) }, { tempo: 15000 });
}

function enviar(obj) { if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj)); }
function pedirAoMobi(texto) { enviar({ clientContent: { turns: [{ role: "user", parts: [{ text: texto }] }], turnComplete: true } }); }

// ---------- Silêncio ----------
let falaDaPessoa = "";
function vigiar() {
  if (!ws || encerrarAoTerminar || fontes.length) return;
  const o_que = vigia.tick();
  if (o_que === "perguntar") {
    pedirAoMobi("(A pessoa ficou em silêncio por um tempo. Pergunte de leve, em poucas palavras, se ela ainda está aí.)");
  } else if (o_que === "despedir") {
    pedirAoMobi("(A pessoa não respondeu. Despeça-se com carinho em uma frase curta, dizendo que é só chamar Mobi, e use encerrar_conversa.)");
    pedirEncerrar();
  }
}
function pessoaFalou() {
  if (vigia.fase === 2) { encerrarAoTerminar = false; clearTimeout(timerDespedida); }
  vigia.pessoa();
}
function pedirEncerrar() {
  encerrarAoTerminar = true;
  clearTimeout(timerDespedida);
  timerDespedida = setTimeout(() => ws && cb.encerrar(), LIMITE_DESPEDIDA_MS);
  talvezEncerrar();
}
function talvezEncerrar() {
  if (!encerrarAoTerminar || fontes.length) return;
  setTimeout(() => { if (encerrarAoTerminar && !fontes.length && ws) cb.encerrar(); }, 1500);
}

// ---------- Áudio ----------
function tocarPCM(base64) {
  garantirSom();
  const buf = pcmParaBuffer(base64ParaPCM(base64), 24000);
  const c = ctxSom();
  const fonte = c.createBufferSource();
  fonte.buffer = buf;
  fonte.connect(c.destination);
  proximoInicio = Math.max(proximoInicio, c.currentTime + 0.05);
  fonte.start(proximoInicio);
  proximoInicio += buf.duration;
  if (!fontes.length) vigia.mobiFalando(true);
  fontes.push(fonte);
  fonte.onended = () => {
    fontes = fontes.filter((f) => f !== fonte);
    if (!fontes.length && ws) {
      vigia.mobiFalando(false);
      estado("ouvindo", "Pode falar, estou ouvindo");
      talvezEncerrar();
    }
  };
  estado("falando", "Mobi está falando");
}
function pararSom() {
  fontes.forEach((f) => { f.onended = null; try { f.stop(); } catch {} });
  fontes = []; proximoInicio = 0;
  vigia.mobiFalando(false);
}

// ---------- Mensagens do Gemini ----------
async function aoReceber(evento) {
  const msg = JSON.parse(evento.data instanceof Blob ? await evento.data.text() : evento.data);
  if (msg.setupComplete) {
    micAtivo = true;
    estado("ouvindo", "Pode falar, estou ouvindo");
    vigia.reiniciar();
    clearInterval(relogio);
    relogio = setInterval(vigiar, 2000);
    if (pedidoInicial) pedirAoMobi(pedidoInicial);
    if (somBloqueado()) status.value = "Toque na tela para ouvir o Mobi";
    return;
  }
  if (msg.toolCall) {
    const functionResponses = msg.toolCall.functionCalls.map((ch) => ({ id: ch.id, name: ch.name, response: cb.ferramenta(ch) }));
    enviar({ toolResponse: { functionResponses } });
    return;
  }
  const sc = msg.serverContent;
  if (!sc) return;
  if (sc.interrupted) pararSom();
  if (sc.inputTranscription?.text?.trim()) {
    pessoaFalou();
    falaDaPessoa += sc.inputTranscription.text;
    mostrarOuvido(falaDaPessoa.trim());
  }
  if (!ignorarAteFimDoTurno) {
    for (const p of sc.modelTurn?.parts || []) if (p.inlineData?.data) tocarPCM(p.inlineData.data);
    if (sc.outputTranscription?.text) {
      legendaAtual = novaFala ? sc.outputTranscription.text : legendaAtual + sc.outputTranscription.text;
      mostrarLegenda(legendaAtual);
      novaFala = false;
    }
  }
  if (sc.turnComplete) {
    // não depende da IA lembrar de encerrar: confere a frase inteira da pessoa e a despedida do Mobi
    if (!encerrarAoTerminar && (querParar(falaDaPessoa) || mobiSeDespediu(legendaAtual))) pedirEncerrar();
    falaDaPessoa = "";
    novaFala = true; ignorarAteFimDoTurno = false;
  }
}


function conectar(sessao) {
  return new Promise((resolve, reject) => {
    conversaAberta = false;
    const sock = new WebSocket(sessao.token ? WS_TOKEN + encodeURIComponent(sessao.token) : WS_CHAVE + sessao.chave);
    ws = sock;
    sock.onopen = () => enviar({ setup: sessao.setup });
    sock.onmessage = (ev) => {
      if (ws !== sock) return;
      if (!conversaAberta) { conversaAberta = true; resolve(); }
      aoReceber(ev).catch((e) => console.error(e));
    };
    sock.onclose = async (e) => {
      if (ws !== sock) return;
      if (!conversaAberta && ERRO_COTA.test(e.reason || "") && reservas.length) {
        const modelo = reservas.shift();
        console.warn("Modelo sem cota, usando reserva:", modelo);
        try {
          const nova = await pedirSessao(modelo);
          if (ws !== sock) return;
          return conectar(nova).then(resolve, reject);
        } catch (erro) { console.error(erro); }
      }
      if (!conversaAberta) {
        ws = null;
        const erro = new Error("não conectou: " + (e.reason || e.code));
        if (ERRO_COTA.test(e.reason || "")) erro.status = 429;
        return reject(erro);
      }
      if (e.code !== 1000) console.warn("Conexão fechada:", e.code, e.reason);
      // sessões ao vivo têm tempo máximo; acaba com carinho em vez de travar
      cb.encerrar(e.code === 1000 ? undefined : "A conversa ficou longa e eu precisei respirar. Toque no Mobi para continuar.");
    };
  });
}

// ---------- Interface do motor ----------
async function iniciar(opcoes) {
  cb = opcoes;
  pedidoInicial = [opcoes.abertura, opcoes.fala].filter(Boolean).join("\n") || null;
  encerrarAoTerminar = false; novaFala = true; ignorarAteFimDoTurno = false; legendaAtual = "";
  const [sessao, m] = await Promise.all([pedirSessao(), abrirMicrofone()]);
  mic = m;
  reservas = Array.isArray(sessao.reservas) ? [...sessao.reservas] : [];
  mic.ouvinte = (q) => {
    if (!micAtivo || fontes.length) return; // no viva-voz o celular "ouviria" o próprio Mobi
    enviar({ realtimeInput: { audio: { data: bytesParaBase64(q.buffer), mimeType: "audio/pcm;rate=16000" } } });
  };
  await conectar(sessao);
}

function parar() {
  falaDaPessoa = "";
  const sock = ws; ws = null;
  if (sock && sock.readyState <= WebSocket.OPEN) sock.close(1000);
  pararSom();
  micAtivo = false;
  mic?.fechar(); mic = null;
  clearInterval(relogio); relogio = null;
  clearTimeout(timerDespedida); timerDespedida = null;
  encerrarAoTerminar = false;
}

function nota(texto, { daPessoa = false } = {}) {
  if (daPessoa) pessoaFalou();
  pedirAoMobi(texto);
}

// Tocar no Mobi enquanto ele fala: cala o resto desta resposta
function interromper() {
  if (!fontes.length) return false;
  ignorarAteFimDoTurno = true;
  pararSom();
  estado("ouvindo", "Pode falar, estou ouvindo");
  return true;
}

export const MotorAoVivo = {
  iniciar, parar, nota, pedirEncerrar, interromper,
  get ativo() { return Boolean(ws); },
};

