import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { buildGrass, isGrass } from './grass';

export const assetUrl = (path: string) => `${import.meta.env.BASE_URL}assets/${path}`;

const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const models = new Map<string, Promise<THREE.Group>>();

/** Load public/assets/models/<name>.glb once, or build a plant whose name starts with @. Callers share the result: clone it before you change it. */
export function loadModel(name: string) {
  let p = models.get(name);
  if (!p && isGrass(name)) models.set(name, (p = Promise.resolve(buildGrass(name))));
  if (!p) models.set(name, (p = gltf.loadAsync(assetUrl(`models/${name}.glb`)).then((g) => g.scene as THREE.Group)));
  return p;
}

const bitmaps = new THREE.ImageBitmapLoader().setOptions({ imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
export const loadBitmap = (path: string) => bitmaps.loadAsync(assetUrl(path)) as Promise<ImageBitmap>;

/** Stack the same map of several texture sets into one array texture. All images must be size x size. */
export async function loadTextureArray(paths: string[], size: number, srgb: boolean, anisotropy: number) {
  const canvas = new OffscreenCanvas(size, size), g = canvas.getContext('2d', { willReadFrequently: true })!;
  const data = new Uint8Array(size * size * 4 * paths.length);
  const images = await Promise.all(paths.map(loadBitmap));
  images.forEach((img, i) => {
    g.drawImage(img, 0, 0, size, size);
    data.set(g.getImageData(0, 0, size, size).data, i * size * size * 4);
    img.close();
  });
  const t = new THREE.DataArrayTexture(data, size, size, paths.length);
  t.format = THREE.RGBAFormat;
  t.type = THREE.UnsignedByteType;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = anisotropy;
  t.needsUpdate = true;
  return t;
}
