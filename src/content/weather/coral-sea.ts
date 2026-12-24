import type { WeatherDef } from '../types';

/** The Coral Sea: the south-east trade wind for most of the year, days of glass between, and showers that pass quickly. */
const coralSea: WeatherDef[] = [
  { id: 'coral-trades', name: 'South-east trade wind', cloudCover: 0.3, cloudDensity: 0.45, cirrus: 0.15, haze: 1.6e-5, wind: 4.6, gust: 0.35, rain: 0, pressure: 0.2, bite: 1.05 },
  { id: 'coral-glass', name: 'Glass-off, no wind', cloudCover: 0.14, cloudDensity: 0.3, cirrus: 0.45, haze: 2.6e-5, wind: 0.8, gust: 0.1, rain: 0, pressure: 0.3, bite: 0.95 },
  { id: 'coral-build-up', name: 'Towers of cloud', cloudCover: 0.5, cloudDensity: 0.6, cirrus: 0.6, haze: 3.4e-5, wind: 2.6, gust: 0.4, rain: 0, pressure: -0.6, bite: 1.3 },
  { id: 'coral-shower', name: 'Passing shower', cloudCover: 0.85, cloudDensity: 0.8, cirrus: 0.3, haze: 2.6e-4, wind: 8.5, gust: 0.8, rain: 0.6, pressure: -0.2, bite: 1.2 },
];
export default coralSea;
