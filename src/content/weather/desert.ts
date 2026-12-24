import type { WeatherDef } from '../types';

const desert: WeatherDef[] = [
  { id: 'desert-clear', name: 'Clear desert air', cloudCover: 0.02, cloudDensity: 0.1, cirrus: 0.15, haze: 9e-6, wind: 2, gust: 0.3, rain: 0, pressure: 0.4, bite: 0.95 },
  { id: 'desert-haze', name: 'Hot haze', cloudCover: 0, cloudDensity: 0.1, cirrus: 0.25, haze: 5.5e-5, wind: 1, gust: 0.2, rain: 0, pressure: 0.2, bite: 0.9 },
  { id: 'desert-breeze', name: 'North breeze', cloudCover: 0.1, cloudDensity: 0.15, cirrus: 0.4, haze: 1.4e-5, wind: 5.5, gust: 0.5, rain: 0, pressure: 0, bite: 1.15 },
  { id: 'desert-high-cloud', name: 'High cloud', cloudCover: 0.28, cloudDensity: 0.2, cirrus: 0.95, haze: 1.6e-5, wind: 2.5, gust: 0.3, rain: 0, pressure: -0.3, bite: 1.2 },
  { id: 'khamsin', name: 'Khamsin, wind full of dust', cloudCover: 0.6, cloudDensity: 0.2, cirrus: 1, haze: 4.2e-4, wind: 9, gust: 0.8, rain: 0, pressure: -0.8, bite: 1.3 },
];
export default desert;
