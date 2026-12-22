'use strict';

const NIMES = { latitude: 43.8367, longitude: 4.3601 };
const MAX_AGE = 10 * 60 * 1000;

function weatherUrl() {
  const params = new URLSearchParams({
    ...NIMES,
    current:
      'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m',
    hourly: 'temperature_2m,precipitation_probability',
    daily:
      'weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_sum,precipitation_probability_max,wind_gusts_10m_max,uv_index_max',
    timezone: 'Europe/Paris',
    forecast_days: '6',
  });
  return `https://api.open-meteo.com/v1/forecast?${params}`;
}

/** Met la réponse d'Open-Meteo dans la forme attendue par l'interface. */
function normalize(raw, now = Date.now()) {
  const { current: c, hourly: h, daily: d } = raw;
  // Les heures sont locales (Europe/Paris) : on compare des chaînes, sans conversion.
  const start = Math.max(0, h.time.findIndex((t) => t.slice(0, 13) === c.time.slice(0, 13)));
  return {
    fetchedAt: now,
    current: {
      temperature: c.temperature_2m,
      feelsLike: c.apparent_temperature,
      humidity: c.relative_humidity_2m,
      precipitation: c.precipitation,
      code: c.weather_code,
      isDay: c.is_day === 1,
      windSpeed: c.wind_speed_10m,
      windDirection: c.wind_direction_10m,
      windGusts: c.wind_gusts_10m,
    },
    hours: h.time.slice(start, start + 25).map((time, i) => ({
      time,
      temperature: h.temperature_2m[start + i],
      rainChance: h.precipitation_probability[start + i] ?? 0,
    })),
    days: d.time.map((date, i) => ({
      date,
      code: d.weather_code[i],
      min: d.temperature_2m_min[i],
      max: d.temperature_2m_max[i],
      rain: d.precipitation_sum[i] ?? 0,
      rainChance: d.precipitation_probability_max[i] ?? 0,
      gusts: d.wind_gusts_10m_max[i] ?? 0,
      uv: d.uv_index_max[i] ?? 0,
      sunrise: d.sunrise[i],
      sunset: d.sunset[i],
    })),
  };
}

/** Renvoie la météo ; en cas de panne réseau, la dernière connue avec `stale: true`. */
async function getWeather({ fetch, store, force = false, now = Date.now() }) {
  const cached = store.data.weather;
  if (!force && cached && now - cached.fetchedAt < MAX_AGE) return { ...cached, stale: false };
  try {
    const response = await fetch(weatherUrl(), { signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error(`Open-Meteo a répondu ${response.status}`);
    const weather = normalize(await response.json(), now);
    store.data.weather = weather;
    store.save();
    return { ...weather, stale: false };
  } catch (error) {
    if (cached) return { ...cached, stale: true };
    throw error;
  }
}

module.exports = { getWeather, normalize, weatherUrl };
