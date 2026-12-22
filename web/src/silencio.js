// Vigia de silêncio, igual nos dois jeitos de conversar.
// Fase 0: conversa normal. Depois de `esperaMs` com o Mobi calado e sem a pessoa falar -> "despedir" (fase 2).
// Não existe mais o "ainda está aí?": a pessoa pode estar pensando, rindo ou simplesmente não querer
// responder, e ser cobrada incomoda. Ela só ouve uma despedida curta, e é só chamar "Mobi" de novo.
// Só a fala (ou o riso) da PESSOA volta para a fase 0. O Mobi terminar de falar não conta como atividade dela.
export const SILENCIO_ESPERA_MS = 45 * 1000;

export function criarVigia({ esperaMs = SILENCIO_ESPERA_MS } = {}) {
  let fase = 0, referencia = Date.now(), mobiFalando = false;
  return {
    get fase() { return fase; },
    // a pessoa falou (ou tocou num botão): tudo volta ao normal
    pessoa(agora = Date.now()) { fase = 0; referencia = agora; },
    // o Mobi começou ou terminou de falar: o relógio só conta com ele calado
    mobiFalando(sim, agora = Date.now()) { mobiFalando = sim; if (!sim) referencia = agora; },
    tick(agora = Date.now()) {
      if (mobiFalando || fase !== 0) return null;
      if (agora - referencia > esperaMs) { fase = 2; return "despedir"; }
      return null;
    },
    reiniciar(agora = Date.now()) { fase = 0; referencia = agora; mobiFalando = false; },
  };
}
