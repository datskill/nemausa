import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { ProcessGroup, SystemSnapshot, bridge } from './bridge';
import { smooth } from './curve';

const GB = 1024 ** 3;
const format = (n: number, digits = 0) => n.toLocaleString('fr-FR', { maximumFractionDigits: digits, minimumFractionDigits: digits });
export const size = (bytes: number): string =>
  bytes >= 1000 * GB ? `${format(bytes / (1024 * GB), 2)} To` : bytes >= GB ? `${format(bytes / GB, bytes < 100 * GB ? 1 : 0)} Go` : `${format(bytes / 1024 ** 2)} Mo`;

/** Deux minutes d'historique, à raison d'une mesure toutes les deux secondes. */
const HISTORY = 60;

@Component({
  selector: 'app-resources',
  host: { class: 'carte' },
  template: `
    <header>
      <h2>Ce PC</h2>
      @if (gauges().length) {
        <button type="button" class="lien" [attr.aria-expanded]="open()" (click)="toggle()">{{ open() ? 'Fermer' : 'Qui occupe la mémoire ?' }}</button>
      }
    </header>
    @for (g of gauges(); track g.name) {
      <div class="mesure" role="meter" aria-valuemin="0" aria-valuemax="100" [attr.aria-valuenow]="g.percent" [attr.aria-label]="g.name" [class.trace]="g.history" [class.haut]="g.percent >= 90">
        <p class="nom">{{ g.name }}</p>
        <p class="valeur">{{ g.percent }}<small> %</small></p>
        <p class="detail muted">{{ g.detail }}</p>
        @if (g.history) {
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <path [attr.d]="g.history + 'L100 100L0 100Z'" class="aire" />
            <path [attr.d]="g.history" class="ligne" vector-effect="non-scaling-stroke" />
          </svg>
        } @else {
          <span class="barre"><i [style.width.%]="g.percent"></i></span>
        }
      </div>
    } @empty {
      <p class="muted">Lecture des ressources…</p>
    }
      @if (open()) {
        <ul>
          @for (p of processes(); track p.name) {
            <li><span>{{ p.name }}</span><b>{{ size(p.memory) }}</b></li>
          } @empty {
            <li class="muted">{{ processes() ? 'Liste indisponible sur ce PC.' : 'Lecture des applications ouvertes…' }}</li>
          }
          <li class="muted"><span>PC allumé depuis</span><span>{{ uptime() }}</span></li>
        </ul>
      }
  `,
  styles: `
    :host { display: block; }
    header { display: flex; justify-content: space-between; align-items: baseline; font-size: 13px; }
    .mesure { display: grid; grid-template-columns: minmax(0, 1fr) 72px 58px; column-gap: 8px; margin-top: 11px; }
    .nom { font-weight: 550; }
    .valeur { grid-row: 1 / 3; grid-column: 3; align-self: center; text-align: right; font-size: 23px; font-weight: 600; letter-spacing: -.02em; }
    .valeur small { font-size: 14px; font-weight: 500; letter-spacing: 0; color: var(--doux); }
    .nom, .detail { grid-column: 1 / 3; }
    .detail { font-size: 12.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .trace .nom, .trace .detail { grid-column: 1; }
    svg { grid-row: 1 / 3; grid-column: 2; align-self: center; display: block; width: 100%; height: 32px; border-bottom: 1px solid var(--releve); }
    .ligne { fill: none; stroke: var(--azur); stroke-width: 1.75; }
    .aire { fill: var(--azur); opacity: .14; }
    .barre { grid-column: 1 / -1; height: 5px; margin-top: 7px; background: var(--releve); border-radius: 3px; overflow: hidden; }
    .barre i { display: block; height: 100%; background: var(--azur); border-radius: 3px; transition: width .4s; }
    .haut .valeur { color: var(--corail); }
    .haut .barre i { background: var(--corail); }
    .lien { font-size: 13px; }
    ul { margin: 14px 0 0; padding: 0; list-style: none; }
    li { display: flex; justify-content: space-between; gap: 12px; padding: 3px 0; }
    li span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    b { font-weight: 600; }
  `,
})
export class Resources {
  private readonly snapshot = signal<SystemSnapshot | null>(null);
  private readonly history = signal<{ cpu: number[]; gpu: number[] }>({ cpu: [], gpu: [] });
  protected readonly open = signal(false);
  protected readonly processes = signal<ProcessGroup[] | null>(null);
  protected readonly size = size;

  protected readonly gauges = computed(() => {
    const s = this.snapshot();
    if (!s) return [];
    const share = (used: number, total: number) => (total ? Math.round((used / total) * 100) : 0);
    const trace = (values: number[]) => smooth(values, 4, 100, [0, 100]);
    const gauges: { name: string; percent: number; detail: string; history?: string }[] = [
      { name: 'Processeur', percent: s.cpu.load, detail: s.cpu.name, history: trace(this.history().cpu) },
      { name: 'Mémoire vive', percent: share(s.memory.used, s.memory.total), detail: `${size(s.memory.used)} sur ${size(s.memory.total)}` },
      ...(s.gpu
        ? [
            { name: 'Carte graphique', percent: s.gpu.load, detail: `${s.gpu.name}, ${s.gpu.temperature} °C`, history: trace(this.history().gpu) },
            { name: 'Mémoire vidéo', percent: share(s.gpu.used, s.gpu.total), detail: `${size(s.gpu.used)} sur ${size(s.gpu.total)}` },
          ]
        : []),
      ...s.disks.map((d) => ({ name: `Disque ${d.name}`, percent: share(d.used, d.total), detail: `${size(d.total - d.used)} libres` })),
    ];
    return gauges;
  });
  protected readonly uptime = computed(() => {
    const minutes = Math.floor((this.snapshot()?.uptime ?? 0) / 60);
    const days = Math.floor(minutes / 1440);
    const hours = Math.floor(minutes / 60) % 24;
    return days ? `${days} j ${hours} h` : hours ? `${hours} h ${minutes % 60} min` : `${minutes} min`;
  });

  constructor() {
    let stop: (() => void) | undefined;
    let destroyed = false;
    void bridge.then((b) => {
      if (!destroyed) stop = b.onSystem((s) => {
        const push = (values: number[], value: number) => [...(values.length ? values : [value]), value].slice(-HISTORY);
        this.history.update((h) => ({ cpu: push(h.cpu, s.cpu.load), gpu: s.gpu ? push(h.gpu, s.gpu.load) : [] }));
        this.snapshot.set(s);
      });
    });
    inject(DestroyRef).onDestroy(() => {
      destroyed = true;
      stop?.();
    });
  }

  protected async toggle(): Promise<void> {
    this.open.update((o) => !o);
    if (!this.open()) return;
    this.processes.set(null);
    this.processes.set(await (await bridge).processes().catch(() => []));
  }
}
