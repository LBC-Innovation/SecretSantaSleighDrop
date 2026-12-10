// SLEIGH DROP: steer Santa over a decorated neighborhood, dodge obstacles, and
// drop a present down the chimney of your favorite house.
// Each house hides a name; the server decides which, and only reveals it on delivery.
import * as THREE from "three";
import { makePost, ps1Mat, shared, scaleUV } from "./ps1";
import { presentTex, rng, snowTex, drawSign } from "./textures";
import { buildHouse, Kit, planNeighborhood, type House, drawBubble } from "./houses";
import { hits, makeObstacle, type Kind, type Obstacle } from "./obstacles";
import { sfx } from "./sfx";

export type GameOptions = {
  /** Number of houses on the route (one per player). */
  houseCount: number;
  /** CSS font-family for sign text. */
  font: string;
  /** Called when a present goes down a chimney with that house's index. Resolves to the giftee's name. */
  onDelivered: (house: number) => Promise<string>;
  /** Replay just for fun: nothing is drawn, the sign shows a cheer instead of a name. */
  forFun?: boolean;
  /** Called after the reveal animation finishes. */
  onFinished: () => void;
  onError: (message: string) => void;
};

const SPACING = 10;
const FIRST_HOUSE = 2;
const WINDOW = 8;
const ALT_MIN = 9.6;
const ALT_MAX = 16;
const ALT_START = 11.5;
const CLIMB = 7;
const SPEED = 6.2;
const GRAVITY = -17;
const DROP_COOLDOWN = 0.5;
const TURBO_TIME = 5;
const TURBO_SPEED = SPEED * 2.4;
const LOW_H = 232;
// Sleigh hit circles, relative to the sleigh position: [dx, dy, radius]
const SLEIGH_PARTS: [number, number, number][] = [[-0.2, 0.9, 0.95], [0.4, 1.9, 0.6], [3.7, 1.5, 0.55], [5.8, 1.5, 0.55]];

type Present = { mesh: THREE.Mesh; vx: number; vy: number; spin: number; state: "falling" | "bouncing" | "chimney"; t: number };
type Particle = { mesh: THREE.Mesh; vx: number; vy: number; vz: number; life: number; max: number };

