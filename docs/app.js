// Mobi — núcleo do app: dados no celular, ferramentas, lembretes, chamado por voz e painel.
// A conversa em si fica em economico.js (padrão) e aovivo.js (Gemini Live).

const API_SESSAO = window.MOBI_API || "/api/sessao";
const Reconhecimento = window.SpeechRecognition || window.webkitSpeechRecognition;

// Encerramento automático por silêncio (usado pelos dois jeitos de conversar)
const SILENCIO_PERGUNTA_MS = 60 * 1000;
const SILENCIO_ENCERRA_MS = 40 * 1000;
const LIMITE_DESPEDIDA_MS = 12 * 1000;

// Lembretes: tenta de novo a cada 30 min, no máximo 3 vezes
const LEMBRETE_INTERVALO_MS = 30 * 60 * 1000;
const LEMBRETE_TENTATIVAS = 3;
const LEMBRETE_JANELA_MS = 6 * 60 * 60 * 1000; // não puxa lembrete de mais de 6 h atrás

const VOZES = {
  Achird: "Achird: amigável",
  Puck: "Puck: animado",
  Umbriel: "Umbriel: tranquilo",
  Sadachbia: "Sadachbia: alegre",
  Algieba: "Algieba: suave",
  Zubenelgenubi: "Zubenelgenubi: descontraído",
  Charon: "Charon: calmo, mais grave",
  Kore: "Kore: voz feminina",
};

const $ = (id) => document.getElementById(id);
const el = {
  botao: $("botao"), status: $("status"), legenda: $("legenda"), acao: $("acao"), ouvido: $("ouvido"),
  encerrar: $("encerrar"), saudacao: $("saudacao"), painel: $("painel"), proximo: $("proximo"), data: $("data"),
};

// ---------- Datas ----------
const doisDigitos = (n) => String(n).padStart(2, "0");
function diaISO(d = new Date()) { return `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}`; }
function horaHoje(hhmm, d = new Date()) {
  const [h, m] = String(hhmm || "0:0").split(":").map(Number);
  const x = new Date(d); x.setHours(h || 0, m || 0, 0, 0); return x.getTime();
}
function horaFalada(hhmm) {
  const [h, m] = String(hhmm).split(":").map(Number);
  return m ? `${h}h${doisDigitos(m)}` : `${h}h`;
}

// ---------- Dados guardados no celular ----------
const CHAVE_DADOS = "mobi-dados";
const PADRAO = {
  nome: "", voz: "Achird", contatos: [], memoria: [], chamarPorVoz: true,
  modo: "economico", vozCelular: false,
  lembretes: [], registro: {}, timers: [], aniversarios: [], compras: [],
  cuidador: { nome: "", telefone: "" },
  configurado: false, modoUso: "", ultimaConversa: null, conversasPorDia: {},
};
function lerDados() {
  try {
    const salvo = JSON.parse(localStorage.getItem(CHAVE_DADOS) || "{}");
    const d = { ...PADRAO, ...salvo };
    if (!("configurado" in salvo) && (salvo.nome || salvo.contatos?.length)) d.configurado = true; // quem já usava
    return d;
  } catch { return { ...PADRAO }; }
}
function salvarDados(d = dados) {
  // guarda só os últimos 14 dias de registro
  const dias = Object.keys(d.registro).sort();
  while (dias.length > 14) delete d.registro[dias.shift()];
  try { localStorage.setItem(CHAVE_DADOS, JSON.stringify(d)); } catch {}
}
let dados = lerDados();

function registroHoje() { return (dados.registro[diaISO()] ||= {}); }

