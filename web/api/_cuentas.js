// Las cuentas de la cesta: precios, promoción, envío y zona. Todo sale de config.js, nunca del navegador.
const T = require('../config.js');
const MAX_UNIDADES = 40;
const cent = (euros) => Math.round(Number(euros) * 100);
const PRODUCTOS = new Map(T.productos.map((p) => [p.id, p]));

const limpiaCP = (cp) => String(cp == null ? '' : cp).replace(/\s/g, '');
// null: se envía. «cp»: no es un código postal de España. «zona»: lo es, pero ahí no se envía.
function revisaCP(cp) {
  const t = limpiaCP(cp);
  if (!/^(0[1-9]|[1-4]\d|5[0-2])\d{3}$/.test(t)) return 'cp';
  return T.envio.fuera.includes(t.slice(0, 2)) ? 'zona' : null;
}
function tarifa(cp) {
  const z = T.envio.tarifas.find((x) => x.cp === limpiaCP(cp).slice(0, 2));
  return cent(z ? z.euros : T.envio.resto);
}
// Lo que cuesta un montón de precios (en céntimos) con la promoción: en cada grupo, los más baratos gratis.
function regaladas(n) {
  const p = T.promo;
  return p && p.lleva > p.paga && p.paga > 0 ? Math.floor(n / p.lleva) * (p.lleva - p.paga) : 0;
}

function cuenta(items, cp) {
  const cant = new Map();
  for (const it of Array.isArray(items) ? items : []) {
    const r = String((it && it.r) || ''), q = Math.floor(Number(it && it.q));
    if (PRODUCTOS.has(r) && q >= 1) cant.set(r, (cant.get(r) || 0) + Math.min(q, MAX_UNIDADES + 1));
  }
  const unidades = [];
  for (const [r, q] of cant) for (let i = 0; i < q; i++) unidades.push({ r, c: cent(PRODUCTOS.get(r).precio) });
  if (!unidades.length) return null;
  if (unidades.length > MAX_UNIDADES) return { demasiado: true };
  unidades.sort((a, b) => a.c - b.c || (a.r < b.r ? -1 : a.r > b.r ? 1 : 0));
  const gratis = regaladas(unidades.length), libres = {};
  unidades.slice(0, gratis).forEach((u) => { libres[u.r] = (libres[u.r] || 0) + 1; });
  const subtotal = unidades.reduce((s, u) => s + u.c, 0);
  const descuento = unidades.slice(0, gratis).reduce((s, u) => s + u.c, 0);
  const desde = cent(T.envio.gratisDesde || 0);
  const envio = desde && subtotal - descuento >= desde ? 0 : tarifa(cp);
  const lineas = [...cant].map(([r, q]) => ({ r, n: PRODUCTOS.get(r).nombre, c: cent(PRODUCTOS.get(r).precio), q, g: libres[r] || 0 }));
  return { lineas, unidades: unidades.length, gratis, subtotal, descuento, envio, total: subtotal - descuento + envio };
}

// El vale en céntimos para esta cesta (0 si no vale). Con Stripe real lo aplica Stripe; esto es para el pago de mentira.
function vale(codigo, c) {
  const v = T.vale;
  if (!v || String(codigo || '').trim().toUpperCase() !== v.codigo.toUpperCase() || c.unidades < v.desdeUnidades) return 0;
  return Math.min(cent(v.euros), c.subtotal - c.descuento);
}

module.exports = { T, PRODUCTOS, MAX_UNIDADES, cent, limpiaCP, revisaCP, tarifa, regaladas, cuenta, vale };
