// Service worker mínimo: la app siempre pide lo más nuevo a internet.
// Solo guarda una copia de respaldo de la pantalla principal y los íconos.
const V = 'barberia-v103';
const BASE = ['./', 'index.html', 'src/lib/supabase.js', 'src/lib/ganancia-calculo.js', 'src/lib/cumpleanos.js', 'src/lib/tarjeta-cumple.js', 'src/lib/enlace-barbero.js', 'src/lib/tarjeta-reserva.js', 'src/lib/nombre-cuenta.js', 'src/lib/buscar-cliente.js', 'src/shared/utils.js', 'src/config/catalogos.js', 'src/modules/catalogos.js', 'src/modules/productos.js', 'src/modules/pedidos.js', 'src/modules/agenda.js', 'src/modules/equipo.js', 'src/modules/ventas.js', 'src/modules/finanzas.js', 'src/modules/inicio.js', 'src/modules/ajustes.js', 'src/modules/notificaciones.js', 'src/modules/reportes.js', 'src/modules/acceso.js', 'src/pages/admin.js', 'src/pages/reservar.js', 'src/pages/cita.js', 'icon-192.png', 'icon-512.png', 'manifest.webmanifest'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(BASE).catch(() => {})));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  // Datos (Supabase), fuentes y todo lo externo: directo a internet, sin guardar.
  if (r.method !== 'GET' || u.origin !== location.origin) return;
  // Mismo sitio: primero internet, y si no hay conexión, la copia guardada.
  e.respondWith(
    // 'no-cache': siempre pregunta al servidor si hay algo nuevo (GitHub Pages guarda copias hasta 10 minutos).
    fetch(r, { cache: 'no-cache' }).then(res => {
      if (res.ok) { const cp = res.clone(); caches.open(V).then(c => c.put(r, cp)); }
      return res;
    }).catch(() => caches.match(r).then(m => m || caches.match('index.html')))
  );
});
