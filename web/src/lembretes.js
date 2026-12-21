// Regras dos lembretes e timers, sem tela: tudo recebe os dados e o "agora", para dar para testar.
import { diaISO, horaHoje, amanhaISO, doisDigitos } from "./datas.js";
import { normalizar, novoId, limitar } from "./util.js";

export const INTERVALO_MS = 30 * 60 * 1000;      // sem resposta: tenta de novo a cada 30 min
export const TENTATIVAS = 3;                      // no máximo 3 vezes
export const JANELA_MS = 6 * 60 * 60 * 1000;      // não puxa lembrete de mais de 6 h atrás
export const TIMER_VELHO_MS = 10 * 60 * 1000;     // timer que venceu com o app fechado há mais de 10 min é descartado

const registroDoDia = (d, agora) => (d.registro[diaISO(new Date(agora))] ||= {});

export function lembretesDoDia(d, agora = Date.now()) {
  const hoje = diaISO(new Date(agora));
  return d.lembretes.filter((l) => l.todoDia || l.data === hoje).sort((a, b) => a.hora.localeCompare(b.hora));
}

export function situacao(d, l, agora = Date.now()) {
  const r = d.registro[diaISO(new Date(agora))]?.[l.id] || {};
  if (r.confirmado) return "feito";
  if (r.ignorado) return "amanha";
  if (r.perdido) return "perdido";
  if (r.semResposta) return "semResposta";
  if (r.tentativas) return "aguardando";
  return "depois";
}

// Normaliza o horário que a IA ou o painel mandou: "9", "9:5", "09:30", "930" -> "09:30"
export function horaValida(texto) {
  const m = String(texto ?? "").trim().match(/^(\d{1,2})(?:[:h.]?(\d{2}))?$/);
  if (!m) return null;
  const h = +m[1], min = +(m[2] ?? 0);
  if (h > 23 || min > 59) return null;
  return `${doisDigitos(h)}:${doisDigitos(min)}`;
}

export function criarLembrete(d, { texto, hora, todoDia = true, data, remedio = false }, agora = Date.now()) {
  const h = horaValida(hora);
  if (!h) return { erro: "Horário inválido. Use HH:MM." };
  const l = {
    id: novoId(),
    texto: limitar(texto, 80) || "Lembrete",
    hora: h,
    todoDia: todoDia !== false,
    remedio: Boolean(remedio),
    criadoEm: agora,
  };
  if (!l.todoDia) {
    l.data = /^\d{4}-\d{2}-\d{2}$/.test(data || "") ? data : (horaHoje(h, agora) > agora ? diaISO(new Date(agora)) : amanhaISO(agora));
  }
  d.lembretes.push(l);
  return { lembrete: l };
}

// Confere a agenda. Devolve o lembrete que deve tocar agora (um de cada vez)
// e os que acabaram de ficar sem resposta. Altera o registro do dia.
export function avaliarAgenda(d, agora = Date.now(), { podeDisparar = true } = {}) {
  const reg = registroDoDia(d, agora);
  const hoje = diaISO(new Date(agora));
  let disparar = null, mudou = false;
  const semResposta = [];

  for (const l of lembretesDoDia(d, agora)) {
    const r = (reg[l.id] ||= {});
    if (r.confirmado || r.semResposta || r.ignorado || r.perdido) continue;
    const horario = horaHoje(l.hora, agora);
    // criado hoje depois do horário: começa só amanhã
    if (!r.tentativas && !r.adiadoAte && l.criadoEm > horario && diaISO(new Date(l.criadoEm)) === hoje) {
      r.ignorado = true; mudou = true; continue;
    }
    const alvo = r.adiadoAte || horario;
    if (agora < alvo) continue;
    if (!r.adiadoAte && r.ultimoDisparo && agora - r.ultimoDisparo < INTERVALO_MS) continue;
    // o app estava fechado na hora: não toca horas depois, mas também não acusa "sem resposta"
    if (!r.tentativas && !r.adiadoAte && agora - alvo > JANELA_MS) { r.perdido = true; mudou = true; continue; }
    if ((r.tentativas || 0) >= TENTATIVAS) { r.semResposta = true; mudou = true; semResposta.push(l); continue; }
    if (disparar || !podeDisparar) continue;
    r.tentativas = (r.tentativas || 0) + 1;
    r.ultimoDisparo = agora;
    r.adiadoAte = null;
    mudou = true;
    disparar = { lembrete: l, tentativa: r.tentativas - 1 };
  }
  return { disparar, semResposta, mudou };
}

