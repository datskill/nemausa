import { Component, computed, input } from '@angular/core';

const CLOUD = 'M7 18.5h9.8a3.9 3.9 0 0 0 .5-7.8 5.6 5.6 0 0 0-10.8-1A4.45 4.45 0 0 0 7 18.5Z';
const HIGH_CLOUD = 'M7 15.5h9.8a3.9 3.9 0 0 0 .5-7.8 5.6 5.6 0 0 0-10.8-1A4.45 4.45 0 0 0 7 15.5Z';

const PATHS = {
  jeux: 'M7.5 7h9A4.5 4.5 0 0 1 21 11.4l.6 4.2a2.4 2.4 0 0 1-4.3 1.7L15.6 15H8.4l-1.7 2.3a2.4 2.4 0 0 1-4.3-1.7l.6-4.2A4.5 4.5 0 0 1 7.500 7ZM8 9.500v3M6.500 11h3M15.500 11h.01M17.500 11h.01',
  temps: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7.500V12l3 2',
  nettoyage: 'M5 7h14M9.5 7V4.500h5V7M7 7l.8 12.500h8.400L17 7M10.300 10.500v5.500M13.700 10.500v5.500',
  dossier: 'M3.500 7a1.500 1.500 0 0 1 1.500-1.500h4.200l2 2.500H19a1.500 1.500 0 0 1 1.500 1.500v8A1.500 1.500 0 0 1 19 19H5a1.500 1.500 0 0 1-1.500-1.500Z',
  securite: 'M12 3l7.500 2.800v5.700c0 4.500-3 7.800-7.500 9.500-4.500-1.700-7.500-5-7.500-9.500V5.800ZM9 12l2.200 2.200L15.300 10',
  alerte: 'M12 3l7.500 2.800v5.700c0 4.500-3 7.800-7.500 9.500-4.500-1.700-7.500-5-7.500-9.500V5.800ZM12 8v4.500M12 15.500h.01',
  reglages: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.200a2.200 2.200 0 1 0 0-4.400 2.200 2.200 0 0 0 0 4.400ZM9 19.200a2.200 2.200 0 1 0 0-4.400 2.200 2.200 0 0 0 0 4.400Z',
  telecharger: 'M12 4v11M7.500 10.500 12 15l4.500-4.500M5 19.500h14',
  chercher: 'M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13ZM15.500 15.500 20 20',
  plus: 'M12 5v14M5 12h14',
  actualiser: 'M19.500 12a7.500 7.500 0 1 1-2.200-5.300L19.500 9M19.500 4.500V9H15',
  etoile: 'M12 3.800l2.500 5.200 5.700.8-4.100 4 1 5.700L12 16.800l-5.100 2.700 1-5.700-4.100-4 5.700-.8Z',
  options: 'M12 5.500h.01M12 12h.01M12 18.500h.01',
  gauche: 'M14.500 6l-6 6 6 6',
  droite: 'M9.500 6l6 6-6 6',
  soleil: 'M12 16.500a4.500 4.500 0 1 0 0-9 4.500 4.500 0 0 0 0 9ZM12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M5.300 18.700l1.400-1.400M17.300 6.700l1.400-1.400',
  lune: 'M20 14.200A8.300 8.300 0 0 1 9.800 4a8.300 8.300 0 1 0 10.200 10.200Z',
  eclaircie: `${CLOUD}M4.200 8.500A4 4 0 0 1 8 4.500M8 1.500v.8M2.800 3.300l.6.6M1 8.500h.8`,
  nuage: CLOUD,
  pluie: `${HIGH_CLOUD}M8 18.500 7 21M12.500 18.500l-1 2.500M17 18.500 16 21`,
  neige: `${HIGH_CLOUD}M8 19.500h.01M12 21h.01M16 19.500h.01`,
  orage: `${HIGH_CLOUD}M12.500 14 10.500 18h3l-2 4`,
  brouillard: 'M5 8h14M3 12h13M19 12h2M6 16h12',
} as const;
export type IconName = keyof typeof PATHS;

@Component({
  selector: 'app-icon',
  host: { 'aria-hidden': 'true' },
  template: `<svg viewBox="0 0 24 24" [attr.width]="size()" [attr.height]="size()"><path [attr.d]="path()" [class.plein]="filled()" [class.gras]="name() === 'options'" /></svg>`,
  styles: `
    :host { display: inline-flex; flex: none; }
    path { fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
    .plein { fill: currentColor; }
    .gras { stroke-width: 3; }
  `,
})
export class Icon {
  readonly name = input.required<IconName>();
  readonly size = input(20);
  readonly filled = input(false);
  protected readonly path = computed(() => PATHS[this.name()]);
}

/** Icône correspondant à un code météo WMO. */
export function weatherIcon(code: number, isDay = true): IconName {
  if (code <= 1) return isDay ? 'soleil' : 'lune';
  if (code === 2) return isDay ? 'eclaircie' : 'nuage';
  if (code === 3) return 'nuage';
  if (code === 45 || code === 48) return 'brouillard';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'neige';
  if (code >= 95) return 'orage';
  return code >= 51 ? 'pluie' : 'nuage';
}
