// PS1-style rendering helpers: wobbly snapped vertices, affine (warpy) textures,
// per-vertex lighting, fog, then a low-res render target upscaled with
// nearest-neighbour + ordered dithering + 15-bit colour.
import * as THREE from "three";

THREE.ColorManagement.enabled = false;

export const shared = {
  uRes: { value: new THREE.Vector2(320, 240) },
  uFogColor: { value: new THREE.Color(0x101a48) },
  uFogNear: { value: 22 },
  uFogFar: { value: 75 },
  uLightDir: { value: new THREE.Vector3(-0.45, 0.8, 0.55).normalize() },
  uLightColor: { value: new THREE.Color(0xa8b8ff) },
  uAmbient: { value: new THREE.Color(0x4a4f88) },
};

const VERT = /* glsl */ `
uniform vec2 uRes;
uniform vec3 uLightDir;
uniform vec3 uLightColor;
uniform vec3 uAmbient;
uniform float uFogNear;
uniform float uFogFar;
varying vec2 vUvW;
varying float vW;
varying vec3 vLight;
varying float vFog;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vec4 clip = projectionMatrix * mv;
  // snap to a coarse screen grid -> classic PS1 vertex wobble
  vec2 grid = uRes * 0.5;
  clip.xy = floor(clip.xy / clip.w * grid + 0.5) / grid * clip.w;
  gl_Position = clip;
  vec3 n = normalize(normalMatrix * normal);
  vec3 L = normalize((viewMatrix * vec4(uLightDir, 0.0)).xyz);
  vLight = uAmbient + uLightColor * max(dot(n, L), 0.0);
  // affine texture mapping: interpolate uv*w and w, divide per-pixel
  vUvW = uv * clip.w;
  vW = clip.w;
  vFog = smoothstep(uFogNear, uFogFar, -mv.z);
}
`;

const FRAG = /* glsl */ `
uniform vec3 uColor;
uniform sampler2D uMap;
uniform float uUseMap;
uniform float uEmissive;
uniform vec3 uFogColor;
varying vec2 vUvW;
varying float vW;
varying vec3 vLight;
varying float vFog;
void main() {
  vec4 tex = vec4(1.0);
  if (uUseMap > 0.5) tex = texture2D(uMap, vUvW / vW);
  if (tex.a < 0.5) discard;
  vec3 c = tex.rgb * uColor * mix(vLight, vec3(1.0), uEmissive);
  c = mix(c, uFogColor, vFog * (1.0 - uEmissive * 0.6));
  gl_FragColor = vec4(c, 1.0);
}
`;

export type MatOpts = { color?: number; map?: THREE.Texture | null; emissive?: number; side?: THREE.Side };

export function ps1Mat(o: MatOpts = {}) {
  return new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    side: o.side ?? THREE.FrontSide,
    uniforms: {
      ...shared,
      uColor: { value: new THREE.Color(o.color ?? 0xffffff) },
      uMap: { value: o.map ?? null },
      uUseMap: { value: o.map ? 1 : 0 },
      uEmissive: { value: o.emissive ?? 0 },
    },
  });
}

export function setMatColor(m: THREE.Material, hex: number) {
  ((m as THREE.ShaderMaterial).uniforms.uColor.value as THREE.Color).setHex(hex);
}

const POST_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uRes;
varying vec2 vUv;
float bayer2(vec2 a) { a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }
void main() {
  vec3 c = texture2D(tDiffuse, vUv).rgb;
  float d = bayer4(floor(vUv * uRes)) - 0.5;
  c += d / 24.0;
  c = floor(c * 31.0 + 0.5) / 31.0;
  gl_FragColor = vec4(c, 1.0);
}
`;

export function makePost(target: THREE.WebGLRenderTarget) {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const material = new THREE.ShaderMaterial({
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: POST_FRAG,
    uniforms: { tDiffuse: { value: target.texture }, uRes: shared.uRes },
    depthTest: false,
    depthWrite: false,
  });
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material));
  return { scene, camera, material };
}

/** Scale a BoxGeometry's UVs so textures tile in world units instead of stretching. */
export function tileBoxUV(g: THREE.BoxGeometry, w: number, h: number, d: number, tile = 1) {
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      uv.setXY(i, (uv.getX(i) * dims[f][0]) / tile, (uv.getY(i) * dims[f][1]) / tile);
    }
  }
  uv.needsUpdate = true;
  return g;
}

export function scaleUV(g: THREE.BufferGeometry, sx: number, sy = sx) {
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * sy);
  uv.needsUpdate = true;
  return g;
}
