import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import vm from 'node:vm';
import { crearModuloVentas } from '../src/modules/ventas.js';
import { crearModuloAcceso } from '../src/modules/acceso.js';

const root = process.cwd();
const pageFiles = ['index.html', 'admin.html', 'reservar.html', 'cita.html'];
const sourceFiles = [
  'src/lib/supabase.js',
  'src/shared/utils.js',
  'src/config/catalogos.js',
  'src/modules/acceso.js',
  'src/modules/agenda.js',
  'src/modules/ajustes.js',
  'src/modules/notificaciones.js',
  'src/modules/reportes.js',
  'src/modules/catalogos.js',
  'src/modules/productos.js',
  'src/modules/pedidos.js',
  'src/modules/equipo.js',
  'src/modules/finanzas.js',
  'src/modules/inicio.js',
  'src/modules/ventas.js',
  'src/pages/admin.js',
  'src/pages/reservar.js',
  'src/pages/cita.js'
];

function checkSyntax(file, code) {
  code = code.replace(/^import .*;\s*$/gm, '').replace(/^export\s+/gm, '');
  assert.doesNotThrow(() => new vm.Script(code, { filename: file }), file);
}


test('la navegación móvil usa un menú lateral y muestra la foto existente del usuario', () => {
  const index = readFileSync(resolve(root, 'index.html'), 'utf8');
  const acceso = readFileSync(resolve(root, 'src/modules/acceso.js'), 'utf8');
  assert.ok(index.includes('id="menu-toggle"'));
  assert.ok(index.includes('class="nav-backdrop"'));
  assert.ok(index.includes('nav.nav.open'));
  assert.ok(index.includes('translateX(-105%)'));
  assert.ok(index.includes('class="nav-profile"'));
  assert.ok(index.includes('S.perfil.foto_url'));
  assert.ok(index.includes('main{padding:16px 14px 28px}'));
  assert.ok(acceso.includes('p.foto_url||p.avatar_url'));
  assert.ok(acceso.includes("from('barberos').select('foto_url')"));
  assert.ok(acceso.includes(".ilike('correo',user.email)"));
  assert.ok(acceso.includes("user.email?sb.from"));
  assert.ok(acceso.includes('S.perfil={...p,foto_url:fotoPerfil}'));
});

test('Pedidos gestiona las órdenes de compra de la barbería a proveedores', () => {
  const pedidos = readFileSync(resolve(root, 'src/modules/pedidos.js'), 'utf8');
  const productos = readFileSync(resolve(root, 'src/modules/productos.js'), 'utf8');
  const index = readFileSync(resolve(root, 'index.html'), 'utf8');
  assert.match(pedidos, /pedidos_proveedores/);
  assert.match(pedidos, /detalle_pedidos_proveedores/);
  assert.match(pedidos, /ENVIADO/);
  assert.match(pedidos, /RECIBIDO/);
  assert.match(pedidos, /registrar recepción/i);
  assert.doesNotMatch(pedidos, /pedidos_productos/);
  assert.doesNotMatch(pedidos, /detalle_pedidos_productos/);
  assert.doesNotMatch(productos.slice(productos.indexOf('const tabs='), productos.indexOf('async function productosVista')), /pedido_proveedor/);
  assert.match(index, /crearModuloPedidos/);
  assert.match(index, /pedidos: pedidosProductos/);
});

test('Agenda bloquea citas y reprogramaciones con fecha u hora pasada', () => {
  const agenda = readFileSync(resolve(root, 'src/modules/agenda.js'), 'utf8');
  assert.match(agenda, /function validarInicioFuturo/);
  assert.match(agenda, /min=.*valorLocal\(new Date\(\)\)/);
  assert.equal((agenda.match(/validarInicioFuturo\(i\)/g) || []).length, 2);
  assert.match(agenda, /Selecciona un horario futuro/);
});

test('Ventas genera y comparte el comprobante como imagen JPG, no como PDF', () => {
  const ventas = readFileSync(resolve(root, 'src/modules/ventas.js'), 'utf8');
  assert.match(ventas, /¿El cliente pagó\?/);
  assert.match(ventas, /No, queda fiado/);
  assert.match(ventas, /Ya hay una venta igual/);
  assert.match(ventas, /async function generarImagenComprobante/);
  assert.match(ventas, /async function cargarLogoComprobante/);
  assert.match(ventas, /function imagenComprobante\(datosVenta,logo\)/);
  assert.match(ventas, /RECIBO DE PAGO/);
  assert.match(ventas, /SALDO PENDIENTE/);
  assert.match(ventas, /canvas\.toBlob/);
  assert.match(ventas, /type:'image\/jpeg'/);
  assert.match(ventas, /new File\(\[blob\],nombreArchivo,\{type:'image\/jpeg'\}\)/);
  assert.match(ventas, /navigator\.canShare/);
  assert.match(ventas, /MONEDA/);
  assert.match(ventas, /INFORMACIÓN DEL CLIENTE/);
  assert.match(ventas, /COP /);
  assert.match(ventas, /Saldo pendiente/);
  assert.match(ventas, /No sustituye una factura electrónica/);
  assert.match(ventas, /id="shareimage"/);
  assert.match(ventas, /id="image"/);
  assert.doesNotMatch(ventas, /application\/pdf|generarFacturaPDF|pdfTextoFactura|Descargar PDF|Compartir PDF/);
  assert.doesNotMatch(ventas, /window\.print\(/);
  assert.doesNotMatch(ventas, /window\.open\('about:blank'/);
  assert.doesNotMatch(ventas, /cdnjs\.cloudflare\.com\/ajax\/libs\/jspdf/);
});

test('La anulación de ventas exige la misma caja abierta del turno', () => {
  const ventas = readFileSync(resolve(root, 'src/modules/ventas.js'), 'utf8');
  const sql = readFileSync(resolve(root, 'supabase/migrations/20261120050000_ventas_caja_activa_anulacion.sql'), 'utf8');
  assert.match(ventas, /v\.caja_id===cajaActiva\.id/);
  assert.match(ventas, /No se puede anular desde la caja actual/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS caja_id uuid/);
  assert.match(sql, /CREATE TRIGGER trg_asignar_caja_venta/);
  assert.match(sql, /v_caja_venta <> v_caja_actual/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public.asignar_caja_venta/);
  assert.match(sql, /caja cerrada o a otro turno/);
});

test('Liquidaciones de barberos gestionan comisiones pagadas, anticipos, descuentos y abonos', () => {
  const finanzas = readFileSync(resolve(root, 'src/modules/finanzas.js'), 'utf8');
  const index = readFileSync(resolve(root, 'index.html'), 'utf8');
  const sql = readFileSync(resolve(root, 'supabase/migrations/20261120070000_liquidaciones_profesionales_barberos.sql'), 'utf8');
  assert.match(finanzas, /function prepararLiquidacion/);
  assert.match(finanzas, /registrar_anticipo_barbero/);
  assert.match(finanzas, /registrar_abono_liquidacion_barbero/);
  assert.match(finanzas, /total_descuentos/);
  assert.match(index, /\['comisiones','Liquidaciones',1\]/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.liquidaciones_barbero/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.movimientos_liquidacion_barbero/);
  assert.match(sql, /estado_venta = 'PAGADA'/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.liquidar_barbero/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.registrar_anticipo_barbero/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.registrar_abono_liquidacion_barbero/);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
});

test('Reportes ofrece informes gerenciales y exportación PDF y Excel', () => {
  const reportes = readFileSync(resolve(root, 'src/modules/reportes.js'), 'utf8');
  const index = readFileSync(resolve(root, 'index.html'), 'utf8');
  const sw = readFileSync(resolve(root, 'sw.js'), 'utf8');
  assert.match(reportes, /\['VENTAS','Ventas'\]/);
  assert.match(reportes, /\['PAGOS','Recaudos y medios de pago'\]/);
  assert.match(reportes, /\['CARTERA','Cartera de clientes'\]/);
  assert.match(reportes, /\['LIQUIDACIONES','Liquidaciones de barberos'\]/);
  assert.match(reportes, /\['PEDIDOS','Pedidos a proveedores'\]/);
  assert.match(reportes, /async function consultar/);
  assert.match(reportes, /async function exportarPDF/);
  assert.match(reportes, /async function exportarExcel/);
  assert.match(reportes, /xlsx\.full\.min\.js/);
  assert.match(reportes, /jspdf\.umd\.min\.js/);
  assert.match(reportes, /\.range\(desde,desde\+999\)/);
  assert.match(index, /\['reportes','Reportes',1\]/);
  assert.match(index, /crearModuloReportes/);
  assert.match(sw, /src\/modules\/reportes\.js/);
  assert.match(sw, /barberia-v124/);
});

test('Las comisiones históricas de ventas no pagadas se limpian', () => {
  const sql = readFileSync(resolve(root, 'supabase/migrations/20261120090000_comisiones_solo_ventas_pagadas.sql'), 'utf8');
  assert.match(sql, /v\.estado_venta <> 'PAGADA'/);
  assert.match(sql, /SET comision_generada = 0/);
  assert.match(sql, /d\.base_comision IS NOT NULL/);
});

test('Agenda bloquea citas y reprogramaciones en horarios pasados desde la base de datos', () => {
  const agenda = readFileSync(resolve(root, 'src/modules/agenda.js'), 'utf8');
  const sql = readFileSync(resolve(root, 'supabase/migrations/20261120100000_agenda_validar_horarios_futuros.sql'), 'utf8');
  assert.match(agenda, /validarInicioFuturo/);
  assert.match(agenda, /type="datetime-local" min=/);
  assert.match(sql, /CREATE TRIGGER trg_citas_bloquear_horarios_pasados/);
  assert.match(sql, /NEW\.inicio <= clock_timestamp\(\)/);
  assert.match(sql, /NEW\.estado IN \('PENDIENTE','CONFIRMADA'\)/);
});

test('La regla de comisión también limpia servicios históricos sin desglose', () => {
  const sql = readFileSync(resolve(root, 'supabase/migrations/20261120110000_comisiones_legacy_no_pagadas.sql'), 'utf8');
  assert.match(sql, /IF NEW\.tipo_item = 'SERVICIO' THEN/);
  assert.match(sql, /WHEN NEW\.estado_venta <> 'PAGADA'/);
  assert.match(sql, /d\.comision_generada > 0/);
});

test('todos los módulos JavaScript tienen sintaxis válida', () => {
  for (const file of sourceFiles) {
    checkSyntax(file, readFileSync(resolve(root, file), 'utf8'));
  }
});

test('las cuatro páginas tienen un punto de entrada JavaScript válido', () => {
  for (const file of pageFiles) {
    const html = readFileSync(resolve(root, file), 'utf8');
    const inline = html.match(/<script type="module">([\s\S]*?)<\/script>/);
    const external = html.match(/<script type="module" src="([^"]+)"><\/script>/);
    if (inline) {
      checkSyntax(file, inline[1]);
    } else {
      assert.ok(external, file + ': falta script de módulo');
      const path = resolve(root, dirname(file), external[1]);
      assert.ok(existsSync(path), file + ': no existe ' + external[1]);
      checkSyntax(external[1], readFileSync(path, 'utf8'));
    }
  }
});

test('todas las importaciones locales existen', () => {
  const entries = [...sourceFiles];
  for (const file of pageFiles) {
    const html = readFileSync(resolve(root, file), 'utf8');
    const inline = html.match(/<script type="module">([\s\S]*?)<\/script>/);
    if (inline) {
      for (const match of inline[1].matchAll(/from\s+["']([^"']+)["']/g)) {
        if (match[1].startsWith('.')) {
          assert.ok(existsSync(resolve(root, dirname(file), match[1])), file + ': ' + match[1]);
        }
      }
    }
  }
  for (const file of entries) {
    const code = readFileSync(resolve(root, file), 'utf8');
    for (const match of code.matchAll(/from\s+["']([^"']+)["']/g)) {
      if (match[1].startsWith('.')) {
        assert.ok(existsSync(resolve(root, dirname(file), match[1])), file + ': ' + match[1]);
      }
    }
  }
});

test('el service worker precarga módulos privados y páginas públicas', () => {
  const sw = readFileSync(resolve(root, 'sw.js'), 'utf8');
  for (const file of [...sourceFiles]) {
    assert.ok(sw.includes(file), 'No está en caché: ' + file);
  }
});

test('el módulo de ventas aplica el filtro del barbero a ventas y citas atendidas', async () => {
  let aplicado = 0;
  const tablas = [];
  const query = {
    select() { return this; },
    eq() { return this; },
    gte() { return this; },
    lt() { return this; },
    in() { return this; },
    neq() { return this; },
    order() { return this; },
    limit() { return Promise.resolve({ data: [], error: null }); }
  };
  const previo = globalThis.document;
  globalThis.document = { querySelectorAll: () => [] };
  try {
    const modulo = crearModuloVentas({
      $: () => ({ innerHTML: '' }),
      dlg: {},
      sb: { from: tabla => { tablas.push(tabla); return query; } },
      S: { perfil: { negocio_id: 'negocio-test' } },
      esc: String,
      dinero: String,
      hora: String,
      bonito: String,
      traducir: String,
      toast: () => {},
      ADM: [],
      METODOS: [],
      mio: q => { aplicado++; return q; }
    });
    await modulo.ventas();
    assert.deepEqual(tablas, ['ventas', 'citas']);
    assert.equal(aplicado, 2);
  } finally {
    if (previo === undefined) delete globalThis.document;
    else globalThis.document = previo;
  }
});


test('el formulario de venta no continúa si falla la lectura de catálogos', async () => {
  let mensaje = '';
  const query = {
    select() { return this; },
    eq() { return this; },
    order() { return this; },
    maybeSingle() { return Promise.resolve({ data: null, error: { message: 'permiso denegado' } }); },
    then(resolve) { resolve({ data: null, error: { message: 'permiso denegado' } }); }
  };
  const modulo = crearModuloVentas({
    $: () => ({ innerHTML: '' }),
    dlg: {},
    sb: { from: () => query },
    S: { perfil: { negocio_id: 'n1' } },
    esc: String,
    dinero: String,
    hora: String,
    bonito: String,
    traducir: String,
    toast: value => { mensaje = value; },
    ADM: [],
    METODOS: [],
    mio: q => q
  });
  await modulo.nuevaVenta();
  assert.match(mensaje, /permiso denegado/);
});


test('el acceso no habilita la aplicación si falla la verificación de suscripción', async () => {
  let mensaje = '';
  let abrioApp = false;
  const perfilQuery = {
    select() { return this; },
    eq() { return this; },
    maybeSingle: async () => ({ data: { id: 'u1', negocios: { id: 'n1' } }, error: null })
  };
  const modulo = crearModuloAcceso({
    $: () => ({ innerHTML: '' }),
    app: { innerHTML: '' },
    sb: {
      auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } }, error: null }) },
      from: tabla => { assert.equal(tabla, 'perfiles'); return perfilQuery; },
      rpc: async nombre => {
        assert.equal(nombre, 'mi_suscripcion');
        return { data: null, error: { message: 'fallo de conexión' } };
      }
    },
    S: {},
    esc: String,
    traducir: String,
    toast: value => { mensaje = value; },
    waNum: () => '',
    shell: () => { abrioApp = true; }
  });
  await modulo.cargar();
  assert.match(mensaje, /fallo de conexión/);
  assert.equal(abrioApp, false);
});


