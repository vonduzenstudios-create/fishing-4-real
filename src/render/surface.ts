import * as THREE from 'three';
import { ATMOSPHERE_GLSL, ATMOSPHERE_UNIFORMS, G } from './globals';

export interface SurfaceOptions {
  /** Sway in the wind. `stiffness` is the height in metres at which the sway reaches full strength. */
  wind?: { stiffness: number; amount: number };
  /** Darken and gloss just above the water line, and light with caustics below it. Default true. */
  shore?: boolean;
  /** Light that passes through thin leaves, 0..1. */
  translucency?: number;
  /** Extra GLSL, run after the material inputs are ready (diffuseColor, roughnessFactor, normal). */
  fragment?: string;
  fragmentPars?: string;
  /** GLSL that changes `outgoingLight`, after the lighting. */
  final?: string;
  vertex?: string;
  vertexPars?: string;
  /** GLSL that changes `objectNormal`. The back of a face then keeps the normal of its front. */
  normal?: string;
  uniforms?: Record<string, THREE.IUniform>;
  key?: string;
}

/** Uniforms that a material got through `surface()`, so that their textures can be freed with it. */
export const extraUniforms = new WeakMap<THREE.Material, Record<string, THREE.IUniform>>();

let shared: THREE.Texture | null = null;
export const setSharedNoise = (t: THREE.Texture) => { shared = t; };

/**
 * Give a standard material what every surface in the world needs: aerial haze that matches the sky, wet shores,
 * caustics under water and wind. Every opaque material in a location must go through this function.
 */
