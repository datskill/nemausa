/**
 * Courbe lissée dans un repère de 0 à 100, du plus haut (`top`) au plus bas (`bottom`).
 * Les tangentes horizontales entre voisins évitent d'inventer des pics qui n'existent pas.
 */
export function smooth(values: number[], top: number, bottom: number, range?: [number, number]): string {
  if (values.length < 2) return '';
  const [min, max] = range ?? [Math.min(...values), Math.max(...values)];
  const x = (i: number) => (i / (values.length - 1)) * 100;
  const y = (v: number) => bottom - ((v - min) / (max - min || 1)) * (bottom - top);
  const slope = values.map((v, i) => {
    const before = v - values[i - 1];
    const after = values[i + 1] - v;
    return i === 0 || i === values.length - 1 || before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  });
  let path = `M${x(0)} ${y(values[0]).toFixed(2)}`;
  for (let i = 1; i < values.length; i++) {
    const third = 100 / (values.length - 1) / 3;
    path += `C${(x(i - 1) + third).toFixed(2)} ${y(values[i - 1] + slope[i - 1] / 3).toFixed(2)} ${(x(i) - third).toFixed(2)} ${y(values[i] - slope[i] / 3).toFixed(2)} ${x(i).toFixed(2)} ${y(values[i]).toFixed(2)}`;
  }
  return path;
}
