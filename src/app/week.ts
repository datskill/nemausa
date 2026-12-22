import type { Playtime } from './bridge';

export interface WeekDay {
  key: string;
  date: Date;
  seconds: number;
  future: boolean;
}
export interface Week {
  days: WeekDay[];
  total: number;
  games: { id: string; name: string; seconds: number }[];
}

export const dayKey = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Bilan d'une semaine du lundi au dimanche ; `offset` 0 pour la semaine en cours, -1 pour la précédente. */
export function week(data: Playtime, offset: number, today = new Date()): Week {
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7) + offset * 7 + i);
    const key = dayKey(date);
    const seconds = Object.values(data.days[key] ?? {}).reduce((a, b) => a + b, 0);
    return { key, date, seconds, future: key > dayKey(today) };
  });
  return { days, total: days.reduce((sum, d) => sum + d.seconds, 0), games: gamesOf(data, days.map((d) => d.key)) };
}

export function gamesOf(data: Playtime, keys: string[]): Week['games'] {
  const totals: Record<string, number> = {};
  for (const key of keys) for (const [id, s] of Object.entries(data.days[key] ?? {})) totals[id] = (totals[id] ?? 0) + s;
  return Object.entries(totals)
    .map(([id, seconds]) => ({ id, name: data.names[id] ?? id, seconds }))
    .sort((a, b) => b.seconds - a.seconds);
}

export function duration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}
