import { describe, it, expect } from "vitest";
import { structuredCloneSafe } from "./teste-util.js";
import { PADRAO, migrar } from "./dados.js";
import { horaHoje, diaISO } from "./datas.js";
import { telefone, telefoneValido, novoId } from "./util.js";
import {
  criarLembrete, avaliarAgenda, confirmar, adiar, acharLembrete, acharLembretes, semResposta,
  horaValida, criarTimer, vencerTimers, INTERVALO_MS, situacao,
} from "./lembretes.js";
import { criarVigia } from "./silencio.js";
import { aparar } from "./historico.js";

const novo = () => structuredCloneSafe(PADRAO);
const dia = (hhmm) => horaHoje(hhmm, new Date(2026, 11, 21, 12).getTime()); // 21/12/2026
const MIN = 60000;

describe("identificadores", () => {
  it("não se repetem mesmo no mesmo milissegundo", () => {
    const ids = new Set(Array.from({ length: 500 }, () => novoId()));
    expect(ids.size).toBe(500);
  });
  it("dados antigos com ids repetidos são corrigidos ao abrir", () => {
    const d = migrar({ lembretes: [{ id: "a", texto: "x", hora: "08:00" }, { id: "a", texto: "y", hora: "20:00" }] });
    expect(new Set(d.lembretes.map((l) => l.id)).size).toBe(2);
  });
});

describe("telefone", () => {
  it("formata números brasileiros", () => {
    expect(telefone("(65) 99999-0000")).toBe("5565999990000");
    expect(telefone("065 99999 0000")).toBe("5565999990000");
    expect(telefone("0 15 65 99999 0000")).toBe("5565999990000");
    expect(telefone("+55 65 3322-1100")).toBe("556533221100");
    expect(telefoneValido("9999-0000")).toBe(false);
  });
});

describe("horário", () => {
  it("aceita formatos comuns e recusa inválidos", () => {
    expect(horaValida("9")).toBe("09:00");
    expect(horaValida("21:30")).toBe("21:30");
    expect(horaValida("9h15")).toBe("09:15");
    expect(horaValida("25:00")).toBe(null);
    expect(horaValida("12:75")).toBe(null);
  });
});

describe("lembretes", () => {
  it("remédio de 12 em 12 horas: dois lembretes independentes", () => {
    const d = novo();
    const a = criarLembrete(d, { texto: "remédio da pressão", hora: "08:00", remedio: true }, dia("07:00")).lembrete;
    const b = criarLembrete(d, { texto: "remédio da pressão", hora: "20:00", remedio: true }, dia("07:00")).lembrete;
    expect(a.id).not.toBe(b.id);
    confirmar(d, a, dia("08:05"));
    expect(situacao(d, a, dia("08:06"))).toBe("feito");
    expect(situacao(d, b, dia("08:06"))).toBe("depois");
  });

  it("'já tomei' às 20h confirma o das 20h, não o das 8h", () => {
    const d = novo();
    criarLembrete(d, { texto: "remédio da pressão", hora: "08:00" }, dia("07:00"));
    const noite = criarLembrete(d, { texto: "remédio da pressão", hora: "20:00" }, dia("07:00")).lembrete;
    expect(acharLembrete(d, "remédio", { agora: dia("20:02") }).id).toBe(noite.id);
  });

  it("dá preferência ao último que tocou", () => {
    const d = novo();
    const a = criarLembrete(d, { texto: "remédio azul", hora: "08:00" }, dia("07:00")).lembrete;
    criarLembrete(d, { texto: "remédio branco", hora: "08:10" }, dia("07:00"));
    expect(acharLembrete(d, "remédio", { ultimoTocado: a, agora: dia("08:12") }).id).toBe(a.id);
    expect(acharLembretes(d, "remédio branco")[0].texto).toBe("remédio branco");
  });

  it("toca na hora, tenta 3 vezes a cada 30 min e depois fica sem resposta", () => {
    const d = novo();
    const l = criarLembrete(d, { texto: "remédio", hora: "09:00" }, dia("08:00")).lembrete;
    expect(avaliarAgenda(d, dia("08:59")).disparar).toBe(null);
    expect(avaliarAgenda(d, dia("09:00")).disparar.tentativa).toBe(0);
    expect(avaliarAgenda(d, dia("09:10")).disparar).toBe(null);
    expect(avaliarAgenda(d, dia("09:00") + INTERVALO_MS).disparar.tentativa).toBe(1);
    expect(avaliarAgenda(d, dia("09:00") + 2 * INTERVALO_MS).disparar.tentativa).toBe(2);
    const fim = avaliarAgenda(d, dia("09:00") + 3 * INTERVALO_MS);
    expect(fim.disparar).toBe(null);
    expect(fim.semResposta.map((x) => x.id)).toEqual([l.id]);
    expect(semResposta(d, dia("11:00")).length).toBe(1);
  });

  it("'daqui a pouco' não gasta tentativas nem gera alerta falso para a família", () => {
    const d = novo();
    criarLembrete(d, { texto: "remédio", hora: "09:00" }, dia("08:00"));
    let t = dia("09:00");
    for (let i = 0; i < 5; i++) {
      const { disparar } = avaliarAgenda(d, t);
      expect(disparar).not.toBe(null);
      adiar(d, disparar.lembrete, 15, t);
      t += 15 * MIN;
    }
    expect(semResposta(d, t).length).toBe(0);
  });

  it("criado depois do horário só começa amanhã", () => {
    const d = novo();
    const l = criarLembrete(d, { texto: "caminhar", hora: "07:00" }, dia("10:00")).lembrete;
    expect(avaliarAgenda(d, dia("10:01")).disparar).toBe(null);
    expect(situacao(d, l, dia("10:01"))).toBe("amanha");
    const amanha = dia("07:00") + 24 * 60 * MIN;
    expect(avaliarAgenda(d, amanha).disparar.lembrete.id).toBe(l.id);
  });

  it("app fechado na hora: não toca 7 horas depois e não acusa sem resposta", () => {
    const d = novo();
    const l = criarLembrete(d, { texto: "remédio", hora: "08:00" }, dia("07:00")).lembrete;
    const r = avaliarAgenda(d, dia("15:00"));
    expect(r.disparar).toBe(null);
    expect(situacao(d, l, dia("15:00"))).toBe("perdido");
    expect(semResposta(d, dia("15:00")).length).toBe(0);
  });

  it("lembrete de uma vez criado depois do horário fica para amanhã", () => {
    const d = novo();
    const l = criarLembrete(d, { texto: "ligar pra Ana", hora: "09:00", todoDia: false }, dia("10:00")).lembrete;
    expect(l.data).toBe(diaISO(new Date(dia("09:00") + 24 * 60 * MIN)));
  });
});