function blocoMemoria() {
  const agora = new Date();
  const linhas = ["MEMÓRIA (o que você já sabe desta pessoa)"];
  linhas.push(dados.nome ? `- Nome / como chamar: ${dados.nome}` : "- Você AINDA NÃO sabe o nome dela.");
  if (dados.contatos.length) {
    linhas.push("- Contatos salvos: " + dados.contatos.map((c) => `${c.nome}${c.parentesco ? ` (${c.parentesco})` : ""}`).join(", "));
  } else {
    linhas.push("- Nenhum contato salvo ainda. Se ela quiser ligar ou mandar mensagem, peça o nome e o número e use salvar_contato.");
  }
  dados.memoria.forEach((f) => linhas.push(`- ${f}`));

  const hoje = lembretesDeHoje();
  if (hoje.length) {
    linhas.push("- Lembretes de hoje: " + hoje.map((l) => {
      const r = registroHoje()[l.id] || {};
      return `${horaFalada(l.hora)} ${l.texto}${r.confirmado ? " (já feito)" : ""}`;
    }).join("; "));
  } else linhas.push("- Nenhum lembrete para hoje.");

  const aniHoje = dados.aniversarios.filter((a) => a.dia === agora.getDate() && a.mes === agora.getMonth() + 1);
  if (aniHoje.length) linhas.push(`- HOJE é aniversário de: ${aniHoje.map((a) => a.nome).join(", ")}.`);
  const amanha = new Date(agora.getTime() + 864e5);
  const aniAmanha = dados.aniversarios.filter((a) => a.dia === amanha.getDate() && a.mes === amanha.getMonth() + 1);
  if (aniAmanha.length) linhas.push(`- Amanhã é aniversário de: ${aniAmanha.map((a) => a.nome).join(", ")}.`);
  if (dados.compras.length) linhas.push(`- Lista de compras: ${dados.compras.join(", ")}.`);

  const dataTexto = agora.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  linhas.push(`- Agora é ${dataTexto}, ${agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}.`);
  return linhas.join("\n");
}

// ---------- Tela ----------
let motorAtual = null; // MotorEconomico ou MotorAoVivo, enquanto conversa

function estado(nome, texto) {
  document.body.className = nome;
  if (texto !== undefined) el.status.textContent = texto;
  el.encerrar.hidden = nome === "parado";
  if (nome !== "ouvindo") el.ouvido.hidden = true;
}
function mostrarLegenda(texto, juntar = false) {
  el.legenda.hidden = false;
  el.legenda.textContent = juntar ? el.legenda.textContent + texto : texto;
  el.legenda.scrollTop = el.legenda.scrollHeight;
}
function mostrarOuvido(texto) {
  el.ouvido.hidden = !texto;
  el.ouvido.textContent = texto ? `Você: ${texto}` : "";
}
function mostrarAcao(html) { el.acao.innerHTML = html; el.acao.hidden = !html; }

function atualizarSaudacao() {
  const h = new Date().getHours();
  const s = h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
  el.saudacao.textContent = dados.nome ? `${s}, ${dados.nome}!` : `${s}!`;
  const d = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  el.data.textContent = d.charAt(0).toUpperCase() + d.slice(1);
}

function atualizarProximo() {
  const agora = Date.now();
  const pend = lembretesDeHoje()
    .filter((l) => !registroHoje()[l.id]?.confirmado && horaHoje(l.hora) > agora)
    .sort((a, b) => a.hora.localeCompare(b.hora))[0];
  el.proximo.hidden = !pend;
  if (pend) el.proximo.textContent = `Próximo lembrete: ${horaFalada(pend.hora)} · ${pend.texto}`;
}

function textoParado() {
  return chamadoLigado() ? "Diga “Mobi” ou toque nele" : "Toque no Mobi para conversar";
}

