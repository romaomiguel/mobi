// Mobi — app do idoso: conversa por voz com o Gemini Live

const WS_TOKEN = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=";
const WS_CHAVE = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=";

// Se true, a pessoa pode interromper o Mobi falando por cima.
// Desligado: no viva-voz o celular costuma "ouvir" o próprio Mobi.
const PERMITIR_INTERROMPER = false;

// Se o modelo principal estiver sem cota, tenta estes, em ordem
const MODELOS_RESERVA = ["gemini-2.5-flash-native-audio-latest"];
const ERRO_COTA = /quota|exceeded|RESOURCE_EXHAUSTED|not found|not supported/i;

// Encerramento automático por silêncio
const SILENCIO_PERGUNTA_MS = 60 * 1000; // 1 min sem falar: Mobi pergunta se ainda está aí
const SILENCIO_ENCERRA_MS = 40 * 1000;  // mais 40 s sem resposta: Mobi se despede e encerra
const LIMITE_DESPEDIDA_MS = 12 * 1000;  // segurança: fecha mesmo se a despedida não chegar

const VOZES = {
  Achird: "Achird — amigável",
  Puck: "Puck — animado",
  Umbriel: "Umbriel — tranquilo",
  Sadachbia: "Sadachbia — alegre",
  Algieba: "Algieba — suave",
  Zubenelgenubi: "Zubenelgenubi — descontraído",
  Charon: "Charon — calmo, mais grave",
  Kore: "Kore — voz feminina",
};

const $ = (id) => document.getElementById(id);
const el = {
  botao: $("botao"), status: $("status"), legenda: $("legenda"), acao: $("acao"),
  encerrar: $("encerrar"), saudacao: $("saudacao"), ajustes: $("ajustes"),
};

// ---------- Dados guardados no celular ----------
const CHAVE_DADOS = "mobi-dados";
function lerDados() {
  try {
    return { nome: "", voz: "Achird", contatos: [], memoria: [], chamarPorVoz: true, ...JSON.parse(localStorage.getItem(CHAVE_DADOS) || "{}") };
  } catch { return { nome: "", voz: "Achird", contatos: [], memoria: [] }; }
}
function salvarDados(d) {
  try { localStorage.setItem(CHAVE_DADOS, JSON.stringify(d)); } catch {}
}
let dados = lerDados();

function blocoMemoria() {
  const linhas = ["MEMÓRIA (o que você já sabe desta pessoa)"];
  linhas.push(dados.nome ? `- Nome / como chamar: ${dados.nome}` : "- Você AINDA NÃO sabe o nome dela.");
  if (dados.contatos.length) {
    linhas.push("- Família cadastrada: " + dados.contatos.map((c) => `${c.nome}${c.parentesco ? ` (${c.parentesco})` : ""}`).join(", "));
  } else {
    linhas.push("- Nenhum contato da família cadastrado ainda. Se ela quiser mandar mensagem ou ligar, explique que o filho ou neto pode cadastrar nos Ajustes.");
  }
  dados.memoria.forEach((f) => linhas.push(`- ${f}`));
  const hoje = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  const hora = new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  linhas.push(`- Agora é ${hoje}, ${hora}.`);
  return linhas.join("\n");
}

// ---------- Tela ----------
function estado(nome, texto) {
  document.body.className = nome;
  el.status.textContent = texto;
  el.encerrar.hidden = nome === "parado";
}

function atualizarSaudacao() {
  const h = new Date().getHours();
  const s = h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
  el.saudacao.textContent = dados.nome ? `${s}, ${dados.nome}!` : `${s}!`;
}
atualizarSaudacao();

// ---------- Áudio ----------
let ws = null, micStream = null, ctxMic = null, ctxSom = null, worklet = null, wakeLock = null;
let proximoInicio = 0, fontesTocando = [], novaFala = true;
let ultimaAtividade = Date.now(), faseSilencio = 0, relogioSilencio = null;
let encerrarAoTerminar = false, timerDespedida = null;

function marcarAtividade() {
  // Se o Mobi ia encerrar por silêncio e a pessoa respondeu, continua a conversa
  if (faseSilencio === 2) {
    encerrarAoTerminar = false;
    clearTimeout(timerDespedida);
  }
  ultimaAtividade = Date.now();
  faseSilencio = 0;
}

function pedirAoMobi(texto) {
  enviar({ clientContent: { turns: [{ role: "user", parts: [{ text: texto }] }], turnComplete: true } });
}

