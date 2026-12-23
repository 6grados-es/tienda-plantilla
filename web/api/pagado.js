// Aviso de Stripe (webhook) cuando alguien termina de pagar.
//   POST /api/pagado   (lo llama Stripe, firmado con STRIPE_WEBHOOK_SECRET)
// Comprueba la firma con el cuerpo tal cual llega, relee la cesta del pago, pone el precio desde config.js, guarda el
// pedido y prepara su correo con el albarán en PDF (una sola vez aunque Stripe repita el aviso).
// charge.refunded: un reembolso hecho desde el panel o desde Stripe se apunta en el pedido.
// Respuestas: 200 guardado o repetido, 400 firma mala, 503 falla la base (Stripe lo reintenta).
// No escribe en el registro nada del cliente.
const crypto = require('crypto');
const { T, PRODUCTOS } = require('./_cuentas.js');
const { env } = require('./_modo.js');
const { desempaqueta } = require('./pagar.js');
const { rpc, stripeApi, mandaAlbaran } = require('./_base.js');

const TOLERANCIA = 300; // segundos: un aviso firmado hace más de 5 minutos no vale

async function crudo(req) {
  if (Buffer.isBuffer(req.rawBody)) return req.rawBody;
  const trozos = [];
  for await (const t of req) trozos.push(typeof t === 'string' ? Buffer.from(t) : t);
  if (trozos.length) return Buffer.concat(trozos);
  if (Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') return Buffer.from(req.body);
  return null; // ya leído: no se puede comprobar la firma
}

function firmaBuena(cuerpo, cabecera, secreto, ahora) {
  if (!cuerpo || !cabecera || !secreto) return false;
  const partes = String(cabecera).split(',').map((x) => x.split('='));
  const t = Number((partes.find((p) => p[0] === 't') || [])[1]);
  const v1 = partes.filter((p) => p[0] === 'v1').map((p) => p[1]);
  if (!t || !v1.length) return false;
  if (Math.abs((ahora || Math.floor(Date.now() / 1000)) - t) > TOLERANCIA) return false;
  const esperada = crypto.createHmac('sha256', secreto).update(t + '.' + cuerpo.toString('utf8')).digest();
  return v1.some((f) => { const b = Buffer.from(f, 'hex'); return b.length === esperada.length && crypto.timingSafeEqual(b, esperada); });
}

const euros = (c) => Math.round(c) / 100;

// Lo que se guarda: todo sale del pago de Stripe y de config.js, nada del navegador.
function pedido(s) {
  const cli = s.customer_details || {};
  const envio = (s.collected_information && s.collected_information.shipping_details) || s.shipping_details || {};
  const td = s.total_details || {};
  const lineas = desempaqueta(s.metadata).filter((l) => l.r && l.q >= 1).map((l) => {
    const p = PRODUCTOS.get(l.r);
    // algo pagado que ya no está en config.js no se pierde: va a 0 € y el panel avisa
    if (!p) return { referencia: l.r, nombre: l.r, cantidad: l.q, gratis: 0, precio: 0 };
    return { referencia: l.r, nombre: p.nombre, cantidad: l.q, gratis: Math.min(l.g, l.q), precio: Number(p.precio) };
  });
  return {
    sesion: s.id,
    payment_intent: typeof s.payment_intent === 'string' ? s.payment_intent : (s.payment_intent && s.payment_intent.id) || '',
    prueba: s.livemode !== true,
    nombre: envio.name || cli.name || '',
    correo: (cli.email || '').toLowerCase(),
    telefono: cli.phone || '',
    // cp_cesta: el código postal con el que se cobró el envío, para ver si la dirección final es de otra zona
    direccion: Object.assign({}, envio.address || cli.address || {}, s.metadata && s.metadata.cp ? { cp_cesta: String(s.metadata.cp) } : {}),
    subtotal: euros(s.amount_subtotal || 0),
    descuento: euros(td.amount_discount || 0),
    envio: euros(td.amount_shipping || 0),
    total: euros(s.amount_total || 0),
    lineas,
  };
}

// Guarda el pedido y prepara su correo. Lo usan este aviso y el pago de mentira.
async function registra(s, opciones) {
  const r = await rpc('pedido_guardar', { p: pedido(s) }, (opciones || {}).traer);
  console.log('pedido', s.livemode ? 'real' : 'prueba', r && r.repetido ? 'repetido' : 'guardado');
  // un fallo del correo no tumba el pedido: queda apuntado y se reintenta desde el panel
  try {
    const a = await mandaAlbaran(s.id, null, false, opciones);
    console.log('albarán', a.nada ? 'ya estaba' : a.error ? 'con fallo: ' + a.error : 'hecho');
  } catch (e) { console.error('albarán', e.message); }
  return r;
}

// «vela-limon*1» (lo que pone el panel en la metadata del reembolso) -> [{referencia, cantidad}]
function lineasDevueltas(t) {
  return String(t || '').split(',').map((x) => x.split('*')).filter((x) => x[0] && Number(x[1]) > 0)
    .map((x) => ({ referencia: x[0], cantidad: Math.floor(Number(x[1])) }));
}

async function devoluciones(ch, opciones) {
  opciones = opciones || {};
  const pi = typeof ch.payment_intent === 'string' ? ch.payment_intent : ch.payment_intent && ch.payment_intent.id;
  if (!pi) return 0;
  const lista = await stripeApi('GET', 'refunds', { payment_intent: pi, limit: 100 }, opciones);
  let n = 0;
  for (const r of lista.data || []) {
    if (r.status !== 'succeeded' && r.status !== 'pending') continue;
    const m = r.metadata || {};
    await rpc('pedido_devolucion', { p: { payment_intent: pi, refund: r.id, importe: r.amount / 100,
      motivo: m.motivo || (r.reason ? 'Stripe: ' + r.reason : 'Devuelto desde Stripe'), lineas: lineasDevueltas(m.lineas) } }, opciones.traer);
    n++;
  }
  return n;
}

module.exports = async function (req, res) {
  if (req.method !== 'POST') { res.statusCode = 405; return res.end(); }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  const fin = (codigo, obj) => { res.statusCode = codigo; res.end(JSON.stringify(obj)); };
  let cuerpo;
  try { cuerpo = await crudo(req); } catch (_) { cuerpo = null; }
  // env() recorta los espacios: un salto de línea al pegar el secreto tumbaba la firma (se cobraba y el pedido no se guardaba)
  if (!firmaBuena(cuerpo, req.headers['stripe-signature'], env('STRIPE_WEBHOOK_SECRET'))) return fin(400, { error: 'firma' });
  let ev;
  try { ev = JSON.parse(cuerpo.toString('utf8')); } catch (_) { return fin(400, { error: 'cuerpo' }); }
  const s = (ev.data && ev.data.object) || {};
  if (ev.type === 'charge.refunded') {
    try { console.log('devoluciones', await devoluciones(s, module.exports.opciones)); return fin(200, { ok: true }); }
    catch (e) { console.error(e.message); return fin(503, { error: 'devolucion' }); }
  }
  if (ev.type !== 'checkout.session.completed' && ev.type !== 'checkout.session.async_payment_succeeded') return fin(200, { ignorado: ev.type });
  // un pago de otra cosa de la misma cuenta de Stripe no es de esta tienda
  if (!s.metadata || s.metadata.tienda !== T.id || !s.metadata.cesta1) return fin(200, { ignorado: 'ajeno' });
  // no_payment_required: un vale lo ha dejado en 0 €; el pedido existe igual
  if (s.payment_status !== 'paid' && s.payment_status !== 'no_payment_required') return fin(200, { ignorado: 'sin-pagar' });
  try { await registra(s, module.exports.opciones); }
  catch (e) { console.error(e.message); return fin(503, { error: 'base' }); }
  return fin(200, { ok: true });
};
// la firma se comprueba con el cuerpo crudo: que Vercel no lo convierta antes
module.exports.config = { api: { bodyParser: false }, maxDuration: 30 };
Object.assign(module.exports, { firmaBuena, pedido, registra, devoluciones, lineasDevueltas });
module.exports.opciones = null; // las pruebas ponen aquí {traer, envio}
