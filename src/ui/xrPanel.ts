import * as THREE from 'three';
import type { Game } from '../game';
import type { RodModel } from '../render/tackleModel';
import { species } from '../content/registry';
import { catchLines, drilling, LOST } from './format';
import { drawGauge, GAUGE_H, GAUGE_W } from './gauge';
import { VRMenu } from './vrMenu';

/** In a headset there is no flat screen on top of the world: a small tag on the rod shows the state, and a card shows the catch. */
export class XRPanel {
  readonly group = new THREE.Group();
  private tag: ReturnType<typeof card>; private catchCard: ReturnType<typeof card>; private depth: ReturnType<typeof card>;
  readonly menu: VRMenu;
  private notes: string[] = []; private noteTime = 0; private tick = 0; private depthTick = 0;
  private tried = '';
  constructor(private game: Game) {
    this.tag = card(512, 160, 0.11); this.catchCard = card(768, 512, 0.42);
    this.depth = card(GAUGE_W * 2, GAUGE_H * 2, 0.11, false);
    // The depth picture stands on top of the tag and turns with it.
    this.depth.mesh.position.y = 0.072; this.tag.mesh.add(this.depth.mesh);
    this.group.add(this.tag.mesh, this.catchCard.mesh);
    this.tag.mesh.visible = this.catchCard.mesh.visible = false;
    this.menu = new VRMenu(game); this.group.add(this.menu.group);
    game.xr.onMenu = () => this.menu.open(!this.menu.isOpen);
    game.renderer.xr.addEventListener('sessionend', () => { if (this.menu.isOpen) this.menu.open(false); });
    game.bus.on('message', ({ text }) => { if (this.notes.length < 5) this.notes.push(text); if (this.notes.length === 1) this.noteTime = 4; });
    game.bus.on('lost', ({ reason }) => { this.notes.unshift(LOST[reason]); this.noteTime = 5; });
    game.bus.on('landed', (r) => {
      const s = species.get(r.speciesId)!, l = catchLines(r), why = game.progress.whyNotKeep(r), [a, b] = this.buttons;
      this.catchCard.draw((g, w) => {
        g.fillStyle = '#f2efe6'; g.font = '600 74px "Barlow Condensed"'; g.fillText(s.name, 48, 110);
        g.font = 'italic 34px Barlow'; g.fillStyle = '#b9b8a8'; g.fillText(s.latin, 48, 160);
        g.fillStyle = '#f2efe6'; g.font = '600 96px "Barlow Condensed"'; g.fillText(l.weight, 48, 290); g.fillText(l.length, w / 2 + 10, 290);
        g.font = '36px Barlow'; g.fillStyle = '#d8b25a'; g.fillText(l.reward, 48, 360);
        g.fillStyle = '#cfcdbf'; g.fillText(why ? `${why}. ${b} or into the water: release` : `${a}: keep     ${b} or into the water: release`, 48, 455, w - 96);
      });
    });
  }
  /** What is printed on the buttons of the rod hand. */
  private get buttons() { return this.game.xr.rodHand === 'right' ? ['A', 'B'] : ['X', 'Y']; }
  /** The line of text on the rod when there is no news. */
  private state() {
    const { session: s, progress } = this.game, t = s.tether;
    if (s.ice && s.boring) return drilling(s.boring.depth, s.ice.def.thickness);
    if (s.phase === 'fight' && s.canLand(t.base)) return `Press ${this.buttons[0]} to land it`;
    if (s.ice && s.phase === 'ready' && !progress.caughtHere) return `Over a hole: trigger. Drill: hold ${this.buttons[1]}`;
    return `${t.lineOut.toFixed(0)} m${t.hole ? ' down' : ''}    drag ${(t.dragForce / 9.81).toFixed(1)} kg`;
  }
  attach(_r: RodModel) { this.tick = 0; }
  /** Bait gets eaten and lures get lost. Once the line is in, put on the rod what the player still has. */
  private sync() {
    const { session: s, progress: p } = this.game, l = p.loadout, now = JSON.stringify(l);
    if (s.phase !== 'ready' || s.loadout === l || now === this.tried) return;
    this.tried = now;
    if (now === JSON.stringify(s.loadout)) return;
    const looks = (x: typeof l) => [x.rod, x.reel, x.line, x.terminal, x.bait].join();
    // Wear and the length of the line do not need new models.
    if (looks(l) === looks(s.loadout)) s.equip(l); else this.game.equip(l);
  }
  update(dt: number, xr: boolean) {
    const s = this.game.session, cam = this.game.camera;
    this.sync();
    if (xr) this.menu.update();
    this.tag.mesh.visible = xr && !(s.phase === 'landed' && this.game.hold?.twoHands); // the rod is out of the hands then
    this.catchCard.mesh.visible = xr && s.phase === 'landed';
    if (!xr) return;
    this.noteTime -= dt; this.tick -= dt;
    if (this.noteTime <= 0 && this.notes.length) { this.notes.shift(); if (this.notes.length) this.noteTime = 4; }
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
    this.depth.mesh.visible = this.game.gauge.shown && this.game.xr.comfort.settings.gauge;
    if (this.depth.mesh.visible && (this.depthTick -= dt) <= 0) { this.depthTick = 1 / 15; this.depth.draw((g) => { g.save(); g.scale(2, 2); drawGauge(g, this.game.gauge, s); g.restore(); }); }
    if (this.tick > 0) return;
    this.tick = 0.15;
    const load = Math.min(t.tension / t.line.strength, 1);
    this.tag.draw((g, w) => {
      g.fillStyle = '#f2efe6'; g.font = '500 40px Barlow';
      g.fillText(this.notes[0] ?? this.state(), 28, 62, w - 56);
      g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(28, 100, w - 56, 18);
      g.fillStyle = load > 0.8 ? '#e2563a' : load > 0.5 ? '#e0b04c' : '#8fbf8a'; g.fillRect(28, 100, (w - 56) * load, 18);
    });
  }
}

function card(w: number, h: number, width: number, board = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, (width * h) / w), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, depthTest: false }));
  mesh.renderOrder = 2000;
  return {
    mesh,
    draw(fn: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
      const g = c.getContext('2d')!;
      g.clearRect(0, 0, w, h);
      if (board) { g.fillStyle = 'rgba(18,24,22,0.78)'; g.beginPath(); g.roundRect(0, 0, w, h, 22); g.fill(); }
      fn(g, w, h); tex.needsUpdate = true;
    },
  };
}