// ---------- Chamadas à função (chave do Gemini fica lá) ----------
async function api(corpo) {
  const r = await fetch(API_SESSAO, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  if (!r.ok) {
    const erro = new Error(`api ${r.status}: ${(await r.text()).slice(0, 200)}`);
    erro.status = r.status;
    throw erro;
  }
  return r.json();
}

// ---------- Som ----------
let ctxSom = null;
function garantirSom() {
  if (!ctxSom) ctxSom = new AudioContext(); // taxa padrão do aparelho: evita áudio engasgado
  if (ctxSom.state === "suspended") ctxSom.resume().catch(() => {});
}
document.addEventListener("pointerdown", garantirSom);

// Toque suave para chamar atenção antes de um lembrete
function tocarSinal() {
  try {
    garantirSom();
    const t = ctxSom.currentTime;
    [660, 880].forEach((f, i) => {
      const o = ctxSom.createOscillator(), g = ctxSom.createGain();
      o.frequency.value = f; o.type = "sine";
      g.gain.setValueAtTime(0, t + i * 0.25);
      g.gain.linearRampToValueAtTime(0.25, t + i * 0.25 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.25 + 0.6);
      o.connect(g).connect(ctxSom.destination);
      o.start(t + i * 0.25); o.stop(t + i * 0.25 + 0.65);
    });
  } catch {}
}

// ---------- Utilidades ----------
function normalizar(t) {
  return (t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
}
function telefone(t) {
  const d = (t || "").replace(/\D/g, "");
  return d.startsWith("55") ? d : "55" + d;
}
const escapar = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function acharContato(nome) {
  const alvo = normalizar(nome);
  if (!alvo) return null;
  return dados.contatos.find((c) => {
    const n = normalizar(c.nome), p = normalizar(c.parentesco);
    return (n && (n.includes(alvo) || alvo.includes(n))) || (p && (alvo.includes(p) || p.includes(alvo)));
  });
}
function acharLembrete(texto) {
  const alvo = normalizar(texto);
  if (!alvo) return ultimoLembreteTocado;
  return dados.lembretes.find((l) => normalizar(l.texto).includes(alvo) || alvo.includes(normalizar(l.texto)))
    || dados.lembretes.find((l) => alvo.split(" ").some((p) => p.length > 3 && normalizar(l.texto).includes(p)));
}

// ---------- Lembretes ----------
let ultimoLembreteTocado = null;

function lembretesDeHoje() {
  const hoje = diaISO();
  return dados.lembretes.filter((l) => l.todoDia || l.data === hoje);
}

function confirmarLembrete(l) {
  if (!l) return false;
  const r = (registroHoje()[l.id] ||= {});
  r.confirmado = true; r.horaConfirmacao = Date.now(); r.adiadoAte = null;
  salvarDados(); atualizarProximo();
  if (ultimoLembreteTocado?.id === l.id) mostrarAcao("");
  return true;
}
function adiarLembrete(l, minutos = 15) {
  if (!l) return false;
  const r = (registroHoje()[l.id] ||= {});
  r.adiadoAte = Date.now() + Math.max(1, Number(minutos) || 15) * 60000;
  salvarDados();
  if (ultimoLembreteTocado?.id === l.id) mostrarAcao("");
  return true;
}

function dispararLembrete(l, tentativa) {
  ultimoLembreteTocado = l;
  tocarSinal();
  avisarNaTela(`Lembrete: ${l.texto}`, "O Mobi quer falar com você");
  const nota = `(Chegou a hora do lembrete "${l.texto}"${l.remedio ? ", que é um remédio" : ""}, marcado para ${horaFalada(l.hora)}.`
    + (tentativa > 0 ? " Você já lembrou antes e ela ainda não confirmou." : "")
    + " Lembre com carinho em uma frase e pergunte se ela já fez.)";
  comecar({ abertura: nota });
  mostrarAcao(`<div class="linha-botoes">
      <button class="forte" data-lembrete="feito">${l.remedio ? "Já tomei" : "Já fiz"}</button>
      <button data-lembrete="adiar">Daqui a pouco</button>
    </div>`);
}

el.acao.addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-lembrete]");
  if (!b || !ultimoLembreteTocado) return;
  const l = ultimoLembreteTocado;
  if (b.dataset.lembrete === "feito") {
    confirmarLembrete(l);
    motorAtual?.nota(`(Ela tocou no botão dizendo que já fez: "${l.texto}". Responda em poucas palavras, contente, e devolva a vez.)`);
  } else {
    adiarLembrete(l, 15);
    motorAtual?.nota(`(Ela pediu para lembrar de "${l.texto}" daqui a pouco. Diga numa frase que lembra de novo em quinze minutos.)`);
  }
});

// Lembretes sem resposta: mostra um botão para avisar quem acompanha (se cadastrado)
function lembretesSemResposta() {
  const reg = registroHoje();
  return lembretesDeHoje().filter((l) => reg[l.id]?.semResposta && !reg[l.id]?.confirmado);
}
function mostrarAvisoCuidador() {
  const c = dados.cuidador;
  const sem = lembretesSemResposta();
  if (motorAtual || !sem.length || !c?.telefone) return;
  const texto = `Oi ${c.nome || ""}! Aqui é o Mobi. ${dados.nome || "A pessoa"} não confirmou: ${sem.map((l) => `${l.texto} (${horaFalada(l.hora)})`).join(", ")}. Vale dar uma ligada.`;
  mostrarAcao(`<a class="zap" href="https://wa.me/${telefone(c.telefone)}?text=${encodeURIComponent(texto)}" target="_blank" rel="noopener">Avisar ${escapar(c.nome || "a família")}</a>`);
}

