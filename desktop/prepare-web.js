// Roda depois do `expo export -p web`.
// A versão web guarda as fontes dos ícones em web/assets/node_modules/..., mas o
// electron-builder sempre descarta pastas chamadas node_modules ao empacotar.
// Renomeamos para web/assets/_modules; o main.js traduz o caminho ao servir.
const fs = require('node:fs');
const path = require('node:path');

const assets = path.join(__dirname, 'web', 'assets');
const de = path.join(assets, 'node_modules');
const para = path.join(assets, '_modules');

if (!fs.existsSync(de)) {
  console.log('prepare-web: nada para renomear');
  process.exit(0);
}
fs.rmSync(para, { recursive: true, force: true });
fs.renameSync(de, para);
console.log('prepare-web: web/assets/node_modules -> web/assets/_modules');
