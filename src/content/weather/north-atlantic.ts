import type { WeatherDef } from '../types';

/** The coast of northern Norway in early summer. It changes quickly. */
const northAtlantic: WeatherDef[] = [
  { id: 'sea-calm', name: 'Calm and clear', cloudCover: 0.1, cloudDensity: 0.15, cirrus: 0.45, haze: 5e-6, wind: 1.2, gust: 0.2, rain: 0, pressure: 0.6, bite: 0.85 },
  { id: 'sea-breeze', name: 'Sea breeze, some cloud', cloudCover: 0.36, cloudDensity: 0.3, cirrus: 0.45, haze: 8e-6, wind: 4, gust: 0.35, rain: 0, pressure: 0.1, bite: 1 },
  { id: 'low-cloud', name: 'Low cloud', cloudCover: 0.78, cloudDensity: 0.5, cirrus: 0.3, haze: 2e-5, wind: 5.5, gust: 0.45, rain: 0, pressure: -0.3, bite: 1.2 },
  { id: 'sea-squall', name: 'Squall', cloudCover: 0.86, cloudDensity: 0.85, cirrus: 0.1, haze: 5e-5, wind: 9, gust: 0.8, rain: 0.7, pressure: -0.8, bite: 1.35 },
  { id: 'sea-fog', name: 'Sea fog', cloudCover: 0.35, cloudDensity: 0.2, cirrus: 0.4, haze: 5e-4, wind: 0.8, gust: 0.1, rain: 0, pressure: 0.2, bite: 1.1 },
];
export default northAtlantic;
