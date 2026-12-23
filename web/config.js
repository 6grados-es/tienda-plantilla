// TODO LO DE TU NEGOCIO ESTÁ AQUÍ. Es el único archivo que hay que cambiar para poner tu tienda.
// Lo leen la web (en el navegador) y el servidor (los precios salen siempre de aquí, nunca del navegador).
// Aquí NO va ninguna clave: este archivo lo puede ver cualquiera que entre en tu web.
// La tienda que viene es inventada. Cuando pongas la tuya, cambia «ejemplo» a false.
(function (raiz) {
  var TIENDA = {
    ejemplo: true,
    id: 'taller-las-nubes',            // una palabra sin espacios; separa tus pagos de otros de tu cuenta de Stripe
    nombre: 'Taller Las Nubes',
    lema: 'Velas y jabones hechos a mano',
    color: '#2f6f6a',                  // color de los botones (en #rrggbb)

    // Quién vende. Sale en el albarán, en los correos y en las páginas legales.
    titular: {
      nombre: 'Nombre Apellido Inventado',
      nif: '00000000-EJEMPLO',
      direccion: 'Calle Inventada, 1',
      cpCiudad: '00000 Villaejemplo',
    },
    contacto: {
      correo: 'hola@tienda.invalid',   // lo ven tus clientes; las respuestas llegan aquí
      avisos: 'pedidos@tienda.invalid',// a ti: copia de cada pedido
      telefono: '000 000 000',         // con WhatsApp
    },

    // Precio en euros, con IVA. «id» corto y sin espacios: no lo cambies cuando ya haya pedidos.
    productos: [
      { id: 'vela-limon', nombre: 'Vela de limón', detalle: 'Cera de soja · 200 g', precio: 14, foto: 'img/vela-limon.png' },
      { id: 'vela-higo', nombre: 'Vela de higo', detalle: 'Cera de soja · 200 g', precio: 14, foto: 'img/vela-higo.png' },
      { id: 'vela-mar', nombre: 'Vela de brisa', detalle: 'Cera de soja · 200 g', precio: 16, foto: 'img/vela-mar.png' },
      { id: 'jabon-avena', nombre: 'Jabón de avena', detalle: 'Pastilla de 100 g', precio: 6, foto: 'img/jabon-avena.png' },
      { id: 'jabon-lavanda', nombre: 'Jabón de lavanda', detalle: 'Pastilla de 100 g', precio: 6, foto: 'img/jabon-lavanda.png' },
      { id: 'caja-regalo', nombre: 'Caja regalo', detalle: 'Una vela y dos jabones', precio: 27.5, foto: 'img/caja-regalo.png' },
    ],

    // Envíos. «fuera»: las dos primeras cifras de los códigos postales a los que NO envías ([] = toda España).
    envio: {
      fuera: ['07', '35', '38', '51', '52'],
      frase: 'Enviamos solo a la península.',
      detalle: 'No enviamos a Baleares, Canarias, Ceuta ni Melilla.',
      tarifas: [{ cp: '28', donde: 'la provincia de Madrid', euros: 3.95 }],
      resto: 5.5,
      gratisDesde: 60,                 // 0 = nunca es gratis
      plazo: '2 a 4 días',
    },

    // Promociones. Pon null en la que no quieras.
    promo: { lleva: 4, paga: 3 },      // de cada 4 cosas, la más barata va gratis
    // El vale se crea además en Stripe (un «código promocional» con este mismo nombre y descuento).
    vale: { codigo: 'HOLA5', euros: 5, desdeUnidades: 2 },

    // Lo que se dice sobre devoluciones. Revísalo con tu gestor: es un ejemplo, no consejo legal.
    devoluciones: {
      corto: 'Tienes 14 días para devolverlo.',
      pasos: [
        'Escríbenos antes de que pasen 14 días desde que lo recibes.',
        'Mándanos el producto en los 14 días siguientes. El envío de vuelta lo pagas tú.',
        'Te devolvemos el dinero por el mismo medio de pago en un máximo de 14 días desde que nos avisas.',
      ],
    },
  };
  if (typeof module === 'object' && module.exports) module.exports = TIENDA; else raiz.TIENDA = TIENDA;
})(this);
