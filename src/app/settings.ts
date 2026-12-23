import { Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { Icon } from './icon';
import { THEMES, ThemeState } from './theme-state';
import { UpdateState } from './update-state';
import { Settings as SettingsData, bridge } from './bridge';

@Component({
  selector: 'app-settings',
  imports: [Icon],
  template: `
    <button type="button" class="ouvrir" (click)="open()"><app-icon name="reglages" [size]="22" />Réglages</button>
    <dialog #dialog (click)="closeOutside($event)" aria-labelledby="titre-reglages">
      <form method="dialog">
        <h1 id="titre-reglages">Réglages</h1>
        <fieldset>
          <legend>Thème</legend>
          @for (t of themes; track t.id) {
            <label class="theme" [attr.data-theme]="t.id">
              <input type="radio" name="theme" [value]="t.id" [checked]="theme.current() === t.id" (change)="theme.choose(t.id)">
              <span class="apercu"><i></i><i></i><i></i></span>{{ t.name }}
            </label>
          }
        </fieldset>
        @if (data(); as s) {
          <label><input type="checkbox" [checked]="s.minimizeOnLaunch" (change)="set('minimizeOnLaunch', $event)"> Réduire la fenêtre au lancement d'un jeu</label>
          <label><input type="checkbox" [checked]="s.closeToTray" (change)="set('closeToTray', $event)"> Garder l'app près de l'horloge quand je ferme la fenêtre</label>
          <label><input type="checkbox" [checked]="s.autostart" [disabled]="!s.autostartAvailable" (change)="set('autostart', $event)"> Ouvrir au démarrage de Windows</label>
          @if (!s.autostartAvailable) {
            <p class="muted">L'ouverture au démarrage est disponible dans la version installée.</p>
          }
          <p class="muted">
            {{ s.shortcutActive ? 'Afficher ou cacher la fenêtre à tout moment : ' + s.shortcut : 'Le raccourci ' + s.shortcut + ' est déjà pris par une autre application.' }}
          </p>
        }
        @if (data(); as s) {
          <div class="version">
            <p><b>Version {{ s.version }}</b><br><span class="muted">{{ update.text() }}</span></p>
            @if (update.ready()) {
              <button type="button" class="bouton" (click)="update.install()">Redémarrer</button>
            } @else if (update.state().status !== 'disabled') {
              <button type="button" class="bouton" (click)="update.check()" [disabled]="['checking', 'downloading'].includes(update.state().status)">Vérifier</button>
            }
          </div>
        }
        <button class="bouton principal">Fermer</button>
      </form>
    </dialog>
  `,
  styles: `
    .ouvrir { display: flex; flex-direction: column; align-items: center; gap: 4px; width: 72px; padding: 9px 0; border-radius: 12px; color: var(--doux); font-size: 11.5px; transition: background .15s; }
    .ouvrir:hover { color: var(--texte); background: var(--carte); }
    dialog { width: 500px; padding: 0; border: 0; border-radius: 20px; background: var(--carte); color: var(--texte); box-shadow: 0 24px 70px #000a; }
    dialog::backdrop { background: #0b0f16b3; }
    form { display: flex; flex-direction: column; align-items: flex-start; gap: 18px; padding: 28px; }
    label { display: flex; align-items: center; justify-content: space-between; flex-direction: row-reverse; gap: 16px; width: 100%; cursor: pointer; }
    fieldset { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; width: 100%; margin: 0; padding: 0; border: 0; }
    legend { margin-bottom: 8px; padding: 0; font-weight: 650; }
    /* Chaque carte porte son propre thème : l'aperçu montre donc ses vraies couleurs. */
    .theme { flex-direction: row; justify-content: flex-start; gap: 12px; padding: 12px; background: var(--fond); color: var(--texte); border-radius: 12px; outline: 2px solid transparent; font-weight: 550; }
    .theme:has(:checked) { outline-color: var(--azur); }
    .theme:has(:focus-visible) { outline-color: #fff; }
    .theme input { position: absolute; width: 1px; height: 1px; opacity: 0; }
    .apercu { display: flex; gap: 4px; }
    .apercu i { width: 16px; height: 28px; border-radius: 5px; background: var(--releve); }
    .apercu i:nth-child(2) { background: var(--azur); }
    .apercu i:nth-child(3) { background: var(--principal); }
    input[type=checkbox] { appearance: none; position: relative; flex: none; width: 42px; height: 24px; margin: 0; background: var(--neutre); border-radius: 12px; cursor: pointer; transition: background .15s; }
    input[type=checkbox]::after { content: ''; position: absolute; inset: 3px auto 3px 3px; width: 18px; border-radius: 50%; background: #fff; transition: translate .15s; }
    input[type=checkbox]:checked { background: var(--actif); }
    input[type=checkbox]:checked::after { translate: 18px 0; }
    input:disabled { opacity: .45; }
    p { font-size: 13px; }
    form > .bouton { align-self: flex-end; }
    .version { display: flex; align-items: center; justify-content: space-between; gap: 16px; width: 100%; padding: 12px 14px; background: var(--fond); border-radius: 12px; }
  `,
})
export class Settings {
  protected readonly theme = inject(ThemeState);
  protected readonly themes = THEMES;
  protected readonly update = inject(UpdateState);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  protected readonly data = signal<SettingsData | null>(null);

  protected async open(): Promise<void> {
    this.data.set(await (await bridge).settings());
    this.dialog().nativeElement.showModal();
  }

  /** Ferme au clic sur le fond. Ne renvoie rien : un `false` annulerait le clic sur les cases. */
  protected closeOutside(event: Event): void {
    const dialog = this.dialog().nativeElement;
    if (event.target === dialog) dialog.close();
  }

  protected async set(key: 'minimizeOnLaunch' | 'closeToTray' | 'autostart', event: Event): Promise<void> {
    const checked = (event.target as HTMLInputElement).checked;
    this.data.set(await (await bridge).updateSettings({ [key]: checked }));
  }
}
