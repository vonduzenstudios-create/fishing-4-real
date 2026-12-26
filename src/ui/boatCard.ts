import * as THREE from 'three';
import type { Game } from '../game';
import { card } from './card';

/** In a headset: what one can do with a boat, on a sign that hangs over it, and the state of the boat under the player. */
export class BoatCard {
  private board = card(768, 400, 1); private seen = ''; private tick = 0; private at = new THREE.Vector3(); private fresh = true;
  constructor(private game: Game) { this.board.mesh.visible = false; }
  get mesh() { return this.board.mesh; }
  private button(key: string) { return key === 'G' ? 'Stick back' : (this.game.xr.rodHand === 'right') === (key === 'E') ? (key === 'E' ? 'A' : 'Y') : key === 'E' ? 'X' : 'B'; }

  update(dt: number, on: boolean) {
    const { game, mesh } = this, { harbour } = game, eye = game.camera.getWorldPosition(new THREE.Vector3());
    if ((this.tick -= dt) <= 0) { this.tick = 0.15; this.draw(on); }
    mesh.visible = on && !!this.seen;
    if (!mesh.visible) { this.fresh = true; return; }
    const craft = harbour.craft;
    if (craft) {
      // On the left side of the boat, low, where it hides neither the water ahead nor the hands. It stays with the boat.
      const { helm, rim } = craft.deck, tall = helm.seat === null;
      const [x, y, z] = harbour.atHelm ? (tall ? [-0.58, helm.feet.y + 1.2, helm.z - 0.8] : [-0.5, rim + 0.2, helm.z - 1.05]) : [NaN, 0, 0];
      if (harbour.atHelm) { this.at.copy(harbour.world(craft, x, y, z)); this.fresh = true; }
      else this.ahead(eye, 0.95, -0.45);
      mesh.scale.setScalar(0.34);
    } else { this.ahead(eye, 1.15, -0.22); mesh.scale.setScalar(0.46); }
    mesh.position.copy(this.at); mesh.lookAt(eye);
  }
  /** In front of the player. It comes along only when it is left behind, so that it does not swim about with the head. */
  private ahead(eye: THREE.Vector3, far: number, up: number) {
    const d = this.game.camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize(), p = eye.clone().addScaledVector(d, far).add(new THREE.Vector3(-d.z, 0, d.x).multiplyScalar(-0.3)); p.y += up;
    if (this.fresh || this.at.distanceTo(p) > 0.7) this.at.copy(p);
    this.fresh = false;
  }

  private draw(on: boolean) {
    const { harbour } = this.game, deeds = on ? harbour.deeds() : [], craft = on ? harbour.craft : null, def = craft?.def ?? harbour.offered?.def;
    const { sim } = craft ?? {}, state = sim ? `${(Math.abs(sim.speed) * 3.6).toFixed(0)} km/h${craft!.sounder ? `   ${craft!.sounder.depth.toFixed(1)} m deep` : ''}` : def ? `${def.length.toFixed(1)} m, ${Math.round(def.topSpeed * 3.6)} km/h` : '';
    const how = !sim ? '' : sim.moored ? 'Tied up. Left stick to go' : sim.anchor ? 'At anchor' : harbour.governed && sim.motor ? 'Slow, a line is out' : sim.motor && harbour.atHelm ? (harbour.lever ? `${harbour.lever > 0 ? 'Ahead' : 'Astern'} ${Math.round(Math.abs(harbour.lever) * 100)}%` : 'Neutral') : craft!.def.drive === 'paddle' ? 'Left stick, or both grips to paddle' : '';
    const now = deeds.length || craft ? JSON.stringify([def?.name, state, how, deeds.map((d) => [d.key, d.text, d.no])]) : '';
    if (now === this.seen) return;
    this.seen = now;
    if (!now) return;
    this.board.draw((g, w) => {
      g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.fillStyle = '#f2efe6'; g.font = '600 62px "Barlow Condensed"'; g.fillText(def?.name ?? 'Boats', 36, 76, 420);
      g.textAlign = 'right'; g.font = '500 36px Barlow'; g.fillStyle = '#cfcdbf'; g.fillText(state, w - 36, 74, 300); g.textAlign = 'left';
      g.font = '34px Barlow'; g.fillStyle = '#d8b25a'; g.fillText(how, 36, 126, w - 72);
      deeds.slice(0, 3).forEach((d, i) => {
        const y = 192 + i * 74, key = this.button(d.key); g.font = '600 34px Barlow'; const wide = g.measureText(key).width + 30;
        g.fillStyle = d.no ? 'rgba(255,255,255,0.18)' : '#dcb35c'; g.beginPath(); g.roundRect(36, y - 40, wide, 54, 10); g.fill(); g.fillStyle = d.no ? '#f2efe6' : '#1b1606'; g.fillText(key, 51, y);
        g.font = '500 34px Barlow'; g.fillStyle = d.no ? '#a9a798' : '#f2efe6'; g.fillText(d.no ? `${d.text}. ${d.no}` : d.text, 36 + wide + 20, y, w - wide - 92);
      });
    });
  }
}
