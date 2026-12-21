// Datas e horários no fuso do próprio celular
export const DIA_MS = 24 * 60 * 60 * 1000;

export const doisDigitos = (n) => String(n).padStart(2, "0");

export function diaISO(d = new Date()) {
  const x = d instanceof Date ? d : new Date(d);
  return `${x.getFullYear()}-${doisDigitos(x.getMonth() + 1)}-${doisDigitos(x.getDate())}`;
}

// "09:30" de hoje (ou do dia de `d`) em milissegundos
export function horaHoje(hhmm, d = Date.now()) {
  const [h, m] = String(hhmm || "0:0").split(":").map(Number);
  const x = new Date(d);
  x.setHours(h || 0, m || 0, 0, 0);
  return x.getTime();
}

// "9h", "9h30"
export function horaFalada(hhmm) {
  const [h, m] = String(hhmm).split(":").map(Number);
  return m ? `${h}h${doisDigitos(m)}` : `${h}h`;
}

export function amanhaISO(agora = Date.now()) {
  const d = new Date(agora);
  d.setDate(d.getDate() + 1);
  return diaISO(d);
}

export function dataLonga(d = new Date()) {
  const t = d.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function horaRelogio(d = new Date()) {
  return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

export function saudacaoDoMomento(d = new Date()) {
  const h = d.getHours();
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}
