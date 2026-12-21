// Mobi — jeito "ao vivo" de conversar (Gemini Live): mais natural, gasta mais cota.

window.MotorAoVivo = (() => {
  const WS_TOKEN = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=";
  const WS_CHAVE = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=";
  const PERMITIR_INTERROMPER = false; // no viva-voz o celular costuma "ouvir" o próprio Mobi
  const MODELOS_RESERVA = ["gemini-2.5-flash-native-audio-latest"];
  const ERRO_COTA = /quota|exceeded|RESOURCE_EXHAUSTED|not found|not supported/i;

  let ws = null, micStream = null, ctxMic = null, worklet = null, micAtivo = false;
  let proximoInicio = 0, fontesTocando = [], novaFala = true;
  let ultimaAtividade = Date.now(), faseSilencio = 0, relogioSilencio = null;
  let encerrarAoTerminar = false, timerDespedida = null;
  let pedidoInicial = null, conversaAberta = false;

  // ---------- Sessão pronta de antemão (deixa o início mais rápido) ----------
  let sessaoPronta = null;
  function buscarSessao() {
    const promessa = fetch(`${API_SESSAO}?voz=${encodeURIComponent(dados.voz)}`)
      .then((r) => { if (!r.ok) { const e = new Error("sessao " + r.status); e.status = r.status; throw e; } return r.json(); });
    promessa.catch(() => {});
    return { promessa, criadaEm: Date.now(), voz: dados.voz };
  }
  function pegarSessao() {
    const s = sessaoPronta; sessaoPronta = null;
    if (s && Date.now() - s.criadaEm < 90 * 1000 && s.voz === dados.voz) return s.promessa;
    return buscarSessao().promessa;
  }
  function adiantarSessao() {
    if (dados.modo !== "aovivo" || ws || document.hidden) return;
    if (!sessaoPronta || Date.now() - sessaoPronta.criadaEm > 80 * 1000) sessaoPronta = buscarSessao();
  }
  setInterval(adiantarSessao, 20 * 1000);
  document.addEventListener("visibilitychange", adiantarSessao);
  document.addEventListener("mobi:painel-salvo", () => { sessaoPronta = null; adiantarSessao(); });
  adiantarSessao();

  // ---------- Envio ----------
  function enviar(obj) { if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj)); }
  function pedirAoMobi(texto) { enviar({ clientContent: { turns: [{ role: "user", parts: [{ text: texto }] }], turnComplete: true } }); }

  // ---------- Silêncio ----------
  function marcarAtividade() {
    if (faseSilencio === 2) { encerrarAoTerminar = false; clearTimeout(timerDespedida); }
    ultimaAtividade = Date.now(); faseSilencio = 0;
  }
  function vigiarSilencio() {
    if (!ws || encerrarAoTerminar || fontesTocando.length) return;
    const parado = Date.now() - ultimaAtividade;
    if (faseSilencio === 0 && parado > SILENCIO_PERGUNTA_MS) {
      faseSilencio = 1; ultimaAtividade = Date.now();
      pedirAoMobi("(A pessoa ficou em silêncio por um tempo. Pergunte de leve, em poucas palavras, se ela ainda está aí.)");
    } else if (faseSilencio === 1 && parado > SILENCIO_ENCERRA_MS) {
      faseSilencio = 2;
      pedirAoMobi("(A pessoa não respondeu. Despeça-se com carinho em uma frase curta, dizendo que é só chamar Mobi, e use encerrar_conversa.)");
      pedirEncerrar();
    }
  }
  function pedirEncerrar() {
    encerrarAoTerminar = true;
    clearTimeout(timerDespedida);
    timerDespedida = setTimeout(() => encerrarConversa("Até mais! " + textoParado()), LIMITE_DESPEDIDA_MS);
    talvezEncerrar();
  }
  function talvezEncerrar() {
    if (!encerrarAoTerminar || fontesTocando.length) return;
    setTimeout(() => { if (encerrarAoTerminar && !fontesTocando.length && ws) encerrarConversa("Até mais! " + textoParado()); }, 1500);
  }

  // ---------- Áudio ----------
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
      ultimaAtividade = Date.now();
      if (!fontesTocando.length && ws) { estado("ouvindo", "Pode falar, estou ouvindo"); talvezEncerrar(); }
    };
    estado("falando", "Mobi está falando");
  }
  function pararSom() {
    fontesTocando.forEach((f) => { try { f.stop(); } catch {} });
    fontesTocando = []; proximoInicio = 0;
  }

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

  // ---------- Mensagens do Gemini ----------
  async function aoReceber(evento) {
    const msg = JSON.parse(evento.data instanceof Blob ? await evento.data.text() : evento.data);
    if (msg.setupComplete) {
      if (!micStream) await prepararMicrofone();
      micAtivo = true;
      estado("ouvindo", "Pode falar, estou ouvindo");
      marcarAtividade();
      relogioSilencio = setInterval(vigiarSilencio, 3000);
      if (pedidoInicial) pedirAoMobi(pedidoInicial);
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
    if (sc.inputTranscription?.text?.trim()) { marcarAtividade(); mostrarOuvido(sc.inputTranscription.text.trim()); }
    for (const p of sc.modelTurn?.parts || []) if (p.inlineData?.data) tocarPCM(p.inlineData.data);
    if (sc.outputTranscription?.text) {
      mostrarLegenda(sc.outputTranscription.text, !novaFala);
      novaFala = false;
    }
    if (sc.turnComplete) novaFala = true;
  }

  function conectar(sessao, modelo, tentativa) {
    return new Promise((resolve, reject) => {
      conversaAberta = false;
      const setup = {
        ...sessao.setup,
        ...(modelo ? { model: `models/${modelo}` } : {}),
        systemInstruction: { parts: [{ text: `${sessao.instrucoes}\n\n${blocoMemoria()}` }] },
      };
      const sock = new WebSocket(sessao.token ? WS_TOKEN + encodeURIComponent(sessao.token) : WS_CHAVE + sessao.chave);
      ws = sock;
      sock.onopen = () => enviar({ setup });
      sock.onmessage = (ev) => { if (!conversaAberta) { conversaAberta = true; resolve(); } aoReceber(ev); };
      sock.onclose = async (e) => {
        if (ws !== sock) return;
        if (!conversaAberta && ERRO_COTA.test(e.reason || "") && tentativa < MODELOS_RESERVA.length) {
          console.warn("Modelo sem cota, usando reserva:", MODELOS_RESERVA[tentativa]);
          try {
            const nova = await buscarSessao().promessa;
            if (ws !== sock) return;
            return conectar(nova, MODELOS_RESERVA[tentativa], tentativa + 1).then(resolve, reject);
          } catch (erro) { console.error(erro); }
        }
        if (e.code !== 1000) console.warn("Conexão fechada:", e.code, e.reason);
        if (!conversaAberta) { ws = null; return reject(new Error("não conectou: " + (e.reason || e.code))); }
        encerrarConversa();
      };
    });
  }

  // ---------- Interface do motor ----------
  async function iniciar({ abertura, fala }) {
    pedidoInicial = [abertura, fala].filter(Boolean).join("\n") || null;
    encerrarAoTerminar = false; faseSilencio = 0; novaFala = true;
    const [sessao] = await Promise.all([pegarSessao(), micStream ? null : prepararMicrofone()]);
    await conectar(sessao, null, 0);
    if (ctxSom?.state === "suspended") el.status.textContent = "Toque na tela para ouvir o Mobi";
  }

  function parar() {
    const sock = ws; ws = null;
    if (sock && sock.readyState <= WebSocket.OPEN) sock.close(1000);
    pararSom();
    micAtivo = false;
    worklet?.disconnect(); worklet = null;
    micStream?.getTracks().forEach((t) => t.stop()); micStream = null;
    ctxMic?.close(); ctxMic = null;
    clearInterval(relogioSilencio); relogioSilencio = null;
    clearTimeout(timerDespedida); timerDespedida = null;
    encerrarAoTerminar = false; faseSilencio = 0; novaFala = true;
    setTimeout(adiantarSessao, 500);
  }

  function nota(texto) { marcarAtividade(); pedirAoMobi(texto); }

  return { iniciar, parar, nota, pedirEncerrar, get ativo() { return Boolean(ws); } };
})();
