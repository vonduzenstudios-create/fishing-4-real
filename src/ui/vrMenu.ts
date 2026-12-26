import * as THREE from 'three';
import type { Game } from '../game';
import { locations, species } from '../content/registry';
import { review } from '../progression/advice';
import { GOALS } from '../progression/goals';
import { RIGS } from '../progression/profile';
import { terminalOf } from '../sim/rig';
import { kg } from './format';
import { actionsFor, current, equip, facts, itemsFor, SLOTS, slotUsable, stateOf, takeRig, type Slot } from './tackleList';

const W = 1280, H = 960, WIDTH = 1.2;
const INK = '#f1efe6', DIM = 'rgba(241,239,230,0.72)', BRASS = '#dcb35c', LEAF = '#8fbf8a', ALARM = '#f08a70', RULE = 'rgba(241,239,230,0.18)';
interface Spot { x: number; y: number; w: number; h: number; run: () => string | null | void }
type Page = 'places' | 'tackle' | 'jobs' | 'day' | 'comfort';
const ROWS = 5;

/** The menu inside the headset: a board that hangs in the air in front of the player, worked by pointing at it. */
export class VRMenu {
  readonly group = new THREE.Group();
  isOpen = false;
  private canvas = document.createElement('canvas');
  private texture: THREE.CanvasTexture;
  private board: THREE.Mesh;
  private rays: { space: THREE.Group; line: THREE.Mesh; dot: THREE.Mesh; down: boolean }[] = [];
  private spots: Spot[] = [];
  private hover = -1;
  private dirty = true;
  private page: Page = 'tackle'; private slot: Slot = 'terminal'; private first = 0;
  private say = '';

