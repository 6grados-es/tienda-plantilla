# Tu tienda, con cesta, pago y panel de pedidos

## Qué consigues
- Una tienda con **cesta** y pago con tarjeta en la página de Stripe.
- Cada pedido **llega solo** y se guarda, con su **albarán en PDF**.
- Un **panel en el móvil**: pedidos por enviar, devoluciones, clientes y stock. Se entra con Google.
- Envíos por zona, promoción «lleva 4 y paga 3» y vale de descuento.
- Un **pago de mentira** para probarlo todo sin cobrar ni crear cuentas.

Todo lo de tu negocio (nombre, datos, productos, precios, zonas) está en un solo archivo: `web/config.js`.
Viene con una tienda inventada.

> **Los correos: falta conectar el envío.** La tienda escribe el correo del pedido, el de «ya va de camino» y el de la
> devolución, y en tu ordenador los guarda como borradores. **No envía ninguno.** En internet el pedido se guarda
> igual y queda apuntado «sin-envio». Antes de abrir la tienda al público hay que conectarlo (INSTALAR.md, paso 6).

## La frase para pegar en Claude (o Codex)
```
Descarga https://github.com/6grados-es/tienda-plantilla/archive/refs/heads/main.zip, descomprímelo en una carpeta nueva y móntame la tienda siguiendo su INSTALAR.md, paso a paso. Las claves no me las pidas nunca en el chat.
```

## Qué necesitas
| Cosa | Para qué | Coste |
|---|---|---|
| Node 20 o más nuevo | probarla en tu ordenador | gratis |
| Vercel | publicar la web | el plan gratis no permite vender: plan Pro, unos 20 $ al mes |
| Supabase | guardar los pedidos | hay plan gratis (se duerme si no se usa) |
| Stripe | cobrar | sin cuota; comisión por cada cobro (mírala en stripe.com/es/pricing) |
| Cuenta de Google | entrar al panel | gratis |

Los precios son orientativos: míralos antes de contratar. Para probar en tu ordenador solo hace falta Node.

## Cómo se comprueba que funciona
```
cd web
npm install
cd ..
node pruebas/tienda.test.js
node pruebas/internet.test.js
node servidor-local.js
```
Las pruebas acaban en `TODO BIEN`. Abre <http://localhost:4321>, compra algo (no se cobra) y mira el pedido en
<http://localhost:4321/panel>. Los borradores de los correos y el albarán quedan en `datos-locales/correos/`.

Hecho por 6 Grados.
