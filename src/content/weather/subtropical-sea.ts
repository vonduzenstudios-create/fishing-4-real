import type { WeatherDef } from '../types';

/** Warm, shallow seas in the trade winds. */
const subtropicalSea: WeatherDef[] = [
  { id: 'trade-wind', name: 'Trade wind and fair clouds', cloudCover: 0.36, cloudDensity: 0.3, cirrus: 0.25, haze: 1.1e-5, wind: 3.4, gust: 0.35, rain: 0, pressure: 0.1, bite: 1 },
  { id: 'slick-calm', name: 'Slick calm', cloudCover: 0.14, cloudDensity: 0.2, cirrus: 0.45, haze: 2.2e-5, wind: 0.8, gust: 0.2, rain: 0, pressure: 0.4, bite: 0.85 },
  { id: 'sea-thunderheads', name: 'Thunderheads far off', cloudCover: 0.58, cloudDensity: 0.65, cirrus: 0.6, haze: 2e-5, wind: 2.4, gust: 0.5, rain: 0, pressure: -0.4, bite: 1.2 },
  { id: 'tropical-squall', name: 'Squall', cloudCover: 0.95, cloudDensity: 0.9, cirrus: 0.4, haze: 1.6e-4, wind: 7, gust: 0.8, rain: 0.8, pressure: -0.8, bite: 1.15 },
];
export default subtropicalSea;
