// Reporte de ganancia generada para la empresa (administración). Criterio:
// ganancia = ventas netas − costo de productos vendidos − obsequios − comisiones − gastos operativos.
import { inyectarEstilos, abrirDetalle } from './ui.js';
import { calcularGanancia } from '../lib/ganancia-calculo.js';
export function crearModuloGanancia(deps) {
 const { $, dlg, sb, S, esc, dinero, bonito, toast, traducir } = deps;
 const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
 const suma = (a, f) => a.reduce((s, x) => s + Number(f(x) || 0), 0);
 const PERIODOS = [['hoy', 'Hoy'], ['semana', 'Esta semana'], ['mes', 'Este mes'], ['mesant', 'Archivo · mes anterior'], ['custom', 'Personalizado (archivo)']];
 const rango = (k, a, b) => {
  const h = new Date(), d0 = new Date(h.getFullYear(), h.getMonth(), h.getDate());
  if (k === 'semana') { const s = new Date(d0); s.setDate(d0.getDate() - ((d0.getDay() + 6) % 7)); const m1 = new Date(h.getFullYear(), h.getMonth(), 1); if (s < m1) s.setTime(m1.getTime()); return [s, new Date(s.getFullYear(), s.getMonth(), s.getDate() + 7)]; }
  if (k === 'mes') return [new Date(h.getFullYear(), h.getMonth(), 1), new Date(h.getFullYear(), h.getMonth() + 1, 1)];
  if (k === 'mesant') return [new Date(h.getFullYear(), h.getMonth() - 1, 1), new Date(h.getFullYear(), h.getMonth(), 1)];
  if (k === 'custom') { const [y1, m1, n1] = (a || iso(h)).split('-').map(Number), [y2, m2, n2] = (b || a || iso(h)).split('-').map(Number); return [new Date(y1, m1 - 1, n1), new Date(y2, m2 - 1, n2 + 1)]; }
  return [d0, new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + 1)];
 };
 const f = x => new Date(x).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
 async function todos(q) { let out = [], d = 0; for (;;) { const { data, error } = await q().range(d, d + 999); if (error) return { error }; out = out.concat(data || []); if ((data || []).length < 1000) return { data: out }; d += 1000; } }
 async function ganancia() {
  inyectarEstilos();
  const nid = S.perfil.negocio_id, k = S.gk || 'mes', main = $('#main');
  const [a, b] = rango(k, S.ga, S.gb), A = a.toISOString(), B = b.toISOString();
  const nombreP = PERIODOS.find(x => x[0] === k)?.[1] || '';
  const cab = `<div class="rx-nav"><select id="gx-p" aria-label="Período">${PERIODOS.map(([v, l]) => `<option value="${v}"${v === k ? ' selected' : ''}>${l}</option>`).join('')}</select>${k === 'custom' ? `<input type="date" id="gx-a" value="${S.ga || iso(new Date())}"><input type="date" id="gx-b" value="${S.gb || S.ga || iso(new Date())}">` : ''}</div>`;
  main.innerHTML = `<section class="rx"><div class="rx-hero"><div class="rx-kick">DH Barber · Reporte gerencial</div><h2 class="rx-title">Ganancia de la empresa</h2><div class="rx-date">${esc(nombreP)} · ${a.toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })} – ${new Date(b - 1).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' })}</div>${cab}<p class="rx-bigl" style="margin-top:12px">Calculando…</p></div></section>`;
  bindCab();
  const [rv, rd, rg, ro] = await Promise.all([
   todos(() => sb.from('ventas').select('id,fecha_hora,total_bruto,descuento,total_venta,estado_venta,clientes(nombre),barberos(nombre)').eq('negocio_id', nid).neq('estado_venta', 'ANULADA').gte('fecha_hora', A).lt('fecha_hora', B).order('fecha_hora')),
   todos(() => sb.from('detalle_ventas').select('id,tipo_item,descripcion,cantidad,subtotal,costo_unitario,comision_generada,ventas!inner(fecha_hora,estado_venta,barberos(nombre),clientes(nombre))').eq('negocio_id', nid).neq('ventas.estado_venta', 'ANULADA').gte('ventas.fecha_hora', A).lt('ventas.fecha_hora', B).order('id')),
   todos(() => sb.from('gastos').select('id,fecha_hora,categoria_gasto,descripcion,valor,metodo_pago,proveedor').eq('negocio_id', nid).eq('estado_gasto', 'REGISTRADO').gte('fecha_hora', A).lt('fecha_hora', B).order('fecha_hora')),
   todos(() => sb.from('movimientos_inventario').select('id,fecha_hora,cantidad,costo_unitario,motivo,productos(nombre)').eq('negocio_id', nid).eq('tipo_movimiento', 'OBSEQUIO').gte('fecha_hora', A).lt('fecha_hora', B).order('fecha_hora'))
  ]);
  const fallo = [rv, rd, rg, ro].find(r => r.error);
  if (fallo) return toast('No fue posible calcular la ganancia: ' + traducir(fallo.error.message), true);
  const V = rv.data, D = rd.data, Gall = rg.data, O = ro.data;
  const K = calcularGanancia({ ventas: V, detalles: D, gastos: Gall, obsequios: O });
  const G = K.gastosOperativos, retiros = K.retiros, desc = K.descuentos, neto = K.neto, costoProd = K.costoProductos, obs = K.costoObsequios, com = K.comisiones, gast = K.totalGastosOperativos, gan = K.ganancia, margen = K.margen;
  const bruto = suma(V, x => x.total_bruto) || suma(D, x => x.subtotal);
  const ventaServ = suma(D.filter(x => x.tipo_item === 'SERVICIO'), x => x.subtotal), ventaProd = suma(D.filter(x => x.tipo_item === 'PRODUCTO'), x => x.subtotal);
  // Aporte por barbero: lo que deja a la empresa después de su comisión.
  const pb = {};
  D.forEach(x => { if (S.negocio?.barbero_resumen_solo_servicios && x.tipo_item === 'PRODUCTO') return; const n = x.ventas?.barberos?.nombre || 'Sin barbero', g = pb[n] || (pb[n] = { n, v: 0, c: 0, k: 0, l: [] }); g.v += Number(x.subtotal || 0); g.c += Number(x.comision_generada || 0); g.k += x.tipo_item === 'PRODUCTO' ? Number(x.costo_unitario) * Number(x.cantidad) : 0; g.l.push(x); });
  const Dprod = D.filter(x => x.tipo_item === 'PRODUCTO'), comProd = suma(Dprod, x => x.comision_generada), ganProd = ventaProd - costoProd - comProd;
  const filaProd = x => { const cant = Number(x.cantidad || 0), venta = Number(x.subtotal || 0), costo = Number(x.costo_unitario || 0) * cant; return { ...lFila(x), venta, costo, gan: venta - costo - Number(x.comision_generada || 0), cant }; };
  const barberos = Object.values(pb).map(g => ({ ...g, aporte: g.v - g.c - g.k })).sort((p, q) => q.aporte - p.aporte);
  const ps = {};
  D.forEach(x => { const g = ps[x.descripcion] || (ps[x.descripcion] = { n: x.descripcion, t: x.tipo_item, q: 0, v: 0, m: 0 }); g.q += Number(x.cantidad || 0); g.v += Number(x.subtotal || 0); g.m += Number(x.subtotal || 0) - Number(x.comision_generada || 0) - (x.tipo_item === 'PRODUCTO' ? Number(x.costo_unitario) * Number(x.cantidad) : 0); });
  const items = Object.values(ps).sort((p, q) => q.m - p.m).slice(0, 8);
  const dias = {};
  V.forEach(x => { const d = iso(new Date(x.fecha_hora)); (dias[d] ||= { v: 0, c: 0, k: 0, g: 0 }).v += Number(x.total_venta || 0); });
  D.forEach(x => { const d = iso(new Date(x.ventas.fecha_hora)); (dias[d] ||= { v: 0, c: 0, k: 0, g: 0 }); dias[d].c += Number(x.comision_generada || 0); if (x.tipo_item === 'PRODUCTO') dias[d].k += Number(x.costo_unitario) * Number(x.cantidad); });
  G.forEach(x => { const d = iso(new Date(x.fecha_hora)); (dias[d] ||= { v: 0, c: 0, k: 0, g: 0 }).g += Number(x.valor || 0); });
  O.forEach(x => { const d = iso(new Date(x.fecha_hora)); (dias[d] ||= { v: 0, c: 0, k: 0, g: 0 }).k += Number(x.cantidad) * Number(x.costo_unitario); });
  const serie = Object.entries(dias).sort((p, q) => p[0].localeCompare(q[0])).map(([d, x]) => ({ d, u: x.v - x.c - x.k - x.g, v: x.v }));
  const maxAbs = Math.max(1, ...serie.map(x => Math.abs(x.u)));
  const m = (v, c) => `<span class="v ${c || ''}">${dinero(v)}</span>`;
  const kpi = (id, t, v, n, c) => `<button type="button" class="rx-kpi ${c || ''}" data-k="${id}"><small>${t}</small><strong>${dinero(v)}</strong><em>${n}</em></button>`;
  main.innerHTML = `<section class="rx"><div class="rx-hero"><div class="rx-kick">DH Barber · Reporte gerencial</div><h2 class="rx-title">Ganancia de la empresa</h2><div class="rx-date">${esc(nombreP)} · ${a.toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })} – ${new Date(b - 1).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' })}</div>
  <div class="rx-big">${dinero(gan)}</div><div class="rx-bigl">Ganancia neta · margen ${margen.toFixed(1)}% sobre ventas netas${retiros > 0 ? ' · Retiros de dinero ' + dinero(retiros) + ' (no se restan: no son gasto)' : ''}</div>${cab}</div>
  <div class="rx-kpis">${kpi('neto', 'Ventas netas', neto, V.length + ' ventas')}${kpi('com', 'Comisiones barberos', com, 'Pagadas o por pagar', 'neg')}${kpi('costo', 'Costo de productos', costoProd + obs, 'Vendidos y obsequios', 'neg')}${kpi('prod', 'Ganancia en productos', ganProd, 'Venta − costo de compra', ganProd < 0 ? 'neg' : 'pos')}${kpi('gastos', 'Gastos operativos', gast, G.length + ' registros', 'neg')}${kpi('gan', 'Ganancia neta', gan, margen.toFixed(1) + '% margen', gan < 0 ? 'neg' : 'pos')}</div>
  <div class="rx-card"><h3>¿De dónde sale la ganancia?</h3><p class="rx-sub">Toca cada línea para ver el detalle.</p>
   <button class="rx-row" data-k="bruto"><span><b>Ventas brutas</b><small>Servicios ${dinero(ventaServ)} · Productos ${dinero(ventaProd)}</small></span>${m(bruto)}</button>
   <button class="rx-row" data-k="desc"><span><b>Descuentos</b></span>${m(-desc, 'neg')}</button>
   <button class="rx-row" data-k="neto"><span><b>Ventas netas</b></span>${m(neto)}</button>
   <button class="rx-row" data-k="costo"><span><b>Costo de compra de los productos vendidos</b><small>Lo que te costó comprarlos</small></span>${m(-costoProd, 'neg')}</button>
   <button class="rx-row" data-k="prod"><span><b>Ganancia en productos</b><small>Productos ${dinero(ventaProd)} − costo de compra ${dinero(costoProd)}${comProd > 0 ? ' − comisión ' + dinero(comProd) : ''}</small></span>${m(ganProd, ganProd < 0 ? 'neg' : 'pos')}</button>
   <button class="rx-row" data-k="obs"><span><b>Obsequios</b><small>Costo de productos regalados</small></span>${m(-obs, 'neg')}</button>
   <button class="rx-row" data-k="com"><span><b>Comisiones de barberos</b></span>${m(-com, 'neg')}</button>
   <button class="rx-row" data-k="gastos"><span><b>Gastos operativos</b></span>${m(-gast, 'neg')}</button>
   <button class="rx-row total" data-k="gan"><span><b>Ganancia neta de la empresa</b></span>${m(gan, gan < 0 ? 'neg' : 'pos')}</button></div>
  <div class="rx-grid"><div class="rx-card"><h3>Aporte por barbero</h3><p class="rx-sub">${S.negocio?.barbero_resumen_solo_servicios ? 'Servicios y reservas de cada barbero tras su comisión. Los productos son de la empresa y no se suman aquí.' : 'Lo que deja cada barbero a la empresa tras su comisión.'}</p>${barberos.length ? barberos.map((g, i) => `<button class="rx-row" data-b="${i}"><span><b>${esc(g.n)}</b><small>Vendió ${dinero(g.v)} · comisión ${dinero(g.c)}</small><div class="rx-bar"><i style="width:${Math.max(2, 100 * Math.max(0, g.aporte) / Math.max(1, barberos[0].aporte))}%"></i></div></span>${m(g.aporte, g.aporte < 0 ? 'neg' : 'pos')}</button>`).join('') : '<p class="rx-empty">Sin ventas en el período.</p>'}</div>
  <div class="rx-card"><h3>Servicios y productos más rentables</h3><p class="rx-sub">Ganancia por ítem, después de comisión y costo.</p>${items.length ? items.map(g => `<div class="rx-row" style="cursor:default"><span><b>${esc(g.n)}</b><small>${g.q} ${g.t === 'PRODUCTO' ? 'uds' : 'servicios'} · vendido ${dinero(g.v)}</small></span>${m(g.m, 'pos')}</div>`).join('') : '<p class="rx-empty">Sin datos.</p>'}</div></div>
  <div class="rx-card"><h3>Ganancia día a día</h3><p class="rx-sub">Toca un día para ver sus ventas.</p>${serie.length ? serie.map(x => `<button class="rx-row" data-d="${x.d}"><span><b style="text-transform:capitalize">${new Date(x.d + 'T12:00:00').toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short' })}</b><small>Ventas ${dinero(x.v)}</small><div class="rx-bar"><i style="width:${Math.max(2, 100 * Math.abs(x.u) / maxAbs)}%${x.u < 0 ? ';background:#b4402e' : ''}"></i></div></span>${m(x.u, x.u < 0 ? 'neg' : 'pos')}</button>`).join('') : '<p class="rx-empty">Sin movimientos en el período.</p>'}</div>
  <p class="rx-note">Criterio: ganancia = ventas netas − costo de productos vendidos − obsequios − comisiones generadas − gastos operativos. Las compras de inventario y los pagos de liquidaciones no se descuentan otra vez para no duplicar. Es una utilidad estimada, no el saldo de caja.</p></section>`;
  bindCab();
  const vFila = v => ({ t: v.clientes?.nombre || 'Cliente de paso', s: f(v.fecha_hora) + ' · ' + (v.barberos?.nombre || 'Sin barbero') + ' · ' + bonito(v.estado_venta), v: dinero(v.total_venta) });
  const lFila = x => ({ t: x.descripcion + (Number(x.cantidad) !== 1 ? ' × ' + x.cantidad : ''), s: f(x.ventas.fecha_hora) + ' · ' + (x.ventas.barberos?.nombre || 'Sin barbero') + ' · ' + (x.ventas.clientes?.nombre || 'Cliente de paso') });
  const detalles = {
   bruto: () => ({ titulo: 'Ventas brutas', sub: 'Antes de descuentos', filas: D.map(x => ({ ...lFila(x), v: dinero(x.subtotal) })), total: ['Total bruto', dinero(bruto)] }),
   desc: () => { const L = V.filter(x => Number(x.descuento) > 0); return { titulo: 'Descuentos otorgados', sub: L.length + ' ventas con descuento', filas: L.map(v => ({ ...vFila(v), v: dinero(v.descuento) })), total: ['Total descuentos', dinero(desc)], vacio: 'No hubo descuentos en el período.' }; },
   neto: () => ({ titulo: 'Ventas netas', sub: V.length + ' ventas', filas: V.map(vFila), total: ['Total neto', dinero(neto)] }),
   costo: () => { const L = Dprod.map(filaProd); return { titulo: 'Costo de compra de los productos vendidos', sub: 'Lo que te costó comprar cada producto vendido (según el costo registrado)', filas: L.map(x => ({ t: x.t, s: x.s + ' · vendido ' + dinero(x.venta) + ' · ganaste ' + dinero(x.gan), v: dinero(x.costo) })), total: ['Total costo de compra', dinero(costoProd)], vacio: 'No se vendieron productos en el período.' }; },
   prod: () => { const L = Dprod.map(filaProd); return { titulo: 'Ganancia en productos', sub: 'Lo que dejó cada venta: vendido − costo de compra' + (comProd > 0 ? ' − comisión' : ''), filas: L.map(x => ({ t: x.t, s: x.s + ' · vendido ' + dinero(x.venta) + ' · costo ' + dinero(x.costo), v: dinero(x.gan), cls: x.gan < 0 ? 'neg' : 'pos' })), total: ['Ganancia total en productos', dinero(ganProd)], vacio: 'No se vendieron productos en el período.' }; },
   obs: () => ({ titulo: 'Obsequios', sub: 'Productos regalados', filas: O.map(x => ({ t: (x.productos?.nombre || 'Producto') + ' × ' + x.cantidad, s: f(x.fecha_hora) + (x.motivo ? ' · ' + x.motivo : ''), v: dinero(Number(x.cantidad) * Number(x.costo_unitario)) })), total: ['Total obsequios', dinero(obs)], vacio: 'No hubo obsequios en el período.' }),
   com: () => ({ titulo: 'Comisiones de barberos', sub: 'Por barbero', filas: barberos.map(g => ({ t: g.n, s: 'Sobre ventas de ' + dinero(g.v), v: dinero(g.c) })), total: ['Total comisiones', dinero(com)], vacio: 'No se generaron comisiones.' }),
   gastos: () => ({ titulo: 'Gastos operativos', sub: 'Sin compras de inventario ni liquidaciones', filas: G.map(x => ({ t: x.descripcion || bonito(x.categoria_gasto), s: f(x.fecha_hora) + ' · ' + bonito(x.categoria_gasto) + ' · ' + bonito(x.metodo_pago), v: dinero(x.valor) })), total: ['Total gastos', dinero(gast)], vacio: 'No hubo gastos en el período.' }),
   gan: () => ({ titulo: 'Ganancia neta', sub: nombreP, filas: [{ t: 'Ventas netas', v: dinero(neto) }, { t: 'Costo de productos', v: dinero(-costoProd), cls: 'neg' }, { t: 'Obsequios', v: dinero(-obs), cls: 'neg' }, { t: 'Comisiones', v: dinero(-com), cls: 'neg' }, { t: 'Gastos operativos', v: dinero(-gast), cls: 'neg' }], total: ['Ganancia neta', dinero(gan)] })
  };
  document.querySelectorAll('.rx [data-k]').forEach(e => e.onclick = () => abrirDetalle(dlg, esc, detalles[e.dataset.k]()));
  document.querySelectorAll('.rx [data-b]').forEach(e => e.onclick = () => { const g = barberos[+e.dataset.b]; abrirDetalle(dlg, esc, { titulo: g.n, sub: 'Aporte a la empresa: ' + dinero(g.aporte), filas: g.l.map(x => ({ ...lFila(x), v: dinero(x.subtotal) })), total: ['Vendido − comisión − costo', dinero(g.aporte)] }); });
  document.querySelectorAll('.rx [data-d]').forEach(e => e.onclick = () => { const L = V.filter(v => iso(new Date(v.fecha_hora)) === e.dataset.d); abrirDetalle(dlg, esc, { titulo: new Date(e.dataset.d + 'T12:00:00').toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' }), sub: L.length + ' ventas', filas: L.map(vFila), total: ['Ventas netas del día', dinero(suma(L, v => v.total_venta))] }); });
  function bindCab() {
   const p = $('#gx-p'); if (p) p.onchange = () => { S.gk = p.value; ganancia(); };
   ['gx-a', 'gx-b'].forEach(i => { const e = $('#' + i); if (e) e.onchange = () => { S[i === 'gx-a' ? 'ga' : 'gb'] = e.value; if (S.ga && S.gb && S.ga > S.gb) S.gb = S.ga; ganancia(); }; });
  }
 }
 return { ganancia };
}
