// Estilos y utilidades compartidas por las vistas de resumen (Resumen del día y Ganancia).
let listo = false;
export function inyectarEstilos() {
 if (listo || typeof document === 'undefined') return;
 listo = true;
 const s = document.createElement('style');
 s.textContent = `
 .rx{color:#1e293b;max-width:1100px;margin:0 auto}
 .rx-hero{background:linear-gradient(135deg,#0f2a2a 0%,#167d68 100%);color:#fff;border-radius:18px;padding:20px 22px;margin:6px 0 16px;box-shadow:0 10px 28px rgba(15,42,42,.22);position:relative;overflow:hidden}
 .rx-hero:after{content:"";position:absolute;right:-30px;top:-30px;width:150px;height:150px;border-radius:50%;background:rgba(255,255,255,.07)}
 .rx-kick{font-size:11px;letter-spacing:.09em;text-transform:uppercase;opacity:.75;font-weight:700}
 .rx-title{margin:2px 0 0;font-size:22px;font-weight:800}
 .rx-date{opacity:.85;font-size:13px;text-transform:capitalize;margin-top:2px}
 .rx-big{font-size:34px;font-weight:800;margin:12px 0 0;letter-spacing:-.5px}
 .rx-bigl{font-size:12px;opacity:.8}
 .rx-nav{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:14px}
 .rx-nav input,.rx-nav select{padding:9px 10px;border-radius:10px;border:0;background:rgba(255,255,255,.95);color:#12313a;font-weight:600}
 .rx-nav .btn{background:rgba(255,255,255,.16);color:#fff;border:1px solid rgba(255,255,255,.3)}
 .rx-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-bottom:18px}
 .rx-kpi{all:unset;box-sizing:border-box;cursor:pointer;background:#fff;border:1px solid #e3e9ee;border-radius:14px;padding:14px 15px;display:grid;gap:4px;box-shadow:0 2px 8px rgba(15,42,42,.05);transition:transform .12s,box-shadow .12s,border-color .12s;position:relative}
 .rx-kpi:hover,.rx-kpi:focus-visible{transform:translateY(-2px);box-shadow:0 8px 20px rgba(15,42,42,.12);border-color:#167d68}
 .rx-kpi small{color:#64748b;font-size:12px;font-weight:600}
 .rx-kpi strong{font-size:22px;font-weight:800;color:#0f2a2a}
 .rx-kpi em{font-style:normal;font-size:11px;color:#167d68;font-weight:600}
 .rx-kpi:after{content:"›";position:absolute;right:12px;top:12px;color:#94a3b8;font-size:18px}
 .rx-kpi.neg strong{color:#b4402e}.rx-kpi.pos strong{color:#167d68}
 .rx-card{background:#fff;border:1px solid #e3e9ee;border-radius:16px;padding:16px 18px;margin-bottom:16px;box-shadow:0 2px 8px rgba(15,42,42,.04)}
 .rx-card h3{margin:0 0 3px;font-size:16px}.rx-sub{color:#64748b;font-size:12px;margin:0 0 12px}
 .rx-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px}
 .rx-row{all:unset;box-sizing:border-box;width:100%;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:center;padding:11px 8px;border-bottom:1px solid #eef2f5;cursor:pointer;border-radius:8px}
 .rx-row:last-child{border-bottom:0}.rx-row:hover,.rx-row:focus-visible{background:#f3f8f7}
 .rx-row b{font-weight:700}.rx-row small{display:block;color:#64748b;font-size:12px;margin-top:2px}
 .rx-row .v{font-weight:800;white-space:nowrap}.rx-row .v.neg{color:#b4402e}.rx-row .v.pos{color:#167d68}
 .rx-row.total{background:#eef7f4;border-radius:10px;margin-top:6px;border:0}
 .rx-row.total .v{font-size:18px}
 .rx-bar{height:6px;border-radius:4px;background:#e8eef2;margin-top:6px;overflow:hidden}.rx-bar i{display:block;height:100%;background:linear-gradient(90deg,#167d68,#2fb095);border-radius:4px}
 .rx-pill{display:inline-block;padding:2px 9px;border-radius:12px;font-size:11px;font-weight:700;background:#e8f5ec;color:#176b36}
 .rx-pill.w{background:#fff3df;color:#8a5200}.rx-pill.g{background:#eef1f4;color:#55616f}.rx-pill.b{background:#eaf1ff;color:#2454a6}
 .rx-empty{color:#7a8794;text-align:center;padding:18px 6px;font-size:14px}
 .rx-note{border-left:3px solid #e2a04b;background:#fff9ed;border-radius:0 9px 9px 0;padding:10px 13px;color:#725b36;font-size:12px;margin:0 0 16px}
 .rx-dtitle{margin:0;font-size:19px}.rx-dsub{color:#64748b;font-size:13px;margin:2px 0 12px}
 .rx-dtot{display:flex;justify-content:space-between;padding:12px;margin-top:10px;background:#eef7f4;border-radius:10px;font-weight:800}
 .rx-dl{max-height:56vh;overflow:auto;margin:0 -4px;padding:0 4px}
 .rx-dl .rx-row{cursor:default}.rx-dl .rx-row:hover{background:none}
 @media(max-width:700px){.rx-hero{padding:16px}.rx-big{font-size:28px}.rx-kpis{grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.rx-kpi strong{font-size:18px}.rx-grid{grid-template-columns:1fr}}
 `;
 document.head.appendChild(s);
}
// Ventana de detalle reutilizable: título, subtítulo, filas {t,s,v,cls}, total opcional.
export function abrirDetalle(dlg, esc, { titulo, sub = '', filas = [], total = null, vacio = 'No hay registros para mostrar.' }) {
 dlg.innerHTML = `<form method="dialog" id="rx-d"><h2 class="rx-dtitle">${esc(titulo)}</h2><p class="rx-dsub">${esc(sub)}</p><div class="rx-dl">${filas.length ? filas.map(f => `<div class="rx-row"><span><b>${esc(f.t)}</b>${f.s ? `<small>${esc(f.s)}</small>` : ''}</span><span class="v ${f.cls || ''}">${esc(f.v ?? '')}</span></div>`).join('') : `<p class="rx-empty">${esc(vacio)}</p>`}</div>${total ? `<div class="rx-dtot"><span>${esc(total[0])}</span><span>${esc(total[1])}</span></div>` : ''}<div class="acts"><button class="btn" value="cancel">Cerrar</button></div></form>`;
 dlg.showModal();
}