export function confirmar(d, l, agora = Date.now()) {
  if (!l) return false;
  const r = (registroDoDia(d, agora)[l.id] ||= {});
  Object.assign(r, { confirmado: true, horaConfirmacao: agora, adiadoAte: null, semResposta: false });
  return true;
}

// "Daqui a pouco" é uma resposta: as tentativas recomeçam do zero
export function adiar(d, l, minutos = 15, agora = Date.now()) {
  if (!l) return false;
  const r = (registroDoDia(d, agora)[l.id] ||= {});
  const min = Math.min(240, Math.max(1, Number(minutos) || 15));
  Object.assign(r, { adiadoAte: agora + min * 60000, tentativas: 0, semResposta: false, perdido: false });
  return min;
}

export function semResposta(d, agora = Date.now()) {
  const reg = d.registro[diaISO(new Date(agora))] || {};
  return lembretesDoDia(d, agora).filter((l) => reg[l.id]?.semResposta && !reg[l.id]?.confirmado);
}

export function proximoPendente(d, agora = Date.now()) {
  const reg = d.registro[diaISO(new Date(agora))] || {};
  return lembretesDoDia(d, agora).find((l) => !reg[l.id]?.confirmado && !reg[l.id]?.ignorado && horaHoje(l.hora, agora) > agora) || null;
}

// Acha os lembretes que combinam com o que a pessoa disse, do mais provável para o menos.
// Desempate: o último que tocou, depois os de hoje ainda não feitos, mais perto da hora atual.
export function acharLembretes(d, texto, { ultimoTocado = null, agora = Date.now() } = {}) {
  const alvo = normalizar(texto);
  const reg = d.registro[diaISO(new Date(agora))] || {};
  const deHoje = new Set(lembretesDoDia(d, agora).map((l) => l.id));
  const nota = (l) => {
    if (!alvo) return 1;
    const n = normalizar(l.texto);
    if (n === alvo) return 3;
    if (n.includes(alvo) || alvo.includes(n)) return 2;
    return alvo.split(" ").some((p) => p.length > 3 && n.includes(p)) ? 1 : 0;
  };
  return d.lembretes
    .map((l) => ({ l, nota: nota(l) }))
    .filter((x) => x.nota > 0)
    .sort((a, b) =>
      b.nota - a.nota
      || (b.l.id === ultimoTocado?.id) - (a.l.id === ultimoTocado?.id)
      || deHoje.has(b.l.id) - deHoje.has(a.l.id)
      || Boolean(reg[a.l.id]?.confirmado) - Boolean(reg[b.l.id]?.confirmado)
      || Math.abs(horaHoje(a.l.hora, agora) - agora) - Math.abs(horaHoje(b.l.hora, agora) - agora))
    .map((x) => x.l);
}

export function acharLembrete(d, texto, opcoes = {}) {
  if (!normalizar(texto) && opcoes.ultimoTocado) return opcoes.ultimoTocado;
  return acharLembretes(d, texto, opcoes)[0] || null;
}

// ---------- Timers ----------
export function criarTimer(d, minutos, motivo, agora = Date.now()) {
  const min = Number(minutos);
  if (!(min > 0)) return { erro: "Quantos minutos?" };
  const m = Math.min(600, Math.max(0.5, min));
  const t = { id: novoId("t"), fim: agora + m * 60000, minutos: m, motivo: limitar(motivo, 60) };
  d.timers.push(t);
  return { timer: t };
}

export function vencerTimers(d, agora = Date.now()) {
  const vencidos = d.timers.filter((t) => t.fim <= agora);
  if (!vencidos.length) return { vencidos: [], descartados: [] };
  d.timers = d.timers.filter((t) => t.fim > agora);
  return {
    vencidos: vencidos.filter((t) => agora - t.fim <= TIMER_VELHO_MS),
    descartados: vencidos.filter((t) => agora - t.fim > TIMER_VELHO_MS),
  };
}
