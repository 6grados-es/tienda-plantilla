// ¿Ha cambiado el código del que salió esta plantilla? Solo lo usa quien la mantiene.
//   node herramientas/comprobar-origen.mjs <carpeta del repo «origen-tienda»>     (antes: git fetch en esa carpeta)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const datos = JSON.parse(fs.readFileSync(new URL('../ORIGEN.json', import.meta.url), 'utf8'));
const carpeta = process.argv[2] || process.env.ORIGEN_TIENDA;
if (!carpeta) { console.log('Dime la carpeta del repo de origen.'); process.exit(2); }
let cambios = 0;
for (const o of datos.origen) {
  const salida = execFileSync('git', ['-C', carpeta, 'diff', '--name-only', o.commit, 'origin/' + o.rama, '--', ...o.archivos], { encoding: 'utf8' }).trim();
  if (salida) { cambios++; console.log('Han cambiado en ' + o.repo + ' desde ' + o.commit.slice(0, 7) + ':\n' + salida); }
  else console.log(o.repo + ': sin cambios desde ' + o.commit.slice(0, 7));
}
process.exit(cambios ? 1 : 0);
