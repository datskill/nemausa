import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { Christmas } from './christmas';
import { Icon, weatherIcon } from './icon';
import { skyAt } from './sky-colors';
import { ThemeState } from './theme-state';
import { WeatherState } from './weather-state';
import { describe, warnings, windName } from './weather-text';

/** Arcades de l'amphithéâtre : deux étages d'arches découpés dans une façade. */
const ARENA = (() => {
  const arch = (x: number, y: number, w: number, h: number) => `M${x} ${y + h}V${y + w / 2}a${w / 2} ${w / 2} 0 0 1 ${w} 0V${y + h}Z`;
  let path = 'M104 130V84q96-9 192 0v46Z';
  for (let i = 0; i < 13; i++) path += arch(109.5 + i * 14.2, 110, 9.5, 20) + arch(110.5 + i * 14.2, 90, 7.5, 13);
  return path;
})();

@Component({
  selector: 'app-sky',
  imports: [Christmas, DatePipe, DecimalPipe, Icon],
  host: { '[style.background]': 'view().gradient' },
  template: `
    @if (christmas()) { <app-christmas /> }
    <div class="heure">
      <time>{{ now() | date: 'HH:mm' }}</time>
      <p>{{ now() | date: 'EEEE d MMMM' }}</p>
    </div>

    <svg class="arc" viewBox="0 0 400 156" role="img" [attr.aria-label]="arcLabel()">
      <path d="M20 130A180 112 0 0 1 380 130" class="course" />
      <circle [attr.cx]="body().x" [attr.cy]="body().y" r="19" class="halo" />
      <circle [attr.cx]="body().x" [attr.cy]="body().y" r="10" [class]="view().day ? 'soleil' : 'lune'" />
      <path [attr.d]="arena" fill-rule="evenodd" class="arenes" [class.eclairees]="!view().day" />
      @if (christmas()) {
        <path d="M105 83q95-8.500 190 0" class="neige-toit" />
        <g transform="translate(326 130)">
          <path d="M-3-9h6v9h-6Z" class="tronc" />
          <path d="M0-60 11-42H6L16-25H9L21-8H-21L-9-25H-16L-6-42H-11Z" class="sapin" />
          <path d="M-10-42Q-3-39 3-42M-15-25Q-6-21 4-25M-20-8Q-8-4 6-8" class="sapin-neige" />
          <circle cx="4" cy="-35" r="2.200" class="boule-or" /><circle cx="-5" cy="-30" r="2.200" class="boule-rouge" />
          <circle cx="9" cy="-15" r="2.400" class="boule-rouge" /><circle cx="-7" cy="-14" r="2.400" class="boule-or" />
          <path d="M0-70 2.300-63.500 9-63.400 3.700-59.300 5.600-52.800 0-56.700-5.600-52.800-3.700-59.300-9-63.400-2.300-63.500Z" class="etoile" />
        </g>
      }
      <path d="M0 130H400" class="horizon" />
      @if (weather.today(); as t) {
        <text x="20" y="150">{{ (view().day ? t.sunrise : t.sunset) | date: 'H:mm' }}</text>
        <text x="380" y="150">{{ (view().day ? t.sunset : t.sunrise) | date: 'H:mm' }}</text>
      }
    </svg>

    @if (weather.data(); as w) {
      <div class="meteo">
        <div class="maintenant">
          <app-icon [name]="icon(w.current.code, w.current.isDay)" [size]="46" />
          <p class="degres">{{ w.current.temperature | number: '1.0-0' }}°</p>
          <div>
            <p class="lieu">Nîmes</p>
            <p>{{ describe(w.current.code, w.current.isDay) }}</p>
            <p>Ressenti {{ w.current.feelsLike | number: '1.0-0' }}°</p>
          </div>
        </div>
        <p class="vent">
          <!-- La flèche pointe vers où souffle le vent. -->
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path d="M12 21 6 6l6 3 6-3Z" [attr.transform]="'rotate(' + w.current.windDirection + ' 12 12)'" />
          </svg>
          <span>{{ wind() }} {{ w.current.windSpeed | number: '1.0-0' }} km/h, rafales {{ w.current.windGusts | number: '1.0-0' }}</span>
        </p>
        @if (warning(); as text) { <p class="alerte">{{ text }}</p> }
        @else { <p class="humidite">Humidité {{ w.current.humidity }} %</p> }
      </div>
    } @else if (weather.failed()) {
      <div class="meteo">
        <p>La météo n'a pas pu être chargée.<br>Vérifie la connexion internet.</p>
        <button type="button" class="bouton principal" (click)="weather.load(true)" [disabled]="weather.loading()">Réessayer</button>
      </div>
    }
  `,
  styleUrl: './sky.css',
})
export class SkyBanner {
  protected readonly weather = inject(WeatherState);
  private readonly theme = inject(ThemeState);
  protected readonly christmas = computed(() => this.theme.current() === 'noel');
  protected readonly now = signal(new Date());
  protected readonly arena = ARENA;
  protected readonly icon = weatherIcon;
  protected readonly describe = describe;

  protected readonly view = computed(() => {
    const today = this.weather.today();
    return skyAt(this.now(), today?.sunrise ?? 'T07:00', today?.sunset ?? 'T19:30', this.weather.data()?.current.code ?? 0);
  });
  protected readonly body = computed(() => {
    const angle = Math.PI * this.view().progress;
    return { x: 200 - 180 * Math.cos(angle), y: 130 - 112 * Math.sin(angle) };
  });
  protected readonly arcLabel = computed(() => (this.view().day ? 'Course du soleil' : 'Course de la nuit') + ' au-dessus des arènes de Nîmes');
  protected readonly wind = computed(() => {
    const c = this.weather.data()?.current;
    return c ? windName(c.windSpeed, c.windDirection) : '';
  });
  protected readonly warning = computed(() => {
    const data = this.weather.data();
    return data ? warnings(data).join('. ') : '';
  });

  constructor() {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      this.now.set(new Date());
      timer = setTimeout(tick, 1000 - (Date.now() % 1000));
    };
    tick();
    inject(DestroyRef).onDestroy(() => clearTimeout(timer));
  }
}
