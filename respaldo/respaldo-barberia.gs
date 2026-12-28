/**
 * Respaldo nocturno POR BARBERÍA + informe gerencial (DH Software Data).
 *
 * Cada corrida crea, dentro de "Respaldos Barbería / <Nombre de la barbería> /", una hoja
 * "<Nombre> – Respaldo AAAA-MM-DD HH-MM" con estas pestañas:
 *   Dashboard · Informe gerencial · Recomendaciones · Clientes · _resumen · (una pestaña por tabla = respaldo)
 * Las pestañas por tabla conservan los datos tal cual (mismas columnas e ids) para poder restaurar.
 * Además guarda las fotos nuevas en "<Nombre>/Fotos" y una hoja pequeña de plataforma en "_Plataforma".
 * La CLAVE va en Propiedades del script (nombre: CLAVE), no en este archivo.
 */
const CFG = {
  URL: 'https://gjqobyjebalbscgozvpa.supabase.co',
  ANON: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdqcW9ieWplYmFsYnNjZ296dnBhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTI5ODIzNDksImV4cCI6MjEwODU1ODM0OX0.ZaoLspsf1mYeoMS760MGiuTbvaoZVDlMK4YsucD946E',
  CARPETA: 'Respaldos Barbería',
  DIAS_A_GUARDAR: 14,
  HORARIOS: [[23, 30], [0, 30]], // 11:30 p. m. y 12:30 a. m. (hora de Colombia)
  TZ: 'America/Bogota',
  PAGINA: 1000,
  MAX_MINUTOS: 5
};

