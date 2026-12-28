import { coincideInicio } from '../lib/buscar-cliente.js';
// Módulo de ventas, detalle y registro de pagos.
export function crearModuloVentas(deps) {
 const { $, dlg, sb, S, esc, dinero, hora, bonito, traducir, toast, ADM, mio } = deps;
function fechaEnZona(d=new Date()){
 const zona=S.negocio?.zona_horaria||'America/Bogota';
 const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:zona,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d).map(x=>[x.type,x.value]));
 return p.year+'-'+p.month+'-'+p.day;
}
function sumarFecha(fecha,dias){
 const [y,m,d]=fecha.split('-').map(Number),x=new Date(Date.UTC(y,m-1,d+dias));
 return x.getUTCFullYear()+'-'+String(x.getUTCMonth()+1).padStart(2,'0')+'-'+String(x.getUTCDate()).padStart(2,'0');
}
function instanteZona(local){
 const [y,m,d,h,mi]=local.match(/\d+/g).map(Number),zona=S.negocio?.zona_horaria||'America/Bogota';
 let ms=Date.UTC(y,m-1,d,h,mi);
 for(let n=0;n<3;n++){
  const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:zona,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(ms)).map(x=>[x.type,x.value]));
  const real=Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute),diff=Date.UTC(y,m-1,d,h,mi)-real;
  if(!diff)break;ms+=diff;
 }
 return new Date(ms).toISOString();
}
function rangoVentas(filtro,desde,hasta){
 const hoy=fechaEnZona(),mes=hoy.slice(0,7);
 let a=hoy,b=sumarFecha(hoy,1);
 if(filtro==='SEMANA'){
  const dia=new Date(hoy+'T12:00:00Z').getUTCDay();
  a=sumarFecha(hoy,-((dia+6)%7));b=sumarFecha(a,7);
 }else if(filtro==='MES'){
  a=mes+'-01';const [y,m]=mes.split('-').map(Number);b=new Date(Date.UTC(y,m,1)).toISOString().slice(0,10);
 }else if(filtro==='PERSONALIZADO'){
  a=desde||hoy;b=sumarFecha(hasta||desde||hoy,1);
 }
 return {desde:instanteZona(a+'T00:00'),hasta:instanteZona(b+'T00:00'),a,b};
}
async function ventas(){
 const esBarbero=S.perfil.rol==='BARBERO';
 const filtro=S.filtroVentas||'HOY',desde=S.ventasDesde||fechaEnZona(),hasta=S.ventasHasta||desde;
 const rango=rangoVentas(filtro,desde,hasta),soloSaldo=S.filtroPagoVenta==='SALDO';
 let consultaVentas=sb.from('ventas').select('*,clientes(nombre,telefono,foto_url),barberos(nombre),pagos(metodo_pago,estado_pago,cuentas(nombre))').eq('negocio_id',S.perfil.negocio_id);
 // Con saldo pendiente se muestran todas las fechas, para cobrar sin buscar venta por venta.
 consultaVentas=soloSaldo?consultaVentas.gt('saldo_pendiente',0).neq('estado_venta','ANULADA').order('fecha_hora',{ascending:true}).limit(500):consultaVentas.gte('fecha_hora',rango.desde).lt('fecha_hora',rango.hasta).order('fecha_hora',{ascending:false}).limit(500);
 const[{data,error},{data:citas,error:errorCitas}]=await Promise.all([
  mio(consultaVentas),
  mio(sb.from('citas').select('id,cliente_id,barbero_id,servicio_id,reserva_barbero,inicio,fin,estado,clientes(nombre),barberos(nombre),servicios(nombre,precio)').eq('negocio_id',S.perfil.negocio_id).in('estado',['PENDIENTE','CONFIRMADA','ATENDIDA']).order('inicio',{ascending:false}).limit(100))
 ]);
 if(error)return toast(traducir(error.message),true);
 if(errorCitas)return toast(traducir(errorCitas.message),true);
 const ids=(citas||[]).map(c=>c.id),cobradas=new Set();
 if(ids.length){
  const{data:rel,error:errorRel}=await sb.from('ventas').select('cita_id,estado_venta').eq('negocio_id',S.perfil.negocio_id).neq('estado_venta','ANULADA').in('cita_id',ids);
  if(errorRel)return toast(traducir(errorRel.message),true);
  (rel||[]).forEach(x=>cobradas.add(x.cita_id));
 }
 // Una cita pasa a cobro cuando se marca Atendida (o cuando ya pasó su hora de fin). Confirmada no se cobra.
 const pendientes=(citas||[]).filter(c=>!cobradas.has(c.id)&&(c.estado==='ATENDIDA'||new Date(c.fin)<=new Date()));
 let precioReserva=0;if(pendientes.some(c=>c.reserva_barbero)){try{const{data:fs}=await sb.from('servicios').select('precio').eq('negocio_id',S.perfil.negocio_id).eq('categoria','CITA').eq('estado','ACTIVO').limit(1);precioReserva=Number(fs?.[0]?.precio||0)}catch{}}
 const ventaIds=(data||[]).map(v=>v.id),detallesPorVenta={};
 if(ventaIds.length){
  const{data:detalles,error:errorDetalles}=await sb.from('detalle_ventas').select('venta_id,descripcion,cantidad,tipo_item,subtotal').eq('negocio_id',S.perfil.negocio_id).in('venta_id',ventaIds);
  if(errorDetalles)return toast(traducir(errorDetalles.message),true);
  (detalles||[]).forEach(x=>(detallesPorVenta[x.venta_id]??=[]).push(x));
 }
 const tipoVenta=v=>{
  const tipos=new Set((detallesPorVenta[v.id]||[]).map(x=>String(x.tipo_item||'').toUpperCase()));
  const p=tipos.has('PRODUCTO'),s=tipos.has('SERVICIO')||tipos.has('SERVICIOS');
  return p&&s?'MIXTA':p?'PRODUCTOS':s?'SERVICIOS':'OTRA';
 };
 const tipoFiltro=S.filtroTipoVenta||'TODOS';
 const verAnuladas=S.verVentasAnuladas===true,SOLO=esBarbero&&!!S.negocio?.barbero_resumen_solo_servicios,ratioV=v=>{const L=detallesPorVenta[v.id]||[],t=Number(v.total_venta)||0,sv=L.filter(x=>x.tipo_item==='SERVICIO').reduce((a,x)=>a+Number(x.subtotal||0),0);return t>0?Math.min(1,sv/t):1},valServ=v=>SOLO?Number(v.total_venta)*ratioV(v):Number(v.total_venta),
 ventasFiltradas=(data||[]).filter(v=>(tipoFiltro==='TODOS'||tipoVenta(v)===tipoFiltro)&&(verAnuladas||v.estado_venta!=='ANULADA')&&(!SOLO||(detallesPorVenta[v.id]||[]).some(x=>x.tipo_item==='SERVICIO')));
async function regalarProducto(){
  const[rp,rs]=await Promise.all([sb.from('productos').select('id,nombre,vendible').eq('negocio_id',S.perfil.negocio_id).eq('estado','ACTIVO').eq('control_stock',true).order('nombre'),sb.from('stock_actual').select('producto_id,existencias').eq('negocio_id',S.perfil.negocio_id)]);
  if(rp.error||rs.error)return toast(traducir((rp.error||rs.error).message),true);
  const st=new Map((rs.data||[]).map(x=>[x.producto_id,Number(x.existencias||0)])),L=(rp.data||[]).filter(p=>(st.get(p.id)||0)>0).sort((a,b)=>Number(a.vendible)-Number(b.vendible)||a.nombre.localeCompare(b.nombre));
  if(!L.length)return toast('No hay productos con existencias para regalar.',true);
  dlg.innerHTML='<form id="rg-form"><h2>🎁 Regalar producto</h2><p class="mute">Registra una cortesía para un cliente. Resta del inventario y su costo se descuenta de la utilidad. No crea una venta ni mueve dinero.</p><label>Producto</label><select id="rg-p">'+L.map(p=>'<option value="'+p.id+'">'+esc(p.nombre)+' · Disponibles: '+st.get(p.id)+'</option>').join('')+'</select><label>Cantidad</label><input id="rg-c" type="number" min="1" step="1" value="1" required><label>Cliente (opcional)</label><input id="rg-n" maxlength="80" placeholder="A quién se le regaló"><div class="acts"><button type="button" class="btn sec" id="rg-x">Cancelar</button><button class="btn" id="rg-ok">Registrar regalo</button></div></form>';
  dlg.showModal();$('#rg-x').onclick=()=>dlg.close();
  $('#rg-form').onsubmit=async e=>{e.preventDefault();const b=$('#rg-ok');if(b.disabled)return;const n=Number($('#rg-c').value);if(!Number.isFinite(n)||n<=0)return toast('Indica una cantidad válida.',true);
   b.disabled=true;const cli=$('#rg-n').value.trim(),{data,error}=await sb.rpc('registrar_obsequio',{p_producto_id:$('#rg-p').value,p_cantidad:n,p_motivo:'Cortesía a cliente'+(cli?' · '+cli:'')});
   if(error){b.disabled=false;return toast(traducir(error.message),true)}
   dlg.close();toast('Regalo registrado. Quedan '+Number(data?.existencias_nuevas??0)+' disponibles.')};
 }
 const metodosPago=v=>{const L=[...new Set((v.pagos||[]).filter(x=>x.estado_pago==='REGISTRADO').map(x=>x.metodo_pago==='EFECTIVO'?'Efectivo':x.metodo_pago==='TRANSFERENCIA'?(x.cuentas?.nombre||'Transferencia'):bonito(x.metodo_pago)))];return L.length?' · Pago: '+esc(L.join(' + ')):''};
 const etiquetasTipo={PRODUCTOS:'Productos',SERVICIOS:'Servicios',MIXTA:'Mixta',OTRA:'Sin clasificar'};
 const coloresTipo={PRODUCTOS:'background:#e8f5ec;color:#176b36;border:1px solid #b9e1c5',SERVICIOS:'background:#eaf1ff;color:#2454a6;border:1px solid #c5d6fb',MIXTA:'background:#fff3df;color:#8a5200;border:1px solid #f0d4a3',OTRA:'background:#f1f2f4;color:#555;border:1px solid #ddd'};
 const activa=k=>filtro===k?'':'sec';
 let resumenSaldos='';
 if(soloSaldo){
  const porCliente=new Map();
  ventasFiltradas.forEach(v=>{const k=v.cliente_id||'paso',g=porCliente.get(k)||{nombre:v.clientes?.nombre||'Cliente de paso',telefono:v.clientes?.telefono||'',n:0,total:0};g.n++;g.total+=Number(v.saldo_pendiente)||0;porCliente.set(k,g)});
  const grupos=[...porCliente.values()].sort((a,b)=>b.total-a.total),granTotal=grupos.reduce((t,g)=>t+g.total,0);
  resumenSaldos=`<section class="card"><h3>Por cobrar: ${dinero(granTotal)}</h3><p class="mute">${grupos.length} cliente${grupos.length===1?'':'s'} con saldo pendiente. Toca una venta de la lista para registrar el pago.</p>${grupos.map(g=>`<div class="row" style="cursor:default"><span><strong>${esc(g.nombre)}</strong><br><small>${g.n} venta${g.n===1?'':'s'}${g.telefono?' · '+esc(g.telefono):''}</small></span><strong>${dinero(g.total)}</strong></div>`).join('')}</section>`;
 }
 $('#main').innerHTML=`<div class="head"><h2>${esBarbero?'Cobros de servicios':'Ventas'}</h2><span style="display:flex;gap:8px;flex-wrap:wrap">${esBarbero?'':'<button class="btn '+(soloSaldo?'':'sec')+'" id="btn-deben" aria-pressed="'+(soloSaldo?'true':'false')+'">'+(soloSaldo?'✓ Mostrando créditos':'💸 Créditos')+'</button>'}${S.negocio?.regalar_producto_en_ventas?'<button class="btn sec" id="btn-regalo">🎁 Regalar producto</button>':''}<button class="btn" id="nv">${esBarbero?'Registrar servicio':'Nueva venta'}</button></span></div>
 ${esBarbero?'':'<div class="product-tabs"><button class="btn sec" id="vp">Venta de productos</button><button class="btn sec" id="vs">Venta de servicios</button><button class="btn sec" id="vm">Venta mixta</button></div>'}
 <section><h3>Filtros</h3><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;align-items:end;max-width:680px">
 <label for="filtro-periodo" style="display:grid;gap:5px">Período
 <select id="filtro-periodo"${soloSaldo?' disabled title="Con saldo pendiente se muestran todas las fechas"':''} style="width:100%;min-width:0;padding:10px;border:1px solid var(--borde,#ccc);border-radius:8px;background:var(--panel,#fff);color:inherit">
 <option value="HOY" data-filtro-ventas="HOY" ${filtro==='HOY'?'selected':''}>Hoy</option><option value="SEMANA" data-filtro-ventas="SEMANA" ${filtro==='SEMANA'?'selected':''}>Esta semana</option><option value="MES" data-filtro-ventas="MES" ${filtro==='MES'?'selected':''}>Este mes</option><option value="PERSONALIZADO" data-filtro-ventas="PERSONALIZADO" ${filtro==='PERSONALIZADO'?'selected':''}>Personalizado</option></select></label>
 <label for="filtro-pago-venta" style="display:grid;gap:5px">Estado de pago
 <select id="filtro-pago-venta" aria-label="Filtrar por estado de pago" style="width:100%;min-width:0;padding:10px;border:1px solid var(--borde,#ccc);border-radius:8px;background:var(--panel,#fff);color:inherit">
 <option value="TODAS" ${soloSaldo?'':'selected'}>Todas</option><option value="SALDO" ${soloSaldo?'selected':''}>Con saldo pendiente (fiado)</option></select></label>
 <label for="filtro-tipo-venta" style="display:${esBarbero?'none':'grid'};gap:5px">Tipo de venta
 <select id="filtro-tipo-venta" aria-label="Filtrar por tipo de venta" style="width:100%;min-width:0;padding:10px;border:1px solid var(--borde,#ccc);border-radius:8px;background:var(--panel,#fff);color:inherit">
 <option value="TODOS" data-tipo-venta="TODOS" ${tipoFiltro==='TODOS'?'selected':''}>Todas</option><option value="PRODUCTOS" data-tipo-venta="PRODUCTOS" ${tipoFiltro==='PRODUCTOS'?'selected':''}>Productos</option><option value="SERVICIOS" data-tipo-venta="SERVICIOS" ${tipoFiltro==='SERVICIOS'?'selected':''}>Servicios</option><option value="MIXTA" data-tipo-venta="MIXTA" ${tipoFiltro==='MIXTA'?'selected':''}>Mixtas</option></select></label>
 </div>
 <div class="dia" id="rango-personalizado" style="${filtro==='PERSONALIZADO'?'':'display:none'};margin-top:10px"><label>Desde <input type="date" id="ventas-desde" value="${esc(desde)}"></label><label>Hasta <input type="date" id="ventas-hasta" value="${esc(hasta)}"></label><button class="btn" id="aplicar-rango">Aplicar</button></div>
 </section>
 ${resumenSaldos}
 <section><h3>Citas pendientes de cobro (${pendientes.length})</h3>
 ${pendientes.length?pendientes.map(c=>`<div class="row"><span><strong>${esc(c.clientes?.nombre||'Cliente')}</strong><br><small>${esc(c.servicios?.nombre||'Servicio')} · ${esc(c.barberos?.nombre||'Sin barbero')} · ${new Date(c.inicio).toLocaleString('es-CO',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</small><br>${c.reserva_barbero&&precioReserva>0?'<small>Servicio '+dinero(c.servicios?.precio||0)+' + Reserva '+dinero(precioReserva)+'</small><br><strong>Total '+dinero(Number(c.servicios?.precio||0)+precioReserva)+'</strong>':'<strong>'+dinero(c.servicios?.precio||0)+'</strong>'}</span><span style="display:flex;gap:8px;flex-wrap:wrap">${['ADMINISTRADOR','SUPERVISOR'].includes(S.perfil.rol)?`<button class="btn sec" data-editar-cita="${c.id}">Editar cita</button>`:''}<button class="btn" data-cobrar-cita="${c.id}">Cobrar cita</button></span></div>`).join(''):'<p class="empty">No hay citas pendientes de cobro.</p>'}
 </section><section><h3>${soloSaldo?'Ventas con saldo pendiente':'Ventas del período'} (${ventasFiltradas.length})</h3><label style="display:flex;align-items:center;gap:8px;margin:0 0 10px;font-weight:500"><input type="checkbox" id="ver-anuladas" ${verAnuladas?'checked':''} style="width:auto"> Mostrar ventas anuladas (historial)</label>
 ${ventasFiltradas.length?ventasFiltradas.map(v=>{
  const items=(detallesPorVenta[v.id]||[]).filter(x=>!SOLO||x.tipo_item==='SERVICIO'),conceptos=items.map(x=>esc(x.descripcion)+(Number(x.cantidad)!==1?' × '+x.cantidad:'')).join(' · ');
  const saldo=Number(v.saldo_pendiente)>0&&v.estado_venta!=='ANULADA';
  const tipo=tipoVenta(v),estilo=coloresTipo[tipo]||coloresTipo.OTRA;
  return `<button class="row" data-id="${v.id}" style="border-left:4px solid ${tipo==='PRODUCTOS'?'#299653':tipo==='SERVICIOS'?'#4779d1':tipo==='MIXTA'?'#d99a35':'#999'};padding-left:12px;display:flex;align-items:center;gap:12px;text-align:left"><span aria-hidden="true" style="position:relative;flex:0 0 48px;width:48px;height:48px;border-radius:50%;overflow:hidden;background:var(--soft,#eee);display:grid;place-items:center"><span style="font-size:22px">🙂</span>${v.clientes?.foto_url?`<img src="${esc(v.clientes.foto_url)}" alt="" loading="lazy" onerror="this.remove()" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover">`:''}</span><span style="flex:1;min-width:0"><strong>${esc(v.clientes?.nombre||'Cliente de paso')}</strong> ${v.estado_venta==='ANULADA'?'<span style="display:inline-block;padding:2px 8px;border-radius:999px;background:#fdecec;color:#a32020;border:1px solid #f3c2c2;font-size:.75rem">Anulada</span> ':''}<span style="display:inline-block;margin:3px 0;padding:2px 8px;border-radius:12px;font-size:11px;font-weight:600;${estilo}">${etiquetasTipo[tipo]||'Sin clasificar'}</span><br><small>${new Date(v.fecha_hora).toLocaleString('es-CO',{dateStyle:'medium',timeStyle:'short'})} · Cobrado: ${dinero(SOLO?Number(v.total_pagado)*ratioV(v):v.total_pagado)}${metodosPago(v)}</small><br><small>${conceptos||'Sin detalle'}</small>${Number(v.descuento)>0&&!SOLO?'<br><small>Descuento: '+dinero(v.descuento)+'</small>':''}${saldo?'<br><small>'+(esBarbero?'Pendiente de pago en caja: ':'Saldo pendiente: ')+dinero(SOLO?Number(v.saldo_pendiente)*ratioV(v):v.saldo_pendiente)+(esBarbero?'':' · Deudor: '+esc(v.clientes?.nombre||'Cliente de paso'))+'</small>':''}</span><strong>${dinero(valServ(v))}</strong></button>`;
 }).join(''):'<p class="empty">No hay ventas en el período seleccionado.</p>'}</section>`;
 $('#nv').onclick=()=>nuevaVenta(null,esBarbero?'SERVICIOS':'MIXTA');
 if($('#btn-regalo'))$('#btn-regalo').onclick=regalarProducto;
 const bd=$('#btn-deben');if(bd){bd.onclick=()=>{S.filtroPagoVenta=soloSaldo?'TODAS':'SALDO';ventas()};
  if(!soloSaldo)setTimeout(()=>{try{sb.from('ventas').select('saldo_pendiente,cliente_id').eq('negocio_id',S.perfil.negocio_id).gt('saldo_pendiente',0).neq('estado_venta','ANULADA').limit(2000).then(({data:d})=>{const x=$('#btn-deben');if(!x||!d||!d.length)return;const t=d.reduce((m,v)=>m+Number(v.saldo_pendiente||0),0);x.textContent='💸 Créditos ('+new Set(d.map(v=>v.cliente_id||v.id)).size+') · '+dinero(t)})}catch{}},0)}
 const vp=$('#vp'),vs=$('#vs'),vm=$('#vm');if(vp)vp.onclick=()=>nuevaVenta(null,'PRODUCTOS');if(vs)vs.onclick=()=>nuevaVenta(null,'SERVICIOS');if(vm)vm.onclick=()=>nuevaVenta(null,'MIXTA');
 const verA=$('#ver-anuladas');if(verA)verA.onchange=()=>{S.verVentasAnuladas=verA.checked;ventas()};
 const selectorTipo=$('#filtro-tipo-venta');if(selectorTipo)selectorTipo.onchange=()=>{S.filtroTipoVenta=selectorTipo.value;ventas()};
 const selectorPago=$('#filtro-pago-venta');if(selectorPago)selectorPago.onchange=()=>{S.filtroPagoVenta=selectorPago.value;ventas()};
 const selectorPeriodo=$('#filtro-periodo');if(selectorPeriodo)selectorPeriodo.onchange=()=>{S.filtroVentas=selectorPeriodo.value;ventas()};
 const aplicar=$('#aplicar-rango');if(aplicar)aplicar.onclick=()=>{const a=$('#ventas-desde').value,b=$('#ventas-hasta').value;if(!a||!b||a>b)return toast('Selecciona un rango de fechas válido.',true);S.ventasDesde=a;S.ventasHasta=b;S.filtroVentas='PERSONALIZADO';ventas()};
 document.querySelectorAll('[data-id]').forEach(b=>b.onclick=()=>detalleVenta(data.find(v=>v.id===b.dataset.id)));
 document.querySelectorAll('[data-editar-cita]').forEach(b=>b.onclick=async()=>{if(typeof S.editarCita!=='function')return toast('Abre la Agenda una vez y vuelve a intentar.',true);const{data:cita,error:errorEdit}=await sb.from('citas').select('*,clientes(nombre,telefono),barberos(nombre),servicios(nombre,precio,duracion_minutos)').eq('negocio_id',S.perfil.negocio_id).eq('id',b.dataset.editarCita).maybeSingle();if(errorEdit||!cita)return toast(errorEdit?traducir(errorEdit.message):'No se encontró la cita.',true);S.editarCita(cita,()=>ventas())});
 document.querySelectorAll('[data-cobrar-cita]').forEach(b=>b.onclick=()=>cobrarCitaPendiente(pendientes.find(c=>c.id===b.dataset.cobrarCita)));
}
async function cobrarCitaPendiente(c){
 if(!c)return;
 const{data:ya,error:errorVenta}=await sb.from('ventas').select('id').eq('negocio_id',S.perfil.negocio_id).eq('cita_id',c.id).neq('estado_venta','ANULADA').limit(1);
 if(errorVenta)return toast(traducir(errorVenta.message),true);
 if(ya?.length)return toast('Esta cita ya tiene una venta asociada.',true);
 let fee=null;
 if(Number(S.negocio.valor_cita)>0||c.reserva_barbero){
  const{data:s,error:errorServicio}=await sb.from('servicios').select('id').eq('negocio_id',S.perfil.negocio_id).eq('categoria','CITA').eq('estado','ACTIVO').limit(1);
  if(errorServicio)return toast(traducir(errorServicio.message),true);
  fee=s?.[0]?.id||null;
 }
 nuevaVenta({cliente_id:c.cliente_id,barbero_id:c.barbero_id,servicio_id:c.servicio_id,cita_id:c.id,fee},'AGENDA');
}
async function nuevaVenta(pre,tipo='MIXTA'){
 const esBarbero=S.perfil.rol==='BARBERO';
 if(esBarbero){tipo='SERVICIOS';pre={...(pre||{}),barbero_id:S.perfil.barbero_id};}
 if(pre?.cita_id){
  const{data:cita,error:errorCita}=await sb.from('citas').select('estado').eq('negocio_id',S.perfil.negocio_id).eq('id',pre.cita_id).maybeSingle();
  if(errorCita)return toast(traducir(errorCita.message),true);
  if(!['PENDIENTE','CONFIRMADA','ATENDIDA'].includes(cita?.estado))return toast('Esta cita no está disponible para cobro.',true);
  const{data:existente,error:errorExistente}=await sb.from('ventas').select('id').eq('negocio_id',S.perfil.negocio_id).eq('cita_id',pre.cita_id).neq('estado_venta','ANULADA').limit(1);
  if(errorExistente)return toast(traducir(errorExistente.message),true);
  if(existente?.length)return toast('Esta cita ya tiene una venta asociada.',true);
 }
 if(!esBarbero){const{data:cajaInicial,error:errorCajaInicial}=await sb.from('cajas').select('id').eq('negocio_id',S.perfil.negocio_id).eq('estado_caja','ABIERTA').maybeSingle();if(errorCajaInicial)return toast(traducir(errorCajaInicial.message),true);if(!cajaInicial?.id)return toast('Para registrar una venta, primero abre la caja.',true)}
 const consultas=[['clientes','id,nombre'],['barberos','id,nombre,modelo_pago,porcentaje_comision'],['servicios','id,nombre,precio'],['productos','id,nombre,precio_venta,costo_unitario,vendible,control_stock'],['cuentas','id,nombre,detalle,tipo,estado']].filter(([t])=>!esBarbero||t!=='productos');
 const respuestas=await Promise.all(consultas.map(([t,campos])=>{let q=sb.from(t).select(campos).eq('negocio_id',S.perfil.negocio_id).eq('estado','ACTIVO');if(t==='productos')q=q.eq('vendible',true);return q.order('nombre')}));
 const fallo=respuestas.find(r=>r.error);if(fallo)return toast(traducir(fallo.error.message),true);
 const[cl,barberosCargados,se,productosCargados=[],cuentasCargadas=[]]=respuestas.map(r=>r.data||[]),ba=esBarbero?barberosCargados.filter(x=>x.id===S.perfil.barbero_id):barberosCargados,pr=esBarbero?[]:productosCargados,cu=cuentasCargadas.filter(x=>x.tipo==='NEQUI'&&x.estado==='ACTIVO');
 if(!se.length&&!pr.length)return toast('Primero crea un servicio o un producto.',true);
 const todos=[...se.map(x=>({k:'s:'+x.id,n:x.nombre,p:Number(x.precio)})),...pr.map(x=>({k:'p:'+x.id,n:x.nombre,p:Number(x.precio_venta)}))];
 const items=todos.filter(x=>tipo==='PRODUCTOS'?x.k.startsWith('p:'):tipo==='SERVICIOS'?x.k.startsWith('s:'):true);
 if(!items.length&&(esBarbero||tipo!=='PRODUCTOS'))return toast(tipo==='PRODUCTOS'?'No hay productos activos para vender.':'No hay servicios activos para vender.',true);
 if(pre?.servicio_id&&!items.some(x=>x.k==='s:'+pre.servicio_id))return toast('El servicio de esta cita ya no está activo. Revisa el catálogo antes de cobrar.',true);
 const op=a=>a.map(o=>`<option value="${o.id}">${esc(o.nombre)}</option>`).join('');
 const lin=()=>!items.length?'':`<div class="ln edit-ln" style="grid-template-columns:minmax(0,1fr) 68px 34px;align-items:center"><select aria-label="Ítem">${items.map(i=>`<option value="${i.k}">${esc(i.n)}, ${dinero(i.p)}</option>`).join('')}</select><input type="number" min="1" value="1" inputmode="numeric" aria-label="Cantidad"><button type="button" class="btn sec rm" aria-label="Quitar ítem">×</button></div>`;
 const pl=()=>`<div class="ln"><select aria-label="Método de pago"><option value="EFECTIVO">Efectivo</option><option value="TRANSFERENCIA">Transferencia · Nequi</option></select><input type="number" min="0" inputmode="decimal" aria-label="Valor recibido"><select class="cu" hidden style="grid-column:1/-1" aria-label="Cuenta donde entró el pago"><option value="">Elige la cuenta donde entró</option>${cu.map(x=>`<option value="${x.id}">${esc(x.nombre)}${x.detalle?' ('+esc(x.detalle)+')':''}</option>`).join('')}</select></div>`;
 const flexCita=!!(pre?.cita_id&&S.negocio?.cobro_cita_flexible&&!esBarbero);
 const guia=!!S.negocio?.venta_credito_guiado&&!esBarbero,ayuda=()=>'';  // Sin textos de "Paso N": la cajera de Destino los pidió fuera. Se conserva el resto del modo guiado (abono y fiado automático).
 dlg.innerHTML=`<form id="df"><h2>${pre?.cita_id?'Cobrar cita':tipo==='PRODUCTOS'?'Venta de productos':tipo==='SERVICIOS'?'Venta de servicios':'Nueva venta'}</h2>
 <label for="v1">Cliente</label>${S.negocio?.busqueda_cliente_inicial?'<input id="v1q" type="search" placeholder="Escribe las primeras letras del nombre" autocomplete="off" aria-label="Buscar cliente">':''}<select id="v1" name="cliente_id"><option value="">Cliente de paso (sin registro)</option>${op(cl)}</select>${ayuda('Paso 1. Elige al cliente. Es obligatorio si la venta queda a crédito (fiado), porque la deuda queda a su nombre.')}${esBarbero?'<small class="mute">Si el cliente no está registrado, déjalo como cliente de paso.</small>':''}
 ${esBarbero?'<input type="hidden" id="v2" name="barbero_id" value="'+esc(S.perfil.barbero_id||'')+'">':'<label for="v2">Barbero'+(S.negocio?.barbero_obligatorio_servicios&&tipo!=='PRODUCTOS'?' *':'')+'</label><select id="v2" name="barbero_id"><option value="">'+(S.negocio?.barbero_obligatorio_servicios&&tipo!=='PRODUCTOS'?'Selecciona el barbero':'Sin barbero')+'</option>'+op(ba)+'</select>'+ayuda('Paso 2. Elige el barbero que hizo el servicio. Si solo vendes un producto, puedes dejarlo sin barbero.')}
 ${flexCita?'<div id="vcmw" hidden><label for="vcm">Comisión de este servicio</label><select id="vcm" name="comision_cita"><option value="SI">Para el barbero que atendió</option><option value="NO">Sin comisión (queda para la barbería)</option></select><small class="mute">La cita la consiguió otro barbero. Aquí decides quién recibe la comisión.</small></div>':''}
 <label>${esBarbero?'Servicio':'Servicios y productos'}</label>${ayuda('Paso 3. Escoge lo que se vendió (por ejemplo el reloj) y la cantidad. Para vender otro producto, toca "Agregar otro ítem".')}<div id="lns">${lin()}</div><button type="button" class="link" id="ad">Agregar otro ítem</button>
 ${esBarbero||tipo==='SERVICIOS'?'':'<details id="sinv" style="margin:8px 0"'+(items.length?'':' open')+'><summary>＋ Vender un producto sin inventario</summary><small class="mute">Para productos que aún no están cargados en el inventario. No descuenta existencias.</small><label for="sn">Producto</label><input id="sn" maxlength="80" placeholder="Ej. Cera, shampoo" autocomplete="off"><label for="sv">Valor de venta ($)</label><input id="sv" type="number" min="1" step="1" inputmode="numeric"><label for="sc">Lo que te costó ($) <span class="mute">(opcional)</span></label><input id="sc" type="number" min="0" step="1" inputmode="numeric"><small class="mute">Si no pones el costo, la ganancia de este producto se cuenta completa.</small><button type="button" class="btn sec" id="sa" style="margin-top:8px">Agregar a la venta</button></details>'}
 <label for="v3">Descuento</label>${ayuda('Paso 4. Escribe el descuento en pesos, no en porcentaje. Ejemplo: 15000. Si no hay descuento, deja 0.')}<input id="v3" name="descuento" type="number" min="0" value="0" inputmode="decimal">
 <p class="tot" id="tt"></p>
 ${esBarbero?'<div class="info" style="margin:12px 0">El cobro del servicio quedará pendiente para que caja o administración registre el pago.</div>':'<label>Pagos recibidos</label>'+ayuda('Paso 5. Escribe lo que el cliente paga AHORA. Si paga todo, deja el total. Si deja un abono (por ejemplo 20000), escribe solo el abono: lo que falte queda como saldo pendiente.')+'<div id="pgs">'+pl()+'</div><button type="button" class="link" id="ap">Agregar otro método de pago</button>'+(S.negocio.permitir_saldos?'<div id="pregpago" style="margin-top:10px"><label>¿El cliente pagó?</label>'+ayuda('Paso 6. Se marca sola: "Sí, pagó" si el pago es completo y "No, queda fiado" si falta plata. Mira abajo el saldo que queda pendiente antes de cobrar.')+'<div style="display:flex;gap:8px"><button type="button" class="btn" id="pg-si" aria-pressed="true" style="flex:1">Sí, pagó</button><button type="button" class="btn sec" id="pg-no" aria-pressed="false" style="flex:1">No, queda fiado</button></div><input type="checkbox" id="vfiado" hidden></div>':'')+'<p class="mute" id="fl"></p>'}
 <div class="acts"><button type="button" class="btn sec" id="cx">Cancelar</button><button class="btn">Cobrar</button></div></form>`;
 dlg.showModal();$('#cx').onclick=()=>dlg.close();
 const calc=()=>{const L=[...document.querySelectorAll('#lns .ln')].map(l=>({i:items.find(x=>x.k===l.querySelector('select').value),q:Number(l.querySelector('input').value)}));const br=L.reduce((s,l)=>s+(l.i?l.i.p*l.q:NaN),0),ds=Number($('#v3').value);return{L,br,ds,t:br-ds}};
 const pagos=()=>[...document.querySelectorAll('#pgs .ln')].map(l=>({m:l.querySelector('select').value,v:Number(l.querySelector('input').value)||0,c:l.querySelector('.cu').value||(l.querySelector('select').value!=='EFECTIVO'&&cu.length===1?cu[0].id:null)})).filter(x=>x.v>0);
 const pagosEl=$('#pgs');if(pagosEl)pagosEl.onchange=e=>{if(e.target.tagName==='SELECT'&&!e.target.classList.contains('cu')){const q=e.target.closest('.ln').querySelector('.cu'),ef=e.target.value==='EFECTIVO';q.hidden=ef||cu.length<2;q.value=ef?'':(cu.length===1?cu[0].id:q.value)}};
 const ref=()=>{const c=calc(),f=$('#pgs .ln input');$('#tt').textContent='Total: '+dinero(c.t);
  if(f&&!f.dataset.m&&document.querySelectorAll('#pgs .ln').length===1)f.value=Math.max(0,c.t);
  const rec=pagos().reduce((s,x)=>s+x.v,0),fiado=!!$('#vfiado')?.checked,estado=$('#fl');if(estado)estado.textContent=guia&&rec<c.t&&fiado?'Total '+dinero(c.t)+' · Abono recibido '+dinero(rec)+' · Queda pendiente (a crédito): '+dinero(c.t-rec):rec<c.t?(fiado?'Saldo a crédito: ':'Falta por cobrar: ')+dinero(c.t-rec):rec>c.t?'Sobran '+dinero(rec-c.t):'Pago completo'};
 if(pagosEl)pagosEl.oninput=e=>{if(e.target.tagName==='INPUT'){e.target.dataset.m=1;if(guia&&fiado){const rec=pagos().reduce((s,x)=>s+x.v,0),tot=calc().t;if(rec<tot&&!fiado.checked){marcarPago(false);fiado.dataset.auto='1'}else if(rec>=tot&&fiado.checked&&fiado.dataset.auto==='1'){marcarPago(true);delete fiado.dataset.auto}ref()}}};
 const revisarFiadoAuto=()=>{if(!guia||!fiado||fiado.dataset.auto!=='1')return;const rec=pagos().reduce((s,x)=>s+x.v,0);if(rec>=calc().t){marcarPago(true);delete fiado.dataset.auto}};
 $('#df').oninput=()=>{revisarFiadoAuto();ref()};$('#df').onchange=()=>{revisarFiadoAuto();ref()};const fiado=$('#vfiado');if(fiado)fiado.onchange=ref;
 // ¿Pagó? Sí / No (fiado): evita registrar como pagado un servicio que quedó a crédito.
 const marcarPago=siPago=>{const si=$('#pg-si'),no=$('#pg-no');if(!si||!no||!fiado)return;fiado.checked=!siPago;si.classList.toggle('sec',!siPago);no.classList.toggle('sec',siPago);si.setAttribute('aria-pressed',String(siPago));no.setAttribute('aria-pressed',String(!siPago))};
 const elegirPago=siPago=>{if(!$('#pg-si')||!$('#pg-no')||!fiado)return;marcarPago(siPago);
  document.querySelectorAll('#pgs .ln input').forEach((i,n)=>{if(siPago){if(n===0){delete i.dataset.m}else i.value=''}else if(guia&&i.dataset.m==='1'&&i.value!==''){/* conserva el abono que ya escribió */}else{i.value='';i.dataset.m=1}});ref()};
 if($('#pg-si'))$('#pg-si').onclick=()=>elegirPago(true);if($('#pg-no'))$('#pg-no').onclick=()=>elegirPago(false);
 $('#ad').onclick=()=>{$('#lns').insertAdjacentHTML('beforeend',lin());ref()};
 // Producto sin inventario: se guarda en el catálogo con «controlar existencias» apagado y se agrega a la venta con el valor escrito.
 const sa=$('#sa');if(sa){for(const id of ['sn','sv','sc'])$('#'+id).onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();sa.click()}};
  sa.onclick=async()=>{const nombre=($('#sn').value||'').trim().replace(/\s+/g,' '),valor=Number($('#sv').value),costo=$('#sc').value===''?0:Number($('#sc').value);
   if(nombre.length<2)return toast('Escribe el nombre del producto.',true);
   if(!Number.isFinite(valor)||valor<=0)return toast('Escribe el valor de venta.',true);
   if(!Number.isFinite(costo)||costo<0)return toast('El costo no puede ser negativo.',true);
   sa.disabled=true;
   try{let p=pr.find(x=>String(x.nombre).trim().toLowerCase()===nombre.toLowerCase());
    if(p&&p.control_stock!==false)return toast('«'+p.nombre+'» ya está en el inventario. Elígelo en la lista de ítems.',true);
    if(p&&Number(p.precio_venta)!==valor&&[...document.querySelectorAll('#lns .ln select')].some(s=>s.value==='p:'+p.id))return toast('Ya agregaste «'+p.nombre+'» con otro valor en esta venta. Usa otro nombre (por ejemplo «'+p.nombre+' grande»).',true);
    if(p){const cambios={};if(Number(p.precio_venta)!==valor)cambios.precio_venta=valor;if(costo>0&&Number(p.costo_unitario)!==costo)cambios.costo_unitario=costo;
     if(Object.keys(cambios).length){const{error}=await sb.from('productos').update(cambios).eq('id',p.id).eq('negocio_id',S.perfil.negocio_id);if(error)throw error;Object.assign(p,cambios)}}
    else{const{data,error}=await sb.from('productos').insert({negocio_id:S.perfil.negocio_id,nombre,categoria:'Sin inventario',tipo_inventario:'PRODUCTO_VENTA',unidad_medida:'unidad',vendible:true,control_stock:false,precio_venta:valor,costo_unitario:costo,stock_minimo:0,estado:'ACTIVO'}).select('id,nombre,precio_venta,costo_unitario,vendible,control_stock').single();if(error)throw error;p=data;pr.push(p)}
    const it={k:'p:'+p.id,n:p.nombre,p:Number(p.precio_venta)},ix=items.findIndex(x=>x.k===it.k),tx=todos.findIndex(x=>x.k===it.k);
    if(ix>=0)items[ix]=it;else items.push(it);if(tx>=0)todos[tx]=it;else todos.push(it);
    document.querySelectorAll('#lns .ln select').forEach(s=>{const txt=it.n+', '+dinero(it.p),o=[...s.options].find(o=>o.value===it.k);if(o)o.textContent=txt;else s.add(new Option(txt,it.k))});
    $('#lns').insertAdjacentHTML('beforeend',lin());[...document.querySelectorAll('#lns .ln select')].pop().value=it.k;
    $('#sn').value='';$('#sv').value='';$('#sc').value='';ref();toast('Producto agregado a la venta.')
   }catch(e){toast(traducir(e?.message||String(e)),true)}finally{sa.disabled=false}}}
 $('#lns').onclick=e=>{if(e.target.classList.contains('rm')){if(document.querySelectorAll('#lns .ln').length===1)return toast('La venta debe tener al menos un ítem.',true);e.target.closest('.ln').remove();ref()}};
 const agregarPago=$('#ap');if(agregarPago)agregarPago.onclick=()=>{const rec=pagos().reduce((s,x)=>s+x.v,0);$('#pgs').insertAdjacentHTML('beforeend',pl());$('#pgs .ln:last-child input').value=Math.max(0,calc().t-rec)||'';ref()};ref();
 {const bq=$('#v1q');if(bq)bq.oninput=e=>{const sel=$('#v1').value,r=cl.filter(c=>coincideInicio(c.nombre,e.target.value));$('#v1').innerHTML='<option value="">Cliente de paso (sin registro)</option>'+op(r);if(r.some(c=>c.id===sel))$('#v1').value=sel;else if(e.target.value.trim()&&r.length===1)$('#v1').value=r[0].id}}
 if(pre){$('#v1').value=pre.cliente_id||'';$('#v2').value=pre.barbero_id||'';if(flexCita){const mostrar=()=>{$('#vcmw').hidden=!$('#v2').value||$('#v2').value===pre.barbero_id};$('#v2').addEventListener('change',mostrar);mostrar()}const ls=()=>document.querySelectorAll('#lns .ln select');if(pre.servicio_id)ls()[0].value='s:'+pre.servicio_id;if(pre.fee&&items.some(x=>x.k==='s:'+pre.fee)){$('#ad').click();ls()[1].value='s:'+pre.fee}ref()}
 let guardando=false;
 $('#df').onsubmit=async e=>{e.preventDefault();if(guardando)return;const boton=e.target.querySelector('button[type="submit"],button:not([type])');if(boton)boton.disabled=true;guardando=true;const f=Object.fromEntries(new FormData(e.target)),c=calc(),PG=pagos(),pago=PG.reduce((s,x)=>s+x.v,0),valoresPago=[...document.querySelectorAll('#pgs .ln input')].map(x=>Number(x.value));
  if(!c.L.length||c.L.some(l=>!l.i||!Number.isFinite(l.q)||l.q<=0||!Number.isFinite(l.i.p)||l.i.p<0)||!Number.isFinite(c.t)||!Number.isFinite(c.ds)||valoresPago.some(x=>!Number.isFinite(x)||x<0)||!Number.isFinite(pago)){guardando=false;if(boton)boton.disabled=false;return toast('Revisa las cantidades, precios y valores de pago. Deben ser números válidos y no negativos.',true)}
  if(c.ds<0||c.ds>c.L.reduce((s,l)=>s+l.i.p*l.q,0)){guardando=false;if(boton)boton.disabled=false;return toast('El descuento debe estar entre cero y el subtotal.',true)}
  if(pago>c.t){guardando=false;if(boton)boton.disabled=false;return toast('El pago no puede superar el total.',true)}
  if(S.negocio?.barbero_obligatorio_servicios&&!f.barbero_id&&c.L.some(l=>l.i?.k?.[0]==='s')){guardando=false;if(boton)boton.disabled=false;$('#v2')?.focus();return toast('Selecciona el barbero que prestó el servicio. Es obligatorio.',true)}
  const cobroPendienteBarbero=esBarbero&&tipo==='SERVICIOS'&&PG.length===0;
  if(pago<c.t&&!cobroPendienteBarbero&&(!S.negocio.permitir_saldos||!$('#vfiado')?.checked)){guardando=false;if(boton)boton.disabled=false;return toast(guia?'Esta venta queda sin pago completo. Toca "No, queda fiado" para dejar el saldo a crédito, o escribe el pago total.':S.negocio.permitir_saldos?'Para dejar saldo pendiente, activa la opción de fiado.':'Esta barbería no permite saldos pendientes. Recibe el pago completo.',true)}
  if(pago<c.t&&!f.cliente_id&&!cobroPendienteBarbero){guardando=false;if(boton)boton.disabled=false;return toast(esBarbero?'Selecciona el cliente al que se le asignará el cobro.':'Para registrar una venta fiada debes seleccionar el cliente responsable de la deuda.',true)}
  if(cu.length&&PG.some(x=>x.m!=='EFECTIVO'&&!x.c)){guardando=false;if(boton)boton.disabled=false;return toast('Elige la cuenta donde entró cada pago que no es en efectivo.',true)}
  if(!esBarbero){const{data:cajaActual,error:errorCajaActual}=await sb.from('cajas').select('id').eq('negocio_id',S.perfil.negocio_id).eq('estado_caja','ABIERTA').maybeSingle();if(errorCajaActual){guardando=false;if(boton)boton.disabled=false;return toast(traducir(errorCajaActual.message),true)}if(!cajaActual?.id){guardando=false;if(boton)boton.disabled=false;return toast('La caja se cerró. Abre una caja para registrar la venta.',true)}}
  if(pre?.cita_id){const{data:citaActual,error:errorCitaActual}=await sb.from('citas').select('estado').eq('negocio_id',S.perfil.negocio_id).eq('id',pre.cita_id).maybeSingle();if(errorCitaActual){guardando=false;if(boton)boton.disabled=false;return toast(traducir(errorCitaActual.message),true)}if(!['PENDIENTE','CONFIRMADA','ATENDIDA'].includes(citaActual?.estado)){guardando=false;if(boton)boton.disabled=false;return toast('La cita ya no está disponible para cobro.',true)}const{data:duplicada,error:errorDuplicada}=await sb.from('ventas').select('id').eq('negocio_id',S.perfil.negocio_id).eq('cita_id',pre.cita_id).neq('estado_venta','ANULADA').limit(1);if(errorDuplicada){guardando=false;if(boton)boton.disabled=false;return toast(traducir(errorDuplicada.message),true)}if(duplicada?.length){guardando=false;if(boton)boton.disabled=false;return toast('Esta cita ya fue cobrada.',true)}}
  if(f.cliente_id&&!pre?.cita_id){const desde=new Date(Date.now()-5*60000).toISOString(),{data:repetida}=await sb.from('ventas').select('fecha_hora').eq('negocio_id',S.perfil.negocio_id).eq('cliente_id',f.cliente_id).eq('total_venta',c.t).neq('estado_venta','ANULADA').gte('fecha_hora',desde).limit(1);
   if(repetida?.length&&!confirm('Ya hay una venta igual ('+dinero(c.t)+') para este cliente hace '+Math.max(1,Math.round((Date.now()-new Date(repetida[0].fecha_hora))/60000))+' min. Si es otra persona (por ejemplo un hijo del mismo cliente), acepta para registrarla.')){guardando=false;if(boton)boton.disabled=false;return}}
  const detalles=c.L.map(l=>({
   tipo_item:l.i.k[0]==='s'?'SERVICIO':'PRODUCTO',
   servicio_id:l.i.k[0]==='s'?l.i.k.slice(2):null,
   producto_id:l.i.k[0]==='p'?l.i.k.slice(2):null,
   cantidad:l.q
  }));
  const{data:resVenta,error}=await sb.rpc(flexCita?'registrar_venta_cita_flexible':'registrar_venta_transaccional',{
   ...(flexCita?{p_comision_barbero:!($('#vcmw').hidden===false&&f.comision_cita==='NO')}:{}),
   p_cliente_id:f.cliente_id||null,
   p_barbero_id:f.barbero_id||null,
   p_descuento:c.ds,
   p_cita_id:pre?.cita_id||null,
   p_detalles:detalles,
   p_pagos:PG.map(x=>({metodo_pago:x.m,valor_pago:x.v,cuenta_id:x.c}))
  });
  if(error){guardando=false;if(boton)boton.disabled=false;return toast(traducir(error.message),true)}
  if(pre?.atencion_id){
   const{error:errorAtencion}=await sb.rpc('marcar_atencion_cobrada',{p_atencion:pre.atencion_id,p_venta:resVenta?.venta_id});
   dlg.close();toast(errorAtencion?'Venta registrada, pero no se pudo cerrar el turno: '+traducir(errorAtencion.message):'Venta registrada',!!errorAtencion);
   if(typeof pre.alCobrar==='function')pre.alCobrar();else ventas();return;
  }
  dlg.close();toast(esBarbero?'Cobro asignado. Queda pendiente de pago en caja.':'Venta registrada');ventas()};
}
async function editarVenta(v, actuales){
 if(!ADM.includes(S.perfil.rol))return toast('Solo administración puede editar ventas.',true);
 if(v.estado_venta==='ANULADA')return toast('No se puede editar una venta anulada.',true);
 const respuestas=await Promise.all([
  sb.from('clientes').select('id,nombre').eq('negocio_id',S.perfil.negocio_id).order('nombre'),
  sb.from('barberos').select('id,nombre,modelo_pago,porcentaje_comision').eq('negocio_id',S.perfil.negocio_id).order('nombre'),
  sb.from('servicios').select('id,nombre,precio').eq('negocio_id',S.perfil.negocio_id).order('nombre'),
  sb.from('productos').select('id,nombre,precio_venta,costo_unitario').eq('negocio_id',S.perfil.negocio_id).order('nombre')
 ]);
 const fallo=respuestas.find(r=>r.error);if(fallo)return toast(traducir(fallo.error.message),true);
 const[cl,ba,se,pr]=respuestas.map(r=>r.data||[]);
 const items=[...se.map(x=>({k:'s:'+x.id,n:x.nombre,p:Number(x.precio)})),...pr.map(x=>({k:'p:'+x.id,n:x.nombre,p:Number(x.precio_venta)}))];
 (actuales||[]).forEach(x=>{
  const k=x.tipo_item==='SERVICIO'?'s:'+x.servicio_id:'p:'+x.producto_id;
  if(!items.some(i=>i.k===k))items.push({k,n:x.descripcion||'Ítem anterior',p:Number(x.precio_unitario)||0});
 });
 if(!items.length)return toast('No hay servicios ni productos disponibles para editar.',true);
 const op=(a,id)=>a.map(o=>'<option value="'+o.id+'"'+(o.id===id?' selected':'')+'>'+esc(o.nombre)+'</option>').join('');
 const lin=x=>{
  const k=x?(x.tipo_item==='SERVICIO'?'s:'+x.servicio_id:'p:'+x.producto_id):items[0].k;
  const item=items.find(i=>i.k===k)||items[0];
  return '<div class="ln edit-ln" style="grid-template-columns:minmax(0,1fr) 68px 100px 34px;align-items:center">'+
   '<select aria-label="Servicio o producto">'+items.map(i=>'<option value="'+esc(i.k)+'"'+(i.k===item.k?' selected':'')+'>'+esc(i.n)+'</option>').join('')+'</select>'+
   '<input type="number" min="0.01" step="0.01" value="'+(x?x.cantidad:1)+'" aria-label="Cantidad">'+
   '<input type="number" min="0" step="0.01" value="'+(x?x.precio_unitario:item.p)+'" aria-label="Precio unitario">'+
   '<button type="button" class="btn sec rm" aria-label="Quitar ítem">×</button></div>';
 };
 dlg.innerHTML='<form id="df"><h2>Editar venta</h2>'+
  '<label for="ev1">Cliente</label><select id="ev1"><option value="">Cliente de paso</option>'+op(cl,v.cliente_id)+'</select>'+
  '<label for="ev2">Barbero'+(S.negocio?.barbero_obligatorio_servicios?' *':'')+'</label><select id="ev2"><option value="">'+(S.negocio?.barbero_obligatorio_servicios?'Selecciona el barbero':'Sin barbero')+'</option>'+op(ba,v.barbero_id)+'</select>'+
  '<label>Servicios y productos</label><div id="evln">'+(actuales||[]).map(lin).join('')+'</div>'+
  '<button type="button" class="link" id="evadd">Agregar otro ítem</button>'+
  '<label for="evds">Descuento</label><input id="evds" type="number" min="0" step="0.01" value="'+Number(v.descuento||0)+'">'+
  '<p class="tot" id="evtotal"></p><p class="mute">Pagos ya recibidos: '+dinero(v.total_pagado)+' (se conservarán).</p><p class="mute" id="evsaldo"></p>'+
  '<div class="acts"><button type="button" class="btn sec" id="cx">Cancelar</button><button class="btn">Guardar cambios</button></div></form>';
 dlg.showModal();$('#cx').onclick=()=>dlg.close();
 const leer=()=>[...document.querySelectorAll('#evln .edit-ln')].map(l=>{
  const i=items.find(x=>x.k===l.querySelector('select').value);
  return{i,q:Number(l.querySelectorAll('input')[0].value),p:Number(l.querySelectorAll('input')[1].value)};
 });
 const calc=()=>{const L=leer(),br=L.reduce((s,x)=>s+(x.i?x.q*x.p:NaN),0),ds=Number($('#evds').value);return{L,br,ds,total:br-ds}};
 const ref=()=>{const c=calc();$('#evtotal').textContent='Nuevo total: '+dinero(c.total);$('#evsaldo').textContent='Saldo después de los cambios: '+dinero(c.total-Number(v.total_pagado||0))};
 $('#evln').onclick=e=>{if(e.target.classList.contains('rm')){e.target.closest('.edit-ln').remove();ref()}};
 $('#evln').onchange=e=>{if(e.target.tagName==='SELECT'){const i=items.find(x=>x.k===e.target.value);if(i)e.target.closest('.edit-ln').querySelectorAll('input')[1].value=i.p;ref()}};
 $('#evln').oninput=ref;$('#evds').oninput=ref;
 $('#evadd').onclick=()=>{$('#evln').insertAdjacentHTML('beforeend',lin(null));ref()};
 let guardando=false;
 $('#df').onsubmit=async e=>{
  e.preventDefault();if(guardando)return;
  const c=calc(),b=e.target.querySelector('button[type="submit"],button:not([type])');
  if(!c.L.length||c.L.some(x=>!x.i||!Number.isFinite(x.q)||x.q<=0||!Number.isFinite(x.p)||x.p<0)||!Number.isFinite(c.br)||!Number.isFinite(c.ds)||c.ds<0||c.ds>c.br){
   return toast('Revisa los ítems, cantidades, precios y descuento. Todos deben ser válidos y no negativos.',true);
  }
  if(S.negocio?.barbero_obligatorio_servicios&&!$('#ev2').value&&c.L.some(x=>x.i.k.startsWith('s:')))return toast('Selecciona el barbero que prestó el servicio. Es obligatorio.',true);
  if(c.total<Number(v.total_pagado||0))return toast('El nuevo total no puede ser inferior a los pagos ya recibidos.',true);
  const detalles=c.L.map(x=>({tipo_item:x.i.k.startsWith('s:')?'SERVICIO':'PRODUCTO',servicio_id:x.i.k.startsWith('s:')?x.i.k.slice(2):null,producto_id:x.i.k.startsWith('p:')?x.i.k.slice(2):null,cantidad:x.q,precio_unitario:x.p}));
  guardando=true;if(b)b.disabled=true;
  const{error}=await sb.rpc('editar_venta',{p_venta_id:v.id,p_cliente_id:$('#ev1').value||null,p_barbero_id:$('#ev2').value||null,p_descuento:c.ds,p_detalles:detalles});
  if(error){guardando=false;if(b)b.disabled=false;return toast(traducir(error.message),true)}
  dlg.close();toast('Venta actualizada');ventas();
 };
 ref();
}

