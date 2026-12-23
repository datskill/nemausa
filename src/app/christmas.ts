import { Component } from '@angular/core';

/** Flocons répartis régulièrement puis décalés : même sans animation, le ciel reste bien rempli. */
const FLAKES = Array.from({ length: 44 }, (_, i) => {
  const spread = (step: number) => (i * step) % 1;
  const duration = 9 + spread(0.37) * 9;
  return {
    left: spread(0.618) * 100,
    top: spread(0.414) * 100,
    size: 2 + spread(0.73) * 4,
    opacity: 0.35 + spread(0.29) * 0.5,
    duration,
    delay: -spread(0.414) * duration,
    drift: -14 + spread(0.53) * 40,
  };
});

/** Décor du bandeau pour le thème de Noël : neige derrière les textes, guirlande sous le ciel. */
@Component({
  selector: 'app-christmas',
  host: { 'aria-hidden': 'true' },
  template: `
    <div class="neige">
      @for (f of flakes; track $index) {
        <i [style.left.%]="f.left" [style.top.%]="f.top" [style.width.px]="f.size" [style.height.px]="f.size" [style.opacity]="f.opacity"
          [style.animation-duration.s]="f.duration" [style.animation-delay.s]="f.delay" [style.--derive.px]="f.drift"></i>
      }
    </div>
    <svg class="guirlande" width="100%" height="24">
      <defs>
        <pattern id="fil" width="120" height="24" patternUnits="userSpaceOnUse"><path d="M0 1Q60 17 120 1" /></pattern>
        <pattern id="paires" width="120" height="24" patternUnits="userSpaceOnUse">
          <ellipse cx="15" cy="11" rx="3.5" ry="5" fill="#ff5d52" /><ellipse cx="75" cy="14" rx="3.5" ry="5" fill="#5fd18b" />
        </pattern>
        <pattern id="impaires" width="120" height="24" patternUnits="userSpaceOnUse">
          <ellipse cx="45" cy="14" rx="3.5" ry="5" fill="#ffd166" /><ellipse cx="105" cy="11" rx="3.5" ry="5" fill="#6cb8ff" />
        </pattern>
      </defs>
      <rect width="100%" height="24" fill="url(#fil)" />
      <rect width="100%" height="24" fill="url(#paires)" class="lampes" />
      <rect width="100%" height="24" fill="url(#impaires)" class="lampes decalees" />
    </svg>
  `,
  styles: `
    :host { position: absolute; inset: 0; z-index: -1; pointer-events: none; }
    .neige { position: absolute; inset: 0; overflow: hidden; }
    .neige i { position: absolute; border-radius: 50%; background: #fff; }
    .guirlande { position: absolute; left: 0; top: 100%; display: block; }
    #fil path { fill: none; stroke: #4b6a5e; stroke-width: 1.5; }
    @media (prefers-reduced-motion: no-preference) {
      .neige i { top: -8px !important; animation: chute linear infinite; }
      .lampes { animation: scintille 3.200s ease-in-out infinite; }
      .decalees { animation-delay: -1.600s; }
    }
    @keyframes chute { to { transform: translate(var(--derive), 260px); } }
    @keyframes scintille { 50% { opacity: .35; } }
  `,
})
export class Christmas {
  protected readonly flakes = FLAKES;
}
