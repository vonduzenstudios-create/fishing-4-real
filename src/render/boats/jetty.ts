import * as THREE from 'three';
import type { LocationDef } from '../../content/types';
import { rng } from '../../core/math';
import { bearing, gangway, JETTY, jettyFloor, type berthsOf } from '../../sim/dock';
import { assetUrl } from '../assets';
import { LAYER_REFLECT, LAYER_REFRACT } from '../globals';
import { mergeStatic } from '../merge';
import { surface } from '../surface';

const loader = new THREE.TextureLoader();
async function wood(set: string, tint: string | [number, number, number]) {
  const load = async (name: string, srgb: boolean) => { const t = await loader.loadAsync(assetUrl(`textures/${set}/${name}.webp`)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  const [map, normalMap, arm] = await Promise.all([load('color', true), load('normal', false), load('arm', false)]);
  // Boats and weed leave their mark where the water goes up and down.
  return surface(new THREE.MeshStandardMaterial({ map, normalMap, roughnessMap: arm, roughness: 1, metalness: 0, color: typeof tint === 'string' ? tint : new THREE.Color(...tint) }), { key: `dock-${set}`, fragment: 'diffuseColor.rgb *= mix(vec3(1.0), vec3(0.42, 0.46, 0.32), smoothstep(0.22, -0.05, vWP.y));' });
}

/** The jetty with its gangway, stakes for the boats that lie along the shore, and a board with the prices. */
export async function buildDock(l: LocationDef, ground: (x: number, z: number) => number, berths: ReturnType<typeof berthsOf>) {
  const group = new THREE.Group(), d = l.dock!, [plank, timber] = await Promise.all([wood('deck-planks', [1.75, 1.62, 1.42]), wood('rough-timber', '#a59a8b')]), r = rng(41);
  const rope = surface(new THREE.MeshStandardMaterial({ color: '#b9ac88', roughness: 0.95 }), { key: 'dock-rope' }), iron = surface(new THREE.MeshStandardMaterial({ color: '#4c4f50', roughness: 0.5, metalness: 0.8 }), { key: 'dock-iron' }), rubber = surface(new THREE.MeshStandardMaterial({ color: '#191a1b', roughness: 0.85 }), { key: 'dock-tyre' });
  const put = (g: THREE.BufferGeometry, m: THREE.Material, p: THREE.Vector3, q?: THREE.Quaternion) => { const o = new THREE.Mesh(g, m); o.position.copy(p); if (q) o.quaternion.copy(q); o.castShadow = o.receiveShadow = true; o.layers.enable(LAYER_REFLECT); if (p.y < JETTY.top - 0.2) o.layers.enable(LAYER_REFRACT); group.add(o); return o; };
  /** A piece of timber whose grain runs along its length, cut from another part of the texture each time. */
  const beam = (w: number, h: number, long: number, scale: number) => {
    const g = new THREE.BoxGeometry(w, h, long), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, u0 = r(), v0 = r();
    for (let i = 0; i < p.count; i++) { const side = Math.abs(n.getX(i)) > 0.5 ? p.getY(i) : p.getX(i); uv.setXY(i, u0 + (Math.abs(n.getZ(i)) > 0.5 ? p.getX(i) : side) / scale, v0 + (Math.abs(n.getZ(i)) > 0.5 ? p.getY(i) : p.getZ(i)) / scale); }
    return g;
  };
  /** A board across the jetty. The texture shows five of them side by side, and each one here is another. */
  const board = (w: number) => {
    const g = new THREE.BoxGeometry(0.036, 0.142, w).rotateZ(Math.PI / 2), p = g.attributes.position, uv = g.attributes.uv, u0 = Math.floor(r() * 5) / 5, v0 = r();
    for (let i = 0; i < p.count; i++) uv.setXY(i, u0 + 0.012 + 0.176 * (p.getX(i) / 0.142 + 0.5), v0 + (p.getZ(i) + p.getY(i)) / 0.75);
    return g.rotateY(Math.PI / 2);
  };
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), turn = (h: number) => new THREE.Quaternion().setFromAxisAngle(UP, (-h * Math.PI) / 180);
  const pile = (x: number, z: number, top: number, radius = 0.075) => {
    const low = Math.min(ground(x, z) - 0.5, -0.4), g = new THREE.CylinderGeometry(radius * 0.96, radius, top - low, 14, 1), uv = g.attributes.uv, u = r(); for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * ((top - low) / 0.8), u + uv.getX(i) * 0.5);
    put(g, timber, V(x, (top + low) / 2, z)); put(new THREE.ConeGeometry(radius * 1.12, 0.05, 14), iron, V(x, top + 0.022, z));
  };

  const j = d.jetty;
  if (j) {
    const f = bearing(j.heading), at = (out: number, off: number, y: number) => V(j.x + f.x * out - f.z * off, y, j.z + f.z * out + f.x * off), q = turn(j.heading), ramp = gangway(l).long;
    const height = (out: number) => { const p = at(out, 0, 0); return jettyFloor(l, p.x, p.z) ?? JETTY.top; };
    for (let out = -0.45; out < j.length - 0.05; out += 0.153) {
      const h = height(out), slope = Math.atan2(height(out + 0.1) - height(out - 0.1), 0.2), p = at(out + 0.07, (r() - 0.5) * 0.02, h - 0.019);
      put(board(JETTY.half * 2 + 0.04 + r() * 0.03), plank, p, q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), slope + (r() - 0.5) * 0.008)));
    }
    for (const e of [-1, 1]) {
      const from = ramp - 0.1, long = j.length - from; put(beam(0.07, 0.17, long, 1.3), timber, at(from + long / 2, e * (JETTY.half - 0.1), JETTY.top - 0.125), q);
      const a = at(-0.4, e * (JETTY.half - 0.1), height(-0.4) - 0.11), b = at(from + 0.1, e * (JETTY.half - 0.1), JETTY.top - 0.12), m = put(beam(0.07, 0.15, a.distanceTo(b), 1.3), timber, a.clone().lerp(b, 0.5)); m.lookAt(b);
      for (let out = from + 0.25; out <= j.length; out += Math.min(3.2, (j.length - from - 0.5) / Math.max(1, Math.round((j.length - from) / 2.8)))) { const p = at(out, e * (JETTY.half + 0.075), 0); pile(p.x, p.z, JETTY.top + 0.62 + r() * 0.06); }
      for (let out = from + 1.2; out < j.length; out += 2.6) { const t = put(new THREE.TorusGeometry(0.17, 0.065, 10, 22), rubber, at(out, e * (JETTY.half + 0.06), JETTY.top - 0.2)); t.quaternion.copy(q).multiply(new THREE.Quaternion().setFromAxisAngle(UP, Math.PI / 2)); }
    }
    for (let out = ramp; out < j.length; out += 1.4) put(beam(JETTY.half * 2 - 0.1, 0.12, 0.07, 1.3), timber, at(out, 0, JETTY.top - 0.24), q);
  }
  // Ropes: to the piles of the jetty, or to a stake on the shore.
  for (const { boat, berth } of berths) {
    const f = bearing(berth.heading), side = j ? Math.sign((berth.x - j.x) * -bearing(j.heading).z + (berth.z - j.z) * bearing(j.heading).x) : 0;
    for (const e of j ? [0.42, -0.42] : [-0.5]) {
      const a = V(berth.x + f.x * boat.length * e, boat.kind === 'kayak' ? 0.24 : 0.52, berth.z + f.z * boat.length * e); let b: THREE.Vector3;
      if (j) b = V(a.x + f.z * side * (boat.beam / 2 + 0.2), JETTY.top + 0.12, a.z - f.x * side * (boat.beam / 2 + 0.2)); // on the edge of the boards
      else {
        // Somewhere dry behind the stern, or no rope at all.
        const far = [0.7, 1.2, 1.8, 2.6].flatMap((k) => [0, 0.5, -0.5, 1, -1].map((t) => { const c = Math.cos(t), s = Math.sin(t); return V(a.x - (f.x * c - f.z * s) * k, 0, a.z - (f.z * c + f.x * s) * k); })).find((p) => ground(p.x, p.z) > -0.25 && ground(p.x, p.z) < 0.9 && !l.floor?.(p.x, p.z));
        if (!far) continue;
        const h = Math.max(ground(far.x, far.z), 0) + 0.42; pile(far.x, far.z, h, 0.042); b = far.setY(h - 0.09);
      }
      const mid = a.clone().lerp(b, 0.5); mid.y = Math.min(a.y, b.y) - 0.1;
      put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([a, mid, b]), 14, 0.009, 7), rope, V(0, 0, 0));
      put(new THREE.TorusGeometry(j ? 0.03 : 0.05, 0.011, 7, 16), rope, b).rotation.x = Math.PI / 2;
    }
  }
  if (d.sign) {
    const { x, z, heading } = d.sign, y = l.floor?.(x, z) ?? ground(x, z), q = turn(heading + 180), dir = V(0, 0, 1).applyQuaternion(q), side = V(1, 0, 0).applyQuaternion(q), w = 1.02, h = 0.86;
    for (const e of [-1, 1]) { const p = side.clone().multiplyScalar(e * (w / 2 - 0.03)); put(beam(0.075, 1.95, 0.075, 1.1), timber, V(x + p.x, y + 0.78, z + p.z), q); }
    const m = V(x, y + 1.28, z).addScaledVector(dir, 0.05); put(beam(w, h, 0.03, 1.2), timber, m, q); for (const e of [-1, 1]) put(beam(w + 0.06, 0.05, 0.05, 1.2), timber, m.clone().add(V(0, e * (h / 2 + 0.015), 0)), q);
    const t = new THREE.CanvasTexture(prices(berths)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const face = put(new THREE.PlaneGeometry(w - 0.04, h - 0.04), surface(new THREE.MeshStandardMaterial({ map: t, roughness: 0.75 }), { key: 'dock-sign', fragment: 'diffuseColor.rgb *= 0.78 + 0.34 * texture2D(uNoise2, vWP.xy * 1.7 + vWP.z).r;' }), m.clone().addScaledVector(dir, 0.0165), q); face.castShadow = false;
  }
  mergeStatic(group);
  return group;
}

