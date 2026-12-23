// Pone las claves secretas en Vercel sin que se vean ni pasen por ningún chat.
// Lo ejecutas TÚ en tu terminal (Mac o Windows), desde la carpeta web/:   node ../herramientas/poner-claves.mjs
// Antes: npm i -g vercel ; vercel login ; vercel link
// El valor se manda como UTF-8, sin salto de línea al final (PowerShell los añade si se hace a mano).
import { spawnSync } from 'node:child_process';
import readline from 'node:readline';
import { Writable } from 'node:stream';

const CLAVES = [
  ['STRIPE_SECRET', 'Clave restringida de Stripe (rk_test_… o rk_live_…)', /^(rk|sk)_(live|test)_\w+$/],
  ['STRIPE_WEBHOOK_SECRET', 'Signing secret del webhook (whsec_…)', /^whsec_\w+$/],
  ['SUPABASE_SERVICE_KEY', 'Clave secreta de Supabase (sb_secret_… o service_role)', /^[\w.-]{20,}$/],
];
const tty = process.stdin.isTTY;
let oculto = false;
const salida = new Writable({ write(t, c, fin) { if (!oculto) process.stdout.write(t, c); fin(); } });
const rl = readline.createInterface({ input: process.stdin, output: salida, terminal: !!tty });
const lineas = rl[Symbol.asyncIterator]();

async function pregunta(texto) {
  process.stdout.write(texto + ': ');
  oculto = true;
  const { value, done } = await lineas.next();
  oculto = false;
  process.stdout.write('\n');
  return done ? '' : value.trim();
}

console.log('Pega cada clave y pulsa Intro (no se ve al pegar). Intro en blanco = saltar.\n');
let fallos = 0;
for (const [nombre, texto, forma] of CLAVES) {
  let v = await pregunta(texto);
  while (v && !forma.test(v)) { console.log('  No tiene la forma esperada; vuelve a pegarla.'); v = await pregunta(texto); }
  if (!v) { console.log('  ' + nombre + ': saltada'); continue; }
  const r = spawnSync('vercel', ['env', 'add', nombre, 'production', '--force'], { input: Buffer.from(v, 'utf8'), shell: process.platform === 'win32', stdio: ['pipe', 'ignore', 'pipe'] });
  if (r.status === 0) console.log('  ' + nombre + ': puesta');
  else { fallos++; console.log('  ' + nombre + ': NO se pudo poner. ' + String(r.stderr || (r.error && r.error.message) || '').split(v).join('***').trim().split('\n').pop()); }
}
rl.close();
console.log('\nUna clave nueva no vale hasta que vuelves a publicar.');
process.exitCode = fallos ? 1 : 0;
