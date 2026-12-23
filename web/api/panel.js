// El panel de pedidos (/panel). Solo se entra con Google, y solo los correos de la tabla panel_permitidos.
// En tu ordenador (servidor-local.js) se entra sin Google, para ensayar.
//   GET  /api/panel?estado   → {conectado, modo, local, google:{url,clave}|null}
//   GET  /api/panel          → {modo, datos}: pedidos (con avisos), stock y clientes
//   POST /api/panel {accion:'enviado'|'albaran', id}
//   POST /api/panel {accion:'devolver', id, lineas, importe, motivo, simular}
//   POST /api/panel {accion:'stock', referencia, unidades}       → unidades null = sin controlar
// La clave secreta de la base se salta sus reglas: por eso el permiso se comprueba aquí, en cada llamada.
// Con la tienda en prueba o en pago ficticio solo se ven pedidos de prueba; en real, solo reales.
const crypto = require('crypto');
const { PRODUCTOS, regaladas } = require('./_cuentas.js');
const { env, modo, esPrueba, enMiOrdenador, hayBase } = require('./_modo.js');
const { avisos } = require('./_avisos.js');
const { rpc, stripeApi, mandaAlbaran, modCorreo, conTiempo, SUPABASE } = require('./_base.js');

// Entrada sin Google: solo en tu ordenador, pidiendo desde tu ordenador y con la dirección localhost.
function deAqui(req) {
  const de = (req.socket && req.socket.remoteAddress) || '';
  return enMiOrdenador() && /^(127\.0\.0\.1|::1|::ffff:127\.0\.0\.1)$/.test(de) && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(String(req.headers.host || ''));
}

async function quien(req, opciones = {}) {
  if (deAqui(req)) return 'ensayo@localhost';
  const t = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!t || t.length > 4000) return null;
  const k = env('SUPABASE_SERVICE_KEY');
  const r = await (opciones.traer || fetch)(SUPABASE + '/auth/v1/user', { headers: { apikey: k, Authorization: 'Bearer ' + t } });
  if (!r.ok) return null;
  const u = await r.json();
  const correo = String(u.email || '').toLowerCase();
  const google = ((u.app_metadata && u.app_metadata.providers) || [u.app_metadata && u.app_metadata.provider]).includes('google');
  if (!correo || !google) return null;
  return (await rpc('panel_permitido', { p_correo: correo }, opciones.traer)) === true ? correo : null;
}

// Lo que cuesta un montón de unidades con la promoción, en céntimos.
function coste(unidades) {
  const u = unidades.slice().sort((a, b) => a - b);
  return u.slice(regaladas(u.length)).reduce((s, c) => s + c, 0);
}

// Cuánto se puede devolver y cuánto se propone para unas líneas. Propuesta: lo que pagó por los productos menos lo
// que costarían los que se queda (con la promoción) y menos lo ya devuelto. Se puede cambiar; nunca pasa del máximo.
function calcula(p, pide) {
  const ya = {};
  for (const d of p.devoluciones || []) for (const l of d.lineas || []) ya[l.referencia] = (ya[l.referencia] || 0) + Number(l.cantidad);
  const compradas = {};
  for (const l of p.lineas || []) compradas[l.referencia] = (compradas[l.referencia] || 0) + Number(l.cantidad);
  const disponible = {};
  for (const r of Object.keys(compradas)) disponible[r] = compradas[r] - (ya[r] || 0);
  const vuelve = {};
  for (const l of pide || []) {
    const n = Math.floor(Number(l.cantidad));
    if (!(n > 0)) continue;
    vuelve[l.referencia] = (vuelve[l.referencia] || 0) + n;
  }
  for (const r of Object.keys(vuelve)) if (!(r in disponible) || vuelve[r] > disponible[r]) return { error: 'lineas' };
  const precio = Object.fromEntries((p.lineas || []).map((l) => [l.referencia, Math.round(Number(l.precio) * 100)]));
  const queda = [];
  for (const r of Object.keys(disponible)) for (let i = 0; i < disponible[r] - (vuelve[r] || 0); i++) queda.push(precio[r]);
  const max = Math.round((Number(p.total) - Number(p.devuelto || 0)) * 100);
  const todo = Object.keys(disponible).every((r) => (vuelve[r] || 0) === disponible[r]);
  let prop = todo ? max : Math.round(Number(p.subtotal) * 100) - coste(queda) - Math.round(Number(p.devuelto || 0) * 100);
  prop = Math.max(0, Math.min(max, prop));
  return { propuesta: prop / 100, max: max / 100, disponible, vuelve };
}

function cuerpo(req) {
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (_) { b = null; } }
  return b && typeof b === 'object' ? b : {};
}

