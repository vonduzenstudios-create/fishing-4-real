import * as THREE from 'three';

/** A sign in the world that text and pictures are drawn on. `width` is in metres. */
export function card(w: number, h: number, width: number, board = true) {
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
