export interface Quality {
  name: 'low' | 'medium' | 'high';
  pixelRatio: number;
  msaa: number;
  skySize: number;
  cloudSteps: number;
  shadowSize: number;
  /** Redraw the shadow map every n frames. */
  shadowEvery: number;
  reflectionScale: number;
  /** Redraw the mirrored scene every n frames. In between, the water re-projects the last one by its depth. */
  reflectEvery: number;
  refractionScale: number;
  waveSize: number;
  rippleSize: number;
  anisotropy: number;
  /** Multiplies the number of scattered plants and stones. */
  density: number;
  /** Distance at which full tree meshes turn into impostors, metres. */
  treeMeshDistance: number;
  post: boolean;
}

const LOW: Quality = {
  name: 'low', pixelRatio: 1, msaa: 2, skySize: 512, cloudSteps: 36, shadowSize: 1024, shadowEvery: 4, reflectionScale: 0.3, reflectEvery: 2,
  refractionScale: 0.4, waveSize: 128, rippleSize: 128, anisotropy: 2, density: 0.3, treeMeshDistance: 14, post: false,
};
const MEDIUM: Quality = {
  name: 'medium', pixelRatio: 1, msaa: 4, skySize: 768, cloudSteps: 64, shadowSize: 2048, shadowEvery: 3, reflectionScale: 0.45, reflectEvery: 2,
  refractionScale: 0.5, waveSize: 256, rippleSize: 256, anisotropy: 4, density: 0.65, treeMeshDistance: 22, post: true,
};
const HIGH: Quality = {
  name: 'high', pixelRatio: 1.5, msaa: 4, skySize: 1024, cloudSteps: 96, shadowSize: 4096, shadowEvery: 1, reflectionScale: 0.6, reflectEvery: 1,
  refractionScale: 0.8, waveSize: 512, rippleSize: 384, anisotropy: 8, density: 1, treeMeshDistance: 45, post: true,
};
const TIERS = { low: LOW, medium: MEDIUM, high: HIGH };
export type Tier = keyof typeof TIERS;
const isTier = (s: string | null): s is Tier => !!s && s in TIERS;

// The number changes when older measurements can no longer be trusted. The first ones counted pages in the background.
const CHOICE = 'f4r.quality', LEARNED = 'f4r.autoQuality.2';
export const qualityChoice = (): Tier | 'auto' => { const c = localStorage.getItem(CHOICE); return isTier(c) ? c : 'auto'; };
export function chooseQuality(c: Tier | 'auto') { if (c === 'auto') { localStorage.removeItem(CHOICE); localStorage.removeItem(LEARNED); } else localStorage.setItem(CHOICE, c); }

/** What the graphics card calls itself, as far as the browser tells. */
export function gpuName() {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return '';
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return name;
}
/** Separate graphics cards get the full picture. Graphics built into a processor get the middle one. */
export function tierFor(gpu: string): Tier {
  if (/swiftshader|llvmpipe|basic render/i.test(gpu)) return 'low';
  if (/RTX|GTX|Quadro|Radeon(\(TM\))? (RX|Pro|VII)|\bRX \d|Arc\W+(\(TM\)\W+)?[AB]\d{3}|Apple M\d+ (Pro|Max|Ultra)/i.test(gpu)) return 'high';
  return 'medium';
}

export function pickQuality(): Quality {
  const asked = new URLSearchParams(location.search).get('quality') ?? localStorage.getItem(CHOICE);
  let tier: Tier;
  if (isTier(asked)) tier = asked;
  // Standalone headsets and phones have a mobile GPU.
  else if (/OculusBrowser|Quest|Pico|Android|Mobile|iPhone|iPad/i.test(navigator.userAgent)) tier = 'low';
  else { const learned = localStorage.getItem(LEARNED); tier = isTier(learned) ? learned : tierFor(gpuName()); }
  const q = { ...TIERS[tier] };
  if (tier === 'high') q.pixelRatio = Math.min(devicePixelRatio, 1.5);
  return q;
}

/**
 * Keeps the frame rate up by drawing fewer pixels. The scale drops fast and climbs back slowly.
 * When the smallest scale is still too slow, the next visit starts one quality step lower.
 */
export class AutoScale {
  scale = 1;
  private ms = 16; private wait = 1.5; private ceiling = 1; private raised = 1e9; private poor = 0;
  constructor(private tier: Tier, private min = 0.6, private slow = 1000 / 48, private fast = 1000 / 57) {}
  /** `dt` in seconds, not clamped. Returns true when the scale changed. */
  update(dt: number) {
    if (dt > 0.4) { this.wait = 1.5; return false; } // a hidden tab or a loading hitch
    this.ms += (dt * 1000 - this.ms) * 0.06;
    this.raised += dt;
    if ((this.wait -= dt) > 0) return false;
    const old = this.scale;
    if (this.ms > this.slow) {
      if (this.raised < 6) this.ceiling = this.scale / 1.12; // the last step up was too much
      if (this.scale <= this.min) {
        this.poor += 1;
        if (this.ms > 40 && this.poor === 6 && this.tier !== 'low') localStorage.setItem(LEARNED, this.tier === 'high' ? 'medium' : 'low');
      }
      this.scale = Math.max(this.min, this.scale * Math.max(0.75, Math.sqrt(this.slow / this.ms) * 0.97));
      this.wait = 1;
    } else if (this.ms < this.fast && this.scale < this.ceiling) {
      this.scale = Math.min(this.ceiling, this.scale * 1.12); this.raised = 0; this.wait = 5;
    } else this.wait = 0.5;
    return this.scale !== old;
  }
}
