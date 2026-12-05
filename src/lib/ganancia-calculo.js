// ÚNICA fuente del cálculo de ganancia. Lo usan Ganancia neta, el panel gerencial y el Inicio.
// ganancia = ventas netas − costo de productos vendidos − obsequios − comisiones − gastos operativos.
// Si cambia una regla (p. ej. qué categoría es gasto), se cambia SOLO aquí.

// Categorías de gasto que NO son gasto operativo:
//  COMISIONES / PRODUCTOS: ya están en comisiones generadas y en el costo de productos (no se duplican).
//  DEVOLUCION_VENTA: ya se refleja en la venta anulada/ajustada.
//  RETIRO: es dinero que sale del negocio hacia el dueño, no un costo de operar.
export const CATEGORIAS_NO_OPERATIVAS = ['COMISIONES', 'PRODUCTOS', 'DEVOLUCION_VENTA', 'RETIRO'];

const num = v => Number(v) || 0;
const suma = (a, f) => (a || []).reduce((s, x) => s + num(f(x)), 0);

export const esGastoOperativo = g => !CATEGORIAS_NO_OPERATIVAS.includes(g?.categoria_gasto);

// ventas: filas de ventas NO anuladas (total_venta, descuento)
// detalles: detalle_ventas de esas ventas (tipo_item, cantidad, costo_unitario, comision_generada)
// gastos: todos los gastos del período (con categoria_gasto y valor)
// obsequios: movimientos_inventario tipo OBSEQUIO (cantidad, costo_unitario)
export function calcularGanancia({ ventas = [], detalles = [], gastos = [], obsequios = [] } = {}) {
  const gastosOperativos = gastos.filter(esGastoOperativo);
  const neto = suma(ventas, v => v.total_venta);
  const descuentos = suma(ventas, v => v.descuento);
  const costoProductos = suma(detalles.filter(d => d.tipo_item === 'PRODUCTO'), d => num(d.costo_unitario) * num(d.cantidad));
  const costoObsequios = suma(obsequios, o => num(o.cantidad) * num(o.costo_unitario));
  const comisiones = suma(detalles, d => d.comision_generada);
  const totalGastosOperativos = suma(gastosOperativos, g => g.valor);
  const retiros = suma(gastos.filter(g => g?.categoria_gasto === 'RETIRO'), g => g.valor);
  const ganancia = neto - costoProductos - costoObsequios - comisiones - totalGastosOperativos;
  return {
    neto, descuentos, bruto: neto + descuentos,
    costoProductos, costoObsequios, comisiones,
    gastosOperativos, totalGastosOperativos, retiros,
    ganancia, margen: neto > 0 ? ganancia / neto * 100 : 0
  };
}
