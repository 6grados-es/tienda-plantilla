# Tienda con cesta, pago y panel

- Instalar: sigue `INSTALAR.md`.
- Los datos del negocio van solo en `web/config.js`.
- El precio lo pone siempre el servidor (`web/api/_cuentas.js`); nada que venga del navegador decide cuánto se cobra.
- Antes de dar un cambio por bueno: `node pruebas/tienda.test.js` y `node pruebas/internet.test.js`.
- Nunca pidas claves en el chat ni las escribas en un archivo del repo.
