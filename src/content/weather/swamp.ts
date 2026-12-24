import type { WeatherDef } from '../types';

/** Autumn on the Gulf coast: damp, still air, mist at sunrise, and now and then a front from the west. */
const swamp: WeatherDef[] = [
  { id: 'bayou-mist', name: 'Mist on the bayou', cloudCover: 0.12, cloudDensity: 0.15, cirrus: 0.45, haze: 3.2e-4, wind: 0.4, gust: 0.1, rain: 0, pressure: 0.3, bite: 1.1 },
  { id: 'bayou-gold', name: 'Still and golden', cloudCover: 0.2, cloudDensity: 0.25, cirrus: 0.4, haze: 6e-5, wind: 0.9, gust: 0.25, rain: 0, pressure: 0.4, bite: 0.95 },
  { id: 'bayou-breeze', name: 'Breeze from the Gulf', cloudCover: 0.45, cloudDensity: 0.35, cirrus: 0.3, haze: 3e-5, wind: 3, gust: 0.5, rain: 0, pressure: -0.1, bite: 1 },
  { id: 'bayou-grey', name: 'Low grey cloud', cloudCover: 0.88, cloudDensity: 0.5, cirrus: 0.3, haze: 9e-5, wind: 1.4, gust: 0.3, rain: 0, pressure: -0.4, bite: 1.25 },
  { id: 'bayou-shower', name: 'Warm rain', cloudCover: 1, cloudDensity: 0.8, cirrus: 0.2, haze: 1.6e-4, wind: 2.6, gust: 0.6, rain: 0.55, pressure: -0.7, bite: 1.35 },
];
export default swamp;
