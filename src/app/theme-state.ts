import { Injectable, signal } from '@angular/core';
import { ThemeName, bridge } from './bridge';

/** Pour ajouter un thème : une ligne ici, une dans electron/themes.js et ses couleurs dans styles.css. */
export const THEMES: { id: ThemeName; name: string }[] = [
  { id: 'normal', name: 'Normal' },
  { id: 'noel', name: 'Noël' },
];

@Injectable({ providedIn: 'root' })
export class ThemeState {
  readonly current = signal<ThemeName>('normal');

  constructor() {
    // Connu dès le chargement, pour ne pas afficher un instant l'autre thème.
    this.apply(window.nemausa?.theme ?? 'normal');
  }

  async choose(theme: ThemeName): Promise<void> {
    this.apply(theme);
    await (await bridge).updateSettings({ theme });
  }

  private apply(theme: ThemeName): void {
    this.current.set(theme);
    document.documentElement.dataset['theme'] = theme;
  }
}
