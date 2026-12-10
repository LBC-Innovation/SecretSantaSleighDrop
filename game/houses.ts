// Houses with randomized, themed Christmas decorations (and one Grinch house).
import * as THREE from "three";
import { ps1Mat, scaleUV, tileBoxUV } from "./ps1";
import {
  brickTex, doorTex, drawSign, eyesWindowTex, makeSign, presentTex, shingleTex, sidingTex, stripeTex, textTex, windowTex,
} from "./textures";

export const THEMES = [
  "classic", "icicle", "candycane", "griswold", "inflatable", "gingerbread", "reindeer",
  "star", "wrapped", "nutcracker", "presents", "snowfort", "penguins", "candles",
] as const;
export type Theme = (typeof THEMES)[number] | "grinch";

type LightMode = "chase" | "twinkle" | "steady" | "flicker";
type LightStyle = { colors: number[]; mode: LightMode };
export const LIGHT_STYLES: LightStyle[] = [
  { colors: [0xff4040, 0x40ff60, 0xffd040, 0x50a0ff], mode: "chase" },
  { colors: [0xfff0c0, 0xffd890], mode: "twinkle" },
  { colors: [0xe8f6ff, 0x8bd3f7], mode: "twinkle" },
  { colors: [0xff3030, 0xffffff], mode: "chase" },
  { colors: [0x4080ff, 0x9fd0ff], mode: "twinkle" },
  { colors: [0xff4040, 0xff9040, 0xffff40, 0x40ff60, 0x40a0ff, 0xc060ff], mode: "chase" },
  { colors: [0xffc030, 0xffe080], mode: "twinkle" },
  { colors: [0xff3030, 0x30ff50], mode: "chase" },
];

export type Bulb = { mesh: THREE.Mesh; mats: THREE.Material[]; off: number; mode: LightMode };

export type House = {
  group: THREE.Group;
  index: number;
  theme: Theme;
  k: number;
  hw: number;
  hwRoof: number;
  wallH: number;
  roofH: number;
  chimneyX: number;
  chimneyTop: number;
  sign: THREE.Group;
  signBoard: THREE.Mesh;
  signCtx: CanvasRenderingContext2D;
  signTex: THREE.Texture;
  bulbs: Bulb[];
  smoke: THREE.Mesh[];
  anim: ((t: number) => void)[];
  /** Only on the Grinch house: the grump who storms out when you deliver there. */
  grump?: Grump;
};

export type Grump = {
  body: THREE.Group;
  fistArm: THREE.Group;
  otherArm: THREE.Group;
  head: THREE.Group;
  door: THREE.Mesh;
  doorPivot: THREE.Group;
  bubble: THREE.Mesh;
  bubbleCtx: CanvasRenderingContext2D;
  bubbleTex: THREE.CanvasTexture;
  doorX: number;
  front: number;
};

/** Shared material/geometry cache + small builders. */
export class Kit {
  private mats = new Map<string, THREE.ShaderMaterial>();
  private geos = new Map<string, THREE.BoxGeometry>();
  constructor(public font: string) {}
  mat(color: number, emissive = 0) {
    const key = `${color}:${emissive}`;
    let m = this.mats.get(key);
    if (!m) this.mats.set(key, (m = ps1Mat({ color, emissive })));
    return m;
  }
  boxGeo(w: number, h: number, d: number) {
    const key = `${w.toFixed(3)}:${h.toFixed(3)}:${d.toFixed(3)}`;
    let g = this.geos.get(key);
    if (!g) this.geos.set(key, (g = new THREE.BoxGeometry(w, h, d)));
    return g;
  }
  box(w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D) {
    const m = new THREE.Mesh(this.boxGeo(w, h, d), mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }
  ball(r: number, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 6, 4), mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }
  cone(r: number, h: number, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D, seg = 6) {
    const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }
}

type Ctx = {
  kit: Kit;
  g: THREE.Group;
  r: () => number;
  hw: number;
  hwRoof: number;
  wallH: number;
  roofH: number;
  depth: number;
  front: number;
  roofFront: number;
  doorX: number;
  bulbs: Bulb[];
  anim: ((t: number) => void)[];
  lights: LightStyle;
};

const SPACING_SIGN_X = (hw: number) => -hw - 0.9;

// ---------------------------------------------------------------- lights
function lightString(c: Ctx, pts: THREE.Vector3[], style: LightStyle = c.lights, gap = 0.42, size = 0.18) {
  const mats = style.colors.map((col) => c.kit.mat(col, 1));
  let n = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const len = a.distanceTo(b);
    const steps = Math.max(1, Math.round(len / gap));
    for (let s = 0; s < steps; s++) {
      const p = a.clone().lerp(b, s / steps);
      const m = c.kit.box(size, size, size, mats[n % mats.length], p.x, p.y, p.z, c.g);
      c.bulbs.push({ mesh: m, mats, off: n, mode: style.mode });
      n++;
    }
  }
  const last = pts[pts.length - 1];
  const m = c.kit.box(size, size, size, mats[n % mats.length], last.x, last.y, last.z, c.g);
  c.bulbs.push({ mesh: m, mats, off: n, mode: style.mode });
}
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
function roofEdge(c: Ctx, dy = -0.1, dz = 0.08) {
  return [V(-c.hwRoof, c.wallH + dy, c.roofFront + dz), V(0, c.wallH + c.roofH + dy, c.roofFront + dz), V(c.hwRoof, c.wallH + dy, c.roofFront + dz)];
}
function eaves(c: Ctx, y = c.wallH - 0.12) {
  return [V(-c.hw, y, c.front + 0.08), V(c.hw, y, c.front + 0.08)];
}
function windowOutline(c: Ctx, style?: LightStyle) {
  for (const wx of [-c.hw * 0.6, c.hw * 0.6]) {
    const y = c.wallH * 0.58;
    const s = 0.62;
    lightString(c, [V(wx - s, y - s, c.front + 0.06), V(wx + s, y - s, c.front + 0.06), V(wx + s, y + s, c.front + 0.06), V(wx - s, y + s, c.front + 0.06), V(wx - s, y - s, c.front + 0.06)], style, 0.3, 0.12);
  }
}

