// The lake as a photograph: the same place, weather and inputs as lake.js,
// drawn from how light behaves (photo-shaders.js). A note is a finger in the
// water: low notes send long waves, high ones short.
import { hash, vnoise } from "./noise.js";
import { MOODS, ease, turned, weather, windTo } from "./moods.js";
import { growReeds, growStrands, sway } from "./plants.js";
import { STARS } from "./stars.js";
import * as S from "./photo-shaders.js";

const TAN = 0.89, EYE = 1.6, HZ = 0.5, GY = 0.34, POOL = 512, STEP = 1 / 120, SPEED = 0.95, DROPS = 24;
const LEVELS = [
  { px: 0.9e6, plate: 1152, cloud: 320, steps: 26, sun: 9, taps: 1, land: 1024, reach: 150, fine: 36, strands: 18, leaves: 16, stars: 22000 },
  { px: 2.1e6, plate: 1664, cloud: 448, steps: 38, sun: 15, taps: 3, land: 2048, reach: 220, fine: 56, strands: 26, leaves: 22, stars: 34000 },
  { px: 3.8e6, plate: 2304, cloud: 640, steps: 52, sun: 24, taps: 5, land: 2048, reach: 300, fine: 80, strands: 34, leaves: 28, stars: 52000 },
  { px: 6e6, plate: 3072, cloud: 896, steps: 68, sun: 36, taps: 8, land: 2048, reach: 380, fine: 110, strands: 40, leaves: 34, stars: 1e6 },
];
const mix = (a, b, t) => a + (b - a) * t, clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); }, rad = Math.PI / 180;

// The light left after the air, for a sun this high (radians).
function through(el, haze) {
  if (el < -0.02) return [0, 0, 0];
  const R = 6371, y = R + 0.3, s = Math.sin(Math.max(el, 0.002)), far = -y * s + Math.sqrt(y * y * s * s + (R + 60) ** 2 - y * y);
  let r = 0, m = 0, o = 0;
  for (let i = 0; i < 40; i++) { const a = (i / 40) ** 2 * far, b = ((i + 1) / 40) ** 2 * far, t = (a + b) / 2, h = Math.sqrt(y * y + t * t + 2 * y * t * s) - R; r += Math.exp(-h / 8) * (b - a); m += Math.exp(-h / 1.3) * (b - a); o += Math.max(0, 1 - Math.abs(h - 25) / 15) * (b - a); }
  const k = smooth(-0.02, 0.02, el);
  return [[5.8e-3, 0.65e-3], [13.5e-3, 1.88e-3], [33.1e-3, 0.085e-3]].map(([br, bo]) => k * Math.exp(-(br * r + haze * 1.1 * m + bo * o)));
}

// Which way the night sky is turned: a matrix from directions here to galactic
// ones. It turns on an axis of its own, not the Earth's, 8 degrees from the
// galaxy's pole, so the Milky Way always stands in view, setting to the right.
const SKY = (() => {
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], el = 15 * rad, az = 6 * rad, tilt = 55 * rad, off = 8 * rad;
  const P = [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)], right = [Math.cos(az), 0, -Math.sin(az)], up = cross(P, right);
  const G = up.map((v, i) => v * Math.cos(tilt) + right[i] * Math.sin(tilt)), A = G.map((v, i) => v * Math.cos(off) + P[i] * Math.sin(off));
  return { axes: [P, cross(P, G), G], A, cross };
})();
export function skyAt(turn) {
  const c = Math.cos(turn), s = Math.sin(turn), { A } = SKY;
  const [x, y, z] = SKY.axes.map((v) => { const k = SKY.cross(A, v), t = (A[0] * v[0] + A[1] * v[1] + A[2] * v[2]) * (1 - c); return v.map((e, i) => e * c + k[i] * s + A[i] * t); });
  return [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];   // by columns
}

