// sw.js : Service Worker. Met l'application en cache pour un fonctionnement sans Internet.
const CACHE = 'gestionboutique-v2';
const COQUILLE = ['./', './index.html', './manifest.webmanifest', './icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(COQUILLE)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((noms) => Promise.all(noms.filter((nom) => nom !== CACHE).map((nom) => caches.delete(nom))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const requete = event.request;
  if (requete.method !== 'GET') return;
  if (new URL(requete.url).origin !== self.location.origin) return;

  // Page de l'appli : réseau d'abord, pour recevoir les mises à jour ; cache si pas d'Internet.
  if (requete.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        // Réseau lent : au bout de 4 secondes on ouvre la version gardée.
        const attente = new Promise((_, refus) => setTimeout(() => refus(new Error('lent')), 4000));
        const reponse = await Promise.race([fetch(requete), attente]);
        if (reponse.ok) {
          const cache = await caches.open(CACHE);
          cache.put('./index.html', reponse.clone());
        }
        return reponse;
      } catch {
        return (await caches.match('./index.html')) || (await caches.match('./')) || Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const enCache = await caches.match(requete, { ignoreSearch: true });
    if (enCache) return enCache;
    try {
      const reponse = await fetch(requete);
      if (reponse.ok) {
        const cache = await caches.open(CACHE);
        cache.put(requete, reponse.clone());
      }
      return reponse;
    } catch {
      if (requete.mode === 'navigate') {
        const accueil = await caches.match('./index.html');
        if (accueil) return accueil;
      }
      return Response.error();
    }
  })());
});