// ---------------------------------------------------------------- props
function yardTree(c: Ctx, x: number, z: number, h = 2.6) {
  const { kit, g, r } = c;
  kit.box(0.3, 0.5, 0.3, kit.mat(0x5c3a1e), x, 0.25, z, g);
  kit.cone(0.95, h, kit.mat(0x2a7a44), x, 0.5 + h / 2, z, g);
  const orn = [0xff3030, 0xffd040, 0x50a0ff, 0xff60d0, 0xffffff];
  for (let i = 0; i < 9; i++) {
    const t = 0.15 + r() * 0.75;
    const a = r() * Math.PI * 2;
    const rad = 0.95 * (1 - t) + 0.05;
    const m = kit.box(0.16, 0.16, 0.16, kit.mat(orn[i % orn.length], 1), x + Math.cos(a) * rad, 0.5 + t * h, z + Math.abs(Math.sin(a)) * rad, g);
    c.bulbs.push({ mesh: m, mats: [kit.mat(orn[i % orn.length], 1), kit.mat(0x553322, 0)], off: i, mode: "twinkle" });
  }
  const star = kit.box(0.3, 0.3, 0.1, kit.mat(0xffe040, 1), x, 0.6 + h, z, g);
  star.rotation.z = Math.PI / 4;
}

function candyCane(c: Ctx, x: number, z: number) {
  const mat = ps1Mat({ map: stripeTex("#e43b44", "#ffffff") });
  const shaft = new THREE.Mesh(scaleUV(new THREE.BoxGeometry(0.16, 1.3, 0.16), 1, 4), mat);
  shaft.position.set(x, 0.65, z);
  c.g.add(shaft);
  const hook = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.16), mat);
  hook.position.set(x + 0.13, 1.33, z);
  c.g.add(hook);
  const tip = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.3, 0.16), mat);
  tip.position.set(x + 0.3, 1.18, z);
  c.g.add(tip);
}

function snowman(c: Ctx, x: number, z: number, s = 1) {
  const { kit, g } = c;
  const white = kit.mat(0xf4f8ff);
  const grp = new THREE.Group();
  grp.position.set(x, 0, z);
  grp.scale.setScalar(s);
  g.add(grp);
  kit.ball(0.7, white, 0, 0.6, 0, grp);
  kit.ball(0.5, white, 0, 1.5, 0, grp);
  kit.ball(0.35, white, 0, 2.15, 0, grp);
  kit.box(0.1, 0.1, 0.35, kit.mat(0xf08a24, 0.4), 0, 2.15, 0.4, grp);
  kit.box(0.55, 0.12, 0.55, kit.mat(0x202020), 0, 2.47, 0, grp);
  kit.box(0.35, 0.35, 0.35, kit.mat(0x202020), 0, 2.7, 0, grp);
  kit.box(0.8, 0.14, 0.2, kit.mat(0xe43b44), 0, 1.85, 0.25, grp);
  return grp;
}

function glowReindeer(c: Ctx, x: number, z: number, flip: boolean) {
  const grp = new THREE.Group();
  grp.position.set(x, 0, z);
  if (flip) grp.rotation.y = Math.PI;
  c.g.add(grp);
  const mat = new THREE.LineBasicMaterial({ color: 0xf4fbff });
  const part = (w: number, h: number, d: number, px: number, py: number, pz: number, rz = 0) => {
    const l = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d)), mat);
    l.position.set(px, py, pz);
    l.rotation.z = rz;
    grp.add(l);
    return l;
  };
  part(1.2, 0.5, 0.35, 0, 1.1, 0);
  for (const lx of [-0.45, 0.45]) for (const lz of [-0.1, 0.1]) part(0.08, 0.9, 0.08, lx, 0.45, lz);
  part(0.2, 0.55, 0.2, 0.6, 1.5, 0, -0.4);
  const head = part(0.45, 0.28, 0.25, 0.85, 1.8, 0);
  part(0.06, 0.45, 0.06, 0.7, 2.1, 0.08, 0.5);
  part(0.06, 0.45, 0.06, 0.7, 2.1, -0.08, 0.5);
  const base = c.r() * 6;
  c.anim.push((t) => (head.rotation.z = Math.sin(t * 1.5 + base) * 0.25));
}

