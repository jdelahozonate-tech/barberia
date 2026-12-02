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
 s.textContent += CSS_PANEL;
 document.head.appendChild(s);
}
// Ventana de detalle reutilizable: título, subtítulo, filas {t,s,v,cls}, total opcional.
export function abrirDetalle(dlg, esc, { titulo, sub = '', filas = [], total = null, vacio = 'No hay registros para mostrar.' }) {
 dlg.innerHTML = `<form method="dialog" id="rx-d"><h2 class="rx-dtitle">${esc(titulo)}</h2><p class="rx-dsub">${esc(sub)}</p><div class="rx-dl">${filas.length ? filas.map(f => `<div class="rx-row"><span><b>${esc(f.t)}</b>${f.s ? `<small>${esc(f.s)}</small>` : ''}</span><span class="v ${f.cls || ''}">${esc(f.v ?? '')}</span></div>`).join('') : `<p class="rx-empty">${esc(vacio)}</p>`}</div>${total ? `<div class="rx-dtot"><span>${esc(total[0])}</span><span>${esc(total[1])}</span></div>` : ''}<div class="acts"><button class="btn" value="cancel">Cerrar</button></div></form>`;
 dlg.showModal();
}

// ---- Gráficas SVG y piezas del panel gerencial ----
export const compacto = n => { const a = Math.abs(n), s = n < 0 ? '−' : ''; return a >= 1e6 ? s + (a / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace('.0', '') + ' M' : a >= 1e3 ? s + Math.round(a / 1e3) + ' k' : s + Math.round(a); };
export function lineaSVG(labels, series, { ancho = 680, alto = 230 } = {}) {
 const W = ancho, H = alto, L = 54, R = 12, T = 12, B = 28, n = labels.length;
 const todos = series.flatMap(s => s.vals), max = Math.max(1, ...todos), min = Math.min(0, ...todos), rng = max - min || 1;
 const x = i => L + (n <= 1 ? (W - L - R) / 2 : i * (W - L - R) / (n - 1)), y = v => T + (H - T - B) * (1 - (v - min) / rng);
 const grid = [0, 1, 2, 3, 4].map(k => { const v = min + rng * k / 4; return `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#e8eef2"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#7a8794">${compacto(v)}</text>`; }).join('');
 const paso = Math.ceil(n / 7), xl = labels.map((l, i) => i % paso === 0 || i === n - 1 ? `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" font-size="11" fill="#7a8794">${l}</text>` : '').join('');
 const ruta = s => s.vals.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1)).join(' ');
 const cero = min < 0 ? `<line x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" stroke="#94a3b8" stroke-dasharray="4 3"/>` : '';
 const capas = series.map((s, k) => `<defs><linearGradient id="g${k}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s.color}" stop-opacity=".28"/><stop offset="1" stop-color="${s.color}" stop-opacity="0"/></linearGradient></defs>${k === 0 && n > 1 ? `<path d="${ruta(s)} L${x(n - 1)} ${y(Math.max(0, min))} L${x(0)} ${y(Math.max(0, min))}Z" fill="url(#g${k})"/>` : ''}<path d="${ruta(s)}" fill="none" stroke="${s.color}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>${n <= 31 ? s.vals.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="3" fill="#fff" stroke="${s.color}" stroke-width="2"/>`).join('') : ''}`).join('');
 return `<svg viewBox="0 0 ${W} ${H}" class="rx-svg" data-n="${n}" data-l="${L}" data-r="${R}" data-w="${W}" role="img">${grid}${cero}${capas}${xl}<line class="rx-cursor" y1="${T}" y2="${H - B}" stroke="#167d68" stroke-opacity=".5" style="display:none"/></svg><div class="rx-tip" hidden></div>`;
}
export function activarTooltip(cont, labels, series, fmt) {
 const svg = cont.querySelector('.rx-svg'), tip = cont.querySelector('.rx-tip'), cur = svg?.querySelector('.rx-cursor'); if (!svg) return;
 const n = labels.length, W = +svg.dataset.w, L = +svg.dataset.l, R = +svg.dataset.r;
 const mover = e => { const r = svg.getBoundingClientRect(), p = (e.touches ? e.touches[0] : e).clientX - r.left, vx = p / r.width * W, i = Math.max(0, Math.min(n - 1, Math.round((vx - L) / ((W - L - R) / Math.max(1, n - 1)))));
  const cx = L + (n <= 1 ? (W - L - R) / 2 : i * (W - L - R) / (n - 1)); cur.setAttribute('x1', cx); cur.setAttribute('x2', cx); cur.style.display = '';
  tip.hidden = false; tip.innerHTML = `<b>${labels[i]}</b>` + series.map(s => `<span><i style="background:${s.color}"></i>${s.name}: <b>${fmt(s.vals[i])}</b></span>`).join('');
  const left = cx / W * r.width; tip.style.left = Math.max(60, Math.min(r.width - 60, left)) + 'px'; };
 const ocultar = () => { tip.hidden = true; cur.style.display = 'none'; };
 svg.addEventListener('mousemove', mover); svg.addEventListener('touchstart', mover, { passive: true }); svg.addEventListener('touchmove', mover, { passive: true }); svg.addEventListener('mouseleave', ocultar);
}
export function donutSVG(partes, centro, sub) {
 const tot = partes.reduce((s, p) => s + Math.max(0, p.v), 0) || 1; let ang = -Math.PI / 2; const R = 70, r = 46, c = 90;
 const arcos = partes.filter(p => p.v > 0).map(p => { const a = p.v / tot * Math.PI * 2, a2 = ang + Math.min(a, Math.PI * 2 - .001), P = (rr, t) => [c + rr * Math.cos(t), c + rr * Math.sin(t)], g = a > Math.PI ? 1 : 0; const [x1, y1] = P(R, ang), [x2, y2] = P(R, a2), [x3, y3] = P(r, a2), [x4, y4] = P(r, ang); ang += a; return `<path d="M${x1} ${y1}A${R} ${R} 0 ${g} 1 ${x2} ${y2}L${x3} ${y3}A${r} ${r} 0 ${g} 0 ${x4} ${y4}Z" fill="${p.c}"/>`; }).join('');
 return `<svg viewBox="0 0 180 180" class="rx-donut" role="img">${arcos || '<circle cx="90" cy="90" r="58" fill="none" stroke="#e8eef2" stroke-width="24"/>'}<text x="90" y="88" text-anchor="middle" font-size="17" font-weight="800" fill="#0f2a2a">${centro}</text><text x="90" y="104" text-anchor="middle" font-size="9" fill="#7a8794">${sub}</text></svg>`;
}
export function barrasVSVG(labels, vals, { color = '#167d68', destacar = -1, ancho = 680 } = {}) {
 const W = ancho, H = 170, L = 8, B = 22, T = 10, n = labels.length, max = Math.max(1, ...vals), bw = (W - L * 2) / n;
 return `<svg viewBox="0 0 ${W} ${H}" class="rx-svg" role="img">${vals.map((v, i) => { const h = (H - T - B) * v / max; return `<rect x="${L + i * bw + bw * .18}" y="${H - B - h}" width="${bw * .64}" height="${Math.max(v > 0 ? 2 : 0, h)}" rx="4" fill="${i === destacar ? '#e2a04b' : color}" opacity="${v ? 1 : .25}"><title>${labels[i]}: ${v}</title></rect><text x="${L + i * bw + bw / 2}" y="${H - 6}" text-anchor="middle" font-size="11" fill="#7a8794">${labels[i]}</text>`; }).join('')}</svg>`;
}
export const CSS_PANEL = `
.rx-chips{display:flex;gap:6px;flex-wrap:wrap}.rx-chip{all:unset;cursor:pointer;padding:7px 12px;border-radius:99px;border:1px solid #d5dee5;background:#fff;color:#33485a;font-size:12px;font-weight:700}
.rx-chip.on{background:#0f2a2a;color:#fff;border-color:#0f2a2a}.rx-chip:focus-visible{outline:2px solid #167d68}
.rx-hero .rx-chip{background:rgba(255,255,255,.12);color:#fff;border-color:rgba(255,255,255,.28)}.rx-hero .rx-chip.on{background:#fff;color:#0f2a2a}
.rx-delta{display:inline-flex;align-items:center;gap:3px;font-size:11px;font-weight:800;padding:2px 8px;border-radius:99px;background:#e8f5ec;color:#176b36}.rx-delta.d{background:#fdeceb;color:#b4402e}.rx-delta.n{background:#eef1f4;color:#55616f}
.rx-hero .rx-delta{background:rgba(255,255,255,.18);color:#fff}
.rx-herogrid{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:18px;align-items:end;position:relative;z-index:1}
.rx-spark{width:100%;height:80px;opacity:.95}
.rx-chartwrap{position:relative}.rx-svg{width:100%;height:auto;display:block;touch-action:pan-y}
.rx-tip[hidden]{display:none}.rx-tip{position:absolute;top:4px;transform:translateX(-50%);background:#0f2a2a;color:#fff;border-radius:10px;padding:8px 11px;font-size:12px;display:grid;gap:3px;pointer-events:none;white-space:nowrap;box-shadow:0 6px 18px rgba(0,0,0,.25);z-index:3}
.rx-tip i{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:5px}
.rx-legend{display:flex;gap:14px;flex-wrap:wrap;margin-top:8px;font-size:12px;color:#55616f}.rx-legend i{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:5px}
.rx-donutbox{display:grid;grid-template-columns:150px minmax(0,1fr);gap:14px;align-items:center}.rx-donut{width:100%;height:auto}
.rx-ins{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:12px;margin-bottom:16px}
.rx-in{background:#fff;border:1px solid #e3e9ee;border-left:4px solid #167d68;border-radius:12px;padding:12px 14px;font-size:13px;line-height:1.4}.rx-in.w{border-left-color:#e2a04b}.rx-in.d{border-left-color:#b4402e}.rx-in b{display:block;margin-bottom:2px;font-size:13px}
.rx-sec{margin:22px 2px 10px;font-size:12px;letter-spacing:.09em;text-transform:uppercase;color:#64748b;font-weight:800}
.rx-kpis.k8{grid-template-columns:repeat(4,minmax(0,1fr))}@media(max-width:700px){.rx-kpis.k8{grid-template-columns:repeat(2,minmax(0,1fr))}}
.rx-kpi .rx-delta{justify-self:start;margin-top:2px}
@media(max-width:700px){.rx-herogrid{grid-template-columns:1fr}.rx-donutbox{grid-template-columns:110px minmax(0,1fr)}}
`;
