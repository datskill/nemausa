import { DatePipe } from '@angular/common';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { Playtime as PlaytimeData, bridge } from './bridge';
import { Icon } from './icon';
import { duration, gamesOf, week } from './week';

@Component({
  selector: 'app-playtime',
  imports: [DatePipe, Icon],
  template: `
    <header>
      <h1>Temps de jeu</h1>
      <div class="semaine">
        <button type="button" class="bouton rond" (click)="move(-1)" [disabled]="offset() <= -52" aria-label="Semaine précédente">
          <app-icon name="gauche" />
        </button>
        <span>{{ current().days[0].date | date: 'd MMM' }} au {{ current().days[6].date | date: 'd MMM' }}</span>
        <button type="button" class="bouton rond" (click)="move(1)" [disabled]="offset() === 0" aria-label="Semaine suivante">
          <app-icon name="droite" />
        </button>
      </div>
    </header>

    @if (data()) {
      <section class="carte">
        <p class="total">{{ duration(current().total) }}</p>
        <p class="muted">{{ comparison() }}</p>

        <div class="graphe" role="group" aria-label="Temps de jeu par jour">
          @for (d of current().days; track d.key) {
            <button
              type="button"
              class="jour"
              [disabled]="!d.seconds"
              [class.pale]="selected() && selected() !== d.key"
              [attr.aria-pressed]="selected() === d.key"
              [attr.aria-label]="(d.date | date: 'EEEE d MMMM') + ' : ' + duration(d.seconds)"
              (click)="select(d.key)"
            >
              <span class="colonne">
                @if (d.seconds) {
                  <span>{{ duration(d.seconds) }}</span>
                  <i [style.height.%]="(d.seconds / peak()) * 80"></i>
                }
              </span>
              <span class="nom" [class.muted]="d.future">{{ d.date | date: 'EEE d' }}</span>
            </button>
          }
        </div>
      </section>
      <section class="carte">
        @if (games().length) {
          <h2>
            @if (selectedDay(); as d) {
              {{ d.date | date: 'EEEE d MMMM' }} <button type="button" class="lien" (click)="selected.set(null)">Toute la semaine</button>
            } @else {
              Par jeu
            }
          </h2>
          <ul>
            @for (g of games(); track g.id) {
              <li>
                <span
                  >{{ g.name }}
                  @if (data()!.running.includes(g.id)) {
                    <span class="muted">en cours</span>
                  }
                </span>
                <b>{{ duration(g.seconds) }}</b>
                <span class="barre"><i [style.width.%]="(g.seconds / games()[0].seconds) * 100"></i></span>
              </li>
            }
          </ul>
        } @else {
          <p class="vide">
            {{
              offset()
                ? 'Aucune partie enregistrée cette semaine-là.'
                : "Aucune partie enregistrée cette semaine. Le temps se compte tout seul dès qu'un jeu du hub est ouvert, tant que Nemausa reste active près de l'horloge."
            }}
          </p>
        }
      </section>
    }
  `,
  styleUrl: './playtime.css',
})
export class Playtime {
  protected readonly data = signal<PlaytimeData | null>(null);
  protected readonly offset = signal(0);
  protected readonly selected = signal<string | null>(null);
  protected readonly duration = duration;

  private readonly safe = computed<PlaytimeData>(() => this.data() ?? { days: {}, names: {}, running: [] });
  protected readonly current = computed(() => week(this.safe(), this.offset()));
  protected readonly peak = computed(() => Math.max(1, ...this.current().days.map((d) => d.seconds)));
  protected readonly selectedDay = computed(() => this.current().days.find((d) => d.key === this.selected()));
  protected readonly games = computed(() => {
    const key = this.selected();
    return key ? gamesOf(this.safe(), [key]) : this.current().games;
  });
  protected readonly comparison = computed(() => {
    const before = week(this.safe(), this.offset() - 1).total;
    if (!before) return 'Pas de mesure la semaine précédente';
    return `${duration(before)} la semaine précédente${this.offset() ? '' : ' (complète)'}`;
  });

  constructor() {
    let stop: (() => void) | undefined;
    void bridge.then(async (b) => {
      stop = b.onPlaytime((p) => this.data.set(p));
      this.data.set(await b.playtime());
    });
    inject(DestroyRef).onDestroy(() => stop?.());
  }

  protected move(step: number): void {
    this.selected.set(null);
    this.offset.update((o) => Math.min(0, o + step));
  }
  protected select(key: string): void {
    this.selected.update((s) => (s === key ? null : key));
  }
}
