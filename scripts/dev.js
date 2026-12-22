// Ouvre Electron sur le serveur de développement Angular (rechargement à chaud).
const { spawn } = require('node:child_process');
const electron = require('electron');

spawn(electron, ['.'], { stdio: 'inherit', env: { ...process.env, NEMAUSA_DEV_URL: 'http://localhost:4200' } }).on('exit', (code) =>
  process.exit(code ?? 0),
);