function star(c: Ctx, x: number, y: number, z: number, size = 0.9) {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const rad = i % 2 ? size * 0.42 : size;
    pts.push(new THREE.Vector2(Math.cos(a) * rad, Math.sin(a) * rad));
  }
  const geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: 0.2, bevelEnabled: false });
  geo.translate(0, 0, -0.1);
  const m = new THREE.Mesh(geo, c.kit.mat(0xffe040, 1));
  m.position.set(x, y, z);
  c.g.add(m);
  c.anim.push((t) => (m.rotation.y = t * 1.2));
  return m;
}

function present(c: Ctx, x: number, y: number, z: number, s: number, color: number) {
  const m = new THREE.Mesh(c.kit.boxGeo(s, s, s), ps1Mat({ map: presentTex(color) }));
  m.position.set(x, y + s / 2, z);
  m.rotation.y = c.r() * 1.5;
  c.g.add(m);
  return m;
}

function penguin(c: Ctx, x: number, y: number, z: number, rz = 0) {
  const { kit } = c;
  const grp = new THREE.Group();
  grp.position.set(x, y, z);
  grp.rotation.z = rz;
  c.g.add(grp);
  kit.box(0.42, 0.62, 0.36, kit.mat(0x1a1a24), 0, 0.31, 0, grp);
  kit.box(0.3, 0.45, 0.05, kit.mat(0xf4f4f4), 0, 0.27, 0.19, grp);
  kit.box(0.12, 0.08, 0.14, kit.mat(0xf0a020, 0.3), 0, 0.5, 0.22, grp);
  kit.box(0.2, 0.06, 0.2, kit.mat(0xf0a020), -0.1, 0.02, 0.06, grp);
  kit.box(0.2, 0.06, 0.2, kit.mat(0xf0a020), 0.1, 0.02, 0.06, grp);
  kit.box(0.46, 0.1, 0.4, kit.mat(0xe43b44), 0, 0.66, 0, grp); // tiny hat brim
  const base = c.r() * 6;
  c.anim.push((t) => (grp.rotation.z = rz + Math.sin(t * 5 + base) * 0.15));
}

function nutcracker(c: Ctx, x: number, z: number) {
  const { kit, g } = c;
  const grp = new THREE.Group();
  grp.position.set(x, 0, z);
  g.add(grp);
  kit.box(0.5, 0.25, 0.4, kit.mat(0x101010), 0, 0.12, 0, grp);
  kit.box(0.42, 0.6, 0.32, kit.mat(0xf4f4f4), 0, 0.55, 0, grp);
  kit.box(0.55, 0.7, 0.42, kit.mat(0xd8303a), 0, 1.2, 0, grp);
  kit.box(0.57, 0.1, 0.44, kit.mat(0xf2b23a, 0.3), 0, 0.95, 0, grp);
  kit.box(0.4, 0.4, 0.38, kit.mat(0xf0c0a0), 0, 1.75, 0, grp);
  kit.box(0.42, 0.18, 0.1, kit.mat(0xf4f4f4), 0, 1.6, 0.18, grp);
  kit.box(0.44, 0.6, 0.4, kit.mat(0x101010), 0, 2.25, 0, grp);
  kit.box(0.46, 0.08, 0.42, kit.mat(0xf2b23a, 0.3), 0, 2.0, 0, grp);
  kit.box(0.1, 0.8, 0.1, kit.mat(0xf2b23a, 0.3), 0.38, 1.4, 0.1, grp);
}

function garland(c: Ctx, pts: THREE.Vector3[]) {
  const { kit } = c;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const steps = Math.round(a.distanceTo(b) / 0.22);
    for (let s = 0; s <= steps; s++) {
      const p = a.clone().lerp(b, s / steps);
      const sag = Math.sin((s / steps) * Math.PI * 3) * 0.1;
      kit.box(0.3, 0.24, 0.2, kit.mat(0x2a7a44), p.x, p.y - Math.abs(sag), p.z, c.g);
      if (s % 7 === 3) kit.box(0.3, 0.22, 0.1, kit.mat(0xe43b44, 0.2), p.x, p.y - 0.02, p.z + 0.12, c.g);
    }
  }
}

function icicles(c: Ctx, pts: THREE.Vector3[]) {
  const mat = c.kit.mat(0xd8f0ff, 0.8);
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const steps = Math.round(a.distanceTo(b) / 0.25);
    for (let s = 0; s < steps; s++) {
      const p = a.clone().lerp(b, s / steps);
      const len = 0.2 + c.r() * 0.6;
      c.kit.box(0.07, len, 0.07, mat, p.x, p.y - len / 2, p.z, c.g);
    }
  }
}

function candle(c: Ctx, x: number, z: number) {
  const { kit, g } = c;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 1.8, 6), kit.mat(0xf4f0e0));
  body.position.set(x, 0.9, z);
  g.add(body);
  kit.box(0.7, 0.15, 0.7, kit.mat(0x2a7a44), x, 0.07, z, g);
  kit.box(0.04, 0.15, 0.04, kit.mat(0x202020), x, 1.88, z, g);
  const flame = kit.box(0.2, 0.35, 0.2, kit.mat(0xffc040, 1), x, 2.1, z, g);
  const base = c.r() * 9;
  c.anim.push((t) => {
    flame.scale.y = 0.8 + Math.sin(t * 17 + base) * 0.2 + Math.sin(t * 7) * 0.1;
    flame.rotation.z = Math.sin(t * 9 + base) * 0.12;
  });
}

