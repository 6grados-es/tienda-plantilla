// El albarán en PDF de un pedido: nombre de la tienda, «ALBARÁN DE
// PEDIDO» con número y fecha, raya de color, VENDEDOR y ENVIAR A, tabla con títulos de color, subtotal, envío, total
// con «IVA incluido», método de envío, correo del pedido y el pie de «no constituye factura».
// Los totales no se recalculan: son los que cobró Stripe y guardó pedido_guardar.
//   albaran(p) -> Promise<Uint8Array>
//   p: {numero, prueba, creado, nombre, correo, telefono, direccion:{line1,line2,postal_code,city,state},
//       subtotal, descuento, envio, total, lineas:[{referencia, antigua, cantidad, gratis, precio}]}
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');
const T = require('../config.js');
const vendedor = () => ({ nombre: T.titular.nombre, nif: T.titular.nif, direccion: T.titular.direccion, cp_ciudad: T.titular.cpCiudad, correo: T.contacto.correo, telefono: T.contacto.telefono, marca: T.nombre });
const hex = (h) => { const n = parseInt(String(h).replace('#', ''), 16); return rgb((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255); };

const COLOR = hex(T.color);
const TINTA = rgb(0.13, 0.13, 0.13);
const GRIS = rgb(0.42, 0.42, 0.42);
const CLARO = rgb(0.6, 0.6, 0.6);
const RAYA = rgb(0.89, 0.89, 0.89);
const A4 = [595.28, 841.89];
const IZQ = 48, DER = 547;

function euros(n) {
  return Number(n || 0).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
}
function fecha(iso) {
  const d = iso ? new Date(iso) : new Date();
  return d.toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric' });
}
function numero(p) { return (p.prueba ? 'P-' : '') + (p.numero == null ? '—' : p.numero); }
function capital(t) { t = String(t || '').trim(); return t ? t[0].toUpperCase() + t.slice(1) : ''; }

// Filas de la tabla: las unidades pagadas y, aparte, las de regalo a 0 €.
function filas(lineas) {
  const out = [];
  for (const l of lineas || []) {
    const pagadas = l.cantidad - (l.gratis || 0);
    if (pagadas > 0) out.push({ que: l.nombre || l.referencia, ud: pagadas, precio: Number(l.precio), total: pagadas * Number(l.precio) });
    if (l.gratis > 0) out.push({ que: (l.nombre || l.referencia) + ' · de regalo', ud: l.gratis, precio: Number(l.precio), total: 0 });
  }
  return out;
}

async function albaran(p) {
  const VENDEDOR = vendedor();
  const doc = await PDFDocument.create();
  doc.setTitle('Albarán de pedido ' + numero(p));
  doc.setAuthor(VENDEDOR.nombre);
  let pag = doc.addPage(A4);
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const negrita = await doc.embedFont(StandardFonts.HelveticaBold);
  // Helvetica solo sabe escribir el juego de Europa occidental: lo demás (emojis, otros alfabetos) se cambia por «?»
  // en vez de romper el albarán y, con él, el aviso de Stripe.
  const juego = new Set(normal.getCharacterSet());
  const limpio = (t) => Array.from(String(t == null ? '' : t).normalize('NFC').replace(/\s+/g, ' '))
    .map((ch) => (juego.has(ch.codePointAt(0)) ? ch : '?')).join('');
  const alto = A4[1];
  const y = (desdeArriba) => alto - desdeArriba;
  const ancho = (t, f, s) => f.widthOfTextAtSize(limpio(t), s);
  const texto = (t, x, arriba, o = {}) => {
    const f = o.f || normal, s = o.s || 9.5, t2 = limpio(t);
    let xx = x;
    if (o.a === 'der') xx = x - f.widthOfTextAtSize(t2, s);
    if (o.a === 'centro') xx = x - f.widthOfTextAtSize(t2, s) / 2;
    pag.drawText(t2, { x: xx, y: y(arriba), size: s, font: f, color: o.c || TINTA });
  };
  // corta un texto largo para que quepa en su columna
  const cabe = (t, f, s, max) => {
    let u = limpio(t);
    if (f.widthOfTextAtSize(u, s) <= max) return u;
    while (u.length > 1 && f.widthOfTextAtSize(u + '…', s) > max) u = u.slice(0, -1);
    return u + '…';
  };

  // Cabecera
  texto(cabe(VENDEDOR.marca, negrita, 18, 270), IZQ, 74, { f: negrita, s: 18, c: COLOR });
  texto('ALBARÁN DE PEDIDO', DER, 61, { f: negrita, s: 14.5, a: 'der' });
  texto('Pedido nº ' + numero(p) + (p.prueba ? ' (prueba)' : ''), DER, 79, { s: 9.5, c: GRIS, a: 'der' });
  texto('Fecha: ' + fecha(p.creado), DER, 93, { s: 9.5, c: GRIS, a: 'der' });
  pag.drawLine({ start: { x: IZQ, y: y(106) }, end: { x: DER, y: y(106) }, thickness: 0.8, color: RAYA });
  pag.drawRectangle({ x: IZQ, y: y(107.2), width: 90, height: 2.4, color: COLOR });

  // Vendedor y cliente
  const COL2 = 322, AN_COL = COL2 - IZQ - 16;
  texto('VENDEDOR', IZQ, 126, { f: negrita, s: 8.5, c: COLOR });
  texto('ENVIAR A', COL2, 126, { f: negrita, s: 8.5, c: COLOR });
  const v = [VENDEDOR.nombre, 'NIF ' + VENDEDOR.nif, VENDEDOR.direccion, VENDEDOR.cp_ciudad, VENDEDOR.correo + ' · ' + VENDEDOR.telefono];
  const d = p.direccion || {};
  // Stripe manda la provincia como código («M», «MA»): suelto no dice nada y ya la da el código postal
  const c = [p.nombre, [d.line1, d.line2].filter(Boolean).join(', '), [d.postal_code, d.city].filter(Boolean).join(' '), /^[A-Z]{1,2}$/.test(d.state) ? '' : d.state, p.telefono]
    .filter((x) => x && String(x).trim());
  v.forEach((t, i) => texto(cabe(t, normal, 9.5, AN_COL), IZQ, 140 + i * 13.6));
  c.forEach((t, i) => texto(cabe(t, normal, 9.5, DER - COL2), COL2, 140 + i * 13.6));

  // Tabla
  const X_UD = 400, X_PRECIO = 484, X_TOTAL = DER, AN_PROD = X_UD - IZQ - 30;
  let arriba = 237;
  const titulos = () => {
    texto('PRODUCTO', IZQ, arriba, { f: negrita, s: 8.5, c: COLOR });
    texto('UD.', X_UD, arriba, { f: negrita, s: 8.5, c: COLOR, a: 'centro' });
    texto('PRECIO', X_PRECIO, arriba, { f: negrita, s: 8.5, c: COLOR, a: 'der' });
    texto('TOTAL', X_TOTAL, arriba, { f: negrita, s: 8.5, c: COLOR, a: 'der' });
    pag.drawLine({ start: { x: IZQ, y: y(arriba + 7) }, end: { x: DER, y: y(arriba + 7) }, thickness: 2, color: RAYA });
    arriba += 23;
  };
  // lo que no cabe en una hoja sigue en la siguiente: con el albarán se prepara el pedido y no puede faltar nada
  const otraHoja = () => {
    texto('Sigue en la hoja siguiente', DER, 756, { s: 7, c: CLARO, a: 'der' });
    pag = doc.addPage(A4);
    texto('ALBARÁN DE PEDIDO nº ' + numero(p) + (p.prueba ? ' (prueba)' : '') + ' · sigue', IZQ, 61, { f: negrita, s: 10.5 });
    arriba = 92;
  };
  titulos();
  for (const f of filas(p.lineas)) {
    if (arriba > 700) { otraHoja(); titulos(); }
    texto(cabe(f.que, normal, 9.5, AN_PROD), IZQ, arriba);
    texto(String(f.ud), X_UD, arriba, { c: GRIS, a: 'centro' });
    texto(euros(f.precio), X_PRECIO, arriba, { c: GRIS, a: 'der' });
    texto(euros(f.total), X_TOTAL, arriba, { a: 'der' });
    arriba += 19;
  }
  arriba -= 3;
  pag.drawLine({ start: { x: IZQ, y: y(arriba) }, end: { x: DER, y: y(arriba) }, thickness: 1.4, color: RAYA });

  // Totales
  if (arriba + (Number(p.descuento) > 0 ? 124 : 108) > 715) otraHoja(); // lo que miden los totales, sin pisar el pie
  const X_ETQ = 463;
  arriba += 17;
  texto('Subtotal (con IVA)', X_ETQ, arriba, { c: GRIS, a: 'der' }); texto(euros(p.subtotal), X_TOTAL, arriba, { a: 'der' });
  if (Number(p.descuento) > 0) {
    arriba += 15.5;
    texto('Descuento', X_ETQ, arriba, { c: GRIS, a: 'der' }); texto('-' + euros(p.descuento), X_TOTAL, arriba, { a: 'der' });
  }
  arriba += 15.5;
  texto('Envío', X_ETQ, arriba, { c: GRIS, a: 'der' }); texto(euros(p.envio), X_TOTAL, arriba, { a: 'der' });
  arriba += 17;
  texto('TOTAL', X_ETQ, arriba, { f: negrita, s: 11.5, a: 'der' }); texto(euros(p.total), X_TOTAL, arriba, { f: negrita, s: 11.5, a: 'der' });
  arriba += 19;
  texto('IVA incluido', X_TOTAL, arriba, { s: 7, c: CLARO, a: 'der' });

  // Envío y correo
  arriba += 26;
  texto('Método de envío: Envío a domicilio', IZQ, arriba, { c: GRIS });
  arriba += 13.6;
  texto('Email del pedido: ' + (p.correo || ''), IZQ, arriba, { c: GRIS });

  // Pie
  const pie = 'Este documento es un resumen informativo del pedido y no constituye factura. Si necesitas factura, solicítala respondiendo al email de confirmación.';
  const palabras = pie.split(' '); const lineasPie = []; let l = '';
  for (const w of palabras) { const n = l ? l + ' ' + w : w; if (ancho(n, normal, 7) > DER - IZQ) { lineasPie.push(l); l = w; } else l = n; }
  if (l) lineasPie.push(l);
  lineasPie.forEach((t, i) => texto(t, IZQ, 727 + i * 9.4, { s: 7, c: CLARO }));
  texto(VENDEDOR.marca + ' · ' + VENDEDOR.correo, IZQ, 756, { s: 7, c: CLARO });

  return doc.save();
}

module.exports = { albaran, filas, euros, fecha, numero };
