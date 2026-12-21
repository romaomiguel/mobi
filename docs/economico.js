// Mobi — jeito econômico de conversar
// O celular grava a fala (detecta sozinho quando a pessoa termina), a IA ouve o áudio e responde
// em texto (Gemini Flash-Lite, barato) e a resposta vira voz (Gemini TTS; se faltar cota, a voz do celular).

window.MotorEconomico = (() => {
  let ativo = false, ocupado = false, geracao = 0;
  let historico = [], fila = [];
  let gravacao = null, ouvindo = false;
  let relogio = null, ultimaAtividade = 0, faseSilencio = 0;
  let encerrarDepois = false, timerDespedida = null;
  let fonteAtual = null, vozIAPausadaAte = 0;

  // ---------- Ciclo ----------
  async function iniciar({ abertura, fala }) {
    ativo = true; ocupado = false; geracao++;
    historico = []; fila = []; encerrarDepois = false; faseSilencio = 0;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Este navegador não libera o microfone.");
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
  async function turno(entrada) {
    const g = geracao;
    pararOuvir();
    ocupado = true;
    const turnoUsuario = { role: "user", parts: typeof entrada === "string" ? [{ text: entrada }] : entrada };
    historico.push(turnoUsuario);
    estado("pensando", "Pensando…");

    let fala = "";
    try {
      for (let volta = 0; volta < 5; volta++) {
        const r = await api({ acao: "conversar", contents: historico, memoria: blocoMemoria() });
        if (g !== geracao) return;
        // o áudio da pessoa vira texto no histórico (fica leve e a IA lembra do que foi dito)
        if (r.transcricao !== undefined && turnoUsuario.parts.some((p) => p.inlineData)) {
          turnoUsuario.parts = [{ text: r.transcricao || "(fala que não deu para entender)" }];
          mostrarOuvido(r.transcricao);
        }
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

  // ---------- Ouvir: grava a fala e percebe sozinho quando a pessoa terminou ----------
  const QUADRO_MS = 100;           // o microfone entrega pedaços de 100 ms
  const PAUSA_FIM_MS = 900;        // silêncio que encerra a fala
  const ESPERA_MAX_MS = 15000;     // sem ninguém falar: recomeça a escuta
  const FALA_MAX_MS = 30000;

  async function ouvir() {
    if (!ativo || ocupado) return;
    ouvindo = true;
    estado("ouvindo", "Pode falar, estou ouvindo");
    let wav;
    try {
      wav = await gravarFala();
    } catch (erro) {
      ouvindo = false;
      console.error(erro);
      if (!ativo) return;
      return encerrarConversa(erro?.name === "NotAllowedError"
        ? "Preciso do microfone liberado para ouvir você."
        : "Não consegui usar o microfone. Toque para tentar de novo.");
    }
    if (!ouvindo || !ativo || ocupado) return;
    ouvindo = false;
    if (!wav) return ouvir(); // ninguém falou: escuta de novo (o silêncio longo é tratado à parte)
    turno([{ inlineData: { mimeType: "audio/wav", data: wav } }]);
  }

  function gravarFala() {
    return new Promise(async (resolve, reject) => {
      let stream, ctx, no, terminou = false;
      const fim = (resultado) => {
        if (terminou) return;
        terminou = true;
        gravacao = null;
        try { no?.disconnect(); } catch {}
        stream?.getTracks().forEach((t) => t.stop());
        ctx?.close().catch(() => {});
        resolve(resultado);
      };
      gravacao = { cancelar: () => fim(null) };
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
        });
        if (terminou) return fim(null);
        marcarMicLiberado();
        ctx = new AudioContext({ sampleRate: 16000 });
        await ctx.audioWorklet.addModule("captura-worklet.js");
        no = new AudioWorkletNode(ctx, "captura");
        ctx.createMediaStreamSource(stream).connect(no);
      } catch (erro) {
        fim(null); terminou = true; return reject(erro);
      }

      const inicio = Date.now();
      const antes = [], pedacos = [];
      let ruido = null, quadros = 0, acima = 0, falando = false, quadrosDeFala = 0, ultimoSom = 0, inicioFala = 0;

      no.port.onmessage = (e) => {
        if (terminou) return;
        const q = new Int16Array(e.data);
        let soma = 0;
        for (let i = 0; i < q.length; i += 4) soma += q[i] * q[i];
        const volume = Math.sqrt(soma / (q.length / 4)) / 32768;
        quadros++;
        if (quadros <= 3) { ruido = ruido === null ? volume : Math.max(ruido, volume); return; } // mede o barulho de fundo
        const limiar = Math.max(0.018, ruido * 2.5);
        const agora = Date.now();

        if (!falando) {
          antes.push(q); if (antes.length > 4) antes.shift();
          acima = volume > limiar ? acima + 1 : 0;
          if (acima >= 2) {
            falando = true; inicioFala = agora; ultimoSom = agora;
            pedacos.push(...antes);
            el.status.textContent = "Estou ouvindo…";
            marcarAtividade();
          } else if (agora - inicio > ESPERA_MAX_MS) fim(null);
          return;
        }
        pedacos.push(q);
        if (volume > limiar * 0.8) { ultimoSom = agora; quadrosDeFala++; marcarAtividade(); }
        if (agora - ultimoSom > PAUSA_FIM_MS || agora - inicioFala > FALA_MAX_MS) {
          if (quadrosDeFala < 3) { // foi só um barulho curto: continua esperando
            falando = false; pedacos.length = 0; quadrosDeFala = 0; acima = 0;
            el.status.textContent = "Pode falar, estou ouvindo";
            return;
          }
          fim(paraWavBase64(pedacos, 16000));
        }
      };
    });
  }

  function paraWavBase64(pedacos, taxa) {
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

  function pararOuvir() {
    ouvindo = false;
    gravacao?.cancelar();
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
      let pcm = new Int16Array(bytes.buffer, 0, Math.floor(bytes.length / 2));
      // corta o silêncio do começo e do fim (o Mobi começa a falar na hora)
      let ini = 0, fim = pcm.length;
      while (ini < fim && Math.abs(pcm[ini]) < 400) ini++;
      while (fim > ini && Math.abs(pcm[fim - 1]) < 400) fim--;
      pcm = pcm.subarray(Math.max(0, ini - taxa * 0.03), Math.min(pcm.length, fim + taxa * 0.12));
      if (!pcm.length) return resolve();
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
