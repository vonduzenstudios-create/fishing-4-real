import type { WeatherDef } from '../types';

/** The wettest inhabited corner of New Zealand: almost seven metres of rain in a year, and it can change within the hour. */
const fiordland: WeatherDef[] = [
  { id: 'fiord-still', name: 'Still, cloud on the walls', cloudCover: 0.5, cloudDensity: 0.32, cirrus: 0.4, haze: 2.4e-5, wind: 0.7, gust: 0.2, rain: 0, pressure: 0.2, bite: 1.05 },
  { id: 'fiord-clear', name: 'Clear', cloudCover: 0.16, cloudDensity: 0.2, cirrus: 0.4, haze: 7e-6, wind: 1.6, gust: 0.3, rain: 0, pressure: 0.6, bite: 0.85 },
  { id: 'fiord-breeze', name: 'Sea breeze', cloudCover: 0.36, cloudDensity: 0.3, cirrus: 0.3, haze: 1.2e-5, wind: 5, gust: 0.5, rain: 0, pressure: 0.1, bite: 1.05 },
  { id: 'fiord-drizzle', name: 'Drizzle', cloudCover: 0.9, cloudDensity: 0.5, cirrus: 0.2, haze: 5.5e-5, wind: 1.2, gust: 0.3, rain: 0.22, pressure: -0.4, bite: 1.25 },
  { id: 'fiord-downpour', name: 'Downpour', cloudCover: 1, cloudDensity: 0.85, cirrus: 0.2, haze: 1.1e-4, wind: 4, gust: 0.8, rain: 0.9, pressure: -0.8, bite: 1.3 },
];
export default fiordland;
