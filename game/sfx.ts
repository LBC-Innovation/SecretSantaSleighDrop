// Chiptune sound effects + a looping "Jingle Bells" (public domain, 1857) via WebAudio.
let ctx: AudioContext | null = null;
let master: GainNode;
let musicBus: GainNode;
let noise: AudioBuffer;
let muted = false;
let musicTimer: ReturnType<typeof setInterval> | null = null;

function ac() {
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.22;
    master.connect(ctx.destination);
    musicBus = ctx.createGain();
    musicBus.gain.value = 0.45;
    musicBus.connect(master);
    noise = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = "square", vol = 0.3, slideTo?: number, dest?: AudioNode) {
  const c = ac();
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, start);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, start + dur);
  g.gain.setValueAtTime(vol, start);
  g.gain.exponentialRampToValueAtTime(0.001, start + dur);
  o.connect(g).connect(dest ?? master);
  o.start(start);
  o.stop(start + dur + 0.02);
}

function burst(start: number, dur: number, vol = 0.4, dest?: AudioNode, filter: BiquadFilterType = "lowpass", freq = 900) {
  const c = ac();
  const s = c.createBufferSource();
  s.buffer = noise;
  const f = c.createBiquadFilter();
  f.type = filter;
  f.frequency.value = freq;
  const g = c.createGain();
  g.gain.setValueAtTime(vol, start);
  g.gain.exponentialRampToValueAtTime(0.001, start + dur);
  s.connect(f).connect(g).connect(dest ?? master);
  s.start(start);
  s.stop(start + dur);
}

export const sfx = {
  unlock() {
    ac();
  },
  drop() {
    const t = ac().currentTime;
    tone(880, t, 0.35, "square", 0.18, 180);
  },
  miss() {
    const t = ac().currentTime;
    burst(t, 0.25, 0.5);
    tone(140, t, 0.3, "triangle", 0.5, 50);
  },
  close() {
    const t = ac().currentTime;
    tone(330, t, 0.12, "square", 0.2);
    tone(262, t + 0.13, 0.25, "square", 0.2);
  },
  hit() {
    const t = ac().currentTime;
    [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, t + i * 0.07, 0.25, "square", 0.18));
    [2093, 2637].forEach((f, i) => tone(f, t + 0.4 + i * 0.1, 0.5, "triangle", 0.15));
  },
  crash() {
    const t = ac().currentTime;
    burst(t, 0.6, 0.7);
    tone(220, t, 0.5, "square", 0.25, 40);
    [392, 330, 262, 196].forEach((f, i) => tone(f, t + 0.35 + i * 0.12, 0.16, "square", 0.14));
  },
  /** A gravelly "BAH! HUM-BUG!" growl. */
  grumble() {
    const t = ac().currentTime;
    tone(180, t, 0.32, "sawtooth", 0.28, 95);
    tone(90, t, 0.32, "square", 0.18, 60);
    burst(t, 0.2, 0.2);
    tone(150, t + 0.45, 0.16, "sawtooth", 0.25, 120);
    tone(120, t + 0.64, 0.3, "sawtooth", 0.25, 70);
    tone(70, t + 0.64, 0.3, "square", 0.15, 45);
  },
  /** Creaky door. */
  creak() {
    const t = ac().currentTime;
    tone(420, t, 0.5, "sawtooth", 0.06, 260);
    tone(310, t + 0.05, 0.45, "square", 0.04, 520);
  },
  whoosh() {
    const t = ac().currentTime;
    burst(t, 0.5, 0.25);
  },
  fanfare() {
    const t = ac().currentTime;
    const notes: [number, number, number][] = [[392, 0, 0.15], [523, 0.15, 0.15], [659, 0.3, 0.15], [784, 0.45, 0.35], [659, 0.8, 0.15], [784, 0.95, 0.8]];
    notes.forEach(([f, s, d]) => {
      tone(f, t + s, d + 0.1, "square", 0.16);
      tone(f / 2, t + s, d + 0.1, "triangle", 0.25);
    });
  },
  setMuted(m: boolean) {
    muted = m;
    if (ctx) master.gain.setValueAtTime(m ? 0 : 0.22, ctx.currentTime);
  },
  isMuted() {
    return muted;
  },
  startMusic(name: TrackName = "jingle") {
    if (musicTimer && currentTrack === name) return;
    sfx.stopMusic();
    currentTrack = name;
    const c = ac();
    const track = TRACKS[name]();
    let loopStart = c.currentTime + 0.08;
    let idx = 0;
    const tick = () => {
      const now = c.currentTime;
      while (true) {
        if (idx >= track.events.length) {
          idx = 0;
          loopStart += track.length * track.step;
        }
        const e = track.events[idx];
        const at = loopStart + e.t * track.step;
        if (at > now + 0.35) break;
        if (at >= now - 0.05) playEvent(e, at, track.step);
        idx++;
      }
    };
    tick();
    musicTimer = setInterval(tick, 60);
  },
  stopMusic() {
    if (musicTimer) clearInterval(musicTimer);
    musicTimer = null;
    currentTrack = null;
  },
  /** Short "power up!" jingle. */
  powerUp() {
    const t = ac().currentTime;
    [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, t + i * 0.045, 0.12, "square", 0.16));
    tone(2093, t + 0.3, 0.4, "triangle", 0.15);
  },
};

// ------------------------------------------------------------------ music tracks
type TrackName = "jingle" | "turbo";
type Ev = { t: number; d: number; f?: number; wave?: OscillatorType; vol: number; drum?: "kick" | "snare" | "hat" };
type Track = { step: number; length: number; events: Ev[] };
let currentTrack: TrackName | null = null;

