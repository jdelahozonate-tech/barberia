// Próximos cumpleaños de clientes. Función pura (sin red) para poder probarla.
// clientes: [{nombre, telefono, fecha_nacimiento:'YYYY-MM-DD'}]; hoy: 'YYYY-MM-DD' en la zona del negocio.
export function proximosCumpleanos(clientes, hoy, dias = 30) {
  const anio = Number(hoy.slice(0, 4));
  const base = Date.UTC(anio, Number(hoy.slice(5, 7)) - 1, Number(hoy.slice(8, 10)));
  const bisiesto = y => y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  return (clientes || []).filter(c => c?.fecha_nacimiento).map(c => {
    const [, m, d] = String(c.fecha_nacimiento).slice(0, 10).split('-').map(Number);
    const fecha = y => (m === 2 && d === 29 && !bisiesto(y)) ? Date.UTC(y, 1, 28) : Date.UTC(y, m - 1, d);
    let f = fecha(anio); if (f < base) f = fecha(anio + 1);
    return { c, f, dias: Math.round((f - base) / 864e5) };
  }).filter(x => x.dias <= dias).sort((a, b) => a.dias - b.dias || String(a.c.nombre).localeCompare(String(b.c.nombre)));
}

// Texto de felicitación según el negocio. negocio.cumple_promocion: null = promoción por defecto,
// '' = solo felicitar (sin regalo), otro texto = esa promoción.
const PROMO_DEFECTO = 'corte básico + 50% de descuento en otros servicios';
export function textoCumple(negocio, nombreNegocio) {
  const p = negocio?.cumple_promocion;
  const promo = p === null || p === undefined ? PROMO_DEFECTO : String(p).trim();
  const lugar = nombreNegocio || negocio?.nombre || 'la barbería';
  const mensaje = nombre => promo
    ? 'Hola ' + nombre + ', ¡feliz cumpleaños de parte de ' + lugar + '! 🎂 Queremos regalarte ' + promo + '. Pásate cuando quieras y reclama tu regalo.'
    : 'Hola ' + nombre + ', ¡feliz cumpleaños de parte de ' + lugar + '! 🎂 Te deseamos un día lleno de alegría y muchas bendiciones. Gracias por ser parte de nuestra familia.';
  return { promo, regalo: promo ? 'Regalo: ' + promo : '', mensaje, leyenda: promo ? 'Regalo: ' + promo : 'Felicitación de cumpleaños' };
}
