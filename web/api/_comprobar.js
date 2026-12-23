// Frena la publicación en Vercel si vas a cobrar de verdad con los datos de ejemplo todavía puestos.
const T = require('../config.js');
function problemas(env = process.env) {
  const out = [];
  const real = /^(sk|rk)_live_/.test(String(env.STRIPE_SECRET || '').trim());
  if (!real) return out;
  if (T.ejemplo) out.push('config.js sigue siendo la tienda de ejemplo (pon tus datos y «ejemplo: false»)');
  if (/EJEMPLO|Inventad/i.test(JSON.stringify(T.titular))) out.push('faltan tus datos en «titular»');
  if (/\.invalid$/.test(T.contacto.correo) || /\.invalid$/.test(T.contacto.avisos)) out.push('faltan tus correos en «contacto»');
  return out;
}
if (require.main === module) {
  const p = problemas();
  if (p.length) { console.error('NO SE PUBLICA:\n- ' + p.join('\n- ')); process.exit(1); }
  console.log('Comprobado: se puede publicar');
}
module.exports = { problemas };
