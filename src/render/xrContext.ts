/**
 * The WebGL context of the game. Three.js smooths edges in a headset only if the canvas itself is multisampled. On the desktop
 * the canvas gets a finished picture from the last pass, so multisampling it would cost memory and time for nothing. This
 * context therefore says that it is multisampled, whether the canvas is or not: only the headset layer reads that.
 */
export function multisampledXR(canvas: HTMLCanvasElement, antialias: boolean): WebGL2RenderingContext {
  const gl = canvas.getContext('webgl2', { alpha: true, depth: true, stencil: false, antialias, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('This browser has no WebGL 2');
  const real = gl.getContextAttributes.bind(gl);
  gl.getContextAttributes = () => { const a = real(); return a && { ...a, antialias: true, alpha: false }; }; // alpha: false makes three.js clear to an opaque colour, as before
  return gl;
}
