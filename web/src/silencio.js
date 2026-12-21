// Vigia de silêncio, igual nos dois jeitos de conversar.
// Fase 0: conversa normal. Depois de `perguntaMs` sem a pessoa falar -> "perguntar" (fase 1).
// Fase 1: depois de `encerraMs` desde que o Mobi terminou de perguntar -> "despedir" (fase 2).
// Só a fala da PESSOA volta para a fase 0. O Mobi terminar de falar não conta como atividade dela.
export const SILENCIO_PERGUNTA_MS = 60 * 1000;
export const SILENCIO_ENCERRA_MS = 40 * 1000;

export function criarVigia({ perguntaMs = SILENCIO_PERGUNTA_MS, encerraMs = SILENCIO_ENCERRA_MS } = {}) {
  let fase = 0, referencia = Date.now(), mobiFalando = false;
  return {
    get fase() { return fase; },
    // a pessoa falou (ou tocou num botão): tudo volta ao normal
    pessoa(agora = Date.now()) { fase = 0; referencia = agora; },
    // o Mobi começou ou terminou de falar: o relógio só conta com ele calado
    mobiFalando(sim, agora = Date.now()) { mobiFalando = sim; if (!sim) referencia = agora; },
    tick(agora = Date.now()) {
      if (mobiFalando) return null;
      const parado = agora - referencia;
      if (fase === 0 && parado > perguntaMs) { fase = 1; referencia = agora; return "perguntar"; }
      if (fase === 1 && parado > encerraMs) { fase = 2; return "despedir"; }
      return null;
    },
    reiniciar(agora = Date.now()) { fase = 0; referencia = agora; mobiFalando = false; },
  };
}
