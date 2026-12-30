'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { powershellJson } = require('./powershell');

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const FORGOTTEN = 180 * DAY;
const MAX_FILES = 400000;

const SAVES = /(^|[^a-z])(saves?|save ?games?|saved ?games?|sauvegardes?)([^a-z]|$)|\.(sav|save)$/i;

/**
 * Dossiers d'AppData jamais proposés : Windows, pilotes, identifiants, et outils de développement
 * dont le nom ne ressemble pas à celui du programme installé.
 */
const PROTECTED =
  /^(microsoft.*|windows.*|packages|package cache|programs|temp|tmp|nemausa.*|nvidia.*|amd.*|ati|intel.*|realtek.*|connecteddevicesplatform|comms|publishers|virtualstore|history|identitynexusintegration|placeholdertilelogofolder|elevateddiagnostics|diagnostics|d3dscache|crashdumps|peerdistrepub|application data|temporary internet files|credentials|crypto|protect|vault|gnupg|ssh|1password|bitwarden|keepass.*|npm|npm-cache|node.*|yarn|pnpm.*|nvm|pip|python|nuget|docker.*|adobe|mozilla|google)$/i;

/** Mesure un fichier ou un dossier. Ne suit jamais les liens, qui peuvent mener n'importe où. */
async function measure(target, budget = { left: MAX_FILES }) {
  const total = { size: 0, files: 0, touched: 0, modified: 0, saves: false, complete: true };
  const add = async (file) => {
    try {
      const s = await fs.lstat(file);
      total.files++;
      total.size += s.size;
      // Un installateur extrait des fichiers aux dates anciennes : seule la création trahit l'usage récent.
      total.touched = Math.max(total.touched, s.mtimeMs, s.ctimeMs, s.birthtimeMs);
      total.modified = Math.max(total.modified, s.mtimeMs, s.birthtimeMs);
    } catch {
      total.complete = false;
    }
  };
  const root = await fs.lstat(target).catch(() => null);
  if (!root || root.isSymbolicLink()) return { ...total, complete: false };
  if (!root.isDirectory()) {
    await add(target);
    return total;
  }
  total.touched = Math.max(root.mtimeMs, root.birthtimeMs);
  total.modified = root.birthtimeMs;
  const queue = [target];
  while (queue.length) {
    const dir = queue.pop();
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => null);
    if (!entries || (budget.left -= entries.length) < 0) {
      total.complete = false;
      continue;
    }
    const files = [];
    for (const entry of entries) {
      if (SAVES.test(entry.name)) total.saves = true;
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) queue.push(path.join(dir, entry.name));
      else files.push(path.join(dir, entry.name));
    }
    for (let i = 0; i < files.length; i += 64) await Promise.all(files.slice(i, i + 64).map(add));
  }
  return total;
}

/* ---------- Fichiers temporaires ---------- */

/** Emplacements fixes : rien ne vient de l'interface ni d'un réglage. */
function categories(env = process.env) {
  const local = env.LOCALAPPDATA;
  if (!local || !path.isAbsolute(local)) return [];
  return [
    { id: 'temp', name: 'Fichiers temporaires', detail: 'Restes d\'installations et de programmes, inutilisés depuis au moins 2 jours', age: 2 * DAY, checked: true, dirs: [path.join(local, 'Temp')] },
    { id: 'rapports', name: 'Rapports de plantage', detail: 'Enregistrés par Windows quand un programme se ferme brutalement', age: 2 * DAY, checked: true, dirs: [path.join(local, 'CrashDumps'), path.join(local, 'Microsoft', 'Windows', 'WER', 'ReportArchive'), path.join(local, 'Microsoft', 'Windows', 'WER', 'ReportQueue')] },
    { id: 'shaders', name: 'Cache graphique ancien', detail: 'Inutilisé depuis 30 jours. Un vieux jeu relancé peut saccader un peu, le temps de le recréer', age: 30 * DAY, checked: false, dirs: [path.join(local, 'NVIDIA', 'DXCache'), path.join(local, 'NVIDIA', 'GLCache'), path.join(local, 'D3DSCache')] },
  ];
}

/** Éléments d'un dossier temporaire dont tout le contenu est assez ancien. */
async function oldEntries({ dirs, age }, now) {
  const found = [];
  for (const dir of dirs) {
    const root = await fs.lstat(dir).catch(() => null);
    if (!root?.isDirectory() || root.isSymbolicLink()) continue;
    for (const name of await fs.readdir(dir).catch(() => [])) {
      const file = path.join(dir, name);
      const m = await measure(file);
      if (m.complete && now - m.touched >= age) found.push({ file, size: m.size });
    }
  }
  return found;
}

const BIN_OWNER = `ConvertTo-Json ([Security.Principal.WindowsIdentity]::GetCurrent().User.Value)`;
async function recycleBin() {
  if (process.platform !== 'win32') return null;
  const owner = await powershellJson(BIN_OWNER).catch(() => null);
  if (!/^S-[\d-]+$/.test(owner ?? '')) return null;
  let size = 0;
  for (const letter of 'CDEFGHIJKLMNOPQRSTUVWXYZ') size += (await measure(`${letter}:\\$Recycle.Bin\\${owner}`)).size;
  // Chaque corbeille garde un petit fichier de configuration, même vide.
  return { id: 'corbeille', name: 'Corbeille', detail: 'Tout son contenu sera perdu, y compris les dossiers que Nemausa y a mis', checked: false, size: size < 2048 ? 0 : size };
}