function vigiarSilencio() {
  if (!ws || encerrarAoTerminar || fontesTocando.length) return;
  const parado = Date.now() - ultimaAtividade;
  if (faseSilencio === 0 && parado > SILENCIO_PERGUNTA_MS) {
    faseSilencio = 1;
    ultimaAtividade = Date.now();
    pedirAoMobi("(A pessoa ficou em silêncio por um tempo. Pergunte de leve, em poucas palavras, se ela ainda está aí.)");
  } else if (faseSilencio === 1 && parado > SILENCIO_ENCERRA_MS) {
    faseSilencio = 2;
    pedirAoMobi("(A pessoa não respondeu. Despeça-se com carinho em uma frase curta, dizendo que é só tocar em você para conversar de novo, e use encerrar_conversa.)");
    agendarEncerramento();
  }
}

// Fecha quando a despedida terminar de tocar (ou pelo limite de segurança)
function agendarEncerramento() {
  encerrarAoTerminar = true;
  clearTimeout(timerDespedida);
  timerDespedida = setTimeout(() => encerrar("Até mais! Toque no Mobi quando quiser."), LIMITE_DESPEDIDA_MS);
}
function talvezEncerrar() {
  if (!encerrarAoTerminar || fontesTocando.length) return;
  setTimeout(() => {
    if (encerrarAoTerminar && !fontesTocando.length) encerrar("Até mais! Toque no Mobi quando quiser.");
  }, 1500); // espera um pouco caso ainda venha áudio
}

function paraBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function tocarPCM(base64) {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const pcm = new Int16Array(bytes.buffer);
  const buf = ctxSom.createBuffer(1, pcm.length, 24000);
  const canal = buf.getChannelData(0);
  for (let i = 0; i < pcm.length; i++) canal[i] = pcm[i] / 32768;

  const fonte = ctxSom.createBufferSource();
  fonte.buffer = buf;
  fonte.connect(ctxSom.destination);
  proximoInicio = Math.max(proximoInicio, ctxSom.currentTime + 0.05);
  fonte.start(proximoInicio);
  proximoInicio += buf.duration;
  fontesTocando.push(fonte);
  fonte.onended = () => {
    fontesTocando = fontesTocando.filter((f) => f !== fonte);
    ultimaAtividade = Date.now(); // conta o silêncio a partir do fim da fala do Mobi
    if (!fontesTocando.length && ws) {
      estado("ouvindo", "Pode falar, estou ouvindo");
      talvezEncerrar();
    }
  };
  estado("falando", "Mobi está falando");
}

function pararSom() {
  fontesTocando.forEach((f) => { try { f.stop(); } catch {} });
  fontesTocando = [];
  proximoInicio = 0;
}

// ---------- Ferramentas ----------
function normalizar(t) {
  return (t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
}
function acharContato(nome) {
  const alvo = normalizar(nome);
  return dados.contatos.find((c) => {
    const n = normalizar(c.nome), p = normalizar(c.parentesco);
    return n && (n.includes(alvo) || alvo.includes(n) || (p && alvo.includes(p)));
  });
}
function mostrarAcao(html) {
  el.acao.innerHTML = html;
  el.acao.hidden = false;
}
function telefone(t) {
  const d = (t || "").replace(/\D/g, "");
  return d.startsWith("55") ? d : "55" + d;
}

function executarFerramenta({ name, args = {} }) {
  if (name === "encerrar_conversa") {
    agendarEncerramento();
    talvezEncerrar();
    return { result: "ok" };
  }
  if (name === "salvar_nome") {
    dados.nome = String(args.nome || "").trim().slice(0, 40);
    salvarDados(dados);
    atualizarSaudacao();
    return { result: "ok" };
  }
  if (name === "lembrar") {
    const fato = String(args.fato || "").trim().slice(0, 160);
    if (fato && !dados.memoria.includes(fato)) {
      dados.memoria.push(fato);
      dados.memoria = dados.memoria.slice(-40);
      salvarDados(dados);
    }
    return { result: "ok" };
  }

  const c = acharContato(args.contato);
  if (!c) {
    const nomes = dados.contatos.map((x) => x.nome).join(", ") || "nenhum";
    return { error: `Não encontrei "${args.contato}". Contatos cadastrados: ${nomes}.` };
  }
  if (name === "enviar_mensagem_familiar") {
    const link = `https://wa.me/${telefone(c.telefone)}?text=${encodeURIComponent(args.mensagem || "")}`;
    mostrarAcao(`<a class="zap" href="${link}" target="_blank" rel="noopener">Enviar para ${c.nome}</a>`);
    return { result: `Apareceu um botão verde grande na tela para enviar para ${c.nome}. Peça para tocar nele.` };
  }
  if (name === "ligar_para_familiar") {
    mostrarAcao(`<a class="ligar" href="tel:+${telefone(c.telefone)}">Ligar para ${c.nome}</a>`);
    return { result: `Apareceu um botão azul grande na tela para ligar para ${c.nome}. Peça para tocar nele.` };
  }
  return { error: "Ferramenta desconhecida." };
}

// ---------- Mensagens do Gemini ----------
function enviar(obj) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
}

