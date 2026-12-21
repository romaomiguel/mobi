// Estado da tela (sinais do Preact) e o que é compartilhado durante a conversa.
import { signal } from "@preact/signals";

// "parado" | "conectando" | "ouvindo" | "pensando" | "falando"
export const fase = signal("parado");
export const status = signal("");
export const legenda = signal("");      // o que o Mobi está dizendo
export const ouvido = signal("");       // o que o Mobi entendeu da pessoa
export const acao = signal(null);       // botão grande na tela (lembrete, WhatsApp, ligar)
export const aviso = signal(null);      // mensagem rápida no rodapé: { texto, desfazer? }
export const telaAtual = signal("inicio"); // "inicio" | "principal"
export const painelAberto = signal(false);

// Coisas da conversa em andamento
export const ctx = { motor: null, ultimoLembreteTocado: null };

export function estado(nome, texto) {
  fase.value = nome;
  if (texto !== undefined) status.value = texto;
  if (nome !== "ouvindo" && nome !== "pensando") ouvido.value = "";
}
export const mostrarLegenda = (t) => { legenda.value = t || ""; };
export const mostrarOuvido = (t) => { ouvido.value = t || ""; };
export const mostrarAcao = (a) => { acao.value = a || null; };

let relogioAviso = null;
export function avisar(texto, desfazer) {
  clearTimeout(relogioAviso);
  aviso.value = { texto, desfazer };
  relogioAviso = setTimeout(() => { aviso.value = null; }, desfazer ? 6000 : 3500);
}
