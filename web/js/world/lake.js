// Lake under clouds. Holds the scene's state, moves it, and draws it.
// A world gets the same few inputs from any instrument: note, release, pedal,
// and a Feel (feel.js). Nothing here knows about sound or phrases.
import { hash, vnoise } from "./noise.js";
import * as S from "./shaders.js";

const HZ = 0.49, K = 0.5;
// What each level of detail paints: strokes; pixels at most; the heights of the
// smooth layers under them; steps through the clouds; the finer things.
const LEVELS = [
  { sky: 3200, hill: 2200, water: 5600, scale: 1.2, fine: 0.3, px: 0.95e6, under: 300, skyH: 260, waterH: 180, steps: 1, relief: 0, rays: 0.6, strands: 20, leaves: 14, life: 0.45 },
  { sky: 7500, hill: 6000, water: 12500, scale: 1, fine: 0.6, px: 2.1e6, under: 480, skyH: 420, waterH: 260, steps: 2, relief: 0.8, rays: 1, strands: 28, leaves: 22, life: 0.7 },
  { sky: 17000, hill: 15000, water: 25000, scale: 1, fine: 1, px: 3.8e6, under: 760, skyH: 640, waterH: 380, steps: 3, relief: 1, rays: 1, strands: 36, leaves: 32, life: 1 },
  { sky: 34000, hill: 30000, water: 46000, scale: 0.94, fine: 1, px: 8.3e6, under: 1080, skyH: 900, waterH: 540, steps: 4, relief: 1.1, rays: 1, strands: 44, leaves: 42, life: 1 },
];
const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255);
const KEYS = ["cTop", "cLow", "cSun", "cLit", "cShade", "cFar", "cNear", "cWater", "cReed"];
// Morning, gold, dusk, night.
const DAY = [
  ["#5f9fcb", "#f6e3c4", "#fff3d6", "#fffaf0", "#8fa9c4", "#8fb0bd", "#46705f", "#2f7687", "#56682f"],
  ["#547fae", "#f9bf7c", "#ffdd96", "#ffe2b6", "#8b7f9c", "#9d8b9b", "#4b4d57", "#37617a", "#40391f"],
  ["#333f74", "#ec8562", "#ffa865", "#f7a083", "#534c7a", "#705d84", "#2c2e4c", "#2a3b62", "#201d2b"],
  ["#0d1a3b", "#2f5272", "#e6eefa", "#8199b8", "#1f2e4d", "#2b4060", "#111c33", "#12263f", "#0a111e"],
].map((r) => r.map(hex));

export const MOODS = {
  soothing: { name: "Soothing", about: "Late sun, slow cloud", day: 0.36, cover: 0.56, wind: 0.2, mist: 0.45, storm: 0 },
  playful: { name: "Playful", about: "Bright morning, a breeze", day: 0.06, cover: 0.36, wind: 0.42, mist: 0.12, storm: 0 },
  stormy: { name: "Stormy", about: "Heavy sky, wind rising", day: 0.55, cover: 0.86, wind: 0.68, mist: 0.3, storm: 0.85 },
  still: { name: "Still", about: "Night, mist, few stars", day: 1, cover: 0.3, wind: 0.07, mist: 0.75, storm: 0 },
};

const mix = (a, b, t) => a + (b - a) * t, clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = (v, to, dt, tau) => v + (to - v) * (1 - Math.exp(-dt / tau));

