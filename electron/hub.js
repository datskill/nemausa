'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { parseVdf, dig } = require('./vdf');
const { powershellJson, asArray } = require('./powershell');

// Outils Steam qui ont un manifeste mais ne sont pas des jeux.
const STEAM_TOOLS = /^(steamworks common|steamvr|proton|steam linux runtime|wallpaper engine)/i;

const PF = '%ProgramFiles%';
const PF86 = '%ProgramFiles(x86)%';

/**
 * Lanceurs et jeux reconnus d'office.
 * `match` : nom dans « Applications installées », `exe` : chemins relatifs au dossier d'installation,
 * `paths` : emplacements habituels. Pour en ajouter un, il suffit d'une ligne ici.
 */
const KNOWN = [
  { id: 'battlenet', kind: 'launcher', name: 'Battle.net', match: /^battle\.net$/i, exe: ['Battle.net Launcher.exe'], paths: [`${PF86}\\Battle.net\\Battle.net Launcher.exe`] },
  { id: 'epic', kind: 'launcher', name: 'Epic Games', match: /^epic games launcher$/i, exe: ['Launcher\\Portal\\Binaries\\Win64\\EpicGamesLauncher.exe', 'Launcher\\Portal\\Binaries\\Win32\\EpicGamesLauncher.exe'], paths: [`${PF86}\\Epic Games\\Launcher\\Portal\\Binaries\\Win64\\EpicGamesLauncher.exe`, `${PF86}\\Epic Games\\Launcher\\Portal\\Binaries\\Win32\\EpicGamesLauncher.exe`, `${PF}\\Epic Games\\Launcher\\Portal\\Binaries\\Win64\\EpicGamesLauncher.exe`] },
  { id: 'gog', kind: 'launcher', name: 'GOG Galaxy', match: /^gog galaxy/i, exe: ['GalaxyClient.exe'], paths: [`${PF86}\\GOG Galaxy\\GalaxyClient.exe`] },
  { id: 'ea', kind: 'launcher', name: 'EA app', match: /^ea app$/i, exe: ['EA Desktop\\EALauncher.exe', 'EALauncher.exe'], paths: [`${PF}\\Electronic Arts\\EA Desktop\\EA Desktop\\EALauncher.exe`] },
  { id: 'ubisoft', kind: 'launcher', name: 'Ubisoft Connect', match: /^ubisoft connect$/i, exe: ['UbisoftConnect.exe'], paths: [`${PF86}\\Ubisoft\\Ubisoft Game Launcher\\UbisoftConnect.exe`] },
  { id: 'riot', kind: 'launcher', name: 'Riot Client', match: /^riot client$/i, exe: ['RiotClientServices.exe'], paths: ['%SystemDrive%\\Riot Games\\Riot Client\\RiotClientServices.exe'] },
  { id: 'rockstar', kind: 'launcher', name: 'Rockstar Games', match: /^rockstar games launcher$/i, exe: ['Launcher.exe'], paths: [`${PF}\\Rockstar Games\\Launcher\\Launcher.exe`] },
  { id: 'jagex', kind: 'launcher', name: 'Jagex Launcher', match: /^jagex launcher$/i, exe: ['JagexLauncher.exe'], paths: [`${PF86}\\Jagex Launcher\\JagexLauncher.exe`] },
  { id: 'xbox', kind: 'launcher', name: 'Xbox', folder: '%LOCALAPPDATA%\\Packages\\Microsoft.GamingApp_8wekyb3d8bbwe', appId: 'Microsoft.GamingApp_8wekyb3d8bbwe!Microsoft.Xbox.App' },
  { id: 'bdo', kind: 'game', name: 'Black Desert Online', match: /^black ?desert/i, exe: ['BlackDesertLauncher.exe'], paths: ['%SystemDrive%\\Pearlabyss\\BlackDesert\\BlackDesertLauncher.exe', `${PF86}\\Black Desert Online\\BlackDesertLauncher.exe`] },
  { id: 'ffxiv', kind: 'game', name: 'Final Fantasy XIV', match: /^final fantasy xiv/i, exe: ['boot\\ffxivboot.exe', 'ffxivboot.exe'], paths: [`${PF86}\\SquareEnix\\FINAL FANTASY XIV - A Realm Reborn\\boot\\ffxivboot.exe`] },
  { id: 'gw2', kind: 'game', name: 'Guild Wars 2', match: /^guild wars 2/i, exe: ['Gw2-64.exe'], paths: [`${PF}\\Guild Wars 2\\Gw2-64.exe`] },
  { id: 'poe2', kind: 'game', name: 'Path of Exile 2', match: /^path of exile 2/i, exe: ['PathOfExile.exe'], paths: [`${PF86}\\Grinding Gear Games\\Path of Exile 2\\PathOfExile.exe`] },
  { id: 'runelite', kind: 'game', name: 'RuneLite', match: /^runelite/i, exe: ['RuneLite.exe'], paths: ['%LOCALAPPDATA%\\RuneLite\\RuneLite.exe'] },
];

