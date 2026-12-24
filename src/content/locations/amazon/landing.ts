import * as THREE from 'three';
import { clamp, lerp, rng, smoothstep } from '../../../core/math';
import { joinGeometries } from '../../../render/merge';
import type { BuildContext } from '../../types';
import { prop, settle, woodMaterial } from './props';
import { CANOE, DECK } from './shape';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** A sawn board with its own piece of the wood picture. The grain runs along x. */
function board(l: number, h: number, w: number, r: () => number) {
  const g = new THREE.BoxGeometry(l, h, w, 6, 1, 2), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, u0 = r(), v0 = Math.floor(r() * 12) / 12, warp = (r() - 0.5) * 0.012;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), side = Math.abs(n.getY(i)) < 0.5;
    uv.setXY(i, v0 + (side ? y : z) * 0.42 + 0.04, u0 + x * 0.5);
    p.setXYZ(i, x + (Math.abs(x) > l * 0.49 ? (Math.sin(z * 40 + u0 * 9) * 0.01) : 0), y + warp * Math.sin((x / l) * 5 + u0 * 6), z * (1 - 0.015 * Math.sin(x * 7 + u0 * 20)));
  }
  g.computeVertexNormals();
  return g;
}

/** A round post, not quite straight, darker towards its cut top. */
function post(h: number, radius: number, r: () => number) {
  const g = new THREE.CylinderGeometry(radius * 0.88, radius * 1.08, h, 12, 7).translate(0, h / 2, 0), p = g.attributes.position, uv = g.attributes.uv, a = r() * 6, b = (r() - 0.5) * 0.09;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = Math.sin((y / h) * 3.1 + a) * b, q = 1 + 0.05 * Math.sin(Math.atan2(p.getZ(i), p.getX(i)) * 3 + y * 2 + a); p.setXYZ(i, p.getX(i) * q + k, y + (y > h * 0.98 ? p.getX(i) * 0.25 : 0), p.getZ(i) * q); uv.setXY(i, uv.getX(i) * 0.5 + a, y * 0.5); }
  g.computeVertexNormals();
  return g;
}

/** A dugout, carved from one trunk: `t` along the hull from -1 to 1, `a` around it from gunwale (-1) over the keel (0) to gunwale (1). */
function dugout() {
  const L = 2.65, beam = 0.4, NT = 40, NA = 18;
  const shell = (inner: boolean) => {
    const pos: number[] = [], uv: number[] = [], idx: number[] = [], wall = inner ? 0.035 : 0;
    for (let i = 0; i <= NT; i++) {
      const t = (i / NT) * 2 - 1, k = Math.abs(t), s = inner ? Math.min(1, k * 1.0) : k;
      const w = Math.max(0.012, beam * Math.pow(1 - Math.pow(s, 2.6), 0.75) - wall), top = 0.29 + 0.2 * Math.pow(k, 3.2), keel = lerp(-0.15, 0.2, Math.pow(smoothstep(0.55, 1, k), 1.3)) + (inner ? lerp(0.1, 0.05, k) : 0);
      for (let j = 0; j <= NA; j++) {
        const a = (j / NA) * 2 - 1, side = Math.sign(a) * Math.pow(Math.abs(Math.sin(a * 1.5708)), 0.72), up = 1 - Math.pow(Math.max(0, Math.cos(a * 1.5708)), 0.62);
        const adze = 0.004 * Math.sin(t * 61 + j * 1.7) * Math.sin(j * 2.3 + t * 17);
        pos.push(side * (w + adze), lerp(keel, top, clamp(up)), t * (L - (inner ? 0.07 : 0)));
        uv.push(a * 0.42 + 0.5, t * 1.35);
      }
    }
    for (let i = 0; i < NT; i++) for (let j = 0; j < NA; j++) { const p = i * (NA + 1) + j, q = p + NA + 1; if (inner) idx.push(p, p + 1, q, p + 1, q + 1, q); else idx.push(p, q, p + 1, p + 1, q, q + 1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    return g;
  };
  const outer = shell(false), inside = shell(true), po = outer.attributes.position, pi = inside.attributes.position, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  // The rim joins both skins.
  for (const j of [0, NA]) for (let i = 0; i <= NT; i++) { const k = i * (NA + 1) + j; pos.push(po.getX(k), po.getY(k), po.getZ(k), pi.getX(k), pi.getY(k) + 0.004, pi.getZ(k)); uv.push(0.1, i / 9, 0.14, i / 9); }
  for (let s = 0; s < 2; s++) for (let i = 0; i < NT; i++) { const p = (s * (NT + 1) + i) * 2; if (s) idx.push(p, p + 1, p + 2, p + 1, p + 3, p + 2); else idx.push(p, p + 2, p + 1, p + 1, p + 2, p + 3); }
  const rim = new THREE.BufferGeometry();
  rim.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); rim.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); rim.setIndex(idx); rim.computeVertexNormals();
  return [outer, inside, rim];
}

