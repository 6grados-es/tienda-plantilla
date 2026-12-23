// Los correos de la tienda: el del pedido (con el albarán en PDF), el de «ya está enviado» y el de la devolución.
// Este archivo los ESCRIBE. Mandarlos es cosa de api/_envio.js, que esta plantilla no trae (ver INSTALAR.md):
// sin él, en tu ordenador cada correo se guarda como borrador en datos-locales/correos/, y en internet el pedido
// queda marcado «sin-envio» y se puede reintentar desde el panel.
const fs = require('fs');
const path = require('path');
const { T, PRODUCTOS, revisaCP } = require('./_cuentas.js');
const { enMiOrdenador } = require('./_modo.js');
const { avisos } = require('./_avisos.js');

const GRIS = '#63636a', LINEA = '#e4e2e5';
const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const euros = (n) => (Math.round(Number(n || 0) * 100) / 100).toFixed(2).replace('.', ',') + ' €';
const numero = (p) => (p.prueba ? 'P-' : '') + (p.numero == null ? '' : p.numero);
const nombreCorto = (p) => String(p.nombre || '').trim().split(/\s+/)[0] || '';
const direccion = (p) => { const d = p.direccion || {}; return [d.line1, d.line2, [d.postal_code, d.city].filter(Boolean).join(' ')].filter(Boolean); };
const sitio = (env = process.env) => String(env.SITIO || '').trim().replace(/\/+$/, '') || (env.VERCEL_PROJECT_PRODUCTION_URL ? 'https://' + env.VERCEL_PROJECT_PRODUCTION_URL : '');
const fueraDeZona = (p) => revisaCP((p.direccion || {}).postal_code) === 'zona';

// A quién va: el cliente, con copia a la tienda. Un pedido de prueba nunca le llega a un cliente.
function destinos(p, env = process.env) {
  const prueba = String(env.CORREO_PRUEBA || '').trim();
  if (prueba) return { para: prueba, copia: null, responder: T.contacto.correo };
  if (p.prueba) return { para: T.contacto.avisos, copia: null, responder: T.contacto.correo, marca: 'PRUEBA, no lo envíes: ' };
  if (!p.correo) throw new Error('sin-correo-cliente');
  return { para: p.correo, copia: T.contacto.avisos || null, responder: T.contacto.correo };
}

function marco(titulo, cuerpo) {
  return '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>' +
    '<body style="margin:0;background:#f6f5f6;font-family:Helvetica,Arial,sans-serif;color:#111">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:14px"><tr><td style="padding:24px">' +
    '<div style="font-size:22px;font-weight:600;color:' + esc(T.color) + ';padding-bottom:12px;border-bottom:4px solid ' + esc(T.color) + '">' + esc(T.nombre) + '</div>' +
    '<h1 style="font-size:24px;font-weight:600;margin:20px 0 6px">' + titulo + '</h1>' + cuerpo +
    '<p style="margin:22px 0 0;font-size:14px;color:' + GRIS + '">¿Alguna duda? Responde a este correo o escríbenos al ' + esc(T.contacto.telefono) + '.</p>' +
    '</td></tr></table></td></tr></table></body></html>';
}
const parrafo = (t) => '<p style="margin:12px 0 0;font-size:15px;line-height:1.5">' + t + '</p>';

function tablaLineas(p, lineas) {
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px;border-top:1px solid ' + LINEA + '">' + lineas.map((l) => {
    const foto = (PRODUCTOS.get(l.referencia) || {}).foto, base = sitio();
    const total = l.precio == null ? '' : euros((l.cantidad - (l.gratis || 0)) * l.precio);
    return '<tr>' + (base && foto ? '<td width="64" style="padding:10px 10px 10px 0"><img src="' + esc(base + '/' + foto) + '" width="56" height="56" alt=""></td>' : '') +
      '<td style="padding:10px 0;border-bottom:1px solid ' + LINEA + '"><b>' + esc(l.nombre || l.referencia) + '</b><br><span style="font-size:13px;color:' + GRIS + '">' + l.cantidad + (l.cantidad === 1 ? ' unidad' : ' unidades') + (l.gratis ? ' · ' + l.gratis + ' gratis' : '') + '</span></td>' +
      '<td style="text-align:right;white-space:nowrap;border-bottom:1px solid ' + LINEA + '">' + total + '</td></tr>';
  }).join('') + '</table>';
}
const totales = (p) => [['Productos', euros(p.subtotal)]].concat(Number(p.descuento) ? [['Vale', '−' + euros(p.descuento)]] : [],
  [['Envío', Number(p.envio) ? euros(p.envio) : 'Gratis'], ['Total (IVA incluido)', euros(p.total)]]);
const totalesHtml = (p) => '<table role="presentation" width="100%" style="margin-top:12px">' + totales(p).map(([a, b]) => '<tr><td>' + a + '</td><td style="text-align:right">' + b + '</td></tr>').join('') + '</table>';
const texto = (p) => (p.lineas || []).map((l) => '- ' + (l.nombre || l.referencia) + ' x' + l.cantidad + (l.gratis ? ' (' + l.gratis + ' gratis)' : '')).join('\n') + '\n' + totales(p).map(([a, b]) => a + ': ' + b).join('\n');
const devolucionesHtml = () => '<div style="margin-top:22px;padding-top:14px;border-top:1px solid ' + LINEA + ';font-size:14px"><b>Devoluciones</b><ol>' + T.devoluciones.pasos.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ol></div>';
const envioA = (p) => (direccion(p).length ? parrafo('<b>Lo enviamos a</b><br>' + [p.nombre].concat(direccion(p)).map(esc).join('<br>')) : '');

