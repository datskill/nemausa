'use strict';
const { app, BrowserWindow, Menu, Notification, Tray, dialog, globalShortcut, ipcMain, nativeImage, net, protocol, shell } = require('electron');
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { Store } = require('./store');
const { getWeather } = require('./weather');
const { SystemMonitor, topProcesses } = require('./system');
const { scan, localSteamArt } = require('./hub');
const { PlaytimeTracker, runningPrograms, POLL } = require('./playtime');
const { readInstalled, toPrograms, startUninstaller } = require('./programs');
const { scanTemp, cleanTemp, scanForgotten, isRemovable } = require('./cleanup');
const { THEMES, isTheme, themeOf } = require('./themes');
const { Updater } = require('./updater');
const { smokeDir, runSmokeTest } = require('./smoke');
const { checkLibraries, worthNotifying } = require('./security');

const DEV_URL = !app.isPackaged && process.env.NEMAUSA_DEV_URL;
const UI = path.join(__dirname, '..', 'dist', 'nemausa', 'browser');
const ICON = path.join(__dirname, 'assets', process.platform === 'win32' ? 'icon.ico' : 'icon.png');
const SHORTCUT = 'Control+Alt+N';
const GAME_FILES = ['.exe', '.lnk', '.url'];
const IMAGES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
const MIME = { ...IMAGES, '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
const CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'";

let win = null;
let tray = null;
let store = null;
let quitting = false;
let tracker = null;
let updater = null;

const send = (channel, value) => {
  if (win && !win.isDestroyed()) win.webContents.send(channel, value);
};

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

/* ---------- Bibliothèque de jeux ---------- */

const allEntries = () => [...(store.data.scan ?? []), ...store.data.manual];
const findEntry = (id) => allEntries().find((entry) => entry.id === id);

/** Ce que l'interface reçoit : ni chemin ni commande, seulement de quoi afficher. */
function library() {
  const { favorites, hidden, lastPlayed, covers, playtime } = store.data;
  const entries = allEntries().filter((entry) => !hidden.includes(entry.id));
  const view = (entry) => ({
    id: entry.id,
    name: entry.name,
    source: entry.source,
    // Steam connaît le total depuis l'achat ; ailleurs, c'est notre propre mesure.
    minutes: entry.minutes || Math.floor((playtime.totals[entry.id] ?? 0) / 60),
    running: tracker.running.includes(entry.id),
    lastPlayed: Math.max(entry.lastPlayed ?? 0, lastPlayed[entry.id] ?? 0),
    favorite: favorites.includes(entry.id),
    hasCover: Boolean(covers[entry.id]) || entry.cover?.type === 'steam',
    coverVersion: covers[entry.id]?.at ?? 0,
  });
  return {
    scanned: store.data.scan !== null,
    launchers: entries.filter((e) => e.kind === 'launcher').map(view),
    games: entries.filter((e) => e.kind === 'game').map(view),
    hiddenCount: hidden.length,
  };
}

async function launch(id) {
  const entry = findEntry(id);
  if (!entry) throw new Error('Ce jeu ne figure plus dans la bibliothèque.');
  const { type, target } = entry.launch;
  if (type === 'uri') await shell.openExternal(target);
  else if (type === 'app') {
    spawn('explorer.exe', [`shell:AppsFolder\\${target}`], { detached: true, stdio: 'ignore' })
      .on('error', () => {})
      .unref();
  } else {
    // openPath passe par Windows : la demande d'administrateur de certains lanceurs s'affiche normalement.
    const error = await shell.openPath(target);
    if (error) throw new Error(`Windows n'a pas pu ouvrir ${entry.name}. Vérifie qu'il est toujours installé.`);
  }
  store.data.lastPlayed[id] = Date.now();
  store.save();
  if (store.data.settings.minimizeOnLaunch) win?.minimize();
  return library();
}

function addFiles(files) {
  const valid = files.filter((f) => typeof f === 'string' && GAME_FILES.includes(path.extname(f).toLowerCase()) && fs.existsSync(f));
  for (const file of valid) {
    const id = `manual:${crypto.createHash('sha1').update(file.toLowerCase()).digest('hex').slice(0, 12)}`;
    store.data.hidden = store.data.hidden.filter((h) => h !== id);
    if (findEntry(id)) continue;
    store.data.manual.push({
      id,
      kind: 'game',
      name: path.basename(file, path.extname(file)),
      source: 'Ajouté à la main',
      launch: { type: 'file', target: file },
      cover: { type: 'icon', file },
    });
  }
  store.save();
  refreshTracker();
  return { added: valid.length, library: library() };
}

/* ---------- Temps de jeu ---------- */

function shortcutTarget(file) {
  if (path.extname(file).toLowerCase() !== '.lnk') return file;
  try {
    return shell.readShortcutLink(file).target || file;
  } catch {
    return file;
  }
}

/** À rappeler quand la bibliothèque change, pour savoir quels programmes surveiller. */
function refreshTracker() {
  const games = allEntries()
    .filter((entry) => entry.kind === 'game' && !store.data.hidden.includes(entry.id))
    .map((entry) => {
      const exe = entry.launch.type === 'file' ? shortcutTarget(entry.launch.target) : null;
      const dir = entry.dir ?? (exe && path.extname(exe).toLowerCase() === '.exe' ? path.dirname(exe) : null);
      return { id: entry.id, name: entry.name, exe, dir };
    });
  tracker.setGames(games).catch((error) => console.error('Suivi du temps de jeu', error));
}

/** Une lecture légère par minute, y compris pendant une partie : c'est elle qui compte le temps. */
function startTracking() {
  const poll = async () => {
    const programs = await runningPrograms();
    if (programs && tracker.record(programs)) send('playtime:changed', tracker.view());
    setTimeout(poll, POLL);
  };
  setTimeout(poll, 5000);
}

/* ---------- Sécurité des bibliothèques ---------- */

const DAY = 24 * 60 * 60 * 1000;
let security = { checking: false, error: null };
const securityView = () => ({ ...security, result: store.data.security });

function readInventory() {
  try {
    return JSON.parse(fs.readFileSync(path.join(__dirname, 'inventory.json'), 'utf8'));
  } catch {
    return [];
  }
}

function notifySecurity(findings) {
  if (!findings.length || !Notification.isSupported()) return;
  const [first] = findings;
  const notification = new Notification({
    title: findings.length === 1 ? `Faille connue dans ${first.name}` : `${findings.length} nouvelles failles connues`,
    body: findings.length === 1 ? first.title : [...new Set(findings.map((f) => f.name))].join(', '),
    icon: ICON,
  });
  notification.on('click', () => {
    showWindow();
    send('app:tab', 'securite');
  });
  notification.show();
}

async function checkSecurity() {
  if (security.checking) return securityView();
  security = { checking: true, error: null };
  send('security:changed', securityView());
  try {
    const result = await checkLibraries({
      fetch: (...args) => net.fetch(...args),
      inventory: readInventory(),
      electronVersion: process.versions.electron,
      previous: store.data.security?.findings,
    });
    const fresh = worthNotifying(result.findings, store.data.securitySeen);
    store.data.security = result;
    store.data.securitySeen = result.findings.map((f) => f.id);
    store.save();
    security = { checking: false, error: null };
    notifySecurity(fresh);
  } catch (error) {
    // L'ancien résultat reste affiché, avec sa date et la raison de l'échec.
    security = { checking: false, error: error.message };
  }
  send('security:changed', securityView());
  return securityView();
}

/** Contrôle à chaque lancement, puis toutes les 24 h ; un échec est retenté l'heure suivante. */
function startSecurityChecks() {
  void checkSecurity();
  setInterval(() => {
    if (security.error || Date.now() - (store.data.security?.checkedAt ?? 0) >= DAY) void checkSecurity();
  }, 60 * 60 * 1000);
}

/* ---------- Programmes et nettoyage ---------- */

let programs = [];
let forgotten = [];
/** Désinstallations ouvertes, en attente de confirmation par la disparition du programme. */
const uninstalling = new Map();

const formatSize = (bytes) =>
  bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Go` : `${Math.round(bytes / 1024 ** 2).toLocaleString('fr-FR')} Mo`;

async function confirm(message, detail, action) {
  const { response } = await dialog.showMessageBox(win, {
    type: 'warning',
    title: 'Nemausa',
    message,
    detail,
    buttons: [action, 'Annuler'],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
  });
  return response === 0;
}

async function listPrograms() {
  const { apps } = await readInstalled();
  if (!apps.length && process.platform === 'win32') throw new Error('Windows n\'a pas renvoyé la liste des programmes. Réessaie.');
  programs = toPrograms(apps);
  const removed = [...uninstalling].filter(([id]) => !programs.some((p) => p.id === id)).map(([, name]) => name);
  for (const id of [...uninstalling.keys()]) if (!programs.some((p) => p.id === id)) uninstalling.delete(id);
  if (removed.length) {
    // Retenu pour proposer ensuite les dossiers que ces programmes ont laissés.
    store.data.uninstalled = [...new Set([...store.data.uninstalled, ...removed])].slice(-50);
    store.save();
  }
  return {
    removed,
    programs: programs.map(({ icon: file, uninstaller, ...p }) => ({ ...p, hasIcon: Boolean(file), canUninstall: Boolean(uninstaller) })),
  };
}

async function uninstall(id) {
  const program = programs.find((p) => p.id === id);
  if (!program?.uninstaller) throw new Error('Ce programme se désinstalle depuis les paramètres de Windows.');
  if (!(await confirm(`Désinstaller ${program.name} ?`, 'Le désinstalleur du programme va s\'ouvrir. Suis ses instructions pour terminer.', 'Désinstaller'))) return false;
  await startUninstaller(program.uninstaller);
  uninstalling.set(id, program.name);
  return true;
}

const forgottenView = () => forgotten.map(({ file, ...folder }) => folder);

async function scanCleanup() {
  const temp = await scanTemp();
  if (process.platform !== 'win32') return { temp, forgotten: [] };
  forgotten = await scanForgotten({
    installed: await readInstalled(),
    games: allEntries().map((entry) => entry.name),
    uninstalled: store.data.uninstalled,
  });
  return { temp, forgotten: forgottenView() };
}

async function runCleanTemp(ids) {
  const chosen = Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : [];
  if (!chosen.length) return null;
  const bin = chosen.includes('corbeille') ? ' La corbeille sera vidée : son contenu ne pourra plus être récupéré.' : '';
  if (!(await confirm('Supprimer définitivement ces fichiers ?', `Les fichiers encore utilisés par un programme seront laissés en place.${bin}`, 'Supprimer'))) return null;
  return cleanTemp(chosen);
}

async function trashForgotten(ids) {
  const chosen = forgotten.filter((f) => Array.isArray(ids) && ids.includes(f.id));
  if (!chosen.length) return null;
  const names = chosen.slice(0, 12).map((f) => `${f.name} (${formatSize(f.size)}${f.saves ? ', sauvegardes possibles' : ''})`);
  if (chosen.length > 12) names.push(`et ${chosen.length - 12} autres`);
  const title = chosen.length === 1 ? 'Mettre ce dossier à la corbeille ?' : `Mettre ces ${chosen.length} dossiers à la corbeille ?`;
  if (!(await confirm(title, `${names.join('\n')}\n\nTu pourras les restaurer depuis la corbeille tant qu'elle n'est pas vidée.`, 'Mettre à la corbeille'))) return null;
  let moved = 0;
  let size = 0;
  for (const folder of chosen) {
    if (!(await isRemovable(folder.file))) continue;
    try {
      // Windows refuse si le dossier est trop gros pour la corbeille : il n'est alors pas supprimé.
      await shell.trashItem(folder.file);
      moved++;
      size += folder.size;
      forgotten = forgotten.filter((f) => f !== folder);
    } catch {
      // dossier utilisé ou trop gros : il reste dans la liste
    }
  }
  return { moved, size, failed: chosen.length - moved, forgotten: forgottenView() };
}

/* ---------- Images ---------- */

const notFound = () => new Response(null, { status: 404 });
const fileResponse = (file, headers = {}) =>
  new Response(fs.readFileSync(file), {
    headers: { 'Content-Type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream', ...headers },
  });

/** `cover` : jaquette verticale, `hero` : grande image large. Un choix manuel remplace les deux. */
async function art(id, kind) {
  const entry = findEntry(id);
  if (!entry) return notFound();
  const custom = store.data.covers[id];
  if (custom && fs.existsSync(custom.file)) return fileResponse(custom.file);
  if (entry.cover?.type !== 'steam') return notFound();

  const local = localSteamArt(entry.cover, kind);
  if (local) return fileResponse(local);
  const { appId } = entry.cover;
  const cached = path.join(app.getPath('userData'), 'covers', kind === 'cover' ? `steam-${appId}.jpg` : `steam-${appId}-large.jpg`);
  if (!fs.existsSync(cached)) {
    const name = kind === 'cover' ? 'library_600x900.jpg' : 'library_hero.jpg';
    const response = await net.fetch(`https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}/${name}`);
    if (!response.ok) return notFound();
    fs.mkdirSync(path.dirname(cached), { recursive: true });
    fs.writeFileSync(cached, Buffer.from(await response.arrayBuffer()));
  }
  return fileResponse(cached);
}

async function icon(id) {
  let file = findEntry(id)?.cover?.file ?? programs.find((p) => p.id === id)?.icon;
  if (!file) return notFound();
  if (path.extname(file).toLowerCase() === '.lnk') {
    try {
      const link = shell.readShortcutLink(file);
      file = (link.icon && path.extname(link.icon).toLowerCase() === '.exe' && link.icon) || link.target || file;
    } catch {
      // raccourci illisible : on garde son icône générique
    }
  }
  const image = await app.getFileIcon(file, { size: 'large' });
  return image.isEmpty() ? notFound() : new Response(image.toPNG(), { headers: { 'Content-Type': 'image/png' } });
}

async function serve(request) {
  try {
    const url = new URL(request.url);
    const pathname = decodeURIComponent(url.pathname);
    if (pathname.startsWith('/cover/')) return await art(pathname.slice(7), 'cover');
    if (pathname.startsWith('/hero/')) return await art(pathname.slice(6), 'hero');
    if (pathname.startsWith('/icon/')) return await icon(pathname.slice(6));
    const file = path.join(UI, pathname === '/' ? 'index.html' : pathname);
    if (!file.startsWith(UI + path.sep) || !fs.existsSync(file)) return notFound();
    return fileResponse(file, { 'Content-Security-Policy': CSP });
  } catch {
    return notFound();
  }
}

/* ---------- Échanges avec l'interface ---------- */

function handle(channel, listener) {
  ipcMain.handle(channel, (event, ...args) => {
    const origin = event.senderFrame?.url ?? '';
    if (!origin.startsWith('app://nemausa/') && !(DEV_URL && origin.startsWith(DEV_URL))) {
      throw new Error('Origine refusée');
    }
    return listener(...args);
  });
}

const settings = () => ({
  ...store.data.settings,
  theme: themeOf(store.data.settings),
  autostart: app.isPackaged && app.getLoginItemSettings().openAtLogin,
  autostartAvailable: app.isPackaged,
  version: app.getVersion(),
  shortcut: 'Ctrl + Alt + N',
  shortcutActive: globalShortcut.isRegistered(SHORTCUT),
});

function registerHandlers() {
  handle('weather:get', (force) => getWeather({ fetch: (...a) => net.fetch(...a), store, force: force === true }));
  handle('system:processes', () => topProcesses());

  handle('hub:list', () => library());
  handle('hub:scan', async () => {
    store.data.scan = await scan();
    store.save();
    refreshTracker();
    return library();
  });
  handle('hub:launch', (id) => launch(id));
  handle('hub:pick', async () => {
    const { filePaths } = await dialog.showOpenDialog(win, {
      title: 'Ajouter des jeux',
      buttonLabel: 'Ajouter',
      properties: ['openFile', 'multiSelections', 'dontAddToRecent', 'noResolveAliases'],
      filters: [{ name: 'Jeux et raccourcis', extensions: GAME_FILES.map((e) => e.slice(1)) }],
    });
    return addFiles(filePaths);
  });
  handle('hub:add', (files) => addFiles(Array.isArray(files) ? files : []));
  handle('hub:favorite', (id) => {
    const { favorites } = store.data;
    store.data.favorites = favorites.includes(id) ? favorites.filter((f) => f !== id) : [...favorites, id];
    store.save();
    return library();
  });
  handle('hub:cover', async (id) => {
    if (!findEntry(id)) return library();
    const { filePaths } = await dialog.showOpenDialog(win, {
      title: 'Choisir une jaquette',
      properties: ['openFile'],
      filters: [{ name: 'Images', extensions: Object.keys(IMAGES).map((e) => e.slice(1)) }],
    });
    if (filePaths[0]) {
      const name = crypto.createHash('sha1').update(id).digest('hex').slice(0, 16);
      const file = path.join(app.getPath('userData'), 'covers', name + path.extname(filePaths[0]).toLowerCase());
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.copyFileSync(filePaths[0], file);
      store.data.covers[id] = { file, at: Date.now() };
      store.save();
    }
    return library();
  });
  handle('hub:remove', (id) => {
    // Un ajout manuel disparaît ; un jeu détecté est masqué, sinon il reviendrait à la prochaine recherche.
    if (store.data.manual.some((m) => m.id === id)) store.data.manual = store.data.manual.filter((m) => m.id !== id);
    else if (findEntry(id) && !store.data.hidden.includes(id)) store.data.hidden.push(id);
    store.save();
    refreshTracker();
    return library();
  });
  handle('hub:restore', () => {
    store.data.hidden = [];
    store.save();
    refreshTracker();
    return library();
  });

  handle('playtime:get', () => tracker.view());
  handle('security:get', () => securityView());
  handle('security:check', () => checkSecurity());
  handle('security:open', (ghsa) => {
    // Seule une alerte affichée peut être ouverte dans le navigateur.
    const known = store.data.security?.findings.find((f) => f.ghsa && f.ghsa === ghsa);
    if (known) return shell.openExternal(`https://github.com/advisories/${known.ghsa}`);
  });

  handle('programs:list', () => listPrograms());
  handle('programs:uninstall', (id) => uninstall(id));
  handle('programs:windows', () => shell.openExternal('ms-settings:appsfeatures'));
  handle('cleanup:scan', () => scanCleanup());
  handle('cleanup:temp', (ids) => runCleanTemp(ids));
  handle('cleanup:trash', (ids) => trashForgotten(ids));
  handle('cleanup:show', (id) => {
    const folder = forgotten.find((f) => f.id === id);
    if (folder) shell.showItemInFolder(folder.file);
  });

  handle('update:get', () => updater.state);
  handle('update:check', () => updater.check());
  handle('update:install', () => {
    quitting = true;
    updater.install();
  });

  handle('settings:get', () => settings());
  handle('settings:set', (change) => {
    for (const key of ['closeToTray', 'minimizeOnLaunch']) {
      if (typeof change?.[key] === 'boolean') store.data.settings[key] = change[key];
    }
    if (isTheme(change?.theme)) store.data.settings.theme = change.theme;
    if (typeof change?.autostart === 'boolean' && app.isPackaged) {
      app.setLoginItemSettings({ openAtLogin: change.autostart });
    }
    store.save();
    return settings();
  });
}

