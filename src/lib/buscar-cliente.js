// Búsqueda de clientes por inicio: "jo" encuentra José, Jorge, Ana Jovel... (nombre o cualquier palabra que empiece así).
export const normalizar = t => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
export function coincideInicio(nombre, consulta) {
  const q = normalizar(consulta), n = normalizar(nombre);
  if (!q) return true;
  return n.startsWith(q) || n.includes(' ' + q);
}