/* ===================== Utilidades ===================== */
function rpc_(nombre, cuerpo) {
  const clave = PropertiesService.getScriptProperties().getProperty('CLAVE');
  if (!clave) throw new Error('Falta la propiedad CLAVE en Propiedades del script.');
  cuerpo.p_clave = clave;
  const r = UrlFetchApp.fetch(CFG.URL + '/rest/v1/rpc/' + nombre, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { apikey: CFG.ANON, Authorization: 'Bearer ' + CFG.ANON },
    payload: JSON.stringify(cuerpo)
  });
  if (r.getResponseCode() !== 200) throw new Error(nombre + ' respondió ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 300));
  return JSON.parse(r.getContentText());
}
function carpeta_(padre, nombre) {
  const it = padre.getFoldersByName(nombre);
  return it.hasNext() ? it.next() : padre.createFolder(nombre);
}
function celda_(v) {
  if (v === null || v === undefined) return '';
  const s = (typeof v === 'object') ? JSON.stringify(v) : v;
  return (typeof s === 'string' && s.length > 49000) ? s.slice(0, 49000) + '…[recortado]' : s;
}
function limpioNombre_(s) { return String(s || 'Sin nombre').replace(/[\\\/:*?"<>|]/g, '-').trim().slice(0, 60); }
function num_(v) { const n = +v; return isFinite(n) ? n : 0; }
function dinero_(n) { n = Math.round(num_(n)); const s = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); return (n < 0 ? '-$' : '$') + s; }
function pct_(x) { return (isFinite(x) ? (x * 100).toFixed(1).replace('.', ',') : '0,0') + '%'; }
function sumaDias_(d, n) { const p = d.split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + n)).toISOString().slice(0, 10); }
function diasEntre_(a, b) { const f = function (s) { const p = s.split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]); }; return Math.round((f(b) - f(a)) / 86400000); }
const CACHE_LOCAL_ = {};
function local_(iso, tz) {
  if (!iso) return null;
  const k = tz + '|' + iso;
  if (CACHE_LOCAL_[k]) return CACHE_LOCAL_[k];
  const p = Utilities.formatDate(new Date(iso), tz, 'yyyy-MM-dd u H').split(' ');
  return (CACHE_LOCAL_[k] = { d: p[0], dow: +p[1], h: +p[2] });
}
const DIAS_ = ['', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

/* ===================== Corrida principal ===================== */
function respaldoNocturno() {
  const inicio = new Date();
  const sello = Utilities.formatDate(inicio, CFG.TZ, 'yyyy-MM-dd HH-mm');
  const errores = [];
  let ultimaHoja = null;
  try {
    const raiz = carpeta_(DriveApp.getRootFolder(), CFG.CARPETA);
    const tablas = rpc_('backup_tablas', {});
    const D = {};
    tablas.forEach(function (t) {
      try {
        const filas = [];
        for (let d = 0; d < t.filas; d += CFG.PAGINA) {
          rpc_('backup_leer', { p_tabla: t.tabla, p_desde: d, p_limite: CFG.PAGINA }).forEach(function (f) { filas.push(f); });
        }
        D[t.tabla] = { filas: filas, esperadas: t.filas };
      } catch (e) { D[t.tabla] = { error: e.message }; errores.push('Lectura ' + t.tabla + ' → ' + e.message); }
    });

    (D.negocios && D.negocios.filas || []).forEach(function (neg) {
      try {
        const car = carpeta_(raiz, limpioNombre_(neg.nombre));
        ultimaHoja = respaldoNegocio_(neg, D, car, sello, errores, inicio);
      } catch (e) { errores.push('Barbería ' + neg.nombre + ' → ' + e.message); }
    });
    try { respaldoPlataforma_(D, carpeta_(raiz, '_Plataforma'), sello, errores); } catch (e) { errores.push('Plataforma → ' + e.message); }

    if (errores.length) throw new Error('Respaldo con errores:\n' + errores.join('\n'));
  } catch (e) {
    avisar_('Falló el respaldo de las barberías (' + sello + ')', e.message + (ultimaHoja ? '\n\nÚltima hoja: ' + ultimaHoja : ''));
    throw e;
  }
}

function escribirTabla_(ss, nombre, datos, urlsFotos) {
  const prefijo = CFG.URL + '/storage/v1/object/public/';
  const sh = ss.insertSheet(nombre.slice(0, 99));
  if (!datos.length) { sh.getRange(1, 1).setValue('(tabla vacía)'); return; }
  const cols = [], vistos = {};
  datos.forEach(function (f) { Object.keys(f).forEach(function (k) { if (!vistos[k]) { vistos[k] = 1; cols.push(k); } }); });
  const m = [cols].concat(datos.map(function (f) {
    return cols.map(function (c) {
      const v = f[c];
      if (urlsFotos && typeof v === 'string' && v.indexOf(prefijo) === 0) urlsFotos[v] = 1;
      return celda_(v);
    });
  }));
  for (let i = 0; i < m.length; i += 2000) {
    const trozo = m.slice(i, i + 2000);
    const rango = sh.getRange(i + 1, 1, trozo.length, cols.length);
    rango.setNumberFormat('@'); // texto tal cual: no convierte fechas ni '=' en fórmulas
    rango.setValues(trozo);
  }
  sh.setFrozenRows(1);
}

function respaldoNegocio_(neg, D, carpeta, sello, errores, inicio) {
  const ss = SpreadsheetApp.create(limpioNombre_(neg.nombre) + ' – Respaldo ' + sello);
  DriveApp.getFileById(ss.getId()).moveTo(carpeta);
  const inicial = ss.getSheets()[0];
  const N = {}, urls = {};
  const resumen = [['Tabla', 'Filas de la barbería', 'Filas copiadas', 'Estado']];

  Object.keys(D).sort().forEach(function (nombre) {
    if (nombre === 'plataforma_admins') return;
    const t = D[nombre];
    if (t.error) { resumen.push([nombre, '', 0, 'ERROR: ' + t.error]); return; }
    const mias = t.filas.filter(function (f) { return nombre === 'negocios' ? f.id === neg.id : f.negocio_id === neg.id; });
    N[nombre] = mias;
    try { escribirTabla_(ss, nombre, mias, urls); resumen.push([nombre, mias.length, mias.length, 'OK']); }
    catch (e) { resumen.push([nombre, mias.length, 0, 'ERROR: ' + e.message]); errores.push(neg.nombre + ' / ' + nombre + ' → ' + e.message); }
  });

  // Pestañas de análisis (si fallan, el respaldo ya quedó guardado)
  try {
    const an = analizar_(N, neg, new Date());
    escribirClientes_(ss, an);
    escribirRecomendaciones_(ss, an);
    escribirInforme_(ss, an);
    escribirDashboard_(ss, an);
    resumen.push(['(informe gerencial y dashboard)', '', '', 'OK']);
  } catch (e) { resumen.push(['(informe gerencial y dashboard)', '', '', 'ERROR: ' + e.message]); errores.push(neg.nombre + ' / informe → ' + e.message); }

  const sr = ss.insertSheet('_resumen', 0);
  resumen.push([]); resumen.push(['Barbería', neg.nombre, '', '']); resumen.push(['Creado', Utilities.formatDate(new Date(), CFG.TZ, 'yyyy-MM-dd HH:mm:ss'), '', '']);
  sr.getRange(1, 1, resumen.length, 4).setValues(resumen.map(function (f) { while (f.length < 4) f.push(''); return f; }));
  sr.setFrozenRows(1);
  ss.deleteSheet(inicial);
  ordenarPestanas_(ss);

  fotos_(carpeta, Object.keys(urls), inicio);
  limpiar_(carpeta);
  return ss.getUrl();
}

function ordenarPestanas_(ss) {
  ['_resumen', 'Clientes (informe)', 'Recomendaciones', 'Informe gerencial', 'Dashboard'].forEach(function (n) {
    const s = ss.getSheetByName(n);
    if (s) { ss.setActiveSheet(s); ss.moveActiveSheet(1); }
  });
}

function respaldoPlataforma_(D, carpeta, sello, errores) {
  const ss = SpreadsheetApp.create('Plataforma – Respaldo ' + sello);
  DriveApp.getFileById(ss.getId()).moveTo(carpeta);
  const inicial = ss.getSheets()[0];
  ['negocios', 'plataforma_admins'].forEach(function (n) {
    if (D[n] && D[n].filas) escribirTabla_(ss, n, D[n].filas, null);
  });
  ss.deleteSheet(inicial);
  limpiar_(carpeta);
}

function fotos_(carpetaNegocio, urls, inicio) {
  const fotos = carpeta_(carpetaNegocio, 'Fotos');
  const prefijo = CFG.URL + '/storage/v1/object/public/';
  for (let i = 0; i < urls.length; i++) {
    if ((new Date() - inicio) > CFG.MAX_MINUTOS * 60000) break; // continúa en la siguiente corrida
    const u = urls[i], nombre = decodeURIComponent(u.slice(prefijo.length).split('?')[0]).replace(/\//g, '__');
    if (fotos.getFilesByName(nombre).hasNext()) continue;
    const r = UrlFetchApp.fetch(u, { muteHttpExceptions: true });
    if (r.getResponseCode() === 200) fotos.createFile(r.getBlob().setName(nombre));
  }
}
function limpiar_(carpeta) {
  const limite = new Date(); limite.setDate(limite.getDate() - CFG.DIAS_A_GUARDAR);
  const it = carpeta.getFiles();
  while (it.hasNext()) {
    const f = it.next();
    if (f.getName().indexOf(' – Respaldo ') > 0 && f.getDateCreated() < limite) f.setTrashed(true);
  }
}
function avisar_(asunto, cuerpo) {
  try { MailApp.sendEmail(Session.getEffectiveUser().getEmail(), asunto, cuerpo); } catch (e) { /* sin permiso de correo */ }
}

/** Ejecuta UNA vez: deja el respaldo a las 11:30 p. m. y a las 12:30 a. m. (hora de Colombia). */
function configurarDisparador() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'respaldoNocturno') ScriptApp.deleteTrigger(t); });
  CFG.HORARIOS.forEach(function (h) {
    ScriptApp.newTrigger('respaldoNocturno').timeBased().everyDays(1).inTimezone(CFG.TZ).atHour(h[0]).nearMinute(h[1]).create();
  });
}

