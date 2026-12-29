// Libro financiero con dos cuentas operativas, conciliación y trazabilidad de cada origen.
const TIPOS={EFECTIVO:'Efectivo oficina',NEQUI:'Nequi'};
export function crearModuloCuentas(deps) {
 const { $, dlg, sb, S, esc, dinero, traducir, toast, bonito=x=>String(x??'') } = deps;
 const hoy=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
 const desde=f=>f?new Date(f+'T00:00:00-05:00').toISOString():null;
 const suma=(a,k)=>a.reduce((s,x)=>s+Number(x[k]||0),0);
 function movimientos(c,pagos,gastos,compras,traslados,cajas){
  const d=c.fecha_saldo_inicial?new Date(desde(c.fecha_saldo_inicial)):null,despues=t=>!d||new Date(t)>=d;
  const ef=c.tipo==='EFECTIVO';
  const ing=ef?[]:pagos.filter(p=>despues(p.fecha_hora)&&p.cuenta_id===c.id&&(p.ventas?.estado_venta!=='ANULADA'||p.ventas?.conservar_ingreso_anulacion===true));
  const sal=[...gastos.filter(g=>despues(g.fecha_hora)&&g.cuenta_id===c.id).map(g=>Number(g.valor)),...compras.filter(p=>despues(p.fecha_pago)&&p.cuenta_id===c.id).map(p=>Number(p.valor_pago))];
  const ts=traslados.filter(t=>despues(t.fecha_hora));
  const ti=ts.filter(t=>t.cuenta_destino_id===c.id).reduce((s,t)=>s+Number(t.valor||0),0);
  const to=ts.filter(t=>t.cuenta_origen_id===c.id).reduce((s,t)=>s+Number(t.valor||0),0);
  const K=ef?(cajas||[]).filter(k=>despues(k.fecha_apertura)):[];
  const ingresos=(ef?suma(K.filter(k=>k.estado_caja==='CERRADA'),'efectivo_contado'):suma(ing,'valor_pago'))+ti;
  const salidas=(ef?suma(K,'saldo_inicial'):0)+sal.reduce((s,v)=>s+v,0)+to;
  return{ingresos,salidas,saldo:Number(c.saldo_inicial||0)+ingresos-salidas};
 }
 const ICO={EFECTIVO:'$',NEQUI:'N'};
 const fm=t=>new Date(t).toLocaleString('es-CO',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
 async function cuentas(){
  const main=$('#main'),nid=S.perfil.negocio_id;
  main.innerHTML='<section class="ct"><p class="mute">Cargando cuentas…</p></section>';
  const[rc,rp,rg,rk,rt,rj,rrc]=await Promise.all([
   sb.from('cuentas').select('*').eq('negocio_id',nid).eq('estado','ACTIVO').order('nombre'),
   sb.from('pagos').select('valor_pago,metodo_pago,cuenta_id,fecha_hora,ventas(estado_venta,conservar_ingreso_anulacion)').eq('negocio_id',nid).eq('estado_pago','REGISTRADO'),
   sb.from('gastos').select('valor,metodo_pago,fecha_hora,cuenta_id,caja_id').eq('negocio_id',nid).eq('estado_gasto','REGISTRADO'),
   sb.from('pagos_compras_inventario').select('valor_pago,metodo_pago,fecha_pago,cuenta_id,caja_id').eq('negocio_id',nid),
   sb.from('traslados_cuentas').select('cuenta_origen_id,cuenta_destino_id,valor,fecha_hora,motivo').eq('negocio_id',nid),
   sb.from('cajas').select('id,fecha_apertura,fecha_cierre,saldo_inicial,efectivo_contado,estado_caja').eq('negocio_id',nid),
   sb.from('conciliaciones_cuentas').select('cuenta_id,saldo_verificado,fecha_corte,motivo').eq('negocio_id',nid).order('fecha_corte')
  ]);
  const fallo=[rc,rp,rg,rk,rt,rj,rrc].find(r=>r.error);if(fallo)return toast('No fue posible cargar las cuentas: '+traducir(fallo.error.message),true);
  const lista=(rc.data||[]).filter(x=>['EFECTIVO','NEQUI'].includes(x.tipo)),pagos=rp.data||[],gastos=rg.data||[],compras=rk.data||[],traslados=rt.data||[],cajas=rj.data||[],conciliaciones=rrc.data||[],abierta=cajas.find(k=>k.estado_caja==='ABIERTA');
  const fechaInicioNequi=lista.find(x=>x.tipo==='NEQUI')?.fecha_saldo_inicial,desdeNequi=fechaInicioNequi?new Date(desde(fechaInicioNequi)):null;
  const pendientesLegacy=[...gastos.filter(g=>(g.metodo_pago!=='EFECTIVO'||!g.caja_id)&&!g.cuenta_id&&(!desdeNequi||new Date(g.fecha_hora)>=desdeNequi)).map(g=>Number(g.valor||0)),...compras.filter(p=>(p.metodo_pago!=='EFECTIVO'||!p.caja_id)&&!p.cuenta_id&&(!desdeNequi||new Date(p.fecha_pago)>=desdeNequi)).map(p=>Number(p.valor_pago||0))],totalPendienteLegacy=pendientesLegacy.reduce((s,v)=>s+v,0);
  const idNequi=lista.find(x=>x.tipo==='NEQUI')?.id,ultimaConciliacionNequi=conciliaciones.filter(x=>x.cuenta_id===idNequi).slice(-1)[0]||null;
  const desdeCorteNequi=ultimaConciliacionNequi?new Date(ultimaConciliacionNequi.fecha_corte):desdeNequi;
  const pendientesOperativas=[...gastos.filter(g=>(g.metodo_pago!=='EFECTIVO'||!g.caja_id)&&!g.cuenta_id&&(!desdeCorteNequi||new Date(g.fecha_hora)>=desdeCorteNequi)),...compras.filter(p=>(p.metodo_pago!=='EFECTIVO'||!p.caja_id)&&!p.cuenta_id&&(!desdeCorteNequi||new Date(p.fecha_pago)>=desdeCorteNequi))];
  let enCaja=null;if(abierta){const{data:ec}=await sb.rpc('efectivo_en_caja');enCaja=ec==null?null:Number(ec)}
  const orden=c=>({EFECTIVO:0,NEQUI:1}[c.tipo]??2);lista.sort((a,b)=>orden(a)-orden(b)||a.nombre.localeCompare(b.nombre));
  const M=Object.fromEntries(lista.map(c=>[c.id,movimientos(c,pagos,gastos,compras,traslados,cajas)]));
  const saldosRPC=await Promise.all(lista.map(c=>sb.rpc('saldo_cuenta_financiera',{p_cuenta_id:c.id})));
  const falloSaldo=saldosRPC.find(x=>x.error);if(falloSaldo)return toast('No fue posible verificar el saldo: '+traducir(falloSaldo.error.message),true);
  saldosRPC.forEach((x,i)=>{M[lista[i].id].saldo=Number(x.data||0)});
  const nequiBloqueada=pendientesOperativas.length>0;
  const activas=lista,total=activas.reduce((t,c)=>t+M[c.id].saldo,0);
  const kpi=(t,v,cl)=>`<div class="ct-kpi"><small>${t}</small><strong${cl?` class="${cl}"`:''}>${dinero(v)}</strong></div>`;
  const dinamico=!!S.negocio?.detalle_gastos_anticipos;
  const tarjeta=c=>{const m=M[c.id],sin=!c.fecha_saldo_inicial,ultima=conciliaciones.filter(x=>x.cuenta_id===c.id).slice(-1)[0];
   return `<article class="ct-card"><div class="ct-card-top"><span class="ct-ico t-${esc(c.tipo)}">${ICO[c.tipo]||'◎'}</span><div class="ct-id"><strong>${esc(c.nombre)}</strong><small>${esc(c.detalle||'Sin detalle')}</small></div><span class="ct-badge">${TIPOS[c.tipo]}</span></div>
   <div class="ct-balance"><small>Saldo disponible</small><strong>${dinero(m.saldo)}</strong>${c.tipo==='EFECTIVO'&&abierta?`<small>Caja abierta: ${enCaja===null?'—':dinero(enCaja)} en el cajón. Entra a esta cuenta cuando se cierre.</small>`:''}${c.tipo==='NEQUI'&&nequiBloqueada?'<small>Bloqueado para egresos hasta conciliar el saldo real.</small>':''}${ultima?`<small>Saldo verificado: ${new Date(ultima.fecha_corte).toLocaleString('es-CO')}</small>`:''}</div>
   <dl class="ct-stats"><div><dt>Saldo inicial</dt><dd>${dinero(c.saldo_inicial||0)}</dd><small>${sin?'Sin registrar':esc(c.fecha_saldo_inicial)}</small></div><div${dinamico?` data-ver="${c.id}|entradas" role="button" tabindex="0" style="cursor:pointer"`:''}><dt>Entradas${dinamico?' ›':''}</dt><dd class="in">${dinero(m.ingresos)}</dd></div><div${dinamico?` data-ver="${c.id}|salidas" role="button" tabindex="0" style="cursor:pointer"`:''}><dt>Salidas${dinamico?' ›':''}</dt><dd class="out">${dinero(m.salidas)}</dd></div></dl>
   <div class="ct-actions"><button class="btn" data-mv="${c.id}">Movimientos</button><button class="btn sec" data-rt="${c.id}">Retirar dinero</button><button class="btn sec" data-conciliar="${c.id}">Conciliar saldo</button></div></article>`};

  main.innerHTML=`<section class="ct"><header class="ct-head"><div><span class="ct-eyebrow">CONTROL FINANCIERO</span><h2>Cuentas</h2><p>Saldo de Efectivo oficina y Nequi, con entradas, salidas, traslados y conciliaciones.</p></div>${S.negocio?.traslados_dos_sentidos?'<div class="ct-head-btns"><button class="btn" id="cu-traslado">Efectivo → Nequi</button><button class="btn" id="cu-traslado2">Nequi → Efectivo</button></div>':'<button class="btn" id="cu-traslado">Trasladar dinero</button>'}</header>
   <div class="ct-kpis">${kpi('Total disponible',total,'')}${activas.filter(c=>c.tipo==='EFECTIVO').map(c=>kpi('En efectivo',M[c.id].saldo)).join('')}${activas.filter(c=>c.tipo!=='EFECTIVO').length?kpi('En cuentas digitales',activas.filter(c=>c.tipo!=='EFECTIVO').reduce((t,c)=>t+M[c.id].saldo,0)):''}</div>
   ${totalPendienteLegacy>0?'<div class="info"><strong>Nequi pendiente de conciliación histórica</strong><p>Hay '+pendientesLegacy.length+' egreso(s) antiguo(s), por '+dinero(totalPendienteLegacy)+', sin cuenta de origen. No se reasignan ni se descuentan de Nequi. '+(nequiBloqueada?'Los egresos desde Nequi están bloqueados hasta que confirmes el saldo real.':'El saldo operativo se calcula desde la última conciliación verificada.')+'</p></div>':''}
   <div class="ct-grid">${lista.length?lista.map(tarjeta).join(''):'<p class="empty">Aún no hay cuentas.</p>'}</div>
   <p class="ct-note">Los pagos digitales se registran en Nequi. El efectivo del cajón vuelve a Efectivo oficina al cerrar el turno, descontando la base de apertura. Los egresos históricos sin fuente se conservan pendientes.</p></section>`;
  $('#cu-traslado').onclick=()=>formTraslado(lista.filter(x=>x.estado==='ACTIVO'));
  const t2=$('#cu-traslado2');if(t2)t2.onclick=()=>formTraslado(lista.filter(x=>x.estado==='ACTIVO'),{inverso:true,saldos:Object.fromEntries(lista.map(c=>[c.id,M[c.id].saldo])),bloqueada:nequiBloqueada});
  const por=id=>lista.find(c=>c.id===id);
  document.querySelectorAll('[data-mv]').forEach(b=>b.onclick=()=>detalle(por(b.dataset.mv)));
  document.querySelectorAll('[data-ver]').forEach(b=>b.onclick=()=>{const[id,tipo]=b.dataset.ver.split('|'),c=por(id);detalle(c,{desde:c.fecha_saldo_inicial||'2000-01-01',hasta:hoy(),tipo})});
  document.querySelectorAll('[data-conciliar]').forEach(b=>b.onclick=()=>formConciliar(por(b.dataset.conciliar)));

  document.querySelectorAll('[data-rt]').forEach(b=>{const c=por(b.dataset.rt);b.onclick=()=>formRetiro(c,M[c.id].saldo)});
 }
 async function detalle(c,rango){
  const main=$('#main'),nid=S.perfil.negocio_id,ef=c.tipo==='EFECTIVO',hoyS=hoy(),r0=rango||{desde:hoyS.slice(0,8)+'01',hasta:hoyS};
  main.innerHTML='<section class="ct"><p class="mute">Cargando movimientos…</p></section>';
  const[rp,rg,rk,rj,rt,rrc]=await Promise.all([
   sb.from('pagos').select('valor_pago,metodo_pago,cuenta_id,fecha_hora,ventas(estado_venta,conservar_ingreso_anulacion,clientes(nombre),barberos(nombre))').eq('negocio_id',nid).eq('estado_pago','REGISTRADO'),
   sb.from('gastos').select('valor,metodo_pago,fecha_hora,categoria_gasto,descripcion,cuenta_id,caja_id').eq('negocio_id',nid).eq('estado_gasto','REGISTRADO'),
   sb.from('pagos_compras_inventario').select('valor_pago,metodo_pago,fecha_pago,cuenta_id,caja_id').eq('negocio_id',nid),
   sb.from('cajas').select('id,fecha_apertura,fecha_cierre,saldo_inicial,efectivo_contado,efectivo_esperado,diferencia,estado_caja').eq('negocio_id',nid),
   sb.from('traslados_cuentas').select('cuenta_origen_id,cuenta_destino_id,valor,fecha_hora,motivo').eq('negocio_id',nid),
   sb.from('conciliaciones_cuentas').select('cuenta_id,saldo_verificado,fecha_corte,motivo').eq('negocio_id',nid).eq('cuenta_id',c.id).order('fecha_corte')
  ]);
  const fallo=[rp,rg,rk,rj,rt,rrc].find(r=>r.error);if(fallo)return toast('No fue posible cargar los movimientos: '+traducir(fallo.error.message),true);
  const d0=c.fecha_saldo_inicial?new Date(desde(c.fecha_saldo_inicial)):null,ok=t=>!d0||new Date(t)>=d0;
  const ultimaConciliacion=(rrc.data||[]).slice(-1)[0]||null,dCorte=ultimaConciliacion?new Date(ultimaConciliacion.fecha_corte):d0;
  const pendientes=[...(rg.data||[]).filter(g=>(g.metodo_pago!=='EFECTIVO'||!g.caja_id)&&!g.cuenta_id&&(!dCorte||new Date(g.fecha_hora)>=dCorte)),...(rk.data||[]).filter(p=>(p.metodo_pago!=='EFECTIVO'||!p.caja_id)&&!p.cuenta_id&&(!dCorte||new Date(p.fecha_pago)>=dCorte))];
  const bloqueada=c.tipo==='NEQUI'&&pendientes.length>0;
  const dif=k=>Number(k.diferencia||0),cajaMov=k=>[{f:k.fecha_apertura,e:0,s:Number(k.saldo_inicial||0),t:'Base para abrir la caja',d:'Sale de Efectivo oficina'},...(k.estado_caja==='CERRADA'?[{f:k.fecha_cierre,e:Number(k.efectivo_contado||0),s:0,t:'Cierre de caja',d:'Efectivo contado'+(dif(k)?' · '+(dif(k)>0?'sobrante ':'faltante ')+dinero(Math.abs(dif(k))):' · cuadrado')}]:[])];
  const L=[
   ...(ef?(rj.data||[]).filter(k=>ok(k.fecha_apertura)).flatMap(cajaMov):[]),
   ...(!ef?(rp.data||[]).filter(p=>ok(p.fecha_hora)&&p.cuenta_id===c.id&&(p.ventas?.estado_venta!=='ANULADA'||p.ventas?.conservar_ingreso_anulacion===true)).map(p=>({k:'cobro',f:p.fecha_hora,e:Number(p.valor_pago),s:0,t:'Cobro · '+(p.ventas?.clientes?.nombre||'Cliente de paso'),d:(p.ventas?.barberos?.nombre?'Barbero: '+p.ventas.barberos.nombre+' · ':'')+bonito(p.metodo_pago)})):[]),
   ...(rg.data||[]).filter(g=>ok(g.fecha_hora)&&g.cuenta_id===c.id).map(g=>({k:'gasto',f:g.fecha_hora,e:0,s:Number(g.valor),t:g.descripcion||bonito(g.categoria_gasto),d:bonito(g.categoria_gasto||'Gasto')+' · '+bonito(g.metodo_pago)})),
   ...(rk.data||[]).filter(p=>ok(p.fecha_pago)&&p.cuenta_id===c.id).map(p=>({k:'compra',f:p.fecha_pago,e:0,s:Number(p.valor_pago),t:'Pago de compra de inventario',d:bonito(p.metodo_pago)})),
   ...(rt.data||[]).filter(t=>ok(t.fecha_hora)&&(t.cuenta_origen_id===c.id||t.cuenta_destino_id===c.id)).map(t=>({k:'traslado',f:t.fecha_hora,e:t.cuenta_destino_id===c.id?Number(t.valor):0,s:t.cuenta_origen_id===c.id?Number(t.valor):0,t:'Traslado entre cuentas',d:t.motivo||'Movimiento interno'})),
   ...(rrc.data||[]).map(t=>({f:t.fecha_corte,e:0,s:0,corte:Number(t.saldo_verificado),t:'Conciliación de saldo',d:'Saldo real confirmado: '+dinero(t.saldo_verificado)+' · '+t.motivo}))
  ].sort((a,b)=>new Date(a.f)-new Date(b.f));
  let acum=Number(c.saldo_inicial||0);L.forEach(m=>{acum=m.corte!==undefined?m.corte:acum+m.e-m.s;m.saldo=bloqueada?null:acum});
  const a=r0.desde?new Date(desde(r0.desde)):null,z=r0.hasta?new Date(new Date(desde(r0.hasta)).getTime()+864e5):null;
  const V=L.filter(m=>(!a||new Date(m.f)>=a)&&(!z||new Date(m.f)<z)),antes=L.filter(m=>a&&new Date(m.f)<a);
  let ini=Number(c.saldo_inicial||0);antes.forEach(m=>{ini=m.corte!==undefined?m.corte:ini+m.e-m.s});
  const tipoF=r0.tipo||'todos',VF=V.filter(m=>tipoF==='todos'||(tipoF==='entradas'?m.e>0:tipoF==='salidas'?m.s>0:m.k===tipoF));
  const ent=suma(V,'e'),sal=suma(V,'s'),fin=bloqueada?null:(V.length?V[V.length-1].saldo:ini);
  const tile=(t,v,cl)=>'<div class="ct-kpi"><small>'+t+'</small><strong'+(cl?' class="'+cl+'"':'')+'>'+(v===null?'Pendiente':dinero(v))+'</strong></div>';
  main.innerHTML='<section class="ct"><header class="ct-head"><div><button class="ct-back" id="mv-volver">← Volver a cuentas</button><span class="ct-eyebrow">'+esc(TIPOS[c.tipo]||'Cuenta').toUpperCase()+'</span><h2>'+esc(c.nombre)+'</h2>'+(c.detalle?'<p>'+esc(c.detalle)+'</p>':'')+'</div><form class="ct-filter" id="mv-form"><label>Desde<input type="date" id="mv-d" value="'+(r0.desde||'')+'"></label><label>Hasta<input type="date" id="mv-h" value="'+(r0.hasta||'')+'"></label><label>Mostrar<select id="mv-t">'+[['todos','Todos los movimientos'],['entradas','Solo entradas'],['salidas','Solo salidas'],['cobro','Cobros de ventas'],['gasto','Gastos'],['compra','Pagos de compras'],['traslado','Traslados']].map(o=>'<option value="'+o[0]+'"'+((r0.tipo||'todos')===o[0]?' selected':'')+'>'+o[1]+'</option>').join('')+'</select></label></form></header>'+
   (bloqueada?'<div class="info"><strong>Saldo no verificado</strong><p>Los egresos históricos sin fuente impiden conocer el saldo real. Los saldos de esta cuenta se mostrarán cuando registres una conciliación con el saldo que aparece en Nequi.</p></div>':'')+
   '<div class="ct-kpis four">'+tile('Saldo inicial del período',bloqueada?null:ini)+tile('Entradas',ent,'in')+tile('Salidas',sal,'out')+tile('Saldo final',fin)+'</div>'+
   '<div class="ct-table" role="table" aria-label="Movimientos de '+esc(c.nombre)+'"><div class="ct-row ct-th" role="row"><span>Fecha</span><span>Concepto</span><span class="num">Entrada</span><span class="num">Salida</span><span class="num">Saldo</span></div>'+
   (VF.length?VF.slice().reverse().map(m=>'<div class="ct-row" role="row"><span class="ct-date">'+fm(m.f)+'</span><span class="ct-concept"><strong>'+esc(m.t)+'</strong><small>'+esc(m.d)+'</small></span><span class="num in">'+(m.e>0?'+'+dinero(m.e):'')+'</span><span class="num out">'+(m.s>0?'−'+dinero(m.s):'')+'</span><span class="num bal">'+(m.saldo===null?'—':dinero(m.saldo))+'</span></div>').join(''):'<p class="empty ct-empty">No hay movimientos'+(tipoF==='todos'?' en este período.':' de este tipo en el período.')+'</p>')+'</div><p class="ct-note">'+VF.length+' movimiento'+(VF.length===1?'':'s')+(tipoF==='todos'?' en el período seleccionado.':' mostrados (los totales de arriba incluyen todos los movimientos del período).')+'</p></section>';
  const nuevo=()=>{const ok=v=>!v||/^20\d\d-\d\d-\d\d$/.test(v);if(!ok($('#mv-d').value)||!ok($('#mv-h').value))return;detalle(c,{desde:$('#mv-d').value,hasta:$('#mv-h').value,tipo:$('#mv-t').value})};
  $('#mv-volver').onclick=cuentas;$('#mv-d').onchange=nuevo;$('#mv-h').onchange=nuevo;$('#mv-t').onchange=nuevo;
 }
 function formConciliar(c){
  dlg.innerHTML='<form id="conciliar-form"><h2>Conciliar saldo · '+esc(c.nombre)+'</h2><p class="mute">Consulta el saldo real en Nequi o cuenta el efectivo de oficina. El valor confirmado será el nuevo punto de partida desde este momento. No se modifican movimientos anteriores. Para Efectivo oficina, primero debes cerrar la caja.</p><label>Saldo real verificado (COP)<input id="con-saldo" type="number" min="0" step="0.01" required></label><label>Motivo de la conciliación<input id="con-motivo" maxlength="180" placeholder="Ej. Saldo confirmado en la aplicación" required></label><div class="actions"><button type="button" class="btn sec" id="cx">Cancelar</button><button class="btn">Confirmar saldo</button></div></form>';
  dlg.showModal();$('#cx').onclick=()=>dlg.close();let guardando=false;
  $('#conciliar-form').onsubmit=async e=>{e.preventDefault();if(guardando)return;const saldo=Number($('#con-saldo').value),motivo=$('#con-motivo').value.trim();
   if(!Number.isFinite(saldo)||saldo<0||motivo.length<3)return toast('Revisa el saldo y el motivo de conciliación.',true);
   guardando=true;const b=e.target.querySelector('button[type="submit"],button:not([type])');if(b)b.disabled=true;
   const{error}=await sb.rpc('conciliar_cuenta',{p_cuenta_id:c.id,p_saldo_verificado:saldo,p_motivo:motivo});
   if(error){guardando=false;if(b)b.disabled=false;return toast(traducir(error.message),true)}dlg.close();toast('Saldo conciliado. Desde ahora se calcularán los movimientos nuevos sobre el saldo verificado.');cuentas();
  };
 }
 function formTraslado(cuentas,op={}){
  const efectivo=cuentas.find(c=>c.tipo==='EFECTIVO'),nequi=cuentas.find(c=>c.tipo==='NEQUI'),inv=!!op.inverso;
  if(!efectivo||!nequi)return toast('Para trasladar dinero necesitas Efectivo oficina y Nequi activos.',true);
  if(inv&&op.bloqueada)return toast('Nequi está bloqueada para egresos hasta conciliar el saldo real.',true);
  const origenCuenta=inv?nequi:efectivo,destinoCuenta=inv?efectivo:nequi,nombreDestino=inv?'Efectivo':'Nequi',saldoOrigen=op.saldos?op.saldos[origenCuenta.id]:null;
  dlg.innerHTML='<form id="df"><h2>'+(inv?'Pasar dinero de Nequi a Efectivo':'Trasladar dinero a Nequi')+'</h2><p class="mute">'+(inv?'El dinero sale de Nequi y entra a Efectivo oficina. No se registra como gasto ni como ingreso.':'Todos los traslados se reciben en Nequi. El movimiento sale de Efectivo oficina y no se registra como gasto.')+'</p>'+(saldoOrigen!==null&&saldoOrigen!==undefined?'<p class="mute">Saldo disponible en '+esc(origenCuenta.nombre)+': <strong>'+dinero(saldoOrigen)+'</strong></p>':'')+'<label>Cuenta de origen<input value="'+esc(origenCuenta.nombre)+'" disabled></label><label>Cuenta de destino<input value="'+esc(destinoCuenta.nombre)+'" disabled></label><label>Valor<input id="tr-v" type="number" min="1" step="1" inputmode="decimal" required></label><label>Motivo<input id="tr-m" maxlength="180" required></label><div class="actions"><button type="button" class="btn sec" id="cx">Cancelar</button><button class="btn">Confirmar traslado a '+nombreDestino+'</button></div></form>';
  dlg.showModal();$('#cx').onclick=()=>dlg.close();let guardando=false;
  $('#df').onsubmit=async e=>{e.preventDefault();if(guardando)return;const valor=Number($('#tr-v').value),motivo=$('#tr-m').value.trim();
   if(!(valor>0)||motivo.length<3)return toast('Revisa el valor y el motivo del traslado.',true);
   if(saldoOrigen!==null&&saldoOrigen!==undefined&&valor>saldoOrigen)return toast('No puedes trasladar más del saldo de '+origenCuenta.nombre+' ('+dinero(saldoOrigen)+').',true);
   guardando=true;const b=e.target.querySelector('button[type="submit"],button:not([type])');if(b)b.disabled=true;
   const{error}=await sb.rpc('trasladar_dinero_cuenta',{p_cuenta_origen:origenCuenta.id,p_cuenta_destino:destinoCuenta.id,p_valor:valor,p_motivo:motivo});
   if(error){guardando=false;if(b)b.disabled=false;return toast(traducir(error.message),true)}dlg.close();toast('Traslado registrado en '+nombreDestino);cuentas();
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
 return { cuentas };
}