async function aoReceber(evento) {
  const msg = JSON.parse(evento.data instanceof Blob ? await evento.data.text() : evento.data);

  if (msg.setupComplete) {
    await ligarMicrofone();
    estado("ouvindo", "Pode falar, estou ouvindo");
    marcarAtividade();
    relogioSilencio = setInterval(vigiarSilencio, 3000);
    const abertura = dados.nome
      ? "(A pessoa abriu o app. Diga só um oi curtinho e natural, como um neto chegando, e deixe ela falar. Não sugira assunto.)"
      : "(A pessoa abriu o app pela primeira vez. Diga oi de um jeito leve, diga que você é o Mobi e pergunte o nome dela. Só isso.)";
    enviar({ clientContent: { turns: [{ role: "user", parts: [{ text: abertura }] }], turnComplete: true } });
    return;
  }

  if (msg.toolCall) {
    const functionResponses = msg.toolCall.functionCalls.map((ch) => ({ id: ch.id, name: ch.name, response: executarFerramenta(ch) }));
    enviar({ toolResponse: { functionResponses } });
    return;
  }

  const sc = msg.serverContent;
  if (!sc) return;
  if (sc.interrupted) pararSom();
  if (sc.inputTranscription?.text?.trim()) marcarAtividade(); // a pessoa falou
  for (const p of sc.modelTurn?.parts || []) if (p.inlineData?.data) tocarPCM(p.inlineData.data);

  if (sc.outputTranscription?.text) {
    if (novaFala) { el.legenda.textContent = ""; novaFala = false; }
    el.legenda.hidden = false;
    el.legenda.textContent += sc.outputTranscription.text;
    el.legenda.scrollTop = el.legenda.scrollHeight;
  }
  if (sc.turnComplete) novaFala = true;
}

// ---------- Microfone ----------
let micAtivo = false; // só envia áudio depois que o Gemini confirmou a sessão

async function prepararMicrofone() {
  micStream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
  });
  ctxMic = new AudioContext({ sampleRate: 16000 });
  await ctxMic.audioWorklet.addModule("captura-worklet.js");
  worklet = new AudioWorkletNode(ctxMic, "captura");
  worklet.port.onmessage = (e) => {
    if (!micAtivo) return;
    if (!PERMITIR_INTERROMPER && fontesTocando.length) return;
    enviar({ realtimeInput: { audio: { data: paraBase64(e.data), mimeType: "audio/pcm;rate=16000" } } });
  };
  ctxMic.createMediaStreamSource(micStream).connect(worklet);
  marcarMicLiberado();
}
async function ligarMicrofone() {
  if (!micStream) await prepararMicrofone();
  micAtivo = true;
}

// ---------- Sessão pronta de antemão (deixa o início bem mais rápido) ----------
const API_SESSAO = window.MOBI_API || "/api/sessao";
let sessaoPronta = null; // { promessa, criadaEm, voz }

function buscarSessao() {
  const promessa = fetch(`${API_SESSAO}?voz=${encodeURIComponent(dados.voz)}`)
    .then((r) => { if (!r.ok) throw new Error("sessao " + r.status); return r.json(); });
  promessa.catch(() => {});
  return { promessa, criadaEm: Date.now(), voz: dados.voz };
}
function pegarSessao() {
  // o token vale para abrir a conversa por ~2 min; usa o pronto se ainda estiver novo
  const s = sessaoPronta;
  sessaoPronta = null;
  if (s && Date.now() - s.criadaEm < 90 * 1000 && s.voz === dados.voz) return s.promessa;
  return buscarSessao().promessa;
}
function adiantarSessao() {
  if (ws || document.hidden) return;
  if (!sessaoPronta || Date.now() - sessaoPronta.criadaEm > 80 * 1000) sessaoPronta = buscarSessao();
}
setInterval(adiantarSessao, 20 * 1000);
document.addEventListener("visibilitychange", adiantarSessao);
adiantarSessao();

