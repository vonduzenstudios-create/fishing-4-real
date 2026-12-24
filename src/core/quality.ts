export interface Quality {
  name: 'low' | 'medium' | 'high';
  pixelRatio: number;
  msaa: number;
  skySize: number;
  cloudSteps: number;
  shadowSize: number;
  reflectionScale: number;
  refractionScale: number;
  waveSize: number;
  rippleSize: number;
  /** Multiplies the number of scattered plants and stones. */
  density: number;
  /** Distance at which full tree meshes turn into impostors, metres. */
  treeMeshDistance: number;
  post: boolean;
}

const LOW: Quality = {
  name: 'low', pixelRatio: 1, msaa: 2, skySize: 512, cloudSteps: 36, shadowSize: 1024, reflectionScale: 0.3,
  refractionScale: 0.4, waveSize: 128, rippleSize: 128, density: 0.3, treeMeshDistance: 14, post: false,
};
const MEDIUM: Quality = {
  name: 'medium', pixelRatio: 1, msaa: 4, skySize: 768, cloudSteps: 64, shadowSize: 2048, reflectionScale: 0.45,
  refractionScale: 0.6, waveSize: 256, rippleSize: 256, density: 0.65, treeMeshDistance: 28, post: true,
};
const HIGH: Quality = {
  name: 'high', pixelRatio: 1.5, msaa: 4, skySize: 1024, cloudSteps: 96, shadowSize: 4096, reflectionScale: 0.6,
  refractionScale: 0.8, waveSize: 512, rippleSize: 384, density: 1, treeMeshDistance: 45, post: true,
};

export function pickQuality(): Quality {
  const q = new URLSearchParams(location.search).get('quality') ?? localStorage.getItem('f4r.quality');
  if (q === 'low') return { ...LOW };
  if (q === 'medium') return { ...MEDIUM };
  if (q === 'high') return { ...HIGH };
  // Standalone headsets and phones have a mobile GPU.
  if (/OculusBrowser|Quest|Pico|Android|Mobile|iPhone|iPad/i.test(navigator.userAgent)) return { ...LOW };
  return { ...HIGH, pixelRatio: Math.min(devicePixelRatio, 1.5) };
}
