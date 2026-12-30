'use strict';
const fs = require('node:fs');
const path = require('node:path');

const DEFAULTS = {
  favorites: [],
  hidden: [],
  manual: [],
  lastPlayed: {},
  covers: {},
  scan: null,
  weather: null,
  playtime: { days: {}, totals: {}, names: {} },
  security: null,
  securitySeen: [],
  uninstalled: [],
  settings: { closeToTray: true, minimizeOnLaunch: true, theme: 'normal' },
};

class Store {
  constructor(file) {
    this.file = file;
    this.data = structuredClone(DEFAULTS);
    let raw;
    try {
      raw = fs.readFileSync(file, 'utf8');
    } catch {
      return; // premier lancement
    }
    try {
      const saved = JSON.parse(raw);
      this.data = {
        ...this.data,
        ...saved,
        settings: { ...DEFAULTS.settings, ...saved.settings },
      };
    } catch {
      // Fichier abîmé : on le met de côté plutôt que de l'écraser.
      fs.renameSync(file, `${file}.abime`);
    }
  }

  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
  }
}

module.exports = { Store };
