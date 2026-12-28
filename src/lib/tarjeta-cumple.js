// Tarjeta de felicitación de cumpleaños (imagen JPG 1080×1350) dibujada en un canvas, con la foto del cliente si existe.
// Navegadores antiguos (p. ej. Chrome/Edge/Firefox viejos en equipos de caja) no traen roundRect: se agrega una versión equivalente solo si falta.
if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
    r = Math.min(Array.isArray(r) ? (r[0] || 0) : (r || 0), w / 2, h / 2);
    this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r); this.arcTo(x + w, y + h, x, y + h, r); this.arcTo(x, y + h, x, y, r); this.arcTo(x, y, x + w, y, r); this.closePath();
  };
}
export async function cargarImagen(url) {
  if (!url) return null;
  try {
    const r = await fetch(url, { mode: 'cors', credentials: 'omit' });
    if (!r.ok) return null;
    return await createImageBitmap(await r.blob());
  } catch { return null; }
}
export function lineas(ctx, texto, ancho) {
  const out = []; let l = '';
  for (const w of String(texto).split(/\s+/)) {
    const t = l ? l + ' ' + w : w;
    if (ctx.measureText(t).width > ancho && l) { out.push(l); l = w; } else l = t;
  }
  if (l) out.push(l);
  return out;
}
export async function dibujarTarjetaCumple({ nombre, fotoUrl, logoUrl, negocio, regalo, tema }) {
  if (tema === 'destino') return dibujarTarjetaDestino({ nombre, fotoUrl, logoUrl, negocio, regalo });
  const W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'), ORO = '#E8B84A', F = 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';
  const [foto, logo] = await Promise.all([cargarImagen(fotoUrl), cargarImagen(logoUrl)]);
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#101b2e'); g.addColorStop(1, '#1d3557');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // confeti determinista
  const col = [ORO, '#ffffff', '#4fb3a5', '#e86a5f'];
  for (let i = 0; i < 70; i++) {
    const px = (i * 197 + 53) % W, py = (i * 331 + 29) % 520, s = 10 + (i * 7) % 16;
    if (px > 230 && px < 850 && py > 60 && py < 470) continue; // no tapar logo ni título
    x.save(); x.translate(px, py); x.rotate(i * 0.7); x.globalAlpha = 0.75; x.fillStyle = col[i % col.length];
    if (i % 3 === 0) { x.beginPath(); x.arc(0, 0, s / 2, 0, 7); x.fill(); } else x.fillRect(-s / 2, -s / 4, s, s / 2);
    x.restore();
  }
  x.strokeStyle = ORO; x.lineWidth = 6; x.strokeRect(36, 36, W - 72, H - 72);
  x.textAlign = 'center'; x.textBaseline = 'alphabetic';
  if (logo) { const h = 110, w = Math.min(300, logo.width * h / logo.height); x.drawImage(logo, (W - w) / 2, 80, w, h); }
  else { x.fillStyle = ORO; x.font = `700 44px ${F}`; x.fillText(negocio, W / 2, 150); }
  x.fillStyle = '#ffffff'; x.font = `800 92px ${F}`; x.fillText('¡Feliz', W / 2, 330);
  x.fillStyle = ORO; x.fillText('cumpleaños!', W / 2, 430);
  // foto circular
  const cx = W / 2, cy = 670, r = 190;
  x.beginPath(); x.arc(cx, cy, r + 12, 0, 7); x.fillStyle = ORO; x.fill();
  x.save(); x.beginPath(); x.arc(cx, cy, r, 0, 7); x.clip();
  if (foto) { const k = Math.max(2 * r / foto.width, 2 * r / foto.height), w = foto.width * k, h = foto.height * k; x.drawImage(foto, cx - w / 2, cy - h / 2, w, h); }
  else { x.fillStyle = '#2b4a78'; x.fillRect(cx - r, cy - r, 2 * r, 2 * r); x.fillStyle = '#fff'; x.font = `700 200px ${F}`; x.textBaseline = 'middle'; x.fillText((String(nombre).trim()[0] || '?').toUpperCase(), cx, cy + 8); x.textBaseline = 'alphabetic'; }
  x.restore();
  let tam = 78; x.fillStyle = '#ffffff'; x.font = `800 ${tam}px ${F}`;
  while (x.measureText(nombre).width > W - 160 && tam > 40) { tam -= 4; x.font = `800 ${tam}px ${F}`; }
  x.fillText(nombre, W / 2, 970);
  x.fillStyle = '#dbe5f3'; x.font = `400 38px ${F}`;
  lineas(x, `Todo el equipo de ${negocio} te desea un día lleno de alegría y bendiciones.`, W - 200).forEach((l, i) => x.fillText(l, W / 2, 1050 + i * 50));
  if (regalo) {
    x.fillStyle = ORO; x.beginPath(); x.roundRect(110, 1175, W - 220, 100, 50); x.fill();
    x.fillStyle = '#101b2e'; x.font = `700 32px ${F}`;
    const ls = lineas(x, '🎁 ' + regalo, W - 300); ls.forEach((l, i) => x.fillText(l, W / 2, 1225 + (i - (ls.length - 1) / 2) * 38));
  }
  return c;
}
export async function compartirTarjetaCumple({ nombre, telefono, fotoUrl, logoUrl, negocio, regalo, mensaje, toast, tema }) {
  const canvas = await dibujarTarjetaCumple({ nombre, fotoUrl, logoUrl, negocio, regalo, tema });
  const blob = await new Promise((ok, no) => canvas.toBlob(b => b ? ok(b) : no(new Error('El navegador no pudo crear la imagen.')), 'image/jpeg', 0.92));
  const archivo = new File([blob], 'Cumpleanos-' + String(nombre).replace(/\s+/g, '-') + '.jpg', { type: 'image/jpeg' });
  // En el computador de Destino el panel "Compartir" de Windows no sirve (sin contactos ni WhatsApp): se descarga la imagen y se abre WhatsApp Web.
  const escritorio = tema === 'destino' && !/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
  if (escritorio) return vistaEscritorio({ canvas, blob, archivo, telefono, mensaje, toast });
  if (!escritorio && navigator.canShare?.({ files: [archivo] })) {
    try { await navigator.share({ files: [archivo], text: mensaje }); return; } catch (e) { if (e?.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = archivo.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
  const tel = String(telefono || '').replace(/\D/g, ''), num = tel.length === 10 ? '57' + tel : tel;
  let abierta = null;
  if (num.length >= 7) abierta = window.open('https://wa.me/' + num + '?text=' + encodeURIComponent(mensaje), '_blank');
  if (abierta) abierta.opener = null;
  toast?.(abierta === null && num.length >= 7 ? 'Tarjeta descargada. El navegador bloqueó WhatsApp: permite las ventanas emergentes o abre el chat a mano y adjunta la imagen.' : 'Tarjeta descargada en Descargas. Adjúntala en el chat de WhatsApp.');
}

// Tarjeta con la identidad de Destino Barber: negro, plata y blanco, tipografía de barbería clásica.
async function dibujarTarjetaDestino({ nombre, fotoUrl, logoUrl, negocio, regalo }) {
  const W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'), CX = W / 2;
  const SERIF = '"Rye","Playfair Display","Georgia","Noto Serif","Times New Roman",serif', SANS = 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';
  const [foto, logo] = await Promise.all([cargarImagen(fotoUrl), cargarImagen(logoUrl)]);
  const plata = (y0, y1) => { const g = x.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, '#ffffff'); g.addColorStop(0.45, '#c9ced6'); g.addColorStop(0.55, '#8f96a1'); g.addColorStop(1, '#f2f4f7'); return g; };
  const espaciado = px => { try { x.letterSpacing = px + 'px'; } catch { /* navegadores sin soporte */ } };
  x.fillStyle = '#080808'; x.fillRect(0, 0, W, H);
  const v = x.createRadialGradient(CX, 330, 40, CX, 330, 760); v.addColorStop(0, 'rgba(210,214,222,0.22)'); v.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = v; x.fillRect(0, 0, W, H);
  x.save(); x.translate(CX, 330); for (let i = 0; i < 36; i++) { x.rotate(Math.PI / 18); x.fillStyle = i % 2 ? 'rgba(255,255,255,0.045)' : 'rgba(255,255,255,0.015)'; x.beginPath(); x.moveTo(0, 0); x.lineTo(-70, -900); x.lineTo(70, -900); x.closePath(); x.fill(); } x.restore();
  x.save(); x.beginPath(); x.rect(0, 0, W, H); x.rect(70, 70, W - 140, H - 140); x.clip('evenodd');
  x.strokeStyle = 'rgba(255,255,255,0.07)'; x.lineWidth = 26; for (let i = -H; i < W + H; i += 70) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + H, H); x.stroke(); } x.restore();
  const chispas = [[110, 150, 18], [960, 210, 14], [150, 520, 12], [940, 600, 20], [120, 930, 16], [965, 980, 12], [180, 1190, 14], [905, 1160, 18]];
  for (const [px, py, r] of chispas) { x.save(); x.translate(px, py); x.fillStyle = 'rgba(255,255,255,0.85)'; x.beginPath(); x.moveTo(0, -r); x.quadraticCurveTo(0, 0, r, 0); x.quadraticCurveTo(0, 0, 0, r); x.quadraticCurveTo(0, 0, -r, 0); x.quadraticCurveTo(0, 0, 0, -r); x.fill(); x.restore(); }
  x.strokeStyle = plata(30, H - 30); x.lineWidth = 5; x.strokeRect(34, 34, W - 68, H - 68);
  x.lineWidth = 1.5; x.strokeRect(52, 52, W - 104, H - 104);
  for (const [px, py] of [[34, 34], [W - 34, 34], [34, H - 34], [W - 34, H - 34]]) { x.save(); x.translate(px, py); x.rotate(Math.PI / 4); x.fillStyle = '#080808'; x.fillRect(-14, -14, 28, 28); x.strokeStyle = '#d7dbe2'; x.lineWidth = 3; x.strokeRect(-14, -14, 28, 28); x.restore(); }
  x.textAlign = 'center'; x.textBaseline = 'alphabetic';
  const R = 150, LY = 245;
  if (logo) {
    x.save(); x.shadowColor = 'rgba(255,255,255,0.35)'; x.shadowBlur = 40; x.beginPath(); x.arc(CX, LY, R + 12, 0, 7); x.fillStyle = plata(LY - R, LY + R); x.fill(); x.restore();
    x.beginPath(); x.arc(CX, LY, R + 4, 0, 7); x.fillStyle = '#080808'; x.fill();
    x.drawImage(logo, CX - R, LY - R, 2 * R, 2 * R);
  } else { x.fillStyle = plata(150, 330); x.font = `700 64px ${SERIF}`; x.fillText(String(negocio).toUpperCase(), CX, LY + 20); }
  const titulo = (txt, y, max, tam) => { let t = tam; x.font = `900 ${t}px ${SERIF}`; espaciado(4); while (x.measureText(txt).width > max && t > 40) { t -= 4; x.font = `900 ${t}px ${SERIF}`; }
    x.lineJoin = 'round'; x.lineWidth = 10; x.strokeStyle = '#000'; x.strokeText(txt, CX, y); x.fillStyle = plata(y - t, y + 10); x.fillText(txt, CX, y); espaciado(0); };
  titulo('¡FELIZ', 505, W - 200, 96); titulo('CUMPLEAÑOS!', 610, W - 150, 112);
  const sep = y => { x.strokeStyle = plata(y - 5, y + 5); x.lineWidth = 2; x.beginPath(); x.moveTo(150, y); x.lineTo(CX - 28, y); x.moveTo(CX + 28, y); x.lineTo(W - 150, y); x.stroke(); x.save(); x.translate(CX, y); x.rotate(Math.PI / 4); x.fillStyle = '#e8ebf0'; x.fillRect(-8, -8, 16, 16); x.restore(); };
  sep(655);
  const FY = 860, FR = 150;
  x.save(); x.beginPath(); x.arc(CX, FY, FR + 30, 0, 7); x.clip(); x.fillStyle = '#f5f5f5'; x.fillRect(CX - FR - 30, FY - FR - 30, 2 * FR + 60, 2 * FR + 60);
  x.strokeStyle = '#17181b'; x.lineWidth = 22; for (let i = -400; i < 400; i += 46) { x.beginPath(); x.moveTo(CX + i - 200, FY + 260); x.lineTo(CX + i + 200, FY - 260); x.stroke(); } x.restore();
  x.beginPath(); x.arc(CX, FY, FR + 31, 0, 7); x.strokeStyle = plata(FY - FR, FY + FR); x.lineWidth = 4; x.stroke();
  x.beginPath(); x.arc(CX, FY, FR + 4, 0, 7); x.fillStyle = '#080808'; x.fill();
  x.save(); x.beginPath(); x.arc(CX, FY, FR, 0, 7); x.clip();
  if (foto) { const k = Math.max(2 * FR / foto.width, 2 * FR / foto.height), w = foto.width * k, h = foto.height * k; x.drawImage(foto, CX - w / 2, FY - h / 2, w, h); }
  else { const g = x.createLinearGradient(0, FY - FR, 0, FY + FR); g.addColorStop(0, '#2a2c31'); g.addColorStop(1, '#0e0f11'); x.fillStyle = g; x.fillRect(CX - FR, FY - FR, 2 * FR, 2 * FR); x.fillStyle = plata(FY - 90, FY + 90); x.font = `900 190px ${SERIF}`; x.textBaseline = 'middle'; x.fillText((String(nombre).trim()[0] || '?').toUpperCase(), CX, FY + 8); x.textBaseline = 'alphabetic'; }
  x.restore();
  let tam = 84; x.font = `900 ${tam}px ${SERIF}`; espaciado(2); while (x.measureText(nombre).width > W - 200 && tam > 40) { tam -= 4; x.font = `900 ${tam}px ${SERIF}`; }
  x.fillStyle = '#ffffff'; x.shadowColor = 'rgba(255,255,255,0.35)'; x.shadowBlur = 18; x.fillText(nombre, CX, 1100); x.shadowBlur = 0; espaciado(0);
  sep(1128);
  x.fillStyle = '#c9ced6'; x.font = `400 34px ${SANS}`;
  const ls = lineas(x, `Todo el equipo de ${negocio} te desea un día lleno de alegría y bendiciones.`, W - 260); ls.forEach((l, i) => x.fillText(l, CX, 1182 + i * 44));
  let yb = 1228 + (ls.length - 1) * 44;
  if (regalo) { x.fillStyle = plata(yb - 10, yb + 70); x.beginPath(); x.roundRect(130, yb, W - 260, 70, 35); x.fill(); x.fillStyle = '#0a0a0a'; x.font = `700 28px ${SANS}`; x.fillText('🎁 ' + regalo, CX, yb + 45); }
  x.fillStyle = '#f4f5f7'; x.beginPath(); x.roundRect(170, H - 118, W - 340, 54, 8); x.fill();
  x.fillStyle = '#0a0a0a'; x.font = `900 28px ${SERIF}`; espaciado(3); x.fillText('MARCANDO LA DIFERENCIA · SINCE 2022', CX, H - 82); espaciado(0);
  return c;
}

