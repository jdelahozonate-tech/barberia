// Turnos (barberías con modo_caja_central): caja asigna al cliente a un barbero libre, el barbero confirma
// "Servicio realizado" y caja cobra. También maneja el descanso del barbero (tabla ausencias_barbero).
export function crearModuloTurnos(deps) {
 const { $, dlg, sb, S, esc, hora, toast, traducir, nuevaVenta } = deps;
 let timer = null;
 const parar = () => { if (timer) { clearInterval(timer); timer = null; } };
 const vigilar = (vista, recargar) => {
  parar();
  timer = setInterval(() => {
   if (S.vista !== vista || !document.querySelector('#tn-raiz')) return parar();
   if (dlg.open) return;
   recargar(true);
  }, 20000);
 };
 const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
 const mins = ms => Math.round(ms / 60000);
 const diaLargo = d => new Date(d).toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short' });

 function estilos() {
  if (document.getElementById('tn-css')) return;
  const s = document.createElement('style');
  s.id = 'tn-css';
  s.textContent = `
  .tn{display:grid;gap:16px}
  .tn-top{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between}
  .tn-resumen{padding:14px 16px;border-radius:12px;background:#EEF6F0;border:1.5px solid #BBD9C3;font-weight:600}
  .tn-resumen.ocupado{background:#FFF6E5;border-color:#F0D59A}
  .tn-resumen.nadie{background:#F3F4F6;border-color:#D8DBE0}
  .tn-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px}
  .tn-card{border-radius:14px;border:1.5px solid var(--line,#dde2ea);background:#fff;padding:14px;display:grid;gap:8px;align-content:start}
  .tn-card.libre{border-color:#7FBF93}.tn-card.ocupado{border-color:#E3B25B}.tn-card.descanso{border-color:#C3C8D0;background:#F7F8FA}
  .tn-card h3{margin:0;font-size:1.05rem}
  .tn-est{font-size:.78rem;font-weight:700;letter-spacing:.03em;text-transform:uppercase}
  .tn-card.libre .tn-est{color:#1F7A44}.tn-card.ocupado .tn-est{color:#9A5B00}.tn-card.descanso .tn-est{color:#6B7280}
  .tn-sub{font-size:.88rem;color:#4b5563;margin:0}
  .tn-acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:4px}
  .tn-acts .btn{padding:9px 12px;font-size:.88rem}
  .tn-lista{display:grid;gap:8px}
  .tn-fila{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;padding:12px 14px;border:1.5px solid var(--line,#dde2ea);border-radius:12px;background:#fff}
  .tn-fila small{display:block;color:#6b7280}
  .tn-vacio{color:#6b7280;margin:0}
  .tn-lista{display:flex;flex-direction:column;gap:6px;max-height:210px;overflow:auto;margin:-4px 0 12px}
  .tn-lista button{text-align:left;padding:12px 14px;border:1px solid #d9e0ea;border-radius:10px;background:#fff;font-size:1rem;color:inherit}
  .tn-lista button:active{background:#edf3fb}
  .tn-grande{padding:22px;border-radius:16px;border:2px solid #E3B25B;background:#FFF9EE;display:grid;gap:10px}
  .tn-grande h3{margin:0;font-size:1.25rem}
  .tn-grande .btn{padding:16px;font-size:1.05rem}
  `;
  document.head.appendChild(s);
 }

 const abrir = html => { dlg.innerHTML = html; dlg.showModal(); };

 // ------------------------------------------------------------------ Caja / administración
 async function turnos(silencioso) {
  estilos();
  const main = $('#main'), neg = S.perfil.negocio_id, ahora = new Date(), dia = ahora.getDay();
  if (!silencioso) main.innerHTML = '<div id="tn-raiz"><p class="tn-vacio">Cargando turnos…</p></div>';
  const en90 = new Date(ahora.getTime() + 90 * 60000).toISOString();
  const [rb, ra, rau, rh, rc] = await Promise.all([
   sb.from('barberos').select('id,nombre').eq('negocio_id', neg).eq('estado', 'ACTIVO').order('nombre'),
   sb.from('atenciones').select('id,barbero_id,cliente_id,cliente_nombre,servicio_id,estado,inicio,fin_estimado,terminado_en,servicios(nombre,permite_paralelo)').eq('negocio_id', neg).in('estado', ['EN_ATENCION', 'REALIZADO']).order('inicio'),
   sb.from('ausencias_barbero').select('id,barbero_id,desde,hasta,motivo').eq('negocio_id', neg).gt('hasta', ahora.toISOString()).order('desde'),
   sb.from('horarios_barbero').select('barbero_id,dia_semana').eq('negocio_id', neg),
   sb.from('citas').select('barbero_id,inicio').eq('negocio_id', neg).in('estado', ['PENDIENTE', 'CONFIRMADA']).gte('inicio', ahora.toISOString()).lt('inicio', en90).order('inicio')
  ]);
  const fallo = [rb, ra, rau, rh, rc].find(r => r.error);
  if (fallo) return toast('No fue posible cargar los turnos: ' + traducir(fallo.error.message), true);
  const A = ra.data || [], AU = rau.data || [], HO = rh.data || [], C = rc.data || [];
  const nombreBarbero = id => (rb.data || []).find(b => b.id === id)?.nombre || 'Barbero';
  const B = (rb.data || []).map(b => {
   const ens = A.filter(a => a.barbero_id === b.id && a.estado === 'EN_ATENCION').sort((x, y) => new Date(x.fin_estimado) - new Date(y.fin_estimado)), en = ens[0];
   const puedeOtro = ens.length === 1 && !!en.servicios?.permite_paralelo;
   const aus = AU.find(x => x.barbero_id === b.id && new Date(x.desde) <= ahora);
   const H = HO.filter(h => h.barbero_id === b.id);
   const descansoSemanal = H.length > 0 && !H.some(h => h.dia_semana === dia);
   const est = en ? 'ocupado' : (aus || descansoSemanal) ? 'descanso' : 'libre';
   return { ...b, en, ens, puedeOtro, aus, descansoSemanal, est, cita: C.find(c => c.barbero_id === b.id), futuros: AU.filter(x => x.barbero_id === b.id && new Date(x.desde) > ahora) };
  });
  const libres = B.filter(b => b.est === 'libre'), ocupados = B.filter(b => b.est === 'ocupado').sort((x, y) => new Date(x.en.fin_estimado) - new Date(y.en.fin_estimado));
  let resumen;
  const conEspera = B.filter(b => b.puedeOtro);
  if (libres.length) resumen = `<div class="tn-resumen">Libres ahora: ${libres.map(b => esc(b.nombre)).join(', ')}</div>` + (conEspera.length ? `<div class="tn-resumen ocupado">Pueden recibir otro cliente mientras esperan: ${conEspera.map(b => esc(b.nombre)).join(', ')}</div>` : '');
  else if (conEspera.length) resumen = `<div class="tn-resumen ocupado">Nadie libre, pero pueden recibir otro cliente mientras esperan: ${conEspera.map(b => esc(b.nombre)).join(', ')}.</div>`;
  else if (ocupados.length) {
   const p = ocupados[0], falta = mins(new Date(p.en.fin_estimado) - ahora);
   resumen = `<div class="tn-resumen ocupado">Todos ocupados. El primero en liberarse es ${esc(p.nombre)} ${falta > 0 ? 'en ~' + falta + ' min (' + esc(hora(p.en.fin_estimado)) + ')' : 'en cualquier momento'}.</div>`;
  } else resumen = '<div class="tn-resumen nadie">Hoy no hay barberos disponibles.</div>';

  const tarjeta = b => {
   let cuerpo = '', acts = '';
   if (b.est === 'libre') {
    cuerpo = '<p class="tn-sub">Disponible para atender.</p>' + (b.cita ? `<p class="tn-sub">Tiene cita a las ${esc(hora(b.cita.inicio))}</p>` : '');
    acts = `<button class="btn" data-asig="${b.id}">Asignar cliente</button><button class="btn sec" data-desc="${b.id}">Descanso</button>`;
   } else if (b.est === 'ocupado') {
    const lineaAt = a => { const falta = mins(new Date(a.fin_estimado) - ahora), pasado = falta < 0; return `<p class="tn-sub"><b>${esc(a.cliente_nombre || 'Cliente de paso')}</b> · ${esc(a.servicios?.nombre || 'Servicio')}</p><p class="tn-sub">Desde ${esc(hora(a.inicio))} · ${pasado ? 'se pasó ' + (-falta) + ' min del estimado' : 'termina ~' + esc(hora(a.fin_estimado)) + ' (en ' + falta + ' min)'}</p>`; };
    cuerpo = b.ens.map(lineaAt).join('<hr style="border:0;border-top:1px solid #E3E8EE;margin:8px 0">') + (b.puedeOtro ? '<p class="tn-sub">Servicio con tiempo de espera: puede atender a otro cliente.</p>' : '');
    acts = (b.puedeOtro ? `<button class="btn" data-asig="${b.id}">Asignar otro cliente</button>` : '') + b.ens.map(a => { const n = b.ens.length > 1 ? ' (' + esc((a.cliente_nombre || 'cliente').split(' ')[0]) + ')' : ''; return `<button class="btn sec" data-term="${a.id}">Marcar terminado${n}</button><button class="btn sec" data-canc="${a.id}">Cancelar${n}</button>`; }).join('');
   } else {
    cuerpo = b.aus ? `<p class="tn-sub">Descanso hasta ${esc(diaLargo(b.aus.hasta))} ${esc(hora(b.aus.hasta))}${b.aus.motivo ? ' · ' + esc(b.aus.motivo) : ''}</p>` : '<p class="tn-sub">Hoy es su día de descanso según su horario.</p>';
    acts = b.aus ? `<button class="btn sec" data-volver="${b.aus.id}">Volver a disponible</button>` : '';
   }
   const fut = b.futuros.map(x => `<p class="tn-sub">Descanso programado: ${esc(diaLargo(x.desde))} <button class="link" data-quitar="${x.id}">Quitar</button></p>`).join('');
   return `<article class="tn-card ${b.est}"><div class="tn-est">${b.est === 'libre' ? 'Libre' : b.est === 'ocupado' ? 'Atendiendo' : 'Descanso'}</div><h3>${esc(b.nombre)}</h3>${cuerpo}${fut}<div class="tn-acts">${acts}</div></article>`;
  };
  const porCobrar = A.filter(a => a.estado === 'REALIZADO');
  main.innerHTML = `<section class="tn" id="tn-raiz"><div class="tn-top"><h2 style="margin:0">Turnos</h2><button class="btn sec" id="tn-prog">Programar descanso</button></div>${resumen}
   <div class="tn-grid">${B.length ? B.map(tarjeta).join('') : '<p class="tn-vacio">Aún no hay barberos activos. Créalos en Barberos.</p>'}</div>
   <div><h3>Por cobrar (${porCobrar.length})</h3><div class="tn-lista">${porCobrar.length ? porCobrar.map(a => `<div class="tn-fila"><span><b>${esc(a.cliente_nombre || 'Cliente de paso')}</b><small>${esc(a.servicios?.nombre || 'Servicio')} · ${esc(nombreBarbero(a.barbero_id))} · terminó ${a.terminado_en ? esc(hora(a.terminado_en)) : ''}</small></span><span class="tn-acts"><button class="btn" data-cobrar="${a.id}">Cobrar</button><button class="btn sec" data-canc="${a.id}">Cancelar</button></span></div>`).join('') : '<p class="tn-vacio">Cuando un barbero confirme un servicio realizado aparecerá aquí para cobrar.</p>'}</div></div></section>`;

  const porId = id => A.find(a => a.id === id);
  const refrescar = () => turnos();
  document.querySelectorAll('#tn-raiz [data-asig]').forEach(e => e.onclick = () => asignar(B.find(b => b.id === e.dataset.asig), refrescar));
  document.querySelectorAll('#tn-raiz [data-term]').forEach(e => e.onclick = async () => {
   const { error } = await sb.rpc('terminar_atencion', { p_id: e.dataset.term });
   if (error) return toast(traducir(error.message), true);
   toast('Servicio marcado como realizado'); refrescar();
  });
  document.querySelectorAll('#tn-raiz [data-canc]').forEach(e => e.onclick = async () => {
   if (!confirm('¿Cancelar esta atención? No se registra ninguna venta.')) return;
   const { error } = await sb.rpc('cancelar_atencion', { p_id: e.dataset.canc });
   if (error) return toast(traducir(error.message), true);
   toast('Atención cancelada'); refrescar();
  });
  document.querySelectorAll('#tn-raiz [data-cobrar]').forEach(e => e.onclick = () => {
   const a = porId(e.dataset.cobrar); if (!a) return;
   nuevaVenta({ cliente_id: a.cliente_id, barbero_id: a.barbero_id, servicio_id: a.servicio_id, atencion_id: a.id, alCobrar: refrescar }, 'SERVICIOS');
  });
  document.querySelectorAll('#tn-raiz [data-desc]').forEach(e => e.onclick = () => descanso(B, e.dataset.desc, refrescar));
  $('#tn-prog').onclick = () => descanso(B, null, refrescar);
  document.querySelectorAll('#tn-raiz [data-volver]').forEach(e => e.onclick = async () => {
   const { error } = await sb.from('ausencias_barbero').update({ hasta: new Date().toISOString() }).eq('id', e.dataset.volver).eq('negocio_id', neg);
   if (error) return toast(traducir(error.message), true);
   toast('Barbero disponible de nuevo'); refrescar();
  });
  document.querySelectorAll('#tn-raiz [data-quitar]').forEach(e => e.onclick = async () => {
   if (!confirm('¿Quitar este descanso programado?')) return;
   const { error } = await sb.from('ausencias_barbero').delete().eq('id', e.dataset.quitar).eq('negocio_id', neg);
   if (error) return toast(traducir(error.message), true);
   toast('Descanso quitado'); refrescar();
  });
  vigilar('turnos', turnos);
 }

 async function asignar(b, listo) {
  if (!b) return;
  const neg = S.perfil.negocio_id;
  const [rc, rs] = await Promise.all([
   sb.from('clientes').select('id,nombre').eq('negocio_id', neg).eq('estado', 'ACTIVO').order('nombre'),
   sb.from('servicios').select('id,nombre,duracion_minutos').eq('negocio_id', neg).eq('estado', 'ACTIVO').order('nombre')
  ]);
  if (rc.error || rs.error) return toast(traducir((rc.error || rs.error).message), true);
  if (!(rs.data || []).length) return toast('Primero crea los servicios en Servicios.', true);
  const clientes = rc.data || [];
  abrir(`<form id="df"><h2>Asignar a ${esc(b.nombre)}</h2>
   <label>Cliente<input name="cliente" id="tn-cli" placeholder="Busca el cliente o escribe un nombre (vacío si es de paso)" autocomplete="off"></label>
   <div id="tn-lista" class="tn-lista" role="listbox" aria-label="Clientes"></div>
   <label>Servicio<select name="servicio" required>${rs.data.map(s => `<option value="${s.id}">${esc(s.nombre)}${s.duracion_minutos ? ' · ' + s.duracion_minutos + ' min' : ''}</option>`).join('')}</select></label>
   <div class="acts"><button type="button" class="btn sec" id="cx">Cancelar</button><button class="btn">Empezar atención</button></div></form>`);
  $('#cx').onclick = () => dlg.close();
  const entrada = $('#tn-cli'), lista = $('#tn-lista');
  const pintarLista = () => {
   const q = entrada.value.trim().toLowerCase();
   const L = clientes.filter(c => !q || c.nombre.toLowerCase().includes(q)).slice(0, 8);
   if (!clientes.length) { lista.innerHTML = '<p class="tn-vacio">Aún no hay clientes registrados. Escribe el nombre y se atiende como cliente de paso.</p>'; return; }
   lista.innerHTML = L.length ? L.map(c => `<button type="button" role="option" data-id="${c.id}">${esc(c.nombre)}</button>`).join('') : '<p class="tn-vacio">Sin coincidencias: se registrará como cliente de paso con ese nombre.</p>';
   lista.querySelectorAll('button').forEach(bt => bt.onclick = () => { entrada.value = clientes.find(c => c.id === bt.dataset.id).nombre; pintarLista(); });
  };
  entrada.oninput = pintarLista; pintarLista();
  let guardando = false;
  $('#df').onsubmit = async e => {
   e.preventDefault(); if (guardando) return; guardando = true;
   const f = new FormData(e.target), texto = String(f.get('cliente') || '').trim();
   const c = clientes.find(x => x.nombre.toLowerCase() === texto.toLowerCase());
   const { error } = await sb.rpc('iniciar_atencion', { p_barbero: b.id, p_servicio: f.get('servicio'), p_cliente: c ? c.id : null, p_cliente_nombre: c ? null : (texto || null) });
   if (error) { guardando = false; return toast(traducir(error.message), true); }
   dlg.close(); toast('Atención iniciada con ' + b.nombre); listo();
  };
 }

 function descanso(B, barberoId, listo) {
  const hoy = iso(new Date());
  abrir(`<form id="df"><h2>Día de descanso</h2><p class="mute">El barbero no podrá recibir turnos ni citas ese día.</p>
   <label>Barbero<select name="b" required>${B.map(b => `<option value="${b.id}"${b.id === barberoId ? ' selected' : ''}>${esc(b.nombre)}</option>`).join('')}</select></label>
   <label>Fecha<input type="date" name="f" value="${hoy}" min="${hoy}" required></label>
   <label>Motivo (opcional)<input name="m" maxlength="80" placeholder="Descanso semanal"></label>
   <div class="acts"><button type="button" class="btn sec" id="cx">Cancelar</button><button class="btn">Guardar descanso</button></div></form>`);
  $('#cx').onclick = () => dlg.close();
  let guardando = false;
  $('#df').onsubmit = async e => {
   e.preventDefault(); if (guardando) return; guardando = true;
   const f = new FormData(e.target), [y, m, d] = String(f.get('f')).split('-').map(Number);
   const barbero = B.find(x => x.id === f.get('b'));
   if (f.get('f') === iso(new Date()) && barbero?.en) { guardando = false; return toast('Este barbero está atendiendo ahora. Termina o cancela la atención primero.', true); }
   const { error } = await sb.from('ausencias_barbero').insert({
    negocio_id: S.perfil.negocio_id, barbero_id: f.get('b'),
    desde: new Date(y, m - 1, d, 0, 0, 0).toISOString(), hasta: new Date(y, m - 1, d + 1, 0, 0, 0).toISOString(),
    motivo: String(f.get('m') || '').trim() || 'Descanso'
   });
   if (error) { guardando = false; return toast(traducir(error.message), true); }
   dlg.close(); toast('Descanso guardado'); listo();
  };
 }

 // ------------------------------------------------------------------ Barbero
 async function misServicios(silencioso) {
  estilos();
  const main = $('#main'), bid = S.perfil.barbero_id;
  if (!bid) return main.innerHTML = '<div class="head"><h2>Mis servicios</h2></div><p class="tn-vacio">Tu usuario no está vinculado a un barbero. Pide a la administración que lo vincule.</p>';
  if (!silencioso) main.innerHTML = '<div id="tn-raiz"><p class="tn-vacio">Cargando…</p></div>';
  const ini = new Date(); ini.setHours(0, 0, 0, 0);
  const { data, error } = await sb.from('atenciones').select('id,cliente_nombre,estado,inicio,fin_estimado,terminado_en,servicios(nombre)')
   .eq('negocio_id', S.perfil.negocio_id).eq('barbero_id', bid).gte('inicio', ini.toISOString()).order('inicio', { ascending: false });
  if (error) return toast('No fue posible cargar tus servicios: ' + traducir(error.message), true);
  const L = data || [], ens = L.filter(a => a.estado === 'EN_ATENCION').reverse(), pend = L.filter(a => a.estado === 'REALIZADO'), cobr = L.filter(a => a.estado === 'COBRADO');
  const fila = a => `<div class="tn-fila"><span><b>${esc(a.cliente_nombre || 'Cliente de paso')}</b><small>${esc(a.servicios?.nombre || 'Servicio')} · ${esc(hora(a.inicio))}</small></span></div>`;
  main.innerHTML = `<section class="tn" id="tn-raiz"><h2 style="margin:0">Mis servicios de hoy</h2>
   ${ens.length ? ens.map(en => `<div class="tn-grande"><div class="tn-est" style="color:#9A5B00">Atendiendo ahora</div><h3>${esc(en.cliente_nombre || 'Cliente de paso')}</h3><p class="tn-sub">${esc(en.servicios?.nombre || 'Servicio')} · desde ${esc(hora(en.inicio))}</p><button class="btn" data-listo="${en.id}">✔ Servicio realizado</button></div>`).join('') : '<div class="tn-resumen nadie">No tienes un cliente asignado. Cuando caja te asigne uno, aparecerá aquí.</div>'}
   <div><h3>Pendientes de pago en caja (${pend.length})</h3><div class="tn-lista">${pend.length ? pend.map(fila).join('') : '<p class="tn-vacio">Ninguno.</p>'}</div></div>
   <div><h3>Cobrados hoy (${cobr.length})</h3><div class="tn-lista">${cobr.length ? cobr.map(fila).join('') : '<p class="tn-vacio">Aún no hay servicios cobrados.</p>'}</div></div></section>`;
  document.querySelectorAll('#tn-raiz [data-listo]').forEach(b => b.onclick = async () => {
   b.disabled = true;
   const { error: e2 } = await sb.rpc('terminar_atencion', { p_id: b.dataset.listo });
   if (e2) { b.disabled = false; return toast(traducir(e2.message), true); }
   toast('Listo, el cliente pasa a caja a pagar'); misServicios();
  });
  vigilar('misservicios', misServicios);
 }

 return { turnos, misServicios };
}
