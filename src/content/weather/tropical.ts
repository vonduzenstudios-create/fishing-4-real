import type { WeatherDef } from '../types';

/** Hot, wet air over rain forest: always some haze, big clouds by day, and downpours that come and go. */
const tropical: WeatherDef[] = [
  { id: 'tropical-morning', name: 'Humid, thin mist', cloudCover: 0.32, cloudDensity: 0.25, cirrus: 0.45, haze: 2.4e-4, wind: 0.6, gust: 0.2, rain: 0, pressure: 0.2, bite: 1.1 },
  { id: 'tropical-fair', name: 'Hot, towering cloud', cloudCover: 0.45, cloudDensity: 0.4, cirrus: 0.4, haze: 6e-5, wind: 1.4, gust: 0.4, rain: 0, pressure: 0.1, bite: 0.95 },
  { id: 'tropical-haze', name: 'Close and overcast', cloudCover: 0.85, cloudDensity: 0.5, cirrus: 0.4, haze: 1.2e-4, wind: 0.9, gust: 0.4, rain: 0, pressure: -0.5, bite: 1.3 },
  { id: 'tropical-rain', name: 'Downpour', cloudCover: 1, cloudDensity: 0.95, cirrus: 0.2, haze: 9e-4, wind: 3.2, gust: 0.8, rain: 1, pressure: -0.7, bite: 1.2 },
];
export default tropical;
