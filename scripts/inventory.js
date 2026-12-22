// Liste les bibliothèques installées pour le contrôle de sécurité.
// L'application compilée n'embarque pas package-lock.json : on en garde l'essentiel.
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
const seen = new Map();
for (const [location, info] of Object.entries(lock.packages)) {
  if (!location || info.link || !info.version) continue;
  const name = info.name ?? location.slice(location.lastIndexOf('node_modules/') + 'node_modules/'.length);
  // Electron est déclaré comme outil (electron-builder l'exige) mais c'est bien lui qui fait tourner l'app.
  const runtime = name === 'electron' || !(info.dev || info.devOptional);
  const key = `${name}@${info.version}`;
  seen.set(key, { name, version: info.version, runtime: runtime || Boolean(seen.get(key)?.runtime) });
}
fs.writeFileSync(path.join(root, 'electron', 'inventory.json'), JSON.stringify([...seen.values()]));
