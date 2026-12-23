// Stripe por su API, sin librerías.
const { clave } = require('./_modo.js');

function forma(obj, prefijo, salida) {
  salida = salida || new URLSearchParams();
  for (const [k, v] of Object.entries(obj)) {
    const c = prefijo ? prefijo + '[' + k + ']' : k;
    if (v !== null && typeof v === 'object') forma(v, c, salida); else salida.append(c, String(v));
  }
  return salida;
}

// idem: clave de idempotencia (un doble toque no devuelve el dinero dos veces).
async function stripeApi(metodo, ruta, datos, opciones = {}) {
  const h = { Authorization: 'Bearer ' + (opciones.clave || clave()) };
  if (metodo === 'POST') h['Content-Type'] = 'application/x-www-form-urlencoded';
  if (opciones.idem) h['Idempotency-Key'] = opciones.idem;
  const q = metodo === 'GET' && datos ? '?' + forma(datos).toString() : '';
  const r = await (opciones.traer || fetch)('https://api.stripe.com/v1/' + ruta + q, {
    method: metodo, headers: h, body: metodo === 'POST' ? forma(datos || {}).toString() : undefined,
  });
  const j = await r.json();
  if (!r.ok) throw new Error('Stripe ' + ruta + ': ' + ((j.error && (j.error.code || j.error.message)) || r.status));
  return j;
}

module.exports = { forma, stripeApi };
