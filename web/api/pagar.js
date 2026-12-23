// Recibe lo que el cliente lleva y abre un único pago en la página de Stripe.
//   GET  /api/pagar  → {"cesta": "todos" | "oculta" | "prueba" | "ficticio" | false}
//   POST /api/pagar  {"cp":"28001","items":[{"r":"vela-limon","q":2}]}  → {"url":"https://checkout.stripe.com/…"}
// El navegador solo manda qué producto, cuántos y el código postal. El precio lo pone el servidor desde config.js.
const { T, cuenta, revisaCP, limpiaCP } = require('./_cuentas.js');
const { modo, clave, origen } = require('./_modo.js');
const { forma, stripeApi } = require('./_stripe.js');

// La cesta viaja en la metadata del pago para que /api/pagado la relea: «id*cantidad*gratis», en trozos de 480
// (Stripe admite 500 por valor).
function empaqueta(lineas) {
  const texto = lineas.map((l) => l.r + '*' + l.q + '*' + l.g).join(',');
  const meta = {};
  for (let i = 0, n = 1; i < texto.length; i += 480, n++) meta['cesta' + n] = texto.slice(i, i + 480);
  return meta;
}
function desempaqueta(meta) {
  const texto = Object.keys(meta || {}).filter((k) => /^cesta\d+$/.test(k))
    .sort((a, b) => Number(a.slice(5)) - Number(b.slice(5))).map((k) => meta[k]).join('');
  return texto ? texto.split(',').map((t) => { const [r, q, g] = t.split('*'); return { r, q: Number(q), g: Number(g) || 0 }; }) : [];
}

function sesion(c, web, cp) {
  cp = limpiaCP(cp);
  const items = [];
  for (const l of c.lineas) {
    const p = T.productos.find((x) => x.id === l.r);
    const fotos = [web + '/' + p.foto];
    if (l.q - l.g > 0) items.push({ quantity: l.q - l.g, price_data: { currency: 'eur', unit_amount: l.c, product_data: { name: l.n, images: fotos } } });
    if (l.g > 0) items.push({ quantity: l.g, price_data: { currency: 'eur', unit_amount: 0, product_data: { name: l.n + ' · gratis', images: fotos } } });
  }
  const s = {
    mode: 'payment',
    locale: 'es',
    success_url: web + '/gracias?pedido={CHECKOUT_SESSION_ID}',
    cancel_url: web + '/?cesta=abrir',
    line_items: items,
    allow_promotion_codes: !!T.vale && c.unidades >= T.vale.desdeUnidades,
    shipping_address_collection: { allowed_countries: ['ES'] },
    phone_number_collection: { enabled: true },
    custom_text: { submit: { message: 'Al pagar aceptas las [condiciones de compra](' + web + '/condiciones). ' + T.devoluciones.corto } },
    shipping_options: [{ shipping_rate_data: { type: 'fixed_amount', display_name: c.envio ? 'Envío' : 'Envío gratis', fixed_amount: { amount: c.envio, currency: 'eur' } } }],
    metadata: Object.assign({ tienda: T.id, cp }, empaqueta(c.lineas)),
    payment_intent_data: { metadata: { tienda: T.id } },
  };
  if (T.envio.fuera.length) s.custom_text.shipping_address = { message: T.envio.frase + ' ' + T.envio.detalle };
  return s;
}

module.exports = async function (req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') { res.statusCode = 405; return res.end(); }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  const fin = (codigo, obj) => { res.statusCode = codigo; res.end(JSON.stringify(obj)); };
  const m = modo();
  if (req.method === 'GET') return fin(200, { cesta: m });
  if (!m) return fin(503, { error: 'sin-cesta' });
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (_) { b = null; } }
  const c = cuenta(b && b.items, b && b.cp);
  if (!c) return fin(400, { error: 'vacia' });
  if (c.demasiado) return fin(400, { error: 'demasiado' });
  const malCP = revisaCP(b.cp);
  if (malCP) return fin(400, { error: malCP });
  if (m === 'ficticio') return fin(200, { url: '/pago-ficticio' });
  try {
    const s = await stripeApi('POST', 'checkout/sessions', sesion(c, origen(req), b.cp), { clave: clave() });
    fin(200, { url: s.url });
  } catch (e) {
    console.error(e.message);
    fin(502, { error: 'stripe' });
  }
};
Object.assign(module.exports, { sesion, empaqueta, desempaqueta, forma });