// ---------- Timers ----------
function verificarTimers() {
  const agora = Date.now();
  const vencidos = dados.timers.filter((t) => t.fim <= agora);
  if (!vencidos.length) return;
  dados.timers = dados.timers.filter((t) => t.fim > agora);
  salvarDados();
  vencidos.forEach((t) => {
    tocarSinal();
    avisarNaTela("Deu o tempo!", t.motivo || "");
    comecar({ abertura: `(O timer de ${t.minutos} minutos${t.motivo ? ` para ${t.motivo}` : ""} acabou agora. Avise ela numa frase.)` });
  });
}

// ---------- Relógio do Mobi: confere lembretes e timers ----------
function verificarAgenda() {
  verificarTimers();
  const agora = Date.now();
  const reg = registroHoje();
  for (const l of lembretesDeHoje()) {
    const r = (reg[l.id] ||= {});
    if (r.confirmado || r.semResposta || r.ignorado) continue;
    const alvo = r.adiadoAte || horaHoje(l.hora);
    if (!r.tentativas && l.criadoEm > horaHoje(l.hora)) { r.ignorado = true; salvarDados(); continue; } // criado depois do horário: começa amanhã
    if (agora < alvo) continue;
    if (!r.adiadoAte && r.ultimoDisparo && agora - r.ultimoDisparo < LEMBRETE_INTERVALO_MS) continue;
    if (!r.tentativas && agora - alvo > LEMBRETE_JANELA_MS) { r.semResposta = true; continue; }
    if ((r.tentativas || 0) >= LEMBRETE_TENTATIVAS) { r.semResposta = true; salvarDados(); mostrarAvisoCuidador(); continue; }
    r.tentativas = (r.tentativas || 0) + 1;
    r.ultimoDisparo = agora;
    r.adiadoAte = null;
    salvarDados();
    dispararLembrete(l, r.tentativas - 1);
    break; // um de cada vez
  }
  atualizarProximo();
}
setInterval(verificarAgenda, 15 * 1000);

// Notificação do sistema, se o app estiver em segundo plano
function avisarNaTela(titulo, corpo) {
  if (!document.hidden || !("Notification" in window) || Notification.permission !== "granted") return;
  try { new Notification(titulo, { body: corpo, icon: "icone-192.png", tag: "mobi" }); } catch {}
}

