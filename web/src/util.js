// Pequenas utilidades sem dependência de tela

export function normalizar(t) {
  return String(t ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
}

// Número brasileiro para o formato do WhatsApp/telefone: 55 + DDD + número.
// Aceita "(65) 99999-0000", "065 99999 0000", "0 15 65 99999 0000" (com operadora) e "+55 65 ...".
export function telefone(t) {
  let d = String(t ?? "").replace(/\D/g, "").replace(/^0+/, "");
  if (!d) return "";
  if (d.startsWith("55") && (d.length === 12 || d.length === 13)) return d;
  if (d.length === 12 || d.length === 13) d = d.slice(2); // código de operadora (0XX)
  return d.length === 10 || d.length === 11 ? "55" + d : d;
}

export function telefoneValido(t) {
  const d = telefone(t);
  return d.length === 12 || d.length === 13;
}

// Identificador único mesmo quando dois itens nascem no mesmo milissegundo
let contador = 0;
export function novoId(prefixo = "l") {
  contador = (contador + 1) % 1296;
  return prefixo + Date.now().toString(36) + contador.toString(36).padStart(2, "0") + Math.random().toString(36).slice(2, 5);
}

export const limitar = (texto, max) => String(texto ?? "").trim().slice(0, max);
