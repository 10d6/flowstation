// Lake under clouds. Holds the scene's state, moves it, and draws it.
// A world gets the same few inputs from any instrument: note, release, pedal,
// and a Feel (feel.js). Nothing here knows about sound or phrases.
import { hash, vnoise } from "./noise.js";
import * as S from "./shaders.js";

const HZ = 0.49, K = 0.5;
const COUNTS = { sky: 5600, hill: 2200, water: 10500 };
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
  constructor(canvas, { reducedMotion = false, quality = 1 } = {}) {
    this.canvas = canvas;
    const gl = (this.gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, powerPreference: "high-performance" }));
    if (!gl) throw new Error("WebGL 2 isn't available");
    this.quality = quality;
    this.reduced = reducedMotion;
    this.time = 40; this.drift = 0; this.cloudDrift = 3; this.wind = 0.2;
    this.settings = { ...MOODS.soothing };
    this.now = { ...this.settings };
    this.ripples = Array.from({ length: S.RIPPLES }, () => ({ x: 0, z: 2, age: 0, amp: 0, level: 0, hue: 0, vel: 0, seed: 0, key: -1, held: false }));
    this.pedal = false;
    this.lanterns = [];
    this.build();
    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener("webglcontextrestored", () => { this.lost = false; this.build(); this.size = null; });
  }

  // ---- what happens in it --------------------------------------------------
  setMood(id) { Object.assign(this.settings, MOODS[id]); }

  // at: optional { x, y } on screen (0..1, y up) for a note played by touching the water.
  // key: what release() will name it by.
  note(note, vel, at, key = note) {
    const v = vel / 127, aspect = this.aspect || 1.6;
    let r = this.ripples.reduce((a, b) => (b.level * b.amp < a.level * a.amp ? b : a));
    let sx = (clamp((note - 21) / 87) - 0.5) * aspect * 0.84 + (Math.random() - 0.5) * 0.05, z = 1.3 + Math.pow(Math.random(), 1.4) * mix(1.9, 1, v);
    if (at) { sx = (at.x - 0.5) * aspect; z = K / Math.max(0.05, HZ - at.y); }
    Object.assign(r, { x: sx * z, z, age: 0, amp: 0.3 + 1.05 * Math.pow(v, 1.4), level: 1, hue: clamp((note - 30) / 66), vel: v, seed: Math.random(), key, held: true });
    // Hard notes shove the nearest reeds.
    for (const e of this.reeds) { const d = e.x * aspect - (sx + aspect / 2); e.v += Math.sign(d || 1) * v * v * 1.5 * Math.exp(-d * d * 14); }
  }
  release(key) { for (const r of this.ripples) if (r.key === key) r.held = false; }
  setPedal(on) { this.pedal = on; }

  // list: [{ id, kept, seconds, live, playing }], newest first.
  setLanterns(list) {
    const before = new Map(this.lanterns.map((l) => [l.id, l]));
    let kept = 0, loose = 0;
    const next = list.map((d) => {
      const l = before.get(d.id) || { id: d.id, glow: 0, keep: 0, play: 0, seed: Math.random(), vx: 0, vz: 0, fresh: true };
      before.delete(d.id);
      const k = d.kept ? kept++ : loose++;
      return Object.assign(l, d, { slot: k, gone: d.kept ? k > 6 : k > 6 });
    });
    this.lanterns = next.concat([...before.values()].filter((l) => l.glow > 0.02).map((l) => Object.assign(l, { gone: true }))).slice(0, S.LANTERNS);
  }

  height(x, z) {
    const g = 0.25 + 1.1 * this.gust(x, z) ** 2, amp = (0.0035 + 0.017 * this.wind) * g;
    let h = 0;
    for (let i = 0; i < 4; i++) { const an = 1.05 + Math.sin(i * 2.4) * 0.75, k = 5 * 1.62 ** i; h += Math.sin((Math.cos(an) * x + Math.sin(an) * z) * k - this.time * Math.sqrt(k) * 1.05 + i * 1.7) * amp * 0.66 ** i; }
    for (const r of this.ripples) {
      if (r.level < 0.02) continue;
      const d = Math.hypot(x - r.x, z - r.z), f = 0.62 * r.age;
      if (d > f) continue;
      h += Math.sin(mix(13, 21, r.hue) * (d - f)) * Math.exp(-(f - d) * mix(1.1, 0.6, r.vel)) / Math.sqrt(1 + d * 5) * Math.min(1, 0.3 + r.age * 1.5) * r.level * r.amp * 0.027;
    }
    return h;
  }
  gust(x, z) { return vnoise(x * 0.55 - this.drift, z * 0.35 + this.drift * 0.13); }
  project(x, y, z) { return { x: x / z / this.aspect + 0.5, y: HZ + (y - K) / z }; }

  step(dt, feel) {
    const s = this.settings, n = this.now, calm = this.reduced ? 0.35 : 1;
    // The day moves on as you play: about a quarter of the way round in ten minutes.
    const day = s.day >= 0.99 ? 1 : Math.min(0.97, s.day + (s.hold ? 0 : feel.played / 2400));
    n.day = ease(n.day, day, dt, 5);
    n.cover = ease(n.cover, clamp(s.cover - 0.1 * feel.open + 0.1 * Math.max(0, -feel.warmth) - 0.06 * Math.max(0, feel.warmth) + 0.05 * Math.max(0, -feel.depth)), dt, 6);
    n.mist = ease(n.mist, clamp(s.mist * (1 - 0.65 * feel.energy)), dt, 5);
    n.storm = ease(n.storm, clamp(s.storm * (1 - 0.45 * feel.open)), dt, 6);
    n.warm = ease(n.warm || 0, feel.warmth, dt, 4);
    this.wind = ease(this.wind, clamp(s.wind * 0.75 + feel.energy * 0.62) * (this.reduced ? 0.4 : 1), dt, 0.7);
    this.open = feel.open;
    this.time += dt * (this.reduced ? 0.5 : 1);
    this.drift += dt * (0.05 + 0.5 * this.wind) * calm;
    this.cloudDrift -= dt * (0.012 + 0.036 * this.wind) * calm;

    for (const r of this.ripples) {
      if (r.level < 0.003) { r.level = 0; continue; }
      r.age += dt;
      r.level *= Math.exp(-dt / (r.held ? 4.2 : this.pedal ? 2.8 : 0.62));
    }

    // Reeds: springs, pushed by the same gusts that cross the water.
    const steps = Math.max(1, Math.ceil(dt / 0.012)), h = dt / steps;
    for (const e of this.reeds) {
      const push = (this.gust(e.x * 2.4, 1 + e.depth) * 1.25 - 0.22) * (0.1 + 0.95 * this.wind) + Math.sin(this.time * e.rate + e.seed * 9) * 0.02 * (1 + 3 * this.wind);
      for (let i = 0; i < steps; i++) { e.v += ((push - e.bend) * e.k - e.v * e.c) * h; e.bend += e.v * h; }
    }

    // Lanterns: kept ones moor to the left, the rest drift off to the right.
    for (const l of this.lanterns) {
      const u = l.kept ? 0.4 - l.slot * 0.058 : 0.5 + l.slot * 0.068, z = l.kept ? 1.9 + (l.slot % 3) * 0.34 + l.slot * 0.05 : 1.75 + l.slot * 0.33 + (l.slot % 2) * 0.12;
      const tx = (u - 0.5) * this.aspect * z;
      if (l.fresh) { l.x = tx; l.z = z; l.fresh = false; }
      const g = (this.gust(l.x, l.z) - 0.5) * 0.12 * (0.3 + this.wind);
      l.vx += ((tx + g - l.x) * 1.4 - l.vx * 2.2) * dt; l.vz += ((z - l.z) * 1.4 - l.vz * 2.2) * dt;
      l.x += l.vx * dt; l.z += l.vz * dt;
      l.glow = ease(l.glow, l.gone ? 0 : l.live ? 0.55 : l.kept ? 1 : Math.max(0.28, 0.85 - l.slot * 0.11), dt, 0.9);
      l.keep = ease(l.keep, l.kept ? 1 : 0, dt, 0.8);
      l.play = ease(l.play, l.playing ? 1 : 0, dt, 0.25);
      l.lift = this.height(l.x, l.z) * 1.2;
      l.size = ease(l.size ?? 0.3, 0.75 + 0.35 * clamp(Math.log2(1 + l.seconds) / 6), dt, 1.2);
      l.at = this.project(l.x, l.lift + 0.05 * l.size, l.z);
    }
    this.lanterns = this.lanterns.filter((l) => !l.gone || l.glow > 0.02);
  }

  // ---- drawing -------------------------------------------------------------
  build() {
    const gl = this.gl;
    const compile = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const program = (vs, fs) => {
      const p = gl.createProgram(), a = compile(gl.VERTEX_SHADER, vs), b = compile(gl.FRAGMENT_SHADER, fs);
      gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`shader: ${gl.getShaderInfoLog(a) || ""}${gl.getShaderInfoLog(b) || ""}${gl.getProgramInfoLog(p) || ""}`);
      const loc = new Map();
      return { p, u: (n) => { if (!loc.has(n)) loc.set(n, gl.getUniformLocation(p, n)); return loc.get(n); } };
    };
    this.prog = {
      sky: program(S.fullVS, S.skyFS), under: program(S.fullVS, S.underFS), paint: program(S.fullVS, S.paintFS), finish: program(S.fullVS, S.finishFS),
      skyS: program(S.skyStrokeVS, S.strokeFS), hillS: program(S.hillStrokeVS, S.strokeFS), waterS: program(S.waterStrokeVS, S.strokeFS),
      ringS: program(S.ringStrokeVS, S.strokeFS), noteS: program(S.noteStrokeVS, S.strokeFS), lantern: program(S.lanternVS, S.strokeFS), reed: program(S.reedVS, S.strokeFS),
    };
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
    const gl = this.gl, box = this.canvas.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    let w = Math.max(2, box.width * dpr), h = Math.max(2, box.height * dpr);
    const k = Math.min(1, Math.sqrt((2.6e6 * this.quality) / (w * h)));
    w = Math.round(w * k); h = Math.round(h * k);
    this.aspect = box.width / Math.max(1, box.height);
    const key = `${w}x${h}`;
    if (this.size === key) return;
    this.size = key; this.w = w; this.h = h;
    this.canvas.width = w; this.canvas.height = h;
    if (this.targets) for (const t of Object.values(this.targets)) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); }
    const target = (tw, th) => {
      const tex = gl.createTexture(), fb = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, tw, th);
      for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      return { tex, fb, w: tw, h: th };
    };
    const sw = Math.round(clamp(220 * this.aspect, 200, 480)), uh = 360, uw = Math.round(clamp(uh * this.aspect, 240, 760));
    this.targets = { sky: target(sw, 230), under: target(uw, uh), paint: target(w, h) };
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
    const gl = this.gl, T = this.targets, n = this.now, cols = this.colours(), sun = this.sun();
    const ra = (this.ra ??= new Float32Array(S.RIPPLES * 4)), rb = (this.rb ??= new Float32Array(S.RIPPLES * 4));
    this.ripples.forEach((r, i) => { ra.set([r.x, r.z, r.age, r.amp], i * 4); rb.set([r.level, r.hue, r.vel, r.seed], i * 4); });
    const use = (pr, target, w = target?.w ?? this.w, h = target?.h ?? this.h) => {
      gl.useProgram(pr.p); gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fb : null); gl.viewport(0, 0, w, h);
      const f = (k, v) => { const l = pr.u(k); if (l) gl.uniform1f(l, v); };
      f("uAspect", this.aspect); f("uTime", this.time); f("uWind", this.wind); f("uDrift", this.drift); f("uCloudDrift", this.cloudDrift);
      f("uCover", n.cover); f("uOpen", this.open || 0); f("uMist", n.mist); f("uNight", clamp((n.day - 0.78) / 0.18)); f("uStorm", n.storm); f("uWarm", n.warm || 0); f("uCalm", this.reduced ? 0.35 : 1);
      if (pr.u("uSun")) gl.uniform2f(pr.u("uSun"), ...sun);
      KEYS.forEach((k, i) => { if (pr.u(k)) gl.uniform3fv(pr.u(k), cols[i]); });
      if (pr.u("uRA")) gl.uniform4fv(pr.u("uRA"), ra);
      if (pr.u("uRB")) gl.uniform4fv(pr.u("uRB"), rb);
    };
    const tex = (pr, name, t, unit) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(pr.u(name), unit); };
    const P = this.prog;
    gl.bindVertexArray(this.empty);
    gl.disable(gl.BLEND);
    use(P.sky, T.sky); gl.drawArrays(gl.TRIANGLES, 0, 3);
    use(P.under, T.under); tex(P.under, "uSky", T.sky.tex, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
    use(P.paint, T.paint); tex(P.paint, "uTex", T.under.tex, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const q = clamp(0.35 + 0.65 * this.quality, 0.35, 1);
    // A narrow screen shows less of the scene, so it needs fewer strokes of the same size.
    const layer = (pr, count) => { const c = Math.round(count * q * clamp(this.aspect / 1.78, 0.35, 1.3)); use(pr, T.paint); tex(pr, "uBrush", this.brush, 0); tex(pr, "uUnder", T.under.tex, 1); gl.uniform1f(pr.u("uScale"), 1 / Math.sqrt(q)); gl.uniform1f(pr.u("uN"), c); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, c); };
    layer(P.skyS, COUNTS.sky); layer(P.hillS, COUNTS.hill); layer(P.waterS, COUNTS.water);
    use(P.ringS, T.paint); tex(P.ringS, "uBrush", this.brush, 0); tex(P.ringS, "uUnder", T.under.tex, 1); gl.uniform1f(P.ringS.u("uScale"), 1); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, S.RIPPLES * S.RING_STROKES);
    use(P.noteS, T.paint); tex(P.noteS, "uBrush", this.brush, 0); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, S.RIPPLES * S.DAUBS);

    if (this.lanterns.length) {
      const la = new Float32Array(S.LANTERNS * 4), lb = new Float32Array(S.LANTERNS * 4);
      [...this.lanterns].sort((a, b) => b.z - a.z).forEach((l, i) => { la.set([l.x, l.lift, 0, 0], i * 4); la[i * 4 + 1] = l.z; la[i * 4 + 2] = l.lift; la[i * 4 + 3] = l.size * 1.45; lb.set([l.glow, l.keep, l.seed, l.play], i * 4); });
      use(P.lantern, T.paint); tex(P.lantern, "uBrush", this.brush, 0); gl.uniform4fv(P.lantern.u("uLA"), la); gl.uniform4fv(P.lantern.u("uLB"), lb);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.lanterns.length * 12);
    }

    this.reeds.forEach((e, i) => this.reedData.set([e.x, e.h, e.bend, e.w], i * 4));
    gl.bindVertexArray(this.reedVAO); gl.bindBuffer(gl.ARRAY_BUFFER, this.reedBuffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.reedData);
    use(P.reed, T.paint); tex(P.reed, "uBrush", this.brush, 0); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 24, this.reeds.length);

    gl.disable(gl.BLEND); gl.bindVertexArray(this.empty);
    use(P.finish, null, this.w, this.h); tex(P.finish, "uTex", T.paint.tex, 0); tex(P.finish, "uBrush", this.brush, 1); gl.uniform2f(P.finish.u("uPx"), this.w, this.h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
