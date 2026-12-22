import { Injectable, computed, signal } from '@angular/core';
import { Security, bridge } from './bridge';

/** État partagé entre l'onglet Sécurité et son compteur dans la barre du haut. */
@Injectable({ providedIn: 'root' })
export class SecurityState {
  readonly state = signal<Security>({ checking: true, error: null, result: null });
  readonly appFindings = computed(() => this.state().result?.findings.filter((f) => f.runtime) ?? []);
  readonly toolFindings = computed(() => this.state().result?.findings.filter((f) => !f.runtime) ?? []);
  /** Ce qui concerne l'app elle-même : ses failles, et un Electron en retard de correctifs. */
  readonly alerts = computed(() => {
    const electron = this.state().result?.electron;
    return this.appFindings().length + Number(!!electron && (electron.outdated || !electron.supported));
  });

  constructor() {
    void bridge.then(async (b) => {
      b.onSecurity((s) => this.state.set(s));
      this.state.set(await b.security());
    });
  }

  async check(): Promise<void> {
    this.state.set(await (await bridge).checkSecurity());
  }
  async open(ghsa: string): Promise<void> {
    await (await bridge).openAdvisory(ghsa);
  }
}
