import type { LocationDef, WeatherDef } from '../content/types';
import { weather as all } from '../content/registry';
import { G } from '../render/globals';
import type { Sky } from '../render/sky';
import type { Water } from '../render/water';
import type { Conditions } from '../sim/appeal';
import { peakAt } from '../sim/forecast';
import { nightfall } from './astro';
import { clamp, damp, lerp, rng, smoothstep } from './math';

/** Clock and weather. It drives the sky, the wind, the water and the mood of the fish. */
export class Environment {
  hour: number;
  /** Game minutes that pass in one real second. */
  pace = 0.2;
  current: WeatherDef;
  private now: WeatherDef;
  private left = 420; private r = rng(Date.now());
  private wetness = 0; private windDir = 0.7;
  /** Midnights that have passed since the player last slept. */
  private midnights = 0;
  /** `day` is the day of the player's own calendar, 1 at first. The moon waxes and wanes with it. */
  constructor(private def: LocationDef, private sky: Sky, private water: Water, private day = 1) {
    this.hour = def.startHour;
    const first = Object.entries(def.weather).sort((a, b) => b[1] - a[1])[0][0];
    this.current = all.get(first)!; this.now = { ...this.current };
    this.sky.altitude = def.altitude;
    // Northern lights belong to a ring around the pole, and ice in the air to the cold.
    this.sky.aurora = smoothstep(56, 63, Math.abs(def.lat)); this.sky.crystals = def.snow ?? 0;
  }
  set(id: string, instantly = false) { const w = all.get(id); if (w) { this.current = w; if (instantly) this.now = { ...w }; this.left = 400 + this.r() * 500; } }
  private next() {
    const e = Object.entries(this.def.weather), total = e.reduce((s, x) => s + x[1], 0); let k = this.r() * total;
    for (const [id, p] of e) { k -= p; if (k <= 0) return this.set(id); }
  }
  update(dt: number) {
    this.hour += (dt * this.pace) / 60;
    if (this.hour >= 24) { this.hour -= 24; this.midnights++; }
    this.left -= dt; if (this.left <= 0) this.next();
    const k = damp(1 / 45, dt), n = this.now as unknown as Record<string, number>, c = this.current as unknown as Record<string, number>;
    for (const f of ['cloudCover', 'cloudDensity', 'cirrus', 'haze', 'wind', 'gust', 'rain', 'snow', 'pressure', 'bite']) n[f] = lerp(n[f] ?? 0, c[f] ?? 0, k);
    this.apply(dt);
  }
  apply(dt = 0) {
    const n = this.now;
    this.sky.setTime(this.def.lat, this.def.dayOfYear + this.midnights, this.hour, this.moonAge);
    Object.assign(this.sky.state, { cloudCover: n.cloudCover, cloudDensity: n.cloudDensity, cirrus: n.cirrus, haze: n.haze });
    G.uHaze.value.set(n.haze, n.haze > 1e-4 ? lerp(900, 60, smoothstep(1e-4, 6e-4, n.haze) * (1 - Math.max(n.rain, Math.min(1, this.snow * 1.6)))) : 900);
    this.windDir += Math.sin(this.hour * 3) * 0.002 * dt;
    G.uWind.value.set(Math.cos(this.windDir), Math.sin(this.windDir), n.wind, n.gust);
    this.water.rain = n.rain;
    this.wetness += (clamp(n.rain * 1.5) - this.wetness) * damp(n.rain > 0.1 ? 0.05 : 0.01, dt);
    G.uWetness.value = this.wetness;
  }
  /** Days since the new moon. */
  get moonAge() { return ((this.def.moonAge ?? 12) + this.day - 1 + this.midnights + this.hour / 24) % 29.53; }
  /** Dawn of another day. */
  wake(day: number) { this.day = day; this.midnights = 0; this.jump(6.1); }
  /** The hour at which it will be dark today. Null when that has passed, or where the summer sun stays up. */
  get dusk() { const h = nightfall(this.def.lat, this.def.dayOfYear); return h !== null && this.hour < h - 0.3 && G.sun.value.y > -0.17 ? h : null; }
  waitForDark() { const h = this.dusk; if (h !== null) this.jump(h); }
  /** Days as the fish count them: a night on the bank ends one, too. */
  get today() { return this.day + this.midnights; }
  /** How much hungrier the fish are at this hour than usual. 1 = no more. */
  get peak() { return peakAt(this.def.id, this.today, this.hour); }
  /** Rest on the bank until the clock shows this hour, tomorrow if it has passed today. */
  waitUntil(hour: number) {
    const far = (hour - this.hour + 24) % 24;
    if (hour <= this.hour) this.midnights++;
    if (far > 1.5) { this.next(); this.now = { ...this.current }; }
    this.jump(hour);
  }
  private jump(hour: number) { this.hour = hour; this.apply(); this.sky.bakeNow(); }
  get wind() { return this.now.wind; }
  get rain() { return this.now.rain; }
  get snow() { return this.now.snow ?? 0; }
  get daylight() { return smoothstep(-0.08, 0.35, G.sun.value.y) * lerp(1, 0.6, this.now.cloudCover); }
  conditions(): Conditions {
    const w = this.def.water, turbid = (w.scattering[0] + w.scattering[1] + w.scattering[2]) / 3 + w.absorption[1];
    return { hour: this.hour, waterTemp: this.def.waterTemp, pressure: this.now.pressure, bite: this.now.bite * this.peak, clarity: clamp(Math.exp(-turbid * 2.2)), light: this.daylight };
  }
  clock() { const h = Math.floor(this.hour), m = Math.floor((this.hour - h) * 60); return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; }
}
