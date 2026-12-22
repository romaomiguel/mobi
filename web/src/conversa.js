// Começar e terminar a conversa, e o relógio que confere lembretes e timers.
import { dados, salvarDados } from "./dados.js";
import { diaISO, horaFalada } from "./datas.js";
import { telefone } from "./util.js";
import { avaliarAgenda, vencerTimers, semResposta, confirmar, adiar } from "./lembretes.js";
import { executarFerramenta } from "./ferramentas.js";
import { blocoMemoria } from "./memoria.js";
import { mensagemDeErro, relatarErro, aquecer } from "./api.js";
import { garantirSom, tocarSinal } from "./som.js";
import { MotorEconomico } from "./motores/economico.js";
import { MotorAoVivo } from "./motores/aovivo.js";
import { chamadoLigado, ouvirChamado, pararChamado, ouvindoChamado, configurarChamado } from "./chamado.js";
import { notificar } from "./notificacoes.js";
import { ctx, estado, fase, mostrarAcao, mostrarLegenda, mostrarOuvido, acao, painelAberto } from "./tela.js";

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const DA_PESSOA = new Set(["toque", "chamado", "inicio"]);
let sessaoAtual = null;

export function textoParado() {
  return chamadoLigado() ? "Diga “Mobi” ou toque nele" : "Toque no Mobi para conversar";
}

function aberturaPadrao() {
  const ultima = dados.ultimaConversa ? diaISO(new Date(dados.ultimaConversa)) : null;
  if (!dados.nome && !ultima) return "(A pessoa abriu o app pela primeira vez. Diga oi de um jeito leve, diga que você é o Mobi e pergunte o nome dela. Só isso.)";
  if (ultima !== diaISO() && new Date().getHours() < 12) {
    return "(É a primeira conversa do dia. Dê bom dia, diga o dia da semana e conte em poucas palavras os lembretes e aniversários de hoje, se houver."
      + (dados.bomDiaFamilia !== false ? " No fim, ofereça mandar um bom dia pra família." : "")
      + " Depois devolva a vez.)";
  }
  return "(A pessoa te chamou. Diga só um oi curtinho e natural, como um neto chegando, e deixe ela falar. Não sugira assunto.)";
}

// origem: "toque" | "chamado" | "inicio" (a pessoa puxou) ou "lembrete" | "timer" (o Mobi puxou)
export async function comecar({ abertura, fala, origem = "toque" } = {}) {
  aquecer();
  const daPessoa = DA_PESSOA.has(origem);
  if (ctx.motor) {
    if (abertura || fala) ctx.motor.nota([abertura, fala].filter(Boolean).join("\n"), { daPessoa });
    return;
  }
  if (origem !== "lembrete") mostrarAcao(null);
  mostrarLegenda(""); mostrarOuvido("");
  const estavaOuvindoChamado = ouvindoChamado();
  pararChamado();

  if (!abertura) {
    abertura = aberturaPadrao();
    if (fala && abertura.startsWith("(A pessoa te chamou")) abertura = ""; // ela já disse o que queria
  }
  const hoje = diaISO();
  if (daPessoa) {
    dados.ultimaConversa = Date.now();
    dados.conversasPorDia[hoje] = (dados.conversasPorDia[hoje] || 0) + 1;
  } else {
    dados.avisosPorDia[hoje] = (dados.avisosPorDia[hoje] || 0) + 1;
  }
  sessaoAtual = { inicio: Date.now(), origem, modo: dados.modo };
  salvarDados();

  const motor = dados.modo === "aovivo" ? MotorAoVivo : MotorEconomico;
  ctx.motor = motor;
  estado("conectando", "Só um instantinho…");
  garantirSom();
  if (estavaOuvindoChamado) await espera(300); // libera o microfone do reconhecimento de voz
  try {
    await motor.iniciar({
      abertura, fala,
      memoria: () => blocoMemoria(),
      ferramenta: executarFerramenta,
      encerrar: encerrarConversa,
    });
  } catch (erro) {
    console.error(erro);
    if (ctx.motor === motor) encerrarConversa(undefined, erro);
  }
}