// ---------- Som (um só, reaproveitado; precisa de um toque na tela uma vez) ----------
function garantirSom() {
  if (!ctxSom) ctxSom = new AudioContext({ sampleRate: 24000 });
  if (ctxSom.state === "suspended") ctxSom.resume().catch(() => {});
}
document.addEventListener("pointerdown", garantirSom);

// ---------- Ciclo da conversa ----------
async function comecar() {
  if (ws) return;
  const estavaOuvindoChamado = Boolean(rec);
  pararChamado();
  if (estavaOuvindoChamado) await new Promise((r) => setTimeout(r, 300)); // libera o microfone
  estado("conectando", "Só um instantinho…");
  el.acao.hidden = true;
  el.legenda.hidden = true;
  el.legenda.textContent = "";

  try {
    garantirSom();
    // Microfone e sessão ao mesmo tempo
    const [sessao] = await Promise.all([pegarSessao(), micStream ? null : prepararMicrofone()]);
    conectar(sessao, null, 0);
    try { wakeLock = await navigator.wakeLock?.request("screen"); } catch {}

    if (ctxSom.state === "suspended") el.status.textContent = "Toque na tela para ouvir o Mobi";
  } catch (erro) {
    console.error(erro);
    encerrar("Não consegui conectar. Toque para tentar de novo.");
  }
}

// Abre a conversa; se o modelo estiver sem cota, troca para o próximo da reserva sem a pessoa perceber
let conversaAberta = false;
function conectar(sessao, modelo, tentativa) {
  conversaAberta = false;
  const setup = {
    ...sessao.setup,
    ...(modelo ? { model: `models/${modelo}` } : {}),
    systemInstruction: { parts: [{ text: `${sessao.instrucoes}\n\n${blocoMemoria()}` }] },
  };
  const sock = new WebSocket(sessao.token ? WS_TOKEN + encodeURIComponent(sessao.token) : WS_CHAVE + sessao.chave);
  ws = sock;
  sock.onopen = () => enviar({ setup });
  sock.onmessage = (ev) => {
    if (!conversaAberta) conversaAberta = true;
    aoReceber(ev);
  };
  sock.onclose = async (e) => {
    if (ws !== sock) return; // já foi substituída
    if (!conversaAberta && ERRO_COTA.test(e.reason || "") && tentativa < MODELOS_RESERVA.length) {
      console.warn("Modelo sem cota, usando reserva:", MODELOS_RESERVA[tentativa]);
      try {
        const nova = await buscarSessao().promessa; // cada token abre uma conversa só
        if (ws !== sock) return;
        conectar(nova, MODELOS_RESERVA[tentativa], tentativa + 1);
        return;
      } catch (erro) { console.error(erro); }
    }
    if (e.code !== 1000) console.warn("Conexão fechada:", e.code, e.reason);
    encerrar(conversaAberta ? undefined : "Não consegui conectar. Toque para tentar de novo.");
  };
}

function textoParado() {
  return chamadoLigado() ? "Diga “Mobi” ou toque nele" : "Toque no Mobi para conversar";
}

function encerrar(texto) {
  const sock = ws;
  ws = null;
  if (sock && sock.readyState <= WebSocket.OPEN) sock.close(1000);
  pararSom();
  micAtivo = false;
  worklet?.disconnect(); worklet = null;
  micStream?.getTracks().forEach((t) => t.stop()); micStream = null;
  ctxMic?.close(); ctxMic = null;
  wakeLock?.release?.(); wakeLock = null;
  clearInterval(relogioSilencio); relogioSilencio = null;
  clearTimeout(timerDespedida); timerDespedida = null;
  encerrarAoTerminar = false; faseSilencio = 0;
  novaFala = true;
  estado("parado", texto || textoParado());
  adiantarSessao();
  setTimeout(ouvirChamado, 800); // volta a esperar o "Mobi"
}

el.botao.addEventListener("click", () => { if (!ws) comecar(); });
el.encerrar.addEventListener("click", () => encerrar("Até mais! " + textoParado()));

// ---------- Chamar dizendo "Mobi" ----------
// Usa o reconhecimento de voz do Chrome. Funciona com o app aberto e a tela ligada.
const Reconhecimento = window.SpeechRecognition || window.webkitSpeechRecognition;
const PALAVRA_MOBI = /\b(mobi|moby|mobe|mobbi|mob)\b/;
let rec = null, querOuvirChamado = false;

function chamadoLigado() {
  return Boolean(Reconhecimento) && dados.chamarPorVoz !== false && dados.micLiberado === true;
}