// Computador de Destino: WhatsApp Web no recibe imágenes por enlace. Se muestra la tarjeta en pantalla y, con un clic,
// se copia al portapapeles y se abre el chat: la cajera solo pega con Ctrl+V. Si no se puede copiar, se descarga.
function vistaEscritorio({ canvas, blob, archivo, telefono, mensaje, toast }) {
  document.getElementById('tc-vista')?.remove();
  const url = URL.createObjectURL(blob), tel = String(telefono || '').replace(/\D/g, ''), num = tel.length === 10 ? '57' + tel : tel;
  const caja = document.createElement('div'); caja.id = 'tc-vista';
  caja.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.72);display:grid;place-items:center;padding:12px;overflow:auto';
  caja.innerHTML = '<div style="background:#fff;color:#111;border-radius:14px;max-width:440px;width:100%;padding:16px;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;text-align:center">'
    + '<h3 style="margin:0 0 8px">Tarjeta lista</h3><img alt="Tarjeta de cumpleaños" style="width:100%;max-height:52vh;object-fit:contain;border-radius:10px;background:#111" src="' + url + '">'
    + '<p id="tc-ayuda" style="margin:10px 0;font-size:15px;line-height:1.4">1. Toca <b>Copiar y abrir WhatsApp</b>.<br>2. En el chat, presiona <b>Ctrl + V</b> y luego <b>Enviar</b>.</p>'
    + '<div style="display:grid;gap:8px"><button type="button" id="tc-ok" style="padding:12px;border:0;border-radius:10px;background:#111;color:#fff;font-weight:700;font-size:16px;cursor:pointer">Copiar y abrir WhatsApp</button>'
    + '<button type="button" id="tc-desc" style="padding:10px;border:1px solid #bbb;border-radius:10px;background:#fff;color:#111;font-size:15px;cursor:pointer">Descargar imagen</button>'
    + '<button type="button" id="tc-x" style="padding:10px;border:0;background:none;color:#555;font-size:15px;cursor:pointer">Cerrar</button></div></div>';
  document.body.appendChild(caja);
  const cerrar = () => { caja.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000); };
  const descargar = () => { const a = document.createElement('a'); a.href = url; a.download = archivo.name; document.body.appendChild(a); a.click(); a.remove(); };
  const ayuda = caja.querySelector('#tc-ayuda');
  const pngListo = new Promise(ok => canvas.toBlob(ok, 'image/png')); // se prepara mientras se ve la vista previa
  caja.querySelector('#tc-x').onclick = cerrar;
  caja.querySelector('#tc-desc').onclick = descargar;
  caja.querySelector('#tc-ok').onclick = async () => {
    let copiada = false;
    try {
      const png = await pngListo;
      if (png && navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') { await Promise.race([navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]), new Promise((_, no) => setTimeout(() => no(new Error('tiempo')), 2500))]); copiada = true; }
    } catch { copiada = false; }
    if (!copiada) descargar();
    let abierta = null;
    if (num.length >= 7) { abierta = window.open('https://wa.me/' + num + '?text=' + encodeURIComponent(mensaje), '_blank'); if (abierta) abierta.opener = null; }
    ayuda.innerHTML = copiada
      ? '<b>Imagen copiada.</b> En el chat de WhatsApp presiona <b>Ctrl + V</b> y luego <b>Enviar</b>.'
      : '<b>No se pudo copiar; la imagen se descargó.</b> En WhatsApp usa el clip 📎 y elige la imagen de la carpeta Descargas.';
    if (num.length >= 7 && abierta === null) ayuda.innerHTML += '<br><b>El navegador bloqueó la ventana de WhatsApp:</b> permite las ventanas emergentes de esta página o abre el chat a mano.';
    toast?.(copiada ? 'Imagen copiada. Pégala en el chat con Ctrl+V.' : 'Tarjeta descargada. Adjúntala en el chat de WhatsApp.');
  };
}
