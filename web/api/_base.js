// Lo que comparten /api/pagado y /api/panel: la base de datos y mandar el albarán de un pedido una sola vez.
const { albaran } = require('./_albaran.js');
const { env, enMiOrdenador, hayBase } = require('./_modo.js');
const { stripeApi } = require('./_stripe.js');

const SUPABASE = env('SUPABASE_URL').replace(/\/+$/, '');

// Cabeceras con la clave secreta: la nueva (sb_secret_…) va solo en apikey; la antigua (un JWT) también como Bearer.
function cabeceras() {
  const k = env('SUPABASE_SERVICE_KEY');
  return Object.assign({ apikey: k, 'Content-Type': 'application/json' }, /^eyJ/.test(k) ? { Authorization: 'Bearer ' + k } : {});
}

async function rpc(fn, args, traer) {
  // en tu ordenador y sin Supabase, los pedidos se guardan en datos-locales/
  if (!traer && !hayBase() && enMiOrdenador()) return require('./_memoria.js')(fn, args || {});
  const r = await (traer || fetch)(SUPABASE + '/rest/v1/rpc/' + fn, { method: 'POST', headers: cabeceras(), body: JSON.stringify(args || {}) });
  if (!r.ok) throw new Error('Supabase ' + fn + ' ' + r.status);
  if (!r.text) return r.json();
  const t = await r.text(); // una función que no devuelve nada contesta vacío
  return t ? JSON.parse(t) : null;
}

// El módulo que escribe los correos. Si no se pueden mandar, el pedido queda apuntado y se reintenta desde el panel.
function modCorreo(opciones = {}) {
  if (opciones.correo) return opciones.correo;
  try { return require('./_correo.js'); } catch (_) { throw new Error('sin-correo'); }
}

const conTiempo = (promesa, ms) => Promise.race([promesa, new Promise((_, no) => setTimeout(() => no(new Error('tiempo')), ms))]);

// Manda el albarán de un pedido si le toca a quien llama (pedido_albaran lo reserva) y apunta cómo fue.
// sesion: el cs_… de Stripe; id: el pedido; forzar: «Reenviar albarán» del panel.
// El correo lo pone _correo.js; opciones.correo lo cambia en las pruebas.
async function mandaAlbaran(sesion, id, forzar, opciones) {
  opciones = opciones || {}; // en producción llega null (module.exports.opciones)
  const p = await rpc('pedido_albaran', { p_sesion: sesion || null, p_id: id || null, p_forzar: !!forzar }, opciones.traer);
  if (!p) return { nada: true };
  let error = null;
  try {
    const correo = modCorreo(opciones);
    const pdf = await albaran(p);
    await conTiempo(correo.manda(p, correo.correoAlbaran(p), pdf, opciones), 12000);
  } catch (e) {
    error = String((e && e.message) || e).slice(0, 200);
  }
  await rpc('pedido_albaran_hecho', { p_id: p.id, p_error: error }, opciones.traer);
  return { pedido: p.id, error };
}

module.exports = { rpc, stripeApi, mandaAlbaran, modCorreo, conTiempo, cabeceras, SUPABASE };