async function cargarLogoComprobante(url){
 if(!url)return null;
 try{
  const respuesta=await fetch(url,{mode:'cors',credentials:'omit'});
  if(!respuesta.ok)return null;
  const blob=await respuesta.blob();
  let imagen;
  if(typeof createImageBitmap==='function')imagen=await createImageBitmap(blob);
  else{
   const temporal=URL.createObjectURL(blob);
   try{imagen=await new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=reject;img.src=temporal})}
   finally{URL.revokeObjectURL(temporal)}
  }
  const escala=Math.min(1,600/Math.max(imagen.width,imagen.height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(imagen.width*escala));
  canvas.height=Math.max(1,Math.round(imagen.height*escala));
  const contexto=canvas.getContext('2d');
  if(!contexto)return null;
  contexto.drawImage(imagen,0,0,canvas.width,canvas.height);
  const base64=canvas.toDataURL('image/png').split(',')[1];
  const binario=atob(base64);
  return {width:canvas.width,height:canvas.height,data:binario};
 }catch(error){return null}
}
async function imagenComprobante(datosVenta,logo){
 const W=720,M=44,negro='#111',gris='#d9d9d9',tinta='#1a1a1a',suave='#6b6b6b',rojo='#a62e29',verde='#21704a';
 const detalles=datosVenta.detalles||[],pagos=datosVenta.pagos||[],resumen=datosVenta.resumen||{};
 const num=n=>Math.round(Number(n)||0).toLocaleString('es-CO'),cop=n=>'COP '+num(n);
 const envolver=(valor,max=30)=>{const palabras=String(valor??'').split(/\s+/),lineas=[];let actual='';palabras.forEach(p=>{if(!p)return;if(actual&&(actual+' '+p).length>max){lineas.push(actual);actual=p}else actual+=(actual?' ':'')+p});if(actual)lineas.push(actual);return lineas.length?lineas:['']};
 const filas=detalles.map(item=>{const cant=Number(item.cantidad)||0;return{item,lineas:envolver((cant>1?cant.toLocaleString('es-CO')+' × ':'')+(item.descripcion||'Servicio o producto'),30).slice(0,2)}});
 const H=760+filas.length*64+pagos.length*40;
 const canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;
 const c=canvas.getContext('2d');if(!c)throw new Error('No fue posible preparar la imagen del comprobante.');
 c.fillStyle='#fff';c.fillRect(0,0,W,H);
 const F='Montserrat, "Segoe UI", Arial, sans-serif';
 const txt=(s,x,y,size=16,color=tinta,bold=false,align='left',italic=false)=>{c.fillStyle=color;c.font=(italic?'italic ':'')+(bold?'800 ':'500 ')+size+'px '+F;c.textAlign=align;c.fillText(String(s??''),x,y)};
 // Encabezado gris con título y pestaña oscura para el logo
 c.fillStyle=gris;c.fillRect(0,0,W,76);
 txt('RECIBO DE PAGO',W-M,56,40,negro,true,'right');
 c.fillStyle='#202020';c.beginPath();c.roundRect(M,0,176,128,[0,0,24,24]);c.fill();
 if(logo?.data){try{const img=new Image();img.src='data:image/png;base64,'+btoa(logo.data);await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject});if(img.naturalWidth){const sc=Math.min(150/img.width,100/img.height),w=img.width*sc,h=img.height*sc;c.drawImage(img,M+(176-w)/2,(128-h)/2+2,w,h)}}catch{}}
 else txt(S.negocio?.nombre||'DH BARBER',M+88,70,22,'#fff',true,'center');
 // Fecha y número
 txt('Fecha:',440,110,16,tinta,false,'right');txt(datosVenta.fecha||'',460,110,16,negro,true);
 txt('Número:',440,138,16,tinta,false,'right');txt(datosVenta.numero||'—',460,138,16,negro,true);
 // Cliente
 let y=222;txt('INFORMACIÓN DEL CLIENTE',M,y,25,negro,true);y+=40;
 [['Nombre:',String(datosVenta.cliente?.nombre||'Cliente de paso').slice(0,40)],['Teléfono:',String(datosVenta.cliente?.telefono||'No registrado').slice(0,24)],['Atendido por:',String(datosVenta.barbero?.nombre||'No asignado').slice(0,30)]].forEach(([k,v])=>{txt(k,M,y,17,negro,true);txt(v,M+142,y,16,tinta);y+=30});
 // Tabla
 y+=34;c.fillStyle=negro;c.fillRect(M,y,W-M*2,44);
 txt('DESCRIPCIÓN',M+6,y+29,16,'#fff',true);txt('MONEDA',470,y+29,16,'#fff',true,'center');txt('TOTAL',W-M-12,y+29,16,'#fff',true,'right');y+=44;
 if(!filas.length){txt('No hay productos ni servicios registrados.',M+6,y+38,15,suave);y+=64}
 filas.forEach(f=>{const item=f.item,h=f.lineas.length>1?72:56;
  f.lineas.forEach((s,j)=>txt(s,M+6,y+32+j*20-(f.lineas.length>1?8:0),16,tinta));
  txt('cop',470,y+h/2+6,16,tinta,false,'center');
  txt(num(item.subtotal??(Number(item.cantidad)*Number(item.precio_unitario))),W-M-12,y+h/2+6,16,tinta,false,'right');
  y+=h;c.strokeStyle='#bdbdbd';c.lineWidth=1;c.beginPath();c.moveTo(M+2,y);c.lineTo(W-M-2,y);c.stroke()});
 c.strokeStyle=negro;c.lineWidth=2;c.beginPath();c.moveTo(M+2,y);c.lineTo(W-M-2,y);c.stroke();
 // Subtotal, descuento y total
 y+=38;txt('Sub-total',470,y,16,tinta,false,'center');txt(cop(resumen.subtotal),W-M-12,y,16,tinta,false,'right');
 if(Number(resumen.descuento)>0){y+=32;txt('Descuento',470,y,16,tinta,false,'center');txt('- '+cop(resumen.descuento),W-M-12,y,16,tinta,false,'right')}
 y+=36;c.fillStyle=gris;c.fillRect(430,y,W-M-430,48);
 txt('TOTAL',446,y+32,20,negro,true);txt(cop(resumen.total),W-M-14,y+32,22,negro,true,'right',true);y+=48;
 // Pagos y saldo
 y+=40;const estado=String(datosVenta.estado||'').toUpperCase();
 if(pagos.length){txt('PAGOS REGISTRADOS',M,y,17,negro,true);y+=14;
  pagos.forEach(p=>{y+=30;const f=new Date(p.fecha_hora).toLocaleDateString('es-CO',{day:'2-digit',month:'short',year:'numeric'});txt(f+' · '+bonito(p.metodo_pago||'No registrado'),M+6,y,15,tinta);txt(cop(p.valor_pago),W-M-12,y,15,tinta,true,'right')});y+=24}
 if(estado==='ANULADA'){y+=24;txt('VENTA ANULADA',M,y,22,rojo,true)}
 else if(Number(resumen.saldo)>0){y+=30;c.fillStyle='#f6e3e1';c.fillRect(M,y-26,W-M*2,48);txt('SALDO PENDIENTE',M+14,y+5,16,rojo,true);txt(cop(resumen.saldo),W-M-14,y+5,20,rojo,true,'right')}
 else{y+=30;txt('PAGADO',M,y,22,verde,true)}
 y+=64;txt('¡Gracias por preferirnos!',W/2,y,20,negro,true,'center');y+=30;
 txt('Comprobante comercial. No sustituye una factura electrónica',W/2,y,12,suave,false,'center');y+=18;txt('de venta autorizada por la DIAN.',W/2,y,12,suave,false,'center');y+=24;
 const final=document.createElement('canvas');final.width=W;final.height=y+10;final.getContext('2d').drawImage(canvas,0,0);return final;
}
async function generarImagenComprobante(v,detalles,pagos,accion='compartir'){
 const negocio=S.negocio||{},cliente=v.clientes||{},barbero=v.barberos||{};
 const total=Number(v.total_venta)||0,pagado=Number(v.total_pagado)||0,saldo=Math.max(0,Number(v.saldo_pendiente??(total-pagado))||0);
 let estado='PENDIENTE';if(v.estado_venta==='ANULADA')estado='ANULADA';else if(saldo<=0||v.estado_venta==='PAGADA')estado='PAGADO';else if(pagado>0)estado='ABONADO';
 const numero='V-'+String(v.id||'').replace(/-/g,'').slice(0,12).toUpperCase();
 const subtotal=Number(v.total_bruto??(detalles||[]).reduce((s,x)=>s+(Number(x.subtotal??(Number(x.cantidad)*Number(x.precio_unitario)))||0),0));
 const descuento=Math.max(0,Number(v.descuento)||0),logo=await cargarLogoComprobante(negocio.logo_url||'./logo-dhbarber.png');
 const datos={fecha:new Intl.DateTimeFormat('es-CO',{dateStyle:'long',timeZone:negocio.zona_horaria||'America/Bogota'}).format(new Date(v.fecha_hora)),numero,estado,cliente,barbero,detalles:detalles||[],pagos:pagos||[],resumen:{subtotal,descuento,total,pagado,saldo}};
 const canvas=await imagenComprobante(datos,logo),blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('El navegador no pudo crear la imagen.')),'image/jpeg',0.94));
 const nombreArchivo='Comprobante-'+String(v.id).slice(0,8).toUpperCase()+'.jpg',archivo=new File([blob],nombreArchivo,{type:'image/jpeg'});
 const telefono=String(cliente.telefono||'').replace(/\D/g,''),numeroTelefono=telefono.length===10?'57'+telefono:telefono;
 const mensaje='Hola '+String(cliente.nombre||'')+', te compartimos el comprobante de tu compra en '+String(negocio.nombre||'DH BARBER')+'. ¡Gracias por preferirnos!';
 if(accion==='compartir'&&navigator.share&&navigator.canShare?.({files:[archivo]})){try{await navigator.share({files:[archivo],title:'Recibo de pago',text:mensaje});return}catch(error){if(error?.name==='AbortError')return}}
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=nombreArchivo;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
 if(accion==='compartir'&&numeroTelefono.length>=7){window.open('https://wa.me/'+numeroTelefono+'?text='+encodeURIComponent(mensaje),'_blank','noopener');toast('Imagen descargada. Adjunta el comprobante en WhatsApp para enviarlo al cliente.',false)}
 else toast('Imagen del comprobante descargada correctamente.',false);
}

