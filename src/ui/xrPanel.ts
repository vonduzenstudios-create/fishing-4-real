import * as THREE from 'three';
import type { Game } from '../game';
import type { RodModel } from '../render/tackleModel';
import { species } from '../content/registry';
import { catchLines } from './format';

/** In a headset there is no flat screen on top of the world: a small tag on the rod shows the state, and a card shows the catch. */
export class XRPanel {
  readonly group = new THREE.Group();
  private tag: ReturnType<typeof card>; private catchCard: ReturnType<typeof card>;
  private note = ''; private noteTime = 0; private tick = 0;
  constructor(private game: Game) {
    this.tag = card(512, 160, 0.11); this.catchCard = card(768, 512, 0.42);
    this.group.add(this.tag.mesh, this.catchCard.mesh);
    this.tag.mesh.visible = this.catchCard.mesh.visible = false;
    game.bus.on('message', ({ text }) => { this.note = text; this.noteTime = 5; });
    game.bus.on('lost', ({ reason }) => { this.note = reason === 'line' ? 'The line broke' : reason === 'rod' ? 'The rod broke' : reason === 'teeth' ? 'It bit through the line' : 'The hook came out'; this.noteTime = 5; });
    game.bus.on('landed', (r) => {
      const s = species.get(r.speciesId)!, l = catchLines(r);
      this.catchCard.draw((g, w) => {
        g.fillStyle = '#f2efe6'; g.font = '600 74px "Barlow Condensed"'; g.fillText(s.name, 48, 110);
        g.font = 'italic 34px Barlow'; g.fillStyle = '#b9b8a8'; g.fillText(s.latin, 48, 160);
        g.fillStyle = '#f2efe6'; g.font = '600 96px "Barlow Condensed"'; g.fillText(l.weight, 48, 290); g.fillText(l.length, w / 2 + 10, 290);
        g.font = '36px Barlow'; g.fillStyle = '#d8b25a'; g.fillText(l.reward, 48, 360);
        g.fillStyle = '#cfcdbf'; g.fillText('A: keep     B: release', 48, 455);
      });
    });
  }
  attach(_r: RodModel) { this.tick = 0; }
  update(dt: number, xr: boolean) {
    const s = this.game.session, cam = this.game.camera;
    this.tag.mesh.visible = xr;
    this.catchCard.mesh.visible = xr && s.phase === 'landed';
    if (!xr) return;
    this.noteTime -= dt; this.tick -= dt;
    const t = s.tether;
    this.tag.mesh.position.copy(t.base).addScaledVector(t.axis, 0.3).add(new THREE.Vector3(0, 0.035, 0));
    const eye = cam.getWorldPosition(new THREE.Vector3());
    this.tag.mesh.lookAt(eye);
    if (this.catchCard.mesh.visible) {
      const d = cam.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
      const p = eye.clone().addScaledVector(d, 1.15).add(new THREE.Vector3(0, 0.12, 0));
      if (this.catchCard.mesh.position.distanceTo(p) > 0.7) this.catchCard.mesh.position.copy(p);
      this.catchCard.mesh.lookAt(eye);
    }
    if (this.tick > 0) return;
    this.tick = 0.15;
    const load = Math.min(t.tension / t.line.strength, 1);
    this.tag.draw((g, w) => {
      g.fillStyle = '#f2efe6'; g.font = '500 40px Barlow';
      g.fillText(this.noteTime > 0 ? this.note : s.phase === 'fight' && s.canLand(this.game.session.tether.base) ? 'Press A to land it' : `${t.lineOut.toFixed(0)} m    drag ${(t.dragForce / 9.81).toFixed(1)} kg`, 28, 62);
      g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(28, 100, w - 56, 18);
      g.fillStyle = load > 0.8 ? '#e2563a' : load > 0.5 ? '#e0b04c' : '#8fbf8a'; g.fillRect(28, 100, (w - 56) * load, 18);
    });
  }
}

function card(w: number, h: number, width: number) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, (width * h) / w), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, depthTest: false }));
  mesh.renderOrder = 2000;
  return {
    mesh,
    draw(fn: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
      const g = c.getContext('2d')!;
      g.clearRect(0, 0, w, h); g.fillStyle = 'rgba(18,24,22,0.78)'; g.beginPath(); g.roundRect(0, 0, w, h, 22); g.fill();
      fn(g, w, h); tex.needsUpdate = true;
    },
  };
}
