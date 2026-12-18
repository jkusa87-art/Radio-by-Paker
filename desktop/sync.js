// Kopiuje wspólne pliki (../shared) do app/, żeby trafiły do paczki.
const fs = require('fs'), path = require('path');
const src = path.join(__dirname, '..', 'shared'), dst = path.join(__dirname, 'app');
fs.rmSync(dst, { recursive: true, force: true });
fs.cpSync(src, dst, { recursive: true });
console.log('Zsynchronizowano pliki wspólne.');