// The catalogue ends where eyes do. A camera sees on: these are made up, crowded
// along the Milky Way, and too faint to be missed or recognised.
function withFaint(real, n = 56000) {
  const out = new Uint8Array(real.length + n * 6), v = new DataView(out.buffer), r = (i, k) => hash(i % 997 + k * 13, Math.floor(i / 997) + k * 131);
  out.set(real);
  for (let i = 0, at = real.length; i < n; i++, at += 6) {
    const spread = r(i, 1) < 0.3 ? 0.16 : 0.055, side = r(i, 2) < 0.5 ? -1 : 1, l = r(i, 3) < 0.45 ? 0.5 + (r(i, 4) + r(i, 5) + r(i, 6) - 1.5) * 0.3 : r(i, 4);
    const b = r(i, 7) < 0.18 ? Math.asin(r(i, 8) * 2 - 1) / Math.PI : (side * spread * -Math.log(1 - r(i, 8) * 0.995)) / Math.PI;
    v.setUint16(at, Math.round(clamp(l) * 65535), true); v.setUint16(at + 2, Math.round(clamp(0.5 + b) * 65535), true); out[at + 4] = (9.3 + 1.9 * Math.sqrt(r(i, 9))) * 22.8; out[at + 5] = (0.5 + 0.2 + r(i, 10)) * 80;
  }
  return out;
}

