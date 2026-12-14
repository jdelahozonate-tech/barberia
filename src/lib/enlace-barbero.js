// Enlace personal de reservas de un barbero: las citas que lleguen por él quedan solo en su agenda.
export function enlaceReservasBarbero(slug, barberoId) {
  const base = location.origin + location.pathname.replace(/[^/]*$/, '');
  return `${base}reservar.html?n=${encodeURIComponent(slug)}&b=${encodeURIComponent(barberoId)}`;
}
export function textoEstado(url, nombreBarbero, nombreNegocio) {
  return `💈 Reserva tu cita conmigo en ${nombreNegocio}.\nEscoge tu día y hora aquí 👇\n${url}`;
}
export async function copiarTexto(texto) {
  try { await navigator.clipboard.writeText(texto); return true; } catch {
    const t = document.createElement('textarea'); t.value = texto; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.append(t); t.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; } t.remove(); return ok;
  }
}
// Bloque con el enlace y los botones de copiar / compartir (para el perfil del barbero y para administración).
export function htmlEnlaceBarbero(url, esc) {
  return `<label for="lk-url">Enlace de reservas</label><input id="lk-url" value="${esc(url)}" readonly>
  <button type="button" class="btn sec block" id="lk-copiar">Copiar enlace</button>
  <button type="button" class="btn sec block" id="lk-estado">Compartir en WhatsApp</button>`;
}
export function conectarEnlaceBarbero({ $, url, nombreBarbero, nombreNegocio, toast }) {
  $('#lk-copiar').onclick = async () => toast(await copiarTexto(url) ? 'Enlace copiado' : 'No se pudo copiar. Selecciónalo y cópialo a mano.', false);
  $('#lk-estado').onclick = async () => {
    const texto = textoEstado(url, nombreBarbero, nombreNegocio);
    if (navigator.share) { try { await navigator.share({ text: texto }); return; } catch (e) { if (e?.name === 'AbortError') return; } }
    toast(await copiarTexto(texto) ? 'Texto copiado. Pégalo en tu estado de WhatsApp.' : 'No se pudo copiar el texto.', false);
  };
}