// ---------- Ferramentas (as mesmas nos dois jeitos de conversar) ----------
function executarFerramenta({ name, args = {} }) {
  switch (name) {
    case "encerrar_conversa":
      motorAtual?.pedirEncerrar();
      return { result: "ok" };

    case "salvar_nome":
      dados.nome = String(args.nome || "").trim().slice(0, 40);
      salvarDados(); atualizarSaudacao();
      return { result: "ok" };

    case "lembrar": {
      const fato = String(args.fato || "").trim().slice(0, 160);
      if (fato && !dados.memoria.includes(fato)) {
        dados.memoria.push(fato);
        dados.memoria = dados.memoria.slice(-60);
        salvarDados();
      }
      return { result: "ok" };
    }

    case "criar_lembrete": {
      const hora = String(args.hora || "").match(/^(\d{1,2}):?(\d{2})?$/);
      if (!hora) return { error: "Horário inválido. Use HH:MM." };
      const l = {
        id: "l" + Date.now().toString(36),
        texto: String(args.texto || "Lembrete").slice(0, 80),
        hora: `${doisDigitos(Math.min(23, +hora[1]))}:${hora[2] || "00"}`,
        todoDia: args.todo_dia !== false,
        remedio: Boolean(args.remedio),
        criadoEm: Date.now(),
      };
      if (!l.todoDia) {
        l.data = /^\d{4}-\d{2}-\d{2}$/.test(args.data || "") ? args.data
          : (horaHoje(l.hora) > Date.now() ? diaISO() : diaISO(new Date(Date.now() + 864e5)));
      }
      dados.lembretes.push(l);
      salvarDados(); atualizarProximo();
      return { result: `Lembrete criado: ${l.texto} às ${horaFalada(l.hora)}, ${l.todoDia ? "todo dia" : `no dia ${l.data}`}.` };
    }

    case "listar_lembretes":
      return { result: dados.lembretes.length
        ? dados.lembretes.map((l) => `${l.texto} às ${horaFalada(l.hora)} ${l.todoDia ? "todo dia" : `em ${l.data}`}`).join("; ")
        : "Nenhum lembrete cadastrado." };

    case "apagar_lembrete": {
      const l = acharLembrete(args.texto);
      if (!l) return { error: "Não achei esse lembrete." };
      dados.lembretes = dados.lembretes.filter((x) => x !== l);
      salvarDados(); atualizarProximo();
      return { result: `Apagado: ${l.texto}.` };
    }

    case "confirmar_lembrete":
      return confirmarLembrete(acharLembrete(args.texto)) ? { result: "Confirmado." } : { error: "Não achei esse lembrete." };

    case "adiar_lembrete":
      return adiarLembrete(acharLembrete(args.texto), args.minutos)
        ? { result: `Vou lembrar de novo em ${args.minutos || 15} minutos.` } : { error: "Não achei esse lembrete." };

    case "salvar_aniversario": {
      const dia = +args.dia, mes = +args.mes;
      if (!(dia >= 1 && dia <= 31 && mes >= 1 && mes <= 12)) return { error: "Data inválida." };
      dados.aniversarios = dados.aniversarios.filter((a) => normalizar(a.nome) !== normalizar(args.nome));
      dados.aniversarios.push({ nome: String(args.nome).slice(0, 40), dia, mes });
      salvarDados();
      return { result: "ok" };
    }

    case "marcar_timer": {
      const minutos = Math.max(0.5, Math.min(600, Number(args.minutos) || 0));
      if (!minutos) return { error: "Quantos minutos?" };
      dados.timers.push({ fim: Date.now() + minutos * 60000, minutos, motivo: String(args.motivo || "").slice(0, 60) });
      salvarDados();
      return { result: `Timer de ${minutos} minutos marcado.` };
    }

    case "adicionar_compras": {
      const itens = (Array.isArray(args.itens) ? args.itens : [args.itens]).map((i) => String(i || "").trim()).filter(Boolean);
      itens.forEach((i) => { if (!dados.compras.some((x) => normalizar(x) === normalizar(i))) dados.compras.push(i); });
      salvarDados();
      return { result: `Lista agora: ${dados.compras.join(", ")}.` };
    }
    case "tirar_da_lista":
      dados.compras = dados.compras.filter((x) => !normalizar(x).includes(normalizar(args.item)));
      salvarDados();
      return { result: `Lista agora: ${dados.compras.join(", ") || "vazia"}.` };
    case "ler_lista_compras":
      return { result: dados.compras.length ? dados.compras.join(", ") : "A lista está vazia." };
    case "enviar_lista_compras": {
      if (!dados.compras.length) return { error: "A lista está vazia." };
      const texto = `Lista de compras${dados.nome ? ` da ${dados.nome}` : ""}:\n` + dados.compras.map((i) => `- ${i}`).join("\n");
      const c = acharContato(args.contato);
      const link = c ? `https://wa.me/${telefone(c.telefone)}?text=${encodeURIComponent(texto)}` : `https://wa.me/?text=${encodeURIComponent(texto)}`;
      mostrarAcao(`<a class="zap" href="${link}" target="_blank" rel="noopener">Mandar a lista${c ? ` para ${escapar(c.nome)}` : ""}</a>`);
      return { result: `Apareceu um botão verde na tela para mandar a lista${c ? ` para ${c.nome}` : ""}. Peça para tocar nele.` };
    }

    case "salvar_contato": {
      const tel = String(args.telefone || "").replace(/\D/g, "");
      if (tel.length < 10) return { error: "O número precisa ter DDD e pelo menos 10 dígitos. Peça de novo, devagar." };
      dados.contatos = dados.contatos.filter((c) => normalizar(c.nome) !== normalizar(args.nome));
      dados.contatos.push({ nome: String(args.nome).slice(0, 40), parentesco: String(args.parentesco || "").slice(0, 30), telefone: tel });
      salvarDados();
      return { result: "Contato salvo." };
    }
  }

  // Mensagem e ligação precisam de um contato
  const c = acharContato(args.contato);
  if (!c) {
    const nomes = dados.contatos.map((x) => x.nome).join(", ") || "nenhum";
    return { error: `Não encontrei "${args.contato}". Contatos salvos: ${nomes}. Se quiser, peça o número e use salvar_contato.` };
  }
  if (name === "enviar_mensagem_familiar") {
    const link = `https://wa.me/${telefone(c.telefone)}?text=${encodeURIComponent(args.mensagem || "")}`;
    mostrarAcao(`<a class="zap" href="${link}" target="_blank" rel="noopener">Enviar para ${escapar(c.nome)}</a>`);
    return { result: `Apareceu um botão verde grande na tela para enviar para ${c.nome}. Peça para tocar nele.` };
  }
  if (name === "ligar_para_familiar") {
    mostrarAcao(`<a class="forte" href="tel:+${telefone(c.telefone)}">Ligar para ${escapar(c.nome)}</a>`);
    return { result: `Apareceu um botão grande na tela para ligar para ${c.nome}. Peça para tocar nele.` };
  }
  return { error: "Ferramenta desconhecida." };
}