export class Lake {
  constructor(canvas, { reducedMotion = false } = {}) {
    this.canvas = canvas;
    const gl = (this.gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, powerPreference: "high-performance" }));
    if (!gl) throw new Error("WebGL 2 isn't available");
    this.level = 1; this.fade = 0;
    this.flock = { x: 0, y: 0, t: 99, vx: 0, on: 0, wait: 30 }; this.spark = 0; this.stir = 0;
    this.reduced = reducedMotion;
    this.time = 40; this.drift = 0; this.cloudDrift = 3; this.wind = 0.2;
    this.settings = { ...MOODS.soothing };
    this.now = { ...this.settings };
    this.ripples = Array.from({ length: S.RIPPLES }, () => ({ x: 0, z: 2, age: 0, amp: 0, level: 0, hue: 0, vel: 0, seed: 0, key: -1, held: false }));
    this.pedal = false;
    this.glow = 0; this.response = 1;
    this.build();
    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener("webglcontextrestored", () => { this.lost = false; this.targets = this.old = null; this.fade = 0; this.build(); this.size = null; });
  }

  // ---- what happens in it --------------------------------------------------
  setMood(id) { Object.assign(this.settings, MOODS[id]); }
  // 0 to 3. The old picture melts into the new one.
  setDetail(level) {
    if (level === this.level) return;
    if (this.targets && !this.lost) this.keepOld();
    this.level = level; this.size = null;
  }

  // at: optional { x, y } on screen (0..1, y up) for a note played by touching the water.
  // key: what release() will name it by.
  note(note, vel, at, key = note) {
    const v = vel / 127, k = this.response, aspect = this.aspect || 1.6;
    let r = this.ripples.reduce((a, b) => (b.level * b.amp < a.level * a.amp ? b : a));
    let sx = (clamp((note - 21) / 87) - 0.5) * aspect * 0.84 + (Math.random() - 0.5) * 0.05, z = 1.3 + Math.pow(Math.random(), 1.4) * mix(1.9, 1, v);
    if (at) { sx = (at.x - 0.5) * aspect; z = K / Math.max(0.05, HZ - at.y); }
    Object.assign(r, { x: sx * z, z, age: 0, amp: (0.3 + 1.05 * Math.pow(v, 1.4)) * mix(0.35, 1, Math.min(1, k)) * Math.max(1, 0.55 + 0.45 * k), level: 1, hue: clamp((note - 30) / 66), vel: clamp(v * (0.55 + 0.45 * k)), slow: false, seed: Math.random(), key, held: true });
    this.spark = Math.min(1, this.spark + 0.12 + 0.3 * v * k);
    // A hard chord puts the birds up.
    this.stir += v * v * k;
    // Hard notes shove the nearest reeds.
    for (const e of this.reeds) { const d = e.x * aspect - (sx + aspect / 2); e.v += Math.sign(d || 1) * v * v * 1.5 * k * Math.exp(-d * d * 14); }
  }
  release(key) { for (const r of this.ripples) if (r.key === key) r.held = false; }
  setPedal(on) { this.pedal = on; }

  // Something was kept: the light warms and one wide, slow ring goes out.
  kept() {
    this.glow = 1;
    const r = this.ripples.reduce((a, b) => (b.level * b.amp < a.level * a.amp ? b : a));
    Object.assign(r, { x: 0, z: 1.9, age: 0, amp: 1.1, level: 1, hue: 0.45, vel: 0.35, seed: Math.random(), key: -1, held: false, slow: true });
  }

  gust(x, z) { return vnoise(x * 0.55 - this.drift, z * 0.35 + this.drift * 0.13); }

  step(dt, feel) {
    const s = this.settings, n = this.now, calm = this.reduced ? 0.35 : 1;
    // The day moves on as you play: about a quarter of the way round in ten minutes.
    const day = s.day >= 0.99 ? 1 : Math.min(0.97, s.day + (s.hold ? 0 : feel.played / 2400));
    n.day = ease(n.day, day, dt, 5);
    n.cover = ease(n.cover, clamp(s.cover - 0.1 * feel.open + 0.1 * Math.max(0, -feel.warmth) - 0.06 * Math.max(0, feel.warmth) + 0.05 * Math.max(0, -feel.depth)), dt, 6);
    n.mist = ease(n.mist, clamp(s.mist * (1 - 0.65 * feel.energy)), dt, 5);
    n.storm = ease(n.storm, clamp(s.storm * (1 - 0.45 * feel.open)), dt, 6);
    n.warm = ease(n.warm || 0, clamp(feel.warmth + 0.9 * (this.shine || 0), -1, 1), dt, 1.5);
    this.wind = ease(this.wind, clamp(s.wind * 0.75 + feel.energy * (0.4 + 0.25 * feel.response)) * (this.reduced ? 0.4 : 1), dt, 0.7);
    this.response = feel.response;
    this.glow *= Math.exp(-dt / 2.5);
    this.shine = ease(this.shine || 0, this.glow, dt, 0.35);
    this.open = clamp(feel.open + 0.3 * this.shine);
    if (this.fade > 0) { this.fade = Math.max(0, this.fade - dt / 1.4); if (!this.fade) { this.free(this.old); this.old = null; } }
    this.time += dt * (this.reduced ? 0.5 : 1);
    this.drift += dt * (0.05 + 0.5 * this.wind) * calm;
    this.cloudDrift -= dt * (0.012 + 0.036 * this.wind) * calm;

    for (const r of this.ripples) {
      if (r.level < 0.003) { r.level = 0; continue; }
      r.age += dt;
      r.level *= Math.exp(-dt / (r.held || r.slow ? 4.2 : this.pedal ? 2.8 : 0.62));
    }

    this.spark *= Math.exp(-dt / 1.6);
    this.stir *= Math.exp(-dt / 0.5);
    this.life(dt);

    // Reeds: springs, pushed by the same gusts that cross the water.
    const steps = Math.max(1, Math.ceil(dt / 0.012)), h = dt / steps;
    for (const e of this.reeds) {
      const push = (this.gust(e.x * 2.4, 1 + e.depth) * 1.25 - 0.22) * (0.1 + 0.95 * this.wind) + Math.sin(this.time * e.rate + e.seed * 9) * 0.02 * (1 + 3 * this.wind);
      for (let i = 0; i < steps; i++) { e.v += ((push - e.bend) * e.k - e.v * e.c) * h; e.bend += e.v * h; }
    }
    // The willow's strands: long and slow, in the same wind.
    for (const e of this.strands) {
      const push = (this.gust(e.x * 2.4 + 0.3, 2.2 + e.seed) - 0.3) * (0.12 + 1.05 * this.wind) + Math.sin(this.time * e.rate + e.seed * 20) * (0.02 + 0.05 * this.wind);
      for (let i = 0; i < steps; i++) { e.v += ((push - e.bend) * e.k - e.v * e.c) * h; e.bend += e.v * h; }
    }
  }
  // A flock crosses now and then, or when something startles it.
  life(dt) {
    const f = this.flock;
    f.wait -= dt; f.t += dt;
    if (f.t > 22 && this.now.day < 0.86 && (f.wait <= 0 || (this.stir > 1.5 && f.wait < 45))) {
      const left = Math.random() < 0.6;
      Object.assign(f, { t: 0, x: left ? 0.1 + Math.random() * 0.15 : 0.9, y: HZ + 0.03, vx: (left ? 1 : -1) * (0.032 + Math.random() * 0.012), climb: 0.05 + Math.random() * 0.025, wait: 70 + Math.random() * 50 });
    }
    if (f.t < 24) { const k = this.reduced ? 0.4 : 1; f.x += f.vx * dt * k; f.y += f.climb * Math.exp(-f.t / 6) * dt * k; }
    f.on = f.t < 24 ? clamp(f.t / 1.2) * clamp((24 - f.t) / 5) : 0;
  }

  // ---- drawing -------------------------------------------------------------
  build() {
    const gl = this.gl;
    // All of them are started before any is asked about, so they compile side by side.
    const float = gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float");
    if (!float) throw new Error("This graphics card can't draw the water");
    this.timer = gl.getExtension("EXT_disjoint_timer_query_webgl2"); this.query = null; this.gpu = null;
    const compile = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const all = [], program = (vs, fs) => {
      const p = gl.createProgram(), a = compile(gl.VERTEX_SHADER, vs), b = compile(gl.FRAGMENT_SHADER, fs), loc = new Map();
      gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p); all.push([p, a, b]);
      return { p, u: (n) => { if (!loc.has(n)) loc.set(n, gl.getUniformLocation(p, n)); return loc.get(n); } };
    };
    const full = (fs) => program(S.fullVS, fs), stroke = (vs) => program(vs, S.strokeFS);
    this.prog = {
      water: full(S.waterFS), sky: full(S.skyFS), under: full(S.underFS), paint: full(S.paintFS), rays: full(S.raysFS), finish: full(S.finishFS),
      skyS: stroke(S.skyStrokeVS), hillS: stroke(S.hillStrokeVS), waterS: stroke(S.waterStrokeVS), ringS: stroke(S.ringStrokeVS), noteS: stroke(S.noteStrokeVS), reed: stroke(S.reedVS),
      willow: stroke(S.willowVS), pad: program(S.padVS, S.padFS), lily: stroke(S.lilyVS), life: stroke(S.lifeVS),
    };
    for (const [p, a, b] of all) if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`shader: ${gl.getShaderInfoLog(a) || ""}${gl.getShaderInfoLog(b) || ""}${gl.getProgramInfoLog(p) || ""}`);
    this.empty = gl.createVertexArray();
    this.brush = this.brushTexture();
    this.targets = null;

    const reeds = [];
    for (let i = 0; i < 118; i++) {
      const r = (k) => hash(i + 3, k + 50), left = i % 5 < 3, u = Math.pow(r(1), 1.5), depth = r(2);
      reeds.push({ x: left ? u * 0.27 - 0.02 : 1.02 - u * 0.2, h: mix(0.15, 0.46, r(3)) * (1 - u * 0.6), w: mix(0.0015, 0.0038, r(4)), seed: r(5), lean: (r(6) - 0.5) * 0.4 + (left ? 0.08 : -0.08), depth, head: r(7) > 0.8 ? 1 : 0,
        bend: 0, v: 0, k: mix(14, 34, r(8)), c: mix(1.6, 3, r(9)), rate: mix(0.7, 1.7, r(10)) });
    }
    reeds.sort((a, b) => a.depth - b.depth);
    this.reeds = reeds;
    this.reedVAO = gl.createVertexArray();
    gl.bindVertexArray(this.reedVAO);
    this.reedData = new Float32Array(reeds.length * 4);
    const attr = (i, data, usage) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, usage); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(i, 1); return b; };
    this.reedBuffer = attr(0, this.reedData, gl.DYNAMIC_DRAW);
    attr(1, new Float32Array(reeds.flatMap((e) => [e.seed, e.lean, e.depth, e.head])), gl.STATIC_DRAW);

    // The willow's strands, thickest near the trunk, and the lily pads, far to near.
    this.strands = Array.from({ length: S.STRANDS }, (_, i) => { const r = (k) => hash(i + 9, k + 400), u = Math.pow(r(1), 0.8); return { x: -0.02 + u * 0.42, y: 1.04 + 0.05 * r(7), len: mix(0.26, 0.6, r(2)) * (1 - u * 0.66), seed: r(3), bend: 0, v: 0, k: mix(5, 10, r(4)), c: mix(1.1, 1.9, r(5)), rate: mix(0.5, 1.1, r(6)) }; });
    this.strandData = new Float32Array(S.STRANDS * 4);
    const pads = [];
    for (const [u, z, n, spread, seed] of [[0.27, 1.5, 11, 0.36, 1], [0.8, 1.38, 9, 0.28, 2], [0.4, 2.3, 7, 0.4, 3], [0.9, 2.1, 6, 0.3, 4]])
      for (let i = 0; i < n; i++) { const r = (k) => hash(i + seed * 40, k + 700), a = i * 2.4 + r(1), d = Math.sqrt((i + 0.4) / n) * spread; pads.push({ u, dx: Math.cos(a) * d * 1.25, z: z + Math.sin(a) * d, size: mix(0.045, 0.085, r(2)), turn: r(3) * 6.28 }); }
    this.pads = pads.filter((p) => p.z > 1.08).sort((a, b) => b.z - a.z);
    this.padVAO = gl.createVertexArray(); gl.bindVertexArray(this.padVAO);
    this.padBuffer = attr(0, new Float32Array(this.pads.length * 4), gl.DYNAMIC_DRAW);
    gl.bindVertexArray(null);
  }

  // Bristles (r), ragged ends (g), where the paint runs out (b), canvas weave (a).
  brushTexture() {
    const gl = this.gl, N = 512, d = new Uint8Array(N * N * 4);
    const wrap = (x, y, sx, sy, o) => { // tiling value noise
      const fx = (x / N) * sx, fy = (y / N) * sy, i = Math.floor(fx), j = Math.floor(fy); let u = fx - i, v = fy - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
      const h = (a, b) => hash((a % sx) + o * 1000, (b % sy) + o * 77);
      return mix(mix(h(i, j), h(i + 1, j), u), mix(h(i, j + 1), h(i + 1, j + 1), u), v);
    };
    for (let y = 0, o = 0; y < N; y++) for (let x = 0; x < N; x++) {
      d[o++] = 255 * clamp(wrap(x, y, 3, 60, 1) * 0.42 + wrap(x, y, 6, 140, 2) * 0.38 + wrap(x, y, 14, 256, 3) * 0.2);
      d[o++] = 255 * clamp(wrap(x, y, 4, 50, 4) * 0.6 + wrap(x, y, 10, 128, 5) * 0.4);
      d[o++] = 255 * clamp(wrap(x, y, 5, 110, 6) * 0.65 + wrap(x, y, 26, 170, 7) * 0.35);
      const tx = Math.sin((x / N) * Math.PI * 2 * 105), ty = Math.sin((y / N) * Math.PI * 2 * 105);
      d[o++] = 255 * clamp(0.5 + 0.2 * (((x * 105 / N) | 0) + ((y * 105 / N) | 0) & 1 ? tx : ty) + (wrap(x, y, 128, 128, 8) - 0.5) * 0.5);
    }
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, d);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    return t;
  }

  resize() {
    const gl = this.gl, L = LEVELS[this.level], box = this.canvas.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    let w = Math.max(2, box.width * dpr), h = Math.max(2, box.height * dpr);
    const k = Math.min(1, Math.sqrt(L.px / (w * h)));
    w = Math.round(w * k); h = Math.round(h * k);
    this.aspect = box.width / Math.max(1, box.height);
    const key = `${w}x${h}:${this.level}`;
    if (this.size === key) return;
    this.size = key; this.w = w; this.h = h;
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.free(this.targets);
    const wide = (hh, most) => Math.round(clamp(hh * this.aspect, hh * 0.5, most)), full = Math.min(h, L.under);
    this.targets = {
      water: this.target(wide(L.waterH * 2, 2048), L.waterH, 2, gl.RGBA16F), sky: this.target(wide(L.skyH / (1 - HZ), 3000), L.skyH), under: this.target(wide(full, 2560), full),
      paint: this.target(w, h, 2), rays: this.target(wide(240, 640), 240),
    };
    const data = new Float32Array(this.pads.flatMap((p) => [(p.u - 0.5) * this.aspect * p.z + p.dx, p.z, p.size, p.turn]));
    gl.bindBuffer(gl.ARRAY_BUFFER, this.padBuffer); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
  }
  // Somewhere to draw: one texture, or two at once.
  target(w, h, n = 1, format = this.gl.RGBA8) {
    const gl = this.gl, fb = gl.createFramebuffer(), all = [];
    for (let i = 0; i < n; i++) {
      const tex = gl.createTexture(); all.push(tex);
      gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
      for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, tex, 0);
    }
    gl.drawBuffers(all.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    return { tex: all[0], tex2: all[1], all, fb, w, h };
  }
  free(targets) { for (const t of Object.values(targets || {})) { for (const x of t.all) this.gl.deleteTexture(x); this.gl.deleteFramebuffer(t.fb); } }
  keepOld() {
    const old = this.target(this.w, this.h);
    this.paint(old);
    this.free(this.old); this.old = { old };
    this.fade = 1;
  }

  colours() {
    const d = clamp(this.now.day) * 3, i = Math.min(2, Math.floor(d)), f = d - i, t = f * f * (3 - 2 * f), st = this.now.storm;
    const grey = [0.34, 0.4, 0.46];
    return DAY[i].map((c, k) => { const m = c.map((v, j) => mix(v, DAY[i + 1][k][j], t)); const a = st * [0.62, 0.42, 0.2, 0.42, 0.5, 0.45, 0.4, 0.5, 0.3][k], dark = [0.72, 0.9, 1, 1.15, 0.72, 0.85, 0.6, 0.62, 0.6][k]; return m.map((v, j) => mix(v, grey[j] * dark, a)); });
  }
  // The sun sinks behind the hills through dusk; then the moon comes up.
  sun() {
    const d = clamp(this.now.day), x = 0.63;
    if (d < 0.74) return [x - 0.05 * d, mix(0.74, 0.11, Math.pow(d / 0.74, 0.8))];
    if (d < 0.86) return [x - 0.04, mix(0.11, -0.15, (d - 0.74) / 0.12)];
    return [0.37, mix(-0.15, 0.62, (d - 0.86) / 0.14)];
  }

  draw() {
    if (this.lost) return;
    this.resize();
    const gl = this.gl, q = this.timer;
    // The graphics card's own time for a frame, where the browser gives it: one asked for at a time.
    if (q && this.query && gl.getQueryParameter(this.query, gl.QUERY_RESULT_AVAILABLE)) {
      if (!gl.getParameter(q.GPU_DISJOINT_EXT)) this.gpu = gl.getQueryParameter(this.query, gl.QUERY_RESULT) / 1e6;
      gl.deleteQuery(this.query); this.query = null;
    }
    const time = q && !this.query && (this.query = gl.createQuery());
    if (time) gl.beginQuery(q.TIME_ELAPSED_EXT, time);
    this.paint(null);
    if (time) gl.endQuery(q.TIME_ELAPSED_EXT);
  }
  // Milliseconds since asked last, or null.
  takeGpu() { const g = this.gpu; this.gpu = null; return g; }

  paint(to) {
    const gl = this.gl, T = this.targets, n = this.now, L = LEVELS[this.level], cols = this.colours(), sun = this.sun(), night = clamp((n.day - 0.78) / 0.18);
    const ra = (this.ra ??= new Float32Array(S.RIPPLES * 4)), rb = (this.rb ??= new Float32Array(S.RIPPLES * 4));
    this.ripples.forEach((r, i) => { ra.set([r.x, r.z, r.age, r.amp], i * 4); rb.set([r.level, r.hue, r.vel, r.seed], i * 4); });
    const tex = (pr, name, t, unit) => { const l = pr.u(name); if (!l) return; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(l, unit); };
    const put = (pr, k, v) => { const l = pr.u(k); if (l) gl.uniform1f(l, v); };
    const use = (pr, target, w = target?.w ?? this.w, h = target?.h ?? this.h) => {
      gl.useProgram(pr.p); gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fb : null); gl.viewport(0, 0, w, h);
      const f = (k, v) => put(pr, k, v);
      f("uAspect", this.aspect); f("uTime", this.time); f("uWind", this.wind); f("uDrift", this.drift); f("uCloudDrift", this.cloudDrift);
      f("uCover", n.cover); f("uOpen", this.open || 0); f("uMist", n.mist); f("uNight", night); f("uStorm", n.storm); f("uWarm", n.warm || 0); f("uCalm", this.reduced ? 0.35 : 1);
      f("uFine", L.fine); f("uMorning", clamp(1 - n.day / 0.3)); f("uScale", L.scale);
      if (pr.u("uSun")) gl.uniform2f(pr.u("uSun"), ...sun);
      KEYS.forEach((k, i) => { if (pr.u(k)) gl.uniform3fv(pr.u(k), cols[i]); });
      if (pr.u("uRA")) gl.uniform4fv(pr.u("uRA"), ra);
      if (pr.u("uRB")) gl.uniform4fv(pr.u("uRB"), rb);
      tex(pr, "uBrush", this.brush, 0);
      if (target !== T.water) { tex(pr, "uWater", T.water.tex, 2); tex(pr, "uRings", T.water.tex2, 3); }
      if (target !== T.under) tex(pr, "uUnder", T.under.tex, 1);
      if (target !== T.sky) tex(pr, "uSky", T.sky.tex, 4);
    };
    const P = this.prog, all = () => gl.drawArrays(gl.TRIANGLES, 0, 3), many = (c, v = 4, mode = gl.TRIANGLE_STRIP) => gl.drawArraysInstanced(mode, 0, v, c);
    gl.bindVertexArray(this.empty);
    gl.disable(gl.BLEND);
    // Unbound first: these are about to be drawn into.
    for (let i = 1; i < 8; i++) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, null); }
    use(P.water, T.water); all();
    use(P.sky, T.sky); gl.uniform1i(P.sky.u("uSteps"), L.steps); all();
    use(P.under, T.under); all();
    use(P.rays, T.rays); all();
    use(P.paint, T.paint); tex(P.paint, "uTex", T.under.tex, 1); all();

    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    // A narrow screen shows less of the scene, so it needs fewer strokes of the same size.
    const layer = (pr, count) => { const c = Math.round(count * clamp(this.aspect / 1.78, 0.35, 1.3)); use(pr, T.paint); put(pr, "uN", c); many(c); };
    const alive = (mode, count, amount) => { if (amount < 0.01) return; use(P.life, T.paint); gl.uniform1i(P.life.u("uMode"), mode); put(P.life, "uAmount", amount); put(P.life, "uSpark", this.spark); gl.uniform4f(P.life.u("uFlock"), this.flock.x, this.flock.y, this.flock.t, this.flock.on); many(Math.round(count * L.life)); };
    layer(P.skyS, L.sky);
    alive(5, 620, night);
    alive(0, 38 / L.life, this.flock.on);
    layer(P.hillS, L.hill); layer(P.waterS, L.water);
    use(P.ringS, T.paint); put(P.ringS, "uScale", 1); many(S.RIPPLES * S.RING_STROKES);
    use(P.noteS, T.paint); many(S.RIPPLES * S.DAUBS);
    alive(3, 260, clamp(n.storm * 1.2 - 0.15));

    gl.bindVertexArray(this.padVAO);
    use(P.pad, T.paint); put(P.pad, "uShadow", 1); many(this.pads.length); put(P.pad, "uShadow", 0); many(this.pads.length);
    use(P.lily, T.paint); many(this.pads.length, 90, gl.TRIANGLES);

    this.reeds.forEach((e, i) => this.reedData.set([e.x, e.h, e.bend, e.w], i * 4));
    gl.bindVertexArray(this.reedVAO); gl.bindBuffer(gl.ARRAY_BUFFER, this.reedBuffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.reedData);
    use(P.reed, T.paint); many(this.reeds.length, 24);
    gl.bindVertexArray(this.empty);

    this.strands.forEach((e, i) => this.strandData.set([e.x, e.y, e.len, e.bend], i * 4));
    use(P.willow, T.paint); gl.uniform4fv(P.willow.u("uSt"), this.strandData); put(P.willow, "uLeaves", L.leaves); many(L.strands * (L.leaves + 5));
    const dusk = clamp((n.day - 0.5) / 0.25), calm = this.reduced ? 0.3 : 1;
    alive(4, 70, clamp(0.12 + this.wind * 1.3 - n.storm * 0.35) * (1 - 0.7 * night) * calm);
    alive(1, 110, dusk * (1 - clamp(n.storm * 1.6)));
    alive(2, 1500, clamp(n.storm * 1.25 - 0.15) * calm);

    gl.disable(gl.BLEND);
    use(P.finish, to, this.w, this.h); tex(P.finish, "uTex", T.paint.tex, 5); tex(P.finish, "uThick", T.paint.tex2, 6); tex(P.finish, "uRays", T.rays.tex, 7);
    const fading = !to && this.fade > 0;
    tex(P.finish, "uOld", fading ? this.old.old.tex : this.brush, 8); put(P.finish, "uFade", fading ? this.fade * this.fade * (3 - 2 * this.fade) : 0);
    put(P.finish, "uRelief", L.relief); put(P.finish, "uRay", 1.1 * L.rays); gl.uniform2f(P.finish.u("uPx"), this.w, this.h);
    all();
  }
}
