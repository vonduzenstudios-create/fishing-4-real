/**
 * Where the sun, the moon and the stars stand, for a place and a time. Good to about a degree, which nobody can see.
 * World axes: +x is east, +y is up, -z is north. Sky axes: x to the spring point, z to the celestial pole.
 */
export type Vec = [number, number, number];

const TAU = Math.PI * 2, TILT = 0.40909, MONTH = 29.530589, YEAR = 365.2422;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** Direction of a body with this declination and hour angle. */
function horizontal(lat: number, dec: number, ha: number): Vec {
  const y = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha);
  const north = Math.cos(lat) * Math.sin(dec) - Math.sin(lat) * Math.cos(dec) * Math.cos(ha);
  return [-Math.cos(dec) * Math.sin(ha), y, -north];
}
const declination = (longitude: number) => Math.asin(Math.sin(TILT) * Math.sin(longitude));
const ascension = (longitude: number) => Math.atan2(Math.cos(TILT) * Math.sin(longitude), Math.cos(longitude));

export interface Heavens {
  sun: Vec;
  moon: Vec;
  /** Lit part of the moon, 0 new .. 1 full. */
  lit: number;
  /** Turns sky axes into world axes. Rows. */
  stars: [Vec, Vec, Vec];
}

/** `day` counts from new year, `hour` is solar time and `moonAge` is in days since the new moon. */
export function heavens(latDeg: number, day: number, hour: number, moonAge: number): Heavens {
  const lat = rad(latDeg), ha = ((hour - 12) * Math.PI) / 12;
  const sunLong = (TAU * (day + hour / 24 - 80)) / YEAR, phase = (TAU * moonAge) / MONTH, moonLong = sunLong + phase;
  const sidereal = ha + ascension(sunLong), s = Math.sin(sidereal), c = Math.cos(sidereal), sl = Math.sin(lat), cl = Math.cos(lat);
  return {
    sun: horizontal(lat, declination(sunLong), ha),
    moon: horizontal(lat, declination(moonLong), sidereal - ascension(moonLong)),
    lit: (1 - Math.cos(phase)) / 2,
    stars: [[-s, c, 0], [cl * c, cl * s, sl], [sl * c, sl * s, -cl]],
  };
}

/** Solar hour of the evening when the sun is `below` degrees under the horizon, or null where it never gets that dark. */
export function nightfall(latDeg: number, day: number, below = 10) {
  const lat = rad(latDeg), dec = declination((TAU * (day + 0.8 - 80)) / YEAR);
  const c = (Math.sin(rad(-below)) - Math.sin(lat) * Math.sin(dec)) / (Math.cos(lat) * Math.cos(dec));
  return c < -1 || c > 1 ? null : 12 + (Math.acos(c) * 12) / Math.PI;
}