/* ===================== Análisis (funciones puras) ===================== */
function analizar_(N, neg, ahora) {
  const tz = neg.zona_horaria || CFG.TZ;
  const T = function (n) { return N[n] || []; };
  const hoy = local_(ahora.toISOString(), tz).d;
  const A = { desde: sumaDias_(hoy, -29), hasta: hoy };
  const P = { desde: sumaDias_(hoy, -59), hasta: sumaDias_(hoy, -30) };
  const R90 = { desde: sumaDias_(hoy, -89), hasta: hoy };
  const enR = function (iso, R) { const l = local_(iso, tz); return !!l && l.d >= R.desde && l.d <= R.hasta; };

  const clientesById = {}, barberosById = {}, detPorVenta = {};
  T('clientes').forEach(function (c) { clientesById[c.id] = c; });
  T('barberos').forEach(function (b) { barberosById[b.id] = b; });
  T('detalle_ventas').forEach(function (d) { (detPorVenta[d.venta_id] = detPorVenta[d.venta_id] || []).push(d); });
  const ventasValidas = T('ventas').filter(function (v) { return v.estado_venta !== 'ANULADA'; });

  function metricas(R) {
    const vs = ventasValidas.filter(function (v) { return enR(v.fecha_hora, R); });
    const anuladas = T('ventas').filter(function (v) { return v.estado_venta === 'ANULADA' && enR(v.fecha_hora, R); }).length;
    let ingresos = 0, descuentos = 0, serv = 0, prod = 0, nServ = 0, nProd = 0, costoProd = 0;
    const cli = {};
    vs.forEach(function (v) {
      ingresos += num_(v.total_venta); descuentos += num_(v.descuento);
      if (v.cliente_id) cli[v.cliente_id] = 1;
      (detPorVenta[v.id] || []).forEach(function (d) {
        if (d.tipo_item === 'SERVICIO') { serv += num_(d.subtotal); nServ += num_(d.cantidad); }
        else if (d.tipo_item === 'PRODUCTO') { prod += num_(d.subtotal); nProd += num_(d.cantidad); costoProd += num_(d.costo_unitario) * num_(d.cantidad); }
      });
    });
    let recibido = 0; const porMetodo = {};
    T('pagos').forEach(function (p) {
      if (p.estado_pago === 'ANULADO' || !enR(p.fecha_hora, R)) return;
      recibido += num_(p.valor_pago); porMetodo[p.metodo_pago || 'OTRO'] = (porMetodo[p.metodo_pago || 'OTRO'] || 0) + num_(p.valor_pago);
    });
    let gastoOp = 0, retiros = 0; const porCat = {};
    T('gastos').forEach(function (g) {
      if (g.estado_gasto === 'ANULADO' || !enR(g.fecha_hora, R)) return;
      if (g.categoria_gasto === 'RETIRO') { retiros += num_(g.valor); return; }
      gastoOp += num_(g.valor); porCat[g.categoria_gasto || 'SIN CATEGORÍA'] = (porCat[g.categoria_gasto || 'SIN CATEGORÍA'] || 0) + num_(g.valor);
    });
    let comisiones = 0;
    T('comisiones').forEach(function (c) { if (enR(c.fecha_generacion, R)) comisiones += num_(c.valor_comision); });
    const citas = T('citas').filter(function (c) { return enR(c.inicio, R); });
    const atendidas = citas.filter(function (c) { return c.estado === 'ATENDIDA'; }).length;
    const canceladas = citas.filter(function (c) { return c.estado === 'CANCELADA'; }).length;
    return {
      n: vs.length, ingresos: ingresos, ticket: vs.length ? ingresos / vs.length : 0, descuentos: descuentos,
      serv: serv, prod: prod, nServ: nServ, nProd: nProd, costoProd: costoProd,
      recibido: recibido, porMetodo: porMetodo, gastoOp: gastoOp, retiros: retiros, porCat: porCat,
      resultado: recibido - gastoOp, comisiones: comisiones,
      clientes: Object.keys(cli).length, nuevos: T('clientes').filter(function (c) { return enR(c.creado_en, R); }).length,
      citas: citas.length, atendidas: atendidas, canceladas: canceladas, pctCancel: citas.length ? canceladas / citas.length : 0,
      anuladas: anuladas, pctAnuladas: (vs.length + anuladas) ? anuladas / (vs.length + anuladas) : 0
    };
  }
  const mA = metricas(A), mP = metricas(P), mH = metricas({ desde: '0000-01-01', hasta: hoy });

  // Serie diaria (30 días)
  const diario = []; const idx = {};
  for (let i = 29; i >= 0; i--) { const d = sumaDias_(hoy, -i); idx[d] = diario.length; diario.push([d, 0]); }
  ventasValidas.forEach(function (v) { const l = local_(v.fecha_hora, tz); if (l && idx[l.d] !== undefined) diario[idx[l.d]][1] += num_(v.total_venta); });

  // Por barbero (30 días)
  const barberos = T('barberos').map(function (b) {
    const vs = ventasValidas.filter(function (v) { return v.barbero_id === b.id && enR(v.fecha_hora, A); });
    let s = 0, p = 0, tot = 0; const cli = {};
    vs.forEach(function (v) {
      tot += num_(v.total_venta); if (v.cliente_id) cli[v.cliente_id] = 1;
      (detPorVenta[v.id] || []).forEach(function (d) { if (d.tipo_item === 'SERVICIO') s += num_(d.subtotal); else if (d.tipo_item === 'PRODUCTO') p += num_(d.subtotal); });
    });
    let com = 0; T('comisiones').forEach(function (c) { if (c.barbero_id === b.id && enR(c.fecha_generacion, A)) com += num_(c.valor_comision); });
    return { nombre: b.nombre, estado: b.estado, n: vs.length, servicios: s, productos: p, total: tot, comision: com, clientes: Object.keys(cli).length, ticket: vs.length ? tot / vs.length : 0, share: 0 };
  }).sort(function (a, b) { return b.total - a.total; });
  const totBarb = barberos.reduce(function (a, b) { return a + b.total; }, 0);
  barberos.forEach(function (b) { b.share = totBarb ? b.total / totBarb : 0; });

  // Top servicios / productos (30 días)
  const topS = {}, topP = {};
  ventasValidas.forEach(function (v) {
    if (!enR(v.fecha_hora, A)) return;
    (detPorVenta[v.id] || []).forEach(function (d) {
      const mapa = d.tipo_item === 'SERVICIO' ? topS : (d.tipo_item === 'PRODUCTO' ? topP : null); if (!mapa) return;
      const k = d.descripcion || 'Sin nombre'; mapa[k] = mapa[k] || { nombre: k, cant: 0, total: 0 };
      mapa[k].cant += num_(d.cantidad); mapa[k].total += num_(d.subtotal);
    });
  });
  const ordenar = function (m) { return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return b.total - a.total; }).slice(0, 10); };

  // Día de la semana y hora (90 días)
  const dowIng = [0, 0, 0, 0, 0, 0, 0, 0], diasAbiertos = {}, horas = {};
  ventasValidas.forEach(function (v) {
    const l = local_(v.fecha_hora, tz); if (!l || l.d < R90.desde || l.d > R90.hasta) return;
    dowIng[l.dow] += num_(v.total_venta); diasAbiertos[l.d] = l.dow; horas[l.h] = (horas[l.h] || 0) + 1;
  });
  const dowDias = [0, 0, 0, 0, 0, 0, 0, 0]; Object.keys(diasAbiertos).forEach(function (d) { dowDias[diasAbiertos[d]]++; });
  const dow = []; for (let i = 1; i <= 7; i++) dow.push({ dia: DIAS_[i], prom: dowDias[i] ? dowIng[i] / dowDias[i] : 0, total: dowIng[i], dias: dowDias[i] });
  const horasArr = Object.keys(horas).map(function (h) { return { h: +h, n: horas[h] }; }).sort(function (a, b) { return a.h - b.h; });

  // Clientes
  const porCliente = {};
  ventasValidas.forEach(function (v) {
    if (!v.cliente_id) return; const l = local_(v.fecha_hora, tz); if (!l) return;
    const c = porCliente[v.cliente_id] = porCliente[v.cliente_id] || { n: 0, total: 0, ultima: '', primera: '9999', saldo: 0 };
    c.n++; c.total += num_(v.total_venta); c.saldo += num_(v.saldo_pendiente);
    if (l.d > c.ultima) c.ultima = l.d; if (l.d < c.primera) c.primera = l.d;
  });
  const seg = { VIP: 0, ACTIVO: 0, NUEVO: 0, 'EN RIESGO': 0, PERDIDO: 0, 'SIN VISITAS': 0 };
  const clientes = T('clientes').map(function (c) {
    const s = porCliente[c.id] || { n: 0, total: 0, ultima: '', primera: '', saldo: 0 };
    const dias = s.ultima ? diasEntre_(s.ultima, hoy) : null;
    let segmento;
    if (!s.n) segmento = 'SIN VISITAS';
    else if (diasEntre_(s.primera, hoy) <= 30) segmento = 'NUEVO';
    else if (dias <= 45) segmento = s.n >= 8 ? 'VIP' : 'ACTIVO';
    else if (dias <= 90) segmento = 'EN RIESGO';
    else segmento = 'PERDIDO';
    seg[segmento]++;
    return {
      nombre: c.nombre, telefono: c.telefono || '', correo: c.correo || '', nacimiento: c.fecha_nacimiento || '',
      barbero: (barberosById[c.barbero_preferido] || {}).nombre || '', visitas: s.n, total: s.total, ticket: s.n ? s.total / s.n : 0,
      ultima: s.ultima, dias: dias, saldo: s.saldo, segmento: segmento, estado: c.estado || ''
    };
  }).sort(function (a, b) { return b.total - a.total; });
  const mesActual = hoy.slice(5, 7);
  const cumples = clientes.filter(function (c) { return c.nacimiento && String(c.nacimiento).slice(5, 7) === mesActual; });
  const sinTel = clientes.filter(function (c) { return !String(c.telefono).trim(); }).length;

  // Cartera
  const cartera = ventasValidas.filter(function (v) { return num_(v.saldo_pendiente) > 0; }).map(function (v) {
    const l = local_(v.fecha_hora, tz);
    return { cliente: (clientesById[v.cliente_id] || {}).nombre || 'Sin cliente', fecha: l.d, dias: diasEntre_(l.d, hoy), saldo: num_(v.saldo_pendiente) };
  }).sort(function (a, b) { return b.dias - a.dias; });
  const carteraTotal = cartera.reduce(function (a, c) { return a + c.saldo; }, 0);

  // Caja y liquidaciones
  const cierresDif = T('cajas').filter(function (c) { return c.fecha_cierre && enR(c.fecha_cierre, A) && Math.abs(num_(c.diferencia)) >= 1; });
  const liqPend = T('liquidaciones_barbero').filter(function (l) { return num_(l.saldo_pendiente) > 0 && l.estado_liquidacion !== 'ANULADA'; });

  return {
    neg: neg, hoy: hoy, A: A, P: P, mA: mA, mP: mP, mH: mH, diario: diario, barberos: barberos,
    topServicios: ordenar(topS), topProductos: ordenar(topP), dow: dow, horas: horasArr,
    clientes: clientes, seg: seg, cumples: cumples, sinTel: sinTel, cartera: cartera, carteraTotal: carteraTotal,
    cierresDif: cierresDif, liqPend: liqPend
  };
}