export class Photo {
  constructor(canvas, { reducedMotion = false } = {}) {
    this.canvas = canvas;
    const gl = (this.gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, powerPreference: "high-performance" }));
    if (!gl) throw new Error("WebGL 2 isn't available");
    this.reduced = reducedMotion;
    this.level = 1; this.fade = 0;
    this.time = 40; this.drift = [2.6, 0]; this.slow = [2.6, 0]; this.shift = [0, 0]; this.rush = 0; this.turning = 0; this.sky = -0.2; this.blow = 0; this.wind = 0.2; this.frame = 0;
    this.settings = { ...MOODS.soothing }; this.now = { ...this.settings };
    this.glow = 0; this.shine = 0; this.open = 0; this.response = 1; this.pedal = false;
    this.ripples = Array.from({ length: DROPS }, () => ({ x: 0, z: 5, age: 0, level: 0, amp: 0, long: 0.4, key: -1, held: false, hit: 0 }));
    this.owed = 0; this.clouds = 0;
    this.build();
    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener("webglcontextrestored", () => { this.lost = false; this.fade = 0; this.build(); this.size = null; });
  }

  // ---- what happens in it --------------------------------------------------
  setMood(id) { Object.assign(this.settings, MOODS[id]); }
  setDetail(level) {
    if (level === this.level) return;
    if (this.ready && !this.lost && this.frameT) this.keepOld();
    this.level = level; this.size = null;
  }
  note(note, vel, at, key = note) {
    const v = vel / 127, k = this.response, aspect = this.aspect || 1.6, r = this.ripples.reduce((a, b) => (b.level < a.level ? b : a));
    let sx = (clamp((note - 21) / 87) - 0.5) * aspect * 0.8 + (Math.random() - 0.5) * 0.06, z = 4.3 + Math.pow(Math.random(), 1.3) * 4.2;
    if (at) { sx = (at.x - 0.5) * aspect; z = clamp(EYE / (Math.max(0.03, HZ - at.y) * TAN), 3, 17); }
    // Only a click, or a note while it rains, touches the water; the reeds feel them all.
    const wet = at ? 1 : clamp((this.now.storm * 1.3 - 0.2) * 1.6);
    const force = wet * (0.25 + 0.95 * Math.pow(v, 1.3)) * mix(0.3, 1, Math.min(1, k)) * Math.max(1, 0.5 + 0.5 * k);
    if (wet > 0.05) Object.assign(r, { x: clamp(sx * TAN * z, -7.4, 7.4), z, age: 0, level: 1, amp: force, long: mix(0.95, 0.24, clamp((note - 28) / 66)), key, held: true, hit: 1, slow: false });
    for (const e of this.reeds) { const d = e.x * aspect - (sx + aspect / 2); e.v += Math.sign(d || 1) * v * v * 1.1 * k * Math.exp(-d * d * 14); }
  }
  release(key) { for (const r of this.ripples) if (r.key === key) r.held = false; }
  setPedal(on) { this.pedal = on; }
  kept() {
    this.glow = 1;
    const r = this.ripples.reduce((a, b) => (b.level < a.level ? b : a));
    Object.assign(r, { x: 0, z: 6, age: 0, level: 1, amp: 0.9, long: 1.3, key: -1, held: false, hit: 1, slow: true });
  }

  gust(x, z) { return vnoise(x * 0.55 - this.blow, z * 0.35 + this.blow * 0.13); }
  step(dt, feel) {
    const s = this.settings, n = this.now, calm = this.reduced ? 0.35 : 1;
    weather(n, s, feel, dt, this.shine);
    this.wind = ease(this.wind, windTo(s, feel) * (this.reduced ? 0.4 : 1), dt, 0.9);
    this.rush = ease(this.rush, feel.pace * feel.pace * (this.reduced ? 0.15 : 1), dt, 0.6);
    // The stars turn too, but as something far heavier: slow to start, slow to stop, and well behind the clouds.
    this.turning = ease(this.turning, 0.0009 + 0.03 * Math.pow(feel.pace, 1.4), dt, 2.2); this.sky = (this.sky + dt * this.turning * (this.reduced ? 0.15 : 1)) % (Math.PI * 2);
    this.response = feel.response;
    this.glow *= Math.exp(-dt / 2.5); this.shine = ease(this.shine, this.glow, dt, 0.35);
    this.open = clamp((feel.open + 0.3 * this.shine) * (1 - 0.45 * this.now.storm));
    if (this.fade > 0) { this.fade = Math.max(0, this.fade - dt / 1.4); if (!this.fade) { this.free(this.old); this.old = null; } }
    this.time += dt * (this.reduced ? 0.5 : 1);
    this.blow += dt * (0.05 + 0.5 * this.wind + 0.35 * this.rush) * calm;
    // Clouds cross slowly in a quiet sky and race, as if hours were passing, when the notes come fast.
    // Mist and gusts keep to the wind. The cloud noise repeats every 1000, so the drift never needs to grow.
    const by = [-dt * (0.014 + 0.05 * this.wind) * calm, -dt * (0.004 + 0.01 * this.wind) * calm];
    for (const i of [0, 1]) { this.slow[i] += by[i]; const d = by[i] - dt * [1.3, 0.3][i] * this.rush; this.shift[i] += d; this.drift[i] = (this.drift[i] + d) % 1000; }
    for (const w of this.waves) w.phase = (w.phase - dt * w.speed * (this.reduced ? 0.5 : 1)) % (Math.PI * 2);
    for (const r of this.ripples) { if (r.level < 0.004) { r.level = 0; continue; } r.level *= Math.exp(-dt / (r.held || r.slow ? 4.2 : this.pedal ? 2.6 : 0.4)); }
    this.owed = Math.min(this.owed + dt, STEP * 6);
    sway(this.reeds, this.strands, dt, { gust: (x, z) => this.gust(x, z), wind: this.wind, time: this.time });
  }

  // Where the light is. The sun goes down behind the mountains; later the moon rises.
  light() {
    const d = clamp(this.now.day), haze = 0.006 + 0.017 * this.now.mist + 0.016 * this.now.storm, keys = [[0, 23], [0.06, 21.5], [0.36, 10.5], [0.55, 5], [0.74, -2.5], [0.8, -8]];
    if (d < 0.815) {
      let i = 0; while (i < keys.length - 2 && d > keys[i + 1][0]) i++;
      const el = mix(keys[i][1], keys[i + 1][1], clamp((d - keys[i][0]) / (keys[i + 1][0] - keys[i][0]))), k = 20 * smooth(0.815, 0.77, d);
      // Under a storm the light comes from high in the cloud, grey, with no sun to see; open playing lets the low sun back in.
      // It's hidden before the light moves, so it's never seen to climb.
      const heavy = smooth(0.56, 0.82, this.now.storm), hid = smooth(0.42, 0.56, this.now.storm), dim = 1 - 0.82 * hid;
      return { el: mix(el, Math.max(el, 34), heavy) * rad, az: turned(this.now.turn ?? 1, [mix(56, 9, smooth(0.05, 0.36, d)), 66, 148]) * rad, raw: [k * dim, k * dim, k * dim], disc: 900 * (1 - hid), haze };
    }
    const el = mix(-3, 19, smooth(0.815, 1, d)) * rad, k = 0.034 * smooth(0.815, 0.89, d);
    return { el, az: turned(this.now.turn ?? 1, [-8, -62, -150]) * rad, raw: [k * 0.76, k * 0.9, k * 1.14], disc: 110, haze };
  }

  // Gone for good: gives everything back at once.
  end() { this.lost = true; this.gl.getExtension("WEBGL_lose_context")?.loseContext(); }

  // ---- making ready ----------------------------------------------------------
  build() {
    const gl = this.gl;
    if (!gl.getExtension("EXT_color_buffer_float")) throw new Error("This graphics card can't draw the photograph");
    gl.getExtension("OES_texture_float_linear");
    this.aniso = gl.getExtension("EXT_texture_filter_anisotropic");
    this.timer = gl.getExtension("EXT_disjoint_timer_query_webgl2"); this.query = null; this.gpu = null;
    const compile = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; }, all = [];
    const program = (vs, fs) => { const p = gl.createProgram(), a = compile(gl.VERTEX_SHADER, vs), b = compile(gl.FRAGMENT_SHADER, fs), loc = new Map(); gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p); all.push([p, a, b]); return { p, u: (n) => { if (!loc.has(n)) loc.set(n, gl.getUniformLocation(p, n)); return loc.get(n); } }; };
    this.prog = {};
    for (const k of ["noise", "land", "view", "viewLow", "bed", "air", "shade", "cloud", "plate", "wave", "pool", "water", "down", "up", "meter", "develop", "galaxy"]) this.prog[k] = program(S.FULL, S[`${k}FS`]);
    for (const k of ["leaf", "reed", "rain"]) this.prog[k] = program(S[`${k}VS`], S.leafFS);
    this.prog.star = program(S.starVS, S.starFS);
    this.unchecked = all; this.parallel = gl.getExtension("KHR_parallel_shader_compile");
    this.empty = gl.createVertexArray();
    const F = gl.RGBA16F;
    this.noise = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, this.noise); gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGBA8, 128, 128, 128);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, p, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    this.noiseFB = gl.createFramebuffer();
    this.fixed = {
      bed: this.target(1024, 1024, { format: gl.RGBA8, mip: true, repeat: true }), air: this.target(192, 96, { format: F, mip: true }), shade: this.target(320, 320, { format: gl.RGBA8 }),
      galaxy: this.target(3072, 768, { format: gl.RGBA8, repeat: true }),
      wave: this.target(256, 256, { n: 2, format: F, mip: true, repeat: true }), fine: this.target(256, 256, { n: 2, format: F, mip: true, repeat: true }),
      pool: this.target(POOL, POOL, { format: F }), pool2: this.target(POOL, POOL, { format: F }), meter: this.target(1, 1, { format: F, near: true }), meter2: this.target(1, 1, { format: F, near: true }),
    };
    this.metered = false; this.land = null; this.view = this.frameT = null; this.plate = null; this.ready = false;

    // Two tiles of waves, 41 and 5.3 metres across, that don't line up.
    this.waves = [];
    for (const [tile, size] of [[0, 41], [1, 5.3]]) for (let i = 0; i < S.WAVES; i++) {
      const f = (i + 0.5) / S.WAVES, m = 3 + 38 * Math.pow(f, 1.5), a = 0.5 + (Math.random() + Math.random() + Math.random() - 1.5) * 1.75, x = Math.round(Math.cos(a) * m), y = Math.round(Math.sin(a) * m) || 1, k = (Math.hypot(x, y) * 2 * Math.PI) / size;
      this.waves.push({ tile, x, y, k, share: Math.pow(m, -0.55), speed: Math.sqrt(9.81 * k + 7.4e-5 * k ** 3), phase: Math.random() * 6.28 });
    }
    for (const t of [0, 1]) { const w = this.waves.filter((x) => x.tile === t), sum = Math.sqrt(w.reduce((a, x) => a + x.share ** 2 / 2, 0)); for (const x of w) x.share /= sum; }

    this.reeds = growReeds(); this.strands = growStrands(44); this.strandData = new Float32Array(44 * 4);
    this.reedVAO = gl.createVertexArray(); gl.bindVertexArray(this.reedVAO);
    const attr = (i, data, usage) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, usage); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(i, 1); return b; };
    this.reedData = new Float32Array(this.reeds.length * 4); this.reedBuffer = attr(0, this.reedData, gl.DYNAMIC_DRAW);
    attr(1, new Float32Array(this.reeds.flatMap((e) => [e.seed, e.lean, e.depth, e.head])), gl.STATIC_DRAW);
    const raw = withFaint(Uint8Array.from(atob(STARS), (c) => c.charCodeAt(0))), sb = gl.createBuffer(); this.starCount = raw.length / 6;
    this.starVAO = gl.createVertexArray(); gl.bindVertexArray(this.starVAO); gl.bindBuffer(gl.ARRAY_BUFFER, sb); gl.bufferData(gl.ARRAY_BUFFER, raw, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.UNSIGNED_SHORT, true, 6, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.UNSIGNED_BYTE, true, 6, 4);
    gl.bindVertexArray(null);

    // The slow work, in pieces small enough that no frame is held up by one.
    this.jobs = [() => this.check()];
    for (let i = 0; i < 128; i += 4) this.jobs.push(() => { for (let k = i; k < i + 4; k++) { gl.bindFramebuffer(gl.FRAMEBUFFER, this.noiseFB); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, this.noise, 0, k); this.use(this.prog.noise, null, { fb: this.noiseFB, w: 128, h: 128 }); this.f("uSlice", (k + 0.5) / 128); this.all(); } });
    this.strips(24, this.prog.galaxy, () => this.fixed.galaxy);
    this.strips(8, this.prog.bed, () => this.fixed.bed);
    this.jobs.push(() => this.mips(this.fixed.bed));
  }
  check() {
    const gl = this.gl;
    for (const [p, a, b] of this.unchecked || []) if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`shader: ${gl.getShaderInfoLog(a) || ""}${gl.getShaderInfoLog(b) || ""}${gl.getProgramInfoLog(p) || ""}`);
    this.unchecked = null;
  }
  strips(n, prog, to, set, jobs = this.jobs) {
    const gl = this.gl;
    for (let i = 0; i < n; i++) jobs.push(() => { const t = to(); this.use(prog, null, t); set?.(); gl.enable(gl.SCISSOR_TEST); const a = Math.floor((t.h * i) / n), b = Math.floor((t.h * (i + 1)) / n); gl.scissor(0, a, t.w, b - a); this.all(); gl.disable(gl.SCISSOR_TEST); });
  }
  // The view of the land, worked out afresh at each size; the last one serves until it's done.
  survey() {
    const gl = this.gl, L = LEVELS[this.level], jobs = [];
    this.jobs = this.jobs.filter((j) => !j.view);
    if (!this.land || this.land.w !== L.land) {
      const land = this.target(L.land, L.land, { format: gl.R32F, near: true });
      this.strips(24, this.prog.land, () => land, null, jobs);
      jobs.push(() => { if (this.land) this.free({ a: this.land }); this.land = land; });
    }
    const w = L.plate, h = Math.round((w * GY) / 2.2), view = this.target(w, h, { n: 2, format: gl.RGBA16F });
    jobs.push(() => { gl.bindFramebuffer(gl.FRAMEBUFFER, view.fb); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); });
    for (const [x, y] of [[-0.375, -0.125], [0.125, -0.375], [0.375, 0.125], [-0.125, 0.375]]) this.strips(14, this.prog.view, () => view, () => {
      gl.enable(gl.BLEND); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE); gl.blendColor(0.25, 0.25, 0.25, 0.25);
      this.tex("uLand", this.land.tex, 1); gl.uniform2f(this.at.u("uJit"), x / w, (y / h) * GY); this.f("uSteps", L.reach); this.f("uFineK", L.fine);
    }, jobs);
    jobs.push(() => { gl.disable(gl.BLEND); const low = this.target(Math.round(w / 6), Math.round(h / 6), { format: gl.RGBA16F }); this.use(this.prog.viewLow, null, low); this.tex("uG0", view.tex, 1); this.tex("uG1", view.tex2, 2); this.all(); if (this.view) this.free(this.view); this.view = { view, low }; this.clouds = 0; this.ready = true; });
    for (const j of jobs) j.view = true;
    this.jobs.push(...jobs);
  }

  resize() {
    const gl = this.gl, L = LEVELS[this.level], box = this.canvas.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    let w = Math.max(2, box.width * dpr), h = Math.max(2, box.height * dpr);
    const k = Math.min(1, Math.sqrt(L.px / (w * h))); w = Math.round(w * k); h = Math.round(h * k);
    this.aspect = box.width / Math.max(1, box.height);
    const key = `${w}x${h}`;
    if (this.level !== this.surveyed) {
      this.surveyed = this.level; this.survey();
      this.free(this.plate); const c = L.cloud, ch = Math.round(c / 2.2), F = gl.RGBA16F;
      this.plate = { plate: this.target(L.plate, Math.round(L.plate / 2.2), { format: F, mip: true }), a: this.target(c, ch, { n: 2, format: F }), b: this.target(c, ch, { n: 2, format: F }) };
      this.clouds = 0;
    }
    if (this.size === key) return;
    this.size = key; this.w = w; this.h = h;
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.free(this.frameT);
    const F = gl.RGBA16F, t = (d) => this.target(Math.max(2, Math.round(w / d)), Math.max(2, Math.round(h / d)), { format: F });
    this.frameT = { hdr: t(1), near: t(2), near4: t(4), nearB: t(2), g1: t(2), g2: t(4), g3: t(8), g4: t(16), g5: t(32), u4: t(16), u3: t(8), u2: t(4), u1: t(2) };
  }
  target(w, h, { n = 1, format = this.gl.RGBA8, mip = false, repeat = false, near = false } = {}) {
    const gl = this.gl, fb = gl.createFramebuffer(), all = [], T = gl.TEXTURE_2D;
    for (let i = 0; i < n; i++) {
      const tex = gl.createTexture(); all.push(tex); gl.bindTexture(T, tex);
      gl.texStorage2D(T, mip ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, format, w, h);
      gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, near ? gl.NEAREST : mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, near ? gl.NEAREST : gl.LINEAR);
      for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(T, p, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
      if (repeat && this.aniso) gl.texParameterf(T, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, T, tex, 0);
    }
    gl.drawBuffers(all.map((_, i) => gl.COLOR_ATTACHMENT0 + i)); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    return { tex: all[0], tex2: all[1], all, fb, w, h };
  }
  free(ts) { for (const t of Object.values(ts || {})) { for (const x of t.all) this.gl.deleteTexture(x); this.gl.deleteFramebuffer(t.fb); } }
  mips(t) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0); for (const x of t.all) { gl.bindTexture(gl.TEXTURE_2D, x); gl.generateMipmap(gl.TEXTURE_2D); } }

  // ---- drawing ---------------------------------------------------------------
  f(k, v) { const l = this.at.u(k); if (l) this.gl.uniform1f(l, v); }
  tex(name, t, unit, kind = this.gl.TEXTURE_2D) { const gl = this.gl, l = this.at.u(name); if (!l) return; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(kind, t); gl.uniform1i(l, unit); }
  all() { this.gl.drawArrays(this.gl.TRIANGLES, 0, 3); }
  // Picks a program and what it draws into, and tells it about the light and the weather.
  use(pr, L, to, w = to ? to.w : this.w, h = to ? to.h : this.h) {
    const gl = this.gl, n = this.now, f = (k, v) => this.f(k, v);
    this.at = pr; gl.useProgram(pr.p); gl.bindVertexArray(this.empty);
    // Nothing may still be bound that's about to be drawn into.
    for (let i = 0; i < 12; i++) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, null); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.fb : null); gl.viewport(0, 0, w, h);
    f("uAspect", this.aspect); f("uTime", this.time); f("uFrame", this.frame % 1024); f("uWindK", this.wind);
    this.tex("uNoise", this.noise, 0, gl.TEXTURE_3D);
    if (!L) return;
    const c = Math.cos(L.el); if (pr.u("uL")) gl.uniform3f(pr.u("uL"), Math.sin(L.az) * c, Math.sin(L.el), Math.cos(L.az) * c);
    if (pr.u("uLC")) gl.uniform3f(pr.u("uLC"), ...L.here); if (pr.u("uLRaw")) gl.uniform3f(pr.u("uLRaw"), ...L.raw);
    f("uDisc", L.disc); f("uNight", L.night); f("uCover", clamp(n.cover + 0.1 * n.storm)); f("uOpen", this.open); f("uStorm", n.storm); f("uHaze", L.haze); f("uMist", n.mist); f("uWarm", n.warm || 0); f("uVeil", n.veil || 0);
    if (pr.u("uDrift")) gl.uniform2f(pr.u("uDrift"), ...(pr === this.prog.plate || pr === this.prog.water ? this.slow : this.drift));
    if (to !== this.fixed.air) this.tex("uAir", this.fixed.air.tex, 1);
    if (to !== this.fixed.shade) this.tex("uShade", this.fixed.shade.tex, 2);
  }

  draw() {
    if (this.lost) return;
    this.resize();
    // The shaders compile by themselves where the browser can; asking too early would hold the page up.
    if (this.unchecked && this.parallel && this.unchecked.some(([p]) => !this.gl.getProgramParameter(p, this.parallel.COMPLETION_STATUS_KHR))) return;
    // Getting ready: one piece a frame while there's a picture to show, several before that.
    for (let i = this.ready ? 1 : 5; i > 0 && this.jobs.length; i--) this.jobs.shift()();
    if (!this.ready) return;
    const gl = this.gl, q = this.timer;
    if (q && this.query && gl.getQueryParameter(this.query, gl.QUERY_RESULT_AVAILABLE)) { if (!gl.getParameter(q.GPU_DISJOINT_EXT)) this.gpu = gl.getQueryParameter(this.query, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(this.query); this.query = null; }
    const time = q && !this.query && !this.jobs.length && (this.query = gl.createQuery());
    if (time) gl.beginQuery(q.TIME_ELAPSED_EXT, time);
    this.expose(null);
    if (time) gl.endQuery(q.TIME_ELAPSED_EXT);
  }
  takeGpu() { const g = this.gpu; this.gpu = null; return g; }
  keepOld() { const old = this.target(this.w, this.h); this.expose(old); this.free(this.old); this.old = { old }; this.fade = 1; }

  expose(to) {
    const gl = this.gl, P = this.prog, X = this.fixed, T = this.frameT, Q = this.plate, V = this.view, LV = LEVELS[this.level], n = this.now, L = this.light();
    L.here = through(L.el, L.haze).map((v, i) => v * L.raw[i] * (1 - 0.35 * n.storm)); L.night = smooth(0.8, 0.95, n.day);
    this.frame++;
    gl.disable(gl.BLEND);
    this.use(P.air, L, X.air); this.all(); this.mips(X.air);
    this.use(P.shade, L, X.shade); this.all();

    // Clouds settle over a dozen frames; a fresh start shows the first one as it is.
    this.use(P.cloud, L, Q.a); this.tex("uView", V.low.tex, 3); this.tex("uWas", Q.b.tex, 4); this.tex("uWas1", Q.b.tex2, 5); this.f("uSteps", LV.steps); this.f("uKeep", this.clouds ? Math.min(0.92, this.clouds / (this.clouds + 1)) : 0); gl.uniform2f(P.cloud.u("uShift"), ...this.shift); this.shift = [0, 0]; this.all();
    this.clouds++; [Q.a, Q.b] = [Q.b, Q.a];

    this.use(P.plate, L, Q.plate); this.tex("uLand", this.land.tex, 3); this.tex("uG0", V.view.tex, 4); this.tex("uG1", V.view.tex2, 5); this.tex("uCloud", Q.b.tex, 6); this.tex("uBeam", Q.b.tex2, 7); this.f("uSunSteps", LV.sun);
    const sky = L.night > 0.01 && skyAt(this.sky); if (sky) { this.tex("uGalaxy", X.galaxy.tex, 8); gl.uniformMatrix3fv(P.plate.u("uSky"), false, sky); } this.all();
    if (sky) {
      this.use(P.star, null, Q.plate); this.f("uNight", L.night); this.f("uWide", Q.plate.w); gl.uniformMatrix3fv(P.star.u("uSky"), false, sky); this.tex("uCloud", Q.b.tex, 6); this.tex("uG1", V.view.tex2, 5);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.bindVertexArray(this.starVAO); gl.drawArrays(gl.POINTS, 0, Math.min(this.starCount, LV.stars)); gl.disable(gl.BLEND); gl.bindVertexArray(this.empty);
    }
    this.mips(Q.plate);

    // Wind waves: their steepness is what the wind sets.
    const w = this.wind, steep = [Math.sqrt(0.00006 + 0.0085 * w * w), Math.sqrt(0.00008 + 0.016 * Math.pow(w, 1.6))];
    for (const [i, t] of [X.wave, X.fine].entries()) { this.use(P.wave, null, t); gl.uniform4fv(P.wave.u("uW"), new Float32Array(this.waves.filter((v) => v.tile === i).flatMap((v) => [v.x, v.y, v.share * steep[i], v.phase]))); this.all(); this.mips(t); }
    this.stir(P.pool, X, n);

    this.use(P.water, L, T.hdr); this.tex("uPlate", Q.plate.tex, 3); this.tex("uWave", X.wave.tex, 4); this.tex("uWave2", X.wave.tex2, 5); this.tex("uFineW", X.fine.tex, 6); this.tex("uFineW2", X.fine.tex2, 7); this.tex("uPool", X.pool.tex, 8); this.tex("uBed", X.bed.tex, 9); this.tex("uCloud", Q.b.tex, 10); this.f("uTaps", LV.taps); this.all();

    // Close to the lens.
    this.use(P.leaf, L, T.near); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.strands.forEach((e, i) => this.strandData.set([e.x, e.y, e.len, e.bend], i * 4)); gl.uniform4fv(P.leaf.u("uSt"), this.strandData); this.f("uLeaves", LV.leaves); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, LV.strands * (LV.leaves + 6));
    const rain = clamp(n.storm * 1.3 - 0.2) * (this.reduced ? 0.4 : 1);
    if (rain > 0.02) { this.use(P.rain, L, T.near); this.f("uAmount", rain); this.f("uPx", 1 / T.near.h); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1800); }
    this.use(P.reed, L, T.near); this.reeds.forEach((e, i) => this.reedData.set([e.x, e.h, e.bend, e.w], i * 4)); gl.bindVertexArray(this.reedVAO); gl.bindBuffer(gl.ARRAY_BUFFER, this.reedBuffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.reedData); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 24, this.reeds.length);
    gl.disable(gl.BLEND);
    const down = (a, b, first = 0) => { this.use(P.down, null, b); this.tex("uTex", a.tex, 1); this.f("uFirst", first); this.all(); }, up = (a, same, b, k) => { this.use(P.up, null, b); this.tex("uTex", a.tex, 1); this.tex("uSame", same.tex, 2); this.f("uMix", k); this.all(); };
    down(T.near, T.near4); up(T.near4, T.near, T.nearB, 0.42);

    down(T.hdr, T.g1, 1); down(T.g1, T.g2); down(T.g2, T.g3); down(T.g3, T.g4); down(T.g4, T.g5);
    up(T.g5, T.g4, T.u4, 0.6); up(T.u4, T.g3, T.u3, 0.6); up(T.u3, T.g2, T.u2, 0.6); up(T.u2, T.g1, T.u1, 0.55);
    this.use(P.meter, null, X.meter2); this.tex("uTex", T.g3.tex, 1); this.tex("uWas", X.meter.tex, 2); this.f("uRate", this.metered ? 0.025 : 1); this.all(); this.metered = true; [X.meter, X.meter2] = [X.meter2, X.meter];

    this.use(P.develop, L, to); const fading = !to && this.fade > 0;
    this.tex("uTex", T.hdr.tex, 3); this.tex("uGlow", T.u1.tex, 4); this.tex("uNear", T.nearB.tex, 5); this.tex("uMeter", X.meter.tex, 6); this.tex("uOld", fading ? this.old.old.tex : T.g5.tex, 7);
    this.f("uFade", fading ? this.fade * this.fade * (3 - 2 * this.fade) : 0); this.f("uShine", this.shine); this.all();
  }
  // Moves the pool on, in steps of a 120th of a second, with the notes in it.
  stir(pr, X, n) {
    const gl = this.gl, dx = 16 / POOL, drops = (this.drops ??= new Float32Array(DROPS * 4)), rain = (this.rain ??= new Float32Array(32));
    while (this.owed >= STEP) {
      this.owed -= STEP;
      this.ripples.forEach((r, i) => {
        if (!r.level) { drops[i * 4 + 3] = 0; return; }
        r.age += STEP;
        // The touch itself, then a steady tremble for as long as the note rings.
        const push = -0.42 * Math.exp(-r.age * 26) * r.hit + 0.0085 * Math.sin((2 * Math.PI * SPEED * r.age) / r.long) * r.level * Math.min(1, r.age * 4);
        drops.set([r.x, r.z, r.long * 0.3, push * r.amp * 1.5], i * 4);
      });
      const wet = clamp(n.storm * 1.3 - 0.2);
      for (let i = 0; i < 8; i++) rain.set([Math.random() * 16 - 8, 2.5 + Math.pow(Math.random(), 1.4) * 16, 0.05, Math.random() < wet * 0.35 ? -0.16 * (0.4 + Math.random()) : 0], i * 4);
      this.use(pr, null, X.pool2); this.tex("uPool", X.pool.tex, 1); gl.uniform4fv(pr.u("uDrop"), drops); gl.uniform4fv(pr.u("uRain"), rain); this.f("uC", (SPEED * SPEED * STEP) / (dx * dx)); this.f("uDt", STEP); this.all();
      [X.pool, X.pool2] = [X.pool2, X.pool];
    }
  }
}
