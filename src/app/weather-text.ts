import type { Weather } from './bridge';

/** Codes météo WMO renvoyés par Open-Meteo. */
export function describe(code: number, isDay = true): string {
  if (code === 0) return isDay ? 'Grand soleil' : 'Ciel dégagé';
  if (code === 1) return isDay ? 'Plutôt ensoleillé' : 'Ciel plutôt dégagé';
  if (code === 2) return 'Passages nuageux';
  if (code === 3) return 'Couvert';
  if (code === 45 || code === 48) return 'Brouillard';
  if (code >= 51 && code <= 57) return 'Bruine';
  if (code === 66 || code === 67) return 'Pluie verglaçante';
  if (code === 61) return 'Pluie faible';
  if (code === 63) return 'Pluie';
  if (code === 65) return 'Forte pluie';
  if (code >= 71 && code <= 77) return 'Neige';
  if (code >= 80 && code <= 82) return 'Averses';
  if (code === 85 || code === 86) return 'Averses de neige';
  if (code >= 95) return 'Orage';
  return 'Temps variable';
}

const POINTS = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'];

/** Nom local du vent quand sa force et sa direction s'y prêtent, sinon sa provenance. */
export function windName(speed: number, direction: number): string {
  if (speed < 5) return 'Vent calme';
  if (speed >= 25 && (direction >= 315 || direction <= 25)) return 'Mistral';
  if (speed >= 15 && direction >= 100 && direction <= 170) return 'Marin';
  const point = POINTS[Math.round(direction / 45) % 8];
  return `Vent ${/^[eo]/.test(point) ? "d'" : 'de '}${point}`.replace('de sud', 'du sud').replace('de nord', 'du nord');
}

/** Ce qui mérite d'être signalé aujourd'hui (seuils indicatifs, pas une vigilance officielle). */
export function warnings(weather: Weather): string[] {
  const today = weather.days[0];
  if (!today) return [];
  const list: string[] = [];
  if (today.gusts >= 70) list.push(`Rafales jusqu'à ${Math.round(today.gusts)} km/h aujourd'hui`);
  if (today.rain >= 40) list.push(`Fortes pluies : ${Math.round(today.rain)} mm attendus`);
  if (today.max >= 36) list.push(`Forte chaleur : ${Math.round(today.max)}° prévus`);
  if (today.min <= 0) list.push(`Gel : ${Math.round(today.min)}° au plus bas`);
  return list;
}