function recomendar_(an) {
  const R = [], A = an.mA, P = an.mP;
  const add = function (pri, area, hallazgo, accion) { R.push([pri, area, hallazgo, accion]); };

  if (A.n === 0) add('ALTA', 'Ventas', 'No hay ventas registradas en los últimos 30 días.', 'Verifica que se estén registrando las ventas en la app y que la caja se abra cada día.');
  if (P.ingresos > 0 && A.n > 0) {
    const v = (A.ingresos - P.ingresos) / P.ingresos;
    if (v <= -0.10) add('ALTA', 'Ventas', 'Los ingresos de los últimos 30 días (' + dinero_(A.ingresos) + ') bajaron ' + pct_(-v) + ' frente a los 30 días anteriores (' + dinero_(P.ingresos) + ').', 'Mira en el Dashboard los días y horas flojos, reactiva a los clientes EN RIESGO por WhatsApp y prueba una promoción en el día más flojo.');
    else if (v >= 0.10) add('BIEN', 'Ventas', 'Los ingresos subieron ' + pct_(v) + ' frente a los 30 días anteriores (' + dinero_(A.ingresos) + ' vs ' + dinero_(P.ingresos) + ').', 'Identifica qué cambió (barbero, servicio, promoción) y mantenlo.');
  }
  if (P.ticket > 0 && A.ticket > 0 && A.ticket < P.ticket * 0.9) add('MEDIA', 'Ticket', 'El ticket promedio bajó a ' + dinero_(A.ticket) + ' (antes ' + dinero_(P.ticket) + ').', 'Ofrece servicios combinados (corte + barba) y un producto al cerrar cada servicio.');
  if (A.nuevos === 0 && A.n > 0) add('MEDIA', 'Captación', 'No se registraron clientes nuevos en los últimos 30 días.', 'Pide a tus clientes que recomienden (descuento por referido) y publica trabajos en redes con el enlace de reservas.');
  if (A.citas >= 10 && A.pctCancel > 0.15) add('MEDIA', 'Citas', pct_(A.pctCancel) + ' de las citas se cancelaron (' + A.canceladas + ' de ' + A.citas + ').', 'Confirma cada cita por WhatsApp el día anterior y considera un anticipo o reserva para citas en horas pico.');
  if (an.cartera.length) {
    const viejas = an.cartera.filter(function (c) { return c.dias > 7; });
    add(viejas.length ? 'ALTA' : 'MEDIA', 'Cartera', 'Hay ' + an.cartera.length + ' cuentas por cobrar por ' + dinero_(an.carteraTotal) + (viejas.length ? '; ' + viejas.length + ' llevan más de 7 días.' : '.'), 'Cobra primero las más antiguas (lista en el Informe gerencial) y define un plazo máximo de crédito.');
  }
  if (an.seg['EN RIESGO'] > 0) add('MEDIA', 'Clientes', an.seg['EN RIESGO'] + ' clientes llevan entre 46 y 90 días sin volver.', 'Escríbeles por WhatsApp con una invitación personalizada. Filtra la pestaña "Clientes (informe)" por Segmento = EN RIESGO (ordenada por lo que más gastan).');
  if (an.seg.PERDIDO > 0) add('OPORTUNIDAD', 'Clientes', an.seg.PERDIDO + ' clientes llevan más de 90 días sin volver.', 'Una campaña de reactivación (ej. 15% en su próximo corte) puede recuperar una parte. Empieza por los que más gastaron.');
  if (an.cumples.length) add('OPORTUNIDAD', 'Clientes', an.cumples.length + ' clientes cumplen años este mes.', 'Salúdalos y ofrece la promoción de cumpleaños.');
  if (an.clientes.length >= 20 && an.sinTel / an.clientes.length > 0.2) add('MEDIA', 'Datos', pct_(an.sinTel / an.clientes.length) + ' de los clientes no tienen teléfono (' + an.sinTel + ').', 'Pide el WhatsApp al cobrar: sin teléfono no se puede reactivar ni recordar citas.');
  const activos = an.barberos.filter(function (b) { return b.n > 0; });
  if (activos.length >= 2 && an.barberos[0].share > 0.5) add('MEDIA', 'Equipo', an.barberos[0].nombre + ' genera ' + pct_(an.barberos[0].share) + ' de los ingresos.', 'Dependencia alta de un solo barbero: promociona a los demás y reparte las citas en horas pico.');
  an.barberos.forEach(function (b) { if (b.estado === 'ACTIVO' && b.n === 0 && A.n > 0) add('MEDIA', 'Equipo', b.nombre + ' está activo pero no tiene ventas en los últimos 30 días.', 'Revisa si está trabajando, si le asignan clientes o si hay que actualizar su estado.'); });
  if (A.n >= 30 && A.ingresos > 0 && A.prod / A.ingresos < 0.05) add('OPORTUNIDAD', 'Productos', 'Los productos son solo ' + pct_(A.prod / A.ingresos) + ' de los ingresos.', 'Ofrece producto al cerrar cada servicio (cera, shampoo, aceite) y fija una meta semanal por barbero.');
  if (A.recibido > 0) {
    const g = A.gastoOp / A.recibido;
    if (g > 0.85) add('ALTA', 'Gastos', 'Los gastos operativos equivalen a ' + pct_(g) + ' de lo cobrado en 30 días.', 'Revisa los gastos por categoría (Informe gerencial); casi no queda margen.');
    else if (g > 0.70) add('MEDIA', 'Gastos', 'Los gastos operativos equivalen a ' + pct_(g) + ' de lo cobrado en 30 días.', 'Revisa los gastos por categoría y busca dónde reducir.');
  }
  if (A.anuladas >= 3 && A.pctAnuladas > 0.03) add('MEDIA', 'Control', A.anuladas + ' ventas anuladas (' + pct_(A.pctAnuladas) + ') en 30 días.', 'Revisa quién las anula y por qué; exige un motivo en cada anulación.');
  if (A.ingresos + A.descuentos > 0 && A.descuentos / (A.ingresos + A.descuentos) > 0.08) add('MEDIA', 'Descuentos', 'Los descuentos son ' + pct_(A.descuentos / (A.ingresos + A.descuentos)) + ' de la venta bruta (' + dinero_(A.descuentos) + ').', 'Define quién puede dar descuentos y hasta qué porcentaje.');
  if (an.cierresDif.length) add('MEDIA', 'Caja', an.cierresDif.length + ' cierres de caja con diferencia en 30 días (suma de diferencias absolutas ' + dinero_(an.cierresDif.reduce(function (a, c) { return a + Math.abs(num_(c.diferencia)); }, 0)) + ').', 'Revisa cada cierre con diferencia y cuenta el efectivo con un testigo.');
  if (an.liqPend.length) add('MEDIA', 'Liquidaciones', an.liqPend.length + ' liquidaciones de barberos con saldo pendiente por ' + dinero_(an.liqPend.reduce(function (a, l) { return a + num_(l.saldo_pendiente); }, 0)) + '.', 'Cancela los saldos o deja constancia de cuándo se pagarán.');
  const abiertos = an.dow.filter(function (d) { return d.dias >= 3 && d.prom > 0; });
  if (abiertos.length >= 3) {
    const mn = abiertos.slice().sort(function (a, b) { return a.prom - b.prom; })[0], mx = abiertos.slice().sort(function (a, b) { return b.prom - a.prom; })[0];
    if (mn.prom < mx.prom * 0.5) add('OPORTUNIDAD', 'Agenda', 'El día más flojo es ' + mn.dia + ' (promedio ' + dinero_(mn.prom) + ') frente a ' + mx.dia + ' (' + dinero_(mx.prom) + ').', 'Prueba una promoción o un horario especial los ' + mn.dia.toLowerCase() + 's para llenar la agenda.');
  }
  if (an.horas.length >= 3) {
    const top = an.horas.slice().sort(function (a, b) { return b.n - a.n; }).slice(0, 3).map(function (h) { return h.h + ':00'; }).join(', ');
    add('OPORTUNIDAD', 'Agenda', 'Las horas con más ventas (últimos 90 días) son ' + top + '.', 'Asegura que todos los barberos estén disponibles en esas horas y evita cerrar agenda o salir a almorzar entonces.');
  }
  if (!R.some(function (r) { return r[0] === 'ALTA'; })) add('BIEN', 'General', 'Sin alertas críticas en los últimos 30 días.', 'Sigue revisando este informe cada semana.');
  const orden = { ALTA: 0, MEDIA: 1, OPORTUNIDAD: 2, BIEN: 3 };
  return R.sort(function (a, b) { return orden[a[0]] - orden[b[0]]; });
}

