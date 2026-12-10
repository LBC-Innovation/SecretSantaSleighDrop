// Things in the sky Santa has to dodge.
import * as THREE from "three";
import { ps1Mat } from "./ps1";
import { stripeTex, textTex } from "./textures";
import type { Kit } from "./houses";

export type Kind = "balloon" | "plane" | "cloud";
/** Axis-aligned hit boxes relative to the obstacle position (half sizes). */
type HitBox = { dx: number; dy: number; hx: number; hy: number };

export type Obstacle = {
  kind: Kind;
  obj: THREE.Group;
  x: number;
  y: number;
  baseY: number;
  vx: number;
  phase: number;
  boxes: HitBox[];
  update: (t: number, dt: number) => void;
};

const BANNERS = ["HO HO HO", "NICE LIST ONLY", "HAPPY HOLIDAYS", "COOKIES AHEAD", "BEEP BEEP"];

export function makeObstacle(kind: Kind, kit: Kit, x: number, y: number, r: () => number): Obstacle {
  const obj = new THREE.Group();
  const o: Obstacle = { kind, obj, x, y, baseY: y, vx: 0, phase: r() * 6, boxes: [], update: () => {} };

  if (kind === "balloon") {
    const palettes: [string, string][] = [["#e43b44", "#feae34"], ["#3e8948", "#f4f4f4"], ["#3a6fd8", "#feae34"], ["#b04fd0", "#8bd3f7"]];
    const [a, b] = palettes[Math.floor(r() * palettes.length)];
    const env = new THREE.Mesh(new THREE.SphereGeometry(1.5, 8, 6), ps1Mat({ map: stripeTex(a, b, false) }));
    env.scale.y = 1.2;
    env.position.y = 1.4;
    obj.add(env);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.7, 0.8, 8), ps1Mat({ map: stripeTex(a, b, false) }));
    tip.rotation.x = Math.PI;
    tip.position.y = -0.1;
    obj.add(tip);
    const rope = kit.mat(0x5c3a1e);
    for (const [dx, dz] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) kit.box(0.04, 0.7, 0.04, rope, dx, -0.65, dz, obj);
    kit.box(0.75, 0.55, 0.75, kit.mat(0x8a5a2a), 0, -1.2, 0, obj);
    const flame = kit.box(0.25, 0.35, 0.25, kit.mat(0xffa020, 1), 0, -0.5, 0, obj);
    o.boxes = [{ dx: 0, dy: 1.35, hx: 1.25, hy: 1.5 }, { dx: 0, dy: -0.95, hx: 0.38, hy: 0.4 }];
    o.update = (t) => {
      o.y = o.baseY + Math.sin(t * 1.1 + o.phase) * 1.4;
      flame.visible = Math.sin(t * 3 + o.phase) > -0.3;
    };
  }

  if (kind === "plane") {
    const body = kit.mat(0xe8e8f0);
    kit.box(3.0, 0.55, 0.55, body, 0, 0, 0, obj);
    kit.box(0.5, 0.42, 0.5, kit.mat(0x3a6fd8, 0.3), -1.1, 0.15, 0, obj); // cockpit (faces -x)
    kit.box(0.9, 0.08, 4.0, kit.mat(0xd8303a), -0.2, 0, 0, obj);
    kit.box(0.5, 0.75, 0.08, kit.mat(0xd8303a), 1.3, 0.45, 0, obj);
    kit.box(0.4, 0.06, 1.4, kit.mat(0xd8303a), 1.3, 0.1, 0, obj);
    const prop = kit.box(0.06, 1.1, 0.14, kit.mat(0x303030), -1.55, 0, 0, obj);
    const red = kit.box(0.14, 0.14, 0.14, kit.mat(0xff2020, 1), -0.2, 0.05, 2.0, obj);
    const green = kit.box(0.14, 0.14, 0.14, kit.mat(0x20ff40, 1), -0.2, 0.05, -2.0, obj);
    const text = BANNERS[Math.floor(r() * BANNERS.length)];
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.8), ps1Mat({ map: textTex(text, kit.font, "#f8f0dc", "#e43b44", 160, 40), side: THREE.DoubleSide }));
    banner.position.set(4.1, 0, 0);
    obj.add(banner);
    kit.box(0.9, 0.03, 0.03, kit.mat(0x303030), 1.95, 0, 0, obj);
    o.vx = -3.2;
    o.boxes = [{ dx: 0, dy: 0, hx: 1.6, hy: 0.4 }, { dx: 4.1, dy: 0, hx: 1.6, hy: 0.38 }];
    o.update = (t) => {
      prop.rotation.x = t * 40;
      const on = Math.sin(t * 8) > 0;
      red.visible = on;
      green.visible = !on;
      banner.rotation.x = Math.sin(t * 6 + o.phase) * 0.25;
      o.y = o.baseY + Math.sin(t * 1.4 + o.phase) * 0.3;
    };
  }

  if (kind === "cloud") {
    const grey = kit.mat(0x4a5068);
    const dark = kit.mat(0x343a50);
    const puffs = [[0, 0, 1.6, 1.1], [-1.3, -0.2, 1.1, 0.8], [1.3, -0.15, 1.2, 0.85], [-0.6, 0.6, 1.0, 0.7], [0.7, 0.55, 1.0, 0.7]];
    puffs.forEach(([px, py, w, h], i) => kit.box(w * 1.4, h * 1.3, 1.6, i % 2 ? dark : grey, px, py, 0, obj));
    const bolt = new THREE.Group();
    const yellow = kit.mat(0xfff060, 1);
    kit.box(0.18, 0.8, 0.18, yellow, 0, -1.3, 0.3, bolt).rotation.z = 0.35;
    kit.box(0.18, 0.8, 0.18, yellow, 0.2, -1.95, 0.3, bolt).rotation.z = -0.35;
    obj.add(bolt);
    const flash = kit.mat(0xb8c0ff, 1);
    const body = obj.children.filter((c) => c !== bolt) as THREE.Mesh[];
    o.boxes = [{ dx: 0, dy: 0.1, hx: 2.1, hy: 0.95 }];
    o.update = (t) => {
      const strike = Math.sin(t * 2.2 + o.phase) > 0.93;
      bolt.visible = strike;
      body.forEach((m, i) => (m.material = strike ? flash : i % 2 ? dark : grey));
      o.y = o.baseY + Math.sin(t * 0.6 + o.phase) * 0.3;
    };
  }

  obj.position.set(x, y, 0);
  return o;
}

/** Does a circle (sleigh part) overlap any of the obstacle's boxes? */
export function hits(o: Obstacle, cx: number, cy: number, rad: number) {
  for (const b of o.boxes) {
    const bx = o.x + b.dx;
    const by = o.y + b.dy;
    const nx = Math.max(bx - b.hx, Math.min(cx, bx + b.hx));
    const ny = Math.max(by - b.hy, Math.min(cy, by + b.hy));
    if ((cx - nx) ** 2 + (cy - ny) ** 2 < rad * rad) return true;
  }
  return false;
}
