// Panel gerencial: KPIs con comparación, tendencia, composición, rankings, horas pico y lecturas automáticas.
import { inyectarEstilos, abrirDetalle, compacto, lineaSVG, activarTooltip, donutSVG, barrasVSVG } from './ui.js';
import { calcularGanancia } from '../lib/ganancia-calculo.js';
import { proximosCumpleanos } from '../lib/cumpleanos.js';
import { compartirTarjetaCumple } from '../lib/tarjeta-cumple.js';
export function crearModuloPanel(deps) {
 const { $, dlg, sb, S, esc, dinero, bonito, toast, traducir, porConfirmar } = deps;
 const PER = [['hoy', 'Hoy'], ['custom', 'Personalizado']];
 const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
 const suma = (a, f) => a.reduce((s, x) => s + Number(f(x) || 0), 0);
 const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'], COL = { gan: '#167d68', ven: '#2f6fd1', rec: '#7b5cd6', gas: '#e2a04b', com: '#c9533d', cos: '#94a3b8' };
 const rango = (k, a, b) => {
  const h = new Date(), d0 = new Date(h.getFullYear(), h.getMonth(), h.getDate()), dia = n => new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + n);
  if (k === 'ayer') return [dia(-1), d0];
  if (k === 'semana') { let s = dia(-((d0.getDay() + 6) % 7)); const m1 = new Date(h.getFullYear(), h.getMonth(), 1); if (s < m1) s = m1; return [s, dia(1)]; }
  if (k === 'mes') return [new Date(h.getFullYear(), h.getMonth(), 1), dia(1)];
  if (k === 'custom') { const p = x => { const [y, m, n] = x.split('-').map(Number); return new Date(y, m - 1, n); }, s = p(a || iso(h)), e = p(b || a || iso(h)); return [s, new Date(e.getFullYear(), e.getMonth(), e.getDate() + 1)]; }
  return [d0, dia(1)];
 };
 async function todos(q) { let out = [], d = 0; for (;;) { const { data, error } = await q().range(d, d + 999); if (error) return { error }; out = out.concat(data || []); if ((data || []).length < 1000) return { data: out }; d += 1000; } }
 const delta = (a, b, inv) => { if (!b) return a ? '<span class="rx-delta n">Nuevo</span>' : '<span class="rx-delta n">—</span>'; const p = (a - b) / Math.abs(b) * 100, bueno = inv ? p <= 0 : p >= 0; return `<span class="rx-delta ${Math.abs(p) < .5 ? 'n' : bueno ? '' : 'd'}">${p >= 0 ? '▲' : '▼'} ${Math.abs(p).toFixed(0)}%</span>`; };
 async function panel() {
  inyectarEstilos(); porConfirmar && porConfirmar();
  const hoyD = new Date(), nid = S.perfil.negocio_id, k = S.rg2 === 'custom' ? 'custom' : 'hoy', main = $('#main'), [a, b] = rango(k, S.ra2, S.rb2), len = b - a, pa0 = new Date(a.getTime() - len), pa = (k === 'custom' || pa0 >= new Date(hoyD.getFullYear(), hoyD.getMonth(), 1)) ? pa0 : a, pb = a;
  const nombre = (PER.find(x => x[0] === k) || [])[1] || '';
  const cab = `<div class="rx-nav" style="margin-top:0"><div class="rx-chips" role="tablist">${PER.map(([v, l]) => `<button type="button" class="rx-chip${v === k ? ' on' : ''}" data-p="${v}">${l}</button>`).join('')}</div>${k === 'custom' ? `<input type="date" id="pn-a" value="${S.ra2 || iso(new Date())}"><input type="date" id="pn-b" value="${S.rb2 || S.ra2 || iso(new Date())}">` : ''}</div>`;
  main.innerHTML = `<section class="rx"><div class="rx-hero"><div class="rx-kick">DH Barber · Panel gerencial</div><h2 class="rx-title">${esc(S.negocio?.nombre || 'Mi barbería')}</h2><div class="rx-date">Analizando datos…</div><div style="margin-top:14px">${cab}</div></div></section>`;
  bind();
  const A = pa.toISOString(), B = b.toISOString();
  const [rv, rd, rp, rg, rc, ro, rcar] = await Promise.all([
   todos(() => sb.from('ventas').select('id,fecha_hora,total_bruto,descuento,total_venta,saldo_pendiente,cliente_id,barberos(nombre),clientes(nombre)').eq('negocio_id', nid).neq('estado_venta', 'ANULADA').gte('fecha_hora', A).lt('fecha_hora', B).order('fecha_hora')),
   todos(() => sb.from('detalle_ventas').select('id,tipo_item,descripcion,cantidad,subtotal,costo_unitario,comision_generada,ventas!inner(fecha_hora,estado_venta,barberos(nombre))').eq('negocio_id', nid).neq('ventas.estado_venta', 'ANULADA').gte('ventas.fecha_hora', A).lt('ventas.fecha_hora', B).order('id')),
   todos(() => sb.from('pagos').select('id,valor_pago,metodo_pago,fecha_hora,cuentas(nombre),ventas!inner(estado_venta)').eq('negocio_id', nid).eq('estado_pago', 'REGISTRADO').neq('ventas.estado_venta', 'ANULADA').gte('fecha_hora', A).lt('fecha_hora', B).order('id')),
   todos(() => sb.from('gastos').select('id,fecha_hora,categoria_gasto,descripcion,valor').eq('negocio_id', nid).eq('estado_gasto', 'REGISTRADO').gte('fecha_hora', A).lt('fecha_hora', B).order('fecha_hora')),
   todos(() => sb.from('citas').select('id,inicio,estado').eq('negocio_id', nid).gte('inicio', A).lt('inicio', B).order('inicio')),
   todos(() => sb.from('movimientos_inventario').select('id,fecha_hora,cantidad,costo_unitario').eq('negocio_id', nid).eq('tipo_movimiento', 'OBSEQUIO').gte('fecha_hora', A).lt('fecha_hora', B).order('id')),
   todos(() => sb.from('ventas').select('id,fecha_hora,saldo_pendiente,clientes(nombre)').eq('negocio_id', nid).eq('estado_venta', 'PENDIENTE').gt('saldo_pendiente', 0).order('fecha_hora'))
  ]);
  const fallo = [rv, rd, rp, rg, rc, ro, rcar].find(r => r.error);
  if (fallo) return toast('No fue posible cargar el panel: ' + traducir(fallo.error.message), true);
  const dentro = (t, x, y) => { const m = new Date(t).getTime(); return m >= x && m < y; };
  const calc = (x, y) => {
   const V = rv.data.filter(v => dentro(v.fecha_hora, x, y)), D = rd.data.filter(d => dentro(d.ventas.fecha_hora, x, y)), P = rp.data.filter(p => dentro(p.fecha_hora, x, y)),
    Gtodos = rg.data.filter(g => dentro(g.fecha_hora, x, y)), C = rc.data.filter(c => dentro(c.inicio, x, y)), O = ro.data.filter(o => dentro(o.fecha_hora, x, y));
   const K = calcularGanancia({ ventas: V, detalles: D, gastos: Gtodos, obsequios: O }), G = K.gastosOperativos;
   const neto = K.neto, com = K.comisiones, costo = K.costoProductos + K.costoObsequios, gas = K.totalGastosOperativos;
   return { V, D, P, G, C, O, neto, com, costo, gas, gan: K.ganancia, rec: suma(P, p => p.valor_pago), ticket: V.length ? neto / V.length : 0, atend: C.filter(c => c.estado === 'ATENDIDA').length, noshow: C.filter(c => c.estado === 'NO_ASISTIO').length };
  };
  const c = calc(a.getTime(), b.getTime()), p = calc(pa.getTime(), pb.getTime());
  const margen = c.neto ? c.gan / c.neto * 100 : 0, cartera = suma(rcar.data, v => v.saldo_pendiente);
  // Serie diaria
  const dias = []; for (let d = new Date(a); d < b && dias.length < 400; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) dias.push(iso(d));
  const mapa = Object.fromEntries(dias.map(d => [d, { ven: 0, gas: 0, rec: 0, com: 0, cos: 0, ops: 0 }]));
  const par = (t) => mapa[iso(new Date(t))];
  c.V.forEach(v => { const m = par(v.fecha_hora); if (m) { m.ven += +v.total_venta; m.ops++; } });
  c.D.forEach(d => { const m = par(d.ventas.fecha_hora); if (m) { m.com += +d.comision_generada; if (d.tipo_item === 'PRODUCTO') m.cos += d.costo_unitario * d.cantidad; } });
  c.O.forEach(o => { const m = par(o.fecha_hora); if (m) m.cos += o.cantidad * o.costo_unitario; });
  c.G.forEach(g => { const m = par(g.fecha_hora); if (m) m.gas += +g.valor; });
  c.P.forEach(x => { const m = par(x.fecha_hora); if (m) m.rec += +x.valor_pago; });
  const serie = dias.map(d => ({ d, ...mapa[d], gan: mapa[d].ven - mapa[d].com - mapa[d].cos - mapa[d].gas }));
  const etq = serie.map(s => { const [, m, d] = s.d.split('-'); return +d + '/' + +m; });
  // Agrupaciones
  const grp = (arr, kf, vf) => { const m = {}; arr.forEach(x => { const n = kf(x); m[n] = (m[n] || 0) + vf(x); }); return Object.entries(m).map(([n, v]) => ({ n, v })).sort((q, r) => r.v - q.v); };
  const barb = {}; c.D.forEach(d => { const n = d.ventas.barberos?.nombre || 'Sin barbero', g = barb[n] || (barb[n] = { n, ven: 0, com: 0, k: 0, q: 0 }); g.ven += +d.subtotal; g.com += +d.comision_generada; g.k += d.tipo_item === 'PRODUCTO' ? d.costo_unitario * d.cantidad : 0; if (d.tipo_item === 'SERVICIO') g.q += +d.cantidad; });
  const barbs = Object.values(barb).map(g => ({ ...g, apo: g.ven - g.com - g.k })).sort((q, r) => r.ven - q.ven);
  const pp = {}; c.D.filter(d => d.tipo_item === 'PRODUCTO').forEach(d => { const g = pp[d.descripcion] || (pp[d.descripcion] = { n: d.descripcion, q: 0, v: 0, k: 0, c: 0 }); g.q += +d.cantidad; g.v += +d.subtotal; g.k += d.costo_unitario * d.cantidad; g.c += +d.comision_generada; });
  const prodRows = Object.values(pp).map(g => ({ ...g, u: g.v - g.k - g.c })).sort((x, y) => y.u - x.u);
  const prodTot = prodRows.reduce((t, g) => ({ q: t.q + g.q, v: t.v + g.v, k: t.k + g.k, u: t.u + g.u }), { q: 0, v: 0, k: 0, u: 0 });
  const prodMargen = prodTot.v > 0 ? prodTot.u / prodTot.v * 100 : 0;
  const servs = grp(c.D.filter(d => d.tipo_item === 'SERVICIO'), d => d.descripcion, d => +d.subtotal).slice(0, 6), prods = grp(c.D.filter(d => d.tipo_item === 'PRODUCTO'), d => d.descripcion, d => +d.subtotal - d.costo_unitario * d.cantidad).slice(0, 5);
  const metodos = grp(c.P, x => bonito(x.metodo_pago), x => +x.valor_pago);
  const hora = Array(24).fill(0), sem = Array(7).fill(0); c.V.forEach(v => { const t = new Date(v.fecha_hora); hora[t.getHours()]++; sem[t.getDay()] += +v.total_venta; });
  const h0 = Math.max(6, Math.min(...hora.map((v, i) => v ? i : 24), 8)), h1 = Math.min(23, Math.max(...hora.map((v, i) => v ? i : 0), 19)), hs = []; for (let i = h0; i <= h1; i++) hs.push(i);
  const pico = hs.reduce((m, i) => hora[i] > (hora[m] ?? -1) ? i : m, hs[0]), mejorDia = serie.length > 1 ? serie.reduce((m, s) => s.ven > m.ven ? s : m, serie[0]) : null;
  const semOrden = [1, 2, 3, 4, 5, 6, 0], mejorSem = semOrden.reduce((m, i) => sem[i] > sem[m] ? i : m, 1);
  const est = ['PENDIENTE', 'CONFIRMADA', 'ATENDIDA', 'CANCELADA', 'NO_ASISTIO'].map(e => ({ n: bonito(e), v: c.C.filter(x => x.estado === e).length }));
  const cobertura = c.neto ? c.rec / c.neto * 100 : 0, noshowPct = c.C.length ? c.noshow / c.C.length * 100 : 0;
  // Lecturas automáticas
  const ins = [];
  if (p.neto > 0 && c.neto >= 0) { const d = (c.neto - p.neto) / p.neto * 100; ins.push([d >= 0 ? '' : 'd', d >= 0 ? 'Las ventas suben ' + d.toFixed(0) + '%' : 'Las ventas bajan ' + Math.abs(d).toFixed(0) + '%', 'Frente al período anterior (' + dinero(p.neto) + ').']); }
  if (c.neto > 0) ins.push([margen < 25 ? 'w' : '', 'Margen de ganancia: ' + margen.toFixed(0) + '%', 'De cada $100 vendidos, $' + margen.toFixed(0) + ' quedan para la empresa. Comisiones ' + (c.com / c.neto * 100).toFixed(0) + '%, gastos ' + (c.gas / c.neto * 100).toFixed(0) + '%.']);
  if (c.V.length) ins.push(['', 'Hora pico: ' + pico + ':00', 'Es cuando más se vende' + (mejorDia ? '. Mejor día: ' + mejorDia.d.split('-').reverse().slice(0, 2).join('/') + ' (' + dinero(mejorDia.ven) + ')' : '') + '. Mejor día de la semana: ' + DIAS[mejorSem] + '.']);
  if (barbs.length > 1 && c.neto) ins.push(['', barbs[0].n + ' lidera', 'Aporta el ' + (barbs[0].ven / suma(barbs, x => x.ven) * 100).toFixed(0) + '% de lo vendido.']);
  if (cartera > 0) ins.push(['w', 'Cartera por cobrar: ' + dinero(cartera), rcar.data.length + ' venta' + (rcar.data.length === 1 ? '' : 's') + ' con saldo pendiente.']);
  if (c.C.length >= 5 && noshowPct >= 15) ins.push(['d', 'Inasistencias altas: ' + noshowPct.toFixed(0) + '%', 'Considera confirmar las citas el día anterior.']);
  // Alerta: servicios pagados con comisión $0 de barberos que sí ganan comisión (posible error de configuración).
  { const conCom = new Set(c.D.filter(d => +d.comision_generada > 0).map(d => d.ventas.barberos?.nombre)), sinCom = c.D.filter(d => d.tipo_item === 'SERVICIO' && +d.subtotal > 0 && !(+d.comision_generada) && d.ventas.estado_venta === 'PAGADA' && conCom.has(d.ventas.barberos?.nombre));
   if (sinCom.length) ins.push(['w', 'Comisión en $0: ' + sinCom.length + (sinCom.length === 1 ? ' servicio' : ' servicios'), 'Ventas pagadas de ' + [...new Set(sinCom.map(d => d.ventas.barberos?.nombre))].join(', ') + ' sin comisión, aunque ese barbero sí gana comisión en otros servicios. Revisa el porcentaje en Ventas.']); }
  if (!ins.length) ins.push(['n', 'Aún hay pocos datos', 'Cuando se registren ventas en este período verás aquí lecturas automáticas.']);
  const fd = d => d.toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });
  const spark = serie.length > 1 ? (() => { const v = serie.map(s => s.gan), mx = Math.max(...v, 1), mn = Math.min(...v, 0), r = mx - mn || 1; return `<svg viewBox="0 0 300 80" class="rx-spark" preserveAspectRatio="none"><polyline fill="none" stroke="#fff" stroke-width="2.5" stroke-linejoin="round" points="${v.map((q, i) => (i * 300 / (v.length - 1)).toFixed(1) + ',' + (72 - (q - mn) / r * 64).toFixed(1)).join(' ')}"/></svg>`; })() : '';
  const kpi = (id, t, v, d, n, cls) => `<button type="button" class="rx-kpi ${cls || ''}" data-k="${id}"><small>${t}</small><strong>${v}</strong>${d || ''}<em>${n}</em></button>`;
  const total = (x, f) => suma(x, f), pct = (v, t) => t ? (100 * v / t).toFixed(0) + '%' : '0%';
  const comp = [{ n: 'Ganancia', v: Math.max(0, c.gan), c: COL.gan }, { n: 'Comisiones', v: c.com, c: COL.com }, { n: 'Costo de productos', v: c.costo, c: COL.cos }, { n: 'Gastos', v: c.gas, c: COL.gas }];
  const maxB = Math.max(1, ...barbs.map(x => x.ven)), maxS = Math.max(1, ...servs.map(x => x.v)), maxM = Math.max(1, ...metodos.map(x => x.v));
  const mets = { gan: ['Ganancia', COL.gan], ven: ['Ventas', COL.ven], rec: ['Recaudo', COL.rec], gas: ['Gastos', COL.gas] };
  const tend = S.pm || 'ven';
  main.innerHTML = `<section class="rx"><div class="rx-hero"><div class="rx-kick">DH Barber · Panel gerencial</div><h2 class="rx-title">${esc(S.negocio?.nombre || 'Mi barbería')}</h2><div class="rx-date" style="text-transform:none">${esc(nombre)} · ${fd(a)} – ${fd(new Date(b - 1))} · comparado con el período anterior</div>
   <div class="rx-herogrid"><div><div class="rx-big">${dinero(c.gan)}</div><div class="rx-bigl">Ganancia neta ${delta(c.gan, p.gan)} · margen ${margen.toFixed(0)}%</div></div><div>${spark}</div></div><div style="margin-top:14px;display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap">${cab}<button type="button" class="rx-chip" id="pn-gan" style="background:rgba(255,255,255,.12);color:#fff;border-color:rgba(255,255,255,.28)">Ver reporte de ganancia ›</button></div></div>
   <div class="rx-kpis k8">
    ${kpi('ven', 'Ventas netas', dinero(c.neto), delta(c.neto, p.neto), c.V.length + ' ventas')}
    ${kpi('rec', 'Recaudo', dinero(c.rec), delta(c.rec, p.rec), cobertura.toFixed(0) + '% de lo vendido')}
    ${kpi('tic', 'Ticket promedio', dinero(c.ticket), delta(c.ticket, p.ticket), 'Por venta')}
    ${kpi('gas', 'Gastos operativos', dinero(c.gas), delta(c.gas, p.gas, true), c.G.length + (c.G.length === 1 ? ' registro' : ' registros'), 'neg')}
    ${kpi('com', 'Comisiones', dinero(c.com), delta(c.com, p.com, true), pct(c.com, c.neto) + ' de las ventas', 'neg')}
    ${kpi('cit', 'Citas atendidas', c.atend, delta(c.atend, p.atend), c.C.length + ' programadas')}
    ${kpi('mar', 'Margen de ganancia', margen.toFixed(0) + '%', delta(margen, p.neto ? p.gan / p.neto * 100 : 0), 'Lo que queda de cada venta', margen < 20 ? 'neg' : 'pos')}
    ${kpi('car', 'Por cobrar', dinero(cartera), '', rcar.data.length + (rcar.data.length === 1 ? ' pendiente' : ' pendientes'), cartera ? 'neg' : '')}
   </div>
   <div class="rx-sec">Lo que dicen tus números</div><div class="rx-ins">${ins.map(([t, h, d]) => `<div class="rx-in ${t}"><b>${esc(h)}</b>${esc(d)}</div>`).join('')}</div>
   <div class="rx-card" id="pn-cumple" aria-live="polite"><h3>🎂 Cumpleaños próximos</h3><p class="rx-sub">Cargando…</p></div>
   <div class="rx-card"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center"><div><h3>Tendencia diaria</h3><p class="rx-sub">Toca o desliza sobre la gráfica para ver cada día.</p></div><div class="rx-chips">${Object.entries(mets).map(([i, [l]]) => `<button type="button" class="rx-chip${i === tend ? ' on' : ''}" data-m="${i}">${l}</button>`).join('')}</div></div><div class="rx-chartwrap" id="pn-tend"></div><div class="rx-legend" id="pn-leg"></div></div>
   <div class="rx-grid">
    <div class="rx-card"><h3>¿A dónde va cada $100 vendidos?</h3><p class="rx-sub">Composición de las ventas del período.</p><div class="rx-donutbox">${donutSVG(comp, margen.toFixed(0) + '%', 'de margen')}<div>${comp.map(x => `<button class="rx-row" data-c="${x.n}"><span><i style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${x.c};margin-right:6px"></i><b>${x.n}</b></span><span class="v">${pct(x.v, c.neto)}</span></button>`).join('')}</div></div></div>
    <div class="rx-card"><h3>Medios de pago</h3><p class="rx-sub">Cómo te pagan tus clientes.</p>${metodos.length ? metodos.map(m => `<button class="rx-row" data-mp="${esc(m.n)}"><span><b>${esc(m.n)}</b> <small style="display:inline">${pct(m.v, c.rec)}</small><div class="rx-bar"><i style="width:${100 * m.v / maxM}%"></i></div></span><span class="v">${dinero(m.v)}</span></button>`).join('') : '<p class="rx-empty">Sin pagos en el período.</p>'}</div>
   </div>
   <div class="rx-grid">
    <div class="rx-card"><h3>Rendimiento por barbero</h3><p class="rx-sub">Ventas y lo que cada uno deja a la empresa. Toca para ver el detalle.</p>${barbs.length ? barbs.map((g, i) => `<button class="rx-row" data-b="${i}"><span><b>${esc(g.n)}</b><small>${g.q} servicios · comisión ${dinero(g.com)} · aporta ${dinero(g.apo)}</small><div class="rx-bar"><i style="width:${100 * g.ven / maxB}%"></i></div></span><span class="v">${dinero(g.ven)}</span></button>`).join('') : '<p class="rx-empty">Sin ventas en el período.</p>'}</div>
    <div class="rx-card"><h3>Servicios más vendidos</h3><p class="rx-sub">Por ingresos generados.</p>${servs.length ? servs.map(s => `<div class="rx-row" style="cursor:default"><span><b>${esc(s.n)}</b><div class="rx-bar"><i style="width:${100 * s.v / maxS}%"></i></div></span><span class="v">${dinero(s.v)}</span></div>`).join('') : '<p class="rx-empty">Sin servicios vendidos.</p>'}${prods.length ? '<h3 style="margin:14px 0 6px;font-size:14px">Productos con más utilidad</h3>' + prods.map(s => `<div class="rx-row" style="cursor:default"><span><b>${esc(s.n)}</b></span><span class="v pos">${dinero(s.v)}</span></div>`).join('') : ''}</div>
   </div>
   <div class="rx-card" id="pn-prod"><h3>Ganancia por productos vendidos</h3><p class="rx-sub">Lo que dejan los productos en el período: venta menos el costo de cada producto${prodRows.some(g => g.c > 0) ? ' y la comisión pagada' : ''}.</p>
    ${prodRows.length ? `<div class="rx-row" style="cursor:default"><span><b>Ganancia total en productos</b><small>${prodTot.q} unidad${prodTot.q === 1 ? '' : 'es'} vendida${prodTot.q === 1 ? '' : 's'} · ventas ${dinero(prodTot.v)} · costo ${dinero(prodTot.k)} · margen ${prodMargen.toFixed(0)}%</small></span><span class="v pos">${dinero(prodTot.u)}</span></div>
    ${prodRows.map(g => `<div class="rx-row" style="cursor:default"><span><b>${esc(g.n)}</b><small>${g.q} vendida${g.q === 1 ? '' : 's'} · ventas ${dinero(g.v)} · costo ${dinero(g.k)}</small></span><span class="v ${g.u < 0 ? 'neg' : 'pos'}">${dinero(g.u)}</span></div>`).join('')}` : '<p class="rx-empty">Aún no hay productos vendidos en este período.</p>'}</div>
   <div class="rx-grid">
    <div class="rx-card"><h3>Horas pico</h3><p class="rx-sub">Número de ventas por hora del día. En naranja, la hora más fuerte.</p><div id="pn-bh"></div></div>
    <div class="rx-card"><h3>Ventas por día de la semana</h3><p class="rx-sub">Qué días te dejan más dinero.</p><div id="pn-bs"></div></div>
   </div>
   <div class="rx-card"><h3>Agenda y asistencia</h3><p class="rx-sub">${c.C.length} citas · ${noshowPct.toFixed(0)}% no asistió.</p>${est.map(e => `<div class="rx-row" style="cursor:default"><span><b>${e.n}</b><div class="rx-bar"><i style="width:${c.C.length ? 100 * e.v / c.C.length : 0}%"></i></div></span><span class="v">${e.v}</span></div>`).join('')}</div>
   <p class="rx-note">Ganancia = ventas netas − comisiones − costo de productos y obsequios − gastos operativos. Es una utilidad estimada: no equivale al saldo de caja. Las compras de inventario y los pagos de liquidaciones no se descuentan otra vez.</p></section>`;
  bind();
  cumples();
  $('#pn-gan').onclick=()=>document.querySelector('nav button[data-v="ganancia"]')?.click();
  const pinta = () => { const m = S.pm || 'ven', ser = m === 'gan' ? [{ name: 'Ganancia', color: COL.gan, vals: serie.map(s => s.gan) }, { name: 'Ventas', color: '#b8c7d6', vals: serie.map(s => s.ven) }] : [{ name: mets[m][0], color: mets[m][1], vals: serie.map(s => s[m]) }];
   if (serie.length < 2) { $('#pn-tend').innerHTML = `<p class="rx-empty">Con un solo día no hay tendencia. Elige "Semana" o "Mes".</p>`; $('#pn-leg').innerHTML = ''; return; }
   const wT = Math.max(300, Math.round($('#pn-tend').clientWidth || 680)); $('#pn-tend').innerHTML = lineaSVG(etq, ser, { ancho: wT, alto: wT < 500 ? 220 : 250 }); activarTooltip($('#pn-tend'), etq, ser, dinero); $('#pn-leg').innerHTML = ser.map(s => `<span><i style="background:${s.color}"></i>${s.name}</span>`).join(''); };
  const pintaBarras = () => { const w = Math.max(300, Math.round($('#pn-bh')?.clientWidth || 680)); if ($('#pn-bh')) $('#pn-bh').innerHTML = barrasVSVG(hs.map(i => i + 'h'), hs.map(i => hora[i]), { destacar: c.V.length ? hs.indexOf(pico) : -1, ancho: w }); if ($('#pn-bs')) $('#pn-bs').innerHTML = barrasVSVG(semOrden.map(i => DIAS[i]), semOrden.map(i => Math.round(sem[i])), { color: '#2f6fd1', destacar: c.V.length ? semOrden.indexOf(mejorSem) : -1, ancho: w }); };
  pinta(); pintaBarras();
  // Redibuja las gráficas si cambia el tamaño de la pantalla o se gira el dispositivo.
  if (S._pnResize) window.removeEventListener('resize', S._pnResize);
  let tmr; S._pnResize = () => { if (!$('#pn-tend')) { window.removeEventListener('resize', S._pnResize); return; } clearTimeout(tmr); tmr = setTimeout(() => { pinta(); pintaBarras(); }, 150); };
  window.addEventListener('resize', S._pnResize);
  document.querySelectorAll('.rx [data-m]').forEach(e => e.onclick = () => { S.pm = e.dataset.m; document.querySelectorAll('.rx [data-m]').forEach(x => x.classList.toggle('on', x === e)); pinta(); });
  const fv = v => ({ t: v.clientes?.nombre || 'Cliente de paso', s: new Date(v.fecha_hora).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + ' · ' + (v.barberos?.nombre || 'Sin barbero'), v: dinero(v.total_venta) });
  const det = {
   ven: () => ({ titulo: 'Ventas netas', sub: c.V.length + ' ventas · período anterior ' + dinero(p.neto), filas: c.V.slice().reverse().map(fv), total: ['Total', dinero(c.neto)] }),
   rec: () => ({ titulo: 'Recaudo por medio de pago', sub: c.P.length + ' pagos', filas: metodos.map(m => ({ t: m.n, s: pct(m.v, c.rec), v: dinero(m.v) })), total: ['Total recaudado', dinero(c.rec)] }),
   tic: () => ({ titulo: 'Ticket promedio', sub: 'Ventas más altas del período', filas: c.V.slice().sort((q, r) => r.total_venta - q.total_venta).slice(0, 15).map(fv), total: ['Promedio', dinero(c.ticket)] }),
   gas: () => ({ titulo: 'Gastos operativos', sub: 'Sin compras de inventario ni liquidaciones', filas: c.G.slice().reverse().map(g => ({ t: g.descripcion || bonito(g.categoria_gasto), s: new Date(g.fecha_hora).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' }) + ' · ' + bonito(g.categoria_gasto), v: dinero(g.valor) })), total: ['Total', dinero(c.gas)], vacio: 'No hubo gastos.' }),
   com: () => ({ titulo: 'Comisiones por barbero', sub: pct(c.com, c.neto) + ' de las ventas', filas: barbs.map(g => ({ t: g.n, s: g.q + ' servicios', v: dinero(g.com) })), total: ['Total', dinero(c.com)] }),
   cit: () => ({ titulo: 'Citas del período', sub: c.C.length + ' programadas', filas: est.map(e => ({ t: e.n, v: String(e.v) })), total: ['Atendidas', String(c.atend)] }),
   mar: () => ({ titulo: 'Margen de ganancia', sub: 'Qué parte de cada venta queda para la empresa', filas: [{ t: 'Ventas netas', v: dinero(c.neto) }, { t: 'Comisiones', v: dinero(-c.com), cls: 'neg' }, { t: 'Costo de productos', v: dinero(-c.costo), cls: 'neg' }, { t: 'Gastos operativos', v: dinero(-c.gas), cls: 'neg' }], total: ['Ganancia (' + margen.toFixed(1) + '%)', dinero(c.gan)] }),
   car: () => ({ titulo: 'Cartera por cobrar', sub: 'Ventas con saldo pendiente', filas: rcar.data.map(v => ({ t: v.clientes?.nombre || 'Cliente de paso', s: new Date(v.fecha_hora).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' }), v: dinero(v.saldo_pendiente) })), total: ['Total por cobrar', dinero(cartera)], vacio: 'No hay cartera pendiente.' })
  };
  document.querySelectorAll('.rx [data-k]').forEach(e => e.onclick = () => abrirDetalle(dlg, esc, det[e.dataset.k]()));
  document.querySelectorAll('.rx [data-c]').forEach(e => e.onclick = () => abrirDetalle(dlg, esc, { titulo: 'Composición de las ventas', sub: nombre, filas: [{ t: 'Ventas netas', v: dinero(c.neto) }, ...comp.map(x => ({ t: x.n, s: pct(x.v, c.neto) + ' de las ventas', v: dinero(x.n === 'Ganancia' ? c.gan : x.v), cls: x.n === 'Ganancia' ? 'pos' : 'neg' }))] }));
  document.querySelectorAll('.rx [data-mp]').forEach(e => e.onclick = () => { const L = c.P.filter(x => bonito(x.metodo_pago) === e.dataset.mp); abrirDetalle(dlg, esc, { titulo: e.dataset.mp, sub: L.length + ' pagos', filas: L.slice().reverse().slice(0, 40).map(x => ({ t: x.cuentas?.nombre || 'Pago', s: new Date(x.fecha_hora).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }), v: dinero(x.valor_pago) })), total: ['Total', dinero(suma(L, x => x.valor_pago))] }); });
  document.querySelectorAll('.rx [data-b]').forEach(e => e.onclick = () => { const g = barbs[+e.dataset.b]; abrirDetalle(dlg, esc, { titulo: g.n, sub: g.q + ' servicios en el período', filas: [{ t: 'Vendido', v: dinero(g.ven) }, { t: 'Comisión', v: dinero(-g.com), cls: 'neg' }, { t: 'Costo de productos', v: dinero(-g.k), cls: 'neg' }], total: ['Aporte a la empresa', dinero(g.apo)] }); });
  // Cumpleaños de el próximo mes (independiente del período elegido arriba).
  async function cumples() {
   const caja = $('#pn-cumple'); if (!caja) return;
   const cab = n => `<h3>🎂 Cumpleaños próximos <span style="background:${n ? '#fff1c9' : '#eef2f7'};border-radius:999px;padding:2px 10px;font-size:13px">${n}</span></h3>`;
   const { data, error } = await sb.from('clientes').select('id,nombre,telefono,fecha_nacimiento,foto_url').eq('negocio_id', nid).eq('estado', 'ACTIVO').not('fecha_nacimiento', 'is', null).limit(5000);
   if (!$('#pn-cumple')) return;
   if (error) { caja.innerHTML = cab(0) + '<p class="rx-sub">No se pudieron cargar los cumpleaños. Revisa tu conexión.</p>'; return; }
   const zona = S.negocio?.zona_horaria || 'America/Bogota', hoy = new Intl.DateTimeFormat('en-CA', { timeZone: zona }).format(new Date());
   const lista = proximosCumpleanos(data, hoy, 30), neg = S.negocio?.nombre || 'DH BARBER', cuando = n => n === 0 ? 'Hoy' : n === 1 ? 'Mañana' : 'En ' + n + ' días';
   const msg = nom => 'Hola ' + nom + ', ¡feliz cumpleaños de parte de ' + neg + '! 🎂 Queremos regalarte un corte básico y 50% de descuento en los demás servicios de la barbería. Pásate cuando quieras y reclama tu regalo.';
   const fila = x => { const tel = String(x.c.telefono || '').replace(/\D/g, ''), num = tel.length === 10 ? '57' + tel : tel, nom = String(x.c.nombre || '').trim() || 'cliente', f = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(x.f));
    return `<div class="rx-row" style="cursor:default${x.dias <= 2 ? ';background:#fff8e6;border-radius:8px;padding-left:8px;padding-right:8px' : ''}"><span><b>${cuando(x.dias)}</b> · ${esc(f)}<br><small>${esc(nom)}${tel ? ' · ' + esc(x.c.telefono) : ' · Sin teléfono'}</small></span><span style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end"><button type="button" class="btn" data-tarjeta="${x.c.id}" style="white-space:nowrap">🎁 Tarjeta</button>${num.length >= 7 ? `<a class="btn sec" style="text-decoration:none;white-space:nowrap" target="_blank" rel="noopener" href="https://wa.me/${num}?text=${encodeURIComponent(msg(nom))}">Solo texto</a>` : ''}</span></div>`; };
   caja.innerHTML = cab(lista.length) + '<p class="rx-sub">Próximo mes · Regalo: corte básico + 50% de descuento en otros servicios</p>' + (lista.length ? lista.map(fila).join('') : '<p class="rx-empty">No hay cumpleaños en el próximo mes. La fecha se guarda en la ficha de cada cliente.</p>');
   caja.querySelectorAll('[data-tarjeta]').forEach(b => b.onclick = async () => {
    const x = lista.find(y => y.c.id === b.dataset.tarjeta); if (!x) return; const nom = String(x.c.nombre || '').trim() || 'cliente', ant = b.textContent; b.disabled = true; b.textContent = 'Creando…';
    try { await compartirTarjetaCumple({ nombre: nom, telefono: x.c.telefono, fotoUrl: x.c.foto_url, logoUrl: S.negocio?.logo_url || './logo-dhbarber.png', negocio: neg, regalo: 'Regalo: corte básico + 50% de descuento en otros servicios', mensaje: msg(nom), toast }); }
    catch (e) { toast('No se pudo crear la tarjeta: ' + (e?.message || e), true); }
    b.disabled = false; b.textContent = ant; });
  }
  function bind() {
   document.querySelectorAll('.rx [data-p]').forEach(e => e.onclick = () => { S.rg2 = e.dataset.p; panel(); });
   ['pn-a', 'pn-b'].forEach(i => { const e = $('#' + i); if (e) e.onchange = () => { S[i === 'pn-a' ? 'ra2' : 'rb2'] = e.value; if (S.ra2 && S.rb2 && S.ra2 > S.rb2) S.rb2 = S.ra2; panel(); }; });
  }
 }
 return { panel };
}