// Para ti: lo que hay que mirar de un pedido ya cobrado. Va en un correo aparte.
function avisoTienda(p) {
  const hay = avisos(p);
  if (!hay.length) return null;
  const lineas = ['Pedido #' + numero(p) + ', ' + euros(p.total) + '.'].concat(...hay.map((a) => a.textos), [[p.nombre, p.telefono, p.correo].filter(Boolean).join(' · ')], direccion(p));
  return { asunto: 'OJO: el pedido #' + numero(p) + ' ' + hay[0].asunto, texto: lineas.join('\n'), html: marco('Mira este pedido', lineas.map((t) => parrafo(esc(t))).join('')) };
}

function correoAlbaran(p) {
  const hola = '¡Gracias por tu pedido' + (nombreCorto(p) ? ', ' + nombreCorto(p) : '') + '!';
  const fuera = fueraDeZona(p);
  const sigue = fuera ? 'Tu dirección está en una zona a la que no enviamos. Te escribiremos para ver cómo lo resolvemos.' : 'Lo preparamos y te avisamos cuando salga. Llega en ' + T.envio.plazo + '.';
  return {
    asunto: 'Tu pedido en ' + T.nombre + ' #' + numero(p), adjunto: 'albaran-' + numero(p) + '.pdf', aviso: avisoTienda(p),
    html: marco(esc(hola), parrafo('Pedido #' + esc(numero(p)) + '. ' + esc(sigue)) + tablaLineas(p, p.lineas || []) + totalesHtml(p) + (fuera ? '' : envioA(p)) + parrafo('Te adjuntamos el albarán en PDF.') + devolucionesHtml()),
    texto: hola + '\nPedido #' + numero(p) + '. ' + sigue + '\n\n' + texto(p) + '\n\nDevoluciones:\n' + T.devoluciones.pasos.map((x) => '- ' + x).join('\n'),
  };
}
function correoEnviado(p) {
  const hola = '¡Ya va de camino' + (nombreCorto(p) ? ', ' + nombreCorto(p) : '') + '!';
  const dice = 'Tu pedido #' + numero(p) + ' ya está enviado. Llega en ' + T.envio.plazo + '.';
  return { asunto: 'Tu pedido #' + numero(p) + ' ya está enviado', html: marco(esc(hola), parrafo(esc(dice)) + tablaLineas(p, p.lineas || []) + envioA(p)), texto: hola + '\n' + dice + '\n\n' + texto(p) };
}
// d = {importe, lineas:[{referencia, cantidad}]}
function correoDevolucion(p, d) {
  const hola = 'Te hemos devuelto ' + euros(d.importe) + (nombreCorto(p) ? ', ' + nombreCorto(p) : '');
  const dice = 'Del pedido #' + numero(p) + '. Lo verás en la misma tarjeta en unos 5 a 10 días hábiles, según tu banco.';
  const vuelven = (d.lineas || []).map((l) => ({ referencia: l.referencia, cantidad: l.cantidad, precio: null, nombre: ((p.lineas || []).find((x) => x.referencia === l.referencia) || {}).nombre }));
  return { asunto: 'Devolución de tu pedido #' + numero(p) + ': ' + euros(d.importe), html: marco(esc(hola), parrafo(esc(dice)) + (vuelven.length ? tablaLineas(p, vuelven) : '')),
    texto: hola + '\n' + dice + (vuelven.length ? '\n' + vuelven.map((l) => '- ' + (l.nombre || l.referencia) + ' x' + l.cantidad).join('\n') : '') };
}

// En tu ordenador: el borrador de cada correo, como archivo para mirarlo.
function borrador(mensaje) {
  const dir = path.join(process.env.TIENDA_DATOS || path.join(__dirname, '..', '..', 'datos-locales'), 'correos');
  fs.mkdirSync(dir, { recursive: true });
  const base = Date.now() + '-' + Math.random().toString(36).slice(2, 6);
  const nota = '<!-- BORRADOR, no enviado · Para: ' + esc(mensaje.para) + ' · Asunto: ' + esc(mensaje.asunto) + ' -->\n';
  fs.writeFileSync(path.join(dir, base + '.html'), nota + mensaje.html);
  if (mensaje.pdf) fs.writeFileSync(path.join(dir, base + '-' + path.basename(mensaje.adjunto || 'albaran.pdf')), Buffer.from(mensaje.pdf));
  return { id: base, para: mensaje.para };
}

// opciones.envio (pruebas) o api/_envio.js: una función (mensaje) => promesa. mensaje = {para, copia, responder, asunto, html, texto, adjunto, pdf}
function transporte(opciones) {
  if (opciones.envio) return opciones.envio;
  const propio = path.join(__dirname, '_envio.js');
  if (fs.existsSync(propio)) return require(propio);
  if (enMiOrdenador()) return borrador;
  throw new Error('sin-envio');
}

async function manda(p, c, pdf, opciones = {}) {
  const d = destinos(p, opciones.env || process.env), sale = transporte(opciones), marca = d.marca || '';
  // el aviso para ti no cuenta como fallo del pedido: el correo del cliente es lo primero
  const r = await sale({ para: d.para, copia: d.copia, responder: d.responder, asunto: marca + c.asunto, html: c.html, texto: c.texto, adjunto: c.adjunto, pdf });
  if (c.aviso) try { await sale({ para: T.contacto.avisos, responder: p.correo, asunto: marca + c.aviso.asunto, html: c.aviso.html, texto: c.aviso.texto }); } catch (e) { console.error('aviso sin enviar:', e.message); }
  return { id: r && r.id, para: d.para };
}

module.exports = { manda, correoAlbaran, correoEnviado, correoDevolucion, destinos, transporte, sitio, fueraDeZona };