async function scanTemp({ env = process.env, now = Date.now() } = {}) {
  const result = [];
  for (const category of categories(env)) {
    const size = (await oldEntries(category, now)).reduce((sum, e) => sum + e.size, 0);
    result.push({ id: category.id, name: category.name, detail: category.detail, checked: category.checked, size });
  }
  const bin = await recycleBin();
  return bin ? [...result, bin] : result;
}

/** Refait l'analyse juste avant de supprimer : un fichier redevenu utile entre-temps est épargné. */
async function cleanTemp(ids, { env = process.env, now = Date.now() } = {}) {
  let freed = 0;
  let kept = 0;
  for (const category of categories(env).filter((c) => ids.includes(c.id))) {
    for (const { file, size } of await oldEntries(category, now)) {
      try {
        await fs.rm(file, { recursive: true });
        freed += size;
      } catch {
        // Ouvert par un programme : Windows refuse, on le laisse.
        const left = await measure(file);
        freed += Math.max(0, size - left.size);
        kept++;
      }
    }
  }
  if (ids.includes('corbeille')) {
    const before = await recycleBin();
    await powershellJson(`Clear-RecycleBin -Force; ConvertTo-Json 'ok'`, 300000).catch(() => null);
    freed += Math.max(0, (before?.size ?? 0) - ((await recycleBin())?.size ?? 0));
  }
  return { freed, kept };
}

/* ---------- Dossiers oubliés dans AppData ---------- */

const clean = (text) => text.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');

/** Un dossier et un programme portent-ils le même nom ? Volontairement large : dans le doute, on garde. */
function related(folder, evidence) {
  const name = clean(folder);
  return evidence.some((e) => e.includes(name) || (e.length >= 4 && name.includes(e)));
}

const roots = (env) =>
  [
    { place: 'Roaming', dir: env.APPDATA },
    { place: 'Local', dir: env.LOCALAPPDATA },
    { place: 'LocalLow', dir: env.LOCALAPPDATA && path.join(path.dirname(env.LOCALAPPDATA), 'LocalLow') },
  ].filter((r) => r.dir && path.isAbsolute(r.dir));

/** Preuves qu'un programme est encore là : registre, Store, programmes ouverts, jeux et dossiers d'installation. */
async function evidenceOf({ installed, games = [], env = process.env }) {
  // Sans la liste des programmes, tout paraîtrait oublié : on préfère ne rien proposer.
  if (!installed.apps.length) throw new Error('La liste des programmes installés est illisible.');
  const names = [...installed.store, ...installed.running, ...games];
  for (const app of installed.apps) {
    names.push(app.name, app.publisher, ...app.dir.split(/[\\/]/).slice(2));
  }
  for (const dir of [env.ProgramFiles, env['ProgramFiles(x86)'], env.ProgramData, env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs')]) {
    if (dir) names.push(...(await fs.readdir(dir).catch(() => [])));
  }
  return [...new Set(names.map(clean))].filter((n) => n.length >= 3);
}

/**
 * Dossiers sans programme correspondant, et soit inchangés depuis six mois,
 * soit laissés par un programme désinstallé depuis Nemausa.
 */
async function scanForgotten({ installed, games, uninstalled = [], env = process.env, now = Date.now() }) {
  const evidence = await evidenceOf({ installed, games, env });
  const removed = uninstalled.map((name) => ({ name, key: clean(name) })).filter((u) => u.key.length >= 4);
  const found = [];
  for (const { place, dir } of roots(env)) {
    for (const entry of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
      if (!entry.isDirectory() || entry.isSymbolicLink() || entry.name.startsWith('.')) continue;
      if (clean(entry.name).length < 3 || PROTECTED.test(entry.name) || related(entry.name, evidence)) continue;
      const file = path.join(dir, entry.name);
      const m = await measure(file);
      const from = removed.find((u) => u.key === clean(entry.name) || (clean(entry.name).length >= 4 && u.key.startsWith(clean(entry.name))));
      if (!m.complete || (!from && now - m.modified < FORGOTTEN)) continue;
      found.push({ id: `${place}/${entry.name}`, name: entry.name, place, file, size: m.size, modified: m.modified, saves: m.saves, from: from?.name ?? null });
    }
  }
  return found.sort((a, b) => b.size - a.size);
}

/** Dernière vérification avant la corbeille : un vrai dossier, directement dans AppData, non protégé. */
async function isRemovable(file, env = process.env) {
  if (!roots(env).some((r) => path.dirname(file) === path.normalize(r.dir)) || PROTECTED.test(path.basename(file))) return false;
  const s = await fs.lstat(file).catch(() => null);
  return Boolean(s?.isDirectory() && !s.isSymbolicLink());
}

module.exports = { measure, scanTemp, cleanTemp, scanForgotten, isRemovable, related, clean };
