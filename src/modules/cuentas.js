// Libro financiero con dos cuentas operativas y trazabilidad de cada origen de fondos.
const TIPOS={EFECTIVO:'Efectivo oficina',NEQUI:'Nequi'};
export function crearModuloCuentas(deps) {
 const { $, dlg, sb, S, esc, dinero, traducir, toast, bonito=x=>String(x??'') } = deps;
 const hoy=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
 const desde=f=>f?new Date(f+'T00:00:00-05:00').toISOString():null;
 const suma=(a,k)=>a.reduce((s,x)=>s+Number(x[k]||0),0);
 function movimientos(c,pagos,gastos,compras,unica,cajas,traslados=[]){
  const d=c.fecha_saldo_inicial?new Date(desde(c.fecha_saldo_inicial)):null,despues=t=>!d||new Date(t)>=d;
  const ef=c.tipo==='EFECTIVO';
  const ing=ef?[]:pagos.filter(p=>despues(p.fecha_hora)&&p.ventas?.estado_venta!=='ANULADA'&&p.cuenta_id===c.id);
  const sal=[...gastos.filter(g=>despues(g.fecha_hora)&&g.cuenta_id===c.id).map(g=>Number(g.valor)),...compras.filter(p=>despues(p.fecha_pago)&&p.cuenta_id===c.id).map(p=>Number(p.valor_pago))];
  const ts=traslados.filter(t=>despues(t.fecha_hora));
  const ti=ts.filter(t=>t.cuenta_destino_id===c.id).reduce((s,t)=>s+Number(t.valor||0),0);
  const to=ts.filter(t=>t.cuenta_origen_id===c.id).reduce((s,t)=>s+Number(t.valor||0),0);
  const K=ef?(cajas||[]).filter(k=>despues(k.fecha_apertura)):[];
  const ingresos=(ef?suma(K.filter(k=>k.estado_caja==='CERRADA'),'efectivo_contado'):suma(ing,'valor_pago'))+ti;
  const salidas=(ef?suma(K,'saldo_inicial'):0)+sal.reduce((s,v)=>s+v,0)+to;
  return{ingresos,salidas,saldo:Number(c.saldo_inicial||0)+ingresos-salidas};
 }
 const ICO={EFECTIVO:'
 const fm=t=>new Date(t).toLocaleString('es-CO',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
 async function cuentas(){
  const main=$('#main'),nid=S.perfil.negocio_id;
  main.innerHTML='<section class="ct"><p class="mute">Cargando cuentas…</p></section>';
  const[rc,rp,rg,rk,rt,rj]=await Promise.all([
   sb.from('cuentas').select('*').eq('negocio_id',nid).order('nombre'),
   sb.from('pagos').select('valor_pago,metodo_pago,cuenta_id,fecha_hora,ventas(estado_venta)').eq('negocio_id',nid).eq('estado_pago','REGISTRADO'),
   sb.from('gastos').select('valor,metodo_pago,fecha_hora,cuenta_id,caja_id').eq('negocio_id',nid).eq('estado_gasto','REGISTRADO'),
   sb.from('pagos_compras_inventario').select('valor_pago,metodo_pago,fecha_pago,cuenta_id,caja_id').eq('negocio_id',nid),
   sb.from('traslados_cuentas').select('cuenta_origen_id,cuenta_destino_id,valor,fecha_hora').eq('negocio_id',nid),
   sb.from('cajas').select('id,fecha_apertura,fecha_cierre,saldo_inicial,efectivo_contado,estado_caja').eq('negocio_id',nid)]);
  const fallo=[rc,rp,rg,rk,rt,rj].find(r=>r.error);if(fallo)return toast('No fue posible cargar las cuentas: '+traducir(fallo.error.message),true);
  const lista=(rc.data||[]).filter(x=>['EFECTIVO','NEQUI'].includes(x.tipo)),pagos=rp.data||[],gastos=rg.data||[],compras=rk.data||[],traslados=rt.data||[],cajas=rj.data||[],abierta=cajas.find(k=>k.estado_caja==='ABIERTA');
  const fechaInicioNequi=lista.find(x=>x.tipo==='NEQUI')?.fecha_saldo_inicial,desdeNequi=fechaInicioNequi?new Date(desde(fechaInicioNequi)):null;
  const pendientesLegacy=[...gastos.filter(g=>g.metodo_pago!=='EFECTIVO'&&!g.cuenta_id&&(!desdeNequi||new Date(g.fecha_hora)>=desdeNequi)).map(g=>Number(g.valor||0)),...compras.filter(p=>p.metodo_pago!=='EFECTIVO'&&!p.cuenta_id&&(!desdeNequi||new Date(p.fecha_pago)>=desdeNequi)).map(p=>Number(p.valor_pago||0))],totalPendienteLegacy=pendientesLegacy.reduce((s,v)=>s+v,0);
  let enCaja=null;if(abierta){const{data:ec}=await sb.rpc('efectivo_en_caja');enCaja=ec==null?null:Number(ec)}
  const orden=c=>({EFECTIVO:0,NEQUI:1}[c.tipo]??2);lista.sort((a,b)=>orden(a)-orden(b)||a.nombre.localeCompare(b.nombre));
  const M=Object.fromEntries(lista.map(c=>[c.id,movimientos(c,pagos,gastos,compras,false,cajas,traslados)]));
  const activas=lista.filter(c=>c.estado==='ACTIVO'),total=activas.reduce((t,c)=>t+M[c.id].saldo,0);
  const kpi=(t,v,cl)=>`<div class="ct-kpi"><small>${t}</small><strong${cl?` class="${cl}"`:''}>${dinero(v)}</strong></div>`;
  const tarjeta=c=>{const m=M[c.id],sin=!c.fecha_saldo_inicial,salidas=true;
   return `<article class="ct-card${c.estado==='ACTIVO'?'':' off'}"><div class="ct-card-top"><span class="ct-ico t-${esc(c.tipo)}">${ICO[c.tipo]||'◎'}</span><div class="ct-id"><strong>${esc(c.nombre)}</strong><small>${esc(c.detalle||'Sin detalle')}</small></div><span class="ct-badge">${c.estado==='ACTIVO'?(TIPOS[c.tipo]||'Otra cuenta'):'Inactiva'}</span></div>
   <div class="ct-balance"><small>Saldo actual</small><strong>${dinero(m.saldo)}</strong>${c.tipo==='EFECTIVO'&&abierta?`<small>Caja abierta: ${enCaja===null?'—':dinero(enCaja)} en el cajón. Entra a esta cuenta cuando se cierre la caja.</small>`:''}</div>
   <dl class="ct-stats"><div><dt>Saldo inicial</dt><dd>${dinero(c.saldo_inicial||0)}</dd><small>${sin?'Sin registrar':esc(c.fecha_saldo_inicial)}</small></div><div><dt>Entradas</dt><dd class="in">${dinero(m.ingresos)}</dd></div><div><dt>Salidas</dt><dd class="out">${salidas?dinero(m.salidas):'—'}</dd></div></dl>
   <div class="ct-actions"><button class="btn" data-mv="${c.id}">Movimientos</button><button class="btn sec" data-rt="${c.id}">Retirar dinero</button></div></article>`};
  main.innerHTML=`<section class="ct"><header class="ct-head"><div><span class="ct-eyebrow">CONTROL FINANCIERO</span><h2>Cuentas</h2><p>Saldo de Efectivo oficina y Nequi, con entradas, salidas y traslados identificados.</p></div><button class="btn" id="cu-traslado">Trasladar dinero</button></header>
   <div class="ct-kpis">${kpi('Total disponible',total,'')}${activas.filter(c=>c.tipo==='EFECTIVO').map(c=>kpi('En efectivo',M[c.id].saldo)).join('')}${activas.filter(c=>c.tipo!=='EFECTIVO').length?kpi('En cuentas digitales',activas.filter(c=>c.tipo!=='EFECTIVO').reduce((t,c)=>t+M[c.id].saldo,0)):''}</div>
   ${totalPendienteLegacy>0?'<div class="info"><strong>Nequi pendiente de conciliación histórica</strong><p>Hay '+pendientesLegacy.length+' egreso(s) antiguo(s), por '+dinero(totalPendienteLegacy)+', sin cuenta de origen registrada. No se descuentan de Nequi para no inventar su procedencia. El saldo mostrado es provisional hasta confirmar el saldo real.</p></div>':''}
   <div class="ct-grid">${lista.length?lista.map(tarjeta).join(''):'<p class="empty">Aún no hay cuentas.</p>'}</div>
   <p class="ct-note">Los pagos digitales se registran en Nequi. El efectivo del cajón vuelve a Efectivo oficina al cerrar el turno, descontando la base de apertura. Los egresos históricos sin fuente se muestran aparte y no se asignan automáticamente.</p></section>`;
  $('#cu-traslado').onclick=()=>formTraslado(lista.filter(x=>x.estado==='ACTIVO'));
  const por=id=>lista.find(c=>c.id===id);
  document.querySelectorAll('[data-mv]').forEach(b=>b.onclick=()=>detalle(por(b.dataset.mv)));
  document.querySelectorAll('[data-rt]').forEach(b=>{const c=por(b.dataset.rt);b.onclick=()=>formRetiro(c,M[c.id].saldo)});
 }
 async function detalle(c,rango){
  const main=$('#main'),nid=S.perfil.negocio_id,ef=c.tipo==='EFECTIVO',hoyS=hoy(),r0=rango||{desde:hoyS.slice(0,8)+'01',hasta:hoyS};
  main.innerHTML='<section class="ct"><p class="mute">Cargando movimientos…</p></section>';
  const[rp,rg,rk,rj,rt]=await Promise.all([
   sb.from('pagos').select('valor_pago,metodo_pago,cuenta_id,fecha_hora,ventas(estado_venta,clientes(nombre),barberos(nombre))').eq('negocio_id',nid).eq('estado_pago','REGISTRADO'),
   sb.from('gastos').select('valor,metodo_pago,fecha_hora,categoria_gasto,descripcion,cuenta_id,caja_id').eq('negocio_id',nid).eq('estado_gasto','REGISTRADO'),
   sb.from('pagos_compras_inventario').select('valor_pago,metodo_pago,fecha_pago,cuenta_id,caja_id').eq('negocio_id',nid),
   sb.from('cajas').select('id,fecha_apertura,fecha_cierre,saldo_inicial,efectivo_contado,efectivo_esperado,diferencia,estado_caja').eq('negocio_id',nid),
   sb.from('traslados_cuentas').select('cuenta_origen_id,cuenta_destino_id,valor,fecha_hora,motivo').eq('negocio_id',nid)
  ]);
  const fallo=[rp,rg,rk,rj,rt].find(r=>r.error);if(fallo)return toast('No fue posible cargar los movimientos: '+traducir(fallo.error.message),true);
  const d0=c.fecha_saldo_inicial?new Date(desde(c.fecha_saldo_inicial)):null,ok=t=>(!d0||new Date(t)>=d0);
  const dif=k=>Number(k.diferencia||0);
  const cajaMov=k=>[{f:k.fecha_apertura,e:0,s:Number(k.saldo_inicial||0),t:'Base para abrir la caja',d:'Sale del efectivo de la oficina'},...(k.estado_caja==='CERRADA'?[{f:k.fecha_cierre,e:Number(k.efectivo_contado||0),s:0,t:'Cierre de caja',d:'Efectivo contado'+(dif(k)?' · '+(dif(k)>0?'sobrante ':'faltante ')+dinero(Math.abs(dif(k))):' · cuadrado')}]:[])];
  const L=[
   ...(ef?(rj.data||[]).filter(k=>ok(k.fecha_apertura)).flatMap(cajaMov):[]),
   ...(!ef?(rp.data||[]).filter(p=>ok(p.fecha_hora)&&p.ventas?.estado_venta!=='ANULADA'&&p.cuenta_id===c.id).map(p=>({f:p.fecha_hora,e:Number(p.valor_pago),s:0,t:'Cobro · '+(p.ventas?.clientes?.nombre||'Cliente de paso'),d:(p.ventas?.barberos?.nombre?'Barbero: '+p.ventas.barberos.nombre+' · ':'')+bonito(p.metodo_pago)})):[]),
   ...(rg.data||[]).filter(g=>ok(g.fecha_hora)&&g.cuenta_id===c.id).map(g=>({f:g.fecha_hora,e:0,s:Number(g.valor),t:g.descripcion||bonito(g.categoria_gasto),d:bonito(g.categoria_gasto||'Gasto')+' · '+bonito(g.metodo_pago)})),
   ...(rk.data||[]).filter(p=>ok(p.fecha_pago)&&p.cuenta_id===c.id).map(p=>({f:p.fecha_pago,e:0,s:Number(p.valor_pago),t:'Pago de compra de inventario',d:bonito(p.metodo_pago)})),
   ...(rt.data||[]).filter(t=>ok(t.fecha_hora)&&(t.cuenta_origen_id===c.id||t.cuenta_destino_id===c.id)).map(t=>({f:t.fecha_hora,e:t.cuenta_destino_id===c.id?Number(t.valor):0,s:t.cuenta_origen_id===c.id?Number(t.valor):0,t:'Traslado entre cuentas',d:t.motivo||'Movimiento interno'}))
  ].sort((a,b)=>new Date(a.f)-new Date(b.f));
  let acum=Number(c.saldo_inicial||0);L.forEach(m=>{acum+=m.e-m.s;m.saldo=acum});
  const a=r0.desde?new Date(desde(r0.desde)):null,z=r0.hasta?new Date(new Date(desde(r0.hasta)).getTime()+864e5):null;
  const V=L.filter(m=>(!a||new Date(m.f)>=a)&&(!z||new Date(m.f)<z)),antes=L.filter(m=>a&&new Date(m.f)<a);
  const ini=Number(c.saldo_inicial||0)+suma(antes,'e')-suma(antes,'s'),ent=suma(V,'e'),sal=suma(V,'s'),fin=ini+ent-sal;
  const tile=(t,v,cl)=>'<div class="ct-kpi"><small>'+t+'</small><strong'+(cl?' class="'+cl+'"':'')+'>'+dinero(v)+'</strong></div>';
  main.innerHTML='<section class="ct"><header class="ct-head"><div><button class="ct-back" id="mv-volver">← Volver a cuentas</button><span class="ct-eyebrow">'+esc(TIPOS[c.tipo]||'Cuenta').toUpperCase()+'</span><h2>'+esc(c.nombre)+'</h2>'+(c.detalle?'<p>'+esc(c.detalle)+'</p>':'')+'</div><form class="ct-filter" id="mv-form"><label>Desde<input type="date" id="mv-d" value="'+(r0.desde||'')+'"></label><label>Hasta<input type="date" id="mv-h" value="'+(r0.hasta||'')+'"></label></form></header>'+
   '<div class="ct-kpis four">'+tile('Saldo inicial del período',ini)+tile('Entradas',ent,'in')+tile('Salidas',sal,'out')+tile('Saldo final',fin)+'</div>'+
   '<div class="ct-table" role="table" aria-label="Movimientos de '+esc(c.nombre)+'"><div class="ct-row ct-th" role="row"><span>Fecha</span><span>Concepto</span><span class="num">Entrada</span><span class="num">Salida</span><span class="num">Saldo</span></div>'+
   (V.length?V.slice().reverse().map(m=>'<div class="ct-row" role="row"><span class="ct-date">'+fm(m.f)+'</span><span class="ct-concept"><strong>'+esc(m.t)+'</strong><small>'+esc(m.d)+'</small></span><span class="num in">'+(m.e>0?'+'+dinero(m.e):'')+'</span><span class="num out">'+(m.s>0?'−'+dinero(m.s):'')+'</span><span class="num bal">'+dinero(m.saldo)+'</span></div>').join(''):'<p class="empty ct-empty">No hay movimientos en este período.</p>')+'</div><p class="ct-note">'+V.length+' movimiento'+(V.length===1?'':'s')+' en el período seleccionado.</p></section>';
  const nuevo=()=>detalle(c,{desde:$('#mv-d').value,hasta:$('#mv-h').value});
  $('#mv-volver').onclick=cuentas;$('#mv-d').onchange=nuevo;$('#mv-h').onchange=nuevo;
 }
 function formTraslado(cuentas){
  if(cuentas.length<2)return toast('Se necesitan las dos cuentas activas para trasladar dinero.',true);
  const opciones=cuentas.map(c=>'<option value="'+c.id+'">'+esc(c.nombre)+'</option>').join('');
  dlg.innerHTML='<form id="df"><h2>Trasladar dinero</h2><p class="mute">Un traslado mueve dinero entre cuentas; no se registra como gasto.</p><label>Cuenta de origen<select id="tr-o">'+opciones+'</select></label><label>Cuenta de destino<select id="tr-d">'+opciones+'</select></label><label>Valor<input id="tr-v" type="number" min="1" step="1" required></label><label>Motivo<input id="tr-m" maxlength="180" required></label><div class="actions"><button type="button" class="btn sec" id="cx">Cancelar</button><button class="btn">Confirmar traslado</button></div></form>';
  dlg.showModal();$('#cx').onclick=()=>dlg.close();
  let guardando=false;$('#df').onsubmit=async e=>{e.preventDefault();if(guardando)return;const origen=$('#tr-o').value,destino=$('#tr-d').value,valor=Number($('#tr-v').value),motivo=$('#tr-m').value.trim();
   if(origen===destino)return toast('Selecciona cuentas diferentes.',true);if(!(valor>0)||motivo.length<3)return toast('Revisa el valor y el motivo del traslado.',true);
   guardando=true;const b=e.target.querySelector('button[type="submit"],button:not([type])');if(b)b.disabled=true;
   const{error}=await sb.rpc('trasladar_dinero_cuenta',{p_cuenta_origen:origen,p_cuenta_destino:destino,p_valor:valor,p_motivo:motivo});
   if(error){guardando=false;if(b)b.disabled=false;return toast(traducir(error.message),true)}dlg.close();toast('Traslado registrado');cuentas();
  };
 }
 function formRetiro(c,saldo){
  dlg.innerHTML=`<form id="df"><h2>Retirar dinero · ${esc(c.nombre)}</h2><p class="mute">Saldo actual: <strong>${dinero(saldo)}</strong>. El retiro sale directamente de esta cuenta y no requiere caja abierta.</p><label for="rt_v">Valor a retirar (COP)</label><input id="rt_v" type="number" min="1" step="1" inputmode="decimal" required><label for="rt_m">Motivo</label><input id="rt_m" maxlength="180" placeholder="Ej. Retiro del dueño, consignación" required><div class="actions"><button type="button" class="btn sec" id="cx">Cancelar</button><button class="btn">Retirar</button></div></form>`;
  dlg.showModal();$('#cx').onclick=()=>dlg.close();
  let g=false;$('#df').onsubmit=async e=>{e.preventDefault();if(g)return;const v=Number($('#rt_v').value),m=$('#rt_m').value.trim();
   if(!(v>0))return toast('Escribe un valor mayor que cero.',true);if(m.length<3)return toast('Escribe el motivo del retiro.',true);
   if(v>saldo)return toast('No puedes retirar más del saldo de la cuenta ('+dinero(saldo)+').',true);
   g=true;const{error}=await sb.rpc('retirar_dinero_cuenta',{p_cuenta_id:c.id,p_valor:v,p_motivo:m});
   if(error){g=false;return toast(traducir(error.message),true)}dlg.close();toast('Retiro registrado');cuentas()};
 }
 function formSaldo(c){
  dlg.innerHTML=`<form id="df"><h2>Saldo inicial · ${esc(c.nombre)}</h2><p class="mute">Registra con cuánto dinero empieza esta cuenta y desde qué fecha. Los movimientos anteriores a esa fecha no se suman.</p><label for="cs_v">Saldo inicial (COP)</label><input id="cs_v" type="number" min="0" step="1" inputmode="decimal" value="${Number(c.saldo_inicial||0)}" required><label for="cs_f">Fecha del saldo inicial</label><input id="cs_f" type="date" value="${esc(c.fecha_saldo_inicial||hoy())}" required><div class="actions"><button type="button" class="btn sec" id="cx">Cancelar</button><button class="btn">Guardar</button></div></form>`;
  dlg.showModal();$('#cx').onclick=()=>dlg.close();
  let g=false;$('#df').onsubmit=async e=>{e.preventDefault();if(g)return;const v=Number($('#cs_v').value),f=$('#cs_f').value;if(!Number.isFinite(v)||v<0)return toast('El saldo inicial debe ser un valor válido y no negativo.',true);if(!f)return toast('Indica la fecha del saldo inicial.',true);g=true;
   const{error}=await sb.from('cuentas').update({saldo_inicial:v,fecha_saldo_inicial:f}).eq('negocio_id',S.perfil.negocio_id).eq('id',c.id);if(error){g=false;return toast(traducir(error.message),true)}dlg.close();toast('Saldo inicial guardado');cuentas()};
 }
 function formCuenta(c){
  dlg.innerHTML=`<form id="df"><h2>${c?'Editar cuenta':'Nueva cuenta'}</h2><label for="cc_n">Nombre</label><input id="cc_n" required value="${esc(c?.nombre||'')}"><label for="cc_d">Número o detalle</label><input id="cc_d" value="${esc(c?.detalle||'')}">${c?'':`<label for="cc_t">Tipo</label><select id="cc_t">${Object.entries(TIPOS).filter(([k])=>k!=='EFECTIVO').map(([k,l])=>`<option value="${k}">${l}</option>`).join('')}</select>`}<div class="actions"><button type="button" class="btn sec" id="cx">Cancelar</button>${c?`<button type="button" class="btn sec" id="tg">${c.estado==='ACTIVO'?'Desactivar':'Activar'}</button>`:''}<button class="btn">Guardar</button></div></form>`;
  dlg.showModal();$('#cx').onclick=()=>dlg.close();
  if(c)$('#tg').onclick=async()=>{const{error}=await sb.from('cuentas').update({estado:c.estado==='ACTIVO'?'INACTIVO':'ACTIVO'}).eq('negocio_id',S.perfil.negocio_id).eq('id',c.id);if(error)return toast(traducir(error.message),true);dlg.close();cuentas()};
  let g=false;$('#df').onsubmit=async e=>{e.preventDefault();if(g)return;const nombre=$('#cc_n').value.trim();if(nombre.length<2)return toast('Escribe el nombre de la cuenta.',true);g=true;
   const o={nombre,detalle:$('#cc_d').value.trim()||null};
   const{error}=c?await sb.from('cuentas').update(o).eq('negocio_id',S.perfil.negocio_id).eq('id',c.id):await sb.from('cuentas').insert({...o,negocio_id:S.perfil.negocio_id,tipo:$('#cc_t').value,estado:'ACTIVO'});
   if(error){g=false;return toast(traducir(error.message),true)}dlg.close();toast('Cuenta guardada');cuentas()};
 }
 return { cuentas };
}
,NEQUI:'N'};
 const fm=t=>new Date(t).toLocaleString('es-CO',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
 async function cuentas(){
  const main=$('#main'),nid=S.perfil.negocio_id;
  main.innerHTML='<section class="ct"><p class="mute">Cargando cuentas…</p></section>';
  const[rc,rp,rg,rk,rt,rj]=await Promise.all([
   sb.from('cuentas').select('*').eq('negocio_id',nid).order('nombre'),
   sb.from('pagos').select('valor_pago,metodo_pago,cuenta_id,fecha_hora,ventas(estado_venta)').eq('negocio_id',nid).eq('estado_pago','REGISTRADO'),
   sb.from('gastos').select('valor,metodo_pago,fecha_hora,cuenta_id,caja_id').eq('negocio_id',nid).eq('estado_gasto','REGISTRADO'),
   sb.from('pagos_compras_inventario').select('valor_pago,metodo_pago,fecha_pago,cuenta_id,caja_id').eq('negocio_id',nid),
   sb.from('traslados_cuentas').select('cuenta_origen_id,cuenta_destino_id,valor,fecha_hora').eq('negocio_id',nid),
   sb.from('cajas').select('id,fecha_apertura,fecha_cierre,saldo_inicial,efectivo_contado,estado_caja').eq('negocio_id',nid)]);
  const fallo=[rc,rp,rg,rk,rt,rj].find(r=>r.error);if(fallo)return toast('No fue posible cargar las cuentas: '+traducir(fallo.error.message),true);
  const lista=(rc.data||[]).filter(x=>['EFECTIVO','NEQUI'].includes(x.tipo)),pagos=rp.data||[],gastos=rg.data||[],compras=rk.data||[],traslados=rt.data||[],cajas=rj.data||[],abierta=cajas.find(k=>k.estado_caja==='ABIERTA');
  const pendientesLegacy=[...gastos.filter(g=>g.metodo_pago!=='EFECTIVO'&&!g.cuenta_id).map(g=>Number(g.valor||0)),...compras.filter(p=>p.metodo_pago!=='EFECTIVO'&&!p.cuenta_id).map(p=>Number(p.valor_pago||0))],totalPendienteLegacy=pendientesLegacy.reduce((s,v)=>s+v,0);
  let enCaja=null;if(abierta){const{data:ec}=await sb.rpc('efectivo_en_caja');enCaja=ec==null?null:Number(ec)}
  const orden=c=>({EFECTIVO:0,NEQUI:1}[c.tipo]??2);lista.sort((a,b)=>orden(a)-orden(b)||a.nombre.localeCompare(b.nombre));
  const M=Object.fromEntries(lista.map(c=>[c.id,movimientos(c,pagos,gastos,compras,false,cajas,traslados)]));
  const activas=lista.filter(c=>c.estado==='ACTIVO'),total=activas.reduce((t,c)=>t+M[c.id].saldo,0);
  const kpi=(t,v,cl)=>`<div class="ct-kpi"><small>${t}</small><strong${cl?` class="${cl}"`:''}>${dinero(v)}</strong></div>`;
  const tarjeta=c=>{const m=M[c.id],sin=!c.fecha_saldo_inicial,salidas=true;
   return `<article class="ct-card${c.estado==='ACTIVO'?'':' off'}"><div class="ct-card-top"><span class="ct-ico t-${esc(c.tipo)}">${ICO[c.tipo]||'◎'}</span><div class="ct-id"><strong>${esc(c.nombre)}</strong><small>${esc(c.detalle||'Sin detalle')}</small></div><span class="ct-badge">${c.estado==='ACTIVO'?(TIPOS[c.tipo]||'Otra cuenta'):'Inactiva'}</span></div>
   <div class="ct-balance"><small>Saldo actual</small><strong>${dinero(m.saldo)}</strong>${c.tipo==='EFECTIVO'&&abierta?`<small>Caja abierta: ${enCaja===null?'—':dinero(enCaja)} en el cajón. Entra a esta cuenta cuando se cierre la caja.</small>`:''}</div>
   <dl class="ct-stats"><div><dt>Saldo inicial</dt><dd>${dinero(c.saldo_inicial||0)}</dd><small>${sin?'Sin registrar':esc(c.fecha_saldo_inicial)}</small></div><div><dt>Entradas</dt><dd class="in">${dinero(m.ingresos)}</dd></div><div><dt>Salidas</dt><dd class="out">${salidas?dinero(m.salidas):'—'}</dd></div></dl>
   <div class="ct-actions"><button class="btn" data-mv="${c.id}">Movimientos</button><button class="btn sec" data-rt="${c.id}">Retirar dinero</button></div></article>`};
  main.innerHTML=`<section class="ct"><header class="ct-head"><div><span class="ct-eyebrow">CONTROL FINANCIERO</span><h2>Cuentas</h2><p>Saldo de Efectivo oficina y Nequi, con entradas, salidas y traslados identificados.</p></div><button class="btn" id="cu-traslado">Trasladar dinero</button></header>
   <div class="ct-kpis">${kpi('Total disponible',total,'')}${activas.filter(c=>c.tipo==='EFECTIVO').map(c=>kpi('En efectivo',M[c.id].saldo)).join('')}${activas.filter(c=>c.tipo!=='EFECTIVO').length?kpi('En cuentas digitales',activas.filter(c=>c.tipo!=='EFECTIVO').reduce((t,c)=>t+M[c.id].saldo,0)):''}</div>
   ${totalPendienteLegacy>0?'<div class="info"><strong>Nequi pendiente de conciliación histórica</strong><p>Hay '+pendientesLegacy.length+' egreso(s) antiguo(s), por '+dinero(totalPendienteLegacy)+', sin cuenta de origen registrada. No se descuentan de Nequi para no inventar su procedencia. El saldo mostrado es provisional hasta confirmar el saldo real.</p></div>':''}
   <div class="ct-grid">${lista.length?lista.map(tarjeta).join(''):'<p class="empty">Aún no hay cuentas.</p>'}</div>
   <p class="ct-note">Lo que se cobra o se paga por transferencia (incluidas liquidaciones y anticipos) se asocia a la cuenta Nequi. El efectivo de la caja entra a Efectivo barbería solo al cerrarla (se suma lo contado y se descuenta la base con la que se abrió).</p></section>`;
  $('#cu-traslado').onclick=()=>formTraslado(lista.filter(x=>x.estado==='ACTIVO'));
  const por=id=>lista.find(c=>c.id===id);
  document.querySelectorAll('[data-mv]').forEach(b=>b.onclick=()=>detalle(por(b.dataset.mv)));
  document.querySelectorAll('[data-rt]').forEach(b=>{const c=por(b.dataset.rt);b.onclick=()=>formRetiro(c,M[c.id].saldo)});
 }
 async function detalle(c,rango){
  const main=$('#main'),nid=S.perfil.negocio_id,ef=c.tipo==='EFECTIVO',hoyS=hoy(),r0=rango||{desde:hoyS.slice(0,8)+'01',hasta:hoyS};
  main.innerHTML='<section class="ct"><p class="mute">Cargando movimientos…</p></section>';
  const[rp,rg,rk,rj,rt]=await Promise.all([
   sb.from('pagos').select('valor_pago,metodo_pago,cuenta_id,fecha_hora,ventas(estado_venta,clientes(nombre),barberos(nombre))').eq('negocio_id',nid).eq('estado_pago','REGISTRADO'),
   sb.from('gastos').select('valor,metodo_pago,fecha_hora,categoria_gasto,descripcion,cuenta_id,caja_id').eq('negocio_id',nid).eq('estado_gasto','REGISTRADO'),
   sb.from('pagos_compras_inventario').select('valor_pago,metodo_pago,fecha_pago,cuenta_id,caja_id').eq('negocio_id',nid),
   sb.from('cajas').select('id,fecha_apertura,fecha_cierre,saldo_inicial,efectivo_contado,efectivo_esperado,diferencia,estado_caja').eq('negocio_id',nid),
   sb.from('traslados_cuentas').select('cuenta_origen_id,cuenta_destino_id,valor,fecha_hora,motivo').eq('negocio_id',nid)
  ]);
  const fallo=[rp,rg,rk,rj,rt].find(r=>r.error);if(fallo)return toast('No fue posible cargar los movimientos: '+traducir(fallo.error.message),true);
  const d0=c.fecha_saldo_inicial?new Date(desde(c.fecha_saldo_inicial)):null,ok=t=>(!d0||new Date(t)>=d0);
  const dif=k=>Number(k.diferencia||0);
  const cajaMov=k=>[{f:k.fecha_apertura,e:0,s:Number(k.saldo_inicial||0),t:'Base para abrir la caja',d:'Sale del efectivo de la oficina'},...(k.estado_caja==='CERRADA'?[{f:k.fecha_cierre,e:Number(k.efectivo_contado||0),s:0,t:'Cierre de caja',d:'Efectivo contado'+(dif(k)?' · '+(dif(k)>0?'sobrante ':'faltante ')+dinero(Math.abs(dif(k))):' · cuadrado')}]:[])];
  const L=[
   ...(ef?(rj.data||[]).filter(k=>ok(k.fecha_apertura)).flatMap(cajaMov):[]),
   ...(!ef?(rp.data||[]).filter(p=>ok(p.fecha_hora)&&p.ventas?.estado_venta!=='ANULADA'&&p.cuenta_id===c.id).map(p=>({f:p.fecha_hora,e:Number(p.valor_pago),s:0,t:'Cobro · '+(p.ventas?.clientes?.nombre||'Cliente de paso'),d:(p.ventas?.barberos?.nombre?'Barbero: '+p.ventas.barberos.nombre+' · ':'')+bonito(p.metodo_pago)})):[]),
   ...(rg.data||[]).filter(g=>ok(g.fecha_hora)&&g.cuenta_id===c.id).map(g=>({f:g.fecha_hora,e:0,s:Number(g.valor),t:g.descripcion||bonito(g.categoria_gasto),d:bonito(g.categoria_gasto||'Gasto')+' · '+bonito(g.metodo_pago)})),
   ...(rk.data||[]).filter(p=>ok(p.fecha_pago)&&p.cuenta_id===c.id).map(p=>({f:p.fecha_pago,e:0,s:Number(p.valor_pago),t:'Pago de compra de inventario',d:bonito(p.metodo_pago)})),
   ...(rt.data||[]).filter(t=>ok(t.fecha_hora)&&(t.cuenta_origen_id===c.id||t.cuenta_destino_id===c.id)).map(t=>({f:t.fecha_hora,e:t.cuenta_destino_id===c.id?Number(t.valor):0,s:t.cuenta_origen_id===c.id?Number(t.valor):0,t:'Traslado entre cuentas',d:t.motivo||'Movimiento interno'}))
  ].sort((a,b)=>new Date(a.f)-new Date(b.f));
  let acum=Number(c.saldo_inicial||0);L.forEach(m=>{acum+=m.e-m.s;m.saldo=acum});
  const a=r0.desde?new Date(desde(r0.desde)):null,z=r0.hasta?new Date(new Date(desde(r0.hasta)).getTime()+864e5):null;
  const V=L.filter(m=>(!a||new Date(m.f)>=a)&&(!z||new Date(m.f)<z)),antes=L.filter(m=>a&&new Date(m.f)<a);
  const ini=Number(c.saldo_inicial||0)+suma(antes,'e')-suma(antes,'s'),ent=suma(V,'e'),sal=suma(V,'s'),fin=ini+ent-sal;
  const tile=(t,v,cl)=>'<div class="ct-kpi"><small>'+t+'</small><strong'+(cl?' class="'+cl+'"':'')+'>'+dinero(v)+'</strong></div>';
  main.innerHTML='<section class="ct"><header class="ct-head"><div><button class="ct-back" id="mv-volver">← Volver a cuentas</button><span class="ct-eyebrow">'+esc(TIPOS[c.tipo]||'Cuenta').toUpperCase()+'</span><h2>'+esc(c.nombre)+'</h2>'+(c.detalle?'<p>'+esc(c.detalle)+'</p>':'')+'</div><form class="ct-filter" id="mv-form"><label>Desde<input type="date" id="mv-d" value="'+(r0.desde||'')+'"></label><label>Hasta<input type="date" id="mv-h" value="'+(r0.hasta||'')+'"></label></form></header>'+
   '<div class="ct-kpis four">'+tile('Saldo inicial del período',ini)+tile('Entradas',ent,'in')+tile('Salidas',sal,'out')+tile('Saldo final',fin)+'</div>'+
   '<div class="ct-table" role="table" aria-label="Movimientos de '+esc(c.nombre)+'"><div class="ct-row ct-th" role="row"><span>Fecha</span><span>Concepto</span><span class="num">Entrada</span><span class="num">Salida</span><span class="num">Saldo</span></div>'+
   (V.length?V.slice().reverse().map(m=>'<div class="ct-row" role="row"><span class="ct-date">'+fm(m.f)+'</span><span class="ct-concept"><strong>'+esc(m.t)+'</strong><small>'+esc(m.d)+'</small></span><span class="num in">'+(m.e>0?'+'+dinero(m.e):'')+'</span><span class="num out">'+(m.s>0?'−'+dinero(m.s):'')+'</span><span class="num bal">'+dinero(m.saldo)+'</span></div>').join(''):'<p class="empty ct-empty">No hay movimientos en este período.</p>')+'</div><p class="ct-note">'+V.length+' movimiento'+(V.length===1?'':'s')+' en el período seleccionado.</p></section>';
  const nuevo=()=>detalle(c,{desde:$('#mv-d').value,hasta:$('#mv-h').value});
  $('#mv-volver').onclick=cuentas;$('#mv-d').onchange=nuevo;$('#mv-h').onchange=nuevo;
 }
 function formTraslado(cuentas){
  if(cuentas.length<2)return toast('Se necesitan las dos cuentas activas para trasladar dinero.',true);
  const opciones=cuentas.map(c=>'<option value="'+c.id+'">'+esc(c.nombre)+'</option>').join('');
  dlg.innerHTML='<form id="df"><h2>Trasladar dinero</h2><p class="mute">Un traslado mueve dinero entre cuentas; no se registra como gasto.</p><label>Cuenta de origen<select id="tr-o">'+opciones+'</select></label><label>Cuenta de destino<select id="tr-d">'+opciones+'</select></label><label>Valor<input id="tr-v" type="number" min="1" step="1" required></label><label>Motivo<input id="tr-m" maxlength="180" required></label><div class="actions"><button type="button" class="btn sec" id="cx">Cancelar</button><button class="btn">Confirmar traslado</button></div></form>';
  dlg.showModal();$('#cx').onclick=()=>dlg.close();
  let guardando=false;$('#df').onsubmit=async e=>{e.preventDefault();if(guardando)return;const origen=$('#tr-o').value,destino=$('#tr-d').value,valor=Number($('#tr-v').value),motivo=$('#tr-m').value.trim();
   if(origen===destino)return toast('Selecciona cuentas diferentes.',true);if(!(valor>0)||motivo.length<3)return toast('Revisa el valor y el motivo del traslado.',true);
   guardando=true;const b=e.target.querySelector('button[type="submit"],button:not([type])');if(b)b.disabled=true;
   const{error}=await sb.rpc('trasladar_dinero_cuenta',{p_cuenta_origen:origen,p_cuenta_destino:destino,p_valor:valor,p_motivo:motivo});
   if(error){guardando=false;if(b)b.disabled=false;return toast(traducir(error.message),true)}dlg.close();toast('Traslado registrado');cuentas();
  };
 }
 function formRetiro(c,saldo){
  dlg.innerHTML=`<form id="df"><h2>Retirar dinero · ${esc(c.nombre)}</h2><p class="mute">Saldo actual: <strong>${dinero(saldo)}</strong>. El retiro sale directamente de esta cuenta y no requiere caja abierta.</p><label for="rt_v">Valor a retirar (COP)</label><input id="rt_v" type="number" min="1" step="1" inputmode="decimal" required><label for="rt_m">Motivo</label><input id="rt_m" maxlength="180" placeholder="Ej. Retiro del dueño, consignación" required><div class="actions"><button type="button" class="btn sec" id="cx">Cancelar</button><button class="btn">Retirar</button></div></form>`;
  dlg.showModal();$('#cx').onclick=()=>dlg.close();
  let g=false;$('#df').onsubmit=async e=>{e.preventDefault();if(g)return;const v=Number($('#rt_v').value),m=$('#rt_m').value.trim();
   if(!(v>0))return toast('Escribe un valor mayor que cero.',true);if(m.length<3)return toast('Escribe el motivo del retiro.',true);
   if(v>saldo)return toast('No puedes retirar más del saldo de la cuenta ('+dinero(saldo)+').',true);
   g=true;const{error}=await sb.rpc('retirar_dinero_cuenta',{p_cuenta_id:c.id,p_valor:v,p_motivo:m});
   if(error){g=false;return toast(traducir(error.message),true)}dlg.close();toast('Retiro registrado');cuentas()};
 }
 function formSaldo(c){
  dlg.innerHTML=`<form id="df"><h2>Saldo inicial · ${esc(c.nombre)}</h2><p class="mute">Registra con cuánto dinero empieza esta cuenta y desde qué fecha. Los movimientos anteriores a esa fecha no se suman.</p><label for="cs_v">Saldo inicial (COP)</label><input id="cs_v" type="number" min="0" step="1" inputmode="decimal" value="${Number(c.saldo_inicial||0)}" required><label for="cs_f">Fecha del saldo inicial</label><input id="cs_f" type="date" value="${esc(c.fecha_saldo_inicial||hoy())}" required><div class="actions"><button type="button" class="btn sec" id="cx">Cancelar</button><button class="btn">Guardar</button></div></form>`;
  dlg.showModal();$('#cx').onclick=()=>dlg.close();
  let g=false;$('#df').onsubmit=async e=>{e.preventDefault();if(g)return;const v=Number($('#cs_v').value),f=$('#cs_f').value;if(!Number.isFinite(v)||v<0)return toast('El saldo inicial debe ser un valor válido y no negativo.',true);if(!f)return toast('Indica la fecha del saldo inicial.',true);g=true;
   const{error}=await sb.from('cuentas').update({saldo_inicial:v,fecha_saldo_inicial:f}).eq('negocio_id',S.perfil.negocio_id).eq('id',c.id);if(error){g=false;return toast(traducir(error.message),true)}dlg.close();toast('Saldo inicial guardado');cuentas()};
 }
 function formCuenta(c){
  dlg.innerHTML=`<form id="df"><h2>${c?'Editar cuenta':'Nueva cuenta'}</h2><label for="cc_n">Nombre</label><input id="cc_n" required value="${esc(c?.nombre||'')}"><label for="cc_d">Número o detalle</label><input id="cc_d" value="${esc(c?.detalle||'')}">${c?'':`<label for="cc_t">Tipo</label><select id="cc_t">${Object.entries(TIPOS).filter(([k])=>k!=='EFECTIVO').map(([k,l])=>`<option value="${k}">${l}</option>`).join('')}</select>`}<div class="actions"><button type="button" class="btn sec" id="cx">Cancelar</button>${c?`<button type="button" class="btn sec" id="tg">${c.estado==='ACTIVO'?'Desactivar':'Activar'}</button>`:''}<button class="btn">Guardar</button></div></form>`;
  dlg.showModal();$('#cx').onclick=()=>dlg.close();
  if(c)$('#tg').onclick=async()=>{const{error}=await sb.from('cuentas').update({estado:c.estado==='ACTIVO'?'INACTIVO':'ACTIVO'}).eq('negocio_id',S.perfil.negocio_id).eq('id',c.id);if(error)return toast(traducir(error.message),true);dlg.close();cuentas()};
  let g=false;$('#df').onsubmit=async e=>{e.preventDefault();if(g)return;const nombre=$('#cc_n').value.trim();if(nombre.length<2)return toast('Escribe el nombre de la cuenta.',true);g=true;
   const o={nombre,detalle:$('#cc_d').value.trim()||null};
   const{error}=c?await sb.from('cuentas').update(o).eq('negocio_id',S.perfil.negocio_id).eq('id',c.id):await sb.from('cuentas').insert({...o,negocio_id:S.perfil.negocio_id,tipo:$('#cc_t').value,estado:'ACTIVO'});
   if(error){g=false;return toast(traducir(error.message),true)}dlg.close();toast('Cuenta guardada');cuentas()};
 }
 return { cuentas };
}