// ---------- Começar e terminar a conversa ----------
let wakeLock = null;

function aberturaPadrao() {
  const ultima = dados.ultimaConversa ? diaISO(new Date(dados.ultimaConversa)) : null;
  if (!dados.nome && !ultima) return "(A pessoa abriu o app pela primeira vez. Diga oi de um jeito leve, diga que você é o Mobi e pergunte o nome dela. Só isso.)";
  if (ultima !== diaISO() && new Date().getHours() < 12) {
    return "(É a primeira conversa do dia. Dê bom dia, diga o dia da semana e conte em poucas palavras os lembretes e aniversários de hoje, se houver. Depois devolva a vez.)";
  }
  return "(A pessoa te chamou. Diga só um oi curtinho e natural, como um neto chegando, e deixe ela falar. Não sugira assunto.)";
}

async function comecar({ abertura, fala } = {}) {
  if (motorAtual) {
    if (abertura || fala) motorAtual.nota([abertura, fala].filter(Boolean).join("\n"));
    return;
  }
  mostrarAcao("");
  el.legenda.hidden = true; el.legenda.textContent = "";
  const estavaOuvindoChamado = Boolean(recChamado);
  pararChamado();

  if (!abertura) {
    abertura = aberturaPadrao();
    if (fala && abertura.startsWith("(A pessoa te chamou")) abertura = ""; // ela já disse o que queria
  }
  dados.ultimaConversa = Date.now();
  dados.conversasPorDia[diaISO()] = (dados.conversasPorDia[diaISO()] || 0) + 1;
  salvarDados();

  motorAtual = dados.modo === "aovivo" ? window.MotorAoVivo : window.MotorEconomico;
  estado("conectando", "Só um instantinho…");
  garantirSom();
  try { wakeLock = await navigator.wakeLock?.request("screen"); } catch {}
  if (estavaOuvindoChamado) await new Promise((r) => setTimeout(r, 300)); // libera o microfone
  try {
    await motorAtual.iniciar({ abertura, fala });
  } catch (erro) {
    console.error(erro);
    encerrarConversa(erro?.status === 429
      ? "O Mobi está sem cota agora. Tente mais tarde."
      : "Não consegui conectar. Toque para tentar de novo.");
  }
}

// Chamado pelos motores quando a conversa acaba (ou pelo botão Parar)
function encerrarConversa(texto) {
  const m = motorAtual;
  motorAtual = null;
  m?.parar();
  wakeLock?.release?.(); wakeLock = null;
  estado("parado", texto || textoParado());
  atualizarProximo();
  mostrarAvisoCuidador();
  setTimeout(ouvirChamado, 800);
}

el.botao.addEventListener("click", () => { if (!motorAtual) comecar(); });
el.encerrar.addEventListener("click", () => encerrarConversa("Até mais! " + textoParado()));

// ---------- Chamar dizendo "Mobi" ----------
// Usa o reconhecimento de voz do navegador. Funciona com o app aberto e a tela ligada.
// Se a pessoa já fala junto ("Mobi, que dia é hoje?"), a pergunta vai direto.
const PALAVRA_MOBI = /\b(mobi|moby|mobe|mobbi|mob|móbi)\b/;
let recChamado = null, querOuvirChamado = false;

function chamadoLigado() {
  return Boolean(Reconhecimento) && dados.chamarPorVoz !== false && dados.micLiberado === true;
}

