// Tarjeta de felicitación de cumpleaños (imagen JPG 1080×1350) dibujada en un canvas, con la foto del cliente si existe.
async function cargarImagen(url) {
  if (!url) return null;
  try {
    const r = await fetch(url, { mode: 'cors', credentials: 'omit' });
    if (!r.ok) return null;
    return await createImageBitmap(await r.blob());
  } catch { return null; }
}
function lineas(ctx, texto, ancho) {
  const out = []; let l = '';
  for (const w of String(texto).split(/\s+/)) {
    const t = l ? l + ' ' + w : w;
    if (ctx.measureText(t).width > ancho && l) { out.push(l); l = w; } else l = t;
  }
  if (l) out.push(l);
  return out;
}
export async function dibujarTarjetaCumple({ nombre, fotoUrl, logoUrl, negocio, regalo }) {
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
export async function compartirTarjetaCumple({ nombre, telefono, fotoUrl, logoUrl, negocio, regalo, mensaje, toast }) {
  const canvas = await dibujarTarjetaCumple({ nombre, fotoUrl, logoUrl, negocio, regalo });
  const blob = await new Promise((ok, no) => canvas.toBlob(b => b ? ok(b) : no(new Error('El navegador no pudo crear la imagen.')), 'image/jpeg', 0.92));
  const archivo = new File([blob], 'Cumpleanos-' + String(nombre).replace(/\s+/g, '-') + '.jpg', { type: 'image/jpeg' });
  if (navigator.canShare?.({ files: [archivo] })) {
    try { await navigator.share({ files: [archivo], text: mensaje }); return; } catch (e) { if (e?.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = archivo.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
  const tel = String(telefono || '').replace(/\D/g, ''), num = tel.length === 10 ? '57' + tel : tel;
  if (num.length >= 7) window.open('https://wa.me/' + num + '?text=' + encodeURIComponent(mensaje), '_blank', 'noopener');
  toast?.('Tarjeta guardada. Adjúntala en el chat de WhatsApp.');
}
