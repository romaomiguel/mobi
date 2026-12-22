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

import { vozMicrosoft, limparParaMicrosoft, falarAzure, atender } from "./functions/mobi-sessao/config.js";
import { vi, afterEach } from "vitest";

describe("vozes da Microsoft", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("aceita só vozes da lista, inclusive o prefixo antigo edge:", () => {
    expect(vozMicrosoft("ms:pt-BR-FranciscaNeural")).toBe("pt-BR-FranciscaNeural");
    expect(vozMicrosoft("edge:pt-BR-ThalitaMultilingualNeural")).toBe("pt-BR-ThalitaMultilingualNeural");
    expect(vozMicrosoft("ms:en-US-Qualquer")).toBeNull();
    expect(vozMicrosoft("Achird")).toBeNull();
  });

  it("limpa o texto: sem '!', emoji, reticências nem marcação", () => {
    expect(limparParaMicrosoft("Boa noite! 😊")).toBe("Boa noite.");
    const t = limparParaMicrosoft("Hum... <break time='9s'/> pronto & fim!!");
    expect(t).not.toMatch(/[<>&!]/); // nada que o Azure leia como comando de voz
    expect(t.startsWith("Hum,")).toBe(true);
  });

  it("monta o pedido ao Azure e devolve mp3 em base64", async () => {
    const fetch = vi.fn(async () => new Response(new Uint8Array([1, 2, 3]), { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    const r = await falarAzure({ chave: "k", regiao: "brazilsouth", texto: "Oi!", voz: "pt-BR-FranciscaNeural", velocidade: "-5%" });
    const [url, op] = fetch.mock.calls[0];
    expect(url).toBe("https://brazilsouth.tts.speech.microsoft.com/cognitiveservices/v1");
    expect(op.headers["Ocp-Apim-Subscription-Key"]).toBe("k");
    expect(op.body).toContain('<voice name="pt-BR-FranciscaNeural"><prosody rate="-5%">Oi.</prosody>');
    expect(r).toMatchObject({ audio: "AQID", mime: "audio/mpeg" });
  });

  it("só oferece as vozes da Microsoft quando o Azure está configurado", async () => {
    expect((await atender({ acao: "vozes" }, { azure: null })).vozes).toEqual([]);
    expect((await atender({ acao: "vozes" }, { azure: { chave: "k", regiao: "r" } })).vozes.length).toBe(3);
  });
});
