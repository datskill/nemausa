import { Injectable, computed, signal } from '@angular/core';
import { Update, bridge } from './bridge';

@Injectable({ providedIn: 'root' })
export class UpdateState {
  readonly state = signal<Update>({ status: 'idle', version: null });
  readonly ready = computed(() => this.state().status === 'ready');
  readonly text = computed(() => {
    const { status, version } = this.state();
    switch (status) {
      case 'disabled': return 'Les mises à jour automatiques fonctionnent dans la version installée.';
      case 'checking': return 'Recherche d\'une mise à jour…';
      case 'downloading': return `Téléchargement de la version ${version}…`;
      case 'ready': return `La version ${version} est prête. Elle s'installera au redémarrage de l'app.`;
      case 'error': return 'La recherche de mise à jour a échoué. Vérifie la connexion internet.';
      case 'current': return 'Nemausa est à jour.';
      default: return '';
    }
  });

  constructor() {
    void bridge.then(async (b) => {
      b.onUpdate((u) => this.state.set(u));
      this.state.set(await b.update());
    });
  }

  async check(): Promise<void> {
    this.state.set(await (await bridge).checkUpdate());
  }
  async install(): Promise<void> {
    await (await bridge).installUpdate();
  }
}
