// Ilova uchun service worker: avval internetdan oladi, internet yo'q bo'lsa saqlangan nusxani ko'rsatadi.
// Buyurtma yuborish (/.netlify/functions/...) hech qachon saqlanmaydi.
const OMBOR = "ilhom-food-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/.netlify/")) return;
  e.respondWith(
    fetch(e.request)
      .then(javob => {
        if (javob.ok) { const nusxa = javob.clone(); caches.open(OMBOR).then(c => c.put(e.request, nusxa)); }
        return javob;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