describe("timers", () => {
  it("timer vencido com o app fechado há muito tempo é descartado sem falar", () => {
    const d = novo();
    criarTimer(d, 20, "arroz", dia("10:00"));
    criarTimer(d, 5, "chá", dia("10:00"));
    const r = vencerTimers(d, dia("10:22"));
    expect(r.vencidos.map((t) => t.motivo)).toEqual(["arroz"]);
    expect(r.descartados.map((t) => t.motivo)).toEqual(["chá"]);
    expect(d.timers.length).toBe(0);
  });
});

describe("vigia de silêncio", () => {
  it("sem resposta, só se despede depois do tempo de espera (sem cobrar 'ainda está aí?')", () => {
    let t = 0;
    const v = criarVigia({ esperaMs: 45000 });
    v.reiniciar(t);
    expect(v.tick((t += 44000))).toBe(null);
    expect(v.tick((t += 2000))).toBe("despedir");
    expect(v.fase).toBe(2);
    expect(v.tick((t += 60000))).toBe(null); // despede uma vez só
  });
  it("o tempo só conta com o Mobi calado (ele falando não gasta a espera)", () => {
    let t = 0;
    const v = criarVigia({ esperaMs: 45000 });
    v.reiniciar(t);
    v.mobiFalando(true, t);
    expect(v.tick((t += 90000))).toBe(null);
    v.mobiFalando(false, t);
    expect(v.tick((t += 30000))).toBe(null);
    expect(v.tick((t += 16000))).toBe("despedir");
  });
  it("se a pessoa fala (ou ri), volta ao normal e a espera recomeça", () => {
    let t = 0;
    const v = criarVigia({ esperaMs: 1000 });
    v.reiniciar(t);
    expect(v.tick((t += 1500))).toBe("despedir");
    v.pessoa(t);
    expect(v.fase).toBe(0);
    expect(v.tick((t += 500))).toBe(null);
  });
});

describe("histórico", () => {
  const fala = (t) => ({ role: "user", parts: [{ text: t }] });
  const chamada = { role: "model", parts: [{ functionCall: { name: "x" } }] };
  const resposta = { role: "user", parts: [{ functionResponse: { name: "x" } }] };
  const mobi = { role: "model", parts: [{ text: "ok" }] };
  it("nunca começa com resposta de ferramenta solta", () => {
    const h = [fala("a"), chamada, resposta, mobi, fala("b"), chamada, resposta, mobi];
    const cortado = aparar(h, 6);
    expect(cortado[0]).toEqual(fala("b"));
  });
  it("não mexe quando cabe", () => {
    const h = [fala("a"), mobi];
    expect(aparar(h, 40)).toBe(h);
  });
});