function ouvirChamado() {
  if (!chamadoLigado() || motorAtual || recChamado || !dados.configurado) return;
  querOuvirChamado = true;
  const rec = new Reconhecimento();
  recChamado = rec;
  rec.lang = "pt-BR";
  rec.continuous = true;
  rec.interimResults = true;
  let ouviuMobi = false, espera = null;

  const disparar = (texto) => {
    clearTimeout(espera);
    const depois = normalizar(texto).split(PALAVRA_MOBI).pop().replace(/^[\s,.!?]+/, "").trim();
    pararChamado();
    comecar(depois.length > 3 ? { fala: texto.replace(/^.*?\b(mobi|moby|mobe|mobbi|mob|móbi)\b[\s,.!?]*/i, "") } : {});
  };

  rec.onresult = (ev) => {
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      const texto = ev.results[i][0].transcript;
      if (!PALAVRA_MOBI.test(normalizar(texto))) continue;
      if (ev.results[i].isFinal) return disparar(texto);
      if (!ouviuMobi) { // espera um pouquinho para pegar a pergunta junto
        ouviuMobi = true;
        espera = setTimeout(() => disparar(texto), 1800);
      }
    }
  };
  rec.onerror = (ev) => {
    if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
      dados.micLiberado = false; salvarDados();
      querOuvirChamado = false;
      if (!motorAtual) estado("parado", "Toque no Mobi para conversar");
    }
  };
  rec.onend = () => {
    if (recChamado === rec) recChamado = null;
    if (querOuvirChamado && !motorAtual) setTimeout(ouvirChamado, 400); // o navegador para sozinho de tempos em tempos
  };
  try { rec.start(); } catch { recChamado = null; }
}

function pararChamado() {
  querOuvirChamado = false;
  if (recChamado) { try { recChamado.abort(); } catch {} recChamado = null; }
}

function marcarMicLiberado() {
  if (dados.micLiberado) return;
  dados.micLiberado = true; salvarDados();
}

async function pedirMicrofone() {
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true });
    s.getTracks().forEach((t) => t.stop());
    marcarMicLiberado();
    return true;
  } catch { return false; }
}

// ---------- Painel (ajustes e acompanhamento) ----------
const campo = (id) => $(id);
campo("campoVoz").innerHTML = Object.entries(VOZES).map(([v, n]) => `<option value="${v}">${n}</option>`).join("");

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
  $("listaContatos").appendChild(div);
}

let rascunho = null; // cópia editada no painel, salva só no "Salvar"

function desenharListas() {
  const reg = registroHoje();
  // Hoje
  const conversas = dados.conversasPorDia[diaISO()] || 0;
  const ultima = dados.ultimaConversa ? new Date(dados.ultimaConversa) : null;
  const itensHoje = [
    `<li><span>Conversas hoje</span><strong>${conversas}</strong></li>`,
    `<li><span>Última conversa</span><strong>${ultima ? (diaISO(ultima) === diaISO() ? "hoje" : ultima.toLocaleDateString("pt-BR")) + " às " + ultima.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "ainda não"}</strong></li>`,
    ...lembretesDeHoje().sort((a, b) => a.hora.localeCompare(b.hora)).map((l) => {
      const r = reg[l.id] || {};
      const s = r.confirmado ? `<span class="ok">feito</span>` : r.ignorado ? "<span>começa amanhã</span>" : r.semResposta ? `<span class="pendente">sem resposta</span>` : r.tentativas ? `<span class="pendente">aguardando</span>` : "<span>mais tarde</span>";
      return `<li><span>${horaFalada(l.hora)} · ${escapar(l.texto)}</span>${s}</li>`;
    }),
  ];
  $("resumoHoje").innerHTML = itensHoje.join("");

  $("listaLembretes").innerHTML = rascunho.lembretes.length
    ? rascunho.lembretes.slice().sort((a, b) => a.hora.localeCompare(b.hora)).map((l) =>
      `<li><span>${horaFalada(l.hora)} · ${escapar(l.texto)}${l.remedio ? " (remédio)" : ""} <small>${l.todoDia ? "todo dia" : l.data}</small></span><button type="button" class="x" data-tirar-lembrete="${l.id}">Tirar</button></li>`).join("")
    : "<li><small>Nenhum ainda. A pessoa também pode pedir falando: “me lembra do remédio às nove”.</small></li>";

  $("listaAniversarios").innerHTML = rascunho.aniversarios.length
    ? rascunho.aniversarios.map((a, i) => `<li><span>${escapar(a.nome)} · ${doisDigitos(a.dia)}/${doisDigitos(a.mes)}</span><button type="button" class="x" data-tirar-ani="${i}">Tirar</button></li>`).join("")
    : "<li><small>Nenhum ainda.</small></li>";

  $("listaCompras").innerHTML = rascunho.compras.length
    ? rascunho.compras.map((c) => `<li>${escapar(c)}</li>`).join("")
    : "<li><small>Vazia. A pessoa pode ditar: “Mobi, põe arroz na lista”.</small></li>";

  $("listaMemoria").innerHTML = rascunho.memoria.length
    ? rascunho.memoria.map((f) => `<li>${escapar(f)}</li>`).join("")
    : "<li><small>Nada ainda. O Mobi vai aprendendo nas conversas.</small></li>";
}