  constructor(private game: Game) {
    this.canvas.width = W; this.canvas.height = H;
    this.texture = new THREE.CanvasTexture(this.canvas); this.texture.colorSpace = THREE.SRGBColorSpace; this.texture.anisotropy = 4;
    const flat = (p: THREE.MeshBasicMaterialParameters) => new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, depthTest: false, ...p });
    this.board = new THREE.Mesh(new THREE.PlaneGeometry(WIDTH, (WIDTH * H) / W), flat({ map: this.texture })); this.board.renderOrder = 2010;
    this.group.add(this.board); this.group.visible = false;
    for (let i = 0; i < 2; i++) {
      const space = game.renderer.xr.getController(i), beam = new THREE.CylinderGeometry(0.0012, 0.0012, 1, 6).rotateX(Math.PI / 2).translate(0, 0, -0.5);
      const line = new THREE.Mesh(beam, flat({ color: INK, opacity: 0.55 })), dot = new THREE.Mesh(new THREE.CircleGeometry(0.007, 20), flat({ color: BRASS }));
      line.renderOrder = 2011; dot.renderOrder = 2012; line.visible = dot.visible = false;
      space.add(line); this.board.add(dot); game.player.rig.add(space);
      this.rays.push({ space, line, dot, down: true });
    }
    game.bus.on('progress', () => { this.dirty = true; });
  }

  open(on: boolean) {
    const { game } = this;
    this.isOpen = on; this.group.visible = on; game.playing = !on; this.dirty = true; this.say = '';
    for (const r of this.rays) { r.down = true; r.line.visible = r.dot.visible = false; }
    if (!on) return;
    const cam = game.camera, eye = cam.getWorldPosition(new THREE.Vector3()), d = cam.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
    this.group.position.copy(eye).addScaledVector(d, 1.25).add(new THREE.Vector3(0, -0.12, 0));
    this.group.lookAt(eye.x, this.group.position.y + 0.12, eye.z);
    this.group.updateMatrixWorld(true);
  }

  update() {
    if (!this.isOpen) return;
    const { game } = this, sources = [...(game.renderer.xr.getSession()?.inputSources ?? [])];
    let hover = -1;
    this.rays.forEach((r, i) => {
      const pad = sources[i]?.gamepad, press = (pad?.buttons[0]?.value ?? 0) > 0.5, q = r.space.getWorldQuaternion(new THREE.Quaternion());
      const hit = sources[i] ? this.point(r.space.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(0, 0, -1).applyQuaternion(q)) : null;
      r.line.visible = r.dot.visible = !!hit;
      if (hit) {
        r.line.scale.z = hit.distance; r.dot.position.set((hit.x / W - 0.5) * WIDTH, ((0.5 - hit.y / H) * WIDTH * H) / W, 0.002);
        const at = this.spotAt(hit.x, hit.y);
        if (at >= 0) { hover = at; if (press && !r.down) this.click(at); }
      }
      r.down = press;
    });
    if (hover !== this.hover) { this.hover = hover; this.dirty = true; if (hover >= 0) game.xr.pulse(0.15, 10); }
    if (this.dirty) this.draw();
  }
  /** Where a ray meets the board, in pixels of the picture. */
  point(origin: THREE.Vector3, dir: THREE.Vector3) {
    this.group.updateMatrixWorld(true);
    const m = this.board.matrixWorld.clone().invert(), o = origin.clone().applyMatrix4(m), d = dir.clone().transformDirection(m);
    if (o.z <= 0 || d.z >= -1e-3) return null;
    const t = -o.z / d.z, x = ((o.x + d.x * t) / WIDTH + 0.5) * W, y = (0.5 - (o.y + d.y * t) / ((WIDTH * H) / W)) * H;
    return x < 0 || y < 0 || x > W || y > H ? null : { x, y, distance: t };
  }
  spotAt(x: number, y: number) { return this.spots.findIndex((s) => x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h); }
  click(i: number) {
    const s = this.spots[i];
    if (!s) return;
    this.say = s.run() || ''; this.dirty = true; this.game.xr.pulse(0.6, 25);
  }

  // --- Drawing ------------------------------------------------------------------------------------------------------

  draw() {
    this.dirty = false; this.spots = [];
    const g = this.canvas.getContext('2d')!, { game } = this, p = game.progress;
    g.clearRect(0, 0, W, H); g.fillStyle = 'rgba(17,25,23,0.94)'; g.beginPath(); g.roundRect(0, 0, W, H, 28); g.fill();
    g.textBaseline = 'alphabetic';
    const text = (t: string, x: number, y: number, size: number, color = INK, weight = 400, max = W - x - 30) => {
      g.font = `${weight} ${size}px ${weight === 600 && size > 34 ? '"Barlow Condensed"' : 'Barlow'}`; g.fillStyle = color;
      while (t.length > 4 && g.measureText(t).width > max) t = `${t.slice(0, -2).trimEnd()}…`;
      g.fillText(t, x, y);
    };
    const button = (label: string, x: number, y: number, w: number, h: number, run: Spot['run'] | null, on = false) => {
      const i = this.spots.length, hot = run && i === this.hover;
      g.beginPath(); g.roundRect(x, y, w, h, 8); g.fillStyle = on ? 'rgba(220,179,92,0.2)' : hot ? 'rgba(241,239,230,0.18)' : 'rgba(241,239,230,0.05)'; g.fill();
      g.lineWidth = hot ? 3 : 1.5; g.strokeStyle = on ? BRASS : hot ? INK : RULE; g.stroke();
      g.font = '500 25px Barlow'; const wide = Math.min(g.measureText(label).width, w - 16);
      text(label, x + (w - wide) / 2, y + h / 2 + 9, 25, run ? INK : DIM, 500, w - 16);
      if (run) this.spots.push({ x, y, w, h, run });
    };
    const meter = (x: number, y: number, w: number, part: number) => { g.fillStyle = RULE; g.fillRect(x, y, w, 8); g.fillStyle = part >= 1 ? LEAF : BRASS; g.fillRect(x, y, w * Math.min(1, part), 8); };

    text(`Level ${p.level}`, 36, 66, 44, INK, 600); text(`${p.profile.credits.toLocaleString('en')} credits`, 190, 64, 28, DIM);
    text(this.say || `Net ${kg(p.catchWeight)} of ${p.net.capacity} kg`, 520, 64, 28, this.say ? BRASS : DIM);
    ([['places', 'Places'], ['tackle', 'Tackle'], ['jobs', 'Jobs'], ['day', 'Day'], ['comfort', 'Comfort']] as [Page, string][]).forEach(([id, name], i) => button(name, 36 + i * 146, 96, 138, 60, () => { this.page = id; this.first = 0; }, this.page === id));
    button('Back to fishing', 780, 96, 238, 60, () => { this.open(false); });
    button('Leave VR', 1032, 96, 212, 60, () => { void game.renderer.xr.getSession()?.end(); });

    if (this.page === 'places') {
      [...locations.values()].sort((a, b) => a.order - b.order).slice(0, 14).forEach((l, i) => {
        const x = 36 + (i % 2) * 610, y = 184 + Math.floor(i / 2) * 106, here = l.id === game.location.id;
        button('', x, y, 598, 96, here ? () => 'You are here.' : () => { if (p.profile.catch.length) p.endDay(); this.open(false); void game.travel(l.id); }, here);
        text(l.name, x + 22, y + 44, 34, INK, 600, 555); text(`${l.region}${l.unlockLevel > p.level ? `. Hard below level ${l.unlockLevel}` : ''}`, x + 22, y + 76, 22, l.unlockLevel > p.level ? ALARM : DIM, 400, 555);
      });
    }
    if (this.page === 'tackle') {
      if (!slotUsable(game, this.slot)) this.slot = 'terminal';
      if (!p.onIce) for (let i = 0; i < RIGS; i++) button(`Rod ${i + 1}`, 36 + i * 87, 182, 79, 54, i === p.profile.rig ? () => {} : () => takeRig(game, i), i === p.profile.rig);
      SLOTS.forEach(({ slot, title }, i) => {
        const y = 252 + i * 74, t = current(game, slot), ok = slotUsable(game, slot);
        button('', 36, y, 340, 66, ok ? () => { this.slot = slot; this.first = 0; } : null, this.slot === slot);
        text(title, 52, y + 26, 20, DIM, 400, 300); text(t?.name ?? (!ok ? 'Not needed for a lure' : slot === 'hook' ? 'Comes with the rig' : 'None'), 52, y + 54, 25, ok ? INK : DIM, 500, 310);
      });
      const term = terminalOf(p.loadout), float = term.type === 'floatRig' && term.rig !== 'bottom';
      if (float) {
        text(`Bait ${term.leader.toFixed(1)} m deep`, 40, 890, 25, INK, 400, 190);
        const step = (d: number) => () => equip(game, { depth: Math.min(8, Math.max(0.2, term.leader + d)) });
        button('−', 240, 854, 62, 54, step(-0.2)); button('+', 314, 854, 62, 54, step(0.2));
      }
      const items = itemsFor(game, this.slot), bad = review(p.loadout, game.location).find((r) => !r.good);
      this.first = Math.min(this.first, Math.max(0, items.length - 1));
      items.slice(this.first, this.first + ROWS).forEach((t, i) => {
        const y = 182 + i * 126, acts = actionsFor(game, t).slice(0, 2), state = stateOf(game, t);
        text(t.name, 410, y + 34, 30, INK, 600, 560); if (state) text(state, 410, y + 98, 21, LEAF, 400, 540);
        text(facts(game, t).map((f) => f.text).join(',  ') || t.blurb, 410, y + 68, 23, DIM, 400, 560);
        acts.forEach((a, k) => button(a.label, 990, y + 2 + k * 56, 254, acts.length > 1 ? 50 : 60, a.enabled ? a.run : null, a.label === 'In use'));
        g.fillStyle = RULE; g.fillRect(410, y + 116, 834, 1.5);
      });
      text(bad?.text ?? 'This tackle suits the place.', 410, 846, 23, bad ? ALARM : LEAF, 400, 834);
      const pages = Math.max(1, Math.ceil(items.length / ROWS)), at = Math.floor(this.first / ROWS);
      button('Back', 410, 868, 150, 58, at > 0 ? () => { this.first = (at - 1) * ROWS; } : null); text(`${at + 1} of ${pages}`, 590, 906, 25, DIM);
      button('More', 690, 868, 150, 58, at < pages - 1 ? () => { this.first = (at + 1) * ROWS; } : null);
    }
    if (this.page === 'jobs') {
      let y = 226;
      const row = (name: string, reward: string, part: number) => { text(name, 40, y, 27, part >= 1 ? LEAF : INK, 400, 800); text(part >= 1 ? 'Done' : reward, 880, y, 25, DIM); meter(40, y + 16, 1200, part); y += 66; };
      text(`Today at ${game.location.name}`, 40, y, 38, BRASS, 600); y += 50;
      for (const j of p.jobs()) row(j.text, `${j.credits} credits, ${j.xp} XP`, j.done / j.target);
      y += 14; text('Goals', 40, y, 38, BRASS, 600); y += 50;
      const seen = new Set<string>();
      for (const q of GOALS) { const s = q.id.replace(/-\d+$/, ''); if (p.profile.goals.includes(q.id) || seen.has(s) || y > H - 50) continue; seen.add(s); row(q.text, `${q.credits} credits, ${q.xp} XP`, q.value(p.profile) / q.target); }
    }
    if (this.page === 'comfort') {
      const { comfort } = game.xr, c = comfort.settings;
      const row = (i: number, title: string, note: string, choices: [string, boolean, Partial<typeof c>][]) => {
        const y = 188 + i * 102;
        text(title, 40, y + 36, 32, INK, 600, 640); text(note, 40, y + 72, 23, DIM, 400, 680);
        choices.forEach(([label, on, change], k) => button(label, 750 + k * 252, y + 8, 240, 66, () => { comfort.set(change); if ('seated' in change) game.xr.arrive(); }, on));
      };
      row(0, 'Hold the rod in', 'The other hand winds the reel.', [['Left hand', c.rodHand === 'left', { rodHand: 'left' }], ['Right hand', c.rodHand === 'right', { rodHand: 'right' }]]);
      row(1, 'Turn', 'Steps are easier on the stomach.', [['In steps', !c.smoothTurn, { smoothTurn: false }], ['Smoothly', c.smoothTurn, { smoothTurn: true }]]);
      row(2, 'While the stick moves you', 'A darker edge helps against feeling sick.', [['Dark edge', c.vignette, { vignette: true }], ['Full view', !c.vignette, { vignette: false }]]);
      row(3, 'You are', 'Seated raises you to standing height.', [['Standing', !c.seated, { seated: false }], ['Seated', c.seated, { seated: true }]]);
      row(4, 'Depth picture', 'Shows your bait and the bottom, above the rod.', [['On the rod', c.gauge, { gauge: true }], ['Hidden', !c.gauge, { gauge: false }]]);
      row(5, 'Fishing guide', 'What the fish think, and a marker over the float.', [['On', c.guide, { guide: true, marker: true }], ['Off', !c.guide, { guide: false, marker: false }]]);
      button('Put me back in the middle', 40, 808, 420, 70, () => { game.xr.arrive(); return 'You are back at your place.'; });
      text(`${Math.round(game.fps)} frames a second. ${game.pacing}`, 40, 928, 25, DIM);
    }
    if (this.page === 'day') {
      const n = p.profile.catch.length;
      text(`Day ${p.profile.day}`, 40, 246, 54, INK, 600);
      text(n ? `${n} fish in the net, worth ${p.catchValue} credits.` : 'Your net is empty.', 40, 306, 30, DIM);
      button(n ? 'Sell the catch and sleep' : 'Sleep until dawn', 40, 346, 420, 74, () => {
        const r = p.endDay(); game.env.wake(p.profile.day);
        return r.fish ? `Sold for ${r.credits} credits. It is dawn.` : 'It is dawn.';
      });
      if (game.env.dusk !== null) button('Rest until dark', 480, 346, 340, 74, () => { game.env.waitForDark(); return `Press the ${game.xr.rodHand} stick for your headlamp.`; });
      p.profile.catch.slice(-8).forEach((f, i) => text(`${kg(f.weight)}   ${species.get(f.speciesId)?.name ?? ''}   ${f.credits} credits`, 40, 490 + i * 44, 27, DIM));
    }
    this.texture.needsUpdate = true;
  }
}
