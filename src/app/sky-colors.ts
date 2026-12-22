/** Dégradés du ciel. Toutes les teintes gardent un texte blanc lisible (contraste d'au moins 4,5). */
const SKIES = {
  jour: ['#14508f', '#2a73b3'],
  jourGris: ['#374b61', '#566d85'],
  pluie: ['#2a3745', '#46596c'],
  aube: ['#243a6b', '#6a5488', '#a4566e'],
  soir: ['#2a2a5e', '#7d3f66', '#b0533b'],
  nuit: ['#0c1738', '#213769'],
  nuitGrise: ['#1a2130', '#313c4f'],
};
export type Sky = keyof typeof SKIES;

const minutes = (iso: string) => Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16));

export interface SkyView {
  sky: Sky;
  day: boolean;
  /** Avancée du soleil (ou de la lune) d'un horizon à l'autre, de 0 à 1. */
  progress: number;
  gradient: string;
}

/** Ciel à afficher selon l'heure, le lever, le coucher et le temps qu'il fait. */
export function skyAt(now: Date, sunrise: string, sunset: string, code: number): SkyView {
  const t = now.getHours() * 60 + now.getMinutes();
  const rise = minutes(sunrise);
  const set = minutes(sunset);
  const day = t >= rise && t < set;
  const progress = day ? (t - rise) / (set - rise) : ((t - set + 1440) % 1440) / (rise - set + 1440);
  const wet = code >= 51;
  const grey = code >= 3;

  let sky: Sky;
  if (wet) sky = day ? 'pluie' : 'nuitGrise';
  else if (!grey && Math.abs(t - rise) <= 45) sky = 'aube';
  else if (!grey && Math.abs(t - set) <= 45) sky = 'soir';
  else if (day) sky = grey ? 'jourGris' : 'jour';
  else sky = grey ? 'nuitGrise' : 'nuit';
  return { sky, day, progress, gradient: `linear-gradient(105deg, ${SKIES[sky].join(', ')})` };
}
