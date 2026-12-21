import { describe, it, expect } from "vitest";
import { querParar, mobiSeDespediu } from "./despedida.js";

describe("querParar", () => {
  it.each(["Para.", "Pare", "Mobi, pode parar", "chega por hoje", "pode desligar", "Tchau, Mobi!",
    "Obrigada, era só isso", "vou deitar agora", "depois a gente conversa", "para de falar", "quero parar"])
    ("entende '%s'", (f) => expect(querParar(f)).toBe(true));
  it.each(["Manda uma mensagem para a Ana", "Me lembra de ligar para o médico às três",
    "Que horas são?", "Para que serve esse remédio?", ""])
    ("não confunde '%s'", (f) => expect(querParar(f)).toBe(false));
});

describe("mobiSeDespediu", () => {
  it("reconhece despedida", () => expect(mobiSeDespediu("Até mais, Dona Maria! É só me chamar.")).toBe(true));
  it("não confunde conversa", () => expect(mobiSeDespediu("Hoje é segunda-feira.")).toBe(false));
});
