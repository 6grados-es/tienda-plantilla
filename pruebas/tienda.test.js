// Pruebas de la tienda, sin claves reales ni llamadas a Stripe.  Uso: node pruebas/tienda.test.js  (desde la carpeta de la tienda)
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const datos = fs.mkdtempSync(path.join(os.tmpdir(), 'tienda-'));
for (const k of Object.keys(process.env)) if (/^(STRIPE_|SUPABASE_|CORREO_|CESTA|PAGO$|SITIO|VERCEL)/.test(k)) delete process.env[k];
process.env.TIENDA_LOCAL = '1';
process.env.TIENDA_DATOS = datos;

const W = path.join(__dirname, '..', 'web', 'api') + path.sep;
const { T, cuenta, revisaCP, vale } = require(W + '_cuentas.js');
const P = require(W + 'pagar.js'), G = require(W + 'pagado.js'), PANEL = require(W + 'panel.js'), FICTICIO = require(W + 'pago-ficticio.js');
const { modo } = require(W + '_modo.js');
const { rpc } = require(W + '_base.js');
const { problemas } = require(W + '_comprobar.js');

let fallos = 0;
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALLO') + ' · ' + m); if (!c) fallos++; };
function llama(fn, { method = 'GET', url = '/x', body, headers = {}, ip = '127.0.0.1' } = {}) {
  return new Promise((si, no) => {
    const res = { statusCode: 200, setHeader() {}, end(t) { let j = null; try { j = JSON.parse(t); } catch (_) {} si({ c: this.statusCode, j }); } };
    Promise.resolve(fn({ method, url, body, rawBody: typeof body === 'string' ? Buffer.from(body) : undefined, headers: Object.assign({ host: 'localhost:4321' }, headers), socket: { remoteAddress: ip } }, res)).catch(no);
  });
}
const [a, b] = T.productos.map((p) => p.id), precio = (id) => Math.round(T.productos.find((p) => p.id === id).precio * 100);

