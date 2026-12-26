import * as THREE from 'three';
import { paint, Yard, type Stock } from './kit';
import { LAYER_REFLECT } from '../globals';

/** The display of an echo sounder in its housing. What it shows is drawn elsewhere, into `canvas`. */
export class Screen {
  readonly group = new THREE.Group();
  readonly canvas = document.createElement('canvas');
  private texture: THREE.CanvasTexture;
  constructor(width: number, s: Stock) {
    const h = width * 0.62, y = new Yard(this.group, s);
    this.canvas.width = 384; this.canvas.height = 240;
    this.texture = new THREE.CanvasTexture(this.canvas); this.texture.colorSpace = THREE.SRGBColorSpace; this.texture.anisotropy = 4;
    y.box(width + 0.034, h + 0.034, 0.03, s.black, 0, 0, -0.016, 0.01);
    for (let i = 0; i < 4; i++) y.box(0.016, 0.007, 0.004, s.rubber, width / 2 - 0.02 - i * 0.026, -h / 2 - 0.008, 0, 0.002);
    y.done();
    const glass = paint({ color: '#000000', rough: 0.22, key: 'screen' }); glass.emissive.set('#ffffff'); glass.emissiveMap = this.texture; glass.emissiveIntensity = 0.85;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(width, h), glass); m.position.z = 0.0005; m.layers.enable(LAYER_REFLECT); this.group.add(m);
    this.glass = glass;
  }
  private glass: THREE.MeshPhysicalMaterial;
  /** The light of the screen has to stand up to the sun by day, and must not blind at night. */
  shown(daylight: number) { this.texture.needsUpdate = true; this.glass.emissiveIntensity = 0.06 + 1.5 * daylight; }
}
