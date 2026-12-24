import * as THREE from 'three';

/** What one sees in a headset on the way to another place: darkness, the name of the place, and how far along it is. */
export class Passage {
  readonly scene = new THREE.Scene();
  private canvas = document.createElement('canvas');
  private texture: THREE.CanvasTexture;
  private card: THREE.Mesh;
  private name = ''; private region = '';
  private shown = -1;
  constructor() {
    this.canvas.width = 1024; this.canvas.height = 384;
    this.texture = new THREE.CanvasTexture(this.canvas); this.texture.colorSpace = THREE.SRGBColorSpace;
    this.scene.background = new THREE.Color(0, 0, 0);
    this.card = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.6), new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, toneMapped: false }));
    this.scene.add(this.card);
  }
  /** Hang the sign in front of someone who looks along `dir`. */
  open(name: string, region: string, eye: THREE.Vector3, dir: THREE.Vector3) {
    this.name = name; this.region = region; this.shown = -1;
    this.face(eye, dir); this.report('', 0);
  }
  face(eye: THREE.Vector3, dir: THREE.Vector3) {
    this.card.position.copy(eye).addScaledVector(dir.clone().setY(0).normalize(), 2.4);
    this.card.lookAt(eye); this.scene.updateMatrixWorld(true);
  }
  report(part: string, done: number) {
    const g = this.canvas.getContext('2d')!, w = this.canvas.width;
    if (done < this.shown) return;
    this.shown = done;
    g.clearRect(0, 0, w, this.canvas.height); g.textAlign = 'center';
    g.fillStyle = '#f1efe6'; g.font = '600 104px "Barlow Condensed"'; g.fillText(this.name, w / 2, 120, w - 40);
    g.fillStyle = 'rgba(241,239,230,0.72)'; g.font = '38px Barlow'; g.fillText(this.region, w / 2, 184, w - 40);
    g.fillStyle = 'rgba(241,239,230,0.2)'; g.fillRect(w / 2 - 260, 250, 520, 6);
    g.fillStyle = '#dcb35c'; g.fillRect(w / 2 - 260, 250, 520 * done, 6);
    g.fillStyle = 'rgba(241,239,230,0.72)'; g.font = '30px Barlow'; g.fillText(part, w / 2, 312, w - 40);
    this.texture.needsUpdate = true;
  }
}
