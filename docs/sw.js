// Mobi — service worker
// 1) Abre o app mesmo sem internet (a conversa precisa de internet, mas a tela e os lembretes abrem).
// 2) Mostra as notificações de lembrete, inclusive as que chegam por push com o app fechado.
const CACHE = "mobi-v6";

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(["./", "./index.html", "./manifest.json", "./icone-192.png", "./captura-worklet.js?v=2"])).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return; // a conversa vai direto para a internet
  // página: internet primeiro (pega a versão nova), cache se estiver sem internet
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).then((r) => { const c = r.clone(); caches.open(CACHE).then((x) => x.put("./index.html", c)); return r; })
      .catch(() => caches.match("./index.html")));
    return;
  }
  // arquivos com nome versionado (assets/…): cache primeiro
  e.respondWith(caches.match(req).then((achado) => achado || fetch(req).then((r) => {
    if (r.ok && (url.pathname.includes("/assets/") || /\.(png|svg|woff2?)$/.test(url.pathname))) {
      const c = r.clone(); caches.open(CACHE).then((x) => x.put(req, c));
    }
    return r;
  })));
});

// Lembrete enviado pela função do Supabase (com o app fechado)
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { corpo: e.data?.text() }; }
  e.waitUntil(self.registration.showNotification(d.titulo || "Mobi", {
    body: d.corpo || "O Mobi quer falar com você.",
    icon: "icone-192.png",
    badge: "icone-192.png",
    tag: d.tag || "mobi-lembrete",
    renotify: true,
    requireInteraction: true,
    vibrate: [300, 150, 300, 150, 300],
    data: { url: "./?lembrete=" + encodeURIComponent(d.id || "") },
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const janelas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const j of janelas) if ("focus" in j) return j.focus();
    return self.clients.openWindow(e.notification.data?.url || "./");
  })());
});
