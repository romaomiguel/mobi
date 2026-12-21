// Mobi — jeito econômico de conversar
// O celular escuta (reconhecimento de voz do navegador, grátis), a IA responde em texto
// (Gemini Flash-Lite, barato) e a resposta vira voz (Gemini TTS; se faltar cota, a voz do celular).

window.MotorEconomico = (() => {
  let ativo = false, ocupado = false, geracao = 0;
  let historico = [], fila = [];
  let rec = null, ouvindo = false, textoOuvido = "";
  let relogio = null, ultimaAtividade = 0, faseSilencio = 0;
  let encerrarDepois = false, timerDespedida = null;
  let fonteAtual = null, vozIAPausadaAte = 0;

  // ---------- Ciclo ----------
  async function iniciar({ abertura, fala }) {
    ativo = true; ocupado = false; geracao++;
    historico = []; fila = []; encerrarDepois = false; faseSilencio = 0;
    if (!Reconhecimento) throw new Error("Este navegador não reconhece voz. Use o Chrome.");
    relogio = setInterval(vigiarSilencio, 3000);
    marcarAtividade();
    await turno([abertura, fala].filter(Boolean).join("\n") || "(Oi)");
  }

  function parar() {
    geracao++;
    ativo = false; ocupado = false;
    pararOuvir();
    pararVoz();
    clearInterval(relogio); relogio = null;
    clearTimeout(timerDespedida); timerDespedida = null;
  }

  function nota(texto) {
    if (!ativo) return;
    marcarAtividade();
    if (ocupado) fila.push(texto); else turno(texto);
  }

  function pedirEncerrar() {
    encerrarDepois = true;
    clearTimeout(timerDespedida);
    timerDespedida = setTimeout(() => ativo && encerrarConversa(), LIMITE_DESPEDIDA_MS + 8000);
  }

  // Um turno: manda o que a pessoa disse, executa ferramentas, fala a resposta
  async function turno(textoUsuario) {
    const g = geracao;
    pararOuvir();
    ocupado = true;
    historico.push({ role: "user", parts: [{ text: textoUsuario }] });
    estado("pensando", "Pensando…");

    let fala = "";
    try {
      for (let volta = 0; volta < 5; volta++) {
        const r = await api({ acao: "conversar", contents: historico, memoria: blocoMemoria() });
        if (g !== geracao) return;
        historico.push(...r.novos);
        const ultimo = r.novos[r.novos.length - 1] || { parts: [] };
        const texto = (ultimo.parts || []).filter((p) => p.text && !p.thought).map((p) => p.text).join(" ").trim();
        if (texto) fala += (fala ? " " : "") + texto;

        const chamadas = (ultimo.parts || []).filter((p) => p.functionCall && !["buscar_na_internet", "ver_tempo"].includes(p.functionCall.name));
        if (!chamadas.length) break;
        const respostas = [
          ...(r.respostasPendentes || []),
          ...chamadas.map(({ functionCall: fc }) => ({
            functionResponse: { ...(fc.id ? { id: fc.id } : {}), name: fc.name, response: executarFerramenta({ name: fc.name, args: fc.args || {} }) },
          })),
        ];
        historico.push({ role: "user", parts: respostas });
        if (fala && chamadas.every((p) => p.functionCall.name === "encerrar_conversa")) break;
      }
    } catch (erro) {
      if (g !== geracao) return;
      console.error(erro);
      encerrarConversa(erro.status === 429
        ? "O Mobi está sem cota agora. Tente mais tarde."
        : "Não consegui falar com o Mobi agora. Toque para tentar de novo.");
      return;
    }

    if (fala) await falar(fala, g);
    if (g !== geracao) return;
    ocupado = false;
    marcarAtividade();
    historico = historico.slice(-40);

    if (encerrarDepois) return encerrarConversa("Até mais! " + textoParado());
    if (fila.length) return turno(fila.shift());
    ouvir();
  }

  // ---------- Ouvir ----------
  function ouvir() {
    if (!ativo || ocupado) return;
    ouvindo = true;
    textoOuvido = "";
    estado("ouvindo", "Pode falar, estou ouvindo");
    const r = new Reconhecimento();
    rec = r;
    r.lang = "pt-BR";
    r.continuous = false;      // uma fala por vez: o navegador fecha sozinho na pausa
    r.interimResults = true;
    r.onresult = (ev) => {
      let final = "", parcial = "";
      for (let i = 0; i < ev.results.length; i++) {
        if (ev.results[i].isFinal) final += ev.results[i][0].transcript; else parcial += ev.results[i][0].transcript;
      }
      textoOuvido = final || textoOuvido;
      mostrarOuvido((final + " " + parcial).trim());
      marcarAtividade();
    };
    r.onerror = (ev) => {
      if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
        ouvindo = false;
        encerrarConversa("Preciso do microfone liberado para ouvir você.");
      }
    };
    r.onend = () => {
      if (rec === r) rec = null;
      if (!ouvindo || !ativo || ocupado) return;
      const t = textoOuvido.trim();
      if (t) { ouvindo = false; turno(t); }
      else setTimeout(() => { if (ouvindo && !rec && ativo && !ocupado) { ouvindo = false; ouvir(); } }, 250); // ninguém falou: escuta de novo
    };
    try { r.start(); } catch { rec = null; setTimeout(() => { ouvindo = false; ouvir(); }, 500); }
  }

  function pararOuvir() {
    ouvindo = false;
    if (rec) { try { rec.abort(); } catch {} rec = null; }
  }

  // ---------- Silêncio ----------
  function marcarAtividade() {
    if (faseSilencio === 2) { encerrarDepois = false; clearTimeout(timerDespedida); }
    ultimaAtividade = Date.now();
    faseSilencio = 0;
  }
  function vigiarSilencio() {
    if (!ativo || ocupado || encerrarDepois) return;
    const parado = Date.now() - ultimaAtividade;
    if (faseSilencio === 0 && parado > SILENCIO_PERGUNTA_MS) {
      faseSilencio = 1; ultimaAtividade = Date.now();
      turno("(A pessoa ficou em silêncio por um tempo. Pergunte de leve, em poucas palavras, se ela ainda está aí.)");
    } else if (faseSilencio === 1 && parado > SILENCIO_ENCERRA_MS) {
      faseSilencio = 2;
      encerrarDepois = true;
      turno("(A pessoa não respondeu. Despeça-se com carinho em uma frase curta, dizendo que é só chamar Mobi, e use encerrar_conversa.)");
    }
  }

  // ---------- Falar ----------
  function limparTexto(t) {
    return t.replace(/\*+|#+|`+|_{2,}/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim();
  }

  // Divide em duas partes (a primeira frase e o resto) e gera as duas vozes juntas:
  // o Mobi começa a falar assim que a primeira fica pronta.
  function dividir(texto) {
    const m = texto.match(/^(.{20,160}?[.!?])\s+(.+)$/s);
    return m && texto.length > 90 ? [m[1], m[2]] : [texto];
  }

  async function falar(texto, g) {
    texto = limparTexto(texto);
    if (!texto) return;
    mostrarLegenda(texto);
    estado("falando", "Mobi está falando");
    if (!dados.vozCelular && Date.now() > vozIAPausadaAte) {
      const partes = dividir(texto);
      const pedidos = partes.map((p) => api({ acao: "falar", texto: p, voz: dados.voz }));
      pedidos.forEach((p) => p.catch(() => {}));
      for (let i = 0; i < partes.length; i++) {
        try {
          const r = await pedidos[i];
          if (g !== geracao) return;
          await tocarAudio(r.audio, r.mime);
        } catch (erro) {
          if (g !== geracao) return;
          console.warn("Voz da IA indisponível, usando a do celular:", erro.message);
          vozIAPausadaAte = Date.now() + (erro.status === 429 ? 30 : 5) * 60 * 1000;
          return falarCelular(partes.slice(i).join(" "), g);
        }
      }
      return;
    }
    await falarCelular(texto, g);
  }

  function tocarAudio(base64, mime) {
    return new Promise((resolve) => {
      garantirSom();
      const taxa = Number((mime || "").match(/rate=(\d+)/)?.[1]) || 24000;
      const bin = atob(base64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const pcm = new Int16Array(bytes.buffer, 0, Math.floor(bytes.length / 2));
      const buf = ctxSom.createBuffer(1, pcm.length, taxa);
      const canal = buf.getChannelData(0);
      for (let i = 0; i < pcm.length; i++) canal[i] = pcm[i] / 32768;
      const fonte = ctxSom.createBufferSource();
      fonte.buffer = buf;
      fonte.connect(ctxSom.destination);
      fonte.onended = () => { if (fonteAtual === fonte) fonteAtual = null; resolve(); };
      fonteAtual = fonte;
      fonte.start();
      setTimeout(resolve, buf.duration * 1000 + 3000); // segurança
    });
  }

  let vozCelular = null;
  function escolherVoz() {
    if (vozCelular) return vozCelular;
    const vozes = speechSynthesis.getVoices().filter((v) => /^pt(-|_)BR/i.test(v.lang));
    vozCelular = vozes.find((v) => /natural|neural|online/i.test(v.name))
      || vozes.find((v) => /google/i.test(v.name)) || vozes[0] || null;
    return vozCelular;
  }
  if ("speechSynthesis" in window) speechSynthesis.onvoiceschanged = () => { vozCelular = null; };

  function falarCelular(texto, g) {
    return new Promise((resolve) => {
      if (!("speechSynthesis" in window)) return resolve();
      speechSynthesis.cancel();
      const frases = texto.match(/[^.!?]+[.!?]*/g) || [texto];
      let i = 0;
      const seguranca = setTimeout(resolve, texto.length * 90 + 4000);
      const proxima = () => {
        if (g !== geracao || i >= frases.length) { clearTimeout(seguranca); return resolve(); }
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
    if ("speechSynthesis" in window) speechSynthesis.cancel();
  }

  return {
    iniciar, parar, nota, pedirEncerrar,
    get ativo() { return ativo; },
  };
})();
