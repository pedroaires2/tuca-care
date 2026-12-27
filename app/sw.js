// Tuca Care: abre sem internet e recebe notificações. VERSAO é trocada a cada montagem.
const VERSAO = 'desenvolvimento';
const ARQUIVOS = ['./', 'estilo.css', 'regras.js', 'leitura.js', 'remedios.js', 'racao.js', 'app.js', 'manifesto.json', 'fontes/fraunces-variavel.woff2', 'fontes/figtree-variavel.woff2', 'imagens/tuca.webp', 'imagens/tuca-192.png', ...[0, 5, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map(n => `imagens/racao-${n}.webp`)];

self.addEventListener('install', e => e.waitUntil(caches.open(VERSAO).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== VERSAO) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSAO).then(async c => (await c.match(e.request, { ignoreSearch: true })) || fetch(e.request)));
});
self.addEventListener('push', e => {
  let a = {};
  try { a = e.data.json(); } catch { /* aviso sem conteúdo */ }
  e.waitUntil(self.registration.showNotification(a.titulo || 'Tuca Care', { body: a.corpo || 'Há uma novidade no aplicativo do Tuca.', icon: 'imagens/tuca-192.png', data: a.tela || 'inicio', ...(a.marca ? { tag: a.marca, renotify: true } : {}) })); // o segundo aviso da mesma dose substitui o primeiro
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil((async () => {
    const alvo = new URL('./#' + e.notification.data, self.registration.scope).href;
    for (const c of await self.clients.matchAll({ type: 'window' })) { await c.focus(); return c.postMessage({ tela: e.notification.data }); }
    return self.clients.openWindow(alvo);
  })());
});
