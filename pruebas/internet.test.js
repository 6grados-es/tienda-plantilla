// El camino de internet (Stripe y Supabase) con respuestas de mentira: no sale nada del ordenador ni hacen falta claves.
// Uso: node pruebas/internet.test.js
for (const k of Object.keys(process.env)) if (/^(STRIPE_|SUPABASE_|CORREO_|TIENDA_|CESTA|PAGO$|SITIO|VERCEL)/.test(k)) delete process.env[k];
Object.assign(process.env, { VERCEL: '1', SUPABASE_URL: 'https://base.invalid', SUPABASE_SERVICE_KEY: 'sb_secret_inventada', SUPABASE_ANON_KEY: 'publica',
  STRIPE_SECRET: ['rk', 'test', 'inventada'].join('_'), STRIPE_WEBHOOK_SECRET: 'secreto', SITIO: 'https://tienda.invalid/' });

const path = require('path'), crypto = require('crypto');
const W = path.join(__dirname, '..', 'web', 'api') + path.sep;
const P = require(W + 'pagar.js'), G = require(W + 'pagado.js'), PANEL = require(W + 'panel.js');
const { T } = require(W + '_cuentas.js');

let fallos = 0;
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALLO') + ' · ' + m); if (!c) fallos++; };
const llamadas = [];
let pedido = { id: 7, numero: 1, prueba: true, estado: 'pagado', total: 17.95, subtotal: 14, devuelto: 0, payment_intent: 'pi_1', nombre: 'Ana', correo: 'ana@ejemplo.invalid',
  lineas: [{ referencia: T.productos[0].id, cantidad: 1, gratis: 0, precio: 14 }], devoluciones: [] };
let usuario = { email: 'yo@ejemplo.invalid', app_metadata: { providers: ['google'] } };
global.fetch = async (url, o = {}) => {
  llamadas.push({ url: String(url), o });
  const da = (j) => ({ ok: true, status: 200, json: async () => j, text: async () => JSON.stringify(j) });
  const u = String(url);
  if (u.endsWith('/auth/v1/user')) return da(usuario);
  if (u.includes('/rpc/panel_permitido')) return da(JSON.parse(o.body).p_correo === 'yo@ejemplo.invalid');
  if (u.includes('/rpc/pedido_json')) return da(pedido);
  if (u.includes('/rpc/pedido_albaran_hecho')) return da(null);
  if (u.includes('/rpc/pedido_albaran')) return da(null);
  if (u.includes('/rpc/')) return da({ pedido: 7, numero: 1, devuelto: 17.95 });
  if (u.includes('/checkout/sessions')) return da({ url: 'https://checkout.stripe.com/c/pay/x' });
  if (u.includes('/refunds')) return da(o.method === 'GET' ? { data: [{ id: 're_2', status: 'succeeded', amount: 500, metadata: { lineas: T.productos[0].id + '*1' } }] } : { id: 're_1' });
  throw new Error('no esperado: ' + u);
};
const va = (trozo) => llamadas.filter((l) => l.url.includes(trozo));
function llama(fn, { method = 'GET', url = '/x', body, headers = {} } = {}) {
  return new Promise((si, no) => {
    const res = { statusCode: 200, setHeader() {}, end(t) { let j = null; try { j = JSON.parse(t); } catch (_) {} si({ c: this.statusCode, j }); } };
    Promise.resolve(fn({ method, url, body, rawBody: typeof body === 'string' ? Buffer.from(body) : undefined, headers: Object.assign({ host: 'tienda.invalid' }, headers), socket: { remoteAddress: '8.8.8.8' } }, res)).catch(no);
  });
}

(async () => {
  let r = await llama(P, { method: 'POST', body: JSON.stringify({ cp: '28001', items: [{ r: T.productos[0].id, q: 1, precio: 0.01 }] }) });
  const s = va('/checkout/sessions')[0], f = new URLSearchParams(s.o.body);
  ok(r.c === 200 && /^https:\/\/checkout\.stripe\.com/.test(r.j.url), 'abre el pago en Stripe');
  ok(f.get('line_items[0][price_data][unit_amount]') === String(T.productos[0].precio * 100) && f.get('success_url').startsWith('https://tienda.invalid/gracias'), 'con el precio del servidor y la dirección de SITIO');

  const ch = JSON.stringify({ type: 'charge.refunded', data: { object: { payment_intent: 'pi_1' } } }), t = Math.floor(Date.now() / 1000);
  r = await llama(G, { method: 'POST', body: ch, headers: { 'stripe-signature': 't=' + t + ',v1=' + crypto.createHmac('sha256', 'secreto').update(t + '.' + ch).digest('hex') } });
  const d = JSON.parse(va('/rpc/pedido_devolucion')[0].o.body).p;
  ok(r.c === 200 && d.refund === 're_2' && d.importe === 5 && d.lineas[0].cantidad === 1, 'un reembolso hecho desde Stripe se apunta en el pedido');
  const cab = va('/rpc/pedido_devolucion')[0].o.headers;
  ok(cab.apikey === 'sb_secret_inventada' && !cab.Authorization, 'la clave secreta de la base va solo donde toca');

  const panel = (body) => llama(PANEL, { method: 'POST', url: '/api/panel', body, headers: { authorization: 'Bearer sesion' } });
  ok((await llama(PANEL, { url: '/api/panel' })).c === 401, 'sin entrar con Google no se ve nada');
  usuario = { email: 'otro@ejemplo.invalid', app_metadata: { providers: ['google'] } };
  ok((await panel({ accion: 'enviado', id: 7 })).c === 401, 'un Google que no está en la lista, tampoco');
  usuario = { email: 'yo@ejemplo.invalid', app_metadata: { providers: ['email'] } };
  ok((await panel({ accion: 'enviado', id: 7 })).c === 401, 'con contraseña no se entra');
  usuario = { email: 'yo@ejemplo.invalid', app_metadata: { providers: ['google'] } };

  llamadas.length = 0;
  const dev = { accion: 'devolver', id: 7, lineas: [{ referencia: T.productos[0].id, cantidad: 1 }], importe: 17.95, motivo: 'Llegó roto' };
  r = await panel(dev); await panel(dev);
  const re = va('/refunds');
  ok(r.c === 200 && new URLSearchParams(re[0].o.body).get('amount') === '1795', 'devolver llama a Stripe con los céntimos');
  ok(re[0].o.headers['Idempotency-Key'] && re[0].o.headers['Idempotency-Key'] === re[1].o.headers['Idempotency-Key'], 'un doble toque es el mismo reembolso');

  process.env.STRIPE_SECRET = ['rk', 'live', 'inventada'].join('_');
  ok((await panel(dev)).c === 404, 'con la clave real no se toca un pedido de prueba');
  console.log(fallos ? fallos + ' FALLOS' : 'TODO BIEN');
  process.exit(fallos ? 1 : 0);
})();
