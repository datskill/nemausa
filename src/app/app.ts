import { Component, inject, signal } from '@angular/core';
import { Tab, bridge, isDemo } from './bridge';
import { Cleaning } from './cleaning';
import { Forecast } from './forecast';
import { Hub } from './hub';
import { Icon } from './icon';
import { Playtime } from './playtime';
import { Resources } from './resources';
import { SecurityPanel } from './security';
import { SecurityState } from './security-state';
import { Settings } from './settings';
import { SkyBanner } from './sky';
import { UpdateState } from './update-state';

@Component({
  selector: 'app-root',
  imports: [Cleaning, Forecast, Hub, Icon, Playtime, Resources, SecurityPanel, Settings, SkyBanner],
  template: `
    <app-sky />
    <nav aria-label="Sections">
      @for (t of tabs; track t.id) {
        <button type="button" [attr.data-tab]="t.id" [class.actif]="tab() === t.id" [attr.aria-current]="tab() === t.id ? 'page' : null" (click)="tab.set(t.id)">
          <app-icon [name]="t.id" [size]="22" />{{ t.name }}
          @if (t.id === 'securite' && security.alerts(); as n) {
            <span class="pastille" [attr.aria-label]="n === 1 ? '1 alerte' : n + ' alertes'">{{ n }}</span>
          }
        </button>
      }
      @if (update.ready()) {
        <button type="button" class="maj" (click)="update.install()" [title]="'Installer la version ' + update.state().version">
          <app-icon name="telecharger" [size]="22" />Redémarrer pour mettre à jour
        </button>
      }
      <app-settings />
    </nav>
    <main>
      <!-- Le hub reste en mémoire pour ne pas relancer la recherche des jeux à chaque retour. -->
      <app-hub [active]="tab() === 'jeux'" [hidden]="tab() !== 'jeux'" />
      @switch (tab()) {
        @case ('temps') { <app-playtime /> }
        @case ('nettoyage') { <app-cleaning /> }
        @case ('securite') { <app-security /> }
      }
    </main>
    <aside>
      <app-forecast />
      <app-resources />
      @if (demo) { <p class="muted">Aperçu avec des données fictives</p> }
    </aside>
  `,
  styles: `
    :host { display: grid; grid-template: auto minmax(0, 1fr) / 92px minmax(0, 1fr) 316px; height: 100vh; }
    /* Au-dessus du contenu, pour que la guirlande de Noël puisse déborder. */
    app-sky { grid-column: 1 / -1; position: relative; z-index: 1; }
    nav { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 18px 0 14px; }
    nav button { position: relative; display: flex; flex-direction: column; align-items: center; gap: 4px; width: 72px; padding: 9px 0; border-radius: 12px; color: var(--doux); font-size: 11.5px; transition: background .15s; }
    nav button:hover { color: var(--texte); background: var(--carte); }
    nav .actif, nav .actif:hover { color: var(--texte); background: var(--releve); font-weight: 600; }
    app-settings { margin-top: auto; }
    nav .maj { margin-top: auto; background: var(--azur); color: #0b1c2b; font-weight: 600; line-height: 1.25; }
    nav .maj:hover { background: color-mix(in oklab, var(--azur), #fff 25%); color: #0b1c2b; }
    .maj + app-settings { margin-top: 0; }
    .pastille { position: absolute; top: 4px; right: 14px; min-width: 17px; padding: 0 4px; background: var(--corail); color: #2b0f09; border-radius: 9px; font-size: 11px; font-weight: 700; line-height: 17px; }
    main { min-width: 0; padding: 20px 18px 0 10px; }
    app-hub[hidden] { display: none; }
    aside { display: flex; flex-direction: column; gap: 14px; padding: 20px 18px 18px 0; overflow-y: auto; font-size: 13.5px; }
    aside > * { flex: none; }
    @media (max-width: 1080px) { :host { grid-template-columns: 84px minmax(0, 1fr) 272px; } }
  `,
})
export class App {
  protected readonly demo = isDemo;
  protected readonly security = inject(SecurityState);
  protected readonly update = inject(UpdateState);
  protected readonly tab = signal<Tab>('jeux');
  protected readonly tabs: { id: Tab; name: string }[] = [
    { id: 'jeux', name: 'Jeux' },
    { id: 'temps', name: 'Temps' },
    { id: 'nettoyage', name: 'Nettoyage' },
    { id: 'securite', name: 'Sécurité' },
  ];

  constructor() {
    void bridge.then((b) => b.onOpenTab((tab) => this.tab.set(tab)));
  }
}
