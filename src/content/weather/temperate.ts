import type { WeatherDef } from '../types';

const temperate: WeatherDef[] = [
  { id: 'clear', name: 'Clear', cloudCover: 0.12, cloudDensity: 0.15, cirrus: 0.3, haze: 6e-6, wind: 1.5, gust: 0.3, rain: 0, pressure: 0.5, bite: 0.8 },
  { id: 'fair', name: 'Fair, some cloud', cloudCover: 0.42, cloudDensity: 0.3, cirrus: 0.5, haze: 9e-6, wind: 2.5, gust: 0.4, rain: 0, pressure: 0.2, bite: 1 },
  { id: 'overcast', name: 'Overcast', cloudCover: 0.86, cloudDensity: 0.5, cirrus: 0.4, haze: 2.5e-5, wind: 3, gust: 0.5, rain: 0, pressure: -0.3, bite: 1.25 },
  { id: 'rain', name: 'Rain', cloudCover: 1, cloudDensity: 0.85, cirrus: 0.2, haze: 1.3e-4, wind: 4.5, gust: 0.7, rain: 0.6, pressure: -0.7, bite: 1.35 },
  { id: 'mist', name: 'Morning mist', cloudCover: 0.3, cloudDensity: 0.2, cirrus: 0.5, haze: 6e-4, wind: 0.4, gust: 0.1, rain: 0, pressure: 0.3, bite: 1.1 },
];
export default temperate;
