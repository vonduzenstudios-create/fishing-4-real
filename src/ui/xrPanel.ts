import * as THREE from 'three';
import type { Game } from '../game';
import type { RodModel } from '../render/tackleModel';
import { species } from '../content/registry';
import { catchLines, drilling, LOST } from './format';
import { drawGauge, GAUGE_H, GAUGE_W } from './gauge';
import { VRMenu } from './vrMenu';
import { fightCall } from '../progression/coach';
import { clamp } from '../core/math';

/** In a headset there is no flat screen on top of the world: a small tag on the rod shows the state, and a card shows the catch. */
export class XRPanel {
  readonly group = new THREE.Group();
  private tag: ReturnType<typeof card>; private catchCard: ReturnType<typeof card>; private depth: ReturnType<typeof card>; private mark: ReturnType<typeof card>; private marked = '';
  readonly menu: VRMenu;
  private notes: string[] = []; private noteTime = 0; private tick = 0; private depthTick = 0;
  private tried = '';
  constructor(private game: Game) {
    this.tag = card(512, 160, 0.11); this.catchCard = card(768, 512, 0.42);
    this.depth = card(GAUGE_W * 2, GAUGE_H * 2, 0.11, false);
    // The depth picture stands on top of the tag and turns with it.
    this.depth.mesh.position.y = 0.072; this.tag.mesh.add(this.depth.mesh);
    this.mark = card(128, 128, 1, false);
    this.group.add(this.tag.mesh, this.catchCard.mesh, this.mark.mesh);
    this.tag.mesh.visible = this.catchCard.mesh.visible = this.mark.mesh.visible = false;
    this.menu = new VRMenu(game); this.group.add(this.menu.group);
    game.xr.onMenu = () => this.menu.open(!this.menu.isOpen);
    game.renderer.xr.addEventListener('sessionend', () => { if (this.menu.isOpen) this.menu.open(false); });
    game.bus.on('message', ({ text }) => { if (this.notes.length < 5) this.notes.push(text); if (this.notes.length === 1) this.noteTime = 4; });
    game.bus.on('lost', ({ reason }) => { this.notes.unshift(LOST[reason]); this.noteTime = 5; });
    game.bus.on('landed', (r) => {
      const s = species.get(r.speciesId)!, l = catchLines(r), why = game.progress.whyNotKeep(r), [a, b] = this.buttons;
      this.catchCard.draw((g, w) => {
        g.fillStyle = '#f2efe6'; g.font = '600 74px "Barlow Condensed"'; g.fillText(r.legend ?? s.name, 48, 110);
        g.font = 'italic 34px Barlow'; g.fillStyle = '#b9b8a8'; g.fillText(r.legend ? s.name : s.latin, 48, 160);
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
    const { coach, ways, xr } = this.game, { guide } = xr.comfort.settings;
    if (s.biter) return ways.strike;
    if (s.phase === 'fight') { const call = fightCall(s, ways, t.base); if (guide || call.tone === 'bad' || s.canLand(t.base)) return call.text; }
    if (guide && s.phase === 'fishing' && coach.rows.length) return coach.fix || coach.say;
    if (s.ice && s.phase === 'ready' && !progress.caughtHere) return `Over a hole: trigger. Drill: hold ${this.buttons[1]}`;
    const { contest: c } = this.game;
    if (c && (s.phase === 'ready' || s.phase === 'flying')) return c.overtime ? 'Last fish' : `${c.clock} left    place ${c.place} of ${c.table.length}`;
    return `${t.lineOut.toFixed(0)} m${t.hole ? ' down' : ''}    drag ${(t.dragForce / 9.81).toFixed(1)} kg`;
  }
  /** A marker over the float in the world, at its real distance, so that both eyes see it there. */
  private point(xr: boolean, eye: THREE.Vector3) {
    const { session: s, gauge } = this.game, { mesh } = this.mark, t = s.tether, bite = s.chance, d = eye.distanceTo(t.pos);
    mesh.visible = xr && (s.phase === 'fishing' || s.phase === 'fight') && (t.inWater || t.pos.y < 0.3) && d > 3 && (this.game.xr.comfort.settings.marker || bite !== null);
    if (!mesh.visible) return;
    const size = d * (bite !== null ? 0.085 : 0.035), hop = gauge.bite > 0.3 && bite === null ? Math.abs(Math.sin(this.game.time * 11)) * size * 0.4 : 0;
    mesh.scale.setScalar(size); mesh.position.copy(t.pos).setY(Math.max(t.pos.y, 0) + (bite !== null ? 0 : 0.14 * clamp(d / 4.5, 1, 7) + size * 0.5 + hop)); mesh.lookAt(eye);
    const look = bite !== null ? `ring ${Math.ceil(bite * 24)}` : gauge.bite > 0.3 || s.phase === 'fight' ? 'brass' : 'white';
    if (look === this.marked) return;
    this.marked = look;
    this.mark.draw((g) => {
      if (bite !== null) { g.lineWidth = 15; g.strokeStyle = 'rgba(0,0,0,0.45)'; g.beginPath(); g.arc(64, 64, 52, 0, 7); g.stroke(); g.lineWidth = 11; g.strokeStyle = '#ffd36b'; g.beginPath(); g.arc(64, 64, 52, -Math.PI / 2, -Math.PI / 2 + bite * 2 * Math.PI); g.stroke(); return; }
      g.fillStyle = look === 'brass' ? '#dcb35c' : '#ffffff'; g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 5; g.beginPath(); g.moveTo(14, 34); g.lineTo(64, 62); g.lineTo(114, 34); g.lineTo(64, 112); g.closePath(); g.stroke(); g.fill();
    });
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
    this.point(xr, cam.getWorldPosition(new THREE.Vector3()));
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
      const text = s.biter ? this.state() : this.notes[0] ?? this.state(), words = text.split(' '), lines = [''];
      g.fillStyle = s.biter ? '#ffd36b' : '#f2efe6'; g.font = '500 40px Barlow';
      if (g.measureText(text).width <= w - 56) g.fillText(text, 28, 62);
      else {
        g.font = '500 31px Barlow';
        for (const x of words) { const next = `${lines[lines.length - 1]} ${x}`.trim(); if (g.measureText(next).width > w - 56 && lines.length < 2) lines.push(x); else lines[lines.length - 1] = next; }
        lines.forEach((l, i) => g.fillText(l, 28, 42 + i * 38, w - 56));
      }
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