/* ===================== Construcción de pestañas ===================== */
function filasInforme_(an) {
  const W = 6, F = [], est = [], fm = [];
  const add = function (arr, t) { const r = F.length + 1; const a = arr.slice(); while (a.length < W) a.push(''); F.push(a); if (t) est.push({ r: r, t: t }); return r; };
  const A = an.mA, P = an.mP, H = an.mH;
  const vari = function (a, p) { return p ? (a - p) / Math.abs(p) : ''; };

  add(['INFORME GERENCIAL — ' + an.neg.nombre], 'titulo');
  add(['Generado el ' + an.hoy + '. "Últimos 30 días": ' + an.A.desde + ' a ' + an.A.hasta + '. "30 días anteriores": ' + an.P.desde + ' a ' + an.P.hasta + '.']);
  add([]);
  add(['RESUMEN EJECUTIVO'], 'seccion');
  add(['Indicador', 'Últimos 30 días', '30 días anteriores', 'Variación', 'Histórico total'], 'enc');
  const filas = [
    ['Ventas (cantidad)', 'n', A.n, P.n, H.n], ['Ingresos por ventas', '$', A.ingresos, P.ingresos, H.ingresos],
    ['Ticket promedio', '$', A.ticket, P.ticket, H.ticket], ['Ingresos por servicios', '$', A.serv, P.serv, H.serv],
    ['Ingresos por productos', '$', A.prod, P.prod, H.prod], ['Costo de los productos vendidos', '$', A.costoProd, P.costoProd, H.costoProd],
    ['Descuentos otorgados', '$', A.descuentos, P.descuentos, H.descuentos], ['Cobrado (pagos recibidos)', '$', A.recibido, P.recibido, H.recibido],
    ['Gastos operativos (incluye comisiones pagadas, sin retiros)', '$', A.gastoOp, P.gastoOp, H.gastoOp], ['Retiros', '$', A.retiros, P.retiros, H.retiros],
    ['Resultado de caja estimado (cobrado − gastos operativos)', '$', A.resultado, P.resultado, H.resultado],
    ['Comisiones generadas a barberos', '$', A.comisiones, P.comisiones, H.comisiones],
    ['Clientes atendidos', 'n', A.clientes, P.clientes, H.clientes], ['Clientes nuevos', 'n', A.nuevos, P.nuevos, H.nuevos],
    ['Citas atendidas', 'n', A.atendidas, P.atendidas, H.atendidas], ['Citas canceladas', 'n', A.canceladas, P.canceladas, H.canceladas],
    ['Ventas anuladas', 'n', A.anuladas, P.anuladas, H.anuladas]
  ];
  filas.forEach(function (f) {
    const r = add([f[0], f[2], f[3], vari(f[2], f[3]), f[4]]);
    fm.push([r, 2, 1, 2, f[1] === '$' ? '$#,##0' : '#,##0'], [r, 5, 1, 1, f[1] === '$' ? '$#,##0' : '#,##0'], [r, 4, 1, 1, '0.0%']);
  });
  add([]);

  add(['RENDIMIENTO POR BARBERO (últimos 30 días)'], 'seccion');
  add(['Barbero', 'Ventas', 'Servicios $', 'Productos $', 'Total $', '% del total'], 'enc');
  an.barberos.forEach(function (b) {
    const r = add([b.nombre + (b.estado !== 'ACTIVO' ? ' (' + b.estado + ')' : ''), b.n, b.servicios, b.productos, b.total, b.share]);
    fm.push([r, 3, 1, 3, '$#,##0'], [r, 6, 1, 1, '0.0%']);
  });
  add(['Comisión generada y clientes por barbero:']);
  an.barberos.forEach(function (b) { add([b.nombre, 'Comisión ' + dinero_(b.comision), 'Clientes ' + b.clientes, 'Ticket ' + dinero_(b.ticket)]); });
  add([]);

  add(['SERVICIOS MÁS VENDIDOS (30 días)'], 'seccion'); add(['Servicio', 'Cantidad', 'Total $'], 'enc');
  an.topServicios.forEach(function (s) { const r = add([s.nombre, s.cant, s.total]); fm.push([r, 3, 1, 1, '$#,##0']); });
  add([]);
  add(['PRODUCTOS MÁS VENDIDOS (30 días)'], 'seccion'); add(['Producto', 'Cantidad', 'Total $'], 'enc');
  an.topProductos.forEach(function (s) { const r = add([s.nombre, s.cant, s.total]); fm.push([r, 3, 1, 1, '$#,##0']); });
  add([]);
  add(['MÉTODOS DE PAGO (30 días)'], 'seccion'); add(['Método', 'Valor $', '% del cobrado'], 'enc');
  Object.keys(A.porMetodo).forEach(function (k) { const r = add([k, A.porMetodo[k], A.recibido ? A.porMetodo[k] / A.recibido : 0]); fm.push([r, 2, 1, 1, '$#,##0'], [r, 3, 1, 1, '0.0%']); });
  add([]);
  add(['GASTOS POR CATEGORÍA (30 días, sin retiros)'], 'seccion'); add(['Categoría', 'Valor $', '% de los gastos'], 'enc');
  Object.keys(A.porCat).sort(function (a, b) { return A.porCat[b] - A.porCat[a]; }).forEach(function (k) { const r = add([k, A.porCat[k], A.gastoOp ? A.porCat[k] / A.gastoOp : 0]); fm.push([r, 2, 1, 1, '$#,##0'], [r, 3, 1, 1, '0.0%']); });
  add([]);
  add(['VENTAS POR DÍA DE LA SEMANA (promedio por día abierto, últimos 90 días)'], 'seccion'); add(['Día', 'Promedio $', 'Días abiertos', 'Total $'], 'enc');
  an.dow.forEach(function (d) { const r = add([d.dia, d.prom, d.dias, d.total]); fm.push([r, 2, 1, 1, '$#,##0'], [r, 4, 1, 1, '$#,##0']); });
  add([]);
  add(['CUENTAS POR COBRAR (total ' + dinero_(an.carteraTotal) + ')'], 'seccion'); add(['Cliente', 'Fecha de la venta', 'Días', 'Saldo $'], 'enc');
  if (!an.cartera.length) add(['Sin cuentas por cobrar.']);
  an.cartera.slice(0, 25).forEach(function (c) { const r = add([c.cliente, c.fecha, c.dias, c.saldo]); fm.push([r, 4, 1, 1, '$#,##0']); });
  add([]);
  add(['CLIENTES EN RIESGO QUE MÁS HAN GASTADO (46 a 90 días sin volver)'], 'seccion'); add(['Cliente', 'Teléfono', 'Última visita', 'Días sin venir', 'Total gastado $', 'Visitas'], 'enc');
  const riesgo = an.clientes.filter(function (c) { return c.segmento === 'EN RIESGO'; }).slice(0, 15);
  if (!riesgo.length) add(['Ninguno.']);
  riesgo.forEach(function (c) { const r = add([c.nombre, c.telefono, c.ultima, c.dias, c.total, c.visitas]); fm.push([r, 5, 1, 1, '$#,##0']); });
  add([]);
  add(['CUMPLEAÑOS DEL MES'], 'seccion'); add(['Cliente', 'Teléfono', 'Fecha de nacimiento'], 'enc');
  if (!an.cumples.length) add(['Ninguno.']);
  an.cumples.slice(0, 30).forEach(function (c) { add([c.nombre, c.telefono, c.nacimiento]); });
  add([]);
  add(['NOTAS'], 'seccion');
  add(['• "Ventas" no incluye las anuladas. "Cobrado" suma los pagos no anulados. El resultado de caja es una estimación simple (cobrado − gastos operativos), no un estado financiero.']);
  add(['• Los gastos operativos incluyen las comisiones pagadas a los barberos; los retiros se muestran aparte.']);
  add(['• Segmentos de clientes: NUEVO (primera visita en 30 días), ACTIVO/VIP (volvió en los últimos 45 días; VIP con 8 o más visitas), EN RIESGO (46–90 días), PERDIDO (más de 90 días).']);
  return { filas: F, estilos: est, formatos: fm, ancho: W };
}

