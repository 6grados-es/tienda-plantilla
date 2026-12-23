// En qué modo está la tienda, según las variables del servidor. Las claves nunca salen de aquí.
//   'todos'    clave real de Stripe y CESTA=abierta: cobra de verdad
//   'oculta'   clave real sin CESTA: la cesta solo sale con ?cesta=prueba, y COBRA DE VERDAD
//   'prueba'   clave de prueba de Stripe: no cobra
//   'ficticio' sin Stripe: pago de mentira para ensayar (en tu ordenador, o en Vercel con PAGO=ficticio)
//   false      falta algo: no se puede comprar
const env = (n) => String(process.env[n] || '').trim();

// En tu ordenador (servidor-local.js). En Vercel nunca.
const enMiOrdenador = () => env('TIENDA_LOCAL') === '1' && !env('VERCEL');
const hayBase = () => !!(env('SUPABASE_URL') && env('SUPABASE_SERVICE_KEY'));
const clave = () => env('STRIPE_SECRET');

function modo() {
  const k = clave();
  if (!k) return (enMiOrdenador() || (env('PAGO').toLowerCase() === 'ficticio' && hayBase())) ? 'ficticio' : false;
  if (!env('STRIPE_WEBHOOK_SECRET') || !(hayBase() || enMiOrdenador())) return false;
  if (/^(sk|rk)_live_/.test(k)) return env('CESTA').toLowerCase() === 'abierta' ? 'todos' : 'oculta';
  if (/^(sk|rk)_test_/.test(k)) return 'prueba';
  return false;
}
// Los pedidos de estos modos son de prueba: no se mezclan con los reales.
const esPrueba = (m = modo()) => m === 'prueba' || m === 'ficticio';

// Si tienes dirección propia, SITIO manda; si no, la de la petición.
function origen(req) {
  if (env('SITIO')) return env('SITIO').replace(/\/+$/, '');
  const h = req.headers['x-forwarded-host'] || req.headers.host;
  return (enMiOrdenador() ? 'http://' : 'https://') + h;
}

module.exports = { env, enMiOrdenador, hayBase, clave, modo, esPrueba, origen };
