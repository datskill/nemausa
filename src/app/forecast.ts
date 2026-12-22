import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { Icon, weatherIcon } from './icon';
import { smooth } from './curve';
import { WeatherState } from './weather-state';
import { describe } from './weather-text';

@Component({
  selector: 'app-forecast',
  imports: [DatePipe, DecimalPipe, Icon],
  host: { class: 'carte' },
  template: `
    @if (weather.data(); as w) {
      <header>
        <h2>Prochaines 24 h</h2>
        <button type="button" class="muted" (click)="weather.load(true)" [disabled]="weather.loading()" [attr.aria-label]="'Actualiser la météo'"
          [title]="'Données Open-Meteo de ' + (w.fetchedAt | date: 'HH:mm') + '. Cliquer pour actualiser.'">
          {{ w.stale ? 'Hors ligne, ' : '' }}{{ w.fetchedAt | date: 'HH:mm' }} <app-icon name="actualiser" [size]="15" />
        </button>
      </header>
      <p class="lecture">
        @if (point(); as p) { {{ +p.time.slice(11, 13) }} h : {{ p.temperature | number: '1.0-0' }}°, pluie {{ p.rainChance }} % }
        @else { {{ summary() }} }
      </p>
      <div class="graphe" (pointermove)="hover($event)" (pointerleave)="index.set(null)">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path [attr.d]="line() + 'L100 130L0 130Z'" class="aire" />
          <path [attr.d]="line()" class="ligne" vector-effect="non-scaling-stroke" />
        </svg>
        @if (index() !== null) { <i class="repere" [style.left.%]="(index()! / (w.hours.length - 1)) * 100"></i> }
      </div>
      <div class="heures muted" aria-hidden="true">
        @for (h of w.hours; track h.time) { @if ($index % 6 === 0) { <span>{{ +h.time.slice(11, 13) }} h</span> } }
      </div>
      <ul>
        @for (d of w.days.slice(1); track d.date) {
          <li [title]="describe(d.code) + ', pluie ' + d.rainChance + ' %, rafales ' + (d.gusts | number: '1.0-0') + ' km/h'">
            <span class="nom">{{ d.date | date: 'EEE' }}</span>
            <app-icon [name]="icon(d.code)" [size]="20" />
            <span class="muted">{{ d.min | number: '1.0-0' }}°</span>
            <span class="plage"><i [style.left.%]="at(d.min)" [style.right.%]="100 - at(d.max)"></i></span>
            <b>{{ d.max | number: '1.0-0' }}°</b>
          </li>
        }
      </ul>
    } @else {
      <h2>Prévisions</h2>
      <p class="muted">{{ weather.failed() ? 'Indisponibles sans connexion.' : 'Chargement…' }}</p>
    }
  `,
  styles: `
    :host { display: block; }
    header { display: flex; justify-content: space-between; align-items: center; }
    header button { display: flex; align-items: center; gap: 5px; font-size: 13px; }
    header button:hover { color: var(--texte); }
    .lecture { margin-top: 2px; color: var(--doux); }
    .graphe { position: relative; height: 50px; margin-top: 8px; }
    svg { display: block; width: 100%; height: 100%; overflow: visible; }
    .graphe svg { overflow: hidden; }
    .ligne { fill: none; stroke: var(--azur); stroke-width: 2; }
    .aire { fill: var(--azur); opacity: .14; }
    .repere { position: absolute; inset-block: 0; width: 1px; background: var(--texte); pointer-events: none; }
    .heures { display: flex; justify-content: space-between; margin-top: 5px; font-size: 12px; }
    ul { margin: 8px 0 0; padding: 0; list-style: none; }
    li { display: grid; grid-template-columns: 36px 22px 26px 1fr 26px; align-items: center; gap: 8px; height: 26px; }
    li b { text-align: right; font-weight: 600; }
    li .muted { text-align: right; }
    .nom::first-letter { text-transform: uppercase; }
    .nom { display: inline-block; }
    .plage { position: relative; height: 5px; background: var(--releve); border-radius: 3px; }
    .plage i { position: absolute; inset-block: 0; min-width: 5px; background: var(--azur); border-radius: 3px; }
  `,
})
export class Forecast {
  protected readonly weather = inject(WeatherState);
  protected readonly icon = weatherIcon;
  protected readonly describe = describe;
  protected readonly index = signal<number | null>(null);

  private readonly hours = computed(() => this.weather.data()?.hours ?? []);
  protected readonly line = computed(() => smooth(this.hours().map((h) => h.temperature), 6, 94));
  protected readonly point = computed(() => (this.index() === null ? null : this.hours()[this.index()!]));
  protected readonly summary = computed(() => {
    const hours = this.hours();
    if (!hours.length) return '';
    const t = hours.map((h) => h.temperature);
    const peak = hours.reduce((best, h) => (h.rainChance > best.rainChance ? h : best));
    const rain = peak.rainChance >= 20 ? `pluie ${peak.rainChance} % vers ${Number(peak.time.slice(11, 13))} h` : 'pas de pluie prévue';
    return `De ${Math.round(Math.min(...t))}° à ${Math.round(Math.max(...t))}°, ${rain}`;
  });

  private readonly bounds = computed(() => {
    const days = this.weather.data()?.days.slice(1) ?? [];
    return { min: Math.min(...days.map((d) => d.min)), max: Math.max(...days.map((d) => d.max)) };
  });
  protected at(value: number): number {
    const { min, max } = this.bounds();
    return max > min ? ((value - min) / (max - min)) * 100 : 0;
  }

  protected hover(event: PointerEvent): void {
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const last = this.hours().length - 1;
    this.index.set(Math.max(0, Math.min(last, Math.round(((event.clientX - box.left) / box.width) * last))));
  }
}
