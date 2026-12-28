/**
 * Respaldo nocturno de la app de barberías a Google Sheets (DH Software Data).
 *
 * Cada noche crea una hoja nueva "Respaldo barbería AAAA-MM-DD" con una pestaña por tabla
 * (todas las barberías, con su columna negocio_id) dentro de la carpeta "Respaldos Barbería",
 * guarda una copia de las fotos nuevas en "Respaldos Barbería / Fotos" y borra los respaldos
 * de más de DIAS_A_GUARDAR noches. Si algo falla, te avisa por correo.
 *
 * Instalación (una sola vez): ver respaldo/LEEME.md
 * La CLAVE no va en este archivo: se guarda en Propiedades del script (nombre: CLAVE).
 */
const CFG = {
  URL: 'https://gjqobyjebalbscgozvpa.supabase.co',
  ANON: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdqcW9ieWplYmFsYnNjZ296dnBhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTI5ODIzNDksImV4cCI6MjEwODU1ODM0OX0.ZaoLspsf1mYeoMS760MGiuTbvaoZVDlMK4YsucD946E',
  CARPETA: 'Respaldos Barbería',
  DIAS_A_GUARDAR: 14,
  HORARIOS: [[23, 30], [0, 30]], // 11:30 p. m. (antes del cierre) y 12:30 a. m. (después del cierre en temporada alta)
  PAGINA: 1000,       // filas por consulta
  MAX_MINUTOS: 5      // el límite de Google es 6; si se pasa, el resto sigue la noche siguiente (solo fotos)
};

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

function respaldoNocturno() {
  const inicio = new Date();
  const hoy = Utilities.formatDate(inicio, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  const resumen = [['Tabla', 'Filas en la base', 'Filas copiadas', 'Estado']];
  const urlsFotos = {};
  const prefijoFoto = CFG.URL + '/storage/v1/object/public/';
  let hoja, errores = [];
  try {
    const raiz = carpeta_(DriveApp.getRootFolder(), CFG.CARPETA);
    const nombre = 'Respaldo barbería ' + hoy;
    // si se vuelve a correr el mismo día, reemplaza el de hoy
    const previos = raiz.getFilesByName(nombre);
    while (previos.hasNext()) previos.next().setTrashed(true);
    hoja = SpreadsheetApp.create(nombre);
    const inicial = hoja.getSheets()[0];
    DriveApp.getFileById(hoja.getId()).moveTo(raiz);

    const tablas = rpc_('backup_tablas', {});
    tablas.forEach(function (t) {
      let copiadas = 0, estado = 'OK';
      try {
        const filas = [];
        for (let d = 0; d < t.filas; d += CFG.PAGINA) {
          const lote = rpc_('backup_leer', { p_tabla: t.tabla, p_desde: d, p_limite: CFG.PAGINA });
          lote.forEach(function (f) { filas.push(f); });
        }
        copiadas = filas.length;
        const sh = hoja.insertSheet(t.tabla.slice(0, 99));
        if (!filas.length) {
          sh.getRange(1, 1).setValue('(tabla vacía)');
        } else {
          const cols = []; const vistos = {};
          filas.forEach(function (f) { Object.keys(f).forEach(function (k) { if (!vistos[k]) { vistos[k] = 1; cols.push(k); } }); });
          const datos = [cols].concat(filas.map(function (f) {
            return cols.map(function (c) {
              const v = f[c];
              if (typeof v === 'string' && v.indexOf(prefijoFoto) === 0) urlsFotos[v] = 1;
              return celda_(v);
            });
          }));
          for (let i = 0; i < datos.length; i += 2000) {
            const trozo = datos.slice(i, i + 2000);
            const rango = sh.getRange(i + 1, 1, trozo.length, cols.length);
            rango.setNumberFormat('@'); // texto tal cual: no convierte fechas, ceros a la izquierda ni '=' en fórmulas
            rango.setValues(trozo);
          }
          sh.setFrozenRows(1);
        }
        if (copiadas !== t.filas) estado = 'REVISAR: cambió durante la copia';
      } catch (e) {
        estado = 'ERROR: ' + e.message; errores.push(t.tabla + ' → ' + e.message);
      }
      resumen.push([t.tabla, t.filas, copiadas, estado]);
    });

    const sr = hoja.insertSheet('_resumen', 0);
    resumen.push([]); resumen.push(['Creado', Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss'), '', '']);
    sr.getRange(1, 1, resumen.length, 4).setValues(resumen.map(function (f) { while (f.length < 4) f.push(''); return f; }));
    sr.setFrozenRows(1);
    hoja.deleteSheet(inicial);

    fotos_(raiz, Object.keys(urlsFotos), inicio);
    limpiar_(raiz);
    if (errores.length) throw new Error('Respaldo con errores:\n' + errores.join('\n'));
  } catch (e) {
    avisar_('Falló el respaldo de las barberías (' + hoy + ')', e.message + (hoja ? '\n\nHoja parcial: ' + hoja.getUrl() : ''));
    throw e;
  }
}

function fotos_(raiz, urls, inicio) {
  const fotos = carpeta_(raiz, 'Fotos');
  const prefijo = CFG.URL + '/storage/v1/object/public/';
  for (let i = 0; i < urls.length; i++) {
    if ((new Date() - inicio) > CFG.MAX_MINUTOS * 60000) break; // continúa la noche siguiente
    const u = urls[i], nombre = decodeURIComponent(u.slice(prefijo.length).split('?')[0]).replace(/\//g, '__');
    if (fotos.getFilesByName(nombre).hasNext()) continue;
    const r = UrlFetchApp.fetch(u, { muteHttpExceptions: true });
    if (r.getResponseCode() === 200) fotos.createFile(r.getBlob().setName(nombre));
  }
}

function limpiar_(raiz) {
  const limite = new Date(); limite.setDate(limite.getDate() - CFG.DIAS_A_GUARDAR);
  const it = raiz.getFiles();
  while (it.hasNext()) {
    const f = it.next();
    if (f.getName().indexOf('Respaldo barbería ') === 0 && f.getDateCreated() < limite) f.setTrashed(true);
  }
}

function avisar_(asunto, cuerpo) {
  try { MailApp.sendEmail(Session.getEffectiveUser().getEmail(), asunto, cuerpo); } catch (e) { /* sin permiso de correo */ }
}

/** Ejecuta esta función UNA vez: deja el respaldo a las 11:30 p. m. y a las 12:30 a. m. (hora de Colombia). */
function configurarDisparador() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'respaldoNocturno') ScriptApp.deleteTrigger(t); });
  CFG.HORARIOS.forEach(function (h) {
    ScriptApp.newTrigger('respaldoNocturno').timeBased().everyDays(1).inTimezone('America/Bogota').atHour(h[0]).nearMinute(h[1]).create();
  });
}