function ouvirChamado() {
  if (!chamadoLigado() || ws || rec) return;
  querOuvirChamado = true;
  rec = new Reconhecimento();
  rec.lang = "pt-BR";
  rec.continuous = true;
  rec.interimResults = true;
  rec.onresult = (ev) => {
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      if (PALAVRA_MOBI.test(normalizar(ev.results[i][0].transcript))) {
        pararChamado();
        comecar();
        return;
      }
    }
  };
  rec.onerror = (ev) => {
    if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
      dados.micLiberado = false; salvarDados(dados);
      querOuvirChamado = false;
      estado("parado", "Toque no Mobi para conversar");
    }
  };
  rec.onend = () => {
    rec = null;
    if (querOuvirChamado && !ws) setTimeout(ouvirChamado, 400); // o Chrome para sozinho de tempos em tempos
  };
  try { rec.start(); } catch { rec = null; }
}

function pararChamado() {
  querOuvirChamado = false;
  if (rec) { try { rec.abort(); } catch {} rec = null; }
}

// Quando a pessoa libera o microfone pela primeira vez, o chamado por voz passa a funcionar
async function marcarMicLiberado() {
  if (dados.micLiberado) return;
  dados.micLiberado = true; salvarDados(dados);
}

// Ao abrir o app: se o microfone já foi liberado antes, já fica esperando o "Mobi"
(async () => {
  try {
    const perm = await navigator.permissions?.query({ name: "microphone" });
    if (perm?.state === "granted") marcarMicLiberado();
    if (perm?.state === "denied") { dados.micLiberado = false; salvarDados(dados); }
  } catch {}
  estado("parado", textoParado());
  ouvirChamado();
})();

// ---------- Ajustes (facilitador) ----------
const campoChamado = $("campoChamado");
const campoNome = $("campoNome"), campoVoz = $("campoVoz"), listaContatos = $("listaContatos"), listaMemoria = $("listaMemoria");

campoVoz.innerHTML = Object.entries(VOZES).map(([v, n]) => `<option value="${v}">${n}</option>`).join("");

function linhaContato(c = {}) {
  const div = document.createElement("div");
  div.className = "contato";
  div.innerHTML = `
    <input placeholder="Nome" class="c-nome">
    <input placeholder="Parentesco" class="c-par">
    <input placeholder="WhatsApp com DDD" class="c-tel" inputmode="tel">
    <button type="button" class="remover">Remover</button>`;
  div.querySelector(".c-nome").value = c.nome || "";
  div.querySelector(".c-par").value = c.parentesco || "";
  div.querySelector(".c-tel").value = c.telefone || "";
  div.querySelector(".remover").onclick = () => div.remove();
  listaContatos.appendChild(div);
}

function preencherAjustes() {
  campoNome.value = dados.nome;
  campoVoz.value = dados.voz;
  campoChamado.checked = dados.chamarPorVoz !== false;
  listaContatos.innerHTML = "";
  dados.contatos.forEach(linhaContato);
  listaMemoria.innerHTML = dados.memoria.length
    ? dados.memoria.map((f) => `<li>${f.replace(/</g, "&lt;")}</li>`).join("")
    : "<li>Nada ainda. O Mobi vai aprendendo nas conversas.</li>";
}

$("abrirAjustes").onclick = () => { preencherAjustes(); el.ajustes.showModal(); };
$("addContato").onclick = () => linhaContato();
$("apagarMemoria").onclick = () => {
  if (confirm("Apagar tudo o que o Mobi lembra (inclusive o nome)?")) {
    dados.memoria = []; dados.nome = "";
    salvarDados(dados); preencherAjustes(); atualizarSaudacao();
  }
};
el.ajustes.addEventListener("close", () => {
  if (el.ajustes.returnValue !== "salvar") return;
  dados.nome = campoNome.value.trim();
  dados.voz = campoVoz.value;
  dados.chamarPorVoz = campoChamado.checked;
  dados.contatos = [...listaContatos.querySelectorAll(".contato")]
    .map((d) => ({
      nome: d.querySelector(".c-nome").value.trim(),
      parentesco: d.querySelector(".c-par").value.trim(),
      telefone: d.querySelector(".c-tel").value.trim(),
    }))
    .filter((c) => c.nome && c.telefone);
  salvarDados(dados);
  atualizarSaudacao();
  sessaoPronta = null; adiantarSessao(); // a voz pode ter mudado
  if (chamadoLigado()) ouvirChamado(); else pararChamado();
  if (!ws) estado("parado", textoParado());
});