(async () => {
  // cuentas
  let c = cuenta([{ r: a, q: 1, c: 1, precio: 0 }], '28001');
  ok(c.subtotal === precio(a) && c.total === precio(a) + 395, 'el precio sale de config.js, no de lo que mande el navegador');
  c = cuenta([{ r: a, q: 4 }], '41001');
  ok(c.gratis === 1 && c.descuento === precio(a) && c.envio === 550, '4×3 y envío al resto');
  ok(cuenta([{ r: a, q: 8 }], '28001').envio === 0, 'envío gratis desde el mínimo');
  ok(cuenta([{ r: 'no-existe', q: 1 }], '28001') === null && cuenta([{ r: '__proto__', q: 1 }], '28001') === null, 'un producto inventado no entra');
  ok(revisaCP('28001') === null && revisaCP('35001') === 'zona' && revisaCP('99') === 'cp', 'zona y código postal');
  ok(vale('hola5', cuenta([{ r: a, q: 2 }], '28001')) === 500 && vale('hola5', cuenta([{ r: a, q: 1 }], '28001')) === 0, 'vale desde 2 cosas');

  // modos
  ok(modo() === 'ficticio', 'sin clave de Stripe, en tu ordenador: pago de mentira');
  process.env.VERCEL = '1'; ok(modo() === false, 'en internet sin nada puesto: no se vende'); delete process.env.VERCEL;
  process.env.STRIPE_SECRET = 'clave_live_no_vale'; ok(modo() === false, 'una clave rara no abre nada');
  process.env.STRIPE_SECRET = ['rk', 'live', 'inventada'].join('_'); process.env.STRIPE_WEBHOOK_SECRET = 'x';
  ok(modo() === 'oculta', 'clave real sin CESTA=abierta: oculta');
  ok(problemas().length > 0, 'con clave real y la tienda de ejemplo, no se publica');
  let r = await llama(FICTICIO, { method: 'POST', body: JSON.stringify({ items: [{ r: a, q: 1 }], cp: '28001', nombre: 'A', correo: 'a@b.invalid' }) });
  ok(r.c === 404, 'con clave de Stripe no existe el pago de mentira');
  delete process.env.STRIPE_SECRET; delete process.env.STRIPE_WEBHOOK_SECRET;

  // lo que se le manda a Stripe
  const s = P.sesion(cuenta([{ r: a, q: 4 }, { r: b, q: 1 }], '28001'), 'https://x', '28001');
  ok(s.line_items.reduce((t, l) => t + l.quantity * l.price_data.unit_amount, 0) === cuenta([{ r: a, q: 4 }, { r: b, q: 1 }], '28001').subtotal - cuenta([{ r: a, q: 4 }, { r: b, q: 1 }], '28001').descuento, 'las líneas de Stripe suman lo mismo que la cesta');
  ok(JSON.stringify(P.desempaqueta(s.metadata).map((l) => [l.r, l.q])) === JSON.stringify([[a, 4], [b, 1]]), 'la cesta vuelve entera del pago');

  // aviso de Stripe: firma, con un salto de línea pegado al secreto
  const secreto = 'secreto-de-prueba';
  process.env.STRIPE_WEBHOOK_SECRET = secreto + '\n';
  const firma = (cuerpo, k = secreto, t = Math.floor(Date.now() / 1000)) => ({ 'stripe-signature': 't=' + t + ',v1=' + crypto.createHmac('sha256', k).update(t + '.' + cuerpo).digest('hex') });
  const evento = JSON.stringify({ type: 'checkout.session.completed', data: { object: { id: 'cs_test_1', livemode: false, payment_status: 'paid', payment_intent: 'pi_1', amount_subtotal: 1400, amount_total: 1795, total_details: { amount_shipping: 395 }, customer_details: { name: 'Ana Ejemplo', email: 'ana@ejemplo.invalid', phone: '+34000000000' }, shipping_details: { name: 'Ana Ejemplo', address: { line1: 'Calle 1', postal_code: '28001', city: 'Madrid' } }, metadata: { tienda: T.id, cp: '28001', cesta1: a + '*1*0' } } } });
  const pide = (h, cuerpo = evento) => llama(G, { method: 'POST', body: cuerpo, headers: h });
  ok((await pide(firma(evento, 'otro'))).c === 400, 'firma mala: 400');
  ok((await pide(firma(evento, secreto, 1))).c === 400, 'firma vieja: 400');
  ok((await pide(firma(evento))).c === 200, 'firma buena aunque el secreto lleve un salto de línea');
  ok((await pide(firma(evento))).c === 200, 'el mismo aviso repetido: 200');
  let p = await rpc('panel_datos', { p_prueba: true });
  ok(p.pedidos.length === 1 && p.pedidos[0].numero === 1 && p.pedidos[0].total === 17.95, 'un solo pedido de prueba, P-1, 17,95 €');
  ok((await rpc('panel_datos', { p_prueba: false })).pedidos.length === 0, 'un pedido de prueba no sale entre los reales');
  ok(!!p.pedidos[0].albaran_enviado, 'el correo del pedido quedó escrito');
  const borradores = fs.readdirSync(path.join(datos, 'correos'));
  ok(borradores.filter((f) => f.endsWith('.pdf')).length === 1, 'un solo albarán en PDF');
  ok(/BORRADOR, no enviado · Para: pedidos@/.test(fs.readFileSync(path.join(datos, 'correos', borradores.find((f) => f.endsWith('.html'))), 'utf8')), 'en prueba no va al cliente');
  const ajeno = evento.replace(T.id, 'otra-tienda').replace('cs_test_1', 'cs_test_2');
  ok((await pide(firma(ajeno), ajeno)).j.ignorado === 'ajeno', 'un pago de otra cosa de tu Stripe se ignora');

  // en internet sin api/_envio.js: el pedido se guarda y queda «sin-envio»
  const correo = require(W + '_correo.js');
  if (!fs.existsSync(W + '_envio.js')) {
    delete process.env.TIENDA_LOCAL;
    let e = ''; try { correo.transporte({}); } catch (x) { e = x.message; }
    ok(e === 'sin-envio', 'en internet sin envío conectado: se apunta, no se finge');
    process.env.TIENDA_LOCAL = '1';
  }
  delete process.env.STRIPE_WEBHOOK_SECRET;

  // pago de mentira: el precio lo pone el servidor
  r = await llama(FICTICIO, { method: 'POST', body: JSON.stringify({ items: [{ r: a, q: 2, precio: 0.01 }], cp: '28001', vale: 'HOLA5', nombre: 'Eva Ejemplo', correo: 'eva@ejemplo.invalid', total: 1 }) });
  ok(r.c === 200 && /gracias\?pedido=cs_ficticio_/.test(r.j.url), 'pago de mentira hecho');
  p = await rpc('panel_datos', { p_prueba: true });
  const pedido = p.pedidos[0];
  ok(pedido.total === (precio(a) * 2 + 395 - 500) / 100 && pedido.descuento === 5, 'total del servidor, con vale: ' + pedido.total);

  // panel
  r = await llama(PANEL, { url: '/api/panel' });
  ok(r.c === 200 && r.j.datos.pedidos.length === 2, 'en tu ordenador se entra al panel');
  ok((await llama(PANEL, { url: '/api/panel', ip: '192.168.1.5' })).c === 401, 'desde otro aparato, no');
  ok((await llama(PANEL, { url: '/api/panel', headers: { host: 'malo.invalid' } })).c === 401, 'con otra dirección, no');
  process.env.VERCEL = '1';
  ok((await llama(PANEL, { url: '/api/panel' })).c !== 200, 'en internet no se entra sin Google');
  delete process.env.VERCEL;
  const post = (body) => llama(PANEL, { method: 'POST', url: '/api/panel', body });
  ok((await post({ accion: 'stock', referencia: a, unidades: 10 })).c === 200, 'stock puesto');
  ok((await post({ accion: 'enviado', id: pedido.id })).j.aviso === 'enviado', 'marcado enviado, con su correo');
  ok((await post({ accion: 'enviado', id: pedido.id })).c === 409, 'no se marca dos veces');
  r = await post({ accion: 'devolver', id: pedido.id, lineas: [{ referencia: a, cantidad: 1 }], simular: true });
  ok(r.j.propuesta > 0 && r.j.propuesta <= r.j.max, 'propone cuánto devolver: ' + r.j.propuesta);
  ok((await post({ accion: 'devolver', id: pedido.id, lineas: [], importe: 999, motivo: 'x' })).c === 400, 'no se devuelve más de lo cobrado');
  r = await post({ accion: 'devolver', id: pedido.id, lineas: [{ referencia: a, cantidad: 2 }], importe: pedido.total, motivo: 'Llegó roto' });
  ok(r.c === 200 && r.j.devuelto === pedido.total, 'devuelto entero (de mentira)');
  ok(fs.readdirSync(path.join(datos, 'correos')).length >= 5, 'correos de pedido, envío y devolución escritos');

  fs.rmSync(datos, { recursive: true, force: true });
  console.log(fallos ? fallos + ' FALLOS' : 'TODO BIEN');
  process.exit(fallos ? 1 : 0);
})();