function aplicarEstilos_(sh, lay) {
  sh.getRange(1, 1, lay.filas.length, lay.ancho).setValues(lay.filas);
  lay.estilos.forEach(function (e) {
    const rg = sh.getRange(e.r, 1, 1, lay.ancho);
    if (e.t === 'titulo') rg.setFontSize(16).setFontWeight('bold');
    if (e.t === 'seccion') rg.setFontWeight('bold').setBackground('#1f3a5f').setFontColor('#ffffff');
    if (e.t === 'enc') rg.setFontWeight('bold').setBackground('#e8eef6');
  });
  lay.formatos.forEach(function (f) { sh.getRange(f[0], f[1], f[2], f[3]).setNumberFormat(f[4]); });
}

function escribirInforme_(ss, an) {
  const sh = ss.insertSheet('Informe gerencial');
  aplicarEstilos_(sh, filasInforme_(an));
  sh.setColumnWidth(1, 380); for (let c = 2; c <= 6; c++) sh.setColumnWidth(c, 140);
  sh.setHiddenGridlines(true);
}

function escribirRecomendaciones_(ss, an) {
  const sh = ss.insertSheet('Recomendaciones');
  const rec = recomendar_(an);
  const m = [['Prioridad', 'Área', 'Qué encontramos', 'Qué hacer']].concat(rec);
  sh.getRange(1, 1, m.length, 4).setValues(m).setWrap(true).setVerticalAlignment('top');
  sh.getRange(1, 1, 1, 4).setFontWeight('bold').setBackground('#1f3a5f').setFontColor('#ffffff');
  const color = { ALTA: '#f8d7da', MEDIA: '#fff3cd', OPORTUNIDAD: '#d6e9f8', BIEN: '#d9f2d9' };
  rec.forEach(function (r, i) { sh.getRange(i + 2, 1).setBackground(color[r[0]] || '#ffffff').setFontWeight('bold'); });
  sh.setColumnWidth(1, 110); sh.setColumnWidth(2, 110); sh.setColumnWidth(3, 420); sh.setColumnWidth(4, 420);
  sh.setFrozenRows(1);
}

