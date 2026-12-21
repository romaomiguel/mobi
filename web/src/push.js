// Avisos com o app fechado (Web Push).
// O celular manda para a função só os HORÁRIOS dos lembretes (nunca o texto) e quais já foram feitos hoje.
// Na hora, a função manda uma notificação; tocar nela abre o Mobi, que fala o lembrete.
// Só aparece no painel se a função tiver as chaves VAPID configuradas (veja o README).
import { signal } from "@preact/signals";
import { api } from "./api.js";
import { dados, salvarDados, aoSalvar } from "./dados.js";
import { diaISO } from "./datas.js";
import { pedirPermissaoDeAvisos } from "./notificacoes.js";

// disponivel: null = conferindo, false = não dá neste aparelho/servidor, true = dá
export const push = signal({ disponivel: null, ativo: false, erro: "" });

let chave = null, relogio = null, ultimoEnvio = "";

const suportado = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

function base64UrlParaBytes(b64) {
  const p = (b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(p);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function agendaParaServidor() {
  const hoje = diaISO();
  const reg = dados.registro[hoje] || {};
  return {
    fuso: Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Cuiaba",
    agenda: dados.lembretes.map((l) => ({ id: l.id, hora: l.hora, todoDia: l.todoDia, data: l.data || null, remedio: l.remedio, criadoEm: l.criadoEm })),
    hoje,
    feitos: Object.keys(reg).filter((id) => reg[id].confirmado),
    adiados: Object.fromEntries(Object.entries(reg).filter(([, r]) => r.adiadoAte).map(([id, r]) => [id, r.adiadoAte])),
  };
}

async function inscricaoAtual() {
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

async function sincronizar(forcar = false) {
  if (!push.value.ativo) return;
  try {
    const sub = await inscricaoAtual();
    if (!sub) { push.value = { ...push.value, ativo: false }; return; }
    const corpo = { acao: "push-agenda", inscricao: sub.toJSON(), ...agendaParaServidor() };
    const assinatura = JSON.stringify(corpo);
    if (!forcar && assinatura === ultimoEnvio) return;
    await api(corpo, { tempo: 15000 });
    ultimoEnvio = assinatura;
    if (push.value.erro) push.value = { ...push.value, erro: "" };
  } catch (e) {
    console.warn("Não consegui mandar a agenda:", e);
    push.value = { ...push.value, erro: "Não consegui falar com o servidor. Tento de novo sozinho." };
  }
}

export async function ativarPush() {
  try {
    if ((await pedirPermissaoDeAvisos()) !== "granted") {
      push.value = { ...push.value, erro: "Os avisos estão bloqueados. Libere nas configurações do navegador." };
      return false;
    }
    const reg = await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription())
      || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlParaBytes(chave) }));
    dados.avisosNoCelular = true;
    salvarDados();
    push.value = { ...push.value, ativo: true, erro: "" };
    await sincronizar(true);
    return Boolean(sub);
  } catch (e) {
    console.error(e);
    push.value = { ...push.value, ativo: false, erro: "Este celular não aceitou os avisos. No iPhone, instale o Mobi na tela de início primeiro." };
    return false;
  }
}

export async function desativarPush() {
  dados.avisosNoCelular = false;
  salvarDados();
  try {
    const sub = await inscricaoAtual();
    if (sub) {
      api({ acao: "push-sair", endpoint: sub.endpoint }, { tempo: 10000 }).catch(() => {});
      await sub.unsubscribe();
    }
  } catch {}
  push.value = { ...push.value, ativo: false, erro: "" };
}

export async function iniciarPush() {
  if (!suportado() || import.meta.env.DEV) { push.value = { disponivel: false, ativo: false, erro: "" }; return; }
  try {
    const r = await api({ acao: "push-chave" }, { tempo: 10000, tentativas: 1 });
    chave = r.chave || null;
  } catch { chave = null; }
  if (!chave) { push.value = { disponivel: false, ativo: false, erro: "" }; return; }
  const sub = await inscricaoAtual().catch(() => null);
  const ativo = Boolean(sub) && dados.avisosNoCelular !== false && Notification.permission === "granted";
  push.value = { disponivel: true, ativo, erro: "" };
  if (ativo) sincronizar(true);
  // a cada mudança (lembrete novo, confirmado, adiado), manda a agenda de novo, sem pressa
  aoSalvar(() => { clearTimeout(relogio); relogio = setTimeout(() => sincronizar(), 4000); });
}
