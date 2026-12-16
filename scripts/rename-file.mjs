import { copyFileSync } from 'node:fs';
copyFileSync('dist-file/index.html', 'Nebenkosten-Rechner.html');
console.log('✓ Nebenkosten-Rechner.html erstellt – per Doppelklick im Browser öffnen.');