function paddle() {
  const shape = new THREE.Shape(); shape.moveTo(-0.018, 0); shape.bezierCurveTo(-0.16, -0.08, -0.15, -0.36, 0, -0.52); shape.bezierCurveTo(0.15, -0.36, 0.16, -0.08, 0.018, 0);
  const blade = new THREE.ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.006, bevelSegments: 2, curveSegments: 14 }).translate(0, 0, -0.006);
  const shaft = new THREE.CylinderGeometry(0.014, 0.017, 1.02, 9).translate(0, 0.45, 0), grip = new THREE.CylinderGeometry(0.014, 0.014, 0.13, 9).rotateZ(Math.PI / 2).translate(0, 0.96, 0);
  return joinGeometries([blade, shaft, grip].map((geometry) => ({ geometry })));
}

/** A rope that hangs between points. */
const rope = (points: THREE.Vector3[], radius = 0.011) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), points.length * 10, radius, 6);

export async function buildLanding(ctx: BuildContext) {
  const r = rng(41), [deckWood, postWood, hullWood] = await Promise.all([woodMaterial('weathered-wood', [1, 1], '#cfc6b8'), woodMaterial('weathered-wood', [1, 1], '#8f8374'), woodMaterial('weathered-wood', [1, 1], '#b08c66')]);
  const M = (p: THREE.Vector3, turn = 0) => new THREE.Matrix4().makeRotationY(turn).setPosition(p);
  const boards: { geometry: THREE.BufferGeometry; matrix: THREE.Matrix4 }[] = [], timber: typeof boards = [];

  const width = DECK.x1 - DECK.x0;
  for (let z = DECK.z0; z < DECK.z1; ) {
    const w = 0.15 + r() * 0.07, l = width + 0.06 + r() * 0.16;
    boards.push({ geometry: board(l, 0.034, w - 0.012, r), matrix: M(V((r() - 0.5) * 0.07, DECK.y - 0.017 + r() * 0.005, z + w / 2), (r() - 0.5) * 0.018) });
    z += w;
  }
  // Beams under the boards, and posts that reach the bed.
  const length = DECK.z1 - DECK.z0;
  for (const x of [DECK.x0 + 0.14, DECK.x1 - 0.14]) timber.push({ geometry: board(length, 0.13, 0.08, r), matrix: M(V(x, DECK.y - 0.1, (DECK.z0 + DECK.z1) / 2), Math.PI / 2) });
  const mooring: THREE.Vector3[] = [];
  for (const [i, z] of [DECK.z0 + 0.12, DECK.z0 + 3.2, DECK.z0 + 6.2, DECK.z0 + 9.2].entries()) for (const side of [-1, 1]) {
    const x = side * (width / 2 + 0.03), foot = ctx.ground(x, z) - 0.4, top = DECK.y + (i === 0 ? 0.62 + r() * 0.12 : i === 1 && side > 0 ? 0.4 : -0.01);
    timber.push({ geometry: post(top - foot, 0.062 + r() * 0.015, r), matrix: M(V(x, foot, z), r() * 6) });
    if (side > 0 && i < 2) mooring.push(V(x, DECK.y + 0.22, z));
  }
  const deck = new THREE.Group();
  deck.add(new THREE.Mesh(joinGeometries(boards), deckWood), new THREE.Mesh(joinGeometries(timber), postWood));
  ctx.scene.add(settle(deck, true));

  // The dugout. Water must not show inside it, so loose boards lie above the waterline.
  const canoe = new THREE.Group(), shells = dugout(), hull = new THREE.Mesh(joinGeometries([shells[0], shells[2]].map((geometry) => ({ geometry }))), hullWood);
  const inner: typeof boards = [];
  for (const x of [-0.15, 0, 0.15]) inner.push({ geometry: board(x ? 3 : 3.5, 0.022, 0.135, r), matrix: M(V(x, 0.045, 0), Math.PI / 2) });
  for (const [z, w] of [[-1.55, 0.6], [1.5, 0.62]]) inner.push({ geometry: board(w, 0.026, 0.2, r), matrix: M(V(0, 0.235, z)) });
  // The inside lies below the river outside. It is dry, so it must not be shaded as if it were under water.
  const inside = settle(new THREE.Group().add(new THREE.Mesh(shells[1], hullWood), new THREE.Mesh(joinGeometries(inner), deckWood)), false, { shore: false, key: 'dry' });
  canoe.add(hull);
  const oar = new THREE.Mesh(paddle(), hullWood); oar.position.set(0.1, 0.29, 0.98); oar.rotation.set(-1.42, 0.16, 0.12);
  canoe.add(oar);
  canoe.position.set(CANOE.x + 0.02, 0, CANOE.z);
  ctx.scene.add(settle(canoe, true));
  canoe.add(inside);
  // It rides on the water, but so little that a player in a headset who stands in it feels no motion.
  ctx.onUpdate((_dt, t) => { canoe.position.y = 0.004 * Math.sin(t * 0.7); canoe.rotation.z = 0.004 * Math.sin(t * 0.55 + 1); });

  const hemp = new THREE.MeshStandardMaterial({ color: '#8d7a57', roughness: 0.95 }), coil = (at: THREE.Vector3, turns: number, radius: number) => Array.from({ length: turns * 9 }, (_, i) => V(at.x + Math.cos(i * 0.7) * radius, at.y + i * 0.0035, at.z + Math.sin(i * 0.7) * radius));
  const bow = V(CANOE.x, 0.47, CANOE.z - 2.5), stern = V(CANOE.x, 0.47, CANOE.z + 2.5), p = mooring;
  const ropes = [rope([bow, V((bow.x + p[0].x) / 2, 0.42, (bow.z + p[0].z) / 2), p[0]]), rope(coil(p[0].clone().setY(p[0].y - 0.03), 3, 0.079)), rope([stern, V((stern.x + p[1].x) / 2 + 0.05, 0.36, (stern.z + p[1].z) / 2), p[1]]), rope(coil(p[1].clone().setY(p[1].y - 0.03), 3, 0.079)), rope(coil(V(-0.72, DECK.y + 0.012, -1.1), 5, 0.13), 0.012)];
  ctx.scene.add(settle(new THREE.Mesh(joinGeometries(ropes.map((geometry) => ({ geometry }))), hemp)));

  const knife = prop(ctx, 'machete', [-0.86, DECK.y + 0.022, -3.1], 0.5);
  await Promise.all([prop(ctx, 'wicker-basket', [-0.8, DECK.y, -2.2], 0.4, 1.15), knife]);
  (await knife).rotation.set(Math.PI / 2, 0, 0.6);
}
