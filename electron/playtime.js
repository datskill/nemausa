'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { execFile } = require('node:child_process');

const POLL = 60 * 1000;
const KEEP_DAYS = 400;
const MAX_DEPTH = 5;
const MAX_ENTRIES = 5000;

// Programmes livrés avec les jeux, mais qui ne sont pas le jeu.
const NOT_A_GAME =
  /unins|setup|install|crash|report|redist|vc_|dxweb|dotnet|anticheat|battleye|beservice|launch|patch|updat|helper|subprocess|cef|overlay|cleanup|touchup|boot|config|(^|[^a-z])eac/i;
// Dossiers trop larges pour dire qu'un programme appartient à un jeu.
const TOO_BROAD = /^([a-z]:\\?|.*\\(windows|system32|program files( \(x86\))?|desktop|bureau|downloads|téléchargements|games|jeux|common))\\?$/i;

const dayKey = (time) => {
  const d = new Date(time);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

async function executables(dir) {
  const found = new Set();
  let budget = MAX_ENTRIES;
  let level = [dir];
  for (let depth = 0; depth < MAX_DEPTH && level.length && budget > 0; depth++) {
    const next = [];
    for (const current of level) {
      const entries = await fs.readdir(current, { withFileTypes: true }).catch(() => []);
      budget -= entries.length;
      for (const entry of entries) {
        if (entry.isDirectory()) next.push(path.join(current, entry.name));
        else if (/\.exe$/i.test(entry.name)) found.add(entry.name.toLowerCase());
      }
      if (budget <= 0) break;
    }
    level = next;
  }
  return found;
}

/** Associe chaque nom de programme aux jeux qui le contiennent. */
async function buildIndex(games) {
  const index = new Map();
  for (const { id, dir, exe } of games) {
    const all = dir && !TOO_BROAD.test(dir) ? await executables(dir) : new Set();
    let names = [...all].filter((name) => !NOT_A_GAME.test(name.replace(/\.exe$/, '')));
    // Le jeu ajouté à la main compte toujours, même si son nom ressemble à un outil.
    const own = exe && path.win32.basename(exe).toLowerCase();
    if (own?.endsWith('.exe') && (!names.length || !NOT_A_GAME.test(own.replace(/\.exe$/, '')))) names = [...new Set([...names, own])];
    for (const name of names) index.set(name, [...(index.get(name) ?? []), id]);
  }
  return index;
}

/** Noms des programmes ouverts. `tasklist` voit aussi ceux lancés en administrateur, comme BDO. */
const runningPrograms = () =>
  new Promise((resolve) => {
    execFile('tasklist', ['/fo', 'csv', '/nh'], { windowsHide: true, timeout: 15000, maxBuffer: 4 * 1024 * 1024 }, (error, stdout) =>
      resolve(error ? null : parseTasklist(stdout)),
    );
  });
const parseTasklist = (stdout) => new Set([...stdout.matchAll(/^"([^"]+)"/gm)].map((m) => m[1].toLowerCase()));

class PlaytimeTracker {
  constructor(store) {
    this.store = store;
    this.index = new Map();
    this.running = [];
    this.last = 0;
  }

  async setGames(games) {
    this.names = Object.fromEntries(games.map((g) => [g.id, g.name]));
    this.index = await buildIndex(games);
  }

  /** Jeux en cours. Un même programme partagé par deux jeux va au dernier lancé depuis le hub. */
  identify(programs) {
    const { lastPlayed } = this.store.data;
    const ids = new Set();
    for (const program of programs) {
      const candidates = this.index.get(program);
      if (!candidates) continue;
      if (candidates.length === 1) ids.add(candidates[0]);
      else {
        const [best] = [...candidates].sort((a, b) => (lastPlayed[b] ?? 0) - (lastPlayed[a] ?? 0));
        if (lastPlayed[best]) ids.add(best);
      }
    }
    return [...ids];
  }

  /** Enregistre le temps écoulé depuis la mesure précédente. Renvoie vrai si quelque chose a changé. */
  record(programs, now = Date.now()) {
    const current = this.identify(programs);
    const elapsed = now - this.last;
    this.last = now;
    // Un long trou signifie que le PC était en veille : il ne compte pas.
    const played = elapsed > 0 && elapsed <= 3 * POLL ? this.running.filter((id) => current.includes(id)) : [];
    const changed = played.length > 0 || current.join() !== this.running.join();
    this.running = current;
    if (!changed) return false;

    const { playtime, lastPlayed } = this.store.data;
    const day = (playtime.days[dayKey(now)] ??= {});
    for (const id of played) {
      const seconds = Math.round(elapsed / 1000);
      day[id] = (day[id] ?? 0) + seconds;
      playtime.totals[id] = (playtime.totals[id] ?? 0) + seconds;
    }
    for (const id of current) {
      playtime.names[id] = this.names?.[id] ?? playtime.names[id] ?? id;
      lastPlayed[id] = now;
    }
    if (!Object.keys(day).length) delete playtime.days[dayKey(now)];
    const oldest = dayKey(now - KEEP_DAYS * 86400000);
    for (const key of Object.keys(playtime.days)) if (key < oldest) delete playtime.days[key];
    this.store.save();
    return true;
  }

  view() {
    const { days, names } = this.store.data.playtime;
    return { days, names, running: this.running };
  }
}

module.exports = { PlaytimeTracker, buildIndex, runningPrograms, parseTasklist, dayKey, POLL };
