import { DatePipe } from '@angular/common';
import { Component, computed, signal } from '@angular/core';
import { ForgottenFolder, Program, TempCategory, bridge, errorMessage } from './bridge';
import { Icon } from './icon';
import { size } from './resources';

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
type Sort = 'nom' | 'taille' | 'date';

@Component({
  selector: 'app-cleaning',
  imports: [DatePipe, Icon],
  templateUrl: './cleaning.html',
  styleUrl: './cleaning.css',
  host: { '(window:focus)': 'onFocus()' },
})
export class Cleaning {
  protected readonly view = signal<'programmes' | 'fichiers'>('programmes');
  protected readonly message = signal('');
  protected readonly busy = signal(false);
  protected readonly size = size;

  protected readonly programs = signal<Program[] | null>(null);
  protected readonly query = signal('');
  protected readonly sort = signal<Sort>('nom');
  protected readonly broken = signal<ReadonlySet<string>>(new Set());
  /** Un désinstalleur est ouvert : la liste se relit au retour dans la fenêtre. */
  private pending = false;

  protected readonly temp = signal<TempCategory[] | null>(null);
  protected readonly forgotten = signal<ForgottenFolder[]>([]);
  protected readonly chosenTemp = signal<ReadonlySet<string>>(new Set());
  protected readonly chosenFolders = signal<ReadonlySet<string>>(new Set());

  protected readonly shown = computed(() => {
    const query = fold(this.query().trim());
    const list = (this.programs() ?? []).filter((p) => fold(`${p.name} ${p.publisher}`).includes(query));
    if (this.sort() === 'taille') return list.sort((a, b) => b.size - a.size);
    if (this.sort() === 'date') return list.sort((a, b) => (b.installed ?? '').localeCompare(a.installed ?? ''));
    return list;
  });
  protected readonly tempSize = computed(() => this.total(this.temp() ?? [], this.chosenTemp()));
  protected readonly foldersSize = computed(() => this.total(this.forgotten(), this.chosenFolders()));

  constructor() {
    void this.loadPrograms();
  }

  protected loadPrograms(): Promise<void> {
    return this.run(async () => {
      const { programs, removed } = await (await bridge).programs();
      this.programs.set(programs);
      if (removed.length) {
        this.pending = false;
        this.temp.set(null); // la prochaine analyse proposera les dossiers laissés
        this.message.set(`${removed.join(', ')} : désinstallé. L'onglet Fichiers propose les dossiers laissés, s'il y en a.`);
      }
    });
  }

  protected uninstall(program: Program): Promise<void> {
    return this.run(async () => {
      if (!(await (await bridge).uninstall(program.id))) return;
      this.pending = true;
      this.message.set(`Désinstallation de ${program.name} ouverte. La liste se mettra à jour à ton retour ici.`);
    });
  }

  protected async openWindows(): Promise<void> {
    await (await bridge).openWindowsApps();
  }

  protected onFocus(): void {
    if (this.pending && !this.busy()) void this.loadPrograms();
  }

  protected show(view: 'programmes' | 'fichiers'): void {
    this.view.set(view);
    if (view === 'fichiers' && !this.temp() && !this.busy()) void this.scan();
  }

  protected scan(): Promise<void> {
    return this.run(async () => {
      this.temp.set(null);
      const result = await (await bridge).scanCleanup();
      this.temp.set(result.temp);
      this.forgotten.set(result.forgotten);
      this.chosenTemp.set(new Set(result.temp.filter((c) => c.checked && c.size > 0).map((c) => c.id)));
      this.chosenFolders.set(new Set()); // toujours un choix volontaire
    });
  }

  protected cleanTemp(): Promise<void> {
    return this.run(async () => {
      const result = await (await bridge).cleanTemp([...this.chosenTemp()]);
      if (!result) return;
      const kept = result.kept ? ` ${result.kept === 1 ? 'Un élément encore utilisé a été laissé' : `${result.kept} éléments encore utilisés ont été laissés`} en place.` : '';
      const { temp } = await (await bridge).scanCleanup();
      this.temp.set(temp);
      this.chosenTemp.set(new Set());
      this.message.set(`${size(result.freed)} libérés.${kept}`);
    });
  }

  protected trash(): Promise<void> {
    return this.run(async () => {
      const result = await (await bridge).trashForgotten([...this.chosenFolders()]);
      if (!result) return;
      this.forgotten.set(result.forgotten);
      this.chosenFolders.set(new Set());
      const failed = result.failed ? ` ${result.failed} n'ont pas pu l'être : dossier utilisé, ou trop gros pour la corbeille.` : '';
      this.message.set(`Mis à la corbeille : ${result.moved} (${size(result.size)}). Vide-la pour libérer la place.${failed}`);
    });
  }

  protected async reveal(id: string): Promise<void> {
    await (await bridge).showForgotten(id);
  }

  protected toggle(kind: 'temp' | 'folder', id: string): void {
    (kind === 'temp' ? this.chosenTemp : this.chosenFolders).update((ids) => {
      const next = new Set(ids);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  protected icon = (program: Program) => `app://nemausa/icon/${encodeURIComponent(program.id)}`;
  protected markBroken(id: string): void {
    this.broken.update((ids) => new Set(ids).add(id));
  }

  private total(items: { id: string; size: number }[], chosen: ReadonlySet<string>): number {
    return items.filter((i) => chosen.has(i.id)).reduce((sum, i) => sum + i.size, 0);
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.message.set('');
    try {
      await action();
    } catch (error) {
      this.message.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