function prices(berths: ReturnType<typeof berthsOf>) {
  const c = document.createElement('canvas'), g = c.getContext('2d')!, list = berths.map((b) => b.boat).sort((a, b) => a.price - b.price); c.width = 1024; c.height = 856;
  g.fillStyle = '#23423d'; g.fillRect(0, 0, 1024, 856); g.strokeStyle = '#e6dfc8'; g.lineWidth = 8; g.strokeRect(26, 26, 972, 804);
  g.fillStyle = '#f0e9d2'; g.textAlign = 'center'; g.font = '600 118px "Barlow Condensed", sans-serif'; g.fillText('BOATS FOR HIRE', 512, 156);
  g.textAlign = 'right'; g.font = '500 40px Barlow, sans-serif'; g.fillStyle = '#c9b77f'; g.fillText('a day', 748, 226); g.fillText('to buy', 950, 226);
  list.forEach((b, i) => {
    const y = 306 + i * 122; g.fillStyle = '#f0e9d2'; g.textAlign = 'left'; g.font = '600 62px "Barlow Condensed", sans-serif'; g.fillText(b.name, 74, y); g.font = '400 34px Barlow, sans-serif'; g.fillStyle = '#b9c4b4'; g.fillText(b.unlockLevel > 1 ? `Level ${b.unlockLevel}. ${b.kind === 'kayak' ? 'Kayak' : 'Motorboat'}` : 'For everyone. Kayak', 74, y + 42);
    g.fillStyle = '#f0e9d2'; g.textAlign = 'right'; g.font = '600 60px "Barlow Condensed", sans-serif'; g.fillText(String(b.rent), 748, y); g.fillText(b.price.toLocaleString('en'), 950, y);
  });
  return c;
}
