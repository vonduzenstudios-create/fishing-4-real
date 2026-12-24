import type { WeatherDef } from '../types';

/** The Icelandic uplands in September. If you do not like the weather, wait five minutes. */
const iceland: WeatherDef[] = [
  { id: 'iceland-bright', name: 'Crisp, some cloud', cloudCover: 0.34, cloudDensity: 0.28, cirrus: 0.45, haze: 5e-6, wind: 2.4, gust: 0.35, rain: 0, pressure: 0.2, bite: 1 },
  { id: 'iceland-frost', name: 'Clear, frost at night', cloudCover: 0.05, cloudDensity: 0.12, cirrus: 0.25, haze: 3e-6, wind: 0.8, gust: 0.2, rain: 0, pressure: 0.6, bite: 0.85 },
  { id: 'iceland-lid', name: 'Low grey cloud', cloudCover: 0.88, cloudDensity: 0.45, cirrus: 0.3, haze: 2e-5, wind: 3.5, gust: 0.4, rain: 0, pressure: -0.3, bite: 1.25 },
  { id: 'iceland-showers', name: 'Showers and wind', cloudCover: 0.66, cloudDensity: 0.7, cirrus: 0.2, haze: 3e-5, wind: 7, gust: 0.7, rain: 0.45, pressure: -0.6, bite: 1.35 },
  { id: 'iceland-first-snow', name: 'First snow', cloudCover: 0.93, cloudDensity: 0.4, cirrus: 0.3, haze: 2.5e-4, wind: 3, gust: 0.5, rain: 0, snow: 0.5, pressure: -0.5, bite: 1.2 },
];
export default iceland;
