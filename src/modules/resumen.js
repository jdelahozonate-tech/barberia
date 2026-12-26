// Resumen del día del barbero: vista completa con filtro por fecha y detalle al tocar cada dato.
import { inyectarEstilos, abrirDetalle } from './ui.js';
export function crearModuloResumen(deps) {
 const { $, dlg, sb, S, esc, dinero, hora, bonito, toast, traducir } = deps;
 const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
 const suma=(a,f)=>a.reduce((s,x)=>s+Number(f(x)||0),0);
 async function resumen(dia){
  inyectarEstilos();
  const main=$('#main'),bid=S.perfil.barbero_id;
  if(!bid)return main.innerHTML='<div class="head"><h2>Resumen del día</h2></div><p class="empty">Tu usuario no está vinculado a un barbero. Pide a la administración que lo vincule.</p>';
  dia=dia||iso(new Date());
  const[y,m,d]=dia.split('-').map(Number),a=new Date(y,m-1,d),b=new Date(y,m-1,d+1);
  main.innerHTML='<section class="rx"><p class="rx-empty">Cargando tu jornada…</p></section>';
  const[rv,rp,rc]=await Promise.all([
   sb.from('ventas').select('id,total_venta,total_pagado,saldo_pendiente,estado_venta,fecha_hora,clientes(nombre),detalle_ventas(descripcion,tipo_item,cantidad,subtotal,comision_generada)').eq('negocio_id',S.perfil.negocio_id).eq('barbero_id',bid).neq('estado_venta','ANULADA').gte('fecha_hora',a.toISOString()).lt('fecha_hora',b.toISOString()).order('fecha_hora'),
   sb.from('pagos').select('valor_pago,metodo_pago,fecha_hora,ventas!inner(barbero_id,estado_venta,total_venta,clientes(nombre),detalle_ventas(tipo_item,subtotal))').eq('negocio_id',S.perfil.negocio_id).eq('estado_pago','REGISTRADO').eq('ventas.barbero_id',bid).neq('ventas.estado_venta','ANULADA').gte('fecha_hora',a.toISOString()).lt('fecha_hora',b.toISOString()).order('fecha_hora'),
   sb.from('citas').select('inicio,estado,clientes(nombre),servicios(nombre)').eq('negocio_id',S.perfil.negocio_id).eq('barbero_id',bid).gte('inicio',a.toISOString()).lt('inicio',b.toISOString()).order('inicio')]);
  const fallo=[rv,rp,rc].find(r=>r.error);if(fallo)return toast('No fue posible cargar el resumen: '+traducir(fallo.error.message),true);
  const SOLO=!!S.negocio?.barbero_resumen_solo_servicios;
  const servVal=v=>suma((v.detalle_ventas||[]).filter(x=>x.tipo_item==='SERVICIO'),x=>x.subtotal);
  const V=SOLO?(rv.data||[]).filter(v=>(v.detalle_ventas||[]).some(x=>x.tipo_item==='SERVICIO')):(rv.data||[]),C=rc.data||[];
  const parte=(tot,vv)=>{const t=Number(vv?.total_venta||0);return t>0?Number(tot)*suma((vv.detalle_ventas||[]).filter(x=>x.tipo_item==='SERVICIO'),x=>x.subtotal)/t:0};
  const P=SOLO?(rp.data||[]).map(p=>({...p,valor_pago:parte(p.valor_pago,p.ventas)})).filter(p=>p.valor_pago>0):(rp.data||[]);
  const valV=v=>SOLO?servVal(v):Number(v.total_venta||0);
  const cliente=v=>v.clientes?.nombre||'Cliente de paso';
  const conceptos=v=>(v.detalle_ventas||[]).filter(x=>!SOLO||x.tipo_item==='SERVICIO').map(x=>x.descripcion).filter(Boolean).join(', ')||'—';
  const comV=v=>suma(v.detalle_ventas||[],x=>x.tipo_item==='SERVICIO'?x.comision_generada:0);
  const pagadas=V.filter(v=>v.estado_venta==='PAGADA'),pend=V.filter(v=>Number(v.saldo_pendiente)>0);
  const comPag=suma(pagadas,comV),comPend=suma(pend,comV);
  const total=suma(V,valV),cobrado=suma(P,p=>p.valor_pago),porCobrar=suma(pend,v=>SOLO?parte(v.saldo_pendiente,v):v.saldo_pendiente);
  const nombres=new Set(V.filter(v=>v.clientes?.nombre).map(v=>v.clientes.nombre)),paso=V.filter(v=>!v.clientes?.nombre).length;
  const porMetodo={};P.forEach(p=>porMetodo[p.metodo_pago]=(porMetodo[p.metodo_pago]||0)+Number(p.valor_pago));
  const mayor=Math.max(1,...Object.values(porMetodo));
  const titulo=a.toLocaleDateString('es-CO',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
  const kpi=(id,t,v,n,c)=>`<button type="button" class="rx-kpi ${c||''}" data-k="${id}"><small>${t}</small><strong>${v}</strong><em>${n}</em></button>`;
  const estado=v=>v.estado_venta==='PAGADA'?'<span class="rx-pill">Pagada</span>':'<span class="rx-pill w">Pendiente de pago</span>';
  const prodDia=SOLO?suma(rv.data||[],v=>suma((v.detalle_ventas||[]).filter(x=>x.tipo_item!=='SERVICIO'),x=>x.subtotal)):0;
  const prodNom=(()=>{const m={};(rv.data||[]).forEach(v=>(v.detalle_ventas||[]).filter(x=>x.tipo_item!=='SERVICIO').forEach(x=>{const n=x.descripcion||'Producto';m[n]=(m[n]||0)+Number(x.cantidad||1)}));return Object.entries(m).map(([n,q])=>esc(n)+(q!==1?' × '+q:'')).join(', ')})();
  const aviso=SOLO&&(prodDia>0||dia==='2026-12-24')?'<div class="info" style="margin:12px 0;padding:12px;border-radius:10px;background:#fff7e0;border:1px solid #f0d99a;color:#5a4300"><b>Tu valor del día es '+dinero(total)+'</b> (servicios y reservas).'+(prodDia>0?' Ese día también se vendieron '+dinero(prodDia)+' en productos ('+prodNom+'): los productos son de la empresa y no se suman a lo tuyo.':'')+(dia==='2026-12-24'?' El 24 de diciembre el pago manual incluyó el valor de los productos por error; este es el valor correcto de tus servicios.':'')+'</div>':'';
  main.innerHTML=`<section class="rx"><div class="rx-hero"><div class="rx-kick">DH Barber · Mi jornada</div><h2 class="rx-title">Resumen del día</h2><div class="rx-date">${esc(titulo)}</div>
   <div class="rx-big">${dinero(comPag+comPend)}</div><div class="rx-bigl">Mi comisión del día · ${dinero(comPag)} ya cobrada${comPend?' · '+dinero(comPend)+' por cobrar':''}</div>
   <div class="rx-nav"><button class="btn sec" id="rs-ant" aria-label="Día anterior">‹</button><input type="date" id="rs-fecha" value="${dia}" max="${iso(new Date())}" aria-label="Fecha"><button class="btn sec" id="rs-sig" aria-label="Día siguiente">›</button><button class="btn sec" id="rs-hoy">Hoy</button></div></div>
   ${aviso}<div class="rx-kpis">${kpi('serv','Servicios',V.length,paso?paso+' de paso':'Atendidos')}${kpi('total',SOLO?'Total servicios':'Total vendido',dinero(total),'Ver ventas')}${kpi('cobr','Cobrado',dinero(cobrado),P.length+' pagos','pos')}${kpi('porc','Por cobrar',dinero(porCobrar),pend.length+' pendientes',porCobrar?'neg':'')}${kpi('com','Mi comisión',dinero(comPag+comPend),'Ver cálculo','pos')}${kpi('cli','Clientes',nombres.size+paso,paso?nombres.size+' registrados':'Atendidos')}${kpi('cit','Citas',C.length,C.filter(c=>c.estado==='ATENDIDA').length+' atendidas')}</div>
   <div class="rx-grid"><div class="rx-card"><h3>Cobros por medio de pago</h3><p class="rx-sub">Toca un medio para ver sus pagos.</p>${Object.keys(porMetodo).length?Object.entries(porMetodo).map(([n,v])=>`<button class="rx-row" data-m="${esc(n)}"><span><b>${esc(bonito(n))}</b><div class="rx-bar"><i style="width:${100*v/mayor}%"></i></div></span><span class="v">${dinero(v)}</span></button>`).join(''):'<p class="rx-empty">Sin cobros este día.</p>'}</div>
   <div class="rx-card"><h3>Mis servicios del día</h3><p class="rx-sub">Toca uno para ver el detalle.</p>${V.length?V.map((v,i)=>`<button class="rx-row" data-v="${i}"><span><b>${esc(cliente(v))}</b> ${estado(v)}<small>${hora(v.fecha_hora)} · ${esc(conceptos(v))}</small></span><span class="v">${dinero(valV(v))}</span></button>`).join(''):'<p class="rx-empty">No hay servicios registrados este día.</p>'}</div></div></section>`;
  const sv=v=>({t:cliente(v),s:hora(v.fecha_hora)+' · '+conceptos(v)+' · '+(v.estado_venta==='PAGADA'?'Pagada':'Pendiente de pago'),v:dinero(valV(v))});
  const det={
   serv:()=>({titulo:'Servicios del día',sub:V.length+' registrados',filas:V.map(sv),total:['Total',dinero(total)],vacio:'No hay servicios este día.'}),
   total:()=>({titulo:SOLO?'Total servicios':'Total vendido',sub:SOLO?'Servicios y reservas del día':'Ventas del día',filas:V.map(sv),total:[SOLO?'Total servicios':'Total vendido',dinero(total)]}),
   cobr:()=>({titulo:'Cobrado',sub:'Pagos recibidos por tus servicios',filas:P.map(p=>({t:p.ventas?.clientes?.nombre||'Cliente de paso',s:hora(p.fecha_hora)+' · '+bonito(p.metodo_pago),v:dinero(p.valor_pago)})),total:['Total cobrado',dinero(cobrado)],vacio:'Aún no hay cobros.'}),
   porc:()=>({titulo:'Por cobrar',sub:'Servicios que la caja aún no registra como pagados',filas:pend.map(v=>({...sv(v),v:dinero(SOLO?parte(v.saldo_pendiente,v):v.saldo_pendiente)})),total:['Pendiente',dinero(porCobrar)],vacio:'No tienes cobros pendientes.'}),
   com:()=>({titulo:'Mi comisión',sub:'Calculada por servicio, con el % vigente cuando se registró',filas:V.flatMap(v=>(v.detalle_ventas||[]).filter(x=>x.tipo_item==='SERVICIO').map(x=>({t:x.descripcion+' · '+cliente(v),s:'Valor '+dinero(x.subtotal)+' · '+(v.estado_venta==='PAGADA'?'Cobrada':'Por cobrar'),v:dinero(x.comision_generada),cls:'pos'}))),total:['Comisión del día',dinero(comPag+comPend)]}),
   cli:()=>({titulo:'Clientes atendidos',sub:nombres.size+' registrados'+(paso?' · '+paso+' de paso':''),filas:V.map(v=>({t:cliente(v),s:hora(v.fecha_hora)+' · '+conceptos(v),v:dinero(valV(v))}))}),
   cit:()=>({titulo:'Citas del día',sub:C.length+' programadas',filas:C.map(c=>({t:c.clientes?.nombre||'Cliente',s:hora(c.inicio)+' · '+(c.servicios?.nombre||'Servicio'),v:bonito(c.estado)})),vacio:'No tuviste citas este día.'})
  };
  document.querySelectorAll('.rx [data-k]').forEach(e=>e.onclick=()=>abrirDetalle(dlg,esc,det[e.dataset.k]()));
  document.querySelectorAll('.rx [data-m]').forEach(e=>e.onclick=()=>{const L=P.filter(p=>p.metodo_pago===e.dataset.m);abrirDetalle(dlg,esc,{titulo:bonito(e.dataset.m),sub:L.length+' pagos',filas:L.map(p=>({t:p.ventas?.clientes?.nombre||'Cliente de paso',s:hora(p.fecha_hora),v:dinero(p.valor_pago)})),total:['Total',dinero(suma(L,p=>p.valor_pago))]})});
  document.querySelectorAll('.rx [data-v]').forEach(e=>e.onclick=()=>{const v=V[+e.dataset.v];abrirDetalle(dlg,esc,{titulo:cliente(v),sub:hora(v.fecha_hora)+' · '+(v.estado_venta==='PAGADA'?'Pagada':'Pendiente de pago'),filas:(v.detalle_ventas||[]).filter(x=>!SOLO||x.tipo_item==='SERVICIO').map(x=>({t:x.descripcion+(Number(x.cantidad)!==1?' × '+x.cantidad:''),s:x.tipo_item==='SERVICIO'?'Mi comisión '+dinero(x.comision_generada):'Producto',v:dinero(x.subtotal)})),total:['Total',dinero(valV(v))]})});
  const mover=n=>{const x=new Date(y,m-1,d+n);if(x>new Date())return;resumen(iso(x))};
  $('#rs-fecha').onchange=e=>/^20\d\d-\d\d-\d\d$/.test(e.target.value)&&resumen(e.target.value);$('#rs-ant').onclick=()=>mover(-1);$('#rs-sig').onclick=()=>mover(1);$('#rs-hoy').onclick=()=>resumen(iso(new Date()));
 }
 return { resumen };
}