function corregirMetodoPago(v,pg){
 const actual=['TRANSFERENCIA','NEQUI'].includes(pg.metodo_pago)?'TRANSFERENCIA':'EFECTIVO',nuevo=actual==='EFECTIVO'?'TRANSFERENCIA':'EFECTIVO',nombre=m=>m==='EFECTIVO'?'Efectivo':'Transferencia · Nequi';
 dlg.innerHTML=`<form id="cmp"><h2>Corregir método de pago</h2><p class="mute">${esc(v.clientes?.nombre||'Cliente de paso')} · ${dinero(pg.valor_pago)}</p>
 <p>Registrado como <strong>${nombre(actual)}</strong>. Se cambiará a <strong>${nombre(nuevo)}</strong>.</p>
 <label for="cmp-motivo">Motivo de la corrección</label><input id="cmp-motivo" maxlength="180" required placeholder="Ej.: Se registró en efectivo y era transferencia">
 <p class="info">El pago no se borra: queda el historial de quién lo cambió y por qué. El dinero se mueve a ${nuevo==='EFECTIVO'?'efectivo':'Nequi'} y deja de contar en ${actual==='EFECTIVO'?'efectivo':'Nequi'}.</p>
 <div class="acts"><button type="button" class="btn sec" id="cmp-x">Cancelar</button><button class="btn" id="cmp-ok">Confirmar corrección</button></div></form>`;
 dlg.showModal();$('#cmp-x').onclick=()=>dlg.close();
 $('#cmp').onsubmit=async e=>{e.preventDefault();const b=$('#cmp-ok');if(b.disabled)return;const m=$('#cmp-motivo').value.trim();if(m.length<3)return toast('Escribe el motivo de la corrección.',true);
  b.disabled=true;const{data,error}=await sb.rpc('corregir_metodo_pago_venta',{p_pago_id:pg.id,p_metodo_nuevo:nuevo,p_motivo:m});
  if(error){b.disabled=false;return toast(traducir(error.message),true)}
  dlg.close();toast(data?.caja_cerrada?'Pago corregido. La caja de esa venta ya estaba cerrada: concilia Efectivo oficina con el dinero real.':'Pago corregido.');ventas()};
}
async function detalleVenta(v){
 const admin=ADM.includes(S.perfil.rol);
 const[rd,rp,rc]=await Promise.all([sb.from('detalle_ventas').select('*').eq('negocio_id',S.perfil.negocio_id).eq('venta_id',v.id),sb.from('pagos').select('*').eq('negocio_id',S.perfil.negocio_id).eq('venta_id',v.id).order('fecha_hora'),admin?sb.from('cajas').select('id,fecha_apertura').eq('negocio_id',S.perfil.negocio_id).eq('estado_caja','ABIERTA').maybeSingle():Promise.resolve({data:null,error:null})]);
 if(rd.error)return toast(traducir(rd.error.message),true);if(rp.error)return toast(traducir(rp.error.message),true);if(rc.error)return toast(traducir(rc.error.message),true);
 const SOLO=S.perfil.rol==='BARBERO'&&!!S.negocio?.barbero_resumen_solo_servicios,d0=rd.data||[],r0=(()=>{const t=Number(v.total_venta)||0,sv=d0.filter(x=>x.tipo_item==='SERVICIO').reduce((a,x)=>a+Number(x.subtotal||0),0);return SOLO&&t>0?Math.min(1,sv/t):1})(),d=SOLO?d0.filter(x=>x.tipo_item==='SERVICIO'):d0,p=(rp.data||[]).map(x=>SOLO?{...x,valor_pago:Number(x.valor_pago)*r0}:x);
 const cajaActiva=rc.data,puedeAnular=!!(admin&&cajaActiva?.id&&v.caja_id===cajaActiva.id&&new Date(v.fecha_hora)>=new Date(cajaActiva.fecha_apertura));
 const abierta=v.estado_venta==='PENDIENTE'&&admin,fila=(a,b,c='')=>`<div class="ln2 ${c}"><span>${a}</span><span>${b}</span></div>`;
 dlg.innerHTML=`<form id="df"><h2>${esc(v.clientes?.nombre||'Cliente de paso')}</h2><p class="mute">${new Date(v.fecha_hora).toLocaleString('es-CO',{dateStyle:'medium',timeStyle:'short'})}${v.barberos?', '+esc(v.barberos.nombre):''}</p>
 ${d.map(x=>fila(x.cantidad+' × '+esc(x.descripcion),dinero(x.subtotal))).join('')}
 ${v.descuento>0&&!SOLO?fila('Descuento','-'+dinero(v.descuento)):''}
 ${fila('Total',dinero(v.total_venta*r0),'tot')}${fila('Pagado',dinero(v.total_pagado*r0))}${fila('Saldo',dinero(v.saldo_pendiente*r0))}
 ${p.length?'<label>Pagos</label>'+p.map(x=>fila(bonito(x.metodo_pago)+', '+hora(x.fecha_hora),dinero(x.valor_pago)+(admin&&v.estado_venta!=='ANULADA'&&x.estado_pago==='REGISTRADO'?' <button type="button" class="btn sec" data-corregir-pago="'+x.id+'" style="padding:2px 10px;margin-left:8px">Corregir</button>':''))).join(''):''}
 ${abierta?`<label for="pg">Registrar otro pago</label><div class="ln"><input id="pg" type="number" min="1" inputmode="decimal" value="${v.saldo_pendiente}"><select id="mp" aria-label="Método"><option value="EFECTIVO">Efectivo</option><option value="TRANSFERENCIA">Transferencia · Nequi</option></select></div><button type="button" class="btn block" id="rp">Registrar pago</button>`:(Number(v.saldo_pendiente)>0&&v.estado_venta!=='ANULADA'?'<p class="info"><strong>Para registrar este pago, abre la caja.</strong> Cuando esté abierta, aquí aparece el botón para cobrar.</p>':'')}
 ${v.estado_venta!=='ANULADA'?'<div class="acts" style="flex-wrap:wrap"><button type="button" class="btn" id="image">Descargar imagen</button><button type="button" class="btn sec" id="shareimage">Compartir imagen</button></div>':''}${admin&&puedeAnular&&v.estado_venta!=='ANULADA'&&v.clientes?.nombre&&Number(v.total_pagado)>0&&S.negocio?.permitir_saldos?'<button type="button" class="btn sec block" id="fiado">Dejar como fiado (revertir el pago)</button>':''}${admin&&v.estado_venta!=='ANULADA'?'<button type="button" class="btn block" id="ed">Editar venta</button>'+(puedeAnular?'<button type="button" class="btn sec block" id="an">Anular venta</button>':'<p class="info">Esta venta pertenece a una caja cerrada, a otro turno o no tiene una caja histórica verificable. No se puede anular desde la caja actual.</p>'):''}
 ${admin&&v.estado_venta==='ANULADA'?'<button type="button" class="btn sec block" id="del-anulada" style="color:#C0272D;border-color:#C0272D">Eliminar venta anulada</button>':''}
 <div class="acts"><button type="button" class="btn sec" id="cx">Cerrar</button></div></form>`;
 dlg.showModal();$('#cx').onclick=()=>dlg.close();
 const delA=$('#del-anulada');if(delA)delA.onclick=async()=>{if(delA.disabled)return;if(!confirm('¿Eliminar definitivamente esta venta anulada? No se puede deshacer.'))return;delA.disabled=true;
  const{error}=await sb.rpc('eliminar_venta_anulada',{p_venta_id:v.id});
  if(error){delA.disabled=false;return toast(traducir(error.message),true)}dlg.close();toast('Venta eliminada');ventas()};
 const ejecutarImagen=(id,accion)=>{const b=$(id);if(!b)return;b.onclick=async()=>{if(b.disabled)return;b.disabled=true;try{await generarImagenComprobante(v,d,p,accion)}catch(error){if(error?.name!=='AbortError')toast('No se pudo generar la imagen: '+(error.message||'Error inesperado'),true)}finally{b.disabled=false}}};
 ejecutarImagen('#image','descargar');ejecutarImagen('#shareimage','compartir');
 if(abierta)$('#rp').onclick=async()=>{const b=$('#rp');if(b.disabled)return;const n=Number($('#pg').value);
  if(!(n>0)||n>v.saldo_pendiente)return toast('El pago debe ser mayor a cero y no superar el saldo.',true);
  b.disabled=true;
  const{error}=await sb.rpc('registrar_abono_venta_transaccional',{p_venta_id:v.id,p_valor:n,p_metodo_pago:$('#mp').value,p_cuenta_id:null});
  if(error){b.disabled=false;return toast(traducir(error.message),true)}dlg.close();toast('Pago registrado');ventas()};
 document.querySelectorAll('[data-corregir-pago]').forEach(btn=>btn.onclick=()=>{const pg=p.find(x=>x.id===btn.dataset.corregirPago);if(pg){dlg.close();corregirMetodoPago(v,pg)}});
 const fi=$('#fiado');if(fi)fi.onclick=async()=>{if(fi.disabled)return;
  const m=prompt('¿Por qué se deja como fiado? El pago registrado se revierte (queda en el historial) y la venta queda pendiente a nombre de '+v.clientes.nombre+'.','Se registró como pagada y era fiado');if(m===null)return;
  fi.disabled=true;const{error}=await sb.rpc('dejar_venta_como_fiado',{p_venta_id:v.id,p_motivo:m.trim()});
  if(error){fi.disabled=false;return toast(traducir(error.message),true)}dlg.close();toast('La venta quedó como fiado, pendiente por cobrar.');ventas()};
 const ed=$('#ed');if(ed)ed.onclick=()=>{dlg.close();editarVenta(v,d)};
 const an=$('#an');if(an)an.onclick=async()=>{const b=$('#an');if(b.disabled)return;if(!confirm('¿Anular esta venta? No se puede deshacer.'))return;b.disabled=true;
  const{error}=await sb.rpc('anular_venta',{p_venta_id:v.id});
  if(error){b.disabled=false;return toast(traducir(error.message),true)}dlg.close();toast('Venta anulada');ventas()};
}


 return { ventas, nuevaVenta, editarVenta };
}
