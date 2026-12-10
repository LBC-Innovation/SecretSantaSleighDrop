// Tiny procedural pixel-art textures drawn on canvases.
import * as THREE from "three";

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  return { c, ctx };
}

export function toTex(c: HTMLCanvasElement, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function shade(hex: number, amt: number) {
  const r = Math.max(0, Math.min(255, ((hex >> 16) & 255) + amt));
  const g = Math.max(0, Math.min(255, ((hex >> 8) & 255) + amt));
  const b = Math.max(0, Math.min(255, (hex & 255) + amt));
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

export function brickTex(base: number, seed = 1) {
  const r = rng(seed);
  const { c, ctx } = canvas(32, 32);
  ctx.fillStyle = "#7d7468";
  ctx.fillRect(0, 0, 32, 32);
  for (let row = 0; row < 8; row++) {
    const off = row % 2 ? 4 : 0;
    for (let col = -1; col < 4; col++) {
      ctx.fillStyle = shade(base, (r() - 0.5) * 40);
      ctx.fillRect(col * 8 + off, row * 4, 7, 3);
    }
  }
  return toTex(c);
}

export function sidingTex(base: number, seed = 2) {
  const r = rng(seed);
  const { c, ctx } = canvas(32, 32);
  for (let row = 0; row < 8; row++) {
    ctx.fillStyle = shade(base, (r() - 0.5) * 18);
    ctx.fillRect(0, row * 4, 32, 4);
    ctx.fillStyle = shade(base, -45);
    ctx.fillRect(0, row * 4 + 3, 32, 1);
    if (r() < 0.6) {
      ctx.fillStyle = shade(base, -25);
      ctx.fillRect((r() * 32) | 0, row * 4, 1, 3);
    }
  }
  return toTex(c);
}

export function shingleTex(base: number, seed = 3) {
  const r = rng(seed);
  const { c, ctx } = canvas(32, 32);
  for (let row = 0; row < 8; row++) {
    const off = row % 2 ? 3 : 0;
    for (let col = -1; col < 6; col++) {
      ctx.fillStyle = shade(base, (r() - 0.5) * 30);
      ctx.fillRect(col * 6 + off, row * 4, 6, 4);
      ctx.fillStyle = shade(base, -40);
      ctx.fillRect(col * 6 + off, row * 4 + 3, 6, 1);
      ctx.fillRect(col * 6 + off + 5, row * 4, 1, 4);
    }
  }
  // snow dusting
  for (let i = 0; i < 28; i++) {
    ctx.fillStyle = r() < 0.5 ? "#ffffff" : "#d8e4ff";
    ctx.fillRect((r() * 32) | 0, (r() * 32) | 0, 1 + ((r() * 2) | 0), 1);
  }
  return toTex(c);
}

export function snowTex(seed = 4) {
  const r = rng(seed);
  const { c, ctx } = canvas(32, 32);
  ctx.fillStyle = "#e6eeff";
  ctx.fillRect(0, 0, 32, 32);
  for (let i = 0; i < 120; i++) {
    ctx.fillStyle = r() < 0.6 ? "#c9d6f5" : "#ffffff";
    ctx.fillRect((r() * 32) | 0, (r() * 32) | 0, 1 + ((r() * 2) | 0), 1);
  }
  return toTex(c);
}

export function presentTex(base: number) {
  const { c, ctx } = canvas(16, 16);
  ctx.fillStyle = shade(base, 0);
  ctx.fillRect(0, 0, 16, 16);
  ctx.fillStyle = shade(base, -35);
  for (let i = 0; i < 16; i += 4) ctx.fillRect(i, (i * 3) % 16, 2, 2);
  ctx.fillStyle = "#feae34";
  ctx.fillRect(7, 0, 3, 16);
  ctx.fillRect(0, 7, 16, 3);
  ctx.fillStyle = "#fff3a0";
  ctx.fillRect(7, 0, 1, 16);
  ctx.fillRect(0, 7, 16, 1);
  return toTex(c, false);
}

export function windowTex() {
  const { c, ctx } = canvas(16, 16);
  ctx.fillStyle = "#3a2410";
  ctx.fillRect(0, 0, 16, 16);
  ctx.fillStyle = "#ffd36b";
  ctx.fillRect(2, 2, 12, 12);
  ctx.fillStyle = "#ffeeb0";
  ctx.fillRect(3, 3, 4, 4);
  ctx.fillStyle = "#3a2410";
  ctx.fillRect(7, 2, 2, 12);
  ctx.fillRect(2, 7, 12, 2);
  return toTex(c, false);
}

export function doorTex(base: number) {
  const { c, ctx } = canvas(16, 32);
  ctx.fillStyle = shade(base, 0);
  ctx.fillRect(0, 0, 16, 32);
  ctx.fillStyle = shade(base, -40);
  ctx.fillRect(0, 0, 16, 2);
  ctx.fillRect(0, 0, 2, 32);
  ctx.fillRect(14, 0, 2, 32);
  ctx.fillRect(4, 5, 8, 9);
  ctx.fillRect(4, 18, 8, 9);
  ctx.fillStyle = shade(base, 20);
  ctx.fillRect(5, 6, 6, 7);
  ctx.fillRect(5, 19, 6, 7);
  ctx.fillStyle = "#feae34";
  ctx.fillRect(11, 16, 2, 2);
  // wreath
  ctx.fillStyle = "#2f7a3a";
  ctx.fillRect(5, 3, 6, 1);
  ctx.fillRect(4, 4, 1, 5);
  ctx.fillRect(11, 4, 1, 5);
  ctx.fillRect(5, 9, 6, 1);
  ctx.fillStyle = "#e43b44";
  ctx.fillRect(7, 9, 2, 2);
  return toTex(c, false);
}

/** Wooden yard sign. Text is drawn later via drawSign. */
export function makeSign() {
  const { c, ctx } = canvas(160, 48);
  const tex = toTex(c, false);
  return { canvas: c, ctx, tex };
}

export function drawSign(ctx: CanvasRenderingContext2D, text: string, font: string, revealed: boolean) {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  ctx.fillStyle = revealed ? "#f8f0dc" : "#8a5a32";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = revealed ? "#e43b44" : "#5c3a1e";
  ctx.fillRect(0, 0, W, 4);
  ctx.fillRect(0, H - 4, W, 4);
  ctx.fillRect(0, 0, 4, H);
  ctx.fillRect(W - 4, 0, 4, H);
  if (!revealed) {
    ctx.fillStyle = "#6e4526";
    for (let y = 10; y < H - 4; y += 8) ctx.fillRect(4, y, W - 8, 1);
    // snow on top
    ctx.fillStyle = "#ffffff";
    for (let x = 0; x < W; x += 6) ctx.fillRect(x, 0, 5, 3 + ((x * 7) % 4));
  }
  ctx.fillStyle = revealed ? "#265c42" : "#f4f4f4";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const maxW = W - 16;
  const sizes = [16, 14, 12, 10, 8];
  for (const s of sizes) {
    ctx.font = `${s}px ${font}`;
    if (ctx.measureText(text).width <= maxW) {
      ctx.fillText(text, W / 2, H / 2 + 1);
      return;
    }
  }
  // two lines
  const words = text.split(" ");
  const mid = Math.ceil(words.length / 2);
  const lines = words.length > 1 ? [words.slice(0, mid).join(" "), words.slice(mid).join(" ")] : [text.slice(0, 12), text.slice(12)];
  for (const s of [10, 8, 6]) {
    ctx.font = `${s}px ${font}`;
    if (lines.every((l) => ctx.measureText(l).width <= maxW) || s === 6) {
      ctx.fillText(lines[0], W / 2, H / 2 - s * 0.7);
      ctx.fillText(lines[1], W / 2, H / 2 + s * 0.8);
      return;
    }
  }
}

export function stripeTex(a: string, b: string, diagonal = true, size = 16) {
  const { c, ctx } = canvas(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const v = diagonal ? Math.floor((x + y) / 4) : Math.floor(x / 4);
      ctx.fillStyle = v % 2 ? a : b;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return toTex(c);
}

/** Small painted plank with text (e.g. "BAH HUMBUG"). */
export function textTex(text: string, font: string, bg: string, fg: string, w = 128, h = 32) {
  const { c, ctx } = canvas(w, h);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "rgba(0,0,0,.35)";
  ctx.fillRect(0, h - 3, w, 3);
  ctx.fillStyle = fg;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const s of [12, 10, 8, 6]) {
    ctx.font = `${s}px ${font}`;
    if (ctx.measureText(text).width <= w - 8) break;
  }
  ctx.fillText(text, w / 2, h / 2 + 1);
  return toTex(c, false);
}

/** Window with glowing eyes peeking out. */
export function eyesWindowTex() {
  const { c, ctx } = canvas(16, 16);
  ctx.fillStyle = "#2a2a10";
  ctx.fillRect(0, 0, 16, 16);
  ctx.fillStyle = "#0e1608";
  ctx.fillRect(2, 2, 12, 12);
  ctx.fillStyle = "#e8ff40";
  ctx.fillRect(4, 7, 3, 2);
  ctx.fillRect(9, 7, 3, 2);
  ctx.fillStyle = "#000";
  ctx.fillRect(5, 7, 1, 2);
  ctx.fillRect(10, 7, 1, 2);
  ctx.fillStyle = "#e8ff40";
  ctx.fillRect(3, 5, 4, 1);
  ctx.fillRect(9, 5, 4, 1);
  return toTex(c, false);
}