function escribirClientes_(ss, an) {
  const sh = ss.insertSheet('Clientes (informe)');
  const enc = ['Cliente', 'Teléfono', 'Correo', 'Cumpleaños', 'Barbero preferido', 'Visitas', 'Total gastado', 'Ticket promedio', 'Última visita', 'Días sin venir', 'Saldo pendiente', 'Segmento', 'Estado'];
  const m = [enc].concat(an.clientes.map(function (c) {
    return [c.nombre, c.telefono, c.correo, c.nacimiento, c.barbero, c.visitas, c.total, c.ticket, c.ultima, c.dias === null ? '' : c.dias, c.saldo, c.segmento, c.estado];
  }));
  sh.getRange(2, 2, Math.max(1, m.length - 1), 1).setNumberFormat('@'); // teléfonos como texto
  sh.getRange(1, 1, m.length, enc.length).setValues(m);
  if (m.length > 1) { ['G', 'H', 'K'].forEach(function (c) { sh.getRange(c + '2:' + c + m.length).setNumberFormat('$#,##0'); }); }
  sh.getRange(1, 1, 1, enc.length).setFontWeight('bold').setBackground('#1f3a5f').setFontColor('#ffffff');
  sh.setFrozenRows(1); sh.setFrozenColumns(1);
  sh.getRange(1, 1, m.length, enc.length).createFilter();
  sh.setColumnWidth(1, 220);
}

