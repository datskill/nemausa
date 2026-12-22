'use strict';

const EVERY = 6 * 60 * 60 * 1000;

/**
 * Cherche les nouvelles versions publiées sur GitHub, les télécharge en arrière-plan
 * et attend l'accord de l'utilisateur pour redémarrer.
 */
class Updater {
  constructor({ autoUpdater, enabled, onChange }) {
    this.autoUpdater = autoUpdater;
    this.enabled = enabled;
    this.onChange = onChange;
    this.state = { status: enabled ? 'idle' : 'disabled', version: null };
    if (!enabled) return;

    autoUpdater.autoDownload = true;
    // Refuser le redémarrage n'empêche pas la mise à jour : elle s'installe à la fermeture.
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.on('checking-for-update', () => this.set('checking'));
    autoUpdater.on('update-not-available', () => this.set('current'));
    autoUpdater.on('update-available', (info) => this.set('downloading', info.version));
    autoUpdater.on('update-downloaded', (info) => this.set('ready', info.version));
    autoUpdater.on('error', () => this.set('error'));
  }

  set(status, version = null) {
    // Une version déjà téléchargée reste prête, même si une recherche suivante échoue.
    if (this.state.status === 'ready' && status !== 'ready') return;
    this.state = { status, version };
    this.onChange(this.state);
  }

  start() {
    if (!this.enabled) return;
    void this.check();
    setInterval(() => void this.check(), EVERY);
  }

  async check() {
    if (this.enabled && !['checking', 'downloading', 'ready'].includes(this.state.status)) {
      await this.autoUpdater.checkForUpdates().catch(() => this.set('error'));
    }
    return this.state;
  }

  install() {
    if (this.state.status === 'ready') this.autoUpdater.quitAndInstall(true, true);
  }
}

module.exports = { Updater };