// ---------------------------------------------------------------- themes
function decorate(c: Ctx, theme: Theme) {
  const { kit, g, r, hw, front } = c;
  const yardX = hw * 0.55 + 0.7;
  const yardZ = front + 2.2;
  switch (theme) {
    case "classic":
      lightString(c, roofEdge(c));
      garland(c, eaves(c));
      yardTree(c, yardX, yardZ);
      break;
    case "icicle":
      lightString(c, roofEdge(c));
      icicles(c, roofEdge(c, -0.15, 0.1));
      icicles(c, eaves(c, c.wallH - 0.05));
      windowOutline(c, LIGHT_STYLES[2]);
      snowman(c, yardX, yardZ, 0.8);
      break;
    case "candycane":
      lightString(c, roofEdge(c), LIGHT_STYLES[3]);
      lightString(c, eaves(c), LIGHT_STYLES[3]);
      for (let i = 0; i < 4; i++) {
        candyCane(c, c.doorX - 0.75, front + 0.8 + i * 0.85);
        candyCane(c, c.doorX + 0.75, front + 0.8 + i * 0.85);
      }
      break;
    case "griswold": {
      const rainbow = LIGHT_STYLES[5];
      lightString(c, roofEdge(c), rainbow);
      lightString(c, roofEdge(c, -0.55, 0.06), rainbow);
      lightString(c, eaves(c), rainbow);
      for (let y = 0.5; y < c.wallH - 0.4; y += 0.55) lightString(c, [V(-hw + 0.1, y, front + 0.06), V(hw - 0.1, y, front + 0.06)], rainbow, 0.55, 0.13);
      star(c, 0, c.wallH + c.roofH + 1.0, 0.6, 0.7);
      yardTree(c, yardX, yardZ, 2.2);
      present(c, yardX - 1.1, 0, yardZ + 0.3, 0.6, 0xe43b44);
      break;
    }
    case "inflatable": {
      lightString(c, roofEdge(c));
      const s = snowman(c, yardX + 0.2, yardZ - 0.2, 1.65);
      const base = r() * 5;
      c.anim.push((t) => {
        s.scale.set(1.65 + Math.sin(t * 2 + base) * 0.05, 1.65 + Math.sin(t * 2 + base + 1) * 0.08, 1.65);
        s.rotation.z = Math.sin(t * 1.3 + base) * 0.06;
      });
      break;
    }
    case "gingerbread": {
      const icing = kit.mat(0xffffff, 0.2);
      const pts = roofEdge(c, -0.05, 0.12);
      for (let i = 0; i < 2; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const steps = 14;
        for (let s = 0; s <= steps; s++) {
          const p = a.clone().lerp(b, s / steps);
          kit.box(0.22, 0.22, 0.12, icing, p.x, p.y - (s % 2 ? 0.14 : 0), p.z, g);
        }
      }
      for (const x of [-hw, hw]) kit.box(0.14, c.wallH, 0.14, icing, x, c.wallH / 2, front + 0.04, g);
      const drops = [0xff4040, 0x40d060, 0xffd040, 0xc060ff, 0x50a0ff];
      for (let i = 0; i < 10; i++) {
        const lx = (r() * 2 - 1) * (c.hwRoof - 0.4);
        const y = c.wallH + c.roofH * (1 - Math.abs(lx) / c.hwRoof);
        kit.box(0.28, 0.24, 0.28, kit.mat(drops[i % drops.length], 0.35), lx, y + 0.05, c.roofFront - 0.2 - r() * 1.2, g);
      }
      lightString(c, eaves(c), LIGHT_STYLES[6]);
      for (let i = 0; i < 3; i++) candyCane(c, yardX - 0.6 + i * 0.6, yardZ);
      break;
    }
    case "reindeer":
      lightString(c, roofEdge(c), LIGHT_STYLES[1]);
      lightString(c, eaves(c), LIGHT_STYLES[1]);
      glowReindeer(c, yardX - 0.4, yardZ - 0.3, false);
      glowReindeer(c, yardX + 1.0, yardZ + 0.6, true);
      break;
    case "star":
      lightString(c, roofEdge(c), LIGHT_STYLES[6]);
      star(c, 0, c.wallH + c.roofH + 1.1, 0.3, 1.0);
      for (let i = 0; i < 4; i++) {
        kit.box(0.35, 0.45, 0.35, kit.mat(0xf8d890, 0.9), c.doorX - 0.7, 0.22, front + 0.9 + i * 0.9, g);
        kit.box(0.35, 0.45, 0.35, kit.mat(0xf8d890, 0.9), c.doorX + 0.7, 0.22, front + 0.9 + i * 0.9, g);
      }
      break;
    case "wrapped": {
      const ribbon = kit.mat(0xe43b44, 0.15);
      kit.box(0.45, c.wallH, 0.06, ribbon, -hw * 0.25, c.wallH / 2, front + 0.03, g);
      kit.box(hw * 2, 0.45, 0.06, ribbon, 0, c.wallH * 0.82, front + 0.03, g);
      const by = c.wallH + c.roofH * 0.45;
      const bz = c.roofFront + 0.15;
      const l = kit.box(1.0, 0.55, 0.2, ribbon, -0.45, by, bz, g);
      l.rotation.z = 0.45;
      const rt = kit.box(1.0, 0.55, 0.2, ribbon, 0.45, by, bz, g);
      rt.rotation.z = -0.45;
      kit.box(0.35, 0.35, 0.25, kit.mat(0xb02030, 0.15), 0, by, bz + 0.05, g);
      lightString(c, roofEdge(c), LIGHT_STYLES[0]);
      present(c, yardX, 0, yardZ, 0.9, 0x3e8948);
      present(c, yardX + 0.6, 0.9, yardZ, 0.5, 0x3a6fd8);
      break;
    }
    case "nutcracker":
      garland(c, eaves(c));
      lightString(c, roofEdge(c), LIGHT_STYLES[7]);
      nutcracker(c, c.doorX - 0.95, front + 0.5);
      nutcracker(c, c.doorX + 0.95, front + 0.5);
      break;
    case "presents": {
      lightString(c, roofEdge(c), LIGHT_STYLES[4]);
      lightString(c, eaves(c), LIGHT_STYLES[4]);
      yardTree(c, yardX + 0.5, yardZ - 0.4, 2.4);
      const cols = [0xe43b44, 0x3e8948, 0x3a6fd8, 0xb04fd0, 0xf08a24, 0xfeae34];
      for (let i = 0; i < 6; i++) present(c, yardX - 0.9 + (i % 3) * 0.55, i < 3 ? 0 : 0.5, yardZ + 0.6 - (i % 2) * 0.2, 0.5, cols[i]);
      break;
    }
    case "snowfort": {
      lightString(c, roofEdge(c), LIGHT_STYLES[2]);
      const snow = kit.mat(0xf4f8ff);
      for (let i = 0; i < 5; i++) kit.box(0.5, 0.45, 0.45, snow, yardX - 1.0 + i * 0.5, 0.22, yardZ + 0.8, g);
      for (let i = 0; i < 4; i++) kit.box(0.5, 0.45, 0.45, snow, yardX - 0.75 + i * 0.5, 0.67, yardZ + 0.8, g);
      for (const x of [yardX - 1.0, yardX + 1.0]) kit.box(0.45, 0.45, 1.2, snow, x, 0.22, yardZ + 0.1, g);
      [[0, 0], [0.32, 0], [0.16, 0.28]].forEach(([dx, dy]) => kit.ball(0.17, snow, yardX - 0.4 + dx, 0.17 + dy, yardZ, g));
      kit.box(0.05, 1.3, 0.05, kit.mat(0x5c3a1e), yardX + 1.0, 1.1, yardZ + 0.8, g);
      kit.box(0.5, 0.3, 0.04, kit.mat(0xe43b44, 0.3), yardX + 1.25, 1.6, yardZ + 0.8, g);
      break;
    }
    case "penguins":
      lightString(c, roofEdge(c), LIGHT_STYLES[4]);
      for (let i = 0; i < 3; i++) {
        const lx = -c.hwRoof * 0.6 + i * c.hwRoof * 0.35;
        const y = c.wallH + c.roofH * (1 - Math.abs(lx) / c.hwRoof);
        penguin(c, lx, y - 0.05, c.roofFront - 0.6, lx < 0 ? 0.35 : -0.35);
      }
      penguin(c, yardX - 0.3, 0, yardZ);
      penguin(c, yardX + 0.4, 0, yardZ + 0.4);
      break;
    case "candles":
      lightString(c, roofEdge(c), LIGHT_STYLES[1]);
      windowOutline(c, LIGHT_STYLES[1]);
      candle(c, c.doorX - 0.95, front + 0.5);
      candle(c, c.doorX + 0.95, front + 0.5);
      break;
    case "grinch":
      decorateGrinch(c);
      break;
  }
}