export class SleighGame {
  private renderer: THREE.WebGLRenderer;
  private target: THREE.WebGLRenderTarget;
  private post: ReturnType<typeof makePost>;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.5, 200);
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private clock = new THREE.Clock();
  private raf = 0;
  private ro: ResizeObserver;
  private hud: HTMLDivElement;
  private msgEl: HTMLDivElement;
  private statEl: HTMLDivElement;
  private hintEl: HTMLDivElement;
  private muteBtn: HTMLButtonElement;
  private kit: Kit;

  private sleigh = new THREE.Group();
  private reindeerLegs: THREE.Mesh[] = [];
  private houses: House[] = [];
  private houseCount: number;
  private presents: Present[] = [];
  private lastDrop = -10;
  private presentMats: THREE.ShaderMaterial[] = [];
  private presentGeo = new THREE.BoxGeometry(0.75, 0.75, 0.75);
  private particles: Particle[] = [];
  private particleGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
  private particleMats: THREE.ShaderMaterial[] = [];
  private smokeMat = ps1Mat({ color: 0xb8bcd8, emissive: 0.5 });
  private grinchSmoke = ps1Mat({ color: 0x70d040, emissive: 0.6 });
  private assistDots: THREE.Mesh[] = [];
  private obstacles: Obstacle[] = [];
  private spawnedGaps = new Set<number>();
  private runSeed = Math.floor(Math.random() * 1e9);
  private snow!: THREE.Points;
  private snowVel!: Float32Array;
  private bg = new THREE.Group();
  private ground!: THREE.Mesh;

  private sx = 0;
  private alt = ALT_START;
  private climb = 0;
  private up = false;
  private down = false;
  private speed = 0;
  private titleEl!: HTMLDivElement;
  private time = 0;
  private misses = 0;
  private drops = 0;
  private crashes = 0;
  private turboT = 0;
  private trailT = 0;
  private baseFov = 52;
  private bells: { obj: THREE.Group; x: number; y: number; phase: number }[] = [];
  private lastBellGap = 0;
  private turboEl!: HTMLDivElement;
  private shieldT = 0;
  private crashT = 0;
  private state: "title" | "flying" | "crashed" | "delivering" | "reveal" | "done" = "title";
  private delivered: House | null = null;
  private deliverT = 0;
  private gifteeName: string | null = null;
  private flipT = -1;
  private blinkT = 0;
  private bulbPhase = 0;
  private disposed = false;
  private msgTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private container: HTMLElement, private opts: GameOptions) {
    this.kit = new Kit(opts.font);
    this.houseCount = Math.max(1, opts.houseCount);
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(1);
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    const cv = this.renderer.domElement;
    cv.style.cssText = "width:100%;height:100%;display:block;image-rendering:pixelated;touch-action:none;";
    container.appendChild(cv);

    this.target = new THREE.WebGLRenderTarget(320, LOW_H, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true });
    this.post = makePost(this.target);
    this.scene.background = shared.uFogColor.value;

    // ---- HUD ----
    this.hud = document.createElement("div");
    this.hud.className = "hud";
    this.hud.innerHTML = `
      <div class="hud-top"><div class="hud-stat"></div><button class="hud-mute" type="button"></button></div>
      <div class="hud-msg"></div>
      <div class="hud-turbo"></div>
      ${opts.forFun ? '<div class="hud-fun">★ JUST FOR FUN ★</div>' : ""}
      <div class="hud-hint blink">▲▼ OR W/S TO FLY · SPACE OR TAP TO DROP</div>
      <div class="hud-pad">
        <button type="button" class="hud-btn" data-dir="up" aria-label="Fly up">▲</button>
        <button type="button" class="hud-btn" data-dir="down" aria-label="Fly down">▼</button>
      </div>
      <button type="button" class="hud-btn hud-drop" aria-label="Drop present">DROP</button>
      ${titleCard(opts.forFun ?? false, window.matchMedia("(pointer: coarse)").matches)}`;
    container.appendChild(this.hud);
    this.statEl = this.hud.querySelector(".hud-stat")!;
    this.msgEl = this.hud.querySelector(".hud-msg")!;
    this.hintEl = this.hud.querySelector(".hud-hint")!;
    this.turboEl = this.hud.querySelector(".hud-turbo")!;
    this.titleEl = this.hud.querySelector(".hud-title")!;
    this.hud.classList.add("is-title");
    this.titleEl.querySelector(".title-start")!.addEventListener("click", () => this.begin());
    if (window.matchMedia("(pointer: coarse)").matches) this.hintEl.textContent = "HOLD ▲▼ TO FLY · TAP DROP";
    this.muteBtn = this.hud.querySelector(".hud-mute")!;
    this.updateMuteBtn();
    this.muteBtn.addEventListener("click", () => {
      sfx.setMuted(!sfx.isMuted());
      this.updateMuteBtn();
    });
    this.hud.querySelectorAll<HTMLButtonElement>("[data-dir]").forEach((b) => {
      const dir = b.dataset.dir;
      const set = (v: boolean) => (dir === "up" ? (this.up = v) : (this.down = v));
      b.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        sfx.unlock();
        set(true);
      });
      for (const ev of ["pointerup", "pointerleave", "pointercancel"]) b.addEventListener(ev, () => set(false));
    });
    this.hud.querySelector(".hud-drop")!.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      this.drop();
    });
    this.updateStat();

    this.buildWorld();
    this.resize();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(container);

    cv.addEventListener("pointerdown", this.onPointer);
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);

    this.clock.start();
    this.loop();
    if (process.env.NODE_ENV !== "production") (window as unknown as { __sleigh?: SleighGame }).__sleigh = this;
  }

  // ------------------------------------------------------------------ setup
  private buildWorld() {
    const s = this.scene;
    const g = scaleUV(new THREE.PlaneGeometry(200, 70, 40, 14), 200 / 4, 70 / 4);
    g.rotateX(-Math.PI / 2);
    this.ground = new THREE.Mesh(g, ps1Mat({ map: snowTex(), color: 0xdde6ff }));
    this.ground.position.set(0, 0, -8);
    s.add(this.ground);

    s.add(this.bg);
    const mtnMat = ps1Mat({ color: 0x7884c8 });
    const capMat = ps1Mat({ color: 0xeef2ff });
    const r = rng(99);
    for (let i = 0; i < 9; i++) {
      const h = 14 + r() * 14;
      const rad = 14 + r() * 10;
      const m = new THREE.Mesh(new THREE.ConeGeometry(rad, h, 5), mtnMat);
      m.position.set(-90 + i * 24 + r() * 8, h / 2 - 1, -62 - r() * 12);
      m.rotation.y = r() * Math.PI;
      const cap = new THREE.Mesh(new THREE.ConeGeometry(rad * 0.32, h * 0.32, 5), capMat);
      cap.position.y = h * 0.34;
      m.add(cap);
      this.bg.add(m);
    }
    const moon = new THREE.Mesh(new THREE.CircleGeometry(4.5, 10), ps1Mat({ color: 0xfff4c8, emissive: 1 }));
    moon.position.set(28, 34, -85);
    this.bg.add(moon);
    const starGeo = new THREE.BufferGeometry();
    const sp: number[] = [];
    for (let i = 0; i < 260; i++) sp.push(-140 + r() * 280, 14 + r() * 60, -95);
    starGeo.setAttribute("position", new THREE.Float32BufferAttribute(sp, 3));
    this.bg.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 1, sizeAttenuation: false })));

    const n = 500;
    const pos = new Float32Array(n * 3);
    this.snowVel = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = -30 + Math.random() * 70;
      pos[i * 3 + 1] = Math.random() * 28;
      pos[i * 3 + 2] = -20 + Math.random() * 32;
      this.snowVel[i] = 1.5 + Math.random() * 2;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false }));
    s.add(this.snow);

    this.buildSleigh();

    // The neighborhood: one decorated house per player, repeated so the street never ends.
    const seed = Math.floor(Math.random() * 1e9);
    const plan = planNeighborhood(this.houseCount, rng(seed));
    const copies = Math.ceil(WINDOW / this.houseCount);
    for (let c = 0; c < copies; c++) {
      for (let i = 0; i < this.houseCount; i++) {
        const h = buildHouse(this.kit, i, plan[i].theme, plan[i].lights, rng(seed + 7919 * (i + 1)), this.smokeMat, this.grinchSmoke);
        s.add(h.group);
        this.houses.push(h);
      }
    }

    for (const c of [0xe43b44, 0x3e8948, 0x3a6fd8, 0xb04fd0, 0xf08a24]) this.presentMats.push(ps1Mat({ map: presentTex(c) }));
    for (const c of [0xffd040, 0xff4040, 0x40ff60, 0xffffff, 0x50a0ff, 0x8a5530]) this.particleMats.push(ps1Mat({ color: c, emissive: 1 }));

    const dotMat = ps1Mat({ color: 0xff3030, emissive: 1 });
    const dotGeo = new THREE.BoxGeometry(0.22, 0.22, 0.22);
    for (let i = 0; i < 16; i++) {
      const d = new THREE.Mesh(dotGeo, dotMat);
      d.visible = false;
      s.add(d);
      this.assistDots.push(d);
    }
  }

  private box(w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D) {
    return this.kit.box(w, h, d, mat, x, y, z, parent);
  }

  private buildSleigh() {
    const g = this.sleigh;
    const k = this.kit;
    const red = k.mat(0xd8303a);
    const gold = k.mat(0xf2b23a, 0.25);
    const white = k.mat(0xf4f4f4);
    const skin = k.mat(0xf0c0a0);
    const sack = k.mat(0x8a6a40);
    const black = k.mat(0x202020);

    this.box(2.6, 0.9, 1.4, red, 0, 0.75, 0, g);
    this.box(0.45, 1.2, 1.4, red, -1.1, 1.4, 0, g);
    this.box(0.35, 0.7, 1.4, gold, 1.35, 1.0, 0, g);
    this.box(2.7, 0.12, 1.45, gold, 0, 1.22, 0, g);
    for (const z of [-0.6, 0.6]) {
      this.box(3.3, 0.13, 0.13, gold, 0.1, 0, z, g);
      this.box(0.13, 0.4, 0.13, gold, -0.8, 0.22, z, g);
      this.box(0.13, 0.4, 0.13, gold, 0.9, 0.22, z, g);
      this.box(0.13, 0.45, 0.13, gold, 1.8, 0.2, z, g).rotation.z = -0.6;
    }
    const sk = this.box(1.0, 1.0, 1.0, sack, -0.55, 1.55, 0, g);
    sk.rotation.set(0.2, 0.3, 0.15);
    const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 0.45), ps1Mat({ map: presentTex(0x3e8948) }));
    p1.position.set(-0.75, 2.2, 0.2);
    p1.rotation.y = 0.6;
    g.add(p1);
    const p2 = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), ps1Mat({ map: presentTex(0x3a6fd8) }));
    p2.position.set(-0.3, 2.15, -0.25);
    g.add(p2);
    this.box(0.75, 0.85, 0.8, red, 0.35, 1.6, 0, g);
    this.box(0.8, 0.14, 0.85, black, 0.35, 1.35, 0, g);
    this.box(0.5, 0.5, 0.5, skin, 0.42, 2.25, 0, g);
    this.box(0.25, 0.42, 0.55, white, 0.7, 2.05, 0, g);
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.33, 0.6, 5), red);
    hat.position.set(0.38, 2.75, 0);
    hat.rotation.z = 0.35;
    g.add(hat);
    this.box(0.18, 0.18, 0.18, white, 0.22, 3.02, 0, g);
    this.box(0.6, 0.12, 0.6, white, 0.42, 2.5, 0, g);

    const fur = k.mat(0x8a5530);
    const antler = k.mat(0xd8c098);
    const nose = k.mat(0xff2020, 1);
    for (let i = 0; i < 2; i++) {
      const rd = new THREE.Group();
      rd.position.set(3.4 + i * 2.1, 0.55, 0);
      g.add(rd);
      this.box(1.3, 0.6, 0.55, fur, 0, 0.6, 0, rd);
      this.box(0.3, 0.55, 0.3, fur, 0.6, 1.05, 0, rd);
      this.box(0.5, 0.35, 0.35, fur, 0.85, 1.35, 0, rd);
      this.box(0.08, 0.45, 0.08, antler, 0.7, 1.75, 0.12, rd).rotation.z = 0.4;
      this.box(0.08, 0.45, 0.08, antler, 0.7, 1.75, -0.12, rd).rotation.z = 0.4;
      this.box(0.25, 0.08, 0.08, antler, 0.6, 1.92, 0.12, rd);
      this.box(0.25, 0.08, 0.08, antler, 0.6, 1.92, -0.12, rd);
      if (i === 1) this.box(0.16, 0.16, 0.16, nose, 1.12, 1.33, 0, rd);
      else this.box(0.12, 0.12, 0.12, black, 1.1, 1.35, 0, rd);
      for (const [lx, lz] of [[-0.45, 0.18], [-0.45, -0.18], [0.45, 0.18], [0.45, -0.18]]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.6, 0.14).translate(0, -0.25, 0), fur);
        leg.position.set(lx, 0.4, lz);
        rd.add(leg);
        this.reindeerLegs.push(leg);
      }
      this.box(i === 0 ? 2.0 : 0.8, 0.05, 0.05, gold, i === 0 ? -1.6 : -1.2, 1.0, 0.25, rd);
    }
    this.scene.add(g);
  }

  // ------------------------------------------------------------------ input
  private onPointer = (e: PointerEvent) => {
    e.preventDefault();
    if (this.state === "title") return;
    this.drop();
  };
  private onKeyDown = (e: KeyboardEvent) => {
    const c = e.code;
    if (c === "ArrowUp" || c === "KeyW") this.up = true;
    else if (c === "ArrowDown" || c === "KeyS") this.down = true;
    else if (c === "Space" || c === "Enter") {
      if (e.repeat) {
        // ignore held keys
      } else if (this.state === "title") this.begin();
      else this.drop();
    } else return;
    e.preventDefault();
    sfx.unlock();
  };
  private onKeyUp = (e: KeyboardEvent) => {
    if (e.code === "ArrowUp" || e.code === "KeyW") this.up = false;
    if (e.code === "ArrowDown" || e.code === "KeyS") this.down = false;
  };

  /** Leave the title card and take off. */
  private begin() {
    if (this.state !== "title") return;
    sfx.unlock();
    this.state = "flying";
    this.up = this.down = false;
    this.hud.classList.remove("is-title");
    this.titleEl.remove();
    sfx.startMusic();
    this.flash(`${this.houseCount} HOMES ON THE ROUTE`, 2200);
  }

  private drop() {
    sfx.unlock();
    if (this.state !== "flying" || this.time - this.lastDrop < DROP_COOLDOWN) return;
    this.lastDrop = this.time;
    this.drops++;
    this.hintEl.style.display = "none";
    const mesh = new THREE.Mesh(this.presentGeo, this.presentMats[this.drops % this.presentMats.length]);
    mesh.position.set(this.sx - 0.5, this.sleighY() + 1.6, 0);
    this.scene.add(mesh);
    this.presents.push({ mesh, vx: this.speed, vy: 0.5, spin: (Math.random() - 0.5) * 6, state: "falling", t: 0 });
    sfx.drop();
    this.updateStat();
  }

  private sleighY() {
    return this.alt + Math.sin(this.time * 2.2) * 0.2;
  }

  // ------------------------------------------------------------------ loop
  private loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(this.clock.getDelta(), 1 / 20);
    this.time += dt;
    this.update(dt);
    this.renderer.setRenderTarget(this.target);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.post.scene, this.post.camera);
  };

  private update(dt: number) {
    // ---- sleigh ----
    if (this.state === "flying") {
      const want = (this.up ? 1 : 0) - (this.down ? 1 : 0);
      this.climb += (want * CLIMB - this.climb) * Math.min(1, dt * 8);
      this.alt = Math.max(ALT_MIN, Math.min(ALT_MAX, this.alt + this.climb * dt));
      this.sleigh.rotation.z = this.climb * 0.04 + Math.cos(this.time * 2.2) * 0.03;
      this.sleigh.rotation.x = 0;
    } else if (this.state === "crashed") {
      this.crashT += dt;
      this.alt = Math.max(2, this.alt - 5 * dt);
      this.sleigh.rotation.z += dt * 9;
      this.sleigh.rotation.x += dt * 4;
      if (this.crashT > 1.9) this.restart();
    }
    if (this.state === "title") this.speed = 0;
    else if (this.state !== "flying") this.speed = Math.max(0, this.speed - 4 * dt);
    else {
      const target = this.turboT > 0 ? TURBO_SPEED : SPEED;
      this.speed += (target - this.speed) * Math.min(1, dt * (this.turboT > 0 ? 4 : 2));
    }
    this.updateTurbo(dt);
    this.sx += this.speed * dt;
    this.sleigh.position.set(this.sx, this.sleighY(), 0);
    this.shieldT = Math.max(0, this.shieldT - dt);
    this.sleigh.visible = this.shieldT <= 0 || Math.floor(this.time * 12) % 2 === 0;
    const gallop = this.time * 12;
    this.reindeerLegs.forEach((l, i) => (l.rotation.z = Math.sin(gallop + (i % 4 < 2 ? 0 : Math.PI)) * 0.6));

    // ---- houses: recycle along the street (frozen after a delivery) ----
    if (this.state === "title" || this.state === "flying" || this.state === "crashed") {
      const kMin = Math.max(FIRST_HOUSE, Math.floor((this.sx - 22) / SPACING));
      for (let k = kMin; k < kMin + WINDOW; k++) {
        const h = this.houses[(k - FIRST_HOUSE) % this.houses.length];
        if (h.k !== k) {
          h.k = k;
          h.group.position.x = k * SPACING;
          h.group.visible = true;
        }
      }
    }
    this.blinkT += dt;
    const blink = this.blinkT > 0.45;
    if (blink) {
      this.blinkT = 0;
      this.bulbPhase++;
    }
    for (const h of this.houses) {
      if (!h.group.visible) continue;
      if (blink) {
        for (const b of h.bulbs) {
          if (b.mode === "chase") b.mesh.material = b.mats[(b.off + this.bulbPhase) % b.mats.length];
          else if (b.mode === "twinkle" && Math.random() < 0.35) b.mesh.material = b.mats[Math.floor(Math.random() * b.mats.length)];
        }
      }
      for (const b of h.bulbs) if (b.mode === "flicker" && Math.random() < 0.12) b.mesh.material = b.mats[Math.random() < 0.6 ? 0 : 1];
      for (const a of h.anim) a(this.time);
      h.smoke.forEach((m, i) => {
        const t = (this.time * 0.6 + i / h.smoke.length) % 1;
        m.position.set(h.chimneyX + Math.sin(t * 6 + i) * 0.3 - t * 1.2, h.chimneyTop + 0.4 + t * 3, 0);
        m.scale.setScalar((0.5 + t * 1.2) * (1 - t * 0.6));
        m.rotation.set(t * 2, t * 3, 0);
      });
    }

    this.updateObstacles(dt);

    // ---- background ----
    this.bg.position.x = this.camPos.x * 0.85;
    this.ground.position.x = Math.floor(this.sx / 4) * 4;
    const pos = this.snow.geometry.attributes.position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    for (let i = 0; i < this.snowVel.length; i++) {
      arr[i * 3 + 1] -= this.snowVel[i] * dt;
      arr[i * 3] += Math.sin(this.time + i) * 0.3 * dt - this.speed * 0.15 * dt;
      if (arr[i * 3 + 1] < 0) arr[i * 3 + 1] = 28;
      if (arr[i * 3] < -30) arr[i * 3] += 70;
    }
    pos.needsUpdate = true;
    this.snow.position.x = this.camPos.x;

    this.updatePresents(dt);
    this.updateAssist();
    this.updateParticles(dt);
    this.updateCamera(dt);
    this.updateDelivery(dt);
  }

  // ------------------------------------------------------------------ obstacles
  private updateObstacles(dt: number) {
    if (this.state === "flying") {
      const g0 = Math.floor(this.sx / SPACING);
      for (let g = g0; g <= g0 + 5; g++) {
        if (this.spawnedGaps.has(g)) continue;
        this.spawnedGaps.add(g);
        if (g < FIRST_HOUSE + 1) continue; // a calm start
        const r = rng(this.runSeed + g * 131);
        if (r() > 0.6) {
          // empty gap: maybe a Turbo Bell (guaranteed at least every 6 gaps)
          if (g >= FIRST_HOUSE + 2 && (r() < 0.35 || g - this.lastBellGap >= 6)) {
            this.lastBellGap = g;
            this.spawnBell(g * SPACING + SPACING / 2, ALT_MIN + 1 + r() * (ALT_MAX - ALT_MIN - 1.5));
          }
          continue;
        }
        const roll = r();
        const kind: Kind = roll < 0.42 ? "balloon" : roll < 0.75 ? "cloud" : "plane";
        const y = ALT_MIN + 0.8 + r() * (ALT_MAX - ALT_MIN - 1.2);
        const x = g * SPACING + SPACING / 2 + (kind === "plane" ? 14 : 0);
        const o = makeObstacle(kind, this.kit, x, y, r);
        this.scene.add(o.obj);
        this.obstacles.push(o);
      }
    }
    this.obstacles = this.obstacles.filter((o) => {
      o.update(this.time, dt);
      o.x += o.vx * dt;
      o.obj.position.set(o.x, o.y, 0);
      if (o.x < this.sx - 25) {
        this.scene.remove(o.obj);
        return false;
      }
      if (this.state === "flying" && (this.shieldT <= 0 || this.turboT > 0)) {
        const sy = this.sleighY();
        for (const [dx, dy, rad] of SLEIGH_PARTS) {
          if (hits(o, this.sx + dx, sy + dy, rad)) {
            if (this.turboT > 0) {
              // turbo Santa is unstoppable: smash right through
              this.burst(new THREE.Vector3(o.x, o.y, 0), 22, [3, 5, 0]);
              sfx.miss();
              this.flash("SMASH!", 600);
              this.scene.remove(o.obj);
              return false;
            }
            this.crash(o.kind);
            break;
          }
        }
      }
      return true;
    });
  }

  // ------------------------------------------------------------------ turbo bells
  private spawnBell(x: number, y: number) {
    const k = this.kit;
    const obj = new THREE.Group();
    const gold = k.mat(0xffc830, 0.75);
    const bell = new THREE.Mesh(new THREE.ConeGeometry(0.75, 1.0, 8, 1, true), gold);
    bell.position.y = 0.1;
    obj.add(bell);
    k.ball(0.32, gold, 0, 0.55, 0, obj);
    k.box(1.7, 0.18, 1.7, k.mat(0xffe080, 0.9), 0, -0.4, 0, obj).rotation.y = Math.PI / 4;
    k.ball(0.2, k.mat(0xb07010, 0.3), 0, -0.55, 0, obj);
    k.box(0.5, 0.3, 0.15, k.mat(0xe43b44, 0.4), -0.25, 0.85, 0.1, obj).rotation.z = 0.5;
    k.box(0.5, 0.3, 0.15, k.mat(0xe43b44, 0.4), 0.25, 0.85, 0.1, obj).rotation.z = -0.5;
    const halo = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.07, 4, 12), k.mat(0xfff4a0, 1));
    obj.add(halo);
    obj.position.set(x, y, 0);
    this.scene.add(obj);
    this.bells.push({ obj, x, y, phase: Math.random() * 6 });
  }

  private updateTurbo(dt: number) {
    // bells: spin, bob, pickup
    const sy = this.sleighY();
    this.bells = this.bells.filter((b) => {
      const by = b.y + Math.sin(this.time * 2 + b.phase) * 0.5;
      b.obj.position.set(b.x, by, 0);
      b.obj.rotation.y = this.time * 3;
      b.obj.children[b.obj.children.length - 1].rotation.x = this.time * 2;
      if (b.x < this.sx - 25) {
        this.scene.remove(b.obj);
        return false;
      }
      if (this.state === "flying") {
        for (const [dx, dy, rad] of SLEIGH_PARTS) {
          if ((this.sx + dx - b.x) ** 2 + (sy + dy - by) ** 2 < (rad + 1.0) ** 2) {
            this.startTurbo(b.obj.position.clone());
            this.scene.remove(b.obj);
            return false;
          }
        }
      }
      return true;
    });

    if (this.turboT > 0) {
      this.turboT -= dt;
      const left = Math.max(0, this.turboT);
      this.turboEl.textContent = `TURBO ${"▮".repeat(Math.ceil(left))}${"▯".repeat(TURBO_TIME - Math.ceil(left))}`;
      // sparkle trail
      this.trailT += dt;
      if (this.trailT > 0.03) {
        this.trailT = 0;
        const p = new THREE.Vector3(this.sx - 1.6, sy + 0.6 + Math.random(), (Math.random() - 0.5) * 1.2);
        this.burst(p, 1, [Math.random() < 0.5 ? 0 : 3]);
      }
      if (this.turboT <= 0) this.endTurbo(this.state === "flying");
    }
    const fov = this.baseFov + (this.turboT > 0 ? 14 : 0);
    if (Math.abs(this.camera.fov - fov) > 0.05) {
      this.camera.fov += (fov - this.camera.fov) * Math.min(1, dt * 4);
      this.camera.updateProjectionMatrix();
    }
  }

  private startTurbo(at: THREE.Vector3) {
    const fresh = this.turboT <= 0;
    this.turboT = TURBO_TIME;
    this.burst(at, 30, [0, 3]);
    sfx.powerUp();
    if (fresh) sfx.startMusic("turbo");
    this.flash(`TURBO BELLS!<br><span class="hud-small">UNSTOPPABLE FOR ${TURBO_TIME} SECONDS</span>`, 1400, true);
    this.turboEl.classList.add("show");
  }

  /** Stop the boost. resumeMusic: go back to the regular song. */
  private endTurbo(resumeMusic: boolean) {
    const was = this.turboT > 0 || this.turboEl.classList.contains("show");
    this.turboT = 0;
    this.turboEl.classList.remove("show");
    if (was && resumeMusic) sfx.startMusic("jingle");
  }

  private crash(kind: Kind) {
    this.state = "crashed";
    this.crashT = 0;
    this.crashes++;
    sfx.crash();
    const at = new THREE.Vector3(this.sx + 1, this.sleighY() + 1.5, 0);
    this.burst(at, 26, [0, 1, 3, 5]);
    for (const p of this.presents) if (p.state === "falling") p.state = "bouncing";
    // the present tumbles out of the sack
    const mesh = new THREE.Mesh(this.presentGeo, this.presentMats[(this.drops + 1) % this.presentMats.length]);
    mesh.position.copy(at);
    this.scene.add(mesh);
    this.presents.push({ mesh, vx: 2, vy: 4, spin: 8, state: "bouncing", t: 0 });
    const what = kind === "balloon" ? "BALLOON!" : kind === "plane" ? "PLANE!" : "STORM CLOUD!";
    this.flash(`CRASH! ${what}<br><span class="hud-small">BACK TO THE START...</span>`, 1900, true);
    this.updateStat();
  }

  private restart() {
    this.endTurbo(true);
    for (const b of this.bells) this.scene.remove(b.obj);
    this.bells = [];
    this.lastBellGap = 0;
    for (const o of this.obstacles) this.scene.remove(o.obj);
    this.obstacles = [];
    this.spawnedGaps.clear();
    this.runSeed = Math.floor(Math.random() * 1e9);
    for (const h of this.houses) {
      h.k = -999;
      h.group.visible = false;
    }
    this.sx = 0;
    this.alt = ALT_START;
    this.climb = 0;
    this.speed = SPEED;
    this.sleigh.rotation.set(0, 0, 0);
    this.shieldT = 1.6;
    this.camPos.set(0, 0, 0); // snap camera
    this.state = "flying";
    this.flash("TRY AGAIN!", 1100);
  }

  // ------------------------------------------------------------------ presents
  private stepBouncing(p: Present, dt: number) {
    const m = p.mesh;
    p.t += dt;
    p.vy += GRAVITY * dt;
    m.position.x += p.vx * dt;
    m.position.y += p.vy * dt;
    m.rotation.z += p.spin * dt;
    m.rotation.x += p.spin * 0.5 * dt;
    if (m.position.y < 0.38) {
      m.position.y = 0.38;
      p.vy = Math.abs(p.vy) * 0.3;
      p.vx *= 0.6;
    }
    if (p.t > 1.6) {
      this.scene.remove(m);
      return false;
    }
    return true;
  }

  private updatePresents(dt: number) {
    this.presents = this.presents.filter((p) => {
      const m = p.mesh;
      if (p.state === "chimney") {
        p.t += dt;
        const h = this.delivered!;
        const cx = h.group.position.x + h.chimneyX;
        m.position.x += (cx - m.position.x) * Math.min(1, dt * 12);
        m.position.y -= 2.2 * dt;
        m.rotation.y += dt * 4;
        m.scale.setScalar(Math.max(0.01, 1 - p.t * 1.2));
        if (p.t > 0.8) {
          this.scene.remove(m);
          return false;
        }
        return true;
      }
      if (p.state === "bouncing") return this.stepBouncing(p, dt);
      this.stepFalling(p, dt);
      return true;
    });
  }

  private stepFalling(p: Present, dt: number) {
    const m = p.mesh;
    p.t += dt;
    const prevY = m.position.y;
    p.vy += GRAVITY * dt;
    m.position.x += p.vx * dt;
    m.position.y += p.vy * dt;
    m.rotation.z += p.spin * dt;
    m.rotation.x += p.spin * 0.5 * dt;
    if (this.state !== "flying") return; // after a delivery or crash, stray presents just fall

    const x = m.position.x;
    const y = m.position.y;
    const hitR = 0.66 + Math.min(this.misses, 8) * 0.05;
    for (const h of this.houses) {
      if (!h.group.visible) continue;
      const hx = h.group.position.x;
      const cx = hx + h.chimneyX;
      const dx = x - cx;
      if (prevY > h.chimneyTop && y <= h.chimneyTop + 0.2) {
        if (Math.abs(dx) <= hitR) return this.onHit(p, h);
        if (Math.abs(dx) <= hitR + 0.55) return this.onMiss(p, "SO CLOSE!", Math.sign(dx) * 3, 5, true);
      }
      if (Math.abs(dx) < 1.03 && y < h.chimneyTop && y > h.wallH) {
        return this.onMiss(p, "BONK!", -Math.sign(p.vx || 1) * 2.5, 3);
      }
      const lx = x - hx;
      if (Math.abs(lx) < h.hwRoof) {
        const ry = h.wallH + h.roofH * (1 - Math.abs(lx) / h.hwRoof);
        if (y - 0.38 <= ry && y > h.wallH - 0.5) {
          const msgs = h.theme === "grinch" ? ["BAH HUMBUG!"] : ["ON THE ROOF!", "MISSED!", "WHOOPS!", "NOPE!"];
          return this.onMiss(p, msgs[this.misses % msgs.length], Math.sign(lx || 1) * 3, 6);
        }
      }
    }
    if (y <= 0.38) this.onMiss(p, "IN THE SNOW!", p.vx * 0.4, 3);
  }

  private onMiss(p: Present, msg: string, vx: number, vy: number, close = false) {
    p.state = "bouncing";
    p.t = 0;
    p.vx = vx;
    p.vy = vy;
    this.misses++;
    if (close) sfx.close();
    else sfx.miss();
    this.burst(p.mesh.position, 8, [3]);
    if (this.misses === 3) this.flash("RUDOLPH WILL LIGHT THE WAY!", 1800);
    else this.flash(msg, 900);
    this.updateStat();
  }

  private onHit(p: Present, h: House) {
    p.state = "chimney";
    p.t = 0;
    p.mesh.position.y = h.chimneyTop + 0.3;
    this.state = "delivering";
    this.delivered = h;
    this.deliverT = 0;
    this.endTurbo(false);
    sfx.hit();
    sfx.stopMusic();
    const at = new THREE.Vector3(h.group.position.x + h.chimneyX, h.chimneyTop + 0.4, 0);
    this.burst(at, 30, [0, 1, 2, 3]);
    this.flash(h.theme === "grinch" ? "DELIVERED... TO THE GRINCH HOUSE?!" : "DELIVERED!", 1600);
    this.assistDots.forEach((d) => (d.visible = false));
    this.opts
      .onDelivered(h.index)
      .then((name) => {
        if (!this.disposed) this.gifteeName = name;
      })
      .catch((e: Error) => {
        if (!this.disposed) this.opts.onError(e.message || "Something went wrong");
      });
  }

  private updateAssist() {
    const show = this.misses >= 3 && this.state === "flying";
    if (!show) {
      this.assistDots.forEach((d) => (d.visible = false));
      return;
    }
    const x0 = this.sx - 0.5;
    const y0 = this.sleighY() + 1.6;
    this.assistDots.forEach((d, i) => {
      const t = (i + 1) * 0.07;
      const y = y0 + 0.5 * t + 0.5 * GRAVITY * t * t;
      d.position.set(x0 + this.speed * t, y, 0);
      d.visible = y > 0.3 && i % 2 === Math.floor(this.time * 6) % 2;
    });
  }

  private burst(at: THREE.Vector3, n: number, mats: number[]) {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(this.particleGeo, this.particleMats[mats[i % mats.length]]);
      m.position.copy(at);
      this.scene.add(m);
      const a = Math.random() * Math.PI * 2;
      const sp = 2 + Math.random() * 5;
      this.particles.push({ mesh: m, vx: Math.cos(a) * sp, vy: 3 + Math.random() * 6, vz: Math.sin(a) * sp * 0.6, life: 0, max: 0.8 + Math.random() * 0.8 });
    }
  }

  private updateParticles(dt: number) {
    this.particles = this.particles.filter((p) => {
      p.life += dt;
      p.vy += GRAVITY * 0.5 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += dt * 5;
      p.mesh.rotation.y += dt * 4;
      if (p.life >= p.max) {
        this.scene.remove(p.mesh);
        return false;
      }
      return true;
    });
  }

  private updateCamera(dt: number) {
    let pos: THREE.Vector3;
    let look: THREE.Vector3;
    if (this.state === "flying" || this.state === "crashed" || !this.delivered || this.deliverT < 1.0) {
      const lift = (Math.min(this.alt, ALT_MAX) - ALT_START) * 0.6;
      pos = new THREE.Vector3(this.sx + 4, 13.5 + lift, 19);
      look = new THREE.Vector3(this.sx + 5.5, 7 + lift * 0.6, 0);
    } else {
      const s = new THREE.Vector3();
      this.delivered.sign.getWorldPosition(s);
      if (this.delivered.grump) {
        // pull back to fit the sign and the yelling grump on the porch
        pos = new THREE.Vector3(s.x + 2.4, 3.6, s.z + 8.6);
        look = new THREE.Vector3(s.x + 2.0, 2.0, s.z - 1);
      } else {
        pos = new THREE.Vector3(s.x + 0.8, 3.2, s.z + 6.5);
        look = new THREE.Vector3(s.x + 0.3, 1.6, s.z);
      }
    }
    if (this.camPos.lengthSq() === 0) {
      this.camPos.copy(pos);
      this.camLook.copy(look);
    }
    const k = 1 - Math.exp(-dt * (this.state === "flying" ? 6 : 2.2));
    this.camPos.lerp(pos, k);
    this.camLook.lerp(look, k);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  private updateDelivery(dt: number) {
    if (this.state !== "delivering" && this.state !== "reveal") return;
    this.deliverT += dt;
    const h = this.delivered!;
    const grump = h.grump;
    if (grump) this.updateGrump(grump, this.deliverT, dt);
    if (this.state === "delivering" && this.deliverT > (grump ? 5.4 : 2.6) && this.gifteeName) {
      this.state = "reveal";
      this.flipT = 0;
      sfx.whoosh();
    }
    if (this.state === "reveal" && this.flipT >= 0) {
      const prev = this.flipT;
      this.flipT += dt;
      const dur = 1.1;
      const t = Math.min(1, this.flipT / dur);
      h.sign.rotation.y = t * Math.PI * 4 * (1 - (1 - t) * (1 - t)) * 0.5;
      if (prev < dur * 0.5 && this.flipT >= dur * 0.5) {
        drawSign(h.signCtx, this.gifteeName!.toUpperCase(), this.opts.font, true);
        h.signTex.needsUpdate = true;
      }
      if (t >= 1 && prev < dur) {
        h.sign.rotation.y = 0;
        sfx.fanfare();
        const at = new THREE.Vector3();
        h.signBoard.getWorldPosition(at);
        this.burst(at, 40, [0, 1, 2, 3, 4]);
        this.flash(`<span class="hud-small">${this.opts.forFun ? "JUST FOR FUN" : "YOUR GIFTEE IS"}</span><br>${escapeHtml(this.gifteeName!.toUpperCase())}`, 60000, true);
      }
      if (this.flipT > dur + 3.4 && this.state === "reveal") {
        this.state = "done";
        this.opts.onFinished();
      }
    }
  }

  /** The Grinch house: door bangs open, the grump storms out, yells and shakes his fist. */
  private updateGrump(g: NonNullable<House["grump"]>, t: number, dt: number) {
    const OPEN = 1.3, OUT = 1.7, YELL = 2.4;
    const prev = t - dt;
    const crossed = (at: number) => prev < at && t >= at;
    if (crossed(OPEN)) sfx.creak();
    // door swings open fast, then wobbles
    const open = t < OPEN ? 0 : Math.min(1, (t - OPEN) / 0.25);
    g.doorPivot.rotation.y = -open * 1.9 + (open >= 1 ? Math.sin((t - OPEN) * 14) * 0.08 * Math.exp(-(t - OPEN) * 2) : 0);
    if (t < OUT) {
      g.body.visible = false;
      g.bubble.visible = false;
      return;
    }
    g.body.visible = true;
    // stomp out of the doorway onto the porch
    const walk = Math.min(1, (t - OUT) / 0.7);
    g.body.position.z = g.front - 0.6 + walk * 2.0;
    g.body.position.x = g.doorX + walk * 0.4;
    g.body.position.y = walk < 1 ? Math.abs(Math.sin(walk * Math.PI * 4)) * 0.18 : 0;
    g.body.rotation.y = walk < 1 ? 0 : -0.35; // turn to glare up at the sleigh
    if (crossed(YELL)) {
      drawBubble(g, "BAH HUMBUG!", this.opts.font);
      g.bubble.visible = true;
      sfx.grumble();
      this.flash("THE GRINCH IS NOT AMUSED!", 1800);
    }
    if (crossed(YELL + 1.6)) {
      drawBubble(g, "GET OFF MY\nROOF, SANTA!", this.opts.font);
      sfx.grumble();
    }
    if (crossed(YELL + 3.4)) drawBubble(g, "AND TAKE YOUR\nJOLLY WITH YOU!", this.opts.font);
    if (crossed(YELL + 5.2)) sfx.grumble();
    if (t >= YELL) {
      // furious fist shaking + head bobbing + bubble jitter
      const shake = Math.sin(t * 22);
      g.fistArm.rotation.z = 2.6 + shake * 0.25;
      g.fistArm.rotation.x = -0.3 + Math.sin(t * 11) * 0.15;
      g.otherArm.rotation.z = -0.35 + Math.sin(t * 7) * 0.08; // hand on hip-ish
      g.head.rotation.z = Math.sin(t * 18) * 0.08;
      g.head.rotation.x = -0.25;
      g.body.position.y = Math.abs(Math.sin(t * 9)) * 0.08; // hopping mad
      g.bubble.position.y = 3.3 + Math.sin(t * 30) * 0.03;
    } else {
      g.fistArm.rotation.z = Math.sin(t * 12) * 0.3;
      g.otherArm.rotation.z = -Math.sin(t * 12) * 0.3;
    }
  }

  // ------------------------------------------------------------------ hud
  private flash(text: string, ms: number, html = false) {
    if (html) this.msgEl.innerHTML = text;
    else this.msgEl.textContent = text;
    this.msgEl.classList.add("show");
    if (this.msgTimer) clearTimeout(this.msgTimer);
    this.msgTimer = setTimeout(() => this.msgEl.classList.remove("show"), ms);
  }
  private updateStat() {
    this.statEl.textContent = `PRESENTS: ${this.drops}  MISSES: ${this.misses}  CRASHES: ${this.crashes}`;
  }
  private updateMuteBtn() {
    this.muteBtn.textContent = sfx.isMuted() ? "♪ OFF" : "♪ ON";
  }

  private resize() {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h, false);
    const lowW = Math.round((LOW_H * w) / h);
    this.target.setSize(lowW, LOW_H);
    shared.uRes.value.set(lowW, LOW_H);
    this.camera.aspect = w / h;
    this.baseFov = w / h < 1 ? 74 : 52;
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    if (this.msgTimer) clearTimeout(this.msgTimer);
    sfx.stopMusic();
    this.ro.disconnect();
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    this.renderer.domElement.removeEventListener("pointerdown", this.onPointer);
    const textures = new Set<THREE.Texture>();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      for (const mat of mats) {
        const u = (mat as THREE.ShaderMaterial).uniforms;
        if (u?.uMap?.value) textures.add(u.uMap.value);
        mat.dispose();
      }
    });
    textures.forEach((t) => t.dispose());
    this.target.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.hud.remove();
  }
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

