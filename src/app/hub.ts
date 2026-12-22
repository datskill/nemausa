import { Component, DestroyRef, ElementRef, computed, inject, input, signal, viewChild } from '@angular/core';
import { Entry, Library, bridge, errorMessage } from './bridge';
import { Icon } from './icon';

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

@Component({
  selector: 'app-hub',
  imports: [Icon],
  templateUrl: './hub.html',
  styleUrl: './hub.css',
  host: {
    '(document:keydown)': 'onKey($event)',
    '(document:dragover)': 'onDrag($event)',
    '(document:drop)': 'onDrop($event)',
    '(document:click)': 'menu.set(null)',
  },
})
export class Hub {
  private readonly search = viewChild.required<ElementRef<HTMLInputElement>>('search');
  readonly active = input(true);
  private toastTimer?: ReturnType<typeof setTimeout>;

  protected readonly library = signal<Library | null>(null);
  protected readonly query = signal('');
  protected readonly scanning = signal(false);
  protected readonly menu = signal<string | null>(null);
  protected readonly message = signal('');
  protected readonly broken = signal<ReadonlySet<string>>(new Set());

  /** Favoris d'abord, puis joués récemment, puis ordre alphabétique. */
  protected readonly games = computed(() => {
    const query = fold(this.query().trim());
    return (this.library()?.games ?? [])
      .filter((g) => fold(g.name).includes(query))
      .sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.lastPlayed - a.lastPlayed || a.name.localeCompare(b.name, 'fr'));
  });

  /** Dernier jeu lancé, mis en avant tant qu'aucune recherche n'est en cours. */
  protected readonly latest = computed(() => {
    if (this.query().trim()) return null;
    const played = (this.library()?.games ?? []).filter((g) => g.lastPlayed || g.running);
    return played.sort((a, b) => Number(b.running) - Number(a.running) || b.lastPlayed - a.lastPlayed)[0] ?? null;
  });

  constructor() {
    let stop: (() => void) | undefined;
    void bridge.then((b) => (stop = b.onPlaytime(async () => this.library.set(await b.library()))));
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.toastTimer);
      stop?.();
    });
    void this.start();
  }

  private async start(): Promise<void> {
    this.library.set(await (await bridge).library());
    await this.scan();
  }

  protected async scan(): Promise<void> {
    this.scanning.set(true);
    await this.run(async () => this.library.set(await (await bridge).scan()));
    this.scanning.set(false);
  }

  protected launch(entry: Entry): Promise<void> {
    this.say(`Lancement de ${entry.name}…`);
    return this.run(async () => this.library.set(await (await bridge).launch(entry.id)));
  }

  protected add(): Promise<void> {
    return this.run(async () => this.added(await (await bridge).pickGames()));
  }

  protected act(action: 'toggleFavorite' | 'pickCover' | 'removeGame', entry: Entry): Promise<void> {
    this.menu.set(null);
    return this.run(async () => {
      this.library.set(await (await bridge)[action](entry.id));
      this.broken.update((ids) => new Set([...ids].filter((id) => !id.startsWith(entry.id + '?'))));
    });
  }

  protected restore(): Promise<void> {
    return this.run(async () => this.library.set(await (await bridge).restoreHidden()));
  }

  protected toggleMenu(event: Event, id: string): void {
    event.stopPropagation();
    this.menu.update((open) => (open === id ? null : id));
  }

  protected image(kind: 'cover' | 'hero' | 'icon', entry: Entry): string {
    return `app://nemausa/${kind}/${encodeURIComponent(entry.id)}?v=${entry.coverVersion}`;
  }
  protected key = (kind: string, entry: Entry) => `${entry.id}?${kind}${entry.coverVersion}`;
  protected markBroken(key: string): void {
    this.broken.update((ids) => new Set(ids).add(key));
  }

  /** Jeux sans jaquette : des teintes écartées de l'angle d'or, donc toujours distinctes entre voisins. */
  protected hue(entry: Entry): number {
    return this.hues().get(entry.id) ?? 250;
  }
  private readonly hues = computed(() => {
    const ids = (this.library()?.games ?? []).map((g) => g.id).sort();
    return new Map(ids.map((id, i) => [id, (250 + i * 137.5) % 360]));
  });

  protected since(entry: Entry): string {
    if (entry.running) return 'En jeu en ce moment';
    const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(entry.lastPlayed).setHours(0, 0, 0, 0)) / 86400000);
    const when = days === 0 ? "aujourd'hui" : days === 1 ? 'hier' : days < 31 ? `il y a ${days} jours` : 'il y a plus d\'un mois';
    return `Joué ${when}${entry.minutes >= 60 ? `, ${this.played(entry)}` : ''}`;
  }

  protected played(entry: Entry): string {
    if (entry.running) return 'En jeu';
    if (entry.minutes >= 60) return `${Math.round(entry.minutes / 60).toLocaleString('fr-FR')} h de jeu`;
    if (entry.minutes > 0) return `${entry.minutes} min de jeu`;
    return entry.source;
  }

  protected onKey(event: KeyboardEvent): void {
    if (!this.active()) return;
    if (event.key === 'Escape') {
      if (this.menu()) this.menu.set(null);
      else this.query.set('');
    } else if (event.ctrlKey && event.key.toLowerCase() === 'f') {
      event.preventDefault();
      this.search().nativeElement.select();
    }
  }

  protected launchFirst(): void {
    const first = this.games()[0];
    if (first && this.query().trim()) void this.launch(first);
  }

  protected onDrag(event: DragEvent): void {
    event.preventDefault();
  }
  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    if (!this.active()) return;
    const files = [...(event.dataTransfer?.files ?? [])];
    if (files.length) void this.run(async () => this.added(await (await bridge).addFiles(files), true));
  }

  private added(result: { added: number; library: Library }, dropped = false): void {
    this.library.set(result.library);
    if (result.added) this.say(result.added === 1 ? 'Jeu ajouté' : `${result.added} jeux ajoutés`);
    else if (dropped) this.say('Dépose un fichier .exe ou un raccourci pour ajouter un jeu.');
  }

  private async run(action: () => Promise<void>): Promise<void> {
    try {
      await action();
    } catch (error) {
      this.say(errorMessage(error));
    }
  }

  private say(text: string): void {
    clearTimeout(this.toastTimer);
    this.message.set(text);
    this.toastTimer = setTimeout(() => this.message.set(''), 5000);
  }
}
