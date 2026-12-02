// Detecta el tipo de dispositivo y lo expone como atributos del <html> para que el CSS se ajuste.
//   data-disp:   movil (<600px) · tablet (600–1023) · portatil (1024–1439) · escritorio (≥1440)
//   data-touch:  "si" cuando el puntero principal es táctil (dedo), "no" con mouse/trackpad
//   data-orient: vertical | horizontal
export function clasificar(ancho, alto) {
 const disp = ancho < 600 ? 'movil' : ancho < 1024 ? 'tablet' : ancho < 1440 ? 'portatil' : 'escritorio';
 return { disp, orient: ancho >= alto ? 'horizontal' : 'vertical' };
}
export function aplicarDispositivo(win = globalThis) {
 const root = win.document?.documentElement; if (!root) return;
 const poner = () => {
  const w = win.innerWidth, h = win.innerHeight, { disp, orient } = clasificar(w, h);
  root.dataset.disp = disp; root.dataset.orient = orient;
  root.dataset.touch = win.matchMedia?.('(pointer: coarse)').matches ? 'si' : 'no';
  root.dataset.bajo = h < 520 ? 'si' : 'no';
  root.style.setProperty('--alto-real', h + 'px');
 };
 poner();
 let t; const diferido = () => { clearTimeout(t); t = setTimeout(poner, 80); };
 win.addEventListener('resize', diferido); win.addEventListener('orientationchange', diferido);
 return poner;
}