/* ---------- Fenêtre ---------- */

function showWindow() {
  if (!win) return createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function createWindow() {
  const theme = themeOf(store.data.settings);
  win = new BrowserWindow({
    width: 1320,
    height: 900,
    minWidth: 900,
    minHeight: 700,
    show: false,
    backgroundColor: THEMES[theme],
    icon: ICON,
    title: 'Nemausa',
    titleBarStyle: 'hidden',
    // Boutons de fenêtre posés directement sur le ciel.
    titleBarOverlay: { color: '#00000000', symbolColor: '#ffffff', height: 40 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      additionalArguments: [`--nemausa-theme=${theme}`],
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  if (!DEV_URL) win.webContents.on('will-navigate', (event) => event.preventDefault());
  win.once('ready-to-show', () => win.show());
  win.on('close', (event) => {
    if (quitting || !store.data.settings.closeToTray) return;
    event.preventDefault();
    win.hide();
  });
  win.on('closed', () => (win = null));
  win.loadURL(DEV_URL || 'app://nemausa/');
}

function createTray() {
  tray = new Tray(nativeImage.createFromPath(ICON));
  tray.setToolTip('Nemausa');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Ouvrir Nemausa', click: showWindow },
      { type: 'separator' },
      { label: 'Quitter', click: () => app.quit() },
    ]),
  );
  tray.on('click', showWindow);
}

/** Mesure toutes les 2 s, uniquement quand la fenêtre est visible. */
function startMonitoring() {
  const monitor = new SystemMonitor();
  const tick = async () => {
    if (win?.isVisible() && !win.isMinimized()) {
      try {
        send('system:tick', await monitor.read());
      } catch (error) {
        console.error('Mesure impossible', error);
      }
    }
    setTimeout(tick, 2000);
  };
  setTimeout(tick, 500);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.setAppUserModelId('fr.nemausa.app');
  app.on('second-instance', showWindow);
  app.on('before-quit', () => (quitting = true));
  app.on('will-quit', () => globalShortcut.unregisterAll());
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(() => {
    store = new Store(path.join(app.getPath('userData'), 'nemausa.json'));
    tracker = new PlaytimeTracker(store);
    refreshTracker();
    const smoke = smokeDir();
    updater = new Updater({
      // Chargé seulement dans l'app installée : en développement, il n'y a rien à mettre à jour.
      autoUpdater: app.isPackaged ? require('electron-updater').autoUpdater : null,
      enabled: app.isPackaged && !smoke,
      onChange: (state) => send('update:changed', state),
    });
    protocol.handle('app', serve);
    Menu.setApplicationMenu(null);
    registerHandlers();
    createWindow();
    createTray();
    startMonitoring();
    startTracking();
    startSecurityChecks();
    updater.start();
    if (smoke) void runSmokeTest(app, win, smoke);
    globalShortcut.register(SHORTCUT, () => (win?.isVisible() && win.isFocused() ? win.hide() : showWindow()));
  });
}