export function surface<T extends THREE.MeshStandardMaterial>(m: T, o: SurfaceOptions = {}): T {
  const shore = o.shore !== false;
  if (o.uniforms) extraUniforms.set(m, o.uniforms);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, ATMOSPHERE_UNIFORMS, {
      uTime: G.uTime, uWind: G.uWind, uWaterSigma: G.uWaterSigma, uCaustics: G.uCaustics, uWetness: G.uWetness, uPass: G.uPass, uIce: G.uIce, uLamp: G.uLamp, uLampColor: G.uLampColor,
      uNoise2: { value: shared },
    }, o.uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWP;\nuniform float uTime;\nuniform vec4 uWind;\n${o.vertexPars ?? ''}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${o.normal ?? ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 anchor = modelMatrix[3].xyz;
        #ifdef USE_INSTANCING
          anchor = (modelMatrix * instanceMatrix[3]).xyz;
        #endif
        ${o.vertex ?? ''}
        ${o.wind ? `{
          float bend = min(position.y / ${o.wind.stiffness.toFixed(3)}, 1.0); bend *= bend;
          float gust = sin(dot(anchor.xz, uWind.xy) * 0.18 - uTime * 1.1) * 0.5 + sin(dot(anchor.xz, vec2(0.31, 0.27)) - uTime * 0.7) * 0.5;
          float push = uWind.z * 0.06 * (0.6 + uWind.w * gust);
          float flutter = sin(uTime * 5.3 + anchor.x * 3.1 + position.x * 2.0) * 0.15 * push;
          vec3 off = vec3(uWind.x * push + uWind.y * flutter, 0.0, uWind.y * push - uWind.x * flutter) * bend * ${o.wind.amount.toFixed(3)};
          #ifdef USE_INSTANCING
            transformed += off * mat3(instanceMatrix) / max(dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), 1e-6);
          #else
            transformed += off;
          #endif
        }` : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wp4 = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp4 = instanceMatrix * wp4;
        #endif
        vWP = (modelMatrix * wp4).xyz;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWP;
        uniform float uTime, uCaustics, uWetness, uPass; uniform vec2 uIce; uniform vec3 uLamp, uLampColor; uniform vec3 uWaterSigma; uniform sampler2D uNoise2;
        ${ATMOSPHERE_GLSL}
        ${o.fragmentPars ?? ''}
        float causticLayer(vec2 p, float t) {
          mat2 r = mat2(0.8, -0.6, 0.6, 0.8);
          float c = 1.0;
          for (int i = 0; i < 3; i++) { p = r * p * 1.13; p += 0.35 * sin(p.yx * 2.1 + t * (1.0 + float(i) * 0.3) + float(i) * 2.0);
            c = min(c, length(fract(p) - 0.5)); }
          return pow(clamp(1.0 - c, 0.0, 1.0), 7.0) * 5.5;
        }`)
      .replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
        #ifdef ALPHA_TO_COVERAGE
          // The pictures for the mirror and the water have no multisampling. Soft edges would be holes there, so cut them hard.
          if (uPass > 0.5) { if (diffuseColor.a < 0.5) discard; diffuseColor.a = 1.0; }
        #endif`)
      .replace('#include <normal_fragment_maps>', `${o.normal ? 'normal = normalize(vNormal);' : '#include <normal_fragment_maps>'}
        ${o.fragment ?? ''}
        ${shore ? `{
          float lap = texture2D(uNoise2, vWP.xz / 3.7 + uTime * 0.012).r;
          float wet = (1.0 - smoothstep(0.02, 0.05 + lap * 0.16, vWP.y)) * (1.0 - uIce.x);
          // Rain soaks in and leaves only some places shiny. If all of it shone, every bump would mirror the sky and look like frost.
          float soaked = uWetness * smoothstep(0.2, 0.9, vNormal.y * 0.5 + 0.5);
          roughnessFactor = mix(roughnessFactor, mix(0.22, 0.42, uWetness), wet * 0.85 * step(0.0, vWP.y));
          roughnessFactor = mix(roughnessFactor, min(roughnessFactor, mix(0.72, 0.4, lap)), soaked);
          wet = max(wet, soaked);
          diffuseColor.rgb *= mix(1.0, 0.52, wet);
        }` : ''}`)
      .replace('#include <opaque_fragment>', `
        ${o.translucency ? `{
          vec3 vd = normalize(vWP - cameraPosition);
          float thru = pow(max(dot(vd, uSunDir), 0.0), 3.0) * 0.8 + 0.2;
          float sh = 1.0;
          #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
            sh = clamp(length(reflectedLight.directDiffuse) / max(length(uSunColor * diffuseColor.rgb * 0.25), 1e-4), 0.15, 1.0);
          #endif
          if (vWP.y < 0.0) sh *= clamp(uSunDir.y * 1.5, 0.0, 1.0);
          // A leaf is lit as part of its crown. Where that direction points away from the eye, it would mirror the sky at a grazing angle and turn grey.
          outgoingLight -= (reflectedLight.directSpecular + reflectedLight.indirectSpecular) * (1.0 - smoothstep(0.0, 0.6, dot(normal, normalize(vViewPosition))));
          outgoingLight += diffuseColor.rgb * uSunColor * thru * sh * ${(o.translucency * 0.22).toFixed(4)};
        }` : ''}
        if (uLampColor.r > 0.0) {
          vec3 ll = uLamp - vWP; float l2 = dot(ll, ll);
          if (l2 < 900.0) outgoingLight += diffuseColor.rgb * uLampColor * max(dot(normal, (viewMatrix * vec4(ll, 0.0)).xyz) / sqrt(l2), 0.0) / (3.14159 * (l2 + 0.03));
        }
        ${shore ? `if (vWP.y < 0.0) {
          float down = -vWP.y;
          float mu = max(sqrt(1.0 - (1.0 - uSunDir.y * uSunDir.y) * 0.5625), 0.35);
          vec3 att = exp(-uWaterSigma * down / mu);
          vec2 cp = vWP.xz + uSunDir.xz * down * 0.7;
          float focusAmt = smoothstep(0.0, 0.35, down) * exp(-down * 0.22);
          float c = causticLayer(cp * 1.15, uTime * 0.9) * 0.6 + causticLayer(cp * 0.72 + 3.3, -uTime * 0.7) * 0.6;
          float directPart = length(reflectedLight.directDiffuse) / max(length(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse), 1e-4);
          // A low sun glances off the water: no side of a thing below gets more light than what enters the surface.
          float facing = dot(normal, (viewMatrix * vec4(uSunDir, 0.0)).xyz);
          outgoingLight *= 1.0 - directPart * (1.0 - clamp(uSunDir.y * 1.5 / max(facing, 0.01), 0.0, 1.0));
          outgoingLight *= att * uIce.y * (1.0 + (c - 0.62) * uCaustics * (1.0 - uIce.x) * focusAmt * directPart);
        }` : ''}
        ${o.final ?? ''}
        if (uHeadColor.r > 0.0) {
          vec3 hl, he = headLight(vWP, hl);
          float hn = dot(normal, (viewMatrix * vec4(hl, 0.0)).xyz);
          hn = ${o.translucency ? 'max(hn * 0.7 + 0.3, 0.0)' : 'max(hn, 0.0)'};
          // The lamp sits beside the eyes, so the light comes back along the view.
          float ha = max(pow(roughnessFactor, 4.0), 3e-4), hd = hn * hn * (ha - 1.0) + 1.0;
          vec3 hs = mix(vec3(0.04), diffuseColor.rgb, metalnessFactor) * min(ha / (hd * hd), 60.0) * 0.25;
          ${shore ? `if (vWP.y < 0.0) {
            // In through the surface and down to here. The way back to the eye is up to the water.
            he *= exp(-uWaterSigma * -vWP.y / sqrt(1.0 - (1.0 - hl.y * hl.y) * 0.5625)) * smoothstep(0.0, 0.35, hl.y);
            hs = vec3(0.0);
          }` : ''}
          outgoingLight += he * hn * (diffuseColor.rgb * (1.0 - metalnessFactor) + hs) / 3.14159;
        }
        #include <opaque_fragment>`)
      .replace('#include <tonemapping_fragment>', `gl_FragColor.rgb = aerial(gl_FragColor.rgb, vWP, cameraPosition);
        #include <tonemapping_fragment>`);
  };
  m.customProgramCacheKey = () => JSON.stringify([shore, o.wind, o.translucency, o.key ?? '', (o.fragment ?? '').length, (o.vertex ?? '').length, (o.normal ?? '').length, (o.final ?? '').length]);
  return m;
}