function decorateGrinch(c: Ctx) {
  const { kit, g, hw, front } = c;
  // one sad, sagging string of mostly-dead lights
  const dead = { colors: [0x3a3a3a], mode: "steady" as LightMode };
  const pts = [V(-c.hwRoof, c.wallH - 0.1, c.roofFront + 0.08), V(-c.hwRoof * 0.3, c.wallH - 0.7, c.roofFront + 0.08), V(c.hwRoof * 0.4, c.wallH - 0.25, c.roofFront + 0.08)];
  lightString(c, pts, dead, 0.4);
  const flick = [kit.mat(0x60ff40, 1), kit.mat(0x2a3a2a, 0)];
  for (const i of [2, 5]) if (c.bulbs[c.bulbs.length - 1 - i]) {
    const b = c.bulbs[c.bulbs.length - 1 - i];
    b.mats = flick;
    b.mode = "flicker";
    b.mesh.material = flick[0];
  }
  // dangling loose end
  kit.box(0.05, 0.9, 0.05, kit.mat(0x202020), c.hwRoof * 0.4, c.wallH - 0.7, c.roofFront + 0.08, g);
  // boarded window
  const board = kit.mat(0x6a4a2a);
  const b1 = kit.box(1.2, 0.18, 0.06, board, -hw * 0.6, c.wallH * 0.58, front + 0.05, g);
  b1.rotation.z = 0.5;
  const b2 = kit.box(1.2, 0.18, 0.06, board, -hw * 0.6, c.wallH * 0.58, front + 0.06, g);
  b2.rotation.z = -0.5;
  // BAH HUMBUG sign, crooked
  const plank = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.5), ps1Mat({ map: textTex("BAH HUMBUG!", kit.font, "#4a3a1a", "#9cff40"), side: THREE.DoubleSide }));
  const yx = hw * 0.55 + 0.6;
  plank.position.set(yx, 1.25, front + 2.6);
  plank.rotation.z = -0.18;
  g.add(plank);
  kit.box(0.12, 1.3, 0.12, kit.mat(0x4a3a1a), yx - 0.1, 0.6, front + 2.55, g).rotation.z = 0.12;
  const plank2 = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.4), ps1Mat({ map: textTex("NO CAROLERS", kit.font, "#3a2a10", "#ff5050"), side: THREE.DoubleSide }));
  plank2.position.set(yx + 0.2, 0.65, front + 2.62);
  plank2.rotation.z = 0.1;
  g.add(plank2);
  // dead tree with one drooping ornament
  const dt = kit.cone(0.6, 2.2, kit.mat(0x6a5530), yx + 1.6, 1.1, front + 1.4, g, 4);
  dt.rotation.z = 0.25;
  const orn = kit.box(0.2, 0.2, 0.2, kit.mat(0xe43b44, 0.5), yx + 1.95, 1.1, front + 1.6, g);
  c.anim.push((t) => (orn.position.y = 1.1 + Math.sin(t * 2) * 0.05));
  // trash can stuffed with stolen presents
  const can = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.36, 1.0, 6), kit.mat(0x6a7a70));
  can.position.set(c.doorX + 1.2, 0.5, front + 0.7);
  g.add(can);
  const lid = kit.box(0.9, 0.08, 0.9, kit.mat(0x6a7a70), c.doorX + 1.7, 0.1, front + 1.1, g);
  lid.rotation.z = 0.3;
  present(c, c.doorX + 1.15, 0.95, front + 0.7, 0.4, 0xe43b44).rotation.z = 0.4;
  present(c, c.doorX + 1.3, 1.1, front + 0.6, 0.3, 0x3a6fd8).rotation.x = 0.5;
  // a melted, grumpy snowman
  const white = kit.mat(0xd8e4d0);
  kit.ball(0.6, white, -hw + 0.4, 0.15, front + 1.6, g).scale.set(1.4, 0.35, 1.2);
  kit.box(0.45, 0.1, 0.45, kit.mat(0x202020), -hw + 0.6, 0.32, front + 1.6, g).rotation.z = 0.3;
  kit.box(0.08, 0.08, 0.35, kit.mat(0xf08a24, 0.4), -hw + 0.1, 0.3, front + 1.9, g);
}