function abrirPainel() {
  rascunho = JSON.parse(JSON.stringify(dados));
  campo("campoNome").value = dados.nome;
  campo("campoVoz").value = dados.voz;
  campo("campoModo").value = dados.modo;
  campo("campoVozCelular").checked = dados.vozCelular;
  campo("campoChamado").checked = dados.chamarPorVoz !== false;
  campo("cuidaNome").value = dados.cuidador?.nome || "";
  campo("cuidaTel").value = dados.cuidador?.telefone || "";
  $("listaContatos").innerHTML = "";
  dados.contatos.forEach(linhaContato);
  $("blocoHoje").hidden = !dados.configurado;
  desenharListas();
  el.painel.showModal();
}

$("abrirPainel").onclick = abrirPainel;
$("addContato").onclick = () => linhaContato();
$("addLembrete").onclick = () => {
  const texto = campo("novoTexto").value.trim();
  if (!texto) return campo("novoTexto").focus();
  const l = { id: "l" + Date.now().toString(36), texto, hora: campo("novaHora").value || "09:00", todoDia: campo("novoTodoDia").checked, remedio: campo("novoRemedio").checked, criadoEm: Date.now() };
  if (!l.todoDia) l.data = horaHoje(l.hora) > Date.now() ? diaISO() : diaISO(new Date(Date.now() + 864e5));
  rascunho.lembretes.push(l);
  campo("novoTexto").value = "";
  desenharListas();
};
$("addAniversario").onclick = () => {
  const nome = campo("aniNome").value.trim(), data = campo("aniData").value;
  if (!nome || !data) return;
  const [, m, d] = data.split("-").map(Number);
  rascunho.aniversarios.push({ nome, dia: d, mes: m });
  campo("aniNome").value = ""; campo("aniData").value = "";
  desenharListas();
};
el.painel.addEventListener("click", (ev) => {
  const l = ev.target.closest("[data-tirar-lembrete]");
  if (l) { rascunho.lembretes = rascunho.lembretes.filter((x) => x.id !== l.dataset.tirarLembrete); desenharListas(); }
  const a = ev.target.closest("[data-tirar-ani]");
  if (a) { rascunho.aniversarios.splice(+a.dataset.tirarAni, 1); desenharListas(); }
});
$("limparCompras").onclick = () => { rascunho.compras = []; desenharListas(); };
$("apagarMemoria").onclick = () => {
  if (confirm("Apagar tudo o que o Mobi lembra (inclusive o nome)?")) {
    rascunho.memoria = []; campo("campoNome").value = ""; desenharListas();
  }
};

el.painel.addEventListener("close", () => {
  if (el.painel.returnValue !== "salvar") { document.dispatchEvent(new Event("mobi:painel-cancelado")); return; }
  dados.lembretes = rascunho.lembretes;
  dados.aniversarios = rascunho.aniversarios;
  dados.compras = rascunho.compras;
  dados.memoria = rascunho.memoria;
  dados.nome = campo("campoNome").value.trim();
  dados.voz = campo("campoVoz").value;
  dados.modo = campo("campoModo").value;
  dados.vozCelular = campo("campoVozCelular").checked;
  dados.chamarPorVoz = campo("campoChamado").checked;
  dados.cuidador = { nome: campo("cuidaNome").value.trim(), telefone: campo("cuidaTel").value.trim() };
  dados.contatos = [...$("listaContatos").querySelectorAll(".contato")]
    .map((d) => ({
      nome: d.querySelector(".c-nome").value.trim(),
      parentesco: d.querySelector(".c-par").value.trim(),
      telefone: d.querySelector(".c-tel").value.trim(),
    }))
    .filter((c) => c.nome && c.telefone);
  salvarDados();
  atualizarSaudacao(); atualizarProximo();
  document.dispatchEvent(new Event("mobi:painel-salvo"));
  if (chamadoLigado()) ouvirChamado(); else pararChamado();
  if (!motorAtual) estado("parado", textoParado());
});

// ---------- Ao abrir ----------
atualizarSaudacao();
atualizarProximo();
(async () => {
  try {
    const perm = await navigator.permissions?.query({ name: "microphone" });
    if (perm?.state === "granted") marcarMicLiberado();
    if (perm?.state === "denied") { dados.micLiberado = false; salvarDados(); }
  } catch {}
  estado("parado", textoParado());
  ouvirChamado();
  verificarAgenda();
})();
