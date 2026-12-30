// Módulo de caja, gastos y liquidación de comisiones.
export function crearModuloFinanzas(deps) {
 const { $, dlg, sb, S, esc, dinero, hora, bonito, toast, fila2, fm } = deps;
async function caja(){
 const main=$('#main'),nid=S.perfil.negocio_id;
 const {data:cj,error:errorCaja}=await sb.from('cajas').select('*').eq('negocio_id',nid).eq('estado_caja','ABIERTA').maybeSingle();
 if(errorCaja)return toast(errorCaja.message,true);
 if(!cj){
  const[{data:ultima},{data:oficinaRaw}]=await Promise.all([sb.from('cajas').select('id,fecha_cierre,efectivo_contado,diferencia').eq('negocio_id',nid).eq('estado_caja','CERRADA').order('fecha_cierre',{ascending:false}).limit(1),sb.rpc('efectivo_oficina')]);
  const oficina=oficinaRaw==null?null:Number(oficinaRaw),u=ultima?.[0];
  main.innerHTML=`<section class="cash-shell">
   <header class="cash-header"><div><span class="cash-eyebrow">CONTROL FINANCIERO</span><h2>Caja</h2><p>Abre un turno para registrar ventas, gastos y pagos en efectivo.</p></div><div class="cash-head-actions"><button class="btn sec" id="cash-hist">Historial de caja</button><button class="btn sec" id="gs-closed">Registrar gasto</button><span class="cash-state closed"><i></i>Caja cerrada</span></div></header>
   <section class="cash-open-panel"><div class="cash-open-copy"><span class="cash-panel-icon">▣</span><div><h3>Abrir caja</h3><p>Escribe la base con la que empieza el turno. Ese dinero sale del efectivo de la oficina y vuelve a la oficina cuando cierres la caja.</p></div></div>
    <form id="cash-open-form" class="cash-open-form"><label for="si">Base de apertura</label><div class="cash-money-input"><span>$</span><input id="si" type="number" min="0" step="1" value="0" inputmode="decimal" required></div><small class="mute">Efectivo disponible en la oficina: <strong>${oficina===null?'—':dinero(oficina)}</strong>. Tú decides con cuánto abrir.</small><button class="btn" id="ab">Abrir caja</button></form>
   </section>
   ${u?`<p class="cash-last">Último cierre: ${new Date(u.fecha_cierre).toLocaleDateString('es-CO',{day:'numeric',month:'short',year:'numeric'})} · contado ${dinero(u.efectivo_contado??0)}${Number(u.diferencia||0)?' · diferencia '+dinero(u.diferencia):' · cuadrado'}</p>`:''}
   ${u&&S.perfil.rol==='ADMINISTRADOR'?'<section class="cash-open-panel"><div class="cash-open-copy"><span class="cash-panel-icon">↺</span><div><h3>Corregir la última caja</h3><p>Si te equivocaste en un pago o en el conteo, reabre la caja, corrige y vuelve a cerrarla. Queda registrado quién la reabrió y por qué.</p></div></div><button class="btn sec" id="cash-reabrir">Reabrir última caja</button></section>':''}</section>`;
  $('#cash-hist').onclick=historialVista;$('#gs-closed').onclick=()=>gasto();botonGastos($('#gs-closed'));
  const rb=$('#cash-reabrir');if(rb)rb.onclick=()=>{
   dlg.innerHTML=`<form id="rb-form"><h2>Reabrir la última caja</h2><p class="mute">Se anula el cierre anterior (contado ${dinero(u.efectivo_contado??0)}) y la caja vuelve a quedar abierta para corregirla. Al cerrarla de nuevo, el efectivo entra a la oficina con el nuevo conteo.</p><label for="rb-motivo">Motivo</label><input id="rb-motivo" maxlength="180" required placeholder="Ej.: Se pagó una liquidación desde la fuente equivocada"><div class="acts"><button type="button" class="btn sec" id="rb-x">Cancelar</button><button class="btn" id="rb-ok">Reabrir caja</button></div></form>`;
   if(!dlg.open)dlg.showModal();$('#rb-x').onclick=()=>dlg.close();
   $('#rb-form').onsubmit=async e=>{e.preventDefault();const b=$('#rb-ok'),m=$('#rb-motivo').value.trim();if(b.disabled)return;if(m.length<3)return toast('Escribe el motivo.',true);b.disabled=true;
    const{error}=await sb.rpc('reabrir_caja',{p_caja_id:u.id,p_motivo:m});if(error){b.disabled=false;return toast(traducir(error.message),true)}
    dlg.close();toast('Caja reabierta. Haz las correcciones y ciérrala de nuevo.');caja()};
  };
  $('#cash-open-form').onsubmit=async e=>{e.preventDefault();const b=$('#ab');if(b.disabled)return;const inicial=Number($('#si').value);if(!Number.isFinite(inicial)||inicial<0)return toast('La base debe ser un valor válido y no negativo.',true);if(oficina!==null&&inicial>oficina)return toast('La base ('+dinero(inicial)+') supera el efectivo disponible en la oficina ('+dinero(oficina)+'). Ajusta el saldo en Cuentas o baja la base.',true);b.disabled=true;const{error}=await sb.rpc('abrir_caja_transaccional',{p_saldo_inicial:inicial});if(error){b.disabled=false;return toast(error.message,true)}toast('Caja abierta. La base salió del efectivo de la oficina.');caja()};
  return;
 }
 const[rp,rg,rc]=await Promise.all([
  sb.from('pagos').select('valor_pago,metodo_pago,fecha_hora,cuentas(nombre,detalle),ventas(estado_venta,conservar_ingreso_anulacion,clientes(nombre))').eq('negocio_id',nid).eq('estado_pago','REGISTRADO').gte('fecha_hora',cj.fecha_apertura).order('fecha_hora',{ascending:false}),
  sb.from('gastos').select('*').eq('negocio_id',nid).eq('caja_id',cj.id).eq('estado_gasto','REGISTRADO').order('fecha_hora',{ascending:false}),
  sb.from('pagos_compras_inventario').select('valor_pago,metodo_pago,fecha_pago,compra_id').eq('negocio_id',nid).eq('caja_id',cj.id).order('fecha_pago',{ascending:false})
 ]);
 // Gastos pagados desde una cuenta (transferencia): no salen del efectivo de la caja, se listan solo para consultarlos y no suman a sus totales.
 const rge=await sb.from('gastos').select('fecha_hora,categoria_gasto,descripcion,valor,metodo_pago,proveedor,cuentas(nombre)').eq('negocio_id',nid).is('caja_id',null).neq('metodo_pago','EFECTIVO').eq('estado_gasto','REGISTRADO').gte('fecha_hora',cj.fecha_apertura).order('fecha_hora',{ascending:false});
 // Destino: gastos por transferencia de HOY (día calendario), solo para consultar; no suman a ningún total.
 let gTrHoy=[];
 if(S.negocio?.detalle_gastos_anticipos){
  const ini=fechaLiquidacion()+'T00:00:00-05:00';
  const rgd=await sb.from('gastos').select('fecha_hora,categoria_gasto,descripcion,valor,metodo_pago,proveedor,cuentas(nombre)').eq('negocio_id',nid).is('caja_id',null).neq('metodo_pago','EFECTIVO').eq('estado_gasto','REGISTRADO').gte('fecha_hora',ini).order('fecha_hora',{ascending:false});
  gTrHoy=(rgd&&!rgd.error&&rgd.data)||[];
 }
 if(rp.error)return toast('No fue posible cargar los ingresos de caja: '+rp.error.message,true);
 if(rg.error)return toast('No fue posible cargar los gastos de caja: '+rg.error.message,true);
 if(rc.error)return toast('No fue posible consultar los pagos de compras: '+rc.error.message,true);
 const pg=rp.data||[],gs=rg.data||[],pc=rc.data||[];
 const ingresos=pg.filter(p=>p.ventas?.estado_venta!=='ANULADA'||p.ventas?.conservar_ingreso_anulacion===true);
 const por={};ingresos.forEach(p=>por[p.metodo_pago]=(por[p.metodo_pago]||0)+Number(p.valor_pago));
 const suma=(arr,key)=>arr.reduce((s,x)=>s+Number(x[key]||0),0);
 const totalIngresos=suma(ingresos,'valor_pago'),totalGastos=suma(gs,'valor'),totalCompras=suma(pc,'valor_pago');
 const gEf=gs.filter(g=>g.metodo_pago==='EFECTIVO').reduce((s,g)=>s+Number(g.valor),0);
 const cEf=pc.filter(p=>p.metodo_pago==='EFECTIVO').reduce((s,p)=>s+Number(p.valor_pago),0);
 const gTr=gs.filter(g=>g.metodo_pago!=='EFECTIVO').reduce((s,g)=>s+Number(g.valor),0)+pc.filter(p=>p.metodo_pago!=='EFECTIVO').reduce((s,p)=>s+Number(p.valor_pago),0);
 const esp=Number(cj.saldo_inicial)+(por.EFECTIVO||0)-gEf-cEf;
 const totalEgresos=totalGastos+totalCompras;
 const fechaApertura=new Date(cj.fecha_apertura);
 const fmtFecha=d=>new Date(d).toLocaleString('es-CO',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'});
 const movimientos=[
  ...ingresos.map(p=>({tipo:'ingreso',fecha:p.fecha_hora,metodo:p.metodo_pago,valor:Number(p.valor_pago),titulo:p.ventas?.clientes?.nombre||'Cliente de paso',detalle:'Venta · '+bonito(p.metodo_pago),cuenta:p.cuentas?.nombre||''})),
  ...gs.map(g=>({tipo:'gasto',fecha:g.fecha_hora,metodo:g.metodo_pago,valor:Number(g.valor),titulo:g.descripcion||bonito(g.categoria_gasto),detalle:'Gasto · '+bonito(g.categoria_gasto),cuenta:g.proveedor||''})),
  ...((rge&&!rge.error&&rge.data)||[]).map(g=>({tipo:'gasto',fecha:g.fecha_hora,metodo:g.metodo_pago,valor:Number(g.valor),titulo:g.descripcion||bonito(g.categoria_gasto),detalle:'Gasto · '+bonito(g.categoria_gasto)+' · pagado desde '+(g.cuentas?.nombre||'transferencia')+' (no sale de la caja)',cuenta:g.proveedor||''})),
  ...pc.map(p=>({tipo:'compra',fecha:p.fecha_pago,metodo:p.metodo_pago,valor:Number(p.valor_pago),titulo:'Pago a proveedor',detalle:'Compra · '+String(p.compra_id||'').slice(0,8),cuenta:''}))
 ].sort((a,b)=>new Date(b.fecha)-new Date(a.fecha));
 const totalMovimientos=movimientos.length;
 // Ventas del turno separadas en servicios y productos (si falla la consulta, la caja sigue funcionando sin este bloque)
 const rv=await sb.from('detalle_ventas').select('id,tipo_item,descripcion,cantidad,subtotal,costo_unitario,comision_generada,ventas!inner(id,estado_venta,fecha_hora,descuento,clientes(nombre))').eq('negocio_id',nid).gte('ventas.fecha_hora',cj.fecha_apertura).neq('ventas.estado_venta','ANULADA').order('id');
 const dv=rv.error?[]:(rv.data||[]);
 const lineasS=dv.filter(x=>x.tipo_item==='SERVICIO'),lineasP=dv.filter(x=>x.tipo_item==='PRODUCTO');
 const vServ=suma(lineasS,'subtotal'),vProd=suma(lineasP,'subtotal'),udsProd=suma(lineasP,'cantidad');
 const costoProd=lineasP.reduce((t,x)=>t+Number(x.costo_unitario||0)*Number(x.cantidad||0),0),gananciaProd=vProd-costoProd;
 const ventasTurno=new Map();dv.forEach(x=>{if(x.ventas?.id)ventasTurno.set(x.ventas.id,Number(x.ventas.descuento||0))});
 const descTurno=[...ventasTurno.values()].reduce((t,n)=>t+n,0),totalVentasTurno=vServ+vProd-descTurno;
 const filaVenta=x=>{const esP=x.tipo_item==='PRODUCTO',cant=Number(x.cantidad||0),venta=Number(x.subtotal||0),costo=Number(x.costo_unitario||0)*cant;
  return {esP,titulo:(x.descripcion||(esP?'Producto':'Servicio'))+(esP?' × '+cant:''),fecha:x.ventas?.fecha_hora,cliente:x.ventas?.clientes?.nombre||'Cliente de paso',venta,costo,ganancia:venta-costo}};
 const htmlVentas=lista=>lista.length?lista.map(x=>{const r=filaVenta(x);return '<article class="cash-movement"><span class="cash-movement-icon '+(r.esP?'compra':'ingreso')+'">'+(r.esP?'▤':'✂')+'</span><span class="cash-movement-info"><strong>'+esc(r.titulo)+'</strong><small>'+(r.esP?'Producto · vendido '+dinero(r.venta)+' · costo de compra '+dinero(r.costo)+' · <b>ganancia '+dinero(r.ganancia)+'</b>':'Servicio')+' · '+esc(r.cliente)+'</small><small>'+(r.fecha?fmtFecha(r.fecha):'')+'</small></span><strong class="cash-movement-value positive">'+dinero(r.venta)+'</strong></article>'}).join(''):'<div class="cash-empty"><span>↔</span><strong>No hay ventas para mostrar</strong><p>Las ventas de servicios y productos del turno aparecerán aquí.</p></div>';
 const htmlMovimientos=lista=>lista.length?lista.map(m=>'<article class="cash-movement"><span class="cash-movement-icon '+m.tipo+'">'+(m.tipo==='ingreso'?'↙':m.tipo==='gasto'?'↗':'▤')+'</span><span class="cash-movement-info"><strong>'+esc(m.titulo)+'</strong><small>'+esc(m.detalle)+(m.cuenta?' · '+esc(m.cuenta):'')+'</small><small>'+fmtFecha(m.fecha)+'</small></span><strong class="cash-movement-value '+(m.tipo==='ingreso'?'positive':'negative')+'">'+(m.tipo==='ingreso'?'+':'−')+dinero(m.valor)+'</strong></article>').join(''):'<div class="cash-empty"><span>↔</span><strong>No hay movimientos para mostrar</strong><p>Los ingresos, gastos y pagos a proveedores aparecerán aquí durante el turno.</p></div>';
 const trans=ingresos.filter(p=>p.metodo_pago==='TRANSFERENCIA'),totalTrans=suma(trans,'valor_pago');
 main.innerHTML=`<section class="cash-shell">
  <header class="cash-header"><div><span class="cash-eyebrow">CONTROL FINANCIERO</span><h2>Caja del turno</h2><p>Abierta el ${fmtFecha(cj.fecha_apertura)} · Base de apertura ${dinero(cj.saldo_inicial)}</p></div><div class="cash-head-actions"><button class="btn sec" id="cash-hist">Historial de caja</button><span class="cash-state open"><i></i>En operación</span></div></header>
  <section class="cash-metrics">
   <article class="cash-metric cash-metric-primary"><span class="cash-metric-label">Efectivo que debe haber en el cajón</span><strong>${dinero(esp)}</strong><small>Base + cobros en efectivo − gastos y pagos en efectivo</small></article>
   <article class="cash-metric"><span class="cash-metric-label">Cobrado en efectivo</span><strong>${dinero(por.EFECTIVO||0)}</strong><small>Entra a la cuenta al cerrar la caja</small></article>
   <article class="cash-metric"><span class="cash-metric-label">Recibido por transferencia</span><strong>${dinero(totalTrans)}</strong><small>Ya está en la cuenta, no en el cajón</small></article>
   <article class="cash-metric"><span class="cash-metric-label">Egresos del turno</span><strong>${dinero(totalEgresos)}</strong><small>Gastos y pagos a proveedores</small></article>
  </section>
  <section class="cash-balance-panel"><div class="cash-section-heading"><div><span class="cash-eyebrow">ARQUEO DE EFECTIVO</span><h3>Efectivo del cajón</h3></div><span class="cash-balance-badge">Solo efectivo</span></div>
   <div class="cash-balance-lines">
    <div><span>Base de apertura <small>(salió del efectivo de la oficina)</small></span><strong>${dinero(cj.saldo_inicial)}</strong></div>
    <div><span>Cobros en efectivo</span><strong class="positive">+${dinero(por.EFECTIVO||0)}</strong></div>
    <div${S.negocio?.detalle_gastos_anticipos?' id="cash-gastos-ef" role="button" tabindex="0" style="cursor:pointer"':''}><span>Gastos pagados en efectivo${S.negocio?.detalle_gastos_anticipos?' <small>(toca para ver cuáles)</small>':''}</span><strong class="negative">−${dinero(gEf)}</strong></div>
    <div><span>Compras pagadas en efectivo</span><strong class="negative">−${dinero(cEf)}</strong></div>
    <div class="cash-balance-total"><span>Efectivo que debe haber</span><strong>${dinero(esp)}</strong></div>
   </div>
  </section>
  <section class="cash-balance-panel"><div class="cash-section-heading"><div><span class="cash-eyebrow">TRANSFERENCIAS</span><h3>Recibido hoy por transferencia</h3></div><span class="cash-count">${trans.length} pago${trans.length===1?'':'s'}</span></div>
   ${bloqueTransferencias(ingresos,'Entran directo a la cuenta Nequi. Compáralas con tu cuenta al cerrar la caja.')}
   <div class="cash-balance-lines" style="margin-top:12px">
    <div><span>Recibido por transferencia en el turno</span><strong class="positive">+${dinero(totalTrans)}</strong></div>
    <div><span>Pagado por transferencia en el turno <small>(liquidaciones, retiros, proveedores)</small></span><strong class="negative">−${dinero(gTr)}</strong></div>
    ${S.negocio?.detalle_gastos_anticipos?`<div id="cash-gastos-tr" role="button" tabindex="0" style="cursor:pointer"><span>Gastos por transferencia de hoy <small>(toca para ver cuáles)</small></span><strong class="negative">−${dinero(gTrHoy.reduce((t,g)=>t+Number(g.valor||0),0))}</strong></div>`:''}
    <div class="cash-balance-total"><span>Movimiento neto de la cuenta en el turno</span><strong>${dinero(totalTrans-gTr)}</strong></div>
    <div><span>Saldo de la cuenta según el sistema</span><strong id="cash-saldo-digital">…</strong></div>
   </div>
  </section>
  <section class="cash-balance-panel"><div class="cash-section-heading"><div><span class="cash-eyebrow">VENTAS DEL TURNO</span><h3>Servicios y productos</h3></div><span class="cash-count">${ventasTurno.size} venta${ventasTurno.size===1?'':'s'}</span></div>
   <div class="cash-balance-lines">
    <div><span>Servicios <small>(${lineasS.length})</small></span><strong class="positive">+${dinero(vServ)}</strong></div>
    <div><span>Productos <small>(${udsProd} unidad${udsProd===1?'':'es'})</small></span><strong class="positive">+${dinero(vProd)}</strong></div>
    ${descTurno>0?`<div><span>Descuentos</span><strong class="negative">−${dinero(descTurno)}</strong></div>`:''}
    <div class="cash-balance-total"><span>Total vendido en el turno</span><strong>${dinero(totalVentasTurno)}</strong></div>
    <div><span>Costo de compra de los productos vendidos</span><strong class="negative">−${dinero(costoProd)}</strong></div>
    <div><span><b>Ganancia en productos</b> <small>(vendido − costo de compra)</small></span><strong class="${gananciaProd<0?'negative':'positive'}">${dinero(gananciaProd)}</strong></div>
   </div>
   ${rv.error?'<p class="cash-close-hint">No fue posible cargar el detalle de ventas por tipo. El resto de la caja no se ve afectado.</p>':''}
  </section>
  <details class="cash-movements-section cash-fold"><summary><span><span class="cash-eyebrow">DETALLE DE VENTAS</span><strong>Servicios y productos vendidos</strong></span><span class="cash-count">${dv.length} línea${dv.length===1?'':'s'}</span></summary>
   <div class="cash-movement-toolbar"><label for="cash-vfilter">Mostrar<select id="cash-vfilter"><option value="todos">Todo</option><option value="SERVICIO">Solo servicios</option><option value="PRODUCTO">Solo productos</option></select></label><span>Productos: se muestra lo vendido, el costo de compra y la ganancia.</span></div>
   <div class="cash-movement-list" id="cash-venta-list">${htmlVentas(dv)}</div>
  </details>
  <details class="cash-movements-section cash-fold"><summary><span><span class="cash-eyebrow">DETALLE DEL TURNO</span><strong>Movimientos de caja</strong></span><span class="cash-count" id="cash-movement-count">${totalMovimientos} movimientos</span></summary>
   <div class="cash-movement-toolbar"><label for="cash-filter">Mostrar<select id="cash-filter"><option value="todos">Todos los movimientos</option><option value="ingreso">Ingresos</option><option value="gasto">Gastos</option><option value="compra">Pagos a proveedores</option><option value="m:EFECTIVO">Solo efectivo</option><option value="m:TRANSFERENCIA">Solo transferencia / cuenta digital</option></select></label><span>Del más reciente al más antiguo</span></div>
   <div class="cash-movement-list" id="cash-movement-list">${htmlMovimientos(movimientos)}</div>
  </details>
  <footer class="cash-actions"><div><strong>¿Terminaste el turno?</strong><small>Al cerrar, el efectivo contado entra a la cuenta Efectivo oficina.</small></div><div><button class="btn sec" id="gs">＋ Registrar gasto</button><button class="btn cash-close-button" id="ce">Realizar cierre de caja</button></div></footer>
 </section>`;
 $('#cash-hist').onclick=historialVista;
 const gastosTr=$('#cash-gastos-tr');
 if(gastosTr)gastosTr.onclick=()=>{const tot=gTrHoy.reduce((t,g)=>t+Number(g.valor||0),0);
  dlg.innerHTML='<div><h2>Gastos por transferencia de hoy</h2><div class="cash-movement-list" style="max-height:60vh;overflow:auto">'+(gTrHoy.length?gTrHoy.map(g=>'<article class="cash-movement"><span class="cash-movement-icon gasto">↗</span><span class="cash-movement-info"><strong>'+esc(g.descripcion||bonito(g.categoria_gasto))+'</strong><small>'+esc(bonito(g.categoria_gasto||'Gasto'))+' · '+fmtFecha(g.fecha_hora)+(g.cuentas?.nombre?' · '+esc(g.cuentas.nombre):'')+'</small></span><strong class="negative">−'+dinero(g.valor)+'</strong></article>').join(''):'<p class="mute">Hoy no hay gastos por transferencia.</p>')+'</div><p style="margin-top:10px"><strong>Total: '+dinero(tot)+'</strong></p><div class="acts"><button type="button" class="btn" id="gtrx">Cerrar</button></div></div>';
  dlg.showModal();$('#gtrx').onclick=()=>dlg.close()};
 const gastosEf=$('#cash-gastos-ef');
 if(gastosEf)gastosEf.onclick=()=>{const l=movimientos.filter(m=>m.tipo==='gasto'&&m.metodo==='EFECTIVO');
  dlg.innerHTML='<div><h2>Gastos en efectivo del turno</h2><div class="cash-movement-list" style="max-height:60vh;overflow:auto">'+(l.length?htmlMovimientos(l):'<p class="mute">No hay gastos en efectivo en este turno.</p>')+'</div><p style="margin-top:10px"><strong>Total: '+dinero(gEf)+'</strong></p><div class="acts"><button type="button" class="btn" id="gefx">Cerrar</button></div></div>';
  dlg.showModal();$('#gefx').onclick=()=>dlg.close()};
 saldoDigital().then(v=>{const e=$('#cash-saldo-digital');if(e)e.textContent=v===null?'—':dinero(v)});
 $('#gs').onclick=()=>gasto(cj);botonGastos($('#gs'));
 const filtrar=()=>{const filtro=$('#cash-filter').value,lista=movimientos.filter(m=>filtro==='todos'||(filtro.startsWith('m:')?(filtro==='m:EFECTIVO'?m.metodo==='EFECTIVO':m.metodo!=='EFECTIVO'):m.tipo===filtro));$('#cash-movement-list').innerHTML=htmlMovimientos(lista);$('#cash-movement-count').textContent=lista.length+' movimientos'};
 $('#cash-filter').onchange=filtrar;
 $('#cash-vfilter').onchange=e=>{const t=e.target.value;$('#cash-venta-list').innerHTML=htmlVentas(dv.filter(x=>t==='todos'||x.tipo_item===t))};
 $('#ce').onclick=()=>{
  dlg.innerHTML=`<form id="df" class="cash-close-form"><header><span class="cash-eyebrow">CIERRE DE TURNO</span><h2>Arqueo y cierre de caja</h2><p>Cuenta únicamente el efectivo físico que tienes en el cajón.</p></header>
   <div class="cash-close-summary"><span>Efectivo esperado</span><strong>${dinero(esp)}</strong></div>
   <p class="cash-close-hint" style="margin-top:8px">Ventas del turno: servicios <strong>${dinero(vServ)}</strong> · productos <strong>${dinero(vProd)}</strong> (ganancia en productos ${dinero(gananciaProd)}). Solo informativo.</p>
   ${'<p class="cash-close-hint" style="margin-top:8px">Transferencias recibidas en el turno (compáralas con tu cuenta Nequi):</p>'+bloqueTransferencias(ingresos,'Solo informativo: ya están en la cuenta, no se cuentan en el arqueo del efectivo.')}
   <label for="ct">Efectivo contado físicamente</label><input id="ct" type="number" min="0" step="1" inputmode="decimal" placeholder="Escribe el valor contado" required>
   <div class="cash-close-difference" id="cash-difference"><span>Diferencia</span><strong>Ingresa el efectivo contado</strong></div>
   <label for="co">Observaciones del cierre <small>(opcional)</small></label><textarea id="co" rows="3" placeholder="Anota novedades, faltantes o sobrantes..."></textarea>
   <div class="cash-close-hint">Al confirmar, <strong>lo contado entra a la cuenta Efectivo oficina</strong>. La base de apertura (${dinero(cj.saldo_inicial)}) ya había salido de esa cuenta.</div><div class="cash-close-hint">Si el efectivo contado no coincide con el esperado, la diferencia quedará registrada para consulta posterior.</div>
   <div class="acts"><button type="button" class="btn sec" id="cx">Volver</button><button class="btn" id="cash-confirm-close">Confirmar cierre</button></div></form>`;
  dlg.showModal();$('#cx').onclick=()=>dlg.close();
  const diferencia=()=>{const valor=$('#ct').value,box=$('#cash-difference');if(valor===''){box.innerHTML='<span>Diferencia</span><strong>Ingresa el efectivo contado</strong>';return}const n=Number(valor),d=n-esp;if(!Number.isFinite(n)||n<0){box.innerHTML='<span>Diferencia</span><strong>Valor no válido</strong>';return}box.innerHTML='<span>'+(d===0?'Caja cuadrada':d>0?'Sobrante':'Faltante')+'</span><strong class="'+(d===0?'balanced':d>0?'positive':'negative')+'">'+(d>0?'+':'')+dinero(d)+'</strong>'};
  $('#ct').oninput=diferencia;
  let cerrando=false;$('#df').onsubmit=async e=>{e.preventDefault();if(cerrando)return;cerrando=true;const boton=$('#cash-confirm-close');if(boton)boton.disabled=true;const n=Number($('#ct').value);if($('#ct').value===''||!Number.isFinite(n)||n<0){cerrando=false;if(boton)boton.disabled=false;return toast('El efectivo contado debe ser un valor válido y no negativo.',true)}
   const{error}=await sb.rpc('cerrar_caja_transaccional',{p_caja_id:cj.id,p_efectivo_contado:n,p_efectivo_esperado:esp,p_observaciones:$('#co').value.trim()||null});
   if(error){cerrando=false;if(boton)boton.disabled=false;return toast(error.message,true)}dlg.close();toast('Caja cerrada correctamente');caja()};
 };
}
async function historialVista(){
 $('#main').innerHTML='<section class="cash-shell"><header class="cash-header"><div><button class="ct-back" id="cash-back">← Volver a Caja</button><span class="cash-eyebrow">CONSULTAS E INFORMES</span><h2>Historial de caja</h2></div></header></section>';
 $('#cash-back').onclick=caja;
 await historialCaja();
}
async function historialCaja(){
 const shell=document.querySelector('#main .cash-shell');if(!shell)return;
 const fechaLocal=d=>{const x=new Date(d.getTime()-d.getTimezoneOffset()*60000);return x.toISOString().slice(0,10)};
 const hoy=new Date(),fin=fechaLocal(hoy),inicioDate=new Date(hoy);inicioDate.setDate(inicioDate.getDate()-6);const inicio=fechaLocal(inicioDate);
 const section=document.createElement('section');section.className='cash-history cash-report';
 section.innerHTML='<div class="cash-section-heading"><div><span class="cash-eyebrow">CONSULTAS E INFORMES</span><h3>Historial de caja y movimientos</h3><p class="cash-report-subtitle">Consulta ingresos, egresos y cierres anteriores sin modificar los registros.</p></div><span class="cash-count">Por período</span></div>'+
 '<form class="cash-report-filters" id="cash-report-form"><label>Desde<input type="date" name="desde" value="'+inicio+'" required></label><label>Hasta<input type="date" name="hasta" value="'+fin+'" required></label>'+
 '<div class="cash-report-presets"><button type="button" class="btn sec" data-cash-period="hoy">Hoy</button><button type="button" class="btn sec" data-cash-period="7">7 días</button><button type="button" class="btn sec" data-cash-period="30">30 días</button><button type="button" class="btn sec" data-cash-period="mes">Este mes</button></div><button class="btn" type="submit">Consultar</button></form>'+
 '<div id="cash-report-results"><div class="cash-empty compact">Preparando consulta…</div></div>';
 shell.append(section);
 const form=section.querySelector('#cash-report-form'),results=section.querySelector('#cash-report-results');
 const fechaISO=d=>{const x=new Date(d.getTime()-d.getTimezoneOffset()*60000);return x.toISOString().slice(0,10)};
 const fechaMostrar=d=>new Date(d).toLocaleString('es-CO',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
 const csvCell=v=>'"'+String(v??'').replace(/"/g,'""')+'"';let ultimaConsulta=[];
 async function consultar(){
  const desde=form.elements.desde.value,hasta=form.elements.hasta.value;
  if(!desde||!hasta||desde>hasta)return toast('Verifica el rango de fechas: la fecha inicial no puede ser posterior a la final.',true);
  const inicioUTC=new Date(desde+'T00:00:00').toISOString(),finDate=new Date(hasta+'T00:00:00');finDate.setDate(finDate.getDate()+1);const finUTC=finDate.toISOString(),nid=S.perfil.negocio_id;
  results.innerHTML='<div class="cash-empty compact">Consultando movimientos del período…</div>';
  const traerTodo=async crear=>{
   const acumulado=[];let desde=0,lote=[];
   do{const{data,error}=await crear().range(desde,desde+999);if(error)throw error;lote=data||[];acumulado.push(...lote);desde+=lote.length}while(lote.length===1000);
   return acumulado;
  };
  let cajas=[],pagos=[],gastos=[],compras=[];
  try{
   const [abiertasPorInicio,cerradasPorCierre,p,g,pc]=await Promise.all([
    traerTodo(()=>sb.from('cajas').select('*').eq('negocio_id',nid).gte('fecha_apertura',inicioUTC).lt('fecha_apertura',finUTC).order('fecha_apertura',{ascending:false})),
    traerTodo(()=>sb.from('cajas').select('*').eq('negocio_id',nid).eq('estado_caja','CERRADA').gte('fecha_cierre',inicioUTC).lt('fecha_cierre',finUTC).order('fecha_cierre',{ascending:false})),
    traerTodo(()=>sb.from('pagos').select('valor_pago,metodo_pago,fecha_hora,estado_pago,ventas(estado_venta,conservar_ingreso_anulacion,clientes(nombre))').eq('negocio_id',nid).eq('estado_pago','REGISTRADO').gte('fecha_hora',inicioUTC).lt('fecha_hora',finUTC).order('fecha_hora',{ascending:false})),
    traerTodo(()=>sb.from('gastos').select('valor,metodo_pago,fecha_hora,descripcion,categoria_gasto,proveedor,estado_gasto,caja_id').eq('negocio_id',nid).eq('estado_gasto','REGISTRADO').gte('fecha_hora',inicioUTC).lt('fecha_hora',finUTC).order('fecha_hora',{ascending:false})),
    traerTodo(()=>sb.from('pagos_compras_inventario').select('valor_pago,metodo_pago,fecha_pago,compra_id,caja_id').eq('negocio_id',nid).gte('fecha_pago',inicioUTC).lt('fecha_pago',finUTC).order('fecha_pago',{ascending:false}))
   ]);
   const unicas=new Map();[...abiertasPorInicio,...cerradasPorCierre].forEach(c=>unicas.set(c.id,c));cajas=[...unicas.values()].sort((a,b)=>new Date(b.fecha_apertura)-new Date(a.fecha_apertura));
   pagos=p;gastos=g;compras=pc;
  }catch(error){results.innerHTML='<div class="cash-empty"><strong>No fue posible consultar el historial</strong><p>'+esc(error.message||'Error de consulta')+'</p></div>';return}
  const movimientos=[
   ...pagos.map(p=>({fecha:p.fecha_hora,tipo:'Ingreso',concepto:p.ventas?.clientes?.nombre||'Cliente de paso',metodo:p.metodo_pago,valor:Number(p.valor_pago),caja:'No asignada'})),
   ...gastos.map(g=>({fecha:g.fecha_hora,tipo:'Gasto',concepto:g.descripcion||bonito(g.categoria_gasto),metodo:g.metodo_pago,valor:-Number(g.valor),caja:g.caja_id||'No asignada'})),
   ...compras.map(p=>({fecha:p.fecha_pago,tipo:'Pago a proveedor',concepto:'Compra '+String(p.compra_id||'').slice(0,8),metodo:p.metodo_pago,valor:-Number(p.valor_pago),caja:p.caja_id||'No asignada'}))
  ].sort((a,b)=>new Date(b.fecha)-new Date(a.fecha));
  const totalIngresos=pagos.reduce((s,p)=>s+Number(p.valor_pago||0),0),totalGastos=gastos.reduce((s,g)=>s+Number(g.valor||0),0),totalCompras=compras.reduce((s,p)=>s+Number(p.valor_pago||0),0),totalEgresos=totalGastos+totalCompras;
  const porMetodo={};pagos.forEach(p=>porMetodo[p.metodo_pago]=(porMetodo[p.metodo_pago]||0)+Number(p.valor_pago||0));ultimaConsulta=movimientos;
  const tarjetas=cajas.length?cajas.map(c=>{const d=Number(c.diferencia||0);return '<article class="cash-history-card"><div class="cash-history-top"><strong>'+fechaMostrar(c.fecha_apertura)+'</strong><span class="cash-difference '+(c.estado_caja==='ABIERTA'?'balanced':d===0?'balanced':d>0?'surplus':'shortage')+'">'+(c.estado_caja==='ABIERTA'?'Abierta':(d>0?'+':'')+dinero(d))+'</span></div><div class="cash-history-values"><span><small>Saldo inicial</small><strong>'+dinero(c.saldo_inicial)+'</strong></span><span><small>Efectivo esperado</small><strong>'+dinero(c.efectivo_esperado??0)+'</strong></span><span><small>Efectivo contado</small><strong>'+dinero(c.efectivo_contado??0)+'</strong></span><span><small>Cierre</small><strong>'+(c.fecha_cierre?fechaMostrar(c.fecha_cierre):'En curso')+'</strong></span></div><small class="cash-history-note">'+esc(c.observaciones||'Sin observaciones')+'</small></article>'}).join(''):'<div class="cash-empty compact">No hay aperturas de caja en este período.</div>';
  const detalle=movimientos.length?movimientos.map(m=>'<article class="cash-movement"><span class="cash-movement-icon '+(m.valor>=0?'ingreso':'gasto')+'">'+(m.valor>=0?'↙':'↗')+'</span><span class="cash-movement-info"><strong>'+esc(m.concepto)+'</strong><small>'+esc(m.tipo)+' · '+esc(bonito(m.metodo||''))+'</small><small>'+fechaMostrar(m.fecha)+'</small></span><strong class="cash-movement-value '+(m.valor>=0?'positive':'negative')+'">'+(m.valor>=0?'+':'−')+dinero(Math.abs(m.valor))+'</strong></article>').join(''):'<div class="cash-empty compact">No hay movimientos en el período seleccionado.</div>';
  results.innerHTML='<div class="cash-report-metrics"><article><small>Ingresos</small><strong>'+dinero(totalIngresos)+'</strong><span>'+pagos.length+' pagos válidos</span></article><article><small>Egresos</small><strong>'+dinero(totalEgresos)+'</strong><span>Gastos y pagos a proveedores</span></article><article><small>Balance neto</small><strong class="'+(totalIngresos-totalEgresos>=0?'positive':'negative')+'">'+dinero(totalIngresos-totalEgresos)+'</strong><span>Ingresos menos egresos</span></article><article><small>Cierres / aperturas</small><strong>'+cajas.length+'</strong><span>'+cajas.filter(c=>c.estado_caja==='CERRADA').length+' cerradas · '+cajas.filter(c=>c.estado_caja==='ABIERTA').length+' abiertas</span></article></div>'+
   '<div class="cash-report-methods"><strong>Ingresos por medio de pago</strong>'+(Object.entries(porMetodo).length?Object.entries(porMetodo).map(([m,v])=>'<span>'+esc(bonito(m))+' <b>'+dinero(v)+'</b></span>').join(''):'<small>Sin ingresos registrados</small>')+'</div>'+
   '<div class="cash-report-subsection"><div class="cash-section-heading"><div><span class="cash-eyebrow">TURNOS</span><h4>Aperturas y cierres</h4></div><span class="cash-count">'+cajas.length+' registros</span></div><div class="cash-history-grid">'+tarjetas+'</div></div>'+
   '<div class="cash-report-subsection"><div class="cash-section-heading"><div><span class="cash-eyebrow">DETALLE</span><h4>Movimientos del período</h4></div><button type="button" class="btn sec" id="cash-export">Exportar CSV</button></div><div class="cash-movement-list">'+detalle+'</div></div>';
  const exportar=results.querySelector('#cash-export');if(exportar)exportar.onclick=()=>{
   const filas=[['Fecha','Tipo','Concepto','Método de pago','Valor','Caja'],...ultimaConsulta.map(m=>[fechaMostrar(m.fecha),m.tipo,m.concepto,m.metodo,m.valor,m.caja])];
   const contenido='\uFEFF'+filas.map(f=>f.map(csvCell).join(';')).join('\r\n'),url=URL.createObjectURL(new Blob([contenido],{type:'text/csv;charset=utf-8;'})),a=document.createElement('a');a.href=url;a.download='caja_'+desde+'_a_'+hasta+'.csv';a.click();URL.revokeObjectURL(url);
  };
 }
 form.onsubmit=async e=>{e.preventDefault();await consultar()};
 section.querySelectorAll('[data-cash-period]').forEach(b=>b.onclick=()=>{
  const ahora=new Date(),modo=b.dataset.cashPeriod;let desde=new Date(ahora);
  if(modo==='mes')desde=new Date(ahora.getFullYear(),ahora.getMonth(),1);else if(modo!=='hoy')desde.setDate(desde.getDate()-Number(modo)+1);
  form.elements.desde.value=fechaISO(desde);form.elements.hasta.value=fechaISO(ahora);consultar();
 });
 await consultar();
}
// Editar / anular gastos (solo negocios con gastos_editables, p. ej. Destino Barber).
function botonGastos(ref){
 if(!ref||!S.negocio?.gastos_editables||!['ADMINISTRADOR','SUPERVISOR'].includes(S.perfil.rol))return;
 const b=document.createElement('button');b.type='button';b.className='btn sec';b.id='gs-gestion';b.textContent='Editar o anular gastos';
 ref.before(b);b.onclick=gestionGastos;
}
async function gestionGastos(){
 const nid=S.perfil.negocio_id,desde=new Date(Date.now()-30*864e5).toISOString();
 const[rg,rc]=await Promise.all([
  sb.from('gastos').select('id,fecha_hora,categoria_gasto,descripcion,valor,metodo_pago,proveedor,caja_id,cuenta_id').eq('negocio_id',nid).eq('estado_gasto','REGISTRADO').gte('fecha_hora',desde).order('fecha_hora',{ascending:false}).limit(200),
  sb.from('cajas').select('id').eq('negocio_id',nid).eq('estado_caja','ABIERTA').maybeSingle()
 ]);
 if(rg.error)return toast('No fue posible cargar los gastos: '+traducir(rg.error.message),true);
 const ids=(rg.data||[]).map(g=>g.id),rl=ids.length?await sb.from('movimientos_liquidacion_barbero').select('gasto_id').eq('negocio_id',nid).in('gasto_id',ids):{data:[]},deLiquidacion=new Set((rl.data||[]).map(x=>x.gasto_id));
 const lista=(rg.data||[]).filter(g=>!deLiquidacion.has(g.id)),abierta=rc.data?.id||null;
 const editable=g=>!g.caja_id||g.caja_id===abierta;
 const fecha=d=>new Date(d).toLocaleString('es-CO',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'});
 const fila=g=>'<div class="row" style="align-items:center"><span><strong>'+esc(g.descripcion||bonito(g.categoria_gasto))+'</strong><br><small>'+esc(bonito(g.categoria_gasto))+' · '+fecha(g.fecha_hora)+(g.proveedor?' · '+esc(g.proveedor):'')+'</small></span><span style="text-align:right"><strong>'+dinero(g.valor)+'</strong><br>'+(editable(g)?'<button type="button" class="btn sec" data-ge="'+g.id+'" style="padding:2px 10px">Editar</button> <button type="button" class="btn sec" data-ga="'+g.id+'" style="padding:2px 10px">Anular</button>':'<small class="mute">Turno cerrado</small>')+'</span></div>';
 dlg.innerHTML='<div><h2>Editar o anular gastos</h2><p class="mute">Gastos de los últimos 30 días. Un gasto anulado deja de descontar y queda en el historial. Los gastos de un turno ya cerrado y los pagos de comisiones no aparecen aquí o no se pueden cambiar.</p><div style="max-height:60vh;overflow:auto">'+(lista.length?lista.map(fila).join(''):'<p class="mute">No hay gastos en los últimos 30 días.</p>')+'</div><div class="acts"><button type="button" class="btn sec" id="gx">Cerrar</button></div></div>';
 dlg.showModal();$('#gx').onclick=()=>dlg.close();
 dlg.querySelectorAll('[data-ge]').forEach(b=>b.onclick=()=>editarGasto(lista.find(x=>x.id===b.dataset.ge)));
 dlg.querySelectorAll('[data-ga]').forEach(b=>b.onclick=()=>anularGasto(lista.find(x=>x.id===b.dataset.ga)));
}
function editarGasto(g){
 if(!g)return;
 dlg.innerHTML='<form id="df"><h2>Editar gasto</h2><label for="eg1">Categoría</label><select id="eg1" name="categoria_gasto">'+['OPERATIVO','INSUMOS','PRODUCTOS','COMISIONES','SERVICIOS_PUBLICOS','ARRIENDO','NOMINA','DEVOLUCION_VENTA','OTRO'].map(o=>'<option value="'+o+'"'+(o===g.categoria_gasto?' selected':'')+'>'+bonito(o)+'</option>').join('')+'</select>'+
  '<label for="eg2">Descripción</label><input id="eg2" name="descripcion" required value="'+esc(g.descripcion||'')+'"><label for="eg3">Valor</label><input id="eg3" name="valor" type="number" min="1" inputmode="decimal" required value="'+Number(g.valor)+'"><label for="eg5">Proveedor</label><input id="eg5" name="proveedor" value="'+esc(g.proveedor||'')+'">'+
  '<p class="mute">La fuente del dinero no se cambia al editar. Si el gasto salió de la cuenta equivocada, anúlalo y regístralo de nuevo.</p><div class="acts"><button type="button" class="btn sec" id="cx">Volver</button><button class="btn">Guardar cambios</button></div></form>';
 $('#cx').onclick=gestionGastos;
 let guardando=false;
 $('#df').onsubmit=async e=>{
  e.preventDefault();if(guardando)return;
  const f=Object.fromEntries(new FormData(e.target)),valor=Number(f.valor);
  if(!Number.isFinite(valor)||valor<=0)return toast('El valor del gasto debe ser mayor que cero.',true);
  if(!String(f.descripcion||'').trim())return toast('Escribe la descripción del gasto.',true);
  guardando=true;const b=e.target.querySelector('button:not([type])');if(b)b.disabled=true;
  const{data,error}=await sb.from('gastos').update({categoria_gasto:f.categoria_gasto,descripcion:f.descripcion.trim(),valor,proveedor:f.proveedor||null}).eq('id',g.id).eq('negocio_id',S.perfil.negocio_id).eq('estado_gasto','REGISTRADO').select('id');
  if(error||!data?.length){guardando=false;if(b)b.disabled=false;return toast(error?traducir(error.message):'No se pudo guardar: el gasto ya no está disponible.',true)}
  toast('Gasto actualizado');gestionGastos();
 };
}
function anularGasto(g){
 if(!g)return;
 dlg.innerHTML='<form id="df"><h2>Anular gasto</h2><p><strong>'+esc(g.descripcion||bonito(g.categoria_gasto))+'</strong> · '+dinero(g.valor)+'</p><p class="mute">El dinero vuelve a la caja o cuenta de donde salió. El gasto queda en el historial como anulado.</p><label for="ag1">Motivo</label><input id="ag1" required maxlength="200" placeholder="Ej. Me equivoqué en el valor"><div class="acts"><button type="button" class="btn sec" id="cx">Volver</button><button class="btn">Anular gasto</button></div></form>';
 $('#cx').onclick=gestionGastos;
 let guardando=false;
 $('#df').onsubmit=async e=>{
  e.preventDefault();if(guardando)return;
  const motivo=$('#ag1').value.trim();if(motivo.length<3)return toast('Escribe el motivo de la anulación.',true);
  guardando=true;const b=e.target.querySelector('button:not([type])');if(b)b.disabled=true;
  const{data,error}=await sb.from('gastos').update({estado_gasto:'ANULADO',anulado_por:S.perfil.id,anulado_en:new Date().toISOString(),motivo_anulacion:motivo}).eq('id',g.id).eq('negocio_id',S.perfil.negocio_id).eq('estado_gasto','REGISTRADO').select('id');
  if(error||!data?.length){guardando=false;if(b)b.disabled=false;return toast(error?traducir(error.message):'No se pudo anular: el gasto ya no está disponible.',true)}
  toast('Gasto anulado');gestionGastos();
 };
}
async function gasto(){
 const nid=S.perfil.negocio_id;
 const [rCaja,rCuentas]=await Promise.all([
  sb.from('cajas').select('id').eq('negocio_id',nid).eq('estado_caja','ABIERTA').maybeSingle(),
  sb.from('cuentas').select('id,nombre,tipo').eq('negocio_id',nid).eq('estado','ACTIVO').in('tipo',['EFECTIVO','NEQUI'])
 ]);
 if(rCaja.error)return toast(rCaja.error.message,true);if(rCuentas.error)return toast(rCuentas.error.message,true);
 const cuentas=rCuentas.data||[],oficina=cuentas.find(x=>x.tipo==='EFECTIVO'),nequi=cuentas.find(x=>x.tipo==='NEQUI'),caja=rCaja.data;
 if(!oficina&&!nequi)return toast('No hay cuentas activas para registrar el gasto.',true);
 const claro=!!S.negocio?.detalle_gastos_anticipos;
 const fuentes=(caja?'<option value="CAJA">'+(claro?'Efectivo – caja del turno':'Caja del turno')+'</option>':'')+(oficina?'<option value="OFICINA">'+(claro?'Efectivo – oficina':'Efectivo oficina')+'</option>':'')+(nequi?'<option value="NEQUI">'+(claro?'Transferencia – '+esc(nequi.nombre||'cuenta digital'):'Nequi')+'</option>':'');
 dlg.innerHTML='<form id="df"><h2>Registrar gasto</h2><label for="g1">Categoría</label><select id="g1" name="categoria_gasto">'+['OPERATIVO','INSUMOS','PRODUCTOS','COMISIONES','SERVICIOS_PUBLICOS','ARRIENDO','NOMINA','DEVOLUCION_VENTA','OTRO'].map(o=>'<option value="'+o+'">'+bonito(o)+'</option>').join('')+'</select>'+
  '<label for="g2">Descripción</label><input id="g2" name="descripcion" required><label for="g3">Valor</label><input id="g3" name="valor" type="number" min="1" inputmode="decimal" required>'+
  '<label for="g6">¿De dónde sale el dinero?</label><select id="g6" required>'+fuentes+'</select><label for="g5">Proveedor</label><input id="g5" name="proveedor">'+
  '<div class="acts"><button type="button" class="btn sec" id="cx">Cancelar</button><button class="btn">Guardar gasto</button></div></form>';
 dlg.showModal();$('#cx').onclick=()=>dlg.close();
 let guardando=false;
 $('#df').onsubmit=async e=>{
  e.preventDefault();if(guardando)return;guardando=true;const boton=e.target.querySelector('button[type="submit"],button:not([type])');if(boton)boton.disabled=true;
  const f=Object.fromEntries(new FormData(e.target)),valor=Number(f.valor),fuente=$('#g6').value;
  if(!Number.isFinite(valor)||valor<=0){guardando=false;if(boton)boton.disabled=false;return toast('El valor del gasto debe ser mayor que cero.',true)}
  const origen=fuente==='OFICINA'?oficina:fuente==='NEQUI'?nequi:null;
  const {error}=await sb.from('gastos').insert({...f,valor,metodo_pago:fuente==='NEQUI'?'TRANSFERENCIA':'EFECTIVO',proveedor:f.proveedor||null,negocio_id:nid,usuario_registro:S.perfil.id,caja_id:fuente==='CAJA'?caja.id:null,cuenta_id:origen?.id||null});
  if(error){guardando=false;if(boton)boton.disabled=false;return toast(traducir(error.message),true)}
  dlg.close();toast('Gasto registrado desde '+(fuente==='CAJA'?'Caja del turno':fuente==='OFICINA'?'Efectivo oficina':'Nequi'));caja();
 };
}
function fechaLiquidacion(){
 const z=S.negocio?.zona_horaria||'America/Bogota';
 const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:z,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(x=>[x.type,x.value]));
 return p.year+'-'+p.month+'-'+p.day;
}
function movimientosAnticipo(movimientos){
 const aplicados={};
 movimientos.filter(m=>m.tipo_movimiento==='APLICACION_ANTICIPO').forEach(m=>{
  aplicados[m.movimiento_origen_id]=(aplicados[m.movimiento_origen_id]||0)+Number(m.valor||0);
 });
 const saldos={};
 movimientos.filter(m=>m.tipo_movimiento==='ANTICIPO').forEach(m=>{
  const saldo=Math.max(0,Number(m.valor||0)-(aplicados[m.id]||0));
  saldos[m.barbero_id]=(saldos[m.barbero_id]||0)+saldo;
 });
 return saldos;
}
// Detalle de anticipos pendientes por barbero (solo negocios con detalle_gastos_anticipos, p. ej. Destino Barber).
async function verAnticipos(){
 const nid=S.perfil.negocio_id;
 const r=await sb.from('movimientos_liquidacion_barbero').select('id,barbero_id,tipo_movimiento,valor,movimiento_origen_id,motivo,metodo_pago,fecha_hora,barberos(nombre)').eq('negocio_id',nid).in('tipo_movimiento',['ANTICIPO','APLICACION_ANTICIPO']).order('fecha_hora',{ascending:false}).limit(10000);
 if(r.error)return toast('No fue posible cargar los anticipos: '+traducir(r.error.message),true);
 const mov=r.data||[],aplicado={};
 mov.filter(m=>m.tipo_movimiento==='APLICACION_ANTICIPO').forEach(m=>{aplicado[m.movimiento_origen_id]=(aplicado[m.movimiento_origen_id]||0)+Number(m.valor||0)});
 const pend=mov.filter(m=>m.tipo_movimiento==='ANTICIPO').map(m=>({...m,pendiente:Math.max(0,Number(m.valor||0)-(aplicado[m.id]||0))})).filter(m=>m.pendiente>0);
 const por={};pend.forEach(m=>{const k=m.barbero_id;por[k]=por[k]||{n:m.barberos?.nombre||'Barbero',t:0,L:[]};por[k].t+=m.pendiente;por[k].L.push(m)});
 const grupos=Object.values(por).sort((a,b)=>a.n.localeCompare(b.n)),total=grupos.reduce((t,g)=>t+g.t,0);
 const fecha=d=>new Date(d).toLocaleString('es-CO',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'});
 const fila=m=>'<div class="row" style="align-items:center"><span><strong>'+esc(m.motivo||'Anticipo')+'</strong><br><small>'+fecha(m.fecha_hora)+' · '+esc(bonito(m.metodo_pago||''))+(m.pendiente<Number(m.valor)?' · anticipo de '+dinero(m.valor):'')+'</small></span><span style="text-align:right"><strong>'+dinero(m.pendiente)+'</strong></span></div>';
 dlg.innerHTML='<div><h2>Anticipos pendientes</h2><p class="mute">Dinero adelantado que todavía no se ha descontado. Se descuenta cuando liquidas al barbero.</p><div style="max-height:60vh;overflow:auto">'+
  (grupos.length?grupos.map(g=>'<h3 style="margin:14px 0 4px">'+esc(g.n)+' · '+dinero(g.t)+'</h3>'+g.L.map(fila).join('')).join('')+'<p style="margin-top:12px"><strong>Total pendiente: '+dinero(total)+'</strong></p>':'<p class="mute">No hay anticipos pendientes.</p>')+
  '</div><div class="acts"><button type="button" class="btn" id="vax">Cerrar</button></div></div>';
 dlg.showModal();$('#vax').onclick=()=>dlg.close();
}
async function comisiones(){
 const nid=S.perfil.negocio_id,main=$('#main');
 main.innerHTML='<div class="liquidation-shell"><div class="liquidation-loading">Preparando liquidaciones…</div></div>';
 const [rd,rl,rm,rh,rb,rc]=await Promise.all([
  sb.from('detalle_ventas').select('id,descripcion,cantidad,subtotal,base_comision,porcentaje_comision_aplicado,comision_generada,ventas!inner(id,fecha_hora,barbero_id,estado_venta,barberos(nombre))').eq('negocio_id',nid).eq('ventas.estado_venta','PAGADA').gt('comision_generada',0).order('id').limit(3000),
  sb.from('comisiones').select('detalle_id').eq('negocio_id',nid).not('detalle_id','is',null).limit(10000),
  sb.from('movimientos_liquidacion_barbero').select('id,barbero_id,tipo_movimiento,valor,movimiento_origen_id').eq('negocio_id',nid).in('tipo_movimiento',['ANTICIPO','APLICACION_ANTICIPO']).limit(10000),
  sb.from('liquidaciones_barbero').select('id,barbero_id,fecha_liquidacion,total_neto,total_pagado,saldo_pendiente,estado_liquidacion,barberos(nombre)').eq('negocio_id',nid).order('creado_en',{ascending:false}).limit(30),
  sb.from('barberos').select('id,nombre,modelo_pago').eq('negocio_id',nid).eq('estado','ACTIVO').order('nombre'),
  sb.from('cajas').select('id').eq('negocio_id',nid).eq('estado_caja','ABIERTA').maybeSingle()
 ]);
 const error=[rd,rl,rm,rh,rb,rc].find(x=>x.error);
 if(error)return toast('No fue posible preparar las liquidaciones: '+error.error.message,true);
 const hechos=new Set((rl.data||[]).map(x=>x.detalle_id));
 const avances=movimientosAnticipo(rm.data||[]);
 const P={};
 (rd.data||[]).filter(x=>!hechos.has(x.id)&&x.ventas?.barbero_id).forEach(x=>{
  const id=x.ventas.barbero_id;
  P[id]=P[id]||{n:x.ventas.barberos?.nombre||'Barbero',t:0,tc:0,anticipos:avances[id]||0,L:[]};
  P[id].t+=Number(x.comision_generada||0);P[id].tc+=Number(x.base_comision??x.subtotal??0);P[id].L.push(x);
 });
 const B=Object.entries(P);
 const totalComisiones=B.reduce((s,[,p])=>s+p.t,0);
 const totalAnticipos=Object.values(avances).reduce((s,n)=>s+n,0);
 const neto=B.reduce((s,[,p])=>s+Math.max(0,p.t-p.anticipos),0);
 const fecha=fechaLiquidacion();
 main.innerHTML='<div class="liquidation-shell'+(S.negocio?.liquidacion_editable?' liq-pro':'')+'">'+
  '<header class="liquidation-header"><div><span class="liquidation-eyebrow">CONTROL DE PAGOS DEL EQUIPO</span><h2>Liquidaciones de barberos</h2><p>Comisiones disponibles únicamente de servicios pagados por completo.</p></div><div class="liquidation-actions"><button type="button" class="btn sec" id="liq-historial">Historial</button>'+(S.negocio?.detalle_gastos_anticipos?'<button type="button" class="btn sec" id="liq-ver-ant">Ver anticipos</button>':'')+'<button type="button" class="btn" id="liq-anticipo">Registrar anticipo</button></div></header>'+
  '<section class="liquidation-kpis"><article><small>Comisiones por liquidar</small><strong>'+dinero(totalComisiones)+'</strong><span>Servicios cobrados completos</span></article><article><small>Anticipos pendientes</small><strong>'+dinero(totalAnticipos)+'</strong><span>Por descontar de futuras liquidaciones</span></article><article class="liquidation-kpi-primary"><small>Neto estimado del equipo</small><strong>'+dinero(neto)+'</strong><span>Después de anticipos registrados</span></article></section>'+
  '<section class="liquidation-section-head"><div><h3>Liquidaciones pendientes</h3><p>Selecciona un barbero para revisar servicios, descuentos y pagos.</p></div><span>'+B.length+' barbero'+(B.length===1?'':'s')+'</span></section>'+
  '<div class="liquidation-grid">'+(B.length?B.map(([id,p])=>{
   const fechas=p.L.map(x=>new Date(x.ventas.fecha_hora).getTime()).filter(Number.isFinite);
   const desde=fechas.length?new Date(Math.min(...fechas)).toLocaleDateString('es-CO',{day:'numeric',month:'short'}):'';
   const hasta=fechas.length?new Date(Math.max(...fechas)).toLocaleDateString('es-CO',{day:'numeric',month:'short'}):'';
   // Destino: separa servicios reales de reservas (agenda) para que el barbero no cuente las reservas como cortes.
   const sepa=!!S.negocio?.detalle_gastos_anticipos,resv=p.L.filter(x=>/reserva|agenda/i.test(x.descripcion||'')),serv=p.L.filter(x=>!/reserva|agenda/i.test(x.descripcion||'')),sumC=a=>a.reduce((t,x)=>t+Number(x.comision_generada||0),0);
   const subt=sepa?serv.length+' servicio'+(serv.length===1?'':'s')+' + '+resv.length+' reserva'+(resv.length===1?'':'s'):p.L.length+' servicio'+(p.L.length===1?'':'s');
   const dividido=sepa?'<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:10px 0"><div style="background:var(--bg-success);border-radius:8px;padding:10px"><small style="color:var(--text-success)">Servicios (cortes)</small><br><strong style="font-size:1.4em;color:var(--text-success)">'+serv.length+'</strong><br><small style="color:var(--text-success)">'+dinero(sumC(serv))+'</small></div><div style="background:var(--bg-warning);border-radius:8px;padding:10px"><small style="color:var(--text-warning)">Reservas (agenda)</small><br><strong style="font-size:1.4em;color:var(--text-warning)">'+resv.length+'</strong><br><small style="color:var(--text-warning)">'+dinero(sumC(resv))+'</small></div></div>':'';
   return '<article class="liquidation-card"><div class="liquidation-card-head"><div><span class="liquidation-eyebrow">BARBERO</span><h3>'+esc(p.n)+'</h3><small>'+subt+' · '+desde+(desde!==hasta?' – '+hasta:'')+'</small></div><span class="liquidation-status">Pendiente</span></div>'+dividido+'<div class="liquidation-card-values"><div><small>Comisiones</small><strong>'+dinero(p.t)+'</strong></div><div><small>Anticipos</small><strong class="liquidation-deduction">-'+dinero(p.anticipos)+'</strong></div></div><div class="liquidation-card-total"><span>Neto estimado</span><strong>'+dinero(Math.max(0,p.t-p.anticipos))+'</strong></div><button type="button" class="btn block" data-liquidar="'+id+'">Preparar liquidación</button></article>';
  }).join(''):'<div class="liquidation-empty"><strong>Todo al día</strong><span>No hay comisiones pendientes de liquidar. Los servicios que aún tengan saldo no generan comisión.</span></div>')+'</div>'+
  '<p class="liquidation-footnote">'+(rc.data?.id?'Caja abierta: los anticipos y pagos se registrarán en el turno activo.':'No hay caja abierta. Puedes preparar liquidaciones sin pago, pero para entregar dinero debes abrir Caja.')+'</p>'+
  '</div>';
 $('#liq-anticipo').onclick=()=>registrarAnticipo(rb.data||[]);
 $('#liq-historial').onclick=()=>historialLiquidaciones();
 const verAnt=$('#liq-ver-ant');if(verAnt)verAnt.onclick=verAnticipos;
 document.querySelectorAll('[data-liquidar]').forEach(b=>b.onclick=()=>prepararLiquidacion(b.dataset.liquidar,P[b.dataset.liquidar],!!rc.data?.id));
}
async function saldoDigital(){const{data,error}=await sb.rpc('saldo_cuentas_digitales');return error||data===null||data===undefined?null:Number(data)}
async function efectivoDisponible(){const{data,error}=await sb.rpc('efectivo_en_caja');return error||data===null||data===undefined?null:Number(data)}
async function saldoOficina(){const{data,error}=await sb.rpc('efectivo_oficina');return error||data===null||data===undefined?null:Number(data)}
function prepararLiquidacion(id,p,cajaAbierta){
 let efectivoCaja=null,saldoOficinaActual=null,saldoNequi=null,saldosCargados=false;
 const anticipoDisponible=p.anticipos,ofrece100=!!S.negocio?.liquidacion_sin_cobro_barberia;let cien=false;const TT=()=>cien?p.tc:p.t;
 const neto=Math.max(0,p.t-anticipoDisponible);
 const htmlFilas=()=>p.L.slice().sort((a,b)=>new Date(a.ventas.fecha_hora)-new Date(b.ventas.fecha_hora)).map(x=>'<div class="liquidation-detail-row"><span><strong>'+esc(x.descripcion||'Servicio')+'</strong><small>'+new Date(x.ventas.fecha_hora).toLocaleDateString('es-CO',{day:'numeric',month:'short',year:'numeric'})+' · '+(cien?'100':(x.porcentaje_comision_aplicado||0))+'% · '+Number(x.cantidad||1)+' unidad(es)</small></span><strong>'+dinero(cien?Number(x.base_comision??x.subtotal??0):x.comision_generada)+'</strong></div>').join('');
 const filas=htmlFilas();
 dlg.innerHTML='<form id="liq-form" class="liquidation-form'+(S.negocio?.liquidacion_editable?' liq-ancho':'')+'"><header><span class="liquidation-eyebrow">CIERRE DIARIO</span><h2>Liquidar a '+esc(p.n)+'</h2><p>Selecciona de qué fuente sale cada parte del pago.</p></header>'+
  '<div class="liq-cols"><div class="liq-col">'+(ofrece100?'<label style="display:flex;gap:8px;align-items:flex-start;padding:10px;border:1px solid rgba(128,128,128,.3);border-radius:10px;margin-bottom:8px"><input type="checkbox" id="liq-cien" style="margin-top:3px"><span><strong>La barbería no cobra su parte en esta liquidación</strong><br><small>El barbero recibe el 100 % del valor del servicio, no solo su porcentaje. Aplica solo a esta liquidación y queda anotado.</small></span></label>':'')+'<div class="liquidation-breakdown" id="liq-filas">'+filas+'</div><div id="liq-transf"></div><label>Fecha de liquidación<input type="date" id="liq-fecha" value="'+fechaLiquidacion()+'" required></label>'+
  '<div class="liquidation-summary-line"><span id="liq-lbl-com">Comisiones generadas</span><strong id="liq-com">'+dinero(p.t)+'</strong></div><div class="liquidation-summary-line"><span>Anticipos disponibles</span><strong class="liquidation-deduction">−'+dinero(anticipoDisponible)+'</strong></div>'+
  '<label>Descuento adicional<input type="number" id="liq-descuento" min="0" max="'+p.t+'" step="0.01" value="0"></label><label>Motivo del descuento<input id="liq-motivo" maxlength="180"></label>'+
  '<div class="liquidation-net"><span>Neto después de descuentos y anticipos</span><strong id="liq-neto">'+dinero(neto)+'</strong></div>'+
  '</div><div class="liq-col">'+
  '<label>Pago en efectivo desde Caja del turno<input type="number" id="liq-caja" min="0" step="1" value="0" '+(cajaAbierta?'':'disabled')+'></label><small class="liquidation-hint" id="liq-caja-disp">'+(cajaAbierta?'Consultando efectivo en caja…':'No hay caja abierta')+'</small>'+
  '<label>Pago en efectivo desde Efectivo oficina<input type="number" id="liq-oficina" min="0" step="1" value="0"></label><small class="liquidation-hint" id="liq-oficina-disp">Consultando saldo de oficina…</small>'+
  '<label>Pago por transferencia (desde Nequi)<input type="number" id="liq-nequi" min="0" step="1" value="0"></label><small class="liquidation-hint" id="liq-nequi-disp">Consultando saldo de Nequi…</small>'+
  '<label>Observaciones<textarea id="liq-observaciones" rows="2"></textarea></label><p class="liquidation-hint" id="liq-saldo"></p></div></div><div class="acts"><button type="button" class="btn sec" id="liq-cerrar">Cancelar</button><button class="btn" id="liq-guardar">Confirmar liquidación</button></div></form>';
 dlg.showModal();$('#liq-cerrar').onclick=()=>dlg.close();transferenciasLiquidacion(p);
 Promise.all([cajaAbierta?efectivoDisponible():Promise.resolve(0),saldoOficina(),saldoDigital()]).then(([c,o,n])=>{
  if(!dlg.open)return;
  if(c===null||o===null){$('#liq-caja-disp').textContent='No fue posible consultar una o más fuentes. No se habilitará el pago hasta verificar los saldos.';$('#liq-oficina-disp').textContent='Verifica la conexión y vuelve a abrir la liquidación.';$('#liq-nequi-disp').textContent='';return}
  efectivoCaja=c;saldoOficinaActual=o;saldoNequi=n===null?0:n; // sin cuenta Nequi: 0, no es un error
  $('#liq-caja-disp').textContent='Disponible: '+dinero(efectivoCaja);$('#liq-oficina-disp').textContent='Disponible: '+dinero(saldoOficinaActual);$('#liq-nequi-disp').textContent=n===null?'Este negocio no tiene cuenta Nequi activa.':'Disponible: '+dinero(saldoNequi);saldosCargados=true;calc();
  // Por defecto se paga desde la Caja del turno (si está abierta y tiene efectivo); se puede cambiar.
  if(cajaAbierta&&Number(efectivoCaja)>0&&['liq-caja','liq-oficina','liq-nequi'].every(i=>!Number($('#'+i).value))){$('#liq-caja').value=Math.min(calc().total,Number(efectivoCaja));calc()}
 }).catch(()=>{});
 const calc=()=>{
  const descuento=Number($('#liq-descuento').value)||0,pc=Number($('#liq-caja').value)||0,po=Number($('#liq-oficina').value)||0,pn=Number($('#liq-nequi').value)||0;
  const aplicado=Math.min(anticipoDisponible,Math.max(0,TT()-descuento)),total=Math.max(0,TT()-descuento-aplicado),pagado=pc+po+pn,saldo=Math.max(0,total-pagado);
  $('#liq-neto').textContent=dinero(total);$('#liq-saldo').textContent='Pago total: '+dinero(pagado)+' · Saldo pendiente: '+dinero(saldo);
  return{descuento,pc,po,pn,total,pagado,saldo};
 };
 ['liq-descuento','liq-caja','liq-oficina','liq-nequi'].forEach(id=>$('#'+id).oninput=calc);calc();
 if($('#liq-cien'))$('#liq-cien').onchange=e=>{cien=e.target.checked;$('#liq-filas').innerHTML=htmlFilas();$('#liq-com').textContent=dinero(TT());$('#liq-lbl-com').textContent=cien?'Valor de los servicios (100 %)':'Comisiones generadas';$('#liq-descuento').max=TT();
  ['liq-caja','liq-oficina','liq-nequi'].forEach(i=>$('#'+i).value=0);if(cajaAbierta&&Number(efectivoCaja)>0)$('#liq-caja').value=Math.min(calc().total,Number(efectivoCaja));calc()};
 $('#liq-form').onsubmit=async e=>{
  e.preventDefault();const b=$('#liq-guardar');if(b.disabled)return;const x=calc(),motivo=$('#liq-motivo').value.trim();
  if(!saldosCargados)return toast('Espera a que se consulten los saldos disponibles.',true);
  if(!$('#liq-fecha').value)return toast('Selecciona la fecha de liquidación.',true);
  if(!Number.isFinite(x.descuento)||x.descuento<0||x.descuento>TT())return toast('El descuento supera el valor disponible.',true);
  if(x.descuento>0&&motivo.length<3)return toast('Indica el motivo del descuento.',true);
  if([x.pc,x.po,x.pn].some(v=>!Number.isFinite(v)||v<0)||x.pagado>x.total)return toast('Los pagos no pueden ser negativos ni superar el neto.',true);
  if(x.pc>0&&!cajaAbierta)return toast('No hay caja abierta para usar efectivo del cajón.',true);
  if(x.pc>Number(efectivoCaja??0)||x.po>Number(saldoOficinaActual??0)||x.pn>Number(saldoNequi??0))return toast('Una de las fuentes no tiene saldo suficiente. Revisa los disponibles.',true);
  if(cajaAbierta&&x.po>0&&Number(efectivoCaja)>=x.po&&!confirm('Hay una caja abierta con '+dinero(efectivoCaja)+' disponibles, pero vas a pagar '+dinero(x.po)+' desde Efectivo oficina. ¿Seguro que quieres pagar desde la oficina y no desde la caja?'))return;
  b.disabled=true;const descuentos=x.descuento>0?[{valor:x.descuento,motivo}]:[];
  if(cien&&!confirm('Vas a liquidar a '+p.n+' con el 100 % del servicio ('+dinero(p.tc)+' en lugar de '+dinero(p.t)+'). La barbería no cobrará su parte. ¿Confirmas?')){b.disabled=false;return}
  const{data,error}=await sb.rpc(cien?'liquidar_barbero_con_fuentes_100':'liquidar_barbero_con_fuentes',{p_barbero_id:id,p_fecha:$('#liq-fecha').value,p_descuentos:descuentos,p_pago_caja:x.pc,p_pago_oficina:x.po,p_pago_nequi:x.pn,p_observaciones:$('#liq-observaciones')?.value?.trim()||null});
  if(error){b.disabled=false;return toast(traducir(error.message),true)}
  dlg.close();toast('Liquidación registrada. Saldo pendiente: '+dinero(Number(data?.saldo_pendiente||0)));comisiones();
 };
}
async function registrarAnticipo(barberos){
 const [rc,ra]=await Promise.all([sb.from('cajas').select('id').eq('negocio_id',S.perfil.negocio_id).eq('estado_caja','ABIERTA').maybeSingle(),sb.from('cuentas').select('id,tipo').eq('negocio_id',S.perfil.negocio_id).eq('estado','ACTIVO').in('tipo',['EFECTIVO','NEQUI'])]);
 if(rc.error)return toast(rc.error.message,true);if(ra.error)return toast(ra.error.message,true);
 const fuentes=(rc.data?.id?'<option value="CAJA">Caja del turno</option>':'')+((ra.data||[]).some(x=>x.tipo==='EFECTIVO')?'<option value="OFICINA">Efectivo oficina</option>':'')+((ra.data||[]).some(x=>x.tipo==='NEQUI')?'<option value="NEQUI">Nequi</option>':'');
 dlg.innerHTML='<form id="anticipo-form" class="liquidation-form"><header><span class="liquidation-eyebrow">ADELANTO DE DINERO</span><h2>Registrar anticipo</h2><p>Selecciona la fuente. El anticipo se descontará de próximas liquidaciones.</p></header>'+
  '<label>Barbero<select id="ant-barbero" required>'+barberos.map(b=>'<option value="'+b.id+'">'+esc(b.nombre)+'</option>').join('')+'</select></label>'+
  '<label>Valor del anticipo<input id="ant-valor" type="number" min="1" step="1" required></label><label>Fuente del dinero<select id="ant-fuente" required>'+fuentes+'</select></label>'+
  '<label>Motivo<input id="ant-motivo" maxlength="180" placeholder="Ej. Anticipo de la semana" required></label>'+
  '<div class="acts"><button type="button" class="btn sec" id="ant-cerrar">Cancelar</button><button class="btn" id="ant-guardar">Registrar anticipo</button></div></form>';
 dlg.showModal();$('#ant-cerrar').onclick=()=>dlg.close();
 $('#anticipo-form').onsubmit=async e=>{e.preventDefault();const b=$('#ant-guardar');if(b.disabled)return;const valor=Number($('#ant-valor').value),motivo=$('#ant-motivo').value.trim(),fuente=$('#ant-fuente').value;
  if(!(valor>0)||motivo.length<3)return toast('Revisa el valor y el motivo del anticipo.',true);b.disabled=true;
  const{error}=await sb.rpc('registrar_anticipo_barbero_fuente',{p_barbero_id:$('#ant-barbero').value,p_valor:valor,p_motivo:motivo,p_fuente:fuente});
  if(error){b.disabled=false;return toast(traducir(error.message),true)}dlg.close();toast('Anticipo registrado desde '+fuente+'.');comisiones();
 };
}
let filtroHist={desde:'',hasta:'',barbero:''};
const fechaBuena=v=>!v||/^20\d\d-\d\d-\d\d$/.test(v);
async function historialLiquidaciones(){
 if(!fechaBuena(filtroHist.desde)||!fechaBuena(filtroHist.hasta))filtroHist={...filtroHist,desde:fechaBuena(filtroHist.desde)?filtroHist.desde:'',hasta:fechaBuena(filtroHist.hasta)?filtroHist.hasta:''};
 const nid=S.perfil.negocio_id,F=filtroHist;
 let qL=sb.from('liquidaciones_barbero').select('*,barberos(nombre)').eq('negocio_id',nid);
 if(F.desde)qL=qL.gte('fecha_liquidacion',F.desde);if(F.hasta)qL=qL.lte('fecha_liquidacion',F.hasta);if(F.barbero)qL=qL.eq('barbero_id',F.barbero);
 let qC=sb.from('comisiones').select('barbero_id,fecha_pago,valor_comision,barberos(nombre)').eq('negocio_id',nid).eq('estado_liquidacion','LIQUIDADA').is('liquidacion_id',null);
 if(F.desde)qC=qC.gte('fecha_pago',F.desde);if(F.hasta)qC=qC.lte('fecha_pago',F.hasta+'T23:59:59');if(F.barbero)qC=qC.eq('barbero_id',F.barbero);
 const[r,l,rb]=await Promise.all([
  qL.order('fecha_liquidacion',{ascending:false}).order('creado_en',{ascending:false}).limit(300),
  qC.order('fecha_pago',{ascending:false}).limit(200),
  sb.from('barberos').select('id,nombre').eq('negocio_id',nid).order('nombre')
 ]);
 if(r.error)return toast(r.error.message,true);if(l.error)return toast(l.error.message,true);
 const grupos={};
 (l.data||[]).forEach(x=>{const fecha=String(x.fecha_pago||'').slice(0,10),key=x.barbero_id+'|'+fecha;grupos[key]=grupos[key]||{nombre:x.barberos?.nombre||'Barbero',fecha,total:0,cantidad:0};grupos[key].total+=Number(x.valor_comision||0);grupos[key].cantidad++});
 const LQ=(r.data||[]).filter(x=>x.estado_liquidacion!=='ANULADA'),suma=c=>LQ.reduce((t,x)=>t+Number(x[c]||0),0);
 const opsB='<option value="">Todos los barberos</option>'+(rb.data||[]).map(b=>'<option value="'+b.id+'"'+(F.barbero===b.id?' selected':'')+'>'+esc(b.nombre)+'</option>').join('');
 const pro=!!S.negocio?.liquidacion_editable;
 dlg.innerHTML='<div class="liquidation-history'+(pro?' liq-ancho':'')+'"><header><span class="liquidation-eyebrow">CONSULTA DE PAGOS</span><h2>Historial de liquidaciones</h2><p>Toca una liquidación para ver su detalle.</p></header>'+
  '<form id="hist-filtro" style="display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;margin:8px 0"><label>Desde<input type="date" id="hf-d" value="'+F.desde+'"></label><label>Hasta<input type="date" id="hf-h" value="'+F.hasta+'"></label><label>Barbero<select id="hf-b">'+opsB+'</select></label><button type="button" class="btn sec" id="hf-x">Quitar filtros</button></form>'+
  '<div class="liq-kpis"><div class="liquidation-summary-line"><span>Liquidaciones mostradas</span><strong>'+LQ.length+'</strong></div><div class="liquidation-summary-line"><span>Total neto</span><strong>'+dinero(suma('total_neto'))+'</strong></div><div class="liquidation-summary-line"><span>Total pagado</span><strong>'+dinero(suma('total_pagado'))+'</strong></div><div class="liquidation-net"><span>Saldo pendiente</span><strong>'+dinero(suma('saldo_pendiente'))+'</strong></div></div><div class="liq-lista">'+
  ((r.data||[]).length?(r.data||[]).map(x=>'<button type="button" class="liquidation-history-row" data-historial="'+x.id+'"><span><strong>'+esc(x.barberos?.nombre||'Barbero')+'</strong><small>'+new Date(x.fecha_liquidacion+'T12:00:00').toLocaleDateString('es-CO',{dateStyle:'medium'})+' · '+bonito(x.estado_liquidacion)+'</small></span><span><strong>'+dinero(x.total_neto)+'</strong><small>Pagado '+dinero(x.total_pagado)+' · Saldo '+dinero(x.saldo_pendiente)+'</small></span></button>').join(''):'<p class="empty">'+(F.desde||F.hasta||F.barbero?'No hay liquidaciones con esos filtros.':'Todavía no hay liquidaciones registradas.')+'</p>')+'</div>'+
  (Object.keys(grupos).length?'<h3>Liquidaciones anteriores</h3>'+Object.values(grupos).map(x=>'<div class="liquidation-history-row"><span><strong>'+esc(x.nombre)+'</strong><small>'+x.fecha+' · '+x.cantidad+' comisión(es)</small></span><strong>'+dinero(x.total)+'</strong></div>').join(''):'')+
  '<div class="acts"><button type="button" class="btn sec" id="hist-cerrar">Cerrar</button></div></div>';
 if(!dlg.open)dlg.showModal();$('#hist-cerrar').onclick=()=>dlg.close();
 const fOk=v=>!v||/^20\d\d-\d\d-\d\d$/.test(v),refiltrar=()=>{if(!fOk($('#hf-d').value)||!fOk($('#hf-h').value))return;filtroHist={desde:$('#hf-d').value,hasta:$('#hf-h').value,barbero:$('#hf-b').value};historialLiquidaciones()};
 $('#hf-d').onchange=refiltrar;$('#hf-h').onchange=refiltrar;$('#hf-b').onchange=refiltrar;$('#hf-x').onclick=()=>{filtroHist={desde:'',hasta:'',barbero:''};historialLiquidaciones()};
 document.querySelectorAll('[data-historial]').forEach(b=>b.onclick=()=>verLiquidacion((r.data||[]).find(x=>x.id===b.dataset.historial)));
}
async function verLiquidacion(l){
 const[{data:m,error},rcom]=await Promise.all([sb.from('movimientos_liquidacion_barbero').select('*').eq('negocio_id',S.perfil.negocio_id).eq('liquidacion_id',l.id).order('fecha_hora'),sb.from('comisiones').select('valor_base,porcentaje,valor_comision,fecha_generacion,detalle_ventas(descripcion,cantidad,ventas(fecha_hora,clientes(nombre)))').eq('negocio_id',S.perfil.negocio_id).eq('liquidacion_id',l.id).order('fecha_generacion')]);
 if(error)return toast(error.message,true);
 const servicios=rcom.error?[]:(rcom.data||[]);
 const[rc,ra]=await Promise.all([sb.from('cajas').select('id').eq('negocio_id',S.perfil.negocio_id).eq('estado_caja','ABIERTA').maybeSingle(),sb.from('cuentas').select('tipo').eq('negocio_id',S.perfil.negocio_id).eq('estado','ACTIVO').in('tipo',['EFECTIVO','NEQUI'])]);
 if(rc.error)return toast(rc.error.message,true);if(ra.error)return toast(ra.error.message,true);
 const cuentas=ra.data||[],fuentes=(rc.data?'<option value="CAJA">Caja del turno</option>':'')+(cuentas.some(x=>x.tipo==='EFECTIVO')?'<option value="OFICINA">Efectivo oficina</option>':'')+(cuentas.some(x=>x.tipo==='NEQUI')?'<option value="NEQUI">Nequi</option>':'');
 const fuenteDe=x=>x.caja_id?'CAJA':(x.metodo_pago==='EFECTIVO'?'OFICINA':'NEQUI'),nombreFuente={CAJA:'Caja del turno',OFICINA:'Efectivo oficina',NEQUI:'Nequi'},puedeCorregir=['ADMINISTRADOR','SUPERVISOR'].includes(S.perfil.rol)&&l.estado_liquidacion!=='ANULADA',editable=puedeCorregir&&!!S.negocio?.liquidacion_editable;
 const{data:corr}=editable||['ADMINISTRADOR','SUPERVISOR'].includes(S.perfil.rol)?await sb.from('correcciones_valor_liquidacion').select('campo,valor_anterior,valor_nuevo,motivo,creado_en').eq('negocio_id',S.perfil.negocio_id).eq('liquidacion_id',l.id).order('creado_en'):{data:[]};
 const filas=(m||[]).map(x=>'<div class="liquidation-history-row"><span><strong>'+bonito(x.tipo_movimiento)+'</strong><small>'+esc(x.motivo||'')+' · '+new Date(x.fecha_hora).toLocaleDateString('es-CO')+(x.gasto_id?' · salió de '+nombreFuente[fuenteDe(x)]:'')+'</small></span><span><strong>'+dinero(x.valor)+'</strong>'+(puedeCorregir&&x.gasto_id?' <button type="button" class="btn sec" data-cambiar-fuente="'+x.id+'" style="padding:2px 10px;margin-left:8px">'+(editable?'Cómo se pagó':'Cambiar fuente')+'</button>':'')+(editable&&x.gasto_id&&x.tipo_movimiento==='ABONO'?' <button type="button" class="btn sec" data-corregir-valor="'+x.id+'" style="padding:2px 10px;margin-left:8px">Corregir valor</button>':'')+'</span></div>').join('');
 dlg.innerHTML='<div class="liquidation-history'+(editable?' liq-ancho':'')+'"><header><span class="liquidation-eyebrow">DETALLE DE LIQUIDACIÓN</span><h2>'+esc(l.barberos?.nombre||'Barbero')+'</h2><p>'+l.fecha_liquidacion+' · '+bonito(l.estado_liquidacion)+'</p></header>'+
  '<div class="liq-2c"><div class="liq-c1"><div class="liquidation-summary-line"><span>Comisiones</span><strong>'+dinero(l.total_comisiones)+'</strong></div><div class="liquidation-summary-line"><span>Descuentos'+(editable?' <button type="button" class="btn sec" id="corregir-desc" style="padding:2px 10px;margin-left:8px">Editar</button>':'')+'</span><strong class="liquidation-deduction">-'+dinero(l.total_descuentos)+'</strong></div><div class="liquidation-summary-line"><span>Anticipos aplicados</span><strong class="liquidation-deduction">-'+dinero(l.total_anticipos)+'</strong></div><div class="liquidation-summary-line"><span>Neto</span><strong>'+dinero(l.total_neto)+'</strong></div><div class="liquidation-summary-line"><span>Pagado</span><strong>'+dinero(l.total_pagado)+'</strong></div><div class="liquidation-net"><span>Saldo pendiente</span><strong>'+dinero(l.saldo_pendiente)+'</strong></div>'+
  (Number(l.saldo_pendiente)>0&&l.estado_liquidacion!=='ANULADA'?'<form id="abono-form"><label>Registrar abono<input id="abono-valor" type="number" min="0.01" max="'+Number(l.saldo_pendiente)+'" step="0.01" value="'+Number(l.saldo_pendiente)+'" required></label><label>Fuente<select id="abono-fuente">' + fuentes + '</select></label><label>Observación<input id="abono-motivo" value="Abono a liquidación"></label><button class="btn block" id="abono-guardar">Registrar abono</button></form>':'')+'</div><div class="liq-c2">'+
  (filas?'<h3>Pagos y movimientos</h3>'+filas:'')+
  ((corr||[]).length?'<h3>Correcciones</h3>'+corr.map(c=>'<div class="liquidation-history-row"><span><strong>'+(c.campo==='PAGO'?'Valor de un pago':'Descuento')+'</strong><small>'+esc(c.motivo)+' · '+new Date(c.creado_en).toLocaleDateString('es-CO')+'</small></span><span><strong>'+dinero(c.valor_anterior)+' → '+dinero(c.valor_nuevo)+'</strong></span></div>').join(''):'')+
  (servicios.length?'<h3>Servicios incluidos ('+servicios.length+')</h3><div class="liq-servicios">'+servicios.map(x=>{const d=x.detalle_ventas,v=d?.ventas;return '<div class="liquidation-history-row"><span><strong>'+esc(d?.descripcion||'Servicio')+'</strong><small>'+esc(v?.clientes?.nombre||'Cliente de paso')+' · '+(v?.fecha_hora?new Date(v.fecha_hora).toLocaleDateString('es-CO',{day:'2-digit',month:'short'}):'')+' · base '+dinero(x.valor_base)+' · '+Number(x.porcentaje||0)+'%</small></span><strong>'+dinero(x.valor_comision)+'</strong></div>'}).join('')+'</div>':'')+
  '</div></div>'+
  '<div class="acts"><button type="button" class="btn sec" id="ver-cerrar">Volver</button></div></div>';
 $('#ver-cerrar').onclick=()=>historialLiquidaciones();
 document.querySelectorAll('[data-cambiar-fuente]').forEach(btn=>btn.onclick=()=>{
  const x=(m||[]).find(y=>y.id===btn.dataset.cambiarFuente),actual=fuenteDe(x),hayCaja=!!rc.data,hayOficina=cuentas.some(c=>c.tipo==='EFECTIVO'),hayNequi=cuentas.some(c=>c.tipo==='NEQUI');
  if(editable){
   const V=Number(x.valor),nd=S.negocio?.nombre_cuenta_digital||'Nequi',src=[['CAJA','Efectivo · Caja del turno',hayCaja,hayCaja?'':'caja cerrada'],['OFICINA','Efectivo · Oficina',hayOficina,hayOficina?'':'no disponible'],['NEQUI','Transferencia · '+nd,hayNequi,hayNequi?'':'no disponible']];
   dlg.innerHTML='<form id="dv-form" class="liq-ancho dv-form"><header><span class="liquidation-eyebrow">CORREGIR PAGO</span><h2>¿Cómo se pagó?</h2><p class="mute">'+esc(l.barberos?.nombre||'Barbero')+' · pago registrado de <strong>'+dinero(V)+'</strong>. Reparte el valor entre las formas de pago que se usaron.</p></header>'+
    '<div class="dv-filas">'+src.map(([k,n,ok,nota])=>'<div class="dv-fila"><label for="dv-'+k+'"><strong>'+esc(n)+'</strong>'+(nota?'<small class="mute"> · '+nota+'</small>':'')+'</label><div class="dv-ctl"><input id="dv-'+k+'" type="number" min="0" step="1" inputmode="numeric" data-dv="'+k+'" value="'+(k===actual?V:0)+'"'+(ok?'':' disabled')+'>'+(ok?'<button type="button" class="btn sec" data-resto="'+k+'" title="Poner aquí lo que falta">Resto</button>':'')+'</div></div>').join('')+'</div>'+
    '<div class="dv-total" id="dv-total"></div><label for="dv-motivo">Motivo del cambio</label><input id="dv-motivo" maxlength="180" required placeholder="Ej.: Pagó 20.000 por transferencia y el resto en efectivo"><small class="mute">Queda guardado qué había antes, quién lo cambió y por qué. El total pagado de la liquidación no cambia.</small>'+
    '<div class="acts"><button type="button" class="btn sec" id="dv-x">Cancelar</button><button class="btn" id="dv-ok">Guardar</button></div></form>';
   if(!dlg.open)dlg.showModal();$('#dv-x').onclick=()=>verLiquidacion(l);
   const ins=[...dlg.querySelectorAll('[data-dv]')],suma=()=>ins.reduce((t,i)=>t+(Number(i.value)||0),0);
   const pinta=()=>{const d=V-suma(),t=$('#dv-total'),ok=d===0&&suma()>0;t.className='dv-total '+(ok?'ok':'mal');t.innerHTML=ok?'✓ La suma coincide con el pago ('+dinero(V)+')':(d>0?'Falta repartir <strong>'+dinero(d)+'</strong>':'Te pasaste por <strong>'+dinero(-d)+'</strong>');$('#dv-ok').disabled=!ok};
   ins.forEach(i=>i.oninput=pinta);dlg.querySelectorAll('[data-resto]').forEach(b=>b.onclick=()=>{const i=dlg.querySelector('[data-dv="'+b.dataset.resto+'"]'),otros=ins.filter(o=>o!==i).reduce((t,o)=>t+(Number(o.value)||0),0);i.value=Math.max(0,V-otros);pinta()});pinta();
   $('#dv-form').onsubmit=async e=>{e.preventDefault();const b=$('#dv-ok'),mo=$('#dv-motivo').value.trim();if(b.disabled)return;if(mo.length<3)return toast('Escribe el motivo.',true);
    const partes=ins.map(i=>({fuente:i.dataset.dv,valor:Number(i.value)||0})).filter(q=>q.valor>0);b.disabled=true;
    const{error:er}=await sb.rpc('dividir_pago_liquidacion',{p_movimiento_id:x.id,p_partes:partes,p_motivo:mo});
    if(er){b.disabled=false;return toast(traducir(er.message),true)}
    toast('Pago corregido. Caja y cuentas ya reflejan el cambio.');const{data:nl}=await sb.from('liquidaciones_barbero').select('*,barberos(nombre)').eq('id',l.id).maybeSingle();verLiquidacion(nl||l)};
   return}
  const ops=[['CAJA',hayCaja],['OFICINA',hayOficina],['NEQUI',hayNequi]].filter(([k,ok])=>ok&&k!==actual).map(([k])=>'<option value="'+k+'">'+nombreFuente[k]+'</option>').join('');
  dlg.innerHTML='<form id="cf-form"><h2>Cambiar de dónde salió el pago</h2><p class="mute">'+esc(l.barberos?.nombre||'Barbero')+' · '+dinero(x.valor)+' · hoy sale de <strong>'+nombreFuente[actual]+'</strong></p>'+
   (ops?'<label for="cf-fuente">Ahora salió de</label><select id="cf-fuente">'+ops+'</select>'+(hayCaja?'':'<small class="mute">Para pasarlo a la caja del turno, primero reabre la caja en Caja.</small>')+'<label for="cf-motivo">Motivo</label><input id="cf-motivo" maxlength="180" required placeholder="Ej.: Se pagó con efectivo del cajón"><p class="info">El sistema revisa que la nueva fuente tenga saldo suficiente. Caja, cuentas y reportes se actualizan solos.</p>':'<p class="info">No hay otra fuente disponible. Si quieres pasarlo a la caja, reabre la caja primero.</p>')+
   '<div class="acts"><button type="button" class="btn sec" id="cf-x">Cancelar</button>'+(ops?'<button class="btn" id="cf-ok">Confirmar cambio</button>':'')+'</div></form>';
  if(!dlg.open)dlg.showModal();$('#cf-x').onclick=()=>verLiquidacion(l);
  const f=$('#cf-form');if(ops)f.onsubmit=async e=>{e.preventDefault();const b=$('#cf-ok'),mo=$('#cf-motivo').value.trim();if(b.disabled)return;if(mo.length<3)return toast('Escribe el motivo.',true);b.disabled=true;
   const{error:er}=await sb.rpc('corregir_fuente_pago_liquidacion',{p_movimiento_id:x.id,p_fuente:$('#cf-fuente').value,p_motivo:mo});
   if(er){b.disabled=false;return toast(traducir(er.message),true)}
   toast('Pago corregido. Caja y cuentas ya reflejan el cambio.');verLiquidacion(l)};
 });
 const editar=(titulo,detalle,actual,fn)=>{
  dlg.innerHTML='<form id="ed-form"><h2>'+titulo+'</h2><p class="mute">'+detalle+'</p><label for="ed-valor">Nuevo valor</label><input id="ed-valor" type="number" min="0" step="1" inputmode="numeric" value="'+Number(actual)+'" required><label for="ed-motivo">Motivo del cambio</label><input id="ed-motivo" maxlength="180" required placeholder="Ej.: Se pagó de menos / de más"><small class="mute">Queda guardado el valor anterior, el motivo y quién lo cambió. Nada se borra.</small><div class="acts"><button type="button" class="btn sec" id="ed-x">Cancelar</button><button class="btn" id="ed-ok">Guardar cambio</button></div></form>';
  if(!dlg.open)dlg.showModal();$('#ed-x').onclick=()=>verLiquidacion(l);
  $('#ed-form').onsubmit=async e=>{e.preventDefault();const b=$('#ed-ok');if(b.disabled)return;const mo=$('#ed-motivo').value.trim(),v=Number($('#ed-valor').value);if(mo.length<3)return toast('Escribe el motivo.',true);if(!Number.isFinite(v))return toast('Valor no válido.',true);
   b.disabled=true;const er=await fn(v,mo);if(er){b.disabled=false;return toast(traducir(er.message),true)}
   toast('Cambio guardado.');const{data:nl}=await sb.from('liquidaciones_barbero').select('*,barberos(nombre)').eq('id',l.id).maybeSingle();verLiquidacion(nl||l)};
 };
 document.querySelectorAll('[data-corregir-valor]').forEach(btn=>btn.onclick=()=>{const x=(m||[]).find(y=>y.id===btn.dataset.corregirValor);
  editar('Corregir valor del pago',esc(l.barberos?.nombre||'Barbero')+' · hoy dice '+dinero(x.valor)+'. Ajusta caja o cuenta automáticamente.',x.valor,async(v,mo)=>(await sb.rpc('corregir_valor_pago_liquidacion',{p_movimiento_id:x.id,p_valor:v,p_motivo:mo})).error)});
 const bd=$('#corregir-desc');if(bd)bd.onclick=()=>editar('Editar descuentos',esc(l.barberos?.nombre||'Barbero')+' · hoy dice '+dinero(l.total_descuentos)+'. Recalcula el neto y el saldo.',l.total_descuentos,async(v,mo)=>(await sb.rpc('corregir_descuento_liquidacion',{p_liquidacion_id:l.id,p_descuento:v,p_motivo:mo})).error);
 const form=$('#abono-form');if(form)form.onsubmit=async e=>{
  e.preventDefault();const b=$('#abono-guardar');if(b.disabled)return;
  const valor=Number($('#abono-valor').value);
  if(!(valor>0)||valor>Number(l.saldo_pendiente))return toast('El abono debe ser positivo y no superar el saldo.',true);
  b.disabled=true;
  const{error}=await sb.rpc('registrar_abono_liquidacion_barbero_fuente',{p_liquidacion_id:l.id,p_valor:valor,p_fuente:$('#abono-fuente').value,p_motivo:$('#abono-motivo').value.trim()});
  if(error){b.disabled=false;return toast(traducir(error.message),true)}
  toast('Abono registrado desde la fuente seleccionada.');historialLiquidaciones();
 };
}

// Vista clara para el barbero (solo negocios con detalle_gastos_anticipos, p. ej. Destino Barber): tarjetas tocables que filtran la lista.
async function misComisionesClara(){
 const b=S.perfil.barbero_id,nid=S.perfil.negocio_id,main=$('#main');
 const[rd,rl,rm]=await Promise.all([
  sb.from('detalle_ventas').select('id,descripcion,cantidad,subtotal,base_comision,porcentaje_comision_aplicado,comision_generada,ventas!inner(fecha_hora,barbero_id,estado_venta)').eq('negocio_id',nid).eq('ventas.barbero_id',b).eq('ventas.estado_venta','PAGADA').gt('comision_generada',0).order('id',{ascending:false}).limit(1000),
  sb.from('comisiones').select('detalle_id').eq('negocio_id',nid).eq('barbero_id',b).limit(5000),
  sb.from('movimientos_liquidacion_barbero').select('id,tipo_movimiento,valor,movimiento_origen_id,motivo,metodo_pago,fecha_hora').eq('negocio_id',nid).eq('barbero_id',b).in('tipo_movimiento',['ANTICIPO','APLICACION_ANTICIPO']).limit(5000)
 ]);
 if(rd.error)return toast(rd.error.message,true);if(rl.error)return toast(rl.error.message,true);
 const pagado=new Set((rl.data||[]).map(x=>x.detalle_id)),zona=S.negocio?.zona_horaria||'America/Bogota';
 const L=(rd.data||[]).sort((p,q)=>new Date(q.ventas.fecha_hora)-new Date(p.ventas.fecha_hora));
 const esReserva=x=>/reserva|agenda/i.test(x.descripcion||'');
 const sum=a=>a.reduce((t,x)=>t+Number(x.comision_generada||0),0);
 const pendTodo=L.filter(x=>!pagado.has(x.id));
 let pend,hist,pendServ,pendRes,desde='',hasta='';
 const mov=rm.error?[]:(rm.data||[]),aplicado={};
 mov.filter(m=>m.tipo_movimiento==='APLICACION_ANTICIPO').forEach(m=>{aplicado[m.movimiento_origen_id]=(aplicado[m.movimiento_origen_id]||0)+Number(m.valor||0)});
 const ants=mov.filter(m=>m.tipo_movimiento==='ANTICIPO').map(m=>({...m,pendiente:Math.max(0,Number(m.valor||0)-(aplicado[m.id]||0))})).filter(m=>m.pendiente>0).sort((x,y)=>new Date(y.fecha_hora)-new Date(x.fecha_hora));
 const totAnt=ants.reduce((t,m)=>t+m.pendiente,0);
 let filtro='pend',totPend=0;
 const dia=d=>{const t=new Date(d).toLocaleDateString('es-CO',{timeZone:zona,weekday:'long',day:'numeric',month:'long'});return t.charAt(0).toUpperCase()+t.slice(1)};
 const lineas=n=>n+(n===1?' línea':' líneas');
 const diaKey=d=>new Date(d).toLocaleDateString('en-CA',{timeZone:zona});
 const hora=d=>new Date(d).toLocaleTimeString('es-CO',{timeZone:zona,hour:'numeric',minute:'2-digit'});
 const TD='padding:10px 8px;border-bottom:1px solid #e3e7ee;vertical-align:top',TH='padding:8px;text-align:left;font-size:.8em;color:#5b6577;border-bottom:2px solid #16233b';
 const tabla=(filas,total)=>'<table style="width:100%;border-collapse:collapse;margin:6px 0 4px"><thead><tr><th style="'+TH+'">Concepto</th><th style="'+TH+';text-align:right;width:1%;white-space:nowrap">Comisión</th></tr></thead><tbody>'+filas+'</tbody>'+(total!==undefined?'<tfoot><tr><td style="padding:10px 8px;font-weight:700">Total</td><td style="padding:10px 8px;font-weight:700;text-align:right;white-space:nowrap">'+dinero(total)+'</td></tr></tfoot>':'')+'</table>';
 const fila=x=>'<tr><td style="'+TD+'"><strong>'+esc(x.descripcion||'Servicio')+'</strong>'+(esReserva(x)&&!/reserva/i.test(x.descripcion||'')?' <small>(reserva)</small>':'')+'<br><small style="color:#5b6577">'+hora(x.ventas.fecha_hora)+' · '+(x.porcentaje_comision_aplicado??'')+'% de '+dinero(x.base_comision??x.subtotal)+'</small></td><td style="'+TD+';text-align:right;white-space:nowrap"><strong>'+dinero(x.comision_generada)+'</strong></td></tr>';
 const grupos=lista=>{const G=new Map();lista.forEach(x=>{const k=diaKey(x.ventas.fecha_hora);if(!G.has(k))G.set(k,[]);G.get(k).push(x)});
  return [...G.values()].map(a=>'<h3 style="margin:18px 0 0">'+dia(a[0].ventas.fecha_hora)+'</h3><p class="mute" style="margin:2px 0 0">'+a.length+' en total: '+a.filter(x=>!esReserva(x)).length+' servicios'+(a.some(esReserva)?' + '+a.filter(esReserva).length+' reservas':'')+'</p>'+tabla(a.map(fila).join(''),sum(a))).join('')};
 const tarjeta=(f,t,v,sub)=>'<button type="button" data-f="'+f+'" class="mc-card" style="all:unset;box-sizing:border-box;cursor:pointer;display:block;padding:12px 14px;border:2px solid '+(filtro===f?'#16233b':'#e3e7ee')+';border-radius:12px;background:#fff;min-width:150px;flex:1"><small>'+t+'</small><br><strong style="font-size:1.25em">'+v+'</strong><br><small>'+sub+'</small></button>';
 const hoyK=()=>new Date().toLocaleDateString('en-CA',{timeZone:zona});
 const sumaDias=(k,n)=>{const d=new Date(k+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
 const recalcular=()=>{
  const ok=x=>{const k=diaKey(x.ventas.fecha_hora);return(!desde||k>=desde)&&(!hasta||k<=hasta)};
  pend=pendTodo.filter(ok);hist=L.filter(x=>pagado.has(x.id)&&ok(x));pendServ=pend.filter(x=>!esReserva(x));pendRes=pend.filter(esReserva);totPend=sum(pend);
 };
 const atajos=[['hoy','Hoy'],['ayer','Ayer'],['7','Últimos 7 días'],['mes','Este mes'],['todo','Todo']];
 const aplicaAtajo=a=>{const h=hoyK();if(a==='hoy'){desde=hasta=h}else if(a==='ayer'){desde=hasta=sumaDias(h,-1)}else if(a==='7'){desde=sumaDias(h,-6);hasta=h}else if(a==='mes'){desde=h.slice(0,8)+'01';hasta=h}else{desde='';hasta=''}};
 const atajoActivo=()=>{const h=hoyK();return !desde&&!hasta?'todo':(desde===h&&hasta===h?'hoy':(desde===sumaDias(h,-1)&&hasta===sumaDias(h,-1)?'ayer':(desde===sumaDias(h,-6)&&hasta===h?'7':(desde===h.slice(0,8)+'01'&&hasta===h?'mes':''))))};
 const pinta=()=>{
  recalcular();
  let lista=[],titulo='',vacio='No hay movimientos en esta lista.';
  if(filtro==='pend'){lista=pend;titulo='Todo lo pendiente por cobrar'}
  else if(filtro==='serv'){lista=pendServ;titulo='Servicios pendientes'}
  else if(filtro==='res'){lista=pendRes;titulo='Reservas (agenda) pendientes'}
  else if(filtro==='liq'){lista=hist.slice(0,60);titulo='Ya liquidado (últimos 60)'}
  const cuerpo=filtro==='ant'
   ?(ants.length?tabla(ants.map(m=>'<tr><td style="'+TD+'"><strong>'+esc(m.motivo||'Anticipo')+'</strong><br><small style="color:#5b6577">'+new Date(m.fecha_hora).toLocaleString('es-CO',{timeZone:zona,day:'numeric',month:'short',hour:'numeric',minute:'2-digit'})+' · '+esc(bonito(m.metodo_pago||''))+'</small></td><td style="'+TD+';text-align:right;white-space:nowrap"><strong>'+dinero(m.pendiente)+'</strong></td></tr>').join(''),totAnt).replace('>Comisión<','>Valor<'):'<p class="empty">No tienes anticipos pendientes.</p>')
   :(lista.length?grupos(lista):'<p class="empty">'+vacio+'</p>');
  const act=atajoActivo(),filtrado=!!(desde||hasta);
  const filtros='<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:end;margin-bottom:12px">'+atajos.map(([k,t])=>'<button type="button" data-a="'+k+'" class="btn '+(act===k?'':'sec')+'">'+t+'</button>').join('')+'<label style="margin:0"><small>Desde</small><input type="date" id="mc-d" value="'+desde+'"></label><label style="margin:0"><small>Hasta</small><input type="date" id="mc-h" value="'+hasta+'"></label></div>';
  main.innerHTML='<div class="head"><h2>Mis comisiones</h2></div>'+filtros+
   '<div style="background:#16233b;color:#fff;border-radius:14px;padding:16px;margin-bottom:12px"><small>Por cobrar'+(filtrado?' en el período elegido':'')+'</small><br><strong style="font-size:1.8em">'+dinero(totPend)+'</strong><br><small>'+pend.length+' en total = '+pendServ.length+' servicios ('+dinero(sum(pendServ))+') + '+pendRes.length+' reservas ('+dinero(sum(pendRes))+')'+(totAnt>0&&!filtrado?' · anticipos −'+dinero(totAnt)+' · neto estimado '+dinero(Math.max(0,totPend-totAnt)):'')+(filtrado?'<br>Total pendiente sin filtro de fechas: '+dinero(sum(pendTodo)):'')+'</small></div>'+
   '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:8px">'+tarjeta('pend','Todo pendiente',dinero(totPend),lineas(pend.length))+tarjeta('serv','Servicios (cortes)',dinero(sum(pendServ)),pendServ.length+(pendServ.length===1?' servicio':' servicios'))+tarjeta('res','Reservas (agenda)',dinero(sum(pendRes)),pendRes.length+(pendRes.length===1?' reserva':' reservas'))+(ants.length?tarjeta('ant','Anticipos',dinero(totAnt),ants.length+' pendiente'+(ants.length===1?'':'s')):'')+tarjeta('liq','Ya liquidado',dinero(sum(hist)),lineas(hist.length))+'</div>'+
   '<p class="mute" style="margin:4px 0 0">Toca una tarjeta para ver el detalle. Estás viendo: <strong>'+(filtro==='ant'?'Anticipos pendientes':titulo)+'</strong></p>'+cuerpo;
  main.querySelectorAll('[data-f]').forEach(c=>c.onclick=()=>{filtro=c.dataset.f;pinta()});
  main.querySelectorAll('[data-a]').forEach(c=>c.onclick=()=>{aplicaAtajo(c.dataset.a);pinta()});
  const cambio=()=>{const d=$('#mc-d').value,h=$('#mc-h').value,okf=v=>!v||/^20\d\d-\d\d-\d\d$/.test(v);if(!okf(d)||!okf(h))return;desde=d;hasta=h;if(desde&&hasta&&desde>hasta){[desde,hasta]=[hasta,desde]}pinta()};
  $('#mc-d').onchange=cambio;$('#mc-h').onchange=cambio;
 };
 pinta();
}
async function misComisiones(){
 if(S.negocio?.detalle_gastos_anticipos&&S.perfil.barbero_id)return misComisionesClara();
 const b=S.perfil.barbero_id,main=$('#main');
 if(!b)return main.innerHTML='<div class="head"><h2>Mis comisiones</h2></div><p class="empty">Tu usuario no está ligado a un barbero. Pide a la administración que lo configure.</p>';
 const[rd,rl]=await Promise.all([sb.from('detalle_ventas').select('id,descripcion,cantidad,subtotal,base_comision,porcentaje_comision_aplicado,comision_generada,ventas!inner(fecha_hora,barbero_id,estado_venta)').eq('negocio_id',S.perfil.negocio_id).eq('ventas.barbero_id',b).eq('ventas.estado_venta','PAGADA').gt('comision_generada',0).limit(500),sb.from('comisiones').select('detalle_id').eq('negocio_id',S.perfil.negocio_id).eq('barbero_id',b).limit(2000)]);
 if(rd.error)return toast(rd.error.message,true);if(rl.error)return toast(rl.error.message,true);
 const d=rd.data||[],l=rl.data||[];
 const pagado=new Set((l||[]).map(x=>x.detalle_id)),L=(d||[]).sort((p,q)=>new Date(q.ventas.fecha_hora)-new Date(p.ventas.fecha_hora)),pend=L.filter(x=>!pagado.has(x.id)),hist=L.filter(x=>pagado.has(x.id)),sum=a=>a.reduce((t,x)=>t+Number(x.comision_generada),0);
 const fl=x=>fila2(esc(x.descripcion)+'<br><small>'+new Date(x.ventas.fecha_hora).toLocaleDateString('es-CO',{day:'numeric',month:'short'})+(x.porcentaje_comision_aplicado!==null&&x.porcentaje_comision_aplicado!==undefined?' · '+x.porcentaje_comision_aplicado+'%':'')+'</small>',dinero(x.comision_generada));
 main.innerHTML=`<div class="head"><h2>Mis comisiones</h2></div><div class="kp"><div><small>Por cobrar</small><strong>${dinero(sum(pend))}</strong></div><div><small>Ya liquidado</small><strong>${dinero(sum(hist))}</strong></div></div>
 ${pend.length?'<label>Pendientes</label>'+pend.slice(0,30).map(fl).join(''):'<p class="empty">No tienes comisiones pendientes.</p>'}${hist.length?'<label>Últimas liquidadas</label>'+hist.slice(0,15).map(fl).join(''):''}`;
}


function bloqueTransferencias(L,nota){
 const T=(L||[]).filter(p=>p.metodo_pago==='TRANSFERENCIA').sort((a,b)=>new Date(b.fecha_hora)-new Date(a.fecha_hora)),total=T.reduce((s,p)=>s+Number(p.valor_pago||0),0);
 if(!T.length)return '<div class="transfer-info"><div class="transfer-sum"><span>Transferencias recibidas</span><strong>'+dinero(0)+'</strong></div></div>';
 const nombreCuenta=p=>p.cuentas?p.cuentas.nombre+(p.cuentas.detalle?' ('+p.cuentas.detalle+')':''):'Sin cuenta registrada',por={};
 T.forEach(p=>{const n=nombreCuenta(p);por[n]=(por[n]||0)+Number(p.valor_pago||0)});
 const fh=d=>new Date(d).toLocaleString('es-CO',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
 return '<details class="transfer-info"><summary class="transfer-sum"><span>Transferencias recibidas <small>· '+T.length+' pago'+(T.length===1?'':'s')+' · toca para ver el detalle</small></span><strong>'+dinero(total)+'</strong></summary><div class="transfer-body">'+
  '<div class="transfer-group">Por cuenta</div>'+Object.entries(por).map(([n,v])=>'<div class="transfer-row"><span>'+esc(n)+'</span><strong>'+dinero(v)+'</strong></div>').join('')+
  '<div class="transfer-group">Movimientos</div>'+T.map(p=>'<div class="transfer-row"><span>'+esc(p.ventas?.clientes?.nombre||'Cliente de paso')+'<small>'+fh(p.fecha_hora)+' · '+esc(nombreCuenta(p))+'</small></span><strong>'+dinero(p.valor_pago)+'</strong></div>').join('')+
  '<small class="transfer-note">'+esc(nota||'Solo informativo.')+'</small></div></details>';
}
async function transferenciasLiquidacion(p){
 const caja=document.querySelector('#liq-transf');if(!caja)return;
 const ids=[...new Set(p.L.map(x=>x.ventas?.id).filter(Boolean))],T=[];
 for(let i=0;i<ids.length;i+=60){
  const{data,error}=await sb.from('pagos').select('valor_pago,metodo_pago,fecha_hora,cuentas(nombre,detalle),ventas(clientes(nombre))').eq('negocio_id',S.perfil.negocio_id).eq('estado_pago','REGISTRADO').eq('metodo_pago','TRANSFERENCIA').in('venta_id',ids.slice(i,i+60));
  if(error){caja.innerHTML='';return}
  T.push(...(data||[]));
 }
 if(document.querySelector('#liq-transf')!==caja)return;
 caja.innerHTML=bloqueTransferencias(T,'Transferencias con las que se pagaron estos servicios. Solo informativo: no cambia el valor de la liquidación.');
}
function detallePagos(m,L){
 const por={};L.forEach(p=>{const n=p.cuentas?p.cuentas.nombre+(p.cuentas.detalle?' ('+p.cuentas.detalle+')':''):'Sin cuenta registrada';por[n]=(por[n]||0)+Number(p.valor_pago)});
 dlg.innerHTML=`<h2>Cobrado en ${bonito(m).toLowerCase()}</h2><p class="tot">${dinero(L.reduce((t,p)=>t+Number(p.valor_pago),0))}</p>
 ${m==='EFECTIVO'?'':'<label>Por cuenta</label>'+Object.entries(por).map(([n,v])=>fila2(esc(n),dinero(v))).join('')}
 <label>Movimientos</label>${L.map(p=>fila2(hora(p.fecha_hora)+', '+esc(p.ventas?.clientes?.nombre||'Cliente de paso')+(p.cuentas&&m!=='EFECTIVO'?'<br><small>'+esc(p.cuentas.nombre)+'</small>':''),dinero(p.valor_pago))).join('')}
 <div class="acts"><button type="button" class="btn sec" id="cx">Cerrar</button></div>`;
 dlg.showModal();$('#cx').onclick=()=>dlg.close();
}

 return { caja, comisiones, misComisiones };
}
