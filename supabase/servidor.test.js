import { describe, it, expect } from "vitest";
import { validarHistorico, validarMemoria, LIMITES } from "./functions/mobi-sessao/config.js";
import { devidosAgora } from "./functions/mobi-sessao/push-regras.js";

describe("validação do que chega na função", () => {
  const fala = { role: "user", parts: [{ text: "oi" }] };
  it("aceita uma conversa normal com ferramenta", () => {
    const h = validarHistorico([
      fala,
      { role: "model", parts: [{ functionCall: { name: "criar_lembrete", args: { hora: "09:00" } }, thoughtSignature: "abc" }] },
      { role: "user", parts: [{ functionResponse: { name: "criar_lembrete", response: { result: "ok" } } }] },
      { role: "model", parts: [{ text: "Pronto!" }] },
      { role: "user", parts: [{ inlineData: { mimeType: "audio/wav", data: "UklGR" } }] },
    ]);
    expect(h[1].parts[0].thoughtSignature).toBe("abc");
  });
  it("recusa papel desconhecido, ferramenta inventada e áudio fora do lugar", () => {
    expect(() => validarHistorico([{ role: "system", parts: [{ text: "x" }] }])).toThrow();
    expect(() => validarHistorico([fala, { role: "model", parts: [{ functionCall: { name: "rm_rf", args: {} } }] }])).toThrow();
    expect(() => validarHistorico([{ role: "user", parts: [{ inlineData: { mimeType: "audio/wav", data: "x" } }] }, fala])).toThrow();
    expect(() => validarHistorico([{ role: "user", parts: [{ inlineData: { mimeType: "image/png", data: "x" } }] }])).toThrow();
  });
  it("recusa pedidos grandes demais", () => {
    expect(() => validarHistorico(Array.from({ length: LIMITES.mensagens + 1 }, () => fala))).toThrow();
    expect(() => validarMemoria("x".repeat(LIMITES.memoria + 1))).toThrow();
    expect(() => validarHistorico([{ role: "user", parts: [{ text: "x".repeat(LIMITES.textoParte + 1) }] }])).toThrow();
  });
});

describe("avisos com o app fechado", () => {
  // 21/12/2026 09:00 em Cuiabá (UTC-4) = 13:00 UTC
  const as = (hhmm) => new Date(`2026-12-21T${hhmm}:00-04:00`);
  const linha = (extra = {}) => ({
    fuso: "America/Cuiaba",
    agenda: [{ id: "abc1", hora: "09:00", todoDia: true, remedio: true }, { id: "abc2", hora: "20:00", todoDia: true }],
    hoje: "2026-12-21", feitos: [], adiados: {}, ...extra,
  });
  it("avisa na hora e tenta de novo 30 e 60 minutos depois", () => {
    expect(devidosAgora(linha(), as("09:00")).map((l) => l.id)).toEqual(["abc1"]);
    expect(devidosAgora(linha(), as("09:30")).map((l) => l.id)).toEqual(["abc1"]);
    expect(devidosAgora(linha(), as("10:00")).map((l) => l.id)).toEqual(["abc1"]);
    expect(devidosAgora(linha(), as("10:30"))).toEqual([]);
  });
  it("não avisa o que já foi feito hoje, mas avisa de novo amanhã", () => {
    expect(devidosAgora(linha({ feitos: ["abc1"] }), as("09:30"))).toEqual([]);
    expect(devidosAgora(linha({ feitos: ["abc1"] }), new Date("2026-12-22T09:00:00-04:00")).length).toBe(1);
  });
  it("respeita o 'daqui a pouco'", () => {
    const adiados = { abc1: as("09:15").getTime() };
    expect(devidosAgora(linha({ adiados }), as("09:15")).map((l) => l.id)).toEqual(["abc1"]);
  });
  it("lembrete criado hoje depois do horário só começa amanhã", () => {
    const l = linha({ agenda: [{ id: "abc3", hora: "09:00", todoDia: true, criadoEm: as("09:10").getTime() }] });
    expect(devidosAgora(l, as("09:30"))).toEqual([]);
  });
});
