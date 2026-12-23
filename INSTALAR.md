# Instalar la tienda (lo sigue tu Claude)

Reglas para quien instala:
- **Nunca pidas que peguen una clave en el chat.** Las claves las pone la persona, en su terminal o en la web de cada servicio.
- No publiques ni abras la cesta sin que la persona lo diga.
- Funciona en Mac y Windows. En PowerShell, una orden por línea.

## 1. Probar en el ordenador
`cd web`, `npm install`, `cd ..`, `node pruebas/tienda.test.js` (acaba en `TODO BIEN`), `node servidor-local.js`.
La persona hace una compra de mentira y la mira en `/panel`.

## 2. Poner los datos de la persona
Todo en `web/config.js`: nombre, lema, color, titular (nombre, NIF, dirección), contacto, productos, envío, promoción
(`promo: null` para quitarla), vale y devoluciones. Las fotos, en `web/img/` (cuadradas, PNG o JPG). Al acabar,
`ejemplo: false`. Pregunta los datos; no te inventes ninguno.

Ojo: `config.js` lo puede leer cualquiera que visite la web. No pongas nada privado.

Los textos de `/aviso-legal`, `/condiciones` y `/privacidad` son de ejemplo: tiene que revisarlos su gestor.

## 3. Supabase (los pedidos)
1. La persona crea un proyecto en supabase.com (región de Europa).
2. SQL Editor: pegar entero `supabase/tienda.sql` y ejecutar.
3. Quién entra al panel, con su correo de Google:
   `insert into public.panel_permitidos (correo) values ('…');`
4. Entrada con Google: *Authentication → Providers → Google*, activarlo (pide un «OAuth client» de Google Cloud; la
   propia pantalla de Supabase explica cómo sacarlo, y la persona pega allí su secreto). En *URL Configuration →
   Redirect URLs*, añadir `https://<su-dominio>/panel`.

## 4. Vercel (publicar)
Desde la carpeta `web/`: `npm i -g vercel`, `vercel login`, `vercel link`, `vercel deploy --prod`.
Publica siempre desde `web/`: ahí está `.vercelignore`, que impide subir `.env` y pedidos de prueba.

En Windows no mandes valores a `vercel env add` por una tubería de PowerShell (les mete saltos de línea y otra
codificación): escríbelos cuando los pida, usa la web de Vercel o `herramientas/poner-claves.mjs`, que los manda en UTF-8.

Variables que no son secretas (`vercel env add NOMBRE production`, o en la web de Vercel):

| Variable | Qué es |
|---|---|
| `SUPABASE_URL` | la dirección del proyecto de Supabase |
| `SUPABASE_ANON_KEY` | la clave pública (`publishable` o `anon`) |
| `SITIO` | la dirección de la web, `https://…`, sin barra al final |

## 5. Stripe (cobrar)
Empieza **en modo prueba**.
1. *Developers → API keys → Create restricted key*: **Checkout Sessions: escritura** y **Refunds: escritura**. Nada más.
2. *Developers → Webhooks → Add endpoint*: `https://<su-dominio>/api/pagado`, eventos `checkout.session.completed`,
   `checkout.session.async_payment_succeeded` y `charge.refunded`.
3. La persona pone las tres claves secretas en **su** terminal, desde `web/`:
   `node ../herramientas/poner-claves.mjs`
4. Vuelve a publicar.

Prueba con **la clave restringida**, no con la completa: así se ve antes si falta un permiso.
Si usa vale de descuento, créalo también en Stripe (*Product catalog → Coupons*, con el mismo código).

## 6. Conectar el envío de los correos
La plantilla **no trae** la parte que envía. Para conectarla hay que añadir `web/api/_envio.js`: una función que recibe
`{para, copia, responder, asunto, html, texto, adjunto, pdf}` y devuelve una promesa. La persona elige con qué servicio
de correo. Hasta entonces, cada pedido queda apuntado «sin-envio» y se reenvía desde el panel.
Para ensayar, `CORREO_PRUEBA=su-correo` manda todo ahí y a ningún cliente.

## 7. Comprobar y abrir
| Clave de Stripe | `CESTA` | Quién ve la cesta | ¿Cobra? |
|---|---|---|---|
| de prueba | cualquiera | todos | no |
| real | sin poner | solo quien entra con `?cesta=prueba` | **sí** |
| real | `abierta` | todos | **sí** |

1. `https://<su-dominio>/api/pagar` dice `"cesta":"prueba"`. Si dice `false`, falta una variable.
2. Comprar con la tarjeta `4242 4242 4242 4242`, fecha futura y cualquier CVC.
3. El pedido sale en `/panel`. Si Stripe cobra y no sale: en Stripe, *Webhooks*, mira la respuesta. `400 firma` es el
   `whsec_` mal pegado; vuelve a ponerlo con el guion.
4. Devolverlo desde el panel.
5. Para vender: clave y webhook **reales** (el `whsec_` es otro), `ejemplo: false`, publicar, comprar algo barato de
   verdad con `?cesta=prueba`, devolverlo, y solo entonces `CESTA=abierta` y publicar.

Con la clave real el panel solo enseña pedidos reales: **un pedido de prueba o de mentira no sale**. No es un fallo.

## Pago de mentira en internet (opcional)
Sin claves de Stripe y con `PAGO=ficticio`, la web publicada deja ensayar sin cobrar. Cualquiera que entre puede crear
pedidos de prueba: quítalo al terminar.
