// Imagen vertical (1080×1920) para el estado de WhatsApp: foto del barbero, logo, servicios con precio y condición de la reserva.
import { cargarImagen, lineas } from './tarjeta-cumple.js';
const pesos = n => '$' + new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 }).format(Number(n) || 0);

export async function dibujarTarjetaReserva({ barbero, fotoUrl, logoUrl, negocio, servicios, reserva, tema }) {
  const W = 1080, H = 1920, CX = W / 2, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'), SANS = 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';
  const destino = tema === 'destino';
  const SERIF = destino ? '"Rye","Playfair Display","Georgia","Noto Serif","Times New Roman",serif' : SANS;
  const P = destino
    ? { fondo: '#080808', glow: 'rgba(210,214,222,0.20)', acento: '#e8ebf0', texto: '#ffffff', suave: '#c9ced6', caja: 'rgba(255,255,255,0.07)', borde: '#c9ced6', botonTxt: '#0a0a0a' }
    : { fondo: '#101b2e', glow: 'rgba(232,184,74,0.20)', acento: '#E8B84A', texto: '#ffffff', suave: '#c7d2e3', caja: 'rgba(255,255,255,0.08)', borde: '#E8B84A', botonTxt: '#101b2e' };
  const metal = (y0, y1) => { const g = x.createLinearGradient(0, y0, 0, y1); if (destino) { g.addColorStop(0, '#ffffff'); g.addColorStop(0.45, '#c9ced6'); g.addColorStop(0.55, '#8f96a1'); g.addColorStop(1, '#f2f4f7'); } else { g.addColorStop(0, '#F6D77E'); g.addColorStop(1, '#C8942B'); } return g; };
  const espaciado = px => { try { x.letterSpacing = px + 'px'; } catch { /* sin soporte */ } };
  const ajustar = (txt, max, tam, peso, fam) => { let t = tam; x.font = `${peso} ${t}px ${fam}`; while (x.measureText(txt).width > max && t > 22) { t -= 2; x.font = `${peso} ${t}px ${fam}`; } return t; };
  const [foto, logo] = await Promise.all([cargarImagen(fotoUrl), cargarImagen(logoUrl)]);

  // fondo
  if (destino) { x.fillStyle = P.fondo; x.fillRect(0, 0, W, H); } else { const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#101b2e'); g.addColorStop(1, '#1d3557'); x.fillStyle = g; x.fillRect(0, 0, W, H); }
  const v = x.createRadialGradient(CX, 620, 40, CX, 620, 900); v.addColorStop(0, P.glow); v.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = v; x.fillRect(0, 0, W, H);
  x.save(); x.translate(CX, 620); for (let i = 0; i < 36; i++) { x.rotate(Math.PI / 18); x.fillStyle = i % 2 ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.012)'; x.beginPath(); x.moveTo(0, 0); x.lineTo(-80, -1300); x.lineTo(80, -1300); x.closePath(); x.fill(); } x.restore();
  x.strokeStyle = metal(40, H - 40); x.lineWidth = 5; x.strokeRect(36, 36, W - 72, H - 72); x.lineWidth = 1.5; x.strokeRect(54, 54, W - 108, H - 108);
  x.textAlign = 'center'; x.textBaseline = 'alphabetic';

  // logo
  const LR = 105, LY = 190;
  if (logo) {
    x.beginPath(); x.arc(CX, LY, LR + 8, 0, 7); x.fillStyle = metal(LY - LR, LY + LR); x.fill();
    x.beginPath(); x.arc(CX, LY, LR + 3, 0, 7); x.fillStyle = P.fondo; x.fill();
    x.save(); x.beginPath(); x.arc(CX, LY, LR, 0, 7); x.clip(); x.drawImage(logo, CX - LR, LY - LR, 2 * LR, 2 * LR); x.restore();
  } else { x.fillStyle = metal(150, 230); ajustar(String(negocio).toUpperCase(), W - 240, 64, 900, SERIF); x.fillText(String(negocio).toUpperCase(), CX, LY + 20); }

  // título
  x.lineJoin = 'round';
  const titulo = (txt, y, max, tam) => { const t = ajustar(txt, max, tam, 900, SERIF); espaciado(3); x.lineWidth = 9; x.strokeStyle = destino ? '#000' : 'rgba(0,0,0,0.35)'; x.strokeText(txt, CX, y); x.fillStyle = metal(y - t, y + 8); x.fillText(txt, CX, y); espaciado(0); };
  titulo('RESERVA TU CITA', 395, W - 160, 92);

  // foto del barbero
  const FY = 650, FR = 175;
  x.beginPath(); x.arc(CX, FY, FR + 14, 0, 7); x.fillStyle = metal(FY - FR, FY + FR); x.fill();
  x.beginPath(); x.arc(CX, FY, FR + 5, 0, 7); x.fillStyle = P.fondo; x.fill();
  x.save(); x.beginPath(); x.arc(CX, FY, FR, 0, 7); x.clip();
  if (foto) { const k = Math.max(2 * FR / foto.width, 2 * FR / foto.height), w = foto.width * k, h = foto.height * k; x.drawImage(foto, CX - w / 2, FY - h / 2, w, h); }
  else { x.fillStyle = destino ? '#1b1c1f' : '#223a5e'; x.fillRect(CX - FR, FY - FR, 2 * FR, 2 * FR); x.fillStyle = metal(FY - 90, FY + 90); x.font = `900 200px ${SERIF}`; x.textBaseline = 'middle'; x.fillText((String(barbero).trim()[0] || '?').toUpperCase(), CX, FY + 8); x.textBaseline = 'alphabetic'; }
  x.restore();

  // nombre
  x.fillStyle = P.suave; x.font = `600 34px ${SANS}`; espaciado(6); x.fillText('CON', CX, 905); espaciado(0);
  const tn = ajustar(String(barbero), W - 200, 92, 900, SERIF); x.fillStyle = P.texto; x.fillText(String(barbero), CX, 905 + 20 + tn * 0.85);
  const ySep = 905 + 20 + tn * 0.85 + 36;
  const sep = y => { x.strokeStyle = metal(y - 4, y + 4); x.lineWidth = 2; x.beginPath(); x.moveTo(150, y); x.lineTo(CX - 26, y); x.moveTo(CX + 26, y); x.lineTo(W - 150, y); x.stroke(); x.save(); x.translate(CX, y); x.rotate(Math.PI / 4); x.fillStyle = P.acento; x.fillRect(-8, -8, 16, 16); x.restore(); };
  sep(ySep);

  // servicios
  const lista = (servicios || []).filter(s => s && s.nombre);
  let y = ySep + 62;
  x.fillStyle = P.acento; x.font = `700 32px ${SANS}`; espaciado(5); x.fillText('SERVICIOS', CX, y); espaciado(0);
  const hayReserva = Number(reserva) > 0;
  const finLista = hayReserva ? 1500 : 1700;
  const dosCols = lista.length > 8;
  const colW = dosCols ? 450 : 780, filas = dosCols ? Math.ceil(lista.length / 2) : lista.length;
  const rowH = Math.max(46, Math.min(66, (finLista - (y + 28)) / Math.max(filas, 1))), fz = Math.min(34, Math.floor(rowH * 0.52));
  y += 28;
  lista.forEach((s, i) => {
    const col = dosCols ? Math.floor(i / filas) : 0, fila = dosCols ? i % filas : i;
    const x0 = dosCols ? (col ? W / 2 + 25 : 90) : (W - colW) / 2, yy = y + fila * rowH + rowH * 0.7;
    const precio = pesos(s.precio); x.textAlign = 'right'; x.fillStyle = P.texto; x.font = `800 ${fz}px ${SANS}`; x.fillText(precio, x0 + colW, yy);
    const pw = x.measureText(precio).width; x.textAlign = 'left'; x.font = `500 ${fz}px ${SANS}`; let n = String(s.nombre);
    while (x.measureText(n).width > colW - pw - 30 && n.length > 3) n = n.slice(0, -1); if (n !== s.nombre) n = n.trimEnd() + '…';
    x.fillStyle = P.suave; x.fillText(n, x0, yy);
    const nw = x.measureText(n).width; x.strokeStyle = 'rgba(255,255,255,0.18)'; x.setLineDash([2, 7]); x.lineWidth = 2; x.beginPath(); x.moveTo(x0 + nw + 12, yy - 6); x.lineTo(x0 + colW - pw - 12, yy - 6); x.stroke(); x.setLineDash([]);
  });
  x.textAlign = 'center';

  // condición de la reserva
  if (hayReserva) {
    const by = 1540, bh = 196; x.fillStyle = P.caja; x.beginPath(); x.roundRect(100, by, W - 200, bh, 22); x.fill();
    x.strokeStyle = P.borde; x.lineWidth = 2.5; x.beginPath(); x.roundRect(100, by, W - 200, bh, 22); x.stroke();
    x.fillStyle = P.acento; x.font = `800 36px ${SANS}`; x.fillText(`Reserva por adelantado: ${pesos(reserva)}`, CX, by + 62);
    x.fillStyle = P.suave; x.font = `500 30px ${SANS}`; lineas(x, 'Si cancelas la cita, pierdes el valor de la reserva.', W - 280).forEach((l, i) => x.fillText(l, CX, by + 112 + i * 40));
  }
  // pie
  x.fillStyle = P.texto; ajustar(String(negocio).toUpperCase(), W - 240, 40, 900, SERIF); espaciado(4); x.fillText(String(negocio).toUpperCase(), CX, 1796); espaciado(0);
  x.fillStyle = P.suave; x.font = `500 28px ${SANS}`; x.fillText('Reserva en el enlace de mi estado', CX, 1840);
  return c;
}

export async function compartirTarjetaReserva({ barbero, texto, toast, ...datos }) {
  const canvas = await dibujarTarjetaReserva({ barbero, ...datos });
  const blob = await new Promise((ok, no) => canvas.toBlob(b => b ? ok(b) : no(new Error('El navegador no pudo crear la imagen.')), 'image/jpeg', 0.92));
  const archivo = new File([blob], 'Reserva-' + String(barbero).replace(/\s+/g, '-') + '.jpg', { type: 'image/jpeg' });
  if (navigator.canShare?.({ files: [archivo] })) {
    try { await navigator.share({ files: [archivo], text: texto }); return; } catch (e) { if (e?.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = archivo.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast?.('Imagen guardada. Súbela a tu estado de WhatsApp y pega el enlace en el texto.');
}