function grafico_(sh, tipo, titulo, col, nFilas, fila, colPos, leyenda) {
  if (nFilas < 1) return;
  sh.insertChart(sh.newChart().setChartType(tipo).addRange(sh.getRange(1, col, nFilas + 1, 2))
    .setPosition(fila, colPos, 0, 0).setOption('title', titulo).setOption('legend', { position: leyenda ? 'right' : 'none' })
    .setOption('width', 470).setOption('height', 270).build());
}

function escribirDashboard_(ss, an) {
  const sh = ss.insertSheet('Dashboard');
  const A = an.mA, P = an.mP;
  const variacion = function (a, p) { return p ? (a >= p ? '▲ ' : '▼ ') + pct_(Math.abs((a - p) / p)) + ' vs 30 días anteriores' : ''; };
  sh.getRange(1, 1).setValue('DASHBOARD — ' + an.neg.nombre + ' (últimos 30 días, al ' + an.hoy + ')').setFontSize(16).setFontWeight('bold');
  const kpis = [
    ['Ingresos por ventas', dinero_(A.ingresos), variacion(A.ingresos, P.ingresos)], ['Ventas', A.n, variacion(A.n, P.n)],
    ['Ticket promedio', dinero_(A.ticket), variacion(A.ticket, P.ticket)], ['Resultado de caja estimado', dinero_(A.resultado), variacion(A.resultado, P.resultado)],
    ['Clientes atendidos', A.clientes, variacion(A.clientes, P.clientes)]
  ];
  kpis.forEach(function (k, i) {
    const c = 1 + i * 2;
    sh.getRange(3, c, 1, 2).merge().setValue(k[0]).setFontColor('#555555').setHorizontalAlignment('center');
    sh.getRange(4, c, 1, 2).merge().setValue(k[1]).setFontSize(18).setFontWeight('bold').setHorizontalAlignment('center');
    sh.getRange(5, c, 1, 2).merge().setValue(k[2]).setFontSize(9).setFontColor('#666666').setHorizontalAlignment('center');
    sh.getRange(3, c, 3, 2).setBackground('#f1f5fb').setBorder(true, true, true, true, false, false, '#c9d6ea', SpreadsheetApp.BorderStyle.SOLID);
  });
  const tablas = [
    [20, ['Día', 'Ingresos'], an.diario.map(function (d) { return [d[0], d[1]]; })],
    [23, ['Barbero', 'Ingresos'], an.barberos.filter(function (b) { return b.total > 0; }).map(function (b) { return [b.nombre, b.total]; })],
    [26, ['Día', 'Promedio'], an.dow.filter(function (d) { return d.dias > 0; }).map(function (d) { return [d.dia, Math.round(d.prom)]; })],
    [29, ['Hora', 'Ventas'], an.horas.map(function (h) { return [h.h + ':00', h.n]; })],
    [32, ['Método', 'Valor'], Object.keys(A.porMetodo).map(function (k) { return [k, A.porMetodo[k]]; })],
    [35, ['Categoría', 'Valor'], Object.keys(A.porCat).map(function (k) { return [k, A.porCat[k]]; })],
    [38, ['Segmento', 'Clientes'], Object.keys(an.seg).filter(function (k) { return an.seg[k] > 0; }).map(function (k) { return [k, an.seg[k]]; })]
  ];
  tablas.forEach(function (t) {
    sh.getRange(1, t[0], 1, 2).setValues([t[1]]).setFontWeight('bold');
    if (t[2].length) sh.getRange(2, t[0], t[2].length, 2).setValues(t[2]);
  });
  const C = Charts.ChartType;
  grafico_(sh, C.LINE, 'Ingresos diarios (30 días)', 20, tablas[0][2].length, 7, 1);
  grafico_(sh, C.COLUMN, 'Ingresos por barbero (30 días)', 23, tablas[1][2].length, 7, 6);
  grafico_(sh, C.COLUMN, 'Promedio de ventas por día de la semana (90 días)', 26, tablas[2][2].length, 21, 1);
  grafico_(sh, C.COLUMN, 'Ventas por hora (90 días)', 29, tablas[3][2].length, 21, 6);
  grafico_(sh, C.PIE, 'Métodos de pago (30 días)', 32, tablas[4][2].length, 35, 1, true);
  grafico_(sh, C.BAR, 'Gastos por categoría (30 días)', 35, tablas[5][2].length, 35, 6);
  grafico_(sh, C.COLUMN, 'Clientes por segmento', 38, tablas[6][2].length, 49, 1);
  sh.setHiddenGridlines(true);
}
