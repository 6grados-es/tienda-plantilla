// La tienda en tu ordenador, para ensayar:  node servidor-local.js   →  http://localhost:4321
// Sin Stripe ni Supabase: el pago es de mentira, los pedidos se guardan en datos-locales/ y los correos, como borradores.
const http = require('http');
const fs = require('fs');
const path = require('path');

const WEB = path.join(__dirname, 'web');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };

function crea() {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      let ruta = decodeURIComponent(url.pathname);
      const api = ruta.match(/^\/api\/([a-z][a-z-]*)$/);
      if (api) {
        const f = path.join(WEB, 'api', api[1] + '.js');
        if (!fs.existsSync(f)) { res.statusCode = 404; return res.end(); }
        const fn = require(f), trozos = [];
        for await (const t of req) { trozos.push(t); if (trozos.reduce((n, x) => n + x.length, 0) > 1e6) { res.statusCode = 413; return res.end(); } }
        const crudo = Buffer.concat(trozos);
        req.rawBody = crudo;
        req.body = crudo.toString('utf8');
        return await fn(req, res);
      }
      if (ruta === '/') ruta = '/index';
      if (!path.extname(ruta)) ruta += '.html';
      const f = path.join(WEB, path.normalize(ruta));
      // nada de fuera de web/, ni el código del servidor
      if (!f.startsWith(WEB + path.sep) || /[\\/](api|node_modules)[\\/]/.test(f) || path.basename(f).startsWith('.') || !TIPOS[path.extname(f)] || !fs.existsSync(f)) { res.statusCode = 404; return res.end('No existe'); }
      res.setHeader('Content-Type', TIPOS[path.extname(f)]);
      res.end(fs.readFileSync(f));
    } catch (e) {
      console.error(e.message);
      res.statusCode = 500; res.end();
    }
  });
}

if (require.main === module) {
  process.env.TIENDA_LOCAL = '1';
  const puerto = Number(process.env.PUERTO || 4321);
  // solo escucha en tu ordenador
  crea().listen(puerto, '127.0.0.1', () => console.log('Tu tienda: http://localhost:' + puerto + '\nEl panel:  http://localhost:' + puerto + '/panel'));
}
module.exports = { crea };
