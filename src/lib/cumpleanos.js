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
