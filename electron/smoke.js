'use strict';
const fs = require('node:fs');
const path = require('node:path');

/**
 * Test d'ouverture lancé par la CI : `Nemausa.exe --smoke-test=<dossier>`.
 * Ouvre la vraie fenêtre, vérifie qu'elle fonctionne, enregistre une capture puis quitte.
 */
const smokeDir = () => process.argv.find((arg) => arg.startsWith('--smoke-test='))?.slice('--smoke-test='.length) ?? null;

const PROBE = `(async () => {
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  const until = async (name, test) => {
    for (let i = 0; i < 80; i++) { if (await test()) return; await wait(500); }
    throw new Error('Délai dépassé : ' + name);
  };
  await until('interface', () => document.querySelector('app-sky time')?.textContent.trim());
  await until('ressources du PC', () => document.querySelector('app-resources .mesure'));
  await until('police', () => document.fonts.check('600 20px "Mona Sans Variable"'));
  const api = window.nemausa;
  const library = await api.scan();
  await until('contrôle de sécurité', async () => !(await api.security()).checking);
  const security = await api.security();
  if (!security.result) throw new Error('Contrôle de sécurité : ' + security.error);
  const processes = await api.processes();
  if (!processes.length) throw new Error('Liste des applications vide');
  const { programs } = await api.programs();
  if (!programs.some((p) => p.canUninstall)) throw new Error('Aucun programme désinstallable trouvé');
  const cleanup = await api.scanCleanup();
  return {
    programs: programs.length,
    withoutUninstaller: programs.filter((p) => !p.canUninstall).map((p) => p.name),
    temp: cleanup.temp.map((c) => c.id + ' ' + Math.round(c.size / 1048576) + ' Mo').join(', '),
    forgotten: cleanup.forgotten.map((f) => f.id),
    launchers: library.launchers.length,
    games: library.games.length,
    libraries: security.result.count,
    appFindings: security.result.findings.filter((f) => f.runtime).length,
    weather: await api.weather().then((w) => w.current.temperature + ' °C', (e) => 'indisponible : ' + e.message),
    update: (await api.update()).status,
    gauges: document.querySelectorAll('app-resources .mesure').length,
  };
})()`;

// Ouvre les deux vues de l'onglet Nettoyage, sans rien supprimer.
const CLEANING = `(async () => {
  const until = async (test) => { for (let i = 0; i < 120 && !test(); i++) await new Promise((done) => setTimeout(done, 500)); if (!test()) throw new Error('Onglet Nettoyage vide'); };
  document.querySelector('nav [data-tab="nettoyage"]').click();
  await until(() => document.querySelector('app-cleaning .programme'));
})()`;
const FILES = `(async () => {
  document.querySelector('app-cleaning [data-vue="fichiers"]').click();
  for (let i = 0; i < 120 && !document.querySelector('app-cleaning .categorie'); i++) await new Promise((done) => setTimeout(done, 500));
  if (!document.querySelector('app-cleaning .categorie')) throw new Error('Analyse des fichiers sans résultat');
})()`;

// Passe au thème de Noël par les Réglages, comme le ferait une personne.
const CHRISTMAS = `(async () => {
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  document.querySelector('app-settings .ouvrir').click();
  await wait(1000);
  document.querySelector('app-settings input[value="noel"]').click();
  await wait(1000);
  const { theme } = await window.nemausa.settings();
  if (theme !== 'noel' || document.documentElement.dataset.theme !== 'noel') throw new Error("Le thème de Noël ne s'applique pas");
  document.querySelector('app-settings dialog').close();
  await wait(1000);
})()`;

async function runSmokeTest(app, win, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const finish = (report, code) => {
    fs.writeFileSync(path.join(dir, 'rapport.json'), JSON.stringify(report, null, 2));
    app.exit(code);
  };
  const timer = setTimeout(() => finish({ ok: false, error: 'Aucune réponse après 4 minutes' }, 1), 240000);
  try {
    const details = await win.webContents.executeJavaScript(PROBE);
    const capture = async (name) => fs.writeFileSync(path.join(dir, name), (await win.webContents.capturePage()).toPNG());
    await capture('capture.png');
    await win.webContents.executeJavaScript(CLEANING);
    await capture('capture-programmes.png');
    await win.webContents.executeJavaScript(FILES);
    await capture('capture-fichiers.png');
    await win.webContents.executeJavaScript(CHRISTMAS);
    await capture('capture-noel.png');
    clearTimeout(timer);
    finish({ ok: true, version: app.getVersion(), ...details }, 0);
  } catch (error) {
    clearTimeout(timer);
    finish({ ok: false, error: String(error?.message ?? error) }, 1);
  }
}

module.exports = { smokeDir, runSmokeTest };
