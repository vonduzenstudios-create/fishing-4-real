import type { WeatherDef } from '../types';

/** Late winter in the north: cold high pressure, ice crystals in the air, snow with the fronts. */
const arctic: WeatherDef[] = [
  { id: 'arctic-clear', name: 'Clear and cold', cloudCover: 0.06, cloudDensity: 0.12, cirrus: 0.35, haze: 5e-6, wind: 1, gust: 0.3, rain: 0, pressure: 0.5, bite: 0.85 },
  { id: 'arctic-fair', name: 'High cloud', cloudCover: 0.28, cloudDensity: 0.2, cirrus: 0.75, haze: 8e-6, wind: 2.5, gust: 0.4, rain: 0, pressure: 0, bite: 1.05 },
  { id: 'light-snow', name: 'Light snow', cloudCover: 0.92, cloudDensity: 0.35, cirrus: 0.4, haze: 4.5e-4, wind: 2, gust: 0.4, rain: 0, snow: 0.6, pressure: -0.5, bite: 1.25 },
  { id: 'snow-squall', name: 'Snow and wind', cloudCover: 1, cloudDensity: 0.55, cirrus: 0.2, haze: 2.2e-3, wind: 7, gust: 0.8, rain: 0, snow: 1, pressure: -0.8, bite: 1.35 },
];
export default arctic;