test('las consultas financieras quedan limitadas al negocio activo', () => {
  const finanzas = readFileSync(resolve(root, 'src/modules/finanzas.js'), 'utf8');
  for (const tabla of ['cajas', 'pagos', 'gastos', 'detalle_ventas', 'comisiones']) {
    assert.ok(finanzas.includes("from('" + tabla + "')"), 'Falta consulta de ' + tabla);
    assert.ok(finanzas.includes(".eq('negocio_id',S.perfil.negocio_id)"), 'Falta filtro de negocio en ' + tabla);
  }
});


test('ventas y catálogos filtran lecturas y escrituras por negocio activo', () => {
  const ventas = readFileSync(resolve(root, 'src/modules/ventas.js'), 'utf8');
  const catalogos = readFileSync(resolve(root, 'src/modules/catalogos.js'), 'utf8');
  assert.match(ventas, /from\(t\)\.select\(campos\)\.eq\('negocio_id',S\.perfil\.negocio_id\)/);
  assert.match(ventas, /from\('detalle_ventas'\)[\s\S]*?eq\('negocio_id',S\.perfil\.negocio_id\)/);
  assert.match(ventas, /from\('pagos'\)[\s\S]*?eq\('negocio_id',S\.perfil\.negocio_id\)/);
  assert.match(catalogos, /from\(k\)\.select\('\*'\)\.eq\('negocio_id',S\.perfil\.negocio_id\)/);
  assert.match(catalogos, /from\('stock_actual'\)[\s\S]*?eq\('negocio_id',S\.perfil\.negocio_id\)/);
});