// Chamado pelos motores quando a conversa acaba, ou pelo botão Parar
export function encerrarConversa(texto, erro) {
  const m = ctx.motor;
  ctx.motor = null;
  m?.parar();
  if (sessaoAtual) {
    dados.sessoes.push({ ...sessaoAtual, fim: Date.now(), ...(erro ? { erro: erro.status || erro.name || "erro" } : {}) });
    sessaoAtual = null;
    salvarDados();
  }
  if (erro) relatarErro(erro);
  estado("parado", erro ? mensagemDeErro(erro) : texto || "Até mais! " + textoParado());
  mostrarAvisoCuidador();
  setTimeout(ouvirChamado, 800);
}

// Tocar no Mobi: começa a conversa ou, se ele estiver falando, faz ele parar e escutar
export function tocarNoMobi() {
  garantirSom();
  if (!ctx.motor) return comecar({ origem: "toque" });
  if (fase.value === "falando") ctx.motor.interromper?.();
}

configurarChamado((fala) => comecar(fala ? { fala, origem: "chamado" } : { origem: "chamado" }));

// ---------- Lembretes ----------
function dispararLembrete(l, tentativa) {
  ctx.ultimoLembreteTocado = l;
  tocarSinal();
  notificar(l.remedio ? "Hora do remédio" : "Lembrete do Mobi", l.texto);
  const nota = `(Chegou a hora do lembrete "${l.texto}"${l.remedio ? ", que é um remédio" : ""}, marcado para ${horaFalada(l.hora)}.`
    + (tentativa > 0 ? " Você já lembrou antes e ela ainda não confirmou: diga que ainda falta e peça para fazer agora." : "")
    + " Seja direto: diga numa frase curta o que é para fazer agora e pergunte se já fez. Nada de rodeio.)";
  mostrarAcao({ tipo: "lembrete", id: l.id, texto: l.texto, hora: l.hora, remedio: l.remedio, tentativa });
  comecar({ abertura: nota, origem: "lembrete" });
}

export function responderLembrete(resposta) {
  const a = acao.value;
  if (a?.tipo !== "lembrete") return;
  const l = dados.lembretes.find((x) => x.id === a.id);
  mostrarAcao(null);
  if (!l) return;
  if (resposta === "feito") {
    confirmar(dados, l);
    salvarDados();
    ctx.motor?.nota(`(Ela tocou no botão dizendo que já fez: "${l.texto}". Responda em poucas palavras, contente, e devolva a vez.)`, { daPessoa: true });
  } else {
    adiar(dados, l, 15);
    salvarDados();
    ctx.motor?.nota(`(Ela pediu para lembrar de "${l.texto}" daqui a pouco. Diga numa frase que lembra de novo em quinze minutos.)`, { daPessoa: true });
  }
}

// Lembretes sem resposta: botão para avisar quem acompanha (se cadastrado)
export function mostrarAvisoCuidador() {
  const c = dados.cuidador;
  const sem = semResposta(dados);
  if (ctx.motor || !sem.length || !c?.telefone || acao.value) return;
  const texto = `Oi${c.nome ? " " + c.nome : ""}! Aqui é o Mobi. ${dados.nome || "A pessoa"} não confirmou: ${sem.map((l) => `${l.texto} (${horaFalada(l.hora)})`).join(", ")}. Vale dar uma ligada.`;
  mostrarAcao({ tipo: "link", estilo: "zap", href: `https://wa.me/${telefone(c.telefone)}?text=${encodeURIComponent(texto)}`, texto: `Avisar ${c.nome || "a família"}` });
}

// ---------- Relógio do Mobi: confere lembretes e timers a cada 15 s ----------
export function verificarAgenda() {
  const agora = Date.now();
  const { vencidos, descartados } = vencerTimers(dados, agora);
  // com o painel aberto (família mexendo), o lembrete espera ele fechar
  const { disparar, semResposta: novos, mudou } = avaliarAgenda(dados, agora, { podeDisparar: !painelAberto.value });
  if (mudou || vencidos.length || descartados.length) salvarDados();
  vencidos.forEach((t) => {
    tocarSinal();
    notificar("Deu o tempo!", t.motivo || "O timer acabou.");
    comecar({ abertura: `(O timer de ${t.minutos} minutos${t.motivo ? ` para ${t.motivo}` : ""} acabou agora. Avise ela numa frase.)`, origem: "timer" });
  });
  if (disparar) dispararLembrete(disparar.lembrete, disparar.tentativa);
  if (novos.length) mostrarAvisoCuidador();
}

export function iniciarAgenda() {
  verificarAgenda();
  setInterval(verificarAgenda, 15 * 1000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) verificarAgenda(); });
}
