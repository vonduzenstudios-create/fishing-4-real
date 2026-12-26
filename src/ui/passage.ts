import * as THREE from 'three';
import { canvasPic } from './pictures';

/** What one sees in a headset on the way to another place: its photo in the dark, its name, and how far along it is. */
export class Passage {
  readonly scene = new THREE.Scene();
  private canvas = document.createElement('canvas');
  private texture: THREE.CanvasTexture;
  private card: THREE.Mesh;
  private id = ''; private name = ''; private region = ''; private part = '';
  private shown = -1;
  constructor() {
    this.canvas.width = 1280; this.canvas.height = 720;
    this.texture = new THREE.CanvasTexture(this.canvas); this.texture.colorSpace = THREE.SRGBColorSpace;
    this.scene.background = new THREE.Color(0, 0, 0);
    this.card = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.4625), new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, toneMapped: false }));
    this.scene.add(this.card);
  }
  /** Hang the sign in front of someone who looks along `dir`. */
  open(to: { id: string; name: string; region: string }, eye: THREE.Vector3, dir: THREE.Vector3) {
    this.id = to.id; this.name = to.name; this.region = to.region; this.shown = -1;
    this.face(eye, dir); this.report('', 0);
  }
  face(eye: THREE.Vector3, dir: THREE.Vector3) {
    this.card.position.copy(eye).addScaledVector(dir.clone().setY(0).normalize(), 2.4);
    this.card.lookAt(eye); this.scene.updateMatrixWorld(true);
  }
  report(part: string, done: number) {
    if (done < this.shown) return;
    this.shown = done; this.part = part; this.draw();
  }
  private draw() {
    const g = this.canvas.getContext('2d')!, { width: w, height: h } = this.canvas, id = this.id, img = canvasPic('places', id, () => { if (id === this.id) this.draw(); });
    g.clearRect(0, 0, w, h); g.globalCompositeOperation = 'source-over';
    if (img) {
      g.drawImage(img, 0, 0, w, h);
      const low = g.createLinearGradient(0, h * 0.35, 0, h); low.addColorStop(0, 'rgba(8,12,11,0)'); low.addColorStop(1, 'rgba(8,12,11,0.92)'); g.fillStyle = low; g.fillRect(0, 0, w, h);
      // The photo fades into the dark on all sides, so that it has no frame.
      g.globalCompositeOperation = 'destination-in';
      for (const [x1, y1] of [[w, 0], [0, h]]) { const f = g.createLinearGradient(0, 0, x1, y1); for (const [at, a] of [[0, 0], [0.14, 1], [0.86, 1], [1, 0]]) f.addColorStop(at, `rgba(0,0,0,${a})`); g.fillStyle = f; g.fillRect(0, 0, w, h); }
      g.globalCompositeOperation = 'source-over';
    }
    g.textAlign = 'center';
    g.fillStyle = '#f1efe6'; g.font = '600 118px "Barlow Condensed"'; g.fillText(this.name, w / 2, 500, w - 240);
    g.fillStyle = 'rgba(241,239,230,0.8)'; g.font = '34px Barlow'; g.fillText(this.region, w / 2, 550, w - 240);
    g.fillStyle = 'rgba(241,239,230,0.25)'; g.fillRect(w / 2 - 260, 588, 520, 6);
    g.fillStyle = '#dcb35c'; g.fillRect(w / 2 - 260, 588, 520 * this.shown, 6);
    g.fillStyle = 'rgba(241,239,230,0.72)'; g.font = '26px Barlow'; g.fillText(this.part, w / 2, 634, w - 240);
    this.texture.needsUpdate = true;
  }
}
