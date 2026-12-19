// Algunos negocios llaman distinto a su cuenta digital (p. ej. Destino Barber usa "Volt" en vez de Nequi).
// El tipo interno sigue siendo NEQUI; solo cambia el texto que ve la persona. Sin efecto si el nombre es "Nequi".
let obs = null;
const reemplazar = (raiz, nombre) => {
  const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT, null);
  const nodos = []; for (let n = w.nextNode(); n; n = w.nextNode()) if (n.nodeValue.includes('Nequi') && !/^(SCRIPT|STYLE|TEXTAREA)$/.test(n.parentNode?.nodeName)) nodos.push(n);
  for (const n of nodos) n.nodeValue = n.nodeValue.replaceAll('Nequi', nombre);
};
export function aplicarNombreCuenta(negocio) {
  const nombre = String(negocio?.nombre_cuenta_digital || 'Nequi').trim() || 'Nequi';
  if (obs) { obs.disconnect(); obs = null; }
  if (nombre === 'Nequi' || typeof document === 'undefined') return;
  const pasar = () => { obs?.disconnect(); reemplazar(document.body, nombre); obs?.observe(document.body, { childList: true, subtree: true, characterData: true }); };
  obs = new MutationObserver(() => pasar());
  pasar();
}
