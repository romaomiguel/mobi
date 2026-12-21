// Percebe quando a pessoa quer parar, sem depender só da IA lembrar de encerrar.
import { normalizar } from "./util.js";

const PARAR = [
  /\b(pode|vamos|quero|vou) (parar|desligar|encerrar|terminar)\b/,
  /\b(para|pare|chega|desliga|encerra|termina)( (de falar|a conversa|por hoje|agora|mobi))*$/,
  /\b(e|era) so isso\b/,
  /\b(tchau|ate (mais|logo|amanha|depois)|boa noite mobi|fui)\b/,
  /\bdepois a gente (conversa|se fala)\b/,
  /\b(vou|tenho que) (deitar|dormir|sair|ir embora|desligar)\b/,
];

export function querParar(fala) {
  const t = normalizar(fala || "").replace(/[^\p{L}\p{N} ]/gu, " ").replace(/\s+/g, " ").trim();
  if (!t || t.split(" ").length > 12) return false;
  return PARAR.some((r) => r.test(t));
}

// A IA se despediu ("é só me chamar") mas esqueceu de encerrar
export function mobiSeDespediu(texto) {
  const t = normalizar(texto || "");
  return /e so (me )?chamar|so dizer mobi|quando quiser.{0,20}(chama|chamar)|ate (mais|logo|amanha|a proxima)|tchau/.test(t);
}
