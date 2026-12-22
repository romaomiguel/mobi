// Vozes que o servidor oferece além das do Gemini: as da Microsoft (Azure na função; Azure ou Edge no PC).
// A função do Supabase não conhece a ação "vozes": aí a lista extra fica vazia.
import { signal } from "@preact/signals";
import { api } from "./api.js";

export const VOZES_GEMINI = {
  Achird: "Achird: amigável",
  Puck: "Puck: animado",
  Umbriel: "Umbriel: tranquilo",
  Sadachbia: "Sadachbia: alegre",
  Algieba: "Algieba: suave",
  Zubenelgenubi: "Zubenelgenubi: descontraído",
  Charon: "Charon: calmo, mais grave",
  Kore: "Kore: voz feminina",
};

export const vozesExtras = signal([]); // [{ id: "ms:...", nome: "..." }]
let carregou = false;

export async function carregarVozes() {
  if (carregou) return;
  carregou = true;
  try {
    const r = await api({ acao: "vozes" }, { tempo: 5000, tentativas: 1 });
    if (Array.isArray(r?.vozes)) vozesExtras.value = r.vozes.filter((v) => v?.id && v?.nome);
  } catch {}
}