function playEvent(e: Ev, at: number, step: number) {
  if (e.drum === "kick") return tone(160, at, 0.14, "sine", e.vol, 38, musicBus);
  if (e.drum === "snare") return burst(at, 0.12, e.vol, musicBus, "highpass", 1400);
  if (e.drum === "hat") return burst(at, 0.035, e.vol, musicBus, "highpass", 7000);
  tone(e.f!, at, e.d * step * 0.92, e.wave ?? "square", e.vol, undefined, musicBus);
}

const TRACKS: Record<TrackName, () => Track> = {
  // "Jingle Bells" (James Lord Pierpont, 1857: public domain). Step = one beat.
  jingle: () => {
    const N: Record<string, number> = { C: 261.63, D: 293.66, E: 329.63, F: 349.23, G: 392.0, g: 196, f: 174.61, c: 130.81, d: 146.83 };
    const A: [string, number][] = [["E", 1], ["E", 1], ["E", 2], ["E", 1], ["E", 1], ["E", 2], ["E", 1], ["G", 1], ["C", 1.5], ["D", 0.5], ["E", 4]];
    const B1: [string, number][] = [["F", 1], ["F", 1], ["F", 1.5], ["F", 0.5], ["F", 1], ["E", 1], ["E", 1], ["E", 0.5], ["E", 0.5], ["E", 1], ["D", 1], ["D", 1], ["E", 1], ["D", 2], ["G", 2]];
    const B2: [string, number][] = [["F", 1], ["F", 1], ["F", 1], ["F", 1], ["F", 1], ["E", 1], ["E", 1], ["E", 0.5], ["E", 0.5], ["G", 1], ["G", 1], ["F", 1], ["D", 1], ["C", 4]];
    const events: Ev[] = [];
    let b = 0;
    for (const [n, d] of [...A, ...B1, ...A, ...B2]) {
      events.push({ t: b, f: N[n], d, vol: 0.1 });
      b += d;
    }
    ["c", "c", "c", "c", "f", "c", "d", "g", "c", "c", "c", "c", "f", "c", "g", "c"].forEach((n, i) => {
      events.push({ t: i * 4, f: N[n] / 2, d: 1.8, wave: "triangle", vol: 0.28 });
      events.push({ t: i * 4 + 2, f: (N[n] / 2) * 1.5, d: 1.8, wave: "triangle", vol: 0.28 });
    });
    return { step: 0.26, length: b, events: events.sort((x, y) => x.t - y.t) };
  },

  // Original chiptune-rock take on "Carol of the Bells" (Leontovych's "Shchedryk", 1916: public domain).
  // 3/4 time, step = one eighth note, 6 steps per bar.
  turbo: () => {
    const n = (s: string) => {
      const names: Record<string, number> = { C: -9, D: -7, Eb: -6, E: -5, F: -4, G: -2, A: 0, Bb: 1, B: 2 };
      const m = s.match(/^([A-G]b?)(\d)$/)!;
      return 440 * Math.pow(2, (names[m[1]] + (Number(m[2]) - 4) * 12) / 12);
    };
    const events: Ev[] = [];
    const bar = (i: number) => i * 6;
    // the famous four-note bell figure: long-short-short-long
    const motif = (i: number, notes: string[], wave: OscillatorType, vol: number) => {
      const rhythm: [number, number][] = [[0, 2], [2, 1], [3, 1], [4, 2]];
      rhythm.forEach(([t, d], k) => events.push({ t: bar(i) + t, d, f: n(notes[k]), wave, vol }));
    };
    const BARS = 16;
    const roots = ["G2", "F2", "Eb2", "D2"];
    for (let i = 0; i < BARS; i++) {
      // lead ostinato, always going
      motif(i, ["Bb4", "A4", "Bb4", "G4"], "square", 0.085);
      // second voice joins
      if (i >= 4 && i < 12) motif(i, ["D5", "C5", "D5", "Bb4"], "triangle", 0.11);
      // high bells
      if (i >= 8 && i < 12) motif(i, ["G5", "F5", "G5", "D5"], "square", 0.05);
      // pounding eighth-note bass, root/octave
      const root = n(roots[i % 4]);
      for (let e = 0; e < 6; e++) events.push({ t: bar(i) + e, d: 1, f: e % 2 ? root * 2 : root, wave: "triangle", vol: 0.3 });
      // drums
      for (let e = 0; e < 6; e++) events.push({ t: bar(i) + e, d: 1, vol: 0.06, drum: "hat" });
      events.push({ t: bar(i), d: 1, vol: 0.55, drum: "kick" });
      events.push({ t: bar(i) + 3, d: 1, vol: 0.45, drum: "kick" });
      events.push({ t: bar(i) + 2, d: 1, vol: 0.22, drum: "snare" });
      events.push({ t: bar(i) + 4, d: 1, vol: 0.22, drum: "snare" });
      if (i % 4 === 3) events.push({ t: bar(i) + 5, d: 1, vol: 0.3, drum: "snare" });
    }
    // "ding dong" cascade over the last four bars
    const fall = ["G5", "F5", "Eb5", "D5", "C5", "Bb4", "A4", "Bb4", "C5", "D5", "Eb5", "F5", "G5", "F5", "Eb5", "D5", "C5", "D5", "Bb4", "A4", "G4", "A4", "Bb4", "D5"];
    fall.forEach((s, k) => events.push({ t: bar(12) + k, d: 1, f: n(s), wave: "square", vol: 0.07 }));
    return { step: 0.12, length: BARS * 6, events: events.sort((x, y) => x.t - y.t) };
  },
};