// ---------------------------------------------------------------- house
export function buildHouse(kit: Kit, index: number, theme: Theme, lights: LightStyle, r: () => number, smokeMat: THREE.Material, grinchSmoke: THREE.Material): House {
  const group = new THREE.Group();
  const grinch = theme === "grinch";
  const hw = 2.4 + r() * 0.8;
  const wallH = 3 + r() * 1.3;
  const roofH = 2 + r() * 0.8;
  const depth = 5;
  const hwRoof = hw + 0.45;
  const front = depth / 2 + 0.02;
  const roofFront = (depth + 0.7) / 2;

  const wallColors = [0xc8a070, 0x8fb0d8, 0xd88a8a, 0xa8c890, 0xe8d8b0, 0xb898d0, 0xf0f0f0, 0x90d0c8];
  const roofColors = [0x9e2835, 0x265c42, 0x3a4596, 0x5c3a1e, 0x4a4a5a];
  const seed = Math.floor(r() * 1e6);
  const wallTex = grinch
    ? sidingTex(0x4a6a2a, seed)
    : theme === "gingerbread"
      ? sidingTex(0xa0602a, seed)
      : r() < 0.35
        ? brickTex([0xb05a40, 0x9a6a50, 0xc07850][seed % 3], seed)
        : sidingTex(wallColors[Math.floor(r() * wallColors.length)], seed);
  const walls = new THREE.Mesh(tileBoxUV(new THREE.BoxGeometry(hw * 2, wallH, depth), hw * 2, wallH, depth, 2), ps1Mat({ map: wallTex }));
  walls.position.y = wallH / 2;
  group.add(walls);

  const shape = new THREE.Shape([new THREE.Vector2(-hwRoof, 0), new THREE.Vector2(hwRoof, 0), new THREE.Vector2(0, roofH)]);
  const roofGeo = new THREE.ExtrudeGeometry(shape, { depth: depth + 0.7, bevelEnabled: false });
  roofGeo.translate(0, 0, -(depth + 0.7) / 2);
  scaleUV(roofGeo, 1 / 1.6);
  const roofColor = grinch ? 0x2a2a22 : theme === "gingerbread" ? 0x7a4a20 : roofColors[Math.floor(r() * roofColors.length)];
  const roof = new THREE.Mesh(roofGeo, ps1Mat({ map: shingleTex(roofColor, seed + 1) }));
  roof.position.y = wallH;
  if (grinch) roof.rotation.z = 0.04;
  group.add(roof);
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.25, depth + 0.8), kit.mat(theme === "gingerbread" ? 0xffffff : 0xf4f8ff));
  ridge.position.set(0, wallH + roofH - 0.05, 0);
  ridge.rotation.z = Math.PI / 4;
  group.add(ridge);

  // chimney on the drop plane (z = 0)
  const side = r() < 0.5 ? -1 : 1;
  const chimneyX = side * (0.7 + r() * (hw - 1.5));
  const chimneyTop = wallH + roofH + 0.6 + r() * 0.6;
  const roofAt = (x: number) => wallH + roofH * (1 - Math.abs(x) / hwRoof);
  const base = roofAt(Math.abs(chimneyX) + 0.6) - 0.3;
  const ch = chimneyTop - base;
  const chimney = new THREE.Mesh(tileBoxUV(new THREE.BoxGeometry(1.3, ch, 1.3), 1.3, ch, 1.3, 1.2), ps1Mat({ map: brickTex(grinch ? 0x5a5a4a : 0xa03a2a, seed + 2) }));
  chimney.position.set(chimneyX, base + ch / 2, 0);
  group.add(chimney);
  kit.box(1.55, 0.22, 1.55, kit.mat(grinch ? 0x8a9a80 : 0xeef2ff), chimneyX, chimneyTop + 0.02, 0, group);
  kit.box(1.0, 0.05, 1.0, kit.mat(grinch ? 0x103008 : 0x401808, 1), chimneyX, chimneyTop + 0.14, 0, group);

  const doorX = -chimneyX * 0.15;
  const door = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 1.8), ps1Mat({ map: doorTex(grinch ? 0x2a3a1a : [0x7a2020, 0x204a7a, 0x2a5a2a, 0x5a3a7a][Math.floor(r() * 4)]) }));
  // the door hangs on a hinge so the Grinch house's door can swing open
  const doorPivot = new THREE.Group();
  doorPivot.position.set(doorX - 0.475, 0, front + 0.01);
  door.position.set(0.475, 0.9, 0);
  doorPivot.add(door);
  group.add(doorPivot);
  const grump = grinch ? buildGrump(kit, doorX, front, door, doorPivot, group) : undefined;
  const winMat = ps1Mat({ map: windowTex(), emissive: 1 });
  const eyesMat = ps1Mat({ map: eyesWindowTex(), emissive: 1 });
  for (const wx of [-hw * 0.6, hw * 0.6]) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95), grinch ? (wx > 0 ? eyesMat : kit.mat(0x101808)) : winMat);
    w.position.set(wx, wallH * 0.58, front);
    group.add(w);
  }

  const c: Ctx = { kit, g: group, r, hw, hwRoof, wallH, roofH, depth, front, roofFront, doorX, bulbs: [], anim: [], lights };
  decorate(c, theme);

  // name sign (hidden until delivery)
  const sign = new THREE.Group();
  sign.position.set(SPACING_SIGN_X(hw), 0, front + 2.6);
  const postMat = kit.mat(0x5c3a1e);
  kit.box(0.18, 1.5, 0.18, postMat, -0.9, 0.75, 0, sign);
  kit.box(0.18, 1.5, 0.18, postMat, 0.9, 0.75, 0, sign);
  const { ctx, tex } = makeSign();
  drawSign(ctx, "???", kit.font, false);
  const board = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.84), ps1Mat({ map: tex, side: THREE.DoubleSide }));
  board.position.set(0, 1.45, 0.11);
  sign.add(board);
  group.add(sign);

  // trees behind
  for (let t = 0; t < 2; t++) {
    const tx = 4.5 + (t ? -10 : 0) + r() * 1.5;
    const tz = -4 - r() * 5;
    const th = 3.5 + r() * 2.5;
    kit.cone(1.3 + r() * 0.5, th, kit.mat(grinch ? 0x5a4a2a : 0x2a6a40), tx, th / 2 + 0.6, tz, group);
    kit.box(0.4, 0.8, 0.4, kit.mat(0x5c3a1e), tx, 0.4, tz, group);
    if (!grinch) kit.cone(0.55, th * 0.35, kit.mat(0xf4f8ff), tx, th + 0.6 - th * 0.17, tz, group);
  }

  const smoke: THREE.Mesh[] = [];
  for (let p = 0; p < 4; p++) {
    const m = new THREE.Mesh(kit.boxGeo(0.5, 0.5, 0.5), grinch ? grinchSmoke : smokeMat);
    group.add(m);
    smoke.push(m);
  }

  group.visible = false;
  return {
    group, index, theme, k: -999, hw, hwRoof, wallH, roofH, chimneyX, chimneyTop,
    sign, signBoard: board, signCtx: ctx, signTex: tex, bulbs: c.bulbs, smoke, anim: c.anim, grump,
  };
}

