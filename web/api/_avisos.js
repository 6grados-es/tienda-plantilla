// Lo que hay que mirar antes de preparar un pedido ya pagado: en la página de Stripe se puede escribir una dirección
// distinta de la del código postal de la cesta.   avisos(p) -> [{tipo, asunto, textos:[…]}]
const { T, PRODUCTOS, revisaCP, tarifa } = require('./_cuentas.js');
const euros = (c) => (c / 100).toFixed(2).replace('.', ',') + ' €';

function avisos(p) {
  const out = [], d = p.direccion || {}, va = String(d.postal_code || '').trim(), cesta = String(d.cp_cesta || '');
  if (revisaCP(va) === 'zona') {
    out.push({ tipo: 'fuera', asunto: 'va a ' + va + ', donde no enviamos', textos: [
      'Está pagado y va al código postal ' + va + '. ' + T.envio.frase + ' ' + T.envio.detalle,
      'No lo prepares todavía. Habla antes con el cliente: o acordáis el envío, o le devuelves el dinero desde el panel.'] });
  } else if (cesta && Number(p.envio) > 0 && tarifa(va) !== tarifa(cesta)) {
    const falta = tarifa(va) - tarifa(cesta);
    out.push({ tipo: 'tarifa', asunto: 'pagó el envío de otra zona', textos: [
      'Pagó ' + euros(tarifa(cesta)) + ' de envío, la tarifa del ' + cesta + ', pero la dirección es del ' + (va || 'código postal en blanco') + ', que cuesta ' + euros(tarifa(va)) + '. ' +
        (falta > 0 ? 'Faltan ' : 'Sobran ') + euros(Math.abs(falta)) + '.'] });
  }
  for (const l of (p.lineas || []).filter((x) => !PRODUCTOS.has(x.referencia))) {
    out.push({ tipo: 'linea', asunto: 'lleva algo que ya no está en tu catálogo', textos: [
      'Lleva ' + l.cantidad + ' × «' + l.referencia + '», que no está en config.js. Mira el pago en Stripe antes de prepararlo.'] });
  }
  return out;
}

module.exports = { avisos };
