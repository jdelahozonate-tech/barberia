// Resumen del día del barbero, con filtro por fecha. Solo muestra su propia actividad.
export function crearModuloResumen(deps) {
 const { $, sb, S, esc, dinero, hora, bonito, toast, traducir } = deps;
 const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
 const suma=(a,f)=>a.reduce((s,x)=>s+Number(f(x)||0),0);
 async function resumen(dia){
  const main=$('#main'),bid=S.perfil.barbero_id;
  if(!bid)return main.innerHTML='<div class="head"><h2>Resumen del día</h2></div><p class="empty">Tu usuario no está vinculado a un barbero. Pide a la administración que lo vincule.</p>';
  dia=dia||iso(new Date());
  const[y,m,d]=dia.split('-').map(Number),a=new Date(y,m-1,d),b=new Date(y,m-1,d+1);
  main.innerHTML='<div class="head"><h2>Resumen del día</h2></div><p class="mute">Cargando…</p>';
  const[rv,rp,rc]=await Promise.all([
   sb.from('ventas').select('id,total_venta,estado_venta,fecha_hora,clientes(nombre),detalle_ventas(descripcion,tipo_item,cantidad,comision_generada)').eq('negocio_id',S.perfil.negocio_id).eq('barbero_id',bid).neq('estado_venta','ANULADA').gte('fecha_hora',a.toISOString()).lt('fecha_hora',b.toISOString()).order('fecha_hora'),
   sb.from('pagos').select('valor_pago,metodo_pago,ventas!inner(barbero_id,estado_venta)').eq('negocio_id',S.perfil.negocio_id).eq('estado_pago','REGISTRADO').eq('ventas.barbero_id',bid).neq('ventas.estado_venta','ANULADA').gte('fecha_hora',a.toISOString()).lt('fecha_hora',b.toISOString()),
   sb.from('citas').select('estado').eq('negocio_id',S.perfil.negocio_id).eq('barbero_id',bid).gte('inicio',a.toISOString()).lt('inicio',b.toISOString())]);
  const fallo=[rv,rp,rc].find(r=>r.error);if(fallo)return toast('No fue posible cargar el resumen: '+traducir(fallo.error.message),true);
  const V=rv.data||[],P=rp.data||[],C=rc.data||[];
  const comision=suma(V.filter(v=>v.estado_venta==='PAGADA'),v=>suma(v.detalle_ventas||[],x=>x.tipo_item==='SERVICIO'?x.comision_generada:0));
  const clientes=new Set(V.map(v=>v.clientes?.nombre).filter(Boolean)).size;
  const porMetodo={};P.forEach(p=>porMetodo[p.metodo_pago]=(porMetodo[p.metodo_pago]||0)+Number(p.valor_pago));
  const titulo=a.toLocaleDateString('es-CO',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
  const k=(t,v)=>`<div class="dp-kpi"><small>${t}</small><strong>${v}</strong></div>`;
  main.innerHTML=`<section class="dashboard-pro"><header class="dp-head"><div><div class="dp-kicker">DH Barber · Mi jornada</div><h2 class="dp-title">Resumen del día</h2><div class="dp-subtitle" style="text-transform:capitalize">${esc(titulo)}</div></div>
   <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><button class="btn sec" id="rs-ant" aria-label="Día anterior">‹</button><input type="date" id="rs-fecha" value="${dia}" max="${iso(new Date())}" aria-label="Fecha"><button class="btn sec" id="rs-sig" aria-label="Día siguiente">›</button><button class="btn sec" id="rs-hoy">Hoy</button></div></header>
   <div class="dp-kpis">${k('Servicios y ventas',V.length)}${k('Total vendido',dinero(suma(V,v=>v.total_venta)))}${k('Cobrado',dinero(suma(P,p=>p.valor_pago)))}${k('Mi comisión',dinero(comision))}${k('Clientes atendidos',clientes)}${k('Citas del día',C.length)}</div>
   <h3 style="margin-top:22px">Cobros por medio de pago</h3>${Object.keys(porMetodo).length?Object.entries(porMetodo).map(([n,v])=>`<div class="row" style="display:flex;justify-content:space-between"><span>${esc(bonito(n))}</span><strong>${dinero(v)}</strong></div>`).join(''):'<p class="empty">Sin cobros este día.</p>'}
   <h3 style="margin-top:22px">Detalle</h3>${V.length?V.map(v=>`<div class="row" style="display:flex;justify-content:space-between;gap:10px"><span><strong>${esc(v.clientes?.nombre||'Cliente de paso')}</strong><br><small>${hora(v.fecha_hora)} · ${esc((v.detalle_ventas||[]).map(x=>x.descripcion).filter(Boolean).join(', ')||'—')} · ${esc(bonito(v.estado_venta))}</small></span><strong>${dinero(v.total_venta)}</strong></div>`).join(''):'<p class="empty">No hay ventas registradas este día.</p>'}</section>`;
  const ir=f=>resumen(f);const mover=n=>{const x=new Date(y,m-1,d+n);if(x>new Date())return;ir(iso(x))};
  $('#rs-fecha').onchange=e=>e.target.value&&ir(e.target.value);$('#rs-ant').onclick=()=>mover(-1);$('#rs-sig').onclick=()=>mover(1);$('#rs-hoy').onclick=()=>ir(iso(new Date()));
 }
 return { resumen };
}
