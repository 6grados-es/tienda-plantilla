// La base de datos de tu ordenador, para ensayar sin Supabase: un archivo en datos-locales/.
// Hace lo mismo que las funciones de supabase/tienda.sql. En internet no se usa nunca.
const fs = require('fs');
const path = require('path');
const archivo = () => path.join(process.env.TIENDA_DATOS || path.join(__dirname, '..', '..', 'datos-locales'), 'tienda.json');

function lee() {
  try { return JSON.parse(fs.readFileSync(archivo(), 'utf8')); }
  catch (e) { if (e.code !== 'ENOENT') throw e; return { pedidos: [], stock: {}, numero: 1000, prueba: 0 }; }
}
function guarda(d) { fs.mkdirSync(path.dirname(archivo()), { recursive: true }); fs.writeFileSync(archivo(), JSON.stringify(d, null, 1)); }
const ahora = () => new Date().toISOString();
const redondo = (n) => Math.round(n * 100) / 100;
const porRef = (lineas) => (lineas || []).reduce((o, l) => { o[l.referencia] = (o[l.referencia] || 0) + Number(l.cantidad); return o; }, {});
function mueveStock(d, lineas, signo) { for (const [r, q] of Object.entries(porRef(lineas))) if (r in d.stock) d.stock[r] += signo * q; }

const F = {
  pedido_guardar(d, { p }) {
    const ya = d.pedidos.find((x) => x.stripe_sesion === p.sesion);
    if (ya) return { repetido: true, pedido: ya.id, numero: ya.numero };
    const numero = p.prueba ? ++d.prueba : ++d.numero;
    const { sesion, lineas, ...resto } = p;
    const n = Object.assign({}, resto, { id: d.pedidos.length + 1, stripe_sesion: sesion, numero, estado: 'pagado', devuelto: 0, creado: ahora(), lineas, devoluciones: [] });
    d.pedidos.push(n);
    if (!p.prueba) mueveStock(d, lineas, -1);
    return { pedido: n.id, numero, prueba: p.prueba };
  },
  pedido_json(d, { p_id }) { return d.pedidos.find((x) => x.id === p_id) || null; },
  pedido_albaran(d, { p_sesion, p_id, p_forzar }) {
    const p = d.pedidos.find((x) => x.stripe_sesion === p_sesion || x.id === p_id);
    if (!p || (!p_forzar && (p.albaran_enviado || (p.albaran_reclamado && Date.now() - new Date(p.albaran_reclamado) < 600000)))) return null;
    p.albaran_reclamado = ahora();
    return p;
  },
  pedido_albaran_hecho(d, { p_id, p_error }) {
    const p = d.pedidos.find((x) => x.id === p_id);
    if (p) { if (!p_error) p.albaran_enviado = ahora(); p.albaran_error = p_error || null; p.albaran_reclamado = null; }
    return null;
  },
  panel_enviado(d, { p_id }) {
    const p = d.pedidos.find((x) => x.id === p_id && x.estado === 'pagado');
    if (!p) return null;
    p.estado = 'enviado'; p.enviado = ahora();
    return p;
  },
  pedido_devolucion(d, { p }) {
    const o = d.pedidos.find((x) => x.id === p.pedido || (p.payment_intent && x.payment_intent === p.payment_intent));
    if (!o) return { sin_pedido: true };
    if (o.devoluciones.some((x) => x.stripe_refund === p.refund)) return { pedido: o.id, repetida: true };
    let lineas = p.lineas || [];
    if (!lineas.length && o.devuelto + p.importe >= o.total) {
      const q = porRef(o.lineas);
      for (const x of o.devoluciones) for (const l of x.lineas) q[l.referencia] -= l.cantidad;
      lineas = Object.keys(q).filter((r) => q[r] > 0).map((r) => ({ referencia: r, cantidad: q[r] }));
    }
    o.devoluciones.push({ stripe_refund: p.refund, importe: p.importe, motivo: p.motivo || '', lineas, creado: ahora() });
    o.devuelto = redondo(o.devoluciones.reduce((t, x) => t + x.importe, 0));
    if (o.devuelto >= o.total) o.estado = 'devuelto';
    if (!o.prueba) mueveStock(d, lineas, 1);
    return { pedido: o.id, devuelto: o.devuelto };
  },
  stock_poner(d, { p_referencia, p_unidades }) { if (p_unidades === null) delete d.stock[p_referencia]; else d.stock[p_referencia] = p_unidades; return null; },
  panel_permitido() { return false; },
  panel_datos(d, { p_prueba }) {
    const todos = d.pedidos.filter((p) => p.prueba === p_prueba);
    const clientes = {};
    for (const p of todos) {
      if (!p.correo) continue;
      const c = clientes[p.correo] || (clientes[p.correo] = { nombre: p.nombre, correo: p.correo, telefono: p.telefono, n: 0, total: 0, ultima: p.creado });
      c.n++; c.total = redondo(c.total + p.total - p.devuelto); if (p.creado > c.ultima) c.ultima = p.creado;
    }
    return {
      pedidos: todos.slice().reverse().map((p) => Object.assign({}, p, { repite: todos.some((o) => o.id < p.id && p.correo && o.correo === p.correo) })),
      stock: d.stock, clientes: Object.values(clientes).sort((a, b) => b.total - a.total),
    };
  },
};

module.exports = function (fn, args) {
  if (!F[fn]) throw new Error('memoria: no existe ' + fn);
  const d = lee(), r = F[fn](d, args);
  guarda(d);
  return JSON.parse(JSON.stringify(r === undefined ? null : r));
};
