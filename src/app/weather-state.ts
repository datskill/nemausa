import { Injectable, computed, signal } from '@angular/core';
import { Weather, bridge } from './bridge';

/** Météo partagée entre le bandeau et la carte des prévisions. */
@Injectable({ providedIn: 'root' })
export class WeatherState {
  readonly data = signal<Weather | null>(null);
  readonly failed = signal(false);
  readonly loading = signal(false);
  readonly today = computed(() => this.data()?.days[0]);

  constructor() {
    void this.load();
    setInterval(() => void this.load(), 10 * 60 * 1000);
    window.addEventListener('online', () => void this.load(true));
  }

  async load(force = false): Promise<void> {
    this.loading.set(true);
    try {
      this.data.set(await (await bridge).weather(force));
      this.failed.set(false);
    } catch {
      this.failed.set(true);
    } finally {
      this.loading.set(false);
    }
  }
}
