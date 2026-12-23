// Pago de mentira para ensayar sin Stripe: no se cobra nada. Solo funciona si la tienda está en modo «ficticio»
// (sin clave de Stripe). El precio se calcula aquí, igual que con el pago de verdad, y el pedido queda como PRUEBA.
//   POST /api/pago-ficticio {cp, items, vale, nombre, correo, telefono, calle, ciudad, simular}
const crypto = require('crypto');
const { T, cuenta, revisaCP, limpiaCP, vale } = require('./_cuentas.js');
const { modo } = require('./_modo.js');
const { empaqueta } = require('./pagar.js');
const { registra } = require('./pagado.js');

module.exports = async function (req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  const fin = (codigo, obj) => { res.statusCode = codigo; res.end(JSON.stringify(obj)); };
  if (req.method !== 'POST') return fin(405, {});
  if (modo() !== 'ficticio') return fin(404, { error: 'no' });
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (_) { b = null; } }
  b = b || {};
  const c = cuenta(b.items, b.cp);
  if (!c || c.demasiado) return fin(400, { error: c ? 'demasiado' : 'vacia' });
  const malCP = revisaCP(b.cp);
  if (malCP) return fin(400, { error: malCP });
  const d = vale(b.vale, c);
  if (b.simular) return fin(200, { lineas: c.lineas, subtotal: c.subtotal - c.descuento, envio: c.envio, vale: d, total: c.total - d });
  const t = (x, n = 120) => String(x || '').trim().slice(0, n);
  if (!t(b.nombre) || !/^\S+@\S+\.\S+$/.test(t(b.correo))) return fin(400, { error: 'datos' });
  const id = crypto.randomBytes(12).toString('hex'), cp = limpiaCP(b.cp);
  const s = {
    id: 'cs_ficticio_' + id, payment_intent: 'pi_ficticio_' + id, livemode: false, payment_status: 'paid',
    amount_subtotal: c.subtotal - c.descuento, amount_total: c.total - d, total_details: { amount_discount: d, amount_shipping: c.envio },
    customer_details: { name: t(b.nombre), email: t(b.correo), phone: t(b.telefono, 30) },
    shipping_details: { name: t(b.nombre), address: { line1: t(b.calle), city: t(b.ciudad), postal_code: cp, country: 'ES' } },
    metadata: Object.assign({ tienda: T.id, cp }, empaqueta(c.lineas)),
  };
  try { await registra(s, module.exports.opciones); }
  catch (e) { console.error(e.message); return fin(503, { error: 'base' }); }
  fin(200, { url: '/gracias?pedido=' + s.id });
};
module.exports.opciones = null;