/** Pick a distinct theme + light style per house; exactly one Grinch house. */
export function planNeighborhood(count: number, r: () => number): { theme: Theme; lights: LightStyle }[] {
  const shuffle = <T,>(a: T[]) => {
    const o = [...a];
    for (let i = o.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [o[i], o[j]] = [o[j], o[i]];
    }
    return o;
  };
  const themes = shuffle([...THEMES]);
  const lights = shuffle(LIGHT_STYLES);
  const grinchAt = count >= 2 ? Math.floor(r() * count) : -1;
  const out: { theme: Theme; lights: LightStyle }[] = [];
  let ti = 0;
  for (let i = 0; i < count; i++) {
    if (i === grinchAt) out.push({ theme: "grinch", lights: lights[0] });
    else out.push({ theme: themes[ti++ % themes.length], lights: lights[i % lights.length] });
  }
  return out;
}

// ------------------------------------------------------------------ the grump
/** A scrawny, fuzzy green grump in a tatty robe. Hidden until he storms out. */
function buildGrump(kit: Kit, doorX: number, front: number, door: THREE.Mesh, doorPivot: THREE.Group, house: THREE.Group): Grump {
  const fur = kit.mat(0x6a9a2a);
  const furDark = kit.mat(0x4a7a1a);
  const robe = kit.mat(0x5a3a5a);
  const robeTrim = kit.mat(0x8a6a8a);
  const black = kit.mat(0x101010);
  const yellow = kit.mat(0xf4e040, 0.9);
  const red = kit.mat(0xb02020);

  const body = new THREE.Group();
  // legs + floppy slippers
  kit.box(0.16, 0.7, 0.16, fur, -0.16, 0.35, 0, body);
  kit.box(0.16, 0.7, 0.16, fur, 0.16, 0.35, 0, body);
  kit.box(0.28, 0.14, 0.42, robeTrim, -0.18, 0.07, 0.08, body);
  kit.box(0.28, 0.14, 0.42, robeTrim, 0.18, 0.07, 0.08, body);
  // pot belly in a robe
  kit.box(0.78, 0.85, 0.52, robe, 0, 1.12, 0, body);
  kit.box(0.5, 0.55, 0.1, fur, 0, 1.12, 0.27, body); // furry belly peeking out
  kit.box(0.82, 0.1, 0.56, robeTrim, 0, 0.92, 0, body); // belt
  // head
  const head = new THREE.Group();
  head.position.set(0, 1.85, 0);
  body.add(head);
  kit.box(0.62, 0.6, 0.55, fur, 0, 0, 0, head);
  kit.box(0.66, 0.16, 0.58, furDark, 0, 0.32, 0, head); // shaggy brow ridge
  kit.cone(0.12, 0.35, furDark, -0.36, 0.25, 0, head, 4).rotation.z = 0.9; // pointy ears
  kit.cone(0.12, 0.35, furDark, 0.36, 0.25, 0, head, 4).rotation.z = -0.9;
  kit.box(0.14, 0.1, 0.05, yellow, -0.14, 0.08, 0.28, head); // glaring eyes
  kit.box(0.14, 0.1, 0.05, yellow, 0.14, 0.08, 0.28, head);
  kit.box(0.05, 0.08, 0.06, red, -0.14, 0.08, 0.3, head);
  kit.box(0.05, 0.08, 0.06, red, 0.14, 0.08, 0.3, head);
  kit.box(0.2, 0.05, 0.06, black, -0.14, 0.18, 0.29, head).rotation.z = -0.45; // angry brows
  kit.box(0.2, 0.05, 0.06, black, 0.14, 0.18, 0.29, head).rotation.z = 0.45;
  kit.box(0.34, 0.08, 0.06, black, 0, -0.16, 0.28, head); // yelling mouth
  kit.box(0.24, 0.1, 0.06, red, 0, -0.2, 0.28, head);
  // arms pivot at the shoulder
  const arm = (side: number) => {
    const a = new THREE.Group();
    a.position.set(side * 0.47, 1.45, 0);
    kit.box(0.17, 0.62, 0.17, robe, 0, -0.28, 0, a);
    kit.box(0.14, 0.22, 0.14, fur, 0, -0.66, 0, a);
    kit.ball(0.13, furDark, 0, -0.8, 0, a); // fist
    body.add(a);
    return a;
  };
  const fistArm = arm(1);
  const otherArm = arm(-1);

  body.position.set(doorX, 0, front - 0.6);
  body.visible = false;
  house.add(body);

  // speech bubble
  const cv = document.createElement("canvas");
  cv.width = 192;
  cv.height = 96;
  const bubbleCtx = cv.getContext("2d")!;
  const bubbleTex = new THREE.CanvasTexture(cv);
  bubbleTex.magFilter = THREE.NearestFilter;
  bubbleTex.minFilter = THREE.NearestFilter;
  const bubble = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.2), ps1Mat({ map: bubbleTex, emissive: 1, side: THREE.DoubleSide }));
  bubble.position.set(doorX + 1.2, 3.3, front + 1.2);
  bubble.visible = false;
  house.add(bubble);

  return { body, fistArm, otherArm, head, door, doorPivot, bubble, bubbleCtx, bubbleTex, doorX, front };
}

export function drawBubble(g: Grump, text: string, font: string) {
  const c = g.bubbleCtx;
  const W = c.canvas.width;
  const H = c.canvas.height;
  c.clearRect(0, 0, W, H);
  c.fillStyle = "#000";
  c.fillRect(4, 4, W - 8, H - 26);
  c.fillRect(22, H - 26, 22, 14);
  c.fillStyle = "#fff";
  c.fillRect(8, 8, W - 16, H - 34);
  c.fillRect(26, H - 28, 14, 12);
  c.fillRect(20, H - 18, 8, 6);
  c.fillStyle = "#c01818";
  c.textAlign = "center";
  c.textBaseline = "middle";
  const lines = text.split("\n");
  const size = lines.length > 1 ? 15 : 19;
  c.font = `${size}px ${font}`;
  lines.forEach((l, i) => c.fillText(l, W / 2, 8 + (H - 34) / 2 + (i - (lines.length - 1) / 2) * (size + 6)));
  g.bubbleTex.needsUpdate = true;
}
