import type { WeatherDef } from '../types';

/** Autumn below the southern ice field. The west wind rarely rests, and a still morning is worth getting up for. */
const patagonia: WeatherDef[] = [
  { id: 'patagonia-fair', name: 'Bright, a fresh breeze', cloudCover: 0.26, cloudDensity: 0.25, cirrus: 0.7, haze: 4e-6, wind: 4, gust: 0.6, rain: 0, pressure: 0.2, bite: 1 },
  { id: 'patagonia-calm', name: 'Still and clear', cloudCover: 0.08, cloudDensity: 0.12, cirrus: 0.45, haze: 5e-6, wind: 0.7, gust: 0.2, rain: 0, pressure: 0.5, bite: 0.9 },
  { id: 'patagonia-wind', name: 'Wind off the ice field', cloudCover: 0.42, cloudDensity: 0.32, cirrus: 0.9, haze: 7e-6, wind: 9.5, gust: 0.85, rain: 0, pressure: -0.2, bite: 1.1 },
  { id: 'patagonia-grey', name: 'Grey and mild', cloudCover: 0.88, cloudDensity: 0.5, cirrus: 0.4, haze: 2e-5, wind: 3.5, gust: 0.5, rain: 0, pressure: -0.4, bite: 1.3 },
  { id: 'patagonia-squall', name: 'Squalls and showers', cloudCover: 0.95, cloudDensity: 0.75, cirrus: 0.3, haze: 1.1e-4, wind: 8.5, gust: 0.9, rain: 0.5, pressure: -0.8, bite: 1.3 },
];
export default patagonia;
