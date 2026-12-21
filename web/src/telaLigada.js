// Tela ligada: durante a conversa, sempre. Fora dela, conforme o ajuste ("nunca", "carregando", "sempre").
// Com a tela ligada o chamado "Mobi", os lembretes e o timer continuam funcionando.
// Depois de um tempo parado, a tela vira um relógio grande (modo relógio), mais escuro à noite.
import { signal, effect } from "@preact/signals";
import { dados, revisao } from "./dados.js";
import { fase, painelAberto, telaAtual } from "./tela.js";

export const carregando = signal(false);
export const bateriaConhecida = signal(false);
export const modoRelogio = signal(false);
export const telaPresa = signal(false);

const PARADO_ATE_RELOGIO_MS = 90 * 1000;
let trava = null, pedindo = false, ultimoToque = Date.now(), relogio = null;

function querTelaLigada() {
  if (fase.value !== "parado") return true;
  if (telaAtual.value !== "principal") return false;
  if (dados.telaLigada === "sempre") return true;
  return dados.telaLigada === "carregando" && carregando.value;
}

async function atualizar() {
  const quer = querTelaLigada();
  if (!("wakeLock" in navigator) || document.hidden) return;
  if (quer && !trava && !pedindo) {
    pedindo = true;
    try {
      trava = await navigator.wakeLock.request("screen");
      telaPresa.value = true;
      trava.addEventListener("release", () => { trava = null; telaPresa.value = false; });
    } catch {} finally { pedindo = false; }
  } else if (!quer && trava) {
    trava.release().catch(() => {});
    trava = null;
    telaPresa.value = false;
  }
}

export function acordarTela() {
  ultimoToque = Date.now();
  if (modoRelogio.value) modoRelogio.value = false;
}

function conferirRelogio() {
  const pode = fase.value === "parado" && telaPresa.value && !painelAberto.value && telaAtual.value === "principal";
  if (!pode) { if (modoRelogio.value) modoRelogio.value = false; return; }
  if (!modoRelogio.value && Date.now() - ultimoToque > PARADO_ATE_RELOGIO_MS) modoRelogio.value = true;
}

export function iniciarTelaLigada() {
  navigator.getBattery?.().then((b) => {
    bateriaConhecida.value = true;
    carregando.value = b.charging;
    b.addEventListener("chargingchange", () => { carregando.value = b.charging; });
  }).catch(() => {});
  effect(() => { revisao.value; fase.value; carregando.value; telaAtual.value; atualizar(); });
  effect(() => { if (fase.value !== "parado") acordarTela(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { trava = null; atualizar(); acordarTela(); } });
  ["pointerdown", "keydown"].forEach((ev) => document.addEventListener(ev, acordarTela, { passive: true }));
  clearInterval(relogio);
  relogio = setInterval(conferirRelogio, 5000);
}