const REGISTRY_SCRIPT = `
$steam = (Get-ItemProperty 'HKCU:\\Software\\Valve\\Steam').SteamPath
$gog = @(Get-ChildItem 'HKLM:\\SOFTWARE\\WOW6432Node\\GOG.com\\Games' | ForEach-Object { $p = Get-ItemProperty $_.PSPath; [pscustomobject]@{ id="$($p.gameID)"; name="$($p.gameName)"; exe="$($p.exe)"; dependsOn="$($p.dependsOn)" } })
$apps = @(Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*' | Where-Object { $_.DisplayName } | ForEach-Object { [pscustomobject]@{ name="$($_.DisplayName)"; icon="$($_.DisplayIcon)"; dir="$($_.InstallLocation)" } })
ConvertTo-Json -Compress -Depth 4 ([pscustomobject]@{ steam="$steam"; gog=$gog; apps=$apps })`;

const readText = (file) => {
  try {
    return fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  } catch {
    return null;
  }
};
const readDir = (dir) => {
  try {
    return fs.readdirSync(dir);
  } catch {
    return [];
  }
};
const expand = (value, env) => value.replace(/%([^%]+)%/g, (_, name) => env[name] ?? '');
const sameName = (a, b) => {
  const clean = (s) => s.toLowerCase().replace(/\b(online|a realm reborn)\b|[^a-z0-9]/g, '');
  return clean(a) === clean(b);
};

function steamPlaytimes(steamDir) {
  const result = {};
  for (const user of readDir(path.join(steamDir, 'userdata'))) {
    const text = readText(path.join(steamDir, 'userdata', user, 'config', 'localconfig.vdf'));
    if (!text) continue;
    const apps = dig(parseVdf(text), 'UserLocalConfigStore', 'Software', 'Valve', 'Steam', 'apps') ?? {};
    for (const [appId, data] of Object.entries(apps)) {
      const minutes = Number(dig(data, 'Playtime')) || 0;
      const last = (Number(dig(data, 'LastPlayed')) || 0) * 1000;
      const known = result[appId] ?? { minutes: 0, last: 0 };
      result[appId] = { minutes: Math.max(known.minutes, minutes), last: Math.max(known.last, last) };
    }
  }
  return result;
}

function scanSteam(steamDir) {
  const text = steamDir && readText(path.join(steamDir, 'steamapps', 'libraryfolders.vdf'));
  if (!text) return [];
  const folders = Object.values(dig(parseVdf(text), 'libraryfolders') ?? {})
    .map((entry) => (typeof entry === 'string' ? entry : dig(entry, 'path')))
    .filter((dir) => dir && /[\\/]/.test(dir));
  const played = steamPlaytimes(steamDir);
  const games = new Map();
  for (const folder of new Set([steamDir, ...folders])) {
    const apps = path.join(folder, 'steamapps');
    for (const file of readDir(apps)) {
      if (!/^appmanifest_\d+\.acf$/.test(file)) continue;
      const state = dig(parseVdf(readText(path.join(apps, file)) ?? ''), 'AppState');
      const appId = dig(state, 'appid');
      const name = dig(state, 'name');
      if (!/^\d+$/.test(appId ?? '') || !name || STEAM_TOOLS.test(name)) continue;
      games.set(appId, {
        id: `steam:${appId}`,
        kind: 'game',
        name,
        source: 'Steam',
        launch: { type: 'uri', target: `steam://rungameid/${appId}` },
        dir: path.join(apps, 'common', dig(state, 'installdir') || name),
        minutes: played[appId]?.minutes ?? 0,
        lastPlayed: Math.max((Number(dig(state, 'LastPlayed')) || 0) * 1000, played[appId]?.last ?? 0),
        cover: { type: 'steam', appId, dir: steamDir },
      });
    }
  }
  return [...games.values()];
}