// ------------------------------------------------------------------ title card
function titleCard(forFun: boolean, touch: boolean) {
  const controls = touch
    ? `<li><b>HOLD ▲ ▼</b> (bottom left) to fly up and down</li>
       <li><b>TAP DROP</b> (bottom right) to drop a present</li>`
    : `<li><b>▲ ▼</b> or <b>W S</b> to fly up and down</li>
       <li><b>SPACE</b> or <b>CLICK</b> to drop a present</li>`;
  const goal = forFun
    ? "This run is just for fun. Your match is already locked in and won't change."
    : "Drop a present down the chimney of your favorite house. Whoever lives there is the person you're Secret Santa for!";
  return `
  <div class="hud-title" role="dialog" aria-label="How to play">
    <div class="title-card">
      <div class="title-logo">SLEIGH<br>DROP</div>
      ${forFun ? '<div class="title-sub">★ JUST FOR FUN ★</div>' : '<div class="title-sub">A SECRET SANTA ADVENTURE</div>'}
      <p class="title-goal">${goal}</p>
      <div class="title-cols">
        <div>
          <h3>RULES</h3>
          <ul>
            <li>🏠 House signs are snowed over. You'll see whose house it is once your present lands.</li>
            <li>🎁 Presents keep moving forward as they fall, so <b>drop early</b>. One every half second.</li>
            <li>🎈 Dodge <b>balloons, planes and storm clouds</b>. A crash loses your present and sends you back to the start.</li>
            <li>🔔 Grab a golden <b>Turbo Bell</b> for 5 seconds of super speed. You'll smash right through obstacles!</li>
            <li>✨ Missing a lot? Guide dots appear to help you aim.</li>
          </ul>
        </div>
        <div>
          <h3>CONTROLS</h3>
          <ul>${controls}</ul>
        </div>
      </div>
      <button type="button" class="title-start">${touch ? "TAP TO START ▶" : "PRESS SPACE TO START ▶"}</button>
    </div>
  </div>`;
}