module.exports = async function (req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  const fin = (codigo, obj) => { res.statusCode = codigo; res.end(JSON.stringify(obj)); };
  const o = module.exports.opciones || {};
  const m = modo();
  const conectado = hayBase() || enMiOrdenador();
  const url = new URL(req.url, 'http://x');
  if (req.method === 'GET' && url.searchParams.has('estado')) {
    const anon = env('SUPABASE_ANON_KEY');
    return fin(200, { conectado, modo: m, local: deAqui(req), google: SUPABASE && anon ? { url: SUPABASE, clave: anon } : null });
  }
  if (req.method !== 'GET' && req.method !== 'POST') return fin(405, {});
  if (!conectado) return fin(503, { error: 'sin-base' });
  let correo;
  try { correo = await quien(req, o); } catch (e) { console.error(e.message); return fin(503, { error: 'base' }); }
  if (!correo) return fin(401, { error: 'sin-permiso' });
  const prueba = esPrueba(m);

  try {
    if (req.method === 'GET') {
      const datos = await rpc('panel_datos', { p_prueba: prueba }, o.traer);
      for (const p of (datos && datos.pedidos) || []) p.avisos = avisos(p).map((a) => a.textos.join(' '));
      return fin(200, { modo: m, datos });
    }

    const b = cuerpo(req);
    if (b.accion === 'stock') {
      const u = b.unidades === null || b.unidades === '' ? null : Math.floor(Number(b.unidades));
      if (!PRODUCTOS.has(b.referencia) || (u !== null && !(u >= 0 && u <= 100000))) return fin(400, { error: 'stock' });
      await rpc('stock_poner', { p_referencia: b.referencia, p_unidades: u }, o.traer);
      return fin(200, { ok: true });
    }

    const id = Math.floor(Number(b.id));
    if (!(id > 0)) return fin(400, { error: 'id' });
    const p = await rpc('pedido_json', { p_id: id }, o.traer);
    // en un modo solo se tocan los pedidos de ese modo: en prueba nunca se escribe a un cliente de verdad
    if (!p || p.prueba !== prueba) return fin(404, { error: 'pedido' });

    if (b.accion === 'albaran') {
      if (!m) return fin(503, { error: 'sin-tienda' });
      const a = await mandaAlbaran(null, id, true, o);
      return fin(a.error ? 502 : 200, a.error ? { error: 'correo', detalle: a.error } : { ok: true });
    }

    if (b.accion === 'enviado') {
      if (!m) return fin(503, { error: 'sin-tienda' });
      const e = await rpc('panel_enviado', { p_id: id }, o.traer);
      if (!e) return fin(409, { error: 'ya' });
      let aviso = 'enviado';
      try {
        const c = modCorreo(o);
        await conTiempo(c.manda(e, c.correoEnviado(e), null, o), 12000);
      } catch (er) { aviso = String(er.message || er).slice(0, 120); }
      return fin(200, { ok: true, aviso });
    }

    if (b.accion === 'devolver') {
      const c = calcula(p, b.lineas);
      if (c.error) return fin(400, { error: 'lineas' });
      if (b.simular) return fin(200, { propuesta: c.propuesta, max: c.max, disponible: c.disponible });
      if (!m) return fin(503, { error: 'sin-tienda' });
      if (!p.payment_intent) return fin(409, { error: 'sin-pago' });
      const cent = Math.round(Number(b.importe) * 100);
      if (!(cent > 0) || cent > Math.round(c.max * 100)) return fin(400, { error: 'importe', max: c.max });
      const motivo = String(b.motivo || '').trim().slice(0, 300);
      if (!motivo) return fin(400, { error: 'motivo' });
      const lineas = Object.keys(c.vuelve).map((r) => ({ referencia: r, cantidad: c.vuelve[r] }));
      const texto = lineas.map((l) => l.referencia + '*' + l.cantidad).join(',');
      // la misma devolución pedida dos veces (doble toque, red lenta) es el mismo reembolso en Stripe
      const idem = ['dev', id, cent, texto, Math.round(Number(p.devuelto || 0) * 100)].join('-');
      // un pedido del pago de mentira no tiene dinero que devolver: se apunta y ya
      const r = /^pi_ficticio_/.test(p.payment_intent)
        ? { id: 're_ficticio_' + crypto.createHash('sha256').update(idem).digest('hex').slice(0, 20) }
        : await stripeApi('POST', 'refunds', { payment_intent: p.payment_intent, amount: cent, metadata: { pedido: String(id), motivo, lineas: texto } }, { idem, traer: o.traer });
      const d = await rpc('pedido_devolucion', { p: { pedido: id, refund: r.id, importe: cent / 100, motivo, lineas } }, o.traer);
      // el correo de la devolución al cliente (o a CORREO_PRUEBA); si falla, el dinero ya está devuelto: solo se avisa
      let aviso = 'devuelto';
      try {
        const c = modCorreo(o);
        await conTiempo(c.manda(p, c.correoDevolucion(p, { importe: cent / 100, lineas }), null, o), 12000);
      } catch (er) { aviso = String(er.message || er).slice(0, 120); }
      return fin(200, { ok: true, devuelto: d && d.devuelto, aviso });
    }
    return fin(400, { error: 'accion' });
  } catch (e) {
    console.error(e.message);
    return fin(502, { error: /^Stripe/.test(e.message) ? 'stripe' : 'base', detalle: e.message.slice(0, 160) });
  }
};
module.exports.config = { maxDuration: 30 };
module.exports.calcula = calcula;
module.exports.coste = coste;
module.exports.quien = quien;
module.exports.deAqui = deAqui;
module.exports.opciones = null; // las pruebas ponen aquí {traer, correo, transporte}