function scanEpic(programData) {
  const dir = path.join(programData, 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests');
  const games = [];
  for (const file of readDir(dir).filter((f) => f.endsWith('.item'))) {
    try {
      const m = JSON.parse(readText(path.join(dir, file)));
      if (!m.AppName || !m.DisplayName || !(m.AppCategories ?? []).includes('games')) continue;
      if (m.MainGameAppName && m.MainGameAppName !== m.AppName) continue; // contenu additionnel
      const app = [m.CatalogNamespace, m.CatalogItemId, m.AppName].filter(Boolean).join(':');
      games.push({
        id: `epic:${m.AppName}`,
        kind: 'game',
        name: m.DisplayName,
        source: 'Epic Games',
        launch: { type: 'uri', target: `com.epicgames.launcher://apps/${encodeURIComponent(app)}?action=launch&silent=true` },
        dir: m.InstallLocation,
        cover: { type: 'icon', file: path.join(m.InstallLocation ?? '', m.LaunchExecutable ?? '') },
      });
    } catch {
      // manifeste illisible ou en cours d'écriture : ignoré
    }
  }
  return games;
}

const scanGog = (entries) =>
  asArray(entries)
    .filter((g) => g.id && g.name && g.exe && !g.dependsOn)
    .map((g) => ({
      id: `gog:${g.id}`,
      kind: 'game',
      name: g.name,
      source: 'GOG',
      launch: { type: 'file', target: g.exe },
      dir: path.win32.dirname(g.exe),
      cover: { type: 'icon', file: g.exe },
    }));

function scanKnown(apps, env, exists = fs.existsSync) {
  const found = [];
  for (const known of KNOWN) {
    const base = { id: `known:${known.id}`, kind: known.kind, name: known.name, source: known.kind === 'game' ? 'PC' : '' };
    if (known.appId) {
      if (exists(expand(known.folder, env))) found.push({ ...base, launch: { type: 'app', target: known.appId } });
      continue;
    }
    const candidates = [];
    for (const app of asArray(apps).filter((a) => known.match.test(a.name.trim()))) {
      const icon = app.icon.replace(/^"|"$/g, '').replace(/"?,-?\d+$/, '');
      const dirs = [app.dir.replace(/^"|"$/g, ''), icon && path.win32.dirname(icon)].filter((d) => d && d !== '.');
      for (const dir of dirs) for (const exe of known.exe) candidates.push(path.win32.join(dir, exe));
    }
    candidates.push(...known.paths.map((p) => expand(p, env)));
    const target = candidates.find((file) => exists(file));
    // Le jeu peut être à côté du lanceur (FFXIV : « boot » et « game » sont voisins).
    const dir = target?.replace(/\\(boot\\)?[^\\]+$/i, '');
    if (target) found.push({ ...base, launch: { type: 'file', target }, dir, cover: { type: 'icon', file: target } });
  }
  return found;
}

function merge({ registry, env, exists }) {
  const steamDir = registry.steam ? path.normalize(registry.steam) : null;
  const store = [
    ...scanSteam(steamDir),
    ...scanEpic(env.ProgramData ?? 'C:\\ProgramData'),
    ...scanGog(registry.gog),
  ];
  // Un jeu connu déjà trouvé chez Steam ou Epic n'apparaît qu'une fois.
  const known = scanKnown(registry.apps, env, exists).filter(
    (k) => k.kind === 'launcher' || !store.some((g) => sameName(g.name, k.name)),
  );
  const steamExe = steamDir && path.join(steamDir, 'steam.exe');
  const steam =
    steamExe && fs.existsSync(steamExe)
      ? [{ id: 'known:steam', kind: 'launcher', name: 'Steam', source: '', launch: { type: 'file', target: steamExe }, cover: { type: 'icon', file: steamExe } }]
      : [];
  return [...steam, ...known, ...store];
}

async function scan(env = process.env) {
  if (process.platform !== 'win32') return [];
  const registry = (await powershellJson(REGISTRY_SCRIPT)) ?? { steam: '', gog: [], apps: [] };
  return merge({ registry, env });
}

const STEAM_ART = {
  cover: ['library_600x900.jpg', 'library_capsule.jpg', 'library_600x900_2x.jpg'],
  hero: ['library_hero.jpg', 'library_hero_2x.jpg'],
};

/** Image déjà téléchargée par Steam, quelle que soit la version de son cache. */
function localSteamArt({ dir, appId }, kind) {
  const cache = path.join(dir, 'appcache', 'librarycache');
  const names = STEAM_ART[kind];
  const appDir = path.join(cache, appId);
  const places = [appDir, ...readDir(appDir).map((sub) => path.join(appDir, sub))];
  const files = places.flatMap((place) => names.map((name) => path.join(place, name)));
  return [path.join(cache, `${appId}_${names[0]}`), ...files].find((f) => fs.existsSync(f)) ?? null;
}

module.exports = { scan, merge, scanSteam, scanEpic, scanGog, scanKnown, localSteamArt };