test('equipo, agenda y cierres limitan operaciones al negocio y bloquean escrituras repetidas', () => {
  const equipo = readFileSync(resolve(root, 'src/modules/equipo.js'), 'utf8');
  const agenda = readFileSync(resolve(root, 'src/modules/agenda.js'), 'utf8');
  const finanzas = readFileSync(resolve(root, 'src/modules/finanzas.js'), 'utf8');
  assert.match(equipo, /from\('perfiles'\)[\s\S]*?eq\('negocio_id',S\.perfil\.negocio_id\)/);
  assert.match(equipo, /rpc\('guardar_horarios_barbero'/);
  assert.match(equipo, /let guardando=false/);
  assert.match(equipo, /let creando=false/);
  assert.match(equipo, /Completa la hora de entrada y salida/);
  assert.match(equipo, /Cada día marcado debe tener al menos un horario/);
  assert.match(equipo, /if\(b\.disabled\)return;b\.disabled=true/);
  assert.match(agenda, /from\('citas'\)[\s\S]*?eq\('negocio_id',S\.perfil\.negocio_id\)/);
  assert.match(agenda, /const cambios=\{estado:f\.estado[\s\S]*?update\(cambios\)\.eq\('negocio_id',S\.perfil\.negocio_id\)/);
  assert.match(finanzas, /let cerrando=false/);
});


test('la edición y anulación de ventas usan RPC transaccional y no borrado físico', () => {
  const ventas = readFileSync(resolve(root, 'src/modules/ventas.js'), 'utf8');
  const sql = readFileSync(resolve(root, 'supabase/migrations/20261118000000_editar_anular_ventas.sql'), 'utf8');
  assert.match(ventas, /sb\.rpc\('editar_venta'/);
  assert.match(ventas, /sb\.rpc\('anular_venta'/);
  assert.match(ventas, /ADM\.includes\(S\.perfil\.rol\)/);
  assert.match(sql, /SECURITY DEFINER/);
  assert.match(sql, /mi_negocio\(\)/);
  assert.match(sql, /mi_rol\(\)/);
  assert.match(sql, /FOR UPDATE/);
  assert.match(sql, /estado_pago = 'REGISTRADO'/);
  assert.match(sql, /comisiones c/);
  assert.match(sql, /x\.cantidad \* s\.precio \* v_porcentaje \/ 100/);
  assert.match(sql, /Ajuste por edición de venta/);
  assert.match(sql, /public\.stock_actual/);
  assert.match(sql, /No hay existencias suficientes/);
  assert.match(sql, /No se puede anular: esta venta tiene comisiones liquidadas/);
  assert.match(sql, /trg_devolver_inventario/);
  const editar = ventas.slice(ventas.indexOf('async function editarVenta'), ventas.indexOf('async function detalleVenta'));
  assert.doesNotMatch(editar, /\.delete\(/);
});

test('los informes gerenciales limitan cada fuente al negocio activo', () => {
  const inicio = readFileSync(resolve(root, 'src/modules/inicio.js'), 'utf8');
  for (const tabla of ['ventas', 'detalle_ventas', 'pagos', 'gastos', 'citas', 'stock_actual']) {
    assert.match(inicio, new RegExp("from\\('" + tabla + "'\\)[^\\n]*eq\\('negocio_id',S\\.perfil\\.negocio_id\\)"));
  }
});

test('cierre de caja y ajustes permiten reintentar después de errores', () => {
  const finanzas = readFileSync(resolve(root, 'src/modules/finanzas.js'), 'utf8');
  const ajustes = readFileSync(resolve(root, 'src/modules/ajustes.js'), 'utf8');
  assert.match(finanzas, /cerrando=false;if\(boton\)boton\.disabled=false;return toast\(error\.message,true\)/);
  assert.match(ajustes, /let guardando=false/);
  assert.match(ajustes, /guardando=false;if\(boton\)boton\.disabled=false;return toast\(error\.message,true\)/);
  assert.match(ajustes, /guardando=false;if\(boton\)boton\.disabled=false;return toast\('Los datos del negocio se guardaron, pero no se pudo consultar/);
  assert.match(ajustes, /guardando=false;if\(boton\)boton\.disabled=false;return toast\('Los datos del negocio se guardaron, pero no se pudo actualizar/);
});

test('cambio de estado de catálogos impide doble envío y filtra por negocio', () => {
  const catalogos = readFileSync(resolve(root, 'src/modules/catalogos.js'), 'utf8');
  assert.match(catalogos, /const b=\$\('#tg'\);if\(b\.disabled\)return;b\.disabled=true/);
  assert.match(catalogos, /\.update\(\{estado:r\.estado==='ACTIVO'\?'INACTIVO':'ACTIVO'\}\)\.eq\('negocio_id',S\.perfil\.negocio_id\)\.eq\('id',r\.id\)/);
});


test('ventas rechaza cantidades, precios y pagos no finitos o inválidos', () => {
  const ventas = readFileSync(resolve(root, 'src/modules/ventas.js'), 'utf8');
  assert.match(ventas, /Number\.isFinite\(l\.q\)/);
  assert.match(ventas, /l\.q<=0/);
  assert.match(ventas, /Number\.isFinite\(l\.i\.p\)/);
  assert.match(ventas, /valoresPago\.some\(x=>!Number\.isFinite\(x\)\|\|x<0\)/);
  assert.match(ventas, /Number\.isFinite\(c\.t\)/);
});

test('entrada de inventario rechaza cantidades no finitas y no positivas', () => {
  const catalogos = readFileSync(resolve(root, 'src/modules/catalogos.js'), 'utf8');
  assert.match(catalogos, /!Number\.isFinite\(n\)\|\|n<=0/);
});


test('caja y gastos rechazan importes no finitos o negativos', () => {
  const finanzas = readFileSync(resolve(root, 'src/modules/finanzas.js'), 'utf8');
  assert.match(finanzas, /Number\.isFinite\(inicial\)\|\|inicial<0/);
  assert.match(finanzas, /Number\.isFinite\(n\)\|\|n<0/);
  assert.match(finanzas, /Number\.isFinite\(valor\)\|\|valor<=0/);
});


test('las reservas públicas toleran catálogos incompletos y filtran horarios inválidos', () => {
  const reservar = readFileSync(resolve(root, 'src/pages/reservar.js'), 'utf8');
  const cita = readFileSync(resolve(root, 'src/pages/cita.js'), 'utf8');
  assert.match(reservar, /C\.servicios=Array\.isArray\(C\.servicios\)\?C\.servicios:\[\]/);
  assert.match(reservar, /C\.barberos=Array\.isArray\(C\.barberos\)\?C\.barberos:\[\]/);
  assert.match(reservar, /filter\(x=>x&&typeof x\.inicio==='string'&&Number\.isFinite\(Date\.parse\(x\.inicio\)\)\)/);
  assert.match(reservar, /data-t="\$\{esc\(x\.inicio\)\}"/);
  assert.match(cita, /!data\|\|typeof data!=='object'\|\|!data\.inicio\|\|!data\.estado/);
  assert.match(cita, /tk\.length>512/);
  assert.match(cita, /data-t="\$\{esc\(x\.inicio\)\}"/);
});


test('Agenda ofrece vistas de día, semana y mes y filtro por barbero', () => {
  const agenda = readFileSync(resolve(root, 'src/modules/agenda.js'), 'utf8');
  assert.match(agenda, /option value="dia"/);
  assert.match(agenda, /option value="semana"/);
  assert.match(agenda, /option value="mes"/);
  assert.match(agenda, /id="fb"/);
  assert.match(agenda, /eq\('barbero_id',S\.barberoAgenda\)/);
  assert.match(agenda, /agenda-mes/);
});
test('Agenda administrativa valida turnos, ausencias y cruces antes de crear o reprogramar', () => {
  const agenda = readFileSync(resolve(root, 'src/modules/agenda.js'), 'utf8');
  assert.match(agenda, /async function validarDisponibilidad/);
  assert.match(agenda, /from\('horarios_barbero'\)[\s\S]*?dia_semana/);
  assert.match(agenda, /from\('ausencias_barbero'\)[\s\S]*?\.lt\('desde',fin\)\.gt\('hasta',inicio\)/);
  assert.match(agenda, /\.in\('estado',\['PENDIENTE','CONFIRMADA'\]\)/);
  assert.match(agenda, /from\('citas'\)[\s\S]*?eq\('cliente_id',cliente\)/);
  assert.match(agenda, /instanteNegocio\(f\.inicio\)/);
  assert.match(agenda, /cambios\.inicio=i\.toISOString\(\);cambios\.fin=fin\.toISOString\(\)/);
  assert.match(agenda, /cambioHorario\?'Cita reprogramada'/);
});
test('las RPC públicas de Agenda no quedan ejecutables por el rol PUBLIC', () => {
  const sql = readFileSync(resolve(root, 'supabase/migrations/20261119040000_agenda_publica_permisos.sql'), 'utf8');
  for (const fn of ['cita_publica', 'horas_libres_publicas', 'reprogramar_cita_publica', 'reservar_cita_publica', 'responder_cita_publica']) {
    assert.match(sql, new RegExp('REVOKE ALL ON FUNCTION public\\.' + fn + '\\('));
    assert.match(sql, new RegExp('GRANT EXECUTE ON FUNCTION public\\.' + fn + '.*TO anon, authenticated, service_role'));
  }
});

test('la reserva pública entrega el enlace privado usando el token devuelto por Supabase', () => {
  const reservar = readFileSync(resolve(root, 'src/pages/reservar.js'), 'utf8');
  assert.match(reservar, /const\{data,error\}=await sb\.rpc\(barberoEnlace\?'reservar_cita_publica_barbero':'reservar_cita_publica'/);
  assert.match(reservar, /typeof data\?\.token==='string'/);
  assert.match(reservar, /new URL\('cita\.html',location\.href\)/);
  assert.match(reservar, /enlace\.searchParams\.set\('t',token\)/);
  assert.match(reservar, /Consultar, confirmar o cambiar mi cita/);
});

test('la interfaz reserva edición administrativa de catálogos, citas, ventas y equipo', () => {
  const cfg = readFileSync(resolve(root, 'src/config/catalogos.js'), 'utf8');
  const ventas = readFileSync(resolve(root, 'src/modules/ventas.js'), 'utf8');
  const agenda = readFileSync(resolve(root, 'src/modules/agenda.js'), 'utf8');
  const equipo = readFileSync(resolve(root, 'src/modules/equipo.js'), 'utf8');
  const inicio = readFileSync(resolve(root, 'src/modules/inicio.js'), 'utf8');
  const index = readFileSync(resolve(root, 'index.html'), 'utf8');
  assert.ok(cfg.includes("clientes:{t:'Clientes',uno:'cliente',w:ADM"));
  assert.ok(ventas.includes("abierta=v.estado_venta==='PENDIENTE'&&admin"));
  assert.ok(ventas.includes("admin&&v.estado_venta!=='ANULADA'"));
  assert.ok(agenda.includes("const admin=['ADMINISTRADOR','SUPERVISOR'].includes(S.perfil.rol),gestiona="));
  assert.ok(agenda.includes('Vista de solo lectura'));
  assert.ok(agenda.includes("if(admin)$('#df').onsubmit=async e=>"));
  assert.ok(equipo.includes('Solo administración puede gestionar el equipo.'));
  assert.ok(equipo.includes('Solo administración puede invitar usuarios.'));
  assert.ok(inicio.includes('Exportar CSV'));
  assert.ok(inicio.includes('informe-barberia-'));
  assert.ok(index.includes('(!m[2]||ADM.includes(S.perfil.rol))'));
});


test('los informes gerenciales paginan todas las fuentes y muestran gráficos gerenciales', () => {
  const inicio = readFileSync(resolve(root, 'src/modules/inicio.js'), 'utf8');
  assert.match(inicio, /async function todos\(q,nombre\)/);
  assert.match(inicio, /q\.abortSignal\(controller\.signal\)\.range\(desde,desde\+999\)/);
  assert.match(inicio, /if\(bloque\.length<1000\)break/);
  assert.match(inicio, /fuentes\.map\(async\(\[nombre,q\]\)=>/);
  assert.match(inicio, /function grafica\(/);
  assert.match(inicio, /Ventas por día/);
  assert.match(inicio, /Gastos por día/);
  assert.match(inicio, /Estado de las citas/);
  assert.match(inicio, /Ticket promedio/);
});


test('el panel gerencial recibe el formateador de estados y métodos de pago', () => {
  const inicio = readFileSync(resolve(root, 'src/modules/inicio.js'), 'utf8');
  assert.match(inicio, /const \{[^}]*\bbonito\b[^}]*\} = deps/);
  assert.match(inicio, /bonito\(x\.metodo_pago\)/);
  assert.match(inicio, /bonito\(x\.k\)/);
});


test('el informe gerencial informa el progreso, corta consultas colgadas y evita resultados obsoletos', () => {
  const inicio = readFileSync(resolve(root, 'src/modules/inicio.js'), 'utf8');
  assert.match(inicio, /let informeEjecucion=0/);
  assert.match(inicio, /const controller=new AbortController\(\)/);
  assert.match(inicio, /setTimeout\(\(\)=>controller\.abort\(\),20000\)/);
  assert.match(inicio, /superó los 20 segundos/);
  assert.match(inicio, /fuentes\.map\(async\(\[nombre,q\]\)=>/);
  assert.match(inicio, /Consultando:/);
  assert.match(inicio, /if\(ejecucion!==informeEjecucion\|\|!\$\('#inf'\)\)return/);
});


test('el panel de inicio muestra etapas y errores reales del cálculo del informe', () => {
  const inicio = readFileSync(resolve(root, 'src/modules/inicio.js'), 'utf8');
  assert.match(inicio, /Consultas completas\. Validando datos/);
  assert.match(inicio, /Calculando ventas, costos y gastos/);
  assert.match(inicio, /Preparando gráficas y agrupaciones/);
  assert.match(inicio, /Mostrando resultados/);
  assert.match(inicio, /catch\(error\)/);
  assert.match(inicio, /No se pudo preparar el informe al/);
  assert.match(inicio, /x\.ventas\?\.barberos\?\.nombre/);
});

test('las tarjetas del dashboard actualizan la gráfica seleccionada sin recargar el informe', () => {
  const inicio = readFileSync(resolve(root, 'src/modules/inicio.js'), 'utf8');
  for (const metrica of ['ingresos', 'utilidad', 'recaudo', 'operaciones', 'citas', 'gastos']) {
    assert.match(inicio, new RegExp('data-metric="' + metrica + '"'));
  }
  assert.match(inicio, /id="dash-dynamic-graph"/);
  assert.match(inicio, /tarjeta\.addEventListener\('click'/);
  assert.match(inicio, /aria-pressed="true"/);
  assert.match(inicio, /graficaIndicador\(serie,m\.campo,m\.moneda\)/);
  assert.match(inicio, /S\.rg=x\.target\.value/);
});


test('el módulo de productos es un control de inventario simple, sin proveedores', () => {
  const productos = readFileSync(resolve(root, 'src/modules/productos.js'), 'utf8');
  const sql = readFileSync(resolve(root, 'supabase/migrations/20261119000000_compras_proveedores_inventario.sql'), 'utf8');
  const simple = readFileSync(resolve(root, 'supabase/migrations/20261126000000_entrada_inventario_simple.sql'), 'utf8');
  const index = readFileSync(resolve(root, 'index.html'), 'utf8');
  const sw = readFileSync(resolve(root, 'sw.js'), 'utf8');
  const finanzas = readFileSync(resolve(root, 'src/modules/finanzas.js'), 'utf8');
  assert.ok(sql.includes('FUNCTION public.ajustar_inventario_producto'));
  for (const rpc of ['registrar_entrada_inventario', 'ajustar_inventario_producto', 'registrar_obsequio']) {
    assert.ok(productos.includes("rpc('" + rpc + "'"), 'La interfaz no llama ' + rpc);
  }
  assert.match(simple, /SECURITY DEFINER|security definer/i);
  assert.match(simple, /mi_negocio\(\)/);
  assert.match(simple, /for update/);
  assert.match(simple, /costo promedio ponderado/);
  assert.match(simple, /revoke all on function public\.registrar_entrada_inventario\(jsonb,text\) from public, anon/);
  assert.match(productos, /Entrada de mercancía/);
  assert.match(productos, /Ajuste de inventario/);
  assert.match(finanzas, /pagos_compras_inventario/);
  assert.match(productos, /eq\('negocio_id',nid\(\)\)/);
  assert.match(productos, /data-tab="movimientos"/);
  assert.doesNotMatch(productos, /proveedor/i);
  assert.doesNotMatch(productos, /data-tab="proveedores"|data-tab="compras"/);
  assert.match(index, /crearModuloProductos/);
  assert.match(index, /const \{ productos \} = crearModuloProductos/);
  assert.doesNotMatch(index, /\['pedidos','Pedidos'\]/);
  assert.match(sw, /src\/modules\/productos\.js/);
  assert.match(sw, /barberia-v124/);
  assert.match(sw, /src\/modules\/pedidos\.js/);
});

test('los pagos de compras requieren caja abierta en base de datos', () => {
  const sql = readFileSync(resolve(root, 'supabase/migrations/20261119020000_exigir_caja_abierta_operaciones.sql'), 'utf8');
  assert.match(sql, /NEW\.caja_id IS NULL OR NOT EXISTS/);
  assert.match(sql, /BEFORE INSERT OR UPDATE OF metodo_pago, caja_id, negocio_id/);
});


test('ventas requieren caja abierta y egresos permiten elegir fuente con validación de saldo', () => {
  const ventas = readFileSync(resolve(root, 'src/modules/ventas.js'), 'utf8');
  const productos = readFileSync(resolve(root, 'src/modules/productos.js'), 'utf8');
  const finanzas = readFileSync(resolve(root, 'src/modules/finanzas.js'), 'utf8');
  const sql = readFileSync(resolve(root, 'supabase/migrations/20261119020000_exigir_caja_abierta_operaciones.sql'), 'utf8');
  assert.match(ventas, /Para registrar una venta, primero abre la caja/);
  assert.match(ventas, /La caja se cerró\. Abre una caja para registrar la venta/);
  assert.match(finanzas, /¿De dónde sale el dinero\?/);
  assert.match(finanzas, /gs-closed/);
  assert.match(finanzas, /No hay caja abierta para usar efectivo del cajón/);
  assert.match(finanzas, /registrar_abono_liquidacion_barbero_fuente/);
  assert.match(finanzas, /abono-fuente/);
  assert.doesNotMatch(finanzas, /abono-metodo/);
  assert.match(finanzas, /registrar_anticipo_barbero_fuente/);
  for (const table of ['ventas', 'pagos', 'compras_inventario', 'gastos', 'pagos_compras_inventario']) {
    assert.match(sql, new RegExp('ON public\\.' + table));
  }
  assert.match(sql, /estado_caja = 'ABIERTA'/);
  assert.match(sql, /NEW\.caja_id IS NULL/);
});

test('el catálogo de productos incorpora imágenes y pedidos públicos sin mover inventario', () => {
  const productos = readFileSync(resolve(root, 'src/modules/productos.js'), 'utf8');
  const publico = readFileSync(resolve(root, 'src/pages/reservar.js'), 'utf8');
  const sql = readFileSync(resolve(root, 'supabase/migrations/20261119030000_catalogo_visual_pedidos_productos.sql'), 'utf8');
  const index = readFileSync(resolve(root, 'index.html'), 'utf8');
  assert.match(productos, /storage\.from\('productos'\)\.upload/);
  const pedidos = readFileSync(resolve(root, 'src/modules/pedidos.js'), 'utf8');
  assert.doesNotMatch(productos, /Pedidos de clientes/);
  assert.doesNotMatch(pedidos, /pedidos_productos/);
  assert.match(pedidos, /pedidos_proveedores/);
  assert.match(publico, /catalogo_productos_publico/);
  assert.match(publico, /crear_pedido_producto_publico/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.pedidos_productos/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.crear_pedido_producto_publico/);
  assert.match(sql, /imagen_url/);
  assert.match(index, /\.product-grid/);
});


test('los pedidos a proveedores se administran desde Pedidos y no descuentan stock al crearse', () => {
  const productos = readFileSync(resolve(root, 'src/modules/productos.js'), 'utf8');
  const pedidos = readFileSync(resolve(root, 'src/modules/pedidos.js'), 'utf8');
  const sql = readFileSync(resolve(root, 'supabase/migrations/20261120000000_pedidos_proveedores_notificaciones.sql'), 'utf8');
  const recepcion = readFileSync(resolve(root, 'supabase/migrations/20261120080000_pedidos_proveedores_recepcion.sql'), 'utf8');
  assert.match(pedidos, /pdfTexto/);
  assert.match(pedidos, /navigator\.share/);
  assert.match(pedidos, /recibir_pedido_proveedor/);
  assert.match(pedidos, /Confirmar recepción e ingresar inventario/);
  assert.doesNotMatch(productos.slice(productos.indexOf('const tabs='), productos.indexOf('async function productosVista')), /pedido_proveedor/);
  assert.match(productos, /Stock ideal/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.pedidos_proveedores/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.detalle_pedidos_proveedores/);
  assert.match(sql, /estado IN \('BORRADOR','ENVIADO','RECIBIDO','CANCELADO'\)/);
  assert.match(recepcion, /registrar_compra_inventario/);
  assert.match(recepcion, /compra_id=v_compra/);
});

test('preferencias y centro de notificaciones están integrados y cacheados', () => {
  const index = readFileSync(resolve(root, 'index.html'), 'utf8');
  const ajustes = readFileSync(resolve(root, 'src/modules/ajustes.js'), 'utf8');
  const notif = readFileSync(resolve(root, 'src/modules/notificaciones.js'), 'utf8');
  const sql = readFileSync(resolve(root, 'supabase/migrations/20261120000000_pedidos_proveedores_notificaciones.sql'), 'utf8');
  const sw = readFileSync(resolve(root, 'sw.js'), 'utf8');
  assert.match(index, /crearModuloNotificaciones/);
  assert.match(index, /campana-notificaciones/);
  assert.match(ajustes, /citas_30m/);
  assert.match(ajustes, /stock_agotado/);
  assert.match(notif, /setInterval\(revisar,30000\)/);
  assert.match(notif, /from\('citas'\)/);
  assert.match(notif, /from\('stock_actual'\)/);
  assert.match(sql, /preferencias_notificaciones/);
  assert.match(sw, /src\/modules\/notificaciones\.js/);
});


test('las comisiones nuevas guardan porcentaje y base neta, sin comisión en productos', () => {
  const ventas = readFileSync(resolve(root, 'src/modules/ventas.js'), 'utf8');
  const finanzas = readFileSync(resolve(root, 'src/modules/finanzas.js'), 'utf8');
  const sql = readFileSync(resolve(root, 'supabase/migrations/20261121000000_comisiones_perfiles_barberos.sql'), 'utf8');
  const liquidaciones = readFileSync(resolve(root, 'supabase/migrations/20261120070000_liquidaciones_profesionales_barberos.sql'), 'utf8');
  const transacciones = readFileSync(resolve(root, 'supabase/migrations/20261203070000_etapas_2_7_control_financiero.sql'), 'utf8');
  assert.match(transacciones, /porcentaje_comision_aplicado,base_comision/);
  assert.match(transacciones, /v_base := GREATEST/);
  assert.match(transacciones, /v_linea := ROUND/);
  assert.match(transacciones, /p_descuento/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS porcentaje_comision_aplicado/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS base_comision/);
  assert.match(sql, /UPDATE public\.barberos SET porcentaje_comision = 65/);
  assert.match(sql, /SET DEFAULT 65/);
  assert.match(sql, /No se puede editar: esta venta tiene comisiones liquidadas/);
  assert.match(sql, /No se puede editar para evitar cambiar retroactivamente su comisión/);
  assert.match(liquidaciones, /COALESCE\(d\.base_comision,d\.subtotal,0\)/);
  assert.match(liquidaciones, /d\.porcentaje_comision_aplicado/);
});

test('los perfiles de barberos permiten fotografía privada de administración y lectura propia', () => {
  const catalogos = readFileSync(resolve(root, 'src/modules/catalogos.js'), 'utf8');
  const equipo = readFileSync(resolve(root, 'src/modules/equipo.js'), 'utf8');
  const index = readFileSync(resolve(root, 'index.html'), 'utf8');
  const sql = readFileSync(resolve(root, 'supabase/migrations/20261121000000_comisiones_perfiles_barberos.sql'), 'utf8');
  const sw = readFileSync(resolve(root, 'sw.js'), 'utf8');
  assert.match(catalogos, /storage\.from\(k==='clientes'\?'clientes':'barberos'\)\.upload/);
  assert.match(catalogos, /max="100"/);
  assert.match(catalogos, /n==='porcentaje_comision'\?65/);
  assert.match(equipo, /async function miPerfil\(\)/);
  assert.match(equipo, /S\.perfil\.barbero_id/);
  assert.match(index, /miperfil:miPerfil/);
  assert.match(sql, /CREATE POLICY barberos_perfil_propio/);
  assert.match(sql, /barberos_fotos_insertar/);
  assert.match(sw, /barberia-v124/);
});



test('los clientes admiten fotografía opcional y muestran avatar cuando no existe', () => {
  const catalogos = readFileSync(resolve(root, 'src/modules/catalogos.js'), 'utf8');
  const sql = readFileSync(resolve(root, 'supabase/migrations/20261119070000_clientes_foto_opcional.sql'), 'utf8');
  assert.match(catalogos, /\['barberos','clientes'\]\.includes\(k\)/);
  assert.match(catalogos, /Fotografía \$\{k==='clientes'\?'del cliente':'del barbero'\} <span class="mute">\(opcional\)<\/span>/);
  assert.match(catalogos, /name="foto_\$\{k\}"/);
  assert.match(catalogos, /storage\.from\(k==='clientes'\?'clientes':'barberos'\)\.upload/);
  assert.match(catalogos, /r\.foto_url\?/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS foto_url text/);
  assert.match(sql, /clientes_fotos_insertar/);
  assert.match(sql, /public\.mi_negocio\(\)/);
});

test('la disponibilidad y los enlaces privados de Agenda validan el negocio y serializan cambios', () => {
  const sql = readFileSync(resolve(root, 'supabase/migrations/20261119050000_agenda_publica_integridad.sql'), 'utf8');
  const agenda = readFileSync(resolve(root, 'src/modules/agenda.js'), 'utf8');
  assert.match(sql, /categoria IS DISTINCT FROM 'CITA'/);
  assert.match(sql, /FROM public\.horarios_barbero[\s\S]*?negocio_id = n/);
  assert.match(sql, /ci\.negocio_id = n/);
  assert.match(sql, /a\.negocio_id = n/);
  assert.match(sql, /FOR UPDATE/);
  const reprogramar = sql.slice(sql.indexOf('CREATE OR REPLACE FUNCTION public.reprogramar_cita_publica'), sql.indexOf('CREATE OR REPLACE FUNCTION public.responder_cita_publica'));
  assert.match(reprogramar, /SET inicio = p_inicio,[\s\S]*?fin = p_inicio \+ make_interval/);
  assert.doesNotMatch(reprogramar, /estado\s*=\s*'CONFIRMADA'/);
  assert.match(sql, /l::date <> lf::date/);
  assert.match(agenda, /async function agenda\(\)\{\s*const main=\$\('#main'\)/);
});


test('el cobro de citas marca ATENDIDA y permite productos y servicios adicionales', () => {
  const ventas = readFileSync(resolve(root, 'src/modules/ventas.js'), 'utf8');
  const transacciones = readFileSync(resolve(root, 'supabase/migrations/20261203070000_etapas_2_7_control_financiero.sql'), 'utf8');
  assert.match(ventas, /in\('estado',\['PENDIENTE','CONFIRMADA','ATENDIDA'\]\)/);
  assert.match(transacciones, /UPDATE public\.citas SET estado='ATENDIDA'/);
  assert.match(ventas, /tipo==='SERVICIOS'\?x\.k\.startsWith\('s:'\):true/);
  assert.match(ventas, /class="btn sec rm" aria-label="Quitar ítem"/);
  assert.match(transacciones, /INSERT INTO public\.detalle_ventas/);
  assert.match(ventas, /data-filtro-ventas="HOY"/);
  assert.match(ventas, /data-filtro-ventas="SEMANA"/);
  assert.match(ventas, /data-filtro-ventas="MES"/);
  assert.match(ventas, /data-filtro-ventas="PERSONALIZADO"/);
  assert.match(ventas, /gte\('fecha_hora',rango\.desde\)\.lt\('fecha_hora',rango\.hasta\)/);
  assert.match(ventas, /Saldo pendiente:/);
  assert.match(ventas, /Deudor:/);
  assert.match(ventas, /Descuento:/);
});


test('ventas permite filtrar por tipo y distingue visualmente productos, servicios y mixtas', () => {
  const ventas = readFileSync(resolve(root, 'src/modules/ventas.js'), 'utf8');
  assert.match(ventas, /data-tipo-venta="TODOS"/);
  assert.match(ventas, /data-tipo-venta="PRODUCTOS"/);
  assert.match(ventas, /data-tipo-venta="SERVICIOS"/);
  assert.match(ventas, /data-tipo-venta="MIXTA"/);
  assert.match(ventas, /ventasFiltradas=.*\.filter/);
  assert.match(ventas, /tipos\.has\('PRODUCTO'\)/);
  assert.match(ventas, /tipos\.has\('SERVICIO'\)/);
  assert.match(ventas, /return p&&s\?'MIXTA':p\?'PRODUCTOS':s\?'SERVICIOS':'OTRA'/);
  assert.match(ventas, /border-left:4px solid/);
  assert.match(ventas, /etiquetasTipo\[tipo\]/);
});

test('el catálogo de servicios presenta tarjetas, métricas y filtros sin cambiar su CRUD', () => {
  const catalogos = readFileSync(resolve(root, 'src/modules/catalogos.js'), 'utf8');
  const config = readFileSync(resolve(root, 'src/config/catalogos.js'), 'utf8');
  const index = readFileSync(resolve(root, 'index.html'), 'utf8');
  assert.match(catalogos, /services-shell/);
  assert.match(catalogos, /service-stats/);
  assert.match(catalogos, /service-category/);
  assert.match(catalogos, /service-card-description/);
  assert.match(catalogos, /service-duration/);
  assert.match(catalogos, /Mostrar inactivos/);
  assert.match(catalogos, /const esServicios=k==='servicios'/);
  assert.match(catalogos, /insert\(\{\.\.\.o,negocio_id:S\.perfil\.negocio_id\}\)/);
  assert.match(catalogos, /update\(o\)\.eq\('negocio_id',S\.perfil\.negocio_id\)/);
  assert.match(config, /servicios:\{t:'Servicios'/);
  assert.match(config, /\['precio','Precio','number',1\]/);
  assert.match(config, /\['duracion_minutos','Duración \(minutos\)','number',1\]/);
  assert.match(index, /\.services-grid/);
  assert.match(index, /\.service-form-grid/);
  assert.match(index, /@media\(max-width:700px\)[\s\S]*?\.services-grid/);
});

test('Caja permite consultar historial por fechas, ver balances y exportar movimientos', () => {
  const finanzas = readFileSync(resolve(root, 'src/modules/finanzas.js'), 'utf8');
  const index = readFileSync(resolve(root, 'index.html'), 'utf8');
  assert.match(finanzas, /async function historialCaja\(\)/);
  assert.match(finanzas, /CONSULTAS E INFORMES/);
  assert.match(finanzas, /data-cash-period="hoy"/);
  assert.match(finanzas, /data-cash-period="30"/);
  assert.match(finanzas, /Ingresos por medio de pago/);
  assert.match(finanzas, /Exportar CSV/);
  assert.match(finanzas, /cash-report-metrics/);
  assert.match(finanzas, /fecha_apertura/);
  assert.match(finanzas, /fecha_cierre/);
  assert.match(finanzas, /\.range\(desde,desde\+999\)/);
  assert.match(finanzas, /estado_venta!=='ANULADA'/);
  assert.match(index, /\.cash-report-filters/);
  assert.match(index, /\.cash-report-metrics/);
});

test('Caja presenta un panel estructurado de ingresos, egresos, arqueo e historial', () => {
  const finanzas = readFileSync(resolve(root, 'src/modules/finanzas.js'), 'utf8');
  const transacciones = readFileSync(resolve(root, 'supabase/migrations/20261203070000_etapas_2_7_control_financiero.sql'), 'utf8');
  const index = readFileSync(resolve(root, 'index.html'), 'utf8');
  assert.match(finanzas, /cash-shell/);
  assert.match(finanzas, /cash-metrics/);
  assert.match(finanzas, /Efectivo que debe haber en el cajón/);
  assert.match(finanzas, /Recibido por transferencia/);
  assert.match(finanzas, /Movimientos de caja/);
  assert.match(finanzas, /Pagos a proveedores/);
  assert.match(finanzas, /historialVista/);
  assert.match(finanzas, /cash-difference/);
  assert.match(finanzas, /Efectivo contado físicamente/);
  assert.match(finanzas, /\.eq\('caja_id',cj\.id\)/);
  assert.match(finanzas, /const esp=Number\(cj\.saldo_inicial\)\+\(por\.EFECTIVO\|\|0\)-gEf-cEf/);
  assert.match(finanzas, /sb\.rpc\('cerrar_caja_transaccional'/);
  assert.match(transacciones, /estado_caja='CERRADA'/);
  assert.match(transacciones, /diferencia=v_diferencia/);
  assert.match(index, /\.cash-shell/);
  assert.match(index, /@media\(max-width:760px\)[\s\S]*?\.cash-metrics/);
});


test('el inventario clasifica artículos, calcula utilidad y convierte compras por presentación', () => {
  const productos = readFileSync(resolve(root, 'src/modules/productos.js'), 'utf8');
  const ventas = readFileSync(resolve(root, 'src/modules/ventas.js'), 'utf8');
  const sql = readFileSync(resolve(root, 'supabase/migrations/20261122000000_inventario_profesional.sql'), 'utf8');
  const index = readFileSync(resolve(root, 'index.html'), 'utf8');
  assert.match(productos, /tipo_inventario/);
  assert.match(productos, /PRODUCTO_VENTA/);
  assert.match(productos, /INSUMO/);
  assert.match(productos, /EQUIPO/);
  assert.match(productos, /const utilidad=p=>Number\(p\.precio_venta\|\|0\)-Number\(p\.costo_unitario\|\|0\)/);
  assert.match(productos, /costo_unitario:unidades>0\?costoPaquete\/unidades:0/);
  assert.match(productos, /cantidad:paquetes\*unidades/);
  assert.match(productos, /name="imagen"/);
  assert.match(ventas, /q=q\.eq\('vendible',true\)/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS tipo_inventario/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS vendible boolean NOT NULL DEFAULT true/);
  assert.match(sql, /vendible IS TRUE AND tipo_inventario='PRODUCTO_VENTA'/);
  assert.match(index, /\['productos','Inventario'\]/);
  assert.match(index, /\.inventory-purchase-line/);
});


test('el perfil BARBERO tiene menú propio, agenda y cobros de servicios pendientes', () => {
  const index = readFileSync(resolve(root, 'index.html'), 'utf8');
  const agenda = readFileSync(resolve(root, 'src/modules/agenda.js'), 'utf8');
  const catalogos = readFileSync(resolve(root, 'src/modules/catalogos.js'), 'utf8');
  const ventas = readFileSync(resolve(root, 'src/modules/ventas.js'), 'utf8');
  const sqlVentas = readFileSync(resolve(root, 'supabase/migrations/20261123195434_barbero_permisos_ventas.sql'), 'utf8');
  const sqlDetalles = readFileSync(resolve(root, 'supabase/migrations/20261123195435_barbero_permisos_detalles.sql'), 'utf8');
  const sqlPagos = readFileSync(resolve(root, 'supabase/migrations/20261123195436_barbero_permisos_pagos.sql'), 'utf8');
  assert.ok(index.includes("['agenda','crearcliente','ventas','resumen','miscom','miperfil']"));
  assert.ok(index.includes("crearcliente:()=>crud('clientes')"));
  assert.match(agenda, /if\(t==='barberos'&&esBarbero\)q=q\.eq\('id',S\.perfil\.barbero_id\)/);
  assert.ok(catalogos.includes("soloCrearCliente=k==='clientes'&&S.perfil.rol==='BARBERO'"));
  assert.ok(catalogos.includes('Ya existe un cliente con ese teléfono: '));
  assert.ok(ventas.includes('El cobro del servicio quedará pendiente para que caja o administración registre el pago.'));
  assert.ok(ventas.includes("const cobroPendienteBarbero=esBarbero&&tipo==='SERVICIOS'&&PG.length===0;"));
  assert.ok(sqlVentas.includes('ventas_barbero_insert'));
  assert.ok(sqlDetalles.includes("tipo_item = 'SERVICIO'"));
  assert.ok(sqlPagos.includes('pagos_admin_insert'));
});

test('la agenda maneja solo confirmada, atendida y cancelada; las citas nacen confirmadas y avisa cumpleaños', () => {
  const agenda = readFileSync(resolve(root, 'src/modules/agenda.js'), 'utf8');
  const notif = readFileSync(resolve(root, 'src/modules/notificaciones.js'), 'utf8');
  const sql = readFileSync(resolve(root, 'supabase/migrations/20261127000000_citas_confirmadas_por_defecto.sql'), 'utf8');
  assert.match(agenda, /const E=\['CONFIRMADA','ATENDIDA','CANCELADA'\]/);
  assert.match(agenda, /origen:'APP',estado:'CONFIRMADA'/);
  assert.match(sql, /alter column estado set default 'CONFIRMADA'/);
  assert.doesNotMatch(sql, /delete\s+from/i);
  assert.match(notif, /eq\('origen','PUBLICA'\)/);
  assert.match(notif, /En 2 días cumple años/);
  assert.match(notif, /fecha_nacimiento/);
});

test('Inicio muestra la tarjeta de próximos cumpleaños con WhatsApp y regalo', () => {
  const inicio = readFileSync(resolve(root, 'src/modules/inicio.js'), 'utf8');
  assert.match(inicio, /id="cumple-card"/);
  assert.match(inicio, /async function cumpleanos\(\)/);
  assert.match(inicio, /Próximos cumpleaños/);
  assert.match(inicio, /textoCumple\(S\.negocio/);
  assert.match(inicio, /wa\.me\//);
});

test('el cuadre de caja y la liquidación muestran el detalle de transferencias solo como información', () => {
  const finanzas = readFileSync(resolve(root, 'src/modules/finanzas.js'), 'utf8');
  assert.match(finanzas, /function bloqueTransferencias\(/);
  assert.match(finanzas, /<details class="transfer-info">/);
  assert.match(finanzas, /bloqueTransferencias\(ingresos,'Entran directo a la cuenta Nequi/);
  assert.match(finanzas, /bloqueTransferencias\(ingresos,'Solo informativo: ya están en la cuenta/);
  assert.match(finanzas, /id="liq-transf"/);
  assert.match(finanzas, /eq\('metodo_pago','TRANSFERENCIA'\)\.in\('venta_id'/);
  assert.doesNotMatch(finanzas.slice(finanzas.indexOf('function bloqueTransferencias('), finanzas.indexOf('function detallePagos(')), /\.(insert|update|upsert|delete|rpc)\(/);
});

test('módulo de cuentas, resumen del día del barbero y control de efectivo en caja', () => {
  const idx = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const fin = readFileSync(new URL('../src/modules/finanzas.js', import.meta.url), 'utf8');
  const mig = readFileSync(new URL('../supabase/migrations/20261129000000_cuentas_caja_clientes_barbero.sql', import.meta.url), 'utf8');
  assert.ok(idx.includes("['cuentas','Cuentas',1]") && idx.includes('crearModuloCuentas') && idx.includes('crearModuloResumen'));
  assert.ok(fin.includes("rpc('efectivo_en_caja')") && fin.includes('liq-caja') && fin.includes('liq-oficina') && fin.includes('liq-nequi'));
  assert.ok(mig.includes('efectivo_en_caja') && mig.includes('cambiar_porcentaje_barbero') && mig.includes('cliente_es_de_mi_barbero'));
});

test('las cuentas permiten retirar dinero con validación de saldo', () => {
  const c = readFileSync(new URL('../src/modules/cuentas.js', import.meta.url), 'utf8');
  const m = readFileSync(new URL('../supabase/migrations/20261129010000_retiro_dinero_cuenta.sql', import.meta.url), 'utf8');
  assert.ok(c.includes("rpc('retirar_dinero_cuenta'") && c.includes('Retirar dinero'));
  assert.ok(m.includes("'RETIRO'") && m.includes('efectivo_en_caja'));
});

test('reporte de ganancia, resumen interactivo y cliente de paso del barbero', () => {
  const g = readFileSync('src/modules/ganancia.js', 'utf8'), r = readFileSync('src/modules/resumen.js', 'utf8'), v = readFileSync('src/modules/ventas.js', 'utf8'), i = readFileSync('src/modules/inicio.js', 'utf8'), h = readFileSync('index.html', 'utf8');
  assert.ok(g.includes('Ganancia de la empresa') && g.includes('abrirDetalle'));
  assert.ok(h.includes("['ganancia','Ganancia',1]") && h.includes('crearModuloGanancia'));
  assert.ok(i.includes('ir-ganancia'));
  assert.ok(r.includes('abrirDetalle') && r.includes('Por cobrar'));
  assert.ok(v.includes('!f.cliente_id&&!cobroPendienteBarbero'));
});

test('flujo de caja: base en 0 editable, sale del efectivo de la oficina y el efectivo entra al cerrar', () => {
  const f = readFileSync(resolve(root, 'src/modules/finanzas.js'), 'utf8'), c = readFileSync(resolve(root, 'src/modules/cuentas.js'), 'utf8');
  const m = readFileSync(resolve(root, 'supabase/migrations/20261202000000_caja_base_sale_de_efectivo_oficina.sql'), 'utf8');
  assert.match(f, /id="si" type="number" min="0" step="1" value="0"/);
  assert.doesNotMatch(f, /Sugerido: lo que se contó/);
  assert.match(f, /rpc\('efectivo_oficina'\)/);
  assert.match(c, /efectivo_contado/);
  assert.match(c, /Base para abrir la caja/);
  assert.match(m, /efectivo_oficina/);
  assert.match(m, /BEFORE INSERT ON public\.cajas/);
});

test('panel gerencial nuevo: comparación, gráficas y lecturas automáticas', () => {
  const p = readFileSync(resolve(root, 'src/modules/panel.js'), 'utf8'), h = readFileSync(resolve(root, 'index.html'), 'utf8');
  assert.match(p, /Lo que dicen tus números/);
  assert.match(p, /Horas pico/);
  assert.match(p, /lineaSVG/);
  assert.match(h, /crearModuloPanel/);
  assert.match(h, /const inicio = \(\) => ADM\.includes/);
});

test('la app se adapta al dispositivo: clasificación, atributos y estilos por tipo de pantalla', async () => {
  const { clasificar } = await import('../src/shared/dispositivo.js');
  assert.deepEqual(clasificar(390, 844), { disp: 'movil', orient: 'vertical' });
  assert.deepEqual(clasificar(844, 390), { disp: 'tablet', orient: 'horizontal' });
  assert.equal(clasificar(768, 1024).disp, 'tablet');
  assert.equal(clasificar(1366, 768).disp, 'portatil');
  assert.equal(clasificar(1920, 1080).disp, 'escritorio');
  const h = readFileSync(resolve(root, 'index.html'), 'utf8');
  assert.match(h, /aplicarDispositivo\(\)/);
  assert.match(h, /html\[data-disp="escritorio"\]/);
  assert.match(h, /html\[data-touch="si"\]/);
});

test('liquidación parcial: pagos desde fuentes financieras identificadas', () => {
  const fin = readFileSync('src/modules/finanzas.js', 'utf8');
  const mig = readFileSync('supabase/migrations/20261203050000_liquidaciones_por_fuente.sql', 'utf8');
  assert.match(fin, /liquidar_barbero_con_fuentes/);
  assert.match(fin, /liq-caja/);
  assert.match(fin, /liq-oficina/);
  assert.match(fin, /liq-nequi/);
  assert.match(mig, /p_pago_caja numeric/);
  assert.match(mig, /p_pago_oficina numeric/);
  assert.match(mig, /p_pago_nequi numeric/);
});


test('recepción de pedidos permite pagar desde Caja, oficina o Nequi', () => {
  const pedidos = readFileSync(resolve(root, 'src/modules/pedidos.js'), 'utf8');
  const sql = readFileSync(resolve(root, 'supabase/migrations/20261203060000_pedidos_proveedores_fuente.sql'), 'utf8');
  assert.match(pedidos, /sr-source/);
  assert.match(pedidos, /Efectivo oficina/);
  assert.match(pedidos, /Nequi/);
  assert.match(pedidos, /p_caja_id:fuente==='CAJA'\?caja\.id:null/);
  assert.match(sql, /Solo se exige caja cuando el pago sale físicamente del cajón/);
  assert.match(sql, /registrar_compra_inventario/);
});

test('libro financiero: cada egreso identifica su cuenta y los traslados no son gastos', () => {
  const sql = readFileSync(resolve(root, 'supabase/migrations/20261203040000_libro_movimientos_financieros.sql'), 'utf8');
  const fuentes = readFileSync(resolve(root, 'supabase/migrations/20261203050000_liquidaciones_por_fuente.sql'), 'utf8');
  const cuentas = readFileSync(resolve(root, 'src/modules/cuentas.js'), 'utf8');
  const finanzas = readFileSync(resolve(root, 'src/modules/finanzas.js'), 'utf8');
  const ventas = readFileSync(resolve(root, 'src/modules/ventas.js'), 'utf8');
  const catalogos = readFileSync(resolve(root, 'src/config/catalogos.js'), 'utf8');
  const pedidosSql = readFileSync(resolve(root, 'supabase/migrations/20261203060000_pedidos_proveedores_fuente.sql'), 'utf8');
  assert.match(sql, /ADD COLUMN IF NOT EXISTS cuenta_id uuid REFERENCES public\.cuentas/);
  assert.match(sql, /saldo_cuenta_financiera/);
  assert.match(sql, /validar_origen_gasto/);
  assert.match(sql, /validar_origen_pago_compra/);
  assert.match(sql, /traslados_cuentas/);
  assert.match(sql, /proteger_saldo_inicial_cuenta/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.conciliaciones_cuentas/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.conciliar_cuenta/);
  assert.match(sql, /proteger_fuente_pago_venta/);
  assert.match(sql, /IF v_cuenta\.tipo='NEQUI' AND EXISTS/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.validar_origen_gasto/);
  for (const migration of [sql, fuentes, pedidosSql]) {
    assert.equal((migration.match(/\$\$/g) || []).length % 2, 0, 'SQL dollar quotes must be balanced');
    assert.doesNotMatch(migration, /AS \$(?!\$)/);
  }
  assert.match(fuentes, /liquidar_barbero_con_fuentes/);
  assert.match(fuentes, /registrar_anticipo_barbero_fuente/);
  assert.match(fuentes, /registrar_abono_liquidacion_barbero_fuente/);
  assert.match(cuentas, /trasladar_dinero_cuenta/);
  assert.match(cuentas, /Trasladar dinero a Nequi/);
  assert.match(cuentas, /p_cuenta_destino:destinoCuenta\.id/);
  assert.doesNotMatch(cuentas.slice(cuentas.indexOf('function formTraslado('), cuentas.indexOf('function formRetiro(')), /id="tr-d"/);
  assert.match(sql, /v_origen\.tipo<>'EFECTIVO' OR v_destino\.tipo<>'NEQUI'/);
  assert.match(sql, /Los traslados solo pueden salir de Efectivo oficina y entrar a Nequi/);
  assert.doesNotMatch(cuentas, /unicaDe/);
  assert.match(cuentas, /pendiente de conciliación histórica/);
  assert.match(cuentas, /data-conciliar/);
  assert.match(cuentas, /saldo_cuenta_financiera/);
  assert.match(finanzas, /liquidar_barbero_con_fuentes/);
  assert.match(finanzas, /registrar_anticipo_barbero_fuente/);
  assert.match(finanzas, /registrar_abono_liquidacion_barbero_fuente/);
  assert.match(ventas, /Transferencia · Nequi/);
  assert.doesNotMatch(ventas, /DAVIPLATA|TARJETA/);
  assert.match(catalogos, /cuentas:\{t:'Cuentas de recaudo',uno:'cuenta',w:\[\]/);
});


test('apertura y cierre de caja usan RPC transaccionales del backend', () => {
  const finanzas = readFileSync(resolve(root, 'src/modules/finanzas.js'), 'utf8');
  const sql = readFileSync(resolve(root, 'supabase/migrations/20261203070000_etapas_2_7_control_financiero.sql'), 'utf8');
  assert.match(finanzas, /sb\.rpc\('abrir_caja_transaccional'/);
  assert.match(finanzas, /sb\.rpc\('cerrar_caja_transaccional'/);
  assert.doesNotMatch(finanzas, /from\('cajas'\)\.insert\(/);
  assert.doesNotMatch(finanzas, /from\('cajas'\)\.update\(/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.abrir_caja_transaccional/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.cerrar_caja_transaccional/);
  assert.match(sql, /Los movimientos cambiaron mientras preparabas el cierre/);
});

test('ventas y abonos se registran con RPC y solo admiten efectivo o Nequi', () => {
  const ventas = readFileSync(resolve(root, 'src/modules/ventas.js'), 'utf8');
  const sql = readFileSync(resolve(root, 'supabase/migrations/20261203070000_etapas_2_7_control_financiero.sql'), 'utf8');
  assert.match(ventas, /sb\.rpc\(flexCita\?'registrar_venta_cita_flexible':'registrar_venta_transaccional'/);
  assert.match(ventas, /sb\.rpc\('registrar_abono_venta_transaccional'/);
  assert.doesNotMatch(ventas, /from\('detalle_ventas'\)\.insert\(/);
  assert.doesNotMatch(ventas, /from\('pagos'\)\.insert\(/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.registrar_venta_transaccional/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.registrar_abono_venta_transaccional/);
  assert.match(sql, /'EFECTIVO','TRANSFERENCIA','NEQUI'/);
  assert.match(sql, /DROP TRIGGER IF EXISTS trg_exigir_caja_venta ON public\.ventas/);
});


test('las anulaciones no borran los cobros del saldo financiero; el reembolso se registra aparte', () => {
  const cuentas = readFileSync(resolve(root, 'src/modules/cuentas.js'), 'utf8');
  const finanzas = readFileSync(resolve(root, 'src/modules/finanzas.js'), 'utf8');
  const sql = readFileSync(resolve(root, 'supabase/migrations/20261203070000_etapas_2_7_control_financiero.sql'), 'utf8');
  assert.ok(cuentas.includes('p.ventas?.conservar_ingreso_anulacion===true'));
  assert.ok(finanzas.includes('p.ventas?.conservar_ingreso_anulacion===true'));
  assert.match(sql, /Una anulación revierte inventario, no borra el dinero recibido/);
  assert.ok(sql.includes("(v2.estado_venta<>'ANULADA' OR v2.conservar_ingreso_anulacion IS TRUE)"));
  assert.ok(sql.includes("(v.estado_venta<>'ANULADA' OR v.conservar_ingreso_anulacion IS TRUE)"));
});


test('los reembolsos tienen categoría separada y no duplican la utilidad operativa', () => {
  const finanzas = readFileSync(resolve(root, 'src/modules/finanzas.js'), 'utf8');
  const inicio = readFileSync(resolve(root, 'src/modules/inicio.js'), 'utf8');
  const ganancia = readFileSync(resolve(root, 'src/modules/ganancia.js'), 'utf8');
  assert.match(finanzas, /DEVOLUCION_VENTA/);
  assert.match(inicio, /DEVOLUCION_VENTA/);
  assert.match(inicio, /'DEVOLUCION':'GASTO'/);
  assert.match(readFileSync(resolve(root, 'src/lib/ganancia-calculo.js'), 'utf8'), /'DEVOLUCION_VENTA'/);
  assert.match(ganancia, /calcularGanancia/);
});


test('las anulaciones nuevas conservan el recaudo; el histórico mantiene el tratamiento anterior', () => {
  const sql = readFileSync(resolve(root, 'supabase/migrations/20261203070000_etapas_2_7_control_financiero.sql'), 'utf8');
  const cuentas = readFileSync(resolve(root, 'src/modules/cuentas.js'), 'utf8');
  const finanzas = readFileSync(resolve(root, 'src/modules/finanzas.js'), 'utf8');
  const inicio = readFileSync(resolve(root, 'src/modules/inicio.js'), 'utf8');
  assert.match(sql, /conservar_ingreso_anulacion boolean NOT NULL DEFAULT false/);
  assert.match(sql, /conservar_ingreso_anulacion = TRUE/);
  assert.match(sql, /v2\.conservar_ingreso_anulacion IS TRUE/);
  assert.match(sql, /v\.conservar_ingreso_anulacion IS TRUE/);
  assert.match(cuentas, /conservar_ingreso_anulacion===true/);
  assert.match(finanzas, /conservar_ingreso_anulacion===true/);
  assert.match(inicio, /conservar_ingreso_anulacion===true/);
});


test('el indicador financiero de una anulación solo cambia desde la RPC protegida', () => {
  const sql = readFileSync(resolve(root, 'supabase/migrations/20261203070000_etapas_2_7_control_financiero.sql'), 'utf8');
  assert.match(sql, /proteger_flag_ingreso_anulacion/);
  assert.ok(sql.includes('GRANT EXECUTE ON FUNCTION public.proteger_flag_ingreso_anulacion() TO authenticated'));
  assert.match(sql, /current_setting\('app.allow_financial_annulment',true\)/);
  assert.match(sql, /set_config\('app.allow_financial_annulment','true',true\)/);
  assert.match(sql, /BEFORE UPDATE OF conservar_ingreso_anulacion ON public\.ventas/);
});


test('la migración financiera nueva usa delimitadores SQL balanceados', () => {
  const sql = readFileSync(resolve(root, 'supabase/migrations/20261203070000_etapas_2_7_control_financiero.sql'), 'utf8');
  assert.equal((sql.match(/\$\$/g) || []).length % 2, 0);
  assert.doesNotMatch(sql, /AS \$(?:\s*(?:DECLARE|BEGIN))/);
});


test('la definición de anular_venta queda cerrada antes de aplicar sus permisos', () => {
  const sql = readFileSync(resolve(root, 'supabase/migrations/20261203070000_etapas_2_7_control_financiero.sql'), 'utf8');
  assert.ok(sql.includes('$function$;\nREVOKE ALL ON FUNCTION public.anular_venta'));
});

test('corregir método de pago de una venta con historial', () => {
  const v = readFileSync('src/modules/ventas.js', 'utf8');
  const m = readFileSync('supabase/migrations/20261203210000_corregir_metodo_pago_venta.sql', 'utf8');
  assert.match(v, /corregir_metodo_pago_venta/);
  assert.match(v, /data-corregir-pago/);
  assert.match(m, /correcciones_pago_venta/);
  assert.match(m, /app\.corregir_pago/);
});

test('reabrir caja y corregir fuente de pago de liquidación', () => {
  const f = readFileSync('src/modules/finanzas.js', 'utf8');
  const m = readFileSync('supabase/migrations/20261203220000_reabrir_caja_y_corregir_fuente_liquidacion.sql', 'utf8');
  assert.match(f, /reabrir_caja/);
  assert.match(f, /corregir_fuente_pago_liquidacion/);
  assert.match(f, /data-cambiar-fuente/);
  assert.match(m, /reaperturas_caja/);
  assert.match(m, /correcciones_fuente_liquidacion/);
  assert.match(m, /app\.reabrir_caja/);
});

test('ganancia: retiros no son gasto y diciembre es la vista principal', () => {
  assert.match(readFileSync('src/lib/ganancia-calculo.js', 'utf8'), /'RETIRO'/);
  for (const f of ['src/modules/ganancia.js', 'src/modules/inicio.js']) {
    const t = readFileSync(f, 'utf8');
    assert.match(t, /calcularGanancia/);
    assert.doesNotMatch(t, /Últimos 30 días/);
  }
  assert.match(readFileSync('src/modules/ganancia.js', 'utf8'), /Archivo · mes anterior/);
});

test('panel gerencial: solo mes actual y retiros no son gasto', () => {
  const t = readFileSync('src/modules/panel.js', 'utf8');
  assert.match(t, /calcularGanancia/);
  assert.doesNotMatch(t, /30 días/);
});

test('dejar una venta como fiado revirtiendo el pago con historial', () => {
  const v = readFileSync('src/modules/ventas.js', 'utf8');
  const m = readFileSync('supabase/migrations/20261204150000_dejar_venta_como_fiado.sql', 'utf8');
  assert.match(v, /dejar_venta_como_fiado/);
  assert.match(m, /estado_pago='ANULADO'/);
  assert.match(m, /correcciones_pago_venta/);
});

test('La ganancia se calcula en un solo lugar y las pantallas lo usan', async () => {
  const { calcularGanancia, CATEGORIAS_NO_OPERATIVAS } = await import('../src/lib/ganancia-calculo.js');
  const r = calcularGanancia({
    ventas: [{ total_venta: 100000, descuento: 5000 }, { total_venta: 50000, descuento: 0 }],
    detalles: [
      { tipo_item: 'SERVICIO', cantidad: 1, costo_unitario: 0, comision_generada: 60000 },
      { tipo_item: 'PRODUCTO', cantidad: 2, costo_unitario: 4000, comision_generada: 0 }
    ],
    gastos: [
      { categoria_gasto: 'OPERATIVO', valor: 10000 },
      { categoria_gasto: 'INSUMOS', valor: 50000 },
      { categoria_gasto: 'RETIRO', valor: 173100 },
      { categoria_gasto: 'COMISIONES', valor: 99999 },
      { categoria_gasto: 'PRODUCTOS', valor: 99999 },
      { categoria_gasto: 'DEVOLUCION_VENTA', valor: 99999 }
    ],
    obsequios: [{ cantidad: 1, costo_unitario: 3000 }]
  });
  assert.equal(r.neto, 150000);
  assert.equal(r.costoProductos, 8000);
  assert.equal(r.costoObsequios, 3000);
  assert.equal(r.comisiones, 60000);
  assert.equal(r.totalGastosOperativos, 60000, 'solo OPERATIVO e INSUMOS son gasto operativo');
  assert.equal(r.retiros, 173100, 'el retiro se informa aparte y no resta ganancia');
  assert.equal(r.ganancia, 150000 - 8000 - 3000 - 60000 - 60000);
  assert.ok(CATEGORIAS_NO_OPERATIVAS.includes('RETIRO'));
  assert.deepEqual(calcularGanancia().ganancia, 0);
  for (const f of ['ganancia', 'panel', 'inicio']) {
    // en inicio.js solo cuenta la parte activa (la copia vieja tras el segundo `export` nunca se ejecuta)
    const src = readFileSync(resolve(root, `src/modules/${f}.js`), 'utf8').split('export function crearModuloInicio(')[0];
    assert.match(src, /calcularGanancia/, `${f}.js debe usar el cálculo único`);
    assert.doesNotMatch(src, /\['COMISIONES',\s*'PRODUCTOS',\s*'DEVOLUCION_VENTA',\s*'RETIRO'\]/, `${f}.js no debe repetir la lista de categorías`);
  }
  assert.match(readFileSync(resolve(root, 'sw.js'), 'utf8'), /src\/lib\/ganancia-calculo\.js/);
});

test('Existe la prueba de humo de ventas y se ejecuta con rollback', () => {
  const sql = readFileSync(resolve(root, 'supabase/tests/smoke_registrar_venta.sql'), 'utf8');
  assert.match(sql, /SMOKE_OK/);
  assert.match(sql, /registrar_venta_transaccional/);
  assert.match(sql, /raise exception 'SMOKE_OK/, 'debe terminar con excepción para revertir todo');
});

test('cumpleaños: próximos 30 días, año nuevo y 29 de febrero', async () => {
  const { proximosCumpleanos } = await import('../src/lib/cumpleanos.js');
  const r = proximosCumpleanos([
    { nombre: 'Hoy', fecha_nacimiento: '1990-12-04' },
    { nombre: 'Mañana', fecha_nacimiento: '1985-12-05' },
    { nombre: 'Año nuevo', fecha_nacimiento: '2000-01-02' },
    { nombre: 'Lejano', fecha_nacimiento: '1999-06-15' },
    { nombre: 'Sin fecha', fecha_nacimiento: null },
    { nombre: 'Bisiesto', fecha_nacimiento: '2000-02-29' }
  ], '2026-12-04', 30);
  assert.deepEqual(r.map(x => x.c.nombre), ['Hoy', 'Mañana', 'Año nuevo']);
  assert.deepEqual(r.map(x => x.dias), [0, 1, 29]);
  const b = proximosCumpleanos([{ nombre: 'B', fecha_nacimiento: '2000-02-29' }], '2027-02-20', 30);
  assert.equal(b[0].dias, 8, 'en año no bisiesto se celebra el 28 de febrero');
});

test('panel gerencial muestra cumpleaños y el mensaje de cita es solo informativo', () => {
  const panel = readFileSync(resolve(root, 'src/modules/panel.js'), 'utf8');
  assert.match(panel, /id="pn-cumple"/);
  assert.match(panel, /proximosCumpleanos/);
  const agenda = readFileSync(resolve(root, 'src/modules/agenda.js'), 'utf8');
  const wa = agenda.slice(agenda.indexOf('function wa('), agenda.indexOf('function wa(') + 1500);
  assert.doesNotMatch(wa, /cita\.html/, 'el mensaje de la cita no lleva enlace de confirmar/cambiar');
  assert.doesNotMatch(wa, /hazlo aquí|Confirma, cancela/);
  assert.match(readFileSync(resolve(root, 'sw.js'), 'utf8'), /src\/lib\/cumpleanos\.js/);
});

test('venta segura, liquidación desde caja por defecto y alerta de comisión en cero', () => {
  const fin = readFileSync(resolve(root, 'src/modules/finanzas.js'), 'utf8');
  assert.match(fin, /Por defecto se paga desde la Caja del turno/);
  assert.match(fin, /vas a pagar .* desde Efectivo oficina/);
  const panel = readFileSync(resolve(root, 'src/modules/panel.js'), 'utf8');
  assert.match(panel, /Comisión en \$0/);
});

test('panel solo Hoy y Personalizado; tarjeta de cumpleaños con foto; liquidación por transferencia visible', () => {
  const panel = readFileSync(resolve(root, 'src/modules/panel.js'), 'utf8');
  assert.match(panel, /const PER = \[\['hoy', 'Hoy'\], \['custom', 'Personalizado'\]\]/);
  assert.match(panel, /foto_url/);
  assert.match(panel, /compartirTarjetaCumple/);
  const inicio = readFileSync(resolve(root, 'src/modules/inicio.js'), 'utf8');
  assert.match(inicio, /compartirTarjetaCumple/);
  const tarjeta = readFileSync(resolve(root, 'src/lib/tarjeta-cumple.js'), 'utf8');
  assert.match(tarjeta, /Feliz/);
  assert.match(tarjeta, /navigator\.share/);
  assert.match(readFileSync(resolve(root, 'sw.js'), 'utf8'), /src\/lib\/tarjeta-cumple\.js/);
  assert.match(readFileSync(resolve(root, 'src/modules/finanzas.js'), 'utf8'), /Pago por transferencia \(desde Nequi\)/);
});

test('venta: producto sin inventario con valor escrito (sin descontar existencias)', () => {
  const v = readFileSync(resolve(root, 'src/modules/ventas.js'), 'utf8');
  assert.match(v, /Vender un producto sin inventario/);
  assert.match(v, /control_stock:false/, 'el producto se guarda con el control de existencias apagado');
  assert.match(v, /'id,nombre,precio_venta,costo_unitario,vendible,control_stock'/);
  assert.match(v, /esBarbero\|\|tipo==='SERVICIOS'\?''/, 'solo administración, y no en venta de solo servicios');
  const smoke = readFileSync(resolve(root, 'supabase/tests/smoke_registrar_venta.sql'), 'utf8');
  assert.match(smoke, /control_stock/);
  assert.match(smoke, /sin_inventario/);
});

test('la app avisa cuando hay una versión nueva', () => {
  const html = readFileSync(resolve(root, 'index.html'), 'utf8');
  assert.match(html, /controllerchange/);
  assert.match(html, /Hay una versión nueva de la app/);
  assert.match(html, /r\.update\(\)/);
});

test('producto: el control de existencias es visible desde el inicio y explica qué hace', () => {
  const p = readFileSync(resolve(root, 'src/modules/productos.js'), 'utf8');
  const form = p.slice(p.indexOf('async function productoForm'));
  const iDet = form.indexOf('<details class="mas-opciones"'), iCtl = form.indexOf('name="control_stock"');
  assert.ok(iCtl > 0 && iCtl < iDet, 'el control de existencias no debe estar dentro de «Más opciones»');
  assert.match(form, /Llevar la cuenta de cuántas unidades tengo/);
  assert.match(form, /id="ayuda-control"/);
  assert.match(form, /id="bloque-stock"/);
  assert.match(form, /nuevo&&f\.control_stock\?Number\(f\.stock_inicial/, 'sin control no se crean existencias iniciales');
});

test('modo caja central: interruptor por barbería, atenciones y bloqueo del barbero solo cuando está activo', () => {
  const sql = readFileSync(resolve(root, 'supabase/migrations/20261206200000_modo_caja_central_atenciones.sql'), 'utf8');
  assert.match(sql, /modo_caja_central boolean not null default false/, 'apagado por defecto: no cambia a las barberías existentes');
  assert.match(sql, /where slug = 'destino-barber'/);
  assert.doesNotMatch(sql, /slug\s*=\s*'dhbarber'/);
  assert.match(sql, /atenciones_una_en_curso_idx[\s\S]*where estado = 'EN_ATENCION'/);
  assert.match(sql, /revoke insert, update, delete on public\.atenciones from authenticated/);
  assert.match(sql, /modo_caja_central\)\s*then/, 'el trigger solo actúa si el interruptor está activo');
  for (const f of ['iniciar_atencion', 'terminar_atencion', 'cancelar_atencion', 'marcar_atencion_cobrada'])
    assert.match(sql, new RegExp('function public\\.' + f));
});

test('modo caja central: menú del barbero, caja abierta obligatoria y venta enlazada al turno', () => {
  const html = readFileSync(resolve(root, 'index.html'), 'utf8');
  const v = readFileSync(resolve(root, 'src/modules/ventas.js'), 'utf8');
  const t = readFileSync(resolve(root, 'src/modules/turnos.js'), 'utf8');
  assert.match(html, /\['agenda','crearcliente','misservicios','resumen','miscom','miperfil'\]/, 'el barbero ve su agenda, servicios, resumen, comisiones y perfil');
  assert.match(html, /\['agenda','crearcliente','ventas','resumen','miscom','miperfil'\]/, 'sin el interruptor el menú del barbero no cambia');
  assert.match(html, /OPERATIVAS_CAJA=\['turnos','ventas','agenda'\]/);
  assert.match(html, /estado_caja','ABIERTA'/);
  assert.match(html, /m\[0\]!=='turnos'\|\|cc/, 'Turnos no aparece en barberías sin el interruptor');
  assert.match(v, /marcar_atencion_cobrada/);
  assert.match(t, /iniciar_atencion/);
  assert.match(t, /terminar_atencion/);
  assert.match(t, /ausencias_barbero/);
  assert.match(t, /Servicio realizado/);
});

test('seguridad: cierre por inactividad de 15 minutos y crédito en el acceso', () => {
  const idx = readFileSync('index.html', 'utf8');
  const acc = readFileSync('src/modules/acceso.js', 'utf8');
  assert.match(idx, /INACTIVIDAD_MS=15\*60\*1000/);
  assert.match(idx, /cerrarPorInactividad/);
  assert.match(idx, /sb\.auth\.signOut\(\)/);
  assert.match(acc, /Desarrollado por <b>DHSoftwareData<\/b>/);
});

test('panel gerencial: muestra la ganancia por productos vendidos', () => {
  const p = readFileSync('src/modules/panel.js', 'utf8');
  assert.match(p, /Ganancia por productos vendidos/);
  assert.match(p, /prodTot/);
});

test('caja y reporte: separan servicios de productos y muestran la ganancia en productos', () => {
  const fin = readFileSync('src/modules/finanzas.js', 'utf8');
  const gan = readFileSync('src/modules/ganancia.js', 'utf8');
  assert.match(fin, /VENTAS DEL TURNO/);
  assert.match(fin, /Ganancia en productos/);
  assert.match(fin, /cash-vfilter/);
  assert.match(gan, /data-k="prod"/);
  assert.match(gan, /Costo de compra de los productos vendidos/);
});

test('reserva de cita del barbero y foto del cliente en la agenda', () => {
  const ag = readFileSync(new URL('../src/modules/agenda.js', import.meta.url), 'utf8');
  const ve = readFileSync(new URL('../src/modules/ventas.js', import.meta.url), 'utf8');
  assert.match(ag, /id="a6" type="file"/, 'la cita permite adjuntar la foto del cliente');
  assert.match(ag, /poner_foto_cliente/, 'la foto se guarda con la función segura');
  assert.match(ve, /c\.reserva_barbero/, 'el cobro suma la reserva solo si la cita la lleva');
});

test('turnos: servicio con tiempo de espera permite un segundo cliente', () => {
  const tn = readFileSync(new URL('../src/modules/turnos.js', import.meta.url), 'utf8');
  const cfg = readFileSync(new URL('../src/config/catalogos.js', import.meta.url), 'utf8');
  assert.match(cfg, /permite_paralelo/, 'el servicio tiene la casilla de tiempo de espera');
  assert.match(tn, /Asignar otro cliente/, 'se puede asignar otro cliente durante el tiempo de espera');
  assert.match(tn, /data-listo/, 'el barbero termina cada atención por separado');
});

test('cumpleaños: promoción por negocio y logo de Destino Barber', async () => {
  const { textoCumple } = await import('../src/lib/cumpleanos.js');
  assert.match(textoCumple(null, 'Dhbarber').mensaje('Ana'), /50% de descuento/, 'sin configuración se mantiene la promoción de siempre');
  const solo = textoCumple({ cumple_promocion: '' }, 'Destino Barber');
  assert.equal(solo.regalo, '', 'Destino solo felicita: la tarjeta no lleva regalo');
  assert.doesNotMatch(solo.mensaje('Ana'), /descuento|regalarte/, 'el mensaje de Destino no promete promociones');
  assert.ok(existsSync(new URL('../logo-destino-barber.png', import.meta.url)), 'el logo de Destino está en el sitio');
});

test('enlace personal de reservas por barbero', () => {
  const r = readFileSync(resolve(root, 'src/pages/reservar.js'), 'utf8');
  assert.match(r, /get\('b'\)/, 'la página lee el barbero del enlace');
  assert.match(r, /reservar_cita_publica_barbero/, 'reserva por el enlace personal usa la función del barbero');
  assert.match(r, /C\.barberos=\[barberoFijo\]/, 'con enlace personal solo existe ese barbero');
  assert.match(r, /sinBarbero/, 'si el barbero no recibe citas se avisa en vez de mostrar a otro');
  const lib = readFileSync(resolve(root, 'src/lib/enlace-barbero.js'), 'utf8');
  assert.match(lib, /&b=/, 'el enlace lleva el barbero');
  assert.match(readFileSync(resolve(root, 'src/modules/equipo.js'), 'utf8'), /Mi enlace de reservas/, 'el barbero ve su enlace en Mi perfil');
  assert.match(readFileSync(resolve(root, 'src/modules/catalogos.js'), 'utf8'), /lkb/, 'administración copia el enlace de cada barbero');
  assert.match(readFileSync(resolve(root, 'sw.js'), 'utf8'), /src\/lib\/enlace-barbero\.js/);
});

test('imagen de reservas para el estado de WhatsApp', () => {
  const t = readFileSync(resolve(root, 'src/lib/tarjeta-reserva.js'), 'utf8');
  assert.match(t, /1080/); assert.match(t, /1920/);
  assert.match(t, /SERVICIOS/, 'lista los servicios con precio');
  assert.match(t, /pierdes el valor de la reserva/, 'avisa la condición de la reserva');
  assert.match(readFileSync(resolve(root, 'src/lib/enlace-barbero.js'), 'utf8'), /lk-img/, 'botón para crear la imagen');
  assert.match(readFileSync(resolve(root, 'src/pages/reservar.js'), 'utf8'), /Reserva por adelantado/, 'la página de reservas muestra la condición');
  assert.match(readFileSync(resolve(root, 'sw.js'), 'utf8'), /src\/lib\/tarjeta-reserva\.js/);
});

test('el barbero confirma o rechaza las citas de su enlace', () => {
  const a = readFileSync(resolve(root, 'src/modules/agenda.js'), 'utf8');
  assert.match(a, /gestiona=admin\|\|\(S\.perfil\.rol==='BARBERO'/, 'el barbero gestiona sus propias citas');
  assert.match(a, /Esta cita espera tu confirmación/, 'el barbero ve la cita pendiente y puede confirmarla');
  assert.match(a, /if\(gestiona&&cf\)/); assert.match(a, /if\(gestiona&&rj\)/);
  const n = readFileSync(resolve(root, 'src/modules/notificaciones.js'), 'utf8');
  assert.match(n, /Cita por confirmar/, 'aviso de cita pendiente');
  assert.match(n, /c\.barbero_id===S\.perfil\.barbero_id/, 'el barbero solo recibe avisos de sus citas');
  assert.ok(existsSync(new URL('../supabase/migrations/20261214220000_barbero_confirma_citas_de_su_enlace.sql', import.meta.url)));
});

test('el enlace por barbero y la confirmación del barbero solo funcionan en negocios que lo tienen activado', () => {
  for (const f of ['src/modules/agenda.js', 'src/modules/equipo.js', 'src/modules/catalogos.js', 'src/modules/notificaciones.js', 'src/pages/reservar.js'])
    assert.match(readFileSync(resolve(root, f), 'utf8'), /enlace_barbero_activo/, f + ' respeta el interruptor por negocio');
  const m = readFileSync(resolve(root, 'supabase/migrations/20261214230000_enlace_barbero_solo_destino.sql'), 'utf8');
  assert.match(m, /enlace_barbero_activo boolean not null default false/, 'apagado por defecto');
  assert.match(m, /fe12118c-488b-4246-bf5c-e28070f71a77/, 'encendido solo para Destino');
});

test('traslados Efectivo↔Nequi en los dos sentidos solo en negocios con el interruptor', () => {
  const c = readFileSync(resolve(root, 'src/modules/cuentas.js'), 'utf8');
  assert.match(c, /traslados_dos_sentidos/, 'el botón doble depende del interruptor del negocio');
  assert.match(c, /Nequi → Efectivo/); assert.match(c, /Efectivo → Nequi/);
  assert.match(c, /cu-traslado">Trasladar dinero</, 'Dhbarber conserva su botón único');
  assert.match(c, /Pasar dinero de Nequi a Efectivo/);
  const m = readFileSync(resolve(root, 'supabase/migrations/20261215210000_traslados_nequi_a_efectivo_destino.sql'), 'utf8');
  assert.match(m, /traslados_dos_sentidos boolean not null default false/, 'apagado por defecto');
  assert.match(m, /fe12118c-488b-4246-bf5c-e28070f71a77/, 'encendido solo para Destino');
});

test('ventas: filtro de saldo pendiente para cobrar fiados desde el listado', () => {
  const v = readFileSync(resolve(root, 'src/modules/ventas.js'), 'utf8');
  assert.match(v, /filtro-pago-venta/, 'selector de estado de pago');
  assert.match(v, /gt\('saldo_pendiente',0\)\.neq\('estado_venta','ANULADA'\)/, 'trae todas las ventas con saldo, sin límite de fechas');
  assert.match(v, /Por cobrar: /, 'resumen de lo que debe cada cliente');
  assert.match(v, /abre la caja/, 'avisa cuando la caja está cerrada y no se puede cobrar');
  assert.match(v, /registrar_abono_venta_transaccional/, 'el cobro usa el mismo registro de abonos de siempre');
});

test('venta con crédito guiado: solo con el interruptor por barbería, sin textos de ayuda en pantalla', () => {
  const ventas = readFileSync(new URL('../src/modules/ventas.js', import.meta.url), 'utf8');
  const mig = readFileSync(new URL('../supabase/migrations/20261228170000_venta_credito_guiado_destino.sql', import.meta.url), 'utf8');
  assert.match(mig, /venta_credito_guiado boolean not null default false/);
  assert.match(mig, /fe12118c-488b-4246-bf5c-e28070f71a77/);
  assert.doesNotMatch(mig, /8bc917cd-8c50-49b0-a56d-eca06747d29d/);
  assert.match(ventas, /S\.negocio\?\.venta_credito_guiado/);
  assert.match(ventas, /ayuda=\(\)=>''/);
  assert.match(ventas, /marcarPago\(false\)/);
});

test('detalle de gastos en efectivo y anticipos: solo con el interruptor por barbería (Destino)', () => {
  const fin = readFileSync(new URL('../src/modules/finanzas.js', import.meta.url), 'utf8');
  const mig = readFileSync(new URL('../supabase/migrations/20261228220000_detalle_gastos_anticipos_destino.sql', import.meta.url), 'utf8');
  assert.match(mig, /detalle_gastos_anticipos boolean not null default false/);
  assert.match(mig, /fe12118c-488b-4246-bf5c-e28070f71a77/);
  assert.doesNotMatch(mig, /8bc917cd-8c50-49b0-a56d-eca06747d29d/, 'Dhbarber no se toca');
  assert.match(fin, /id="cash-gastos-ef"/);
  assert.match(fin, /Gastos en efectivo del turno/);
  assert.match(fin, /S\.negocio\?\.detalle_gastos_anticipos\?'<button type="button" class="btn sec" id="liq-ver-ant"/);
  assert.match(fin, /async function verAnticipos/);
  assert.match(fin, /id="cash-gastos-tr"/);
  assert.match(fin, /Gastos por transferencia de hoy/);
  assert.match(fin, /Efectivo – caja del turno/);
  assert.match(fin, /'Caja del turno'\)\+'<\/option>'/, 'Dhbarber conserva los nombres de siempre');
  assert.match(fin, /APLICACION_ANTICIPO/);
});

test('cuentas: Entradas y Salidas tocables solo con el interruptor por barbería (Destino)', () => {
  const c = readFileSync(new URL('../src/modules/cuentas.js', import.meta.url), 'utf8');
  assert.match(c, /const dinamico=!!S\.negocio\?\.detalle_gastos_anticipos/);
  assert.match(c, /data-ver=/);
  assert.match(c, /tipo\}\)/);
});

test('mis comisiones clara: tarjetas tocables que filtran servicios, reservas, anticipos y liquidado (solo con el interruptor)', () => {
  const fin = readFileSync(new URL('../src/modules/finanzas.js', import.meta.url), 'utf8');
  assert.match(fin, /async function misComisionesClara/);
  assert.match(fin, /S\.negocio\?\.detalle_gastos_anticipos&&S\.perfil\.barbero_id\)return misComisionesClara/);
  assert.match(fin, /data-f=/);
  assert.match(fin, /Reservas \(agenda\)/);
  assert.match(fin, /id="mc-d"/);
  assert.match(fin, /Últimos 7 días/);
});

test('liquidaciones: tarjeta del barbero separa servicios y reservas solo con el interruptor (Destino)', () => {
  const fin = readFileSync(new URL('../src/modules/finanzas.js', import.meta.url), 'utf8');
  assert.match(fin, /const sepa=!!S\.negocio\?\.detalle_gastos_anticipos/);
  assert.match(fin, /Servicios \(cortes\)/);
  assert.match(fin, /Reservas \(agenda\)/);
});
