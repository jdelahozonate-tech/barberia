// Módulo de cuentas: Efectivo barbería, Nequi barbería y otras, con saldo inicial y saldo actual.
const TIPOS={EFECTIVO:'Efectivo',NEQUI:'Nequi',BANCO:'Banco',OTRA:'Otra cuenta'};
export function crearModuloCuentas(deps) {
 const { $, dlg, sb, S, esc, dinero, traducir, toast, bonito=x=>String(x??'') } = deps;
 const hoy=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
 const desde=f=>f?new Date(f+'T00:00:00-05:00').toISOString():null;
 const suma=(a,k)=>a.reduce((s,x)=>s+Number(x[k]||0),0);
 function movimientos(c,pagos,gastos,compras,unica){
  const d=c.fecha_saldo_inicial?new Date(desde(c.fecha_saldo_inicial)):null,despues=t=>!d||new Date(t)>=d;
  const ef=c.tipo==='EFECTIVO';
  const ing=pagos.filter(p=>despues(p.fecha_hora)&&p.ventas?.estado_venta!=='ANULADA'&&(ef?p.metodo_pago==='EFECTIVO':p.cuenta_id===c.id));
  const sal=ef||unica?[...gastos.filter(g=>despues(g.fecha_hora)&&(g.metodo_pago==='EFECTIVO')===ef).map(g=>Number(g.valor)),...compras.filter(p=>despues(p.fecha_pago)&&(p.metodo_pago==='EFECTIVO')===ef).map(p=>Number(p.valor_pago))]:[];
  const ingresos=suma(ing,'valor_pago'),salidas=sal.reduce((s,v)=>s+v,0);
  return{ingresos,salidas,saldo:Number(c.saldo_inicial||0)+ingresos-salidas};
 }
 async function cuentas(){
  const main=$('#main'),nid=S.perfil.negocio_id;
  main.innerHTML='<section class="cash-shell"><p class="mute">Cargando cuentas…</p></section>';
  const[rc,rp,rg,rk]=await Promise.all([
   sb.from('cuentas').select('*').eq('negocio_id',nid).order('nombre'),
   sb.from('pagos').select('valor_pago,metodo_pago,cuenta_id,fecha_hora,ventas(estado_venta)').eq('negocio_id',nid).eq('estado_pago','REGISTRADO'),
   sb.from('gastos').select('valor,metodo_pago,fecha_hora').eq('negocio_id',nid).eq('estado_gasto','REGISTRADO'),
   sb.from('pagos_compras_inventario').select('valor_pago,metodo_pago,fecha_pago').eq('negocio_id',nid)]);
  const fallo=[rc,rp,rg,rk].find(r=>r.error);if(fallo)return toast('No fue posible cargar las cuentas: '+traducir(fallo.error.message),true);
  const lista=rc.data||[],pagos=rp.data||[],gastos=rg.data||[],compras=rk.data||[];
  const orden=c=>({EFECTIVO:0,NEQUI:1}[c.tipo]??2);lista.sort((a,b)=>orden(a)-orden(b)||a.nombre.localeCompare(b.nombre));
  const noEf=lista.filter(x=>x.tipo!=='EFECTIVO'&&x.estado==='ACTIVO'),tarjeta=c=>{const m=movimientos(c,pagos,gastos,compras,noEf.length===1&&noEf[0].id===c.id),sin=!c.fecha_saldo_inicial;
   return `<article class="cash-history-card" style="${c.estado==='ACTIVO'?'':'opacity:.6'}"><div class="cash-history-top"><strong>${esc(c.nombre)}</strong><span class="cash-difference balanced">${TIPOS[c.tipo]||'Otra cuenta'}</span></div>
   <small class="cash-history-note">${esc(c.detalle||'Sin detalle')}${c.estado==='ACTIVO'?'':' · Inactiva'}</small>
   <div class="cash-history-values"><span><small>Saldo inicial${sin?' (sin registrar)':' · '+esc(c.fecha_saldo_inicial)}</small><strong>${dinero(c.saldo_inicial||0)}</strong></span><span><small>Saldo actual</small><strong>${dinero(m.saldo)}</strong></span></div>
   <div class="cash-history-values"><span><small>Entradas desde el saldo inicial</small><strong>${dinero(m.ingresos)}</strong></span><span><small>Salidas</small><strong>${c.tipo==='EFECTIVO'||(noEf.length===1&&noEf[0].id===c.id)?dinero(m.salidas):'—'}</strong></span></div>
   <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap"><button class="btn" data-mv="${c.id}">Movimientos</button><button class="btn sec" data-rt="${c.id}">Retirar dinero</button><button class="btn sec" data-si="${c.id}">Saldo inicial</button><button class="btn sec" data-ed="${c.id}">Editar</button></div></article>`};
  main.innerHTML=`<section class="cash-shell"><header class="cash-header"><div><span class="cash-eyebrow">CONTROL FINANCIERO</span><h2>Cuentas</h2><p>Registra con cuánto empieza cada cuenta y mira su saldo. El efectivo de la barbería es el que se usa para abrir la caja.</p></div><button class="btn" id="cu-nueva">＋ Nueva cuenta</button></header>
   <div class="cash-history-grid">${lista.length?lista.map(tarjeta).join(''):'<p class="empty">Aún no hay cuentas.</p>'}</div>
   <p class="mute" style="margin-top:14px">Todo lo que se cobra o se paga por transferencia (incluidas liquidaciones y anticipos) se asocia a la cuenta Nequi. Lo que se cobra o se paga en efectivo va a la cuenta Efectivo barbería.</p></section>`;
  $('#cu-nueva').onclick=()=>formCuenta(null);
  document.querySelectorAll('[data-rt]').forEach(b=>{const c=lista.find(x=>x.id===b.dataset.rt);b.onclick=()=>formRetiro(c,movimientos(c,pagos,gastos,compras,noEf.length===1&&noEf[0].id===c.id).saldo)});
  document.querySelectorAll('[data-mv]').forEach(b=>b.onclick=()=>detalle(lista.find(c=>c.id===b.dataset.mv),noEf.length===1&&noEf[0].id===b.dataset.mv));
  document.querySelectorAll('[data-si]').forEach(b=>b.onclick=()=>formSaldo(lista.find(c=>c.id===b.dataset.si)));
  document.querySelectorAll('[data-ed]').forEach(b=>b.onclick=()=>formCuenta(lista.find(c=>c.id===b.dataset.ed)));
 }
async function detalle(c,unica,rango){
  const main=$('#main'),nid=S.perfil.negocio_id,ef=c.tipo==='EFECTIVO',hoyS=hoy(),r0=rango||{desde:hoyS.slice(0,8)+'01',hasta:hoyS,tipo:''};
  main.innerHTML='<section class="cash-shell"><p class="mute">Cargando movimientos…</p></section>';
  const[rp,rg,rk]=await Promise.all([
   sb.from('pagos').select('valor_pago,metodo_pago,cuenta_id,fecha_hora,ventas(estado_venta,clientes(nombre),barberos(nombre))').eq('negocio_id',nid).eq('estado_pago','REGISTRADO'),
   sb.from('gastos').select('valor,metodo_pago,fecha_hora,categoria_gasto,descripcion').eq('negocio_id',nid).eq('estado_gasto','REGISTRADO'),
   sb.from('pagos_compras_inventario').select('valor_pago,metodo_pago,fecha_pago').eq('negocio_id',nid)]);
  const fallo=[rp,rg,rk].find(r=>r.error);if(fallo)return toast('No fue posible cargar los movimientos: '+traducir(fallo.error.message),true);
  const d0=c.fecha_saldo_inicial?new Date(desde(c.fecha_saldo_inicial)):null,ok=t=>!d0||new Date(t)>=d0;
  const M=[
   ...(rp.data||[]).filter(p=>ok(p.fecha_hora)&&p.ventas?.estado_venta!=='ANULADA'&&(ef?p.metodo_pago==='EFECTIVO':p.cuenta_id===c.id)).map(p=>({f:p.fecha_hora,e:Number(p.valor_pago),s:0,t:'Cobro · '+(p.ventas?.clientes?.nombre||'Cliente de paso'),d:(p.ventas?.barberos?.nombre?'Barbero: '+p.ventas.barberos.nombre+' · ':'')+bonito(p.metodo_pago)})),
   ...(ef||unica?(rg.data||[]).filter(g=>ok(g.fecha_hora)&&(g.metodo_pago==='EFECTIVO')===ef).map(g=>({f:g.fecha_hora,e:0,s:Number(g.valor),t:g.descripcion||bonito(g.categoria_gasto),d:'Gasto · '+bonito(g.categoria_gasto||'')+' · '+bonito(g.metodo_pago)})):[]),
   ...(ef||unica?(rk.data||[]).filter(p=>ok(p.fecha_pago)&&(p.metodo_pago==='EFECTIVO')===ef).map(p=>({f:p.fecha_pago,e:0,s:Number(p.valor_pago),t:'Pago de compra de inventario',d:bonito(p.metodo_pago)})):[])
  ].sort((a,b)=>new Date(a.f)-new Date(b.f));
  const a=r0.desde?new Date(desde(r0.desde)):null,z=r0.hasta?new Date(new Date(desde(r0.hasta)).getTime()+864e5):null;
  const antes=M.filter(m=>a&&new Date(m.f)<a),V=M.filter(m=>(!a||new Date(m.f)>=a)&&(!z||new Date(m.f)<z)&&(!r0.tipo||(r0.tipo==='E'?m.e>0:m.s>0)));
  const ini=Number(c.saldo_inicial||0)+suma(antes,'e')-suma(antes,'s'),ent=suma(V,'e'),sal=suma(V,'s'),fin=ini+(r0.tipo?suma(M.filter(m=>(!a||new Date(m.f)>=a)&&(!z||new Date(m.f)<z)),'e')-suma(M.filter(m=>(!a||new Date(m.f)>=a)&&(!z||new Date(m.f)<z)),'s'):ent-sal);
  const fm=t=>new Date(t).toLocaleString('es-CO',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'});
  main.innerHTML=`<section class="cash-shell"><header class="cash-header"><div><span class="cash-eyebrow">CUENTA</span><h2>${esc(c.nombre)}</h2><p>${esc(c.detalle||'')} Movimientos con su fecha y detalle.</p></div><button class="btn sec" id="mv-volver">← Cuentas</button></header>
   <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:end;margin-bottom:12px"><label>Desde<input type="date" id="mv-d" value="${r0.desde||''}"></label><label>Hasta<input type="date" id="mv-h" value="${r0.hasta||''}"></label><label>Mostrar<select id="mv-t"><option value="">Entradas y salidas</option><option value="E"${r0.tipo==='E'?' selected':''}>Solo entradas</option><option value="S"${r0.tipo==='S'?' selected':''}>Solo salidas</option></select></label></div>
   <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px"><button class="btn sec" data-r="hoy">Hoy</button><button class="btn sec" data-r="7">Últimos 7 días</button><button class="btn sec" data-r="mes">Este mes</button><button class="btn sec" data-r="todo">Todo</button></div>
   <div class="cash-history-values"><span><small>Saldo al inicio del período</small><strong>${dinero(ini)}</strong></span><span><small>Saldo al final</small><strong>${dinero(fin)}</strong></span></div>
   <div class="cash-history-values"><span><small>Entradas</small><strong>${dinero(ent)}</strong></span><span><small>Salidas</small><strong>${dinero(sal)}</strong></span></div>
   <h3 style="margin-top:18px">${V.length} movimiento${V.length===1?'':'s'}</h3>
   ${V.length?V.slice().reverse().map(m=>`<div class="row" style="display:flex;justify-content:space-between;gap:10px"><span><strong>${esc(m.t)}</strong><br><small>${fm(m.f)} · ${esc(m.d)}</small></span><strong style="color:${m.e>0?'#1a7f37':'#b42318'}">${m.e>0?'+':'−'}${dinero(m.e>0?m.e:m.s)}</strong></div>`).join(''):'<p class="empty">No hay movimientos en este período.</p>'}</section>`;
  const nuevo=o=>detalle(c,unica,{desde:$('#mv-d').value,hasta:$('#mv-h').value,tipo:$('#mv-t').value,...o});
  $('#mv-volver').onclick=cuentas;$('#mv-d').onchange=()=>nuevo();$('#mv-h').onchange=()=>nuevo();$('#mv-t').onchange=()=>nuevo();
  document.querySelectorAll('[data-r]').forEach(b=>b.onclick=()=>{const k=b.dataset.r,x=new Date();x.setDate(x.getDate()-6);nuevo(k==='hoy'?{desde:hoyS,hasta:hoyS}:k==='7'?{desde:x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0'),hasta:hoyS}:k==='mes'?{desde:hoyS.slice(0,8)+'01',hasta:hoyS}:{desde:'',hasta:''})});
 }
 function formRetiro(c,saldo){
  dlg.innerHTML=`<form id="df"><h2>Retirar dinero · ${esc(c.nombre)}</h2><p class="mute">Saldo actual: <strong>${dinero(saldo)}</strong>. El retiro queda registrado como salida de esta cuenta y en la caja abierta.</p><label for="rt_v">Valor a retirar (COP)</label><input id="rt_v" type="number" min="1" step="1" inputmode="decimal" required><label for="rt_m">Motivo</label><input id="rt_m" maxlength="180" placeholder="Ej. Retiro del dueño, consignación" required><div class="actions"><button type="button" class="btn sec" id="cx">Cancelar</button><button class="btn">Retirar</button></div></form>`;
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
