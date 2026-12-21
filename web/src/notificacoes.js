// Service worker: notificações (no Android, `new Notification()` não funciona; precisa dele)
// e funcionamento sem internet para abrir o app.
let registro = null;

export async function registrarServiceWorker() {
  if (!("serviceWorker" in navigator) || import.meta.env.DEV) return null;
  try {
    registro = await navigator.serviceWorker.register("sw.js", { scope: "./" });
    return registro;
  } catch (e) {
    console.warn("Service worker não registrou:", e);
    return null;
  }
}

export async function pedirPermissaoDeAvisos() {
  if (!("Notification" in window)) return "denied";
  if (Notification.permission !== "default") return Notification.permission;
  try { return await Notification.requestPermission(); } catch { return "denied"; }
}

export async function notificar(titulo, corpo) {
  if (!document.hidden || !("Notification" in window) || Notification.permission !== "granted") return;
  try {
    const reg = registro || (await navigator.serviceWorker?.ready);
    if (reg) {
      await reg.showNotification(titulo, { body: corpo, icon: "icone-192.png", badge: "icone-192.png", tag: "mobi", renotify: true, requireInteraction: true });
      return;
    }
    new Notification(titulo, { body: corpo, icon: "icone-192.png", tag: "mobi" });
  } catch {}
}

export const registroSW = () => registro;
