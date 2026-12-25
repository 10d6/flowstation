// Only the night sky, with an aurora in it (aurora-shaders.js). Its curtains are
// the instrument laid out across the view, low notes left, high notes right:
// each note puts light into them there, which spreads, lingers and fades.
import { MOODS, ease, weather, windTo } from "./moods.js";
import { skyAt, starField } from "./night.js";
import { FULL, downFS, galaxyFS, noiseFS, starFS, upFS } from "./photo-shaders.js";
import * as S from "./aurora-shaders.js";

const LEVELS = [
  { px: 0.9e6, map: 640, part: 0.45, steps: 36, stars: 22000 },
  { px: 2.1e6, map: 1024, part: 0.5, steps: 52, stars: 34000 },
  { px: 3.8e6, map: 1280, part: 0.55, steps: 72, stars: 52000 },
  { px: 6e6, map: 1536, part: 0.6, steps: 96, stars: 1e6 },
];
const CELLS = 128, SLOTS = 24;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

export class Aurora {
  constructor(canvas, { reducedMotion = false } = {}) {
    this.canvas = canvas;
    const gl = (this.gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, powerPreference: "high-performance" }));
    if (!gl) throw new Error("WebGL 2 isn't available");
    this.reduced = reducedMotion; this.level = 1; this.fade = 0; this.frame = 0;
    this.time = 40; this.flow = Math.random() * 400; this.drift = [0, 0]; this.sky = -0.2; this.turning = 0; this.rush = 0; this.wind = 0.2; this.act = 0.2;
    this.settings = { ...MOODS.soothing }; this.now = { ...this.settings };
    this.glow = 0; this.shine = 0; this.response = 1; this.pedal = false;
    this.ripples = Array.from({ length: SLOTS }, () => ({ x: 0.5, level: 0, hit: 0, wide: 5, key: -1, held: false }));
    this.warm = new Float32Array(CELLS); this.lit = new Float32Array(CELLS); this.touch = new Float32Array(CELLS * 2);
    this.build();
    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener("webglcontextrestored", () => { this.lost = false; this.fade = 0; this.old = null; this.frameT = null; this.build(); this.size = null; });
  }
  get reach() { return 1; }   // all of it can be played with a click, not only below the horizon

  // ---- what happens in it --------------------------------------------------
  setMood(id) { Object.assign(this.settings, MOODS[id]); }
  setDetail(level) { if (level === this.level) return; if (this.ready && !this.lost && this.frameT) this.keepOld(); this.level = level; this.size = null; }
  note(note, vel, at, key = note) {
    const v = vel / 127, r = this.ripples.reduce((a, b) => (b.level < a.level ? b : a));
    Object.assign(r, { x: at ? clamp(at.x) : 0.06 + 0.88 * clamp((note - 24) / 80), level: 1, hit: (0.25 + 0.85 * Math.pow(v, 1.2)) * Math.min(1.5, this.response), wide: 6.5 - 3.5 * clamp((note - 30) / 66), key, held: true });
  }
  release(key) { for (const r of this.ripples) if (r.key === key) r.held = false; }
  setPedal(on) { this.pedal = on; }
  kept() { this.glow = 1; }

  step(dt, feel) {
    const s = this.settings, n = this.now, calm = this.reduced ? 0.3 : 1;
    weather(n, s, feel, dt, this.shine);
    this.response = feel.response;
    this.wind = ease(this.wind, windTo(s, feel), dt, 0.9);
    this.rush = ease(this.rush, feel.pace * feel.pace, dt, 0.8);
    this.turning = ease(this.turning, 0.0009 + 0.03 * Math.pow(feel.pace, 1.4), dt, 2.2);
    this.sky = (this.sky + dt * this.turning * (this.reduced ? 0.15 : 1)) % (Math.PI * 2);
    this.act = ease(this.act, clamp(0.08 + 0.42 * this.wind + 0.38 * n.storm + 0.25 * feel.energy), dt, 1.4);
    this.glow *= Math.exp(-dt / 2.5); this.shine = ease(this.shine, this.glow, dt, 0.5);
    this.time += dt * (this.reduced ? 0.5 : 1);
    this.flow += dt * (0.14 + 0.5 * this.wind + 0.5 * n.storm + 1.6 * this.rush) * calm;
    this.drift[0] = (this.drift[0] - dt * (0.02 + 0.1 * this.wind + 1.1 * this.rush) * calm) % 1000; this.drift[1] = (this.drift[1] - dt * (0.008 + 0.02 * this.wind + 0.2 * this.rush) * calm) % 1000;
    if (this.fade > 0) { this.fade = Math.max(0, this.fade - dt / 1.4); if (!this.fade) { this.free(this.old); this.old = null; } }
    // The notes' light: up quickly but never in a flash, then out into the curtain, slowly.
    const lit = this.lit, warm = this.warm;
    const want = (this.want ??= new Float32Array(CELLS)); want.fill(0);
    for (const r of this.ripples) {
      if (r.level < 0.01) { r.level = 0; continue; }
      const c = r.x * CELLS, w = r.wide, a = Math.max(0, Math.floor(c - w * 3)), b = Math.min(CELLS - 1, Math.ceil(c + w * 3));
      for (let i = a; i <= b; i++) want[i] += r.level * r.hit * Math.exp(-(((i - c) / w) ** 2));
      r.level *= Math.exp(-dt / (r.held ? 1.6 : this.pedal ? 1.1 : 0.45));
    }
    const up = 1 - Math.exp(-dt / 0.07), down = 1 - Math.exp(-dt / 0.35), k = Math.min(0.24, dt * 5), out = Math.exp(-dt / (this.pedal ? 5 : 3.4));
    for (let i = 0; i < CELLS; i++) { const to = 1.25 * (1 - Math.exp(-want[i])); lit[i] += (to - lit[i]) * (to > lit[i] ? up : down); }
    let left = warm[0];
    for (let i = 0; i < CELLS; i++) { const me = warm[i], right = warm[Math.min(CELLS - 1, i + 1)]; warm[i] = Math.min(1.1, (me + k * (left + right - 2 * me)) * out + lit[i] * dt * 1.1 * (1.1 - me)); left = me; this.touch[i * 2] = warm[i]; this.touch[i * 2 + 1] = lit[i]; }
  }

  // Gone for good: gives everything back at once.
  end() { this.lost = true; this.gl.getExtension("WEBGL_lose_context")?.loseContext(); }

  // ---- making ready ----------------------------------------------------------
  build() {
    const gl = this.gl, all = [];
    if (!gl.getExtension("EXT_color_buffer_float")) throw new Error("This graphics card can't draw the aurora");
    this.timer = gl.getExtension("EXT_disjoint_timer_query_webgl2"); this.query = null; this.gpu = null;
    const compile = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const program = (vs, fs) => { const p = gl.createProgram(), a = compile(gl.VERTEX_SHADER, vs), b = compile(gl.FRAGMENT_SHADER, fs), loc = new Map(); gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p); all.push([p, a, b]); return { p, u: (n) => { if (!loc.has(n)) loc.set(n, gl.getUniformLocation(p, n)); return loc.get(n); } }; };
    this.prog = { noise: program(FULL, noiseFS), galaxy: program(FULL, galaxyFS), down: program(FULL, downFS), up: program(FULL, upFS), point: program(S.pointVS, starFS) };
    for (const k of ["curtain", "aurora", "veil", "sky", "finish"]) this.prog[k] = program(FULL, S[`${k}FS`]);
    this.unchecked = all; this.parallel = gl.getExtension("KHR_parallel_shader_compile");
    this.empty = gl.createVertexArray();
    this.noise = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, this.noise); gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGBA8, 128, 128, 128);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, p, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const fb = gl.createFramebuffer();
    this.galaxy = this.target(3072, 768, { format: gl.RGBA8, repeat: true });
    this.touchTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.touchTex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RG32F, CELLS, 1);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
    const raw = starField(), b = gl.createBuffer(); this.starCount = raw.length / 6;
    this.starVAO = gl.createVertexArray(); gl.bindVertexArray(this.starVAO); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, raw, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.UNSIGNED_SHORT, true, 6, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.UNSIGNED_BYTE, true, 6, 4);
    gl.bindVertexArray(null);
    this.ready = false;
    // The slow work, in pieces small enough that no frame is held up by one.
    this.jobs = [() => { for (const [p, a, b] of this.unchecked) if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`shader: ${gl.getShaderInfoLog(a) || ""}${gl.getShaderInfoLog(b) || ""}${gl.getProgramInfoLog(p) || ""}`); this.unchecked = null; }];
    for (let i = 0; i < 128; i += 4) this.jobs.push(() => { for (let k = i; k < i + 4; k++) { gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, this.noise, 0, k); this.use(this.prog.noise, { fb, w: 128, h: 128 }); this.f("uSlice", (k + 0.5) / 128); this.all(); } });
    for (let i = 0; i < 24; i++) this.jobs.push(() => { const t = this.galaxy; this.use(this.prog.galaxy, t); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, (t.h * i) / 24, t.w, t.h / 24); this.all(); gl.disable(gl.SCISSOR_TEST); });
    this.jobs.push(() => { this.ready = true; });
  }
  resize() {
    const gl = this.gl, L = LEVELS[this.level], box = this.canvas.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    let w = Math.max(2, box.width * dpr), h = Math.max(2, box.height * dpr);
    const k = Math.min(1, Math.sqrt(L.px / (w * h))); w = Math.round(w * k); h = Math.round(h * k);
    this.aspect = box.width / Math.max(1, box.height);
    const key = `${w}x${h} ${this.level}`;
    if (this.size === key) return;
    this.size = key; this.w = w; this.h = h;
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.free(this.frameT);
    const F = gl.RGBA16F, t = (d, o) => this.target(Math.max(2, Math.round(w / d)), Math.max(2, Math.round(h / d)), { format: F, ...o }), p = 1 / L.part;
    this.frameT = { map: this.target(L.map, L.map / 2, { format: F, mip: true }), a: t(p, { mip: true }), b: t(p, { mip: true }), veil: t(2.5), hdr: t(1), g1: t(2), g2: t(4), g3: t(8), g4: t(16), g5: t(32), u4: t(16), u3: t(8), u2: t(4), u1: t(2) };
    this.seen = 0;
  }
  target(w, h, { format = this.gl.RGBA8, mip = false, repeat = false } = {}) {
    const gl = this.gl, T = gl.TEXTURE_2D, fb = gl.createFramebuffer(), tex = gl.createTexture();
    gl.bindTexture(T, tex); gl.texStorage2D(T, mip ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, format, w, h);
    gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(T, p, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, T, tex, 0); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    return { tex, fb, w, h };
  }
  free(ts) { for (const t of Object.values(ts || {})) { this.gl.deleteTexture(t.tex); this.gl.deleteFramebuffer(t.fb); } }
  mips(t) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.generateMipmap(gl.TEXTURE_2D); }

  // ---- drawing ---------------------------------------------------------------
  f(k, v) { const l = this.at.u(k); if (l) this.gl.uniform1f(l, v); }
  tex(name, t, unit, kind = this.gl.TEXTURE_2D) { const gl = this.gl, l = this.at.u(name); if (!l) return; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(kind, t); gl.uniform1i(l, unit); }
  all() { this.gl.drawArrays(this.gl.TRIANGLES, 0, 3); }
  use(pr, to) {
    const gl = this.gl;
    this.at = pr; gl.useProgram(pr.p); gl.bindVertexArray(this.empty);
    // Nothing may still be bound that's about to be drawn into.
    for (let i = 0; i < 6; i++) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, null); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.fb : null); gl.viewport(0, 0, to ? to.w : this.w, to ? to.h : this.h);
    this.f("uAspect", this.aspect); this.f("uTime", this.time); this.f("uFrame", this.frame % 1024);
  }
  draw() {
    if (this.lost) return;
    this.resize();
    // The shaders compile by themselves where the browser can; asking too early would hold the page up.
    if (this.unchecked && this.parallel && this.unchecked.some(([p]) => !this.gl.getProgramParameter(p, this.parallel.COMPLETION_STATUS_KHR))) return;
    for (let i = 5; i > 0 && this.jobs.length; i--) this.jobs.shift()();
    if (!this.ready) return;
    const gl = this.gl, q = this.timer;
    if (q && this.query && gl.getQueryParameter(this.query, gl.QUERY_RESULT_AVAILABLE)) { if (!gl.getParameter(q.GPU_DISJOINT_EXT)) this.gpu = gl.getQueryParameter(this.query, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(this.query); this.query = null; }
    const time = q && !this.query && (this.query = gl.createQuery());
    if (time) gl.beginQuery(q.TIME_ELAPSED_EXT, time);
    this.expose(null);
    if (time) gl.endQuery(q.TIME_ELAPSED_EXT);
  }
  takeGpu() { const g = this.gpu; this.gpu = null; return g; }
  keepOld() { const old = this.target(this.w, this.h); this.expose(old); this.free(this.old); this.old = { old }; this.fade = 1; }

  expose(to) {
    const gl = this.gl, P = this.prog, T = this.frameT, L = LEVELS[this.level], n = this.now, dusk = 0.55 * (1 - smooth(0.05, 0.85, n.day)), sky = skyAt(this.sky);
    this.frame++;
    gl.disable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.touchTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, CELLS, 1, gl.RG, gl.FLOAT, this.touch);
    this.use(P.curtain, T.map); this.tex("uTouch", this.touchTex, 1); this.f("uFlow", this.flow); this.f("uAct", this.act); this.f("uStorm", n.storm); this.f("uShine", this.shine); this.all(); this.mips(T.map);
    // It settles over a few frames, fewer when it moves fast.
    this.use(P.aurora, T.a); this.tex("uCurtain", T.map.tex, 1); this.tex("uWas", T.b.tex, 2); this.f("uSteps", L.steps); this.f("uKeep", this.seen ? Math.min(0.8 - 0.25 * this.rush, this.seen / (this.seen + 1)) : 0); this.all(); this.mips(T.a); this.seen++; [T.a, T.b] = [T.b, T.a];
    // The aurora is ten times higher than any weather, so cloud is always in front of it.
    // Most nights here are clear: only a high setting fills the sky.
    // Cloud keeps clear of a storm that's in the sky rather than the weather.
    this.use(P.veil, T.veil); this.tex("uNoise", this.noise, 0, gl.TEXTURE_3D); this.tex("uAurora", T.b.tex, 1); this.f("uCover", clamp(n.cover ** 3 - 0.3 * n.storm)); this.f("uDusk", dusk); this.f("uMist", n.mist); gl.uniform2f(P.veil.u("uDrift"), ...this.drift); this.all();
    this.use(P.sky, T.hdr); this.tex("uAurora", T.b.tex, 1); this.tex("uVeil", T.veil.tex, 2); this.tex("uGalaxy", this.galaxy.tex, 3); gl.uniformMatrix3fv(P.sky.u("uSky"), false, sky); this.f("uDusk", dusk); this.all();
    this.use(P.point, T.hdr); this.tex("uVeil", T.veil.tex, 2); gl.uniformMatrix3fv(P.point.u("uSky"), false, sky); this.f("uTall", this.h); this.f("uDusk", dusk);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.bindVertexArray(this.starVAO); gl.drawArrays(gl.POINTS, 0, Math.min(this.starCount, L.stars)); gl.disable(gl.BLEND);
    const down = (a, b, first = 0) => { this.use(P.down, b); this.tex("uTex", a.tex, 1); this.f("uFirst", first); this.all(); }, up = (a, same, b, k) => { this.use(P.up, b); this.tex("uTex", a.tex, 1); this.tex("uSame", same.tex, 2); this.f("uMix", k); this.all(); };
    down(T.hdr, T.g1, 1); down(T.g1, T.g2); down(T.g2, T.g3); down(T.g3, T.g4); down(T.g4, T.g5);
    up(T.g5, T.g4, T.u4, 0.6); up(T.u4, T.g3, T.u3, 0.6); up(T.u3, T.g2, T.u2, 0.6); up(T.u2, T.g1, T.u1, 0.55);
    this.use(P.finish, to); const fading = !to && this.fade > 0;
    this.tex("uTex", T.hdr.tex, 1); this.tex("uGlow", T.u1.tex, 2); this.tex("uOld", fading ? this.old.old.tex : T.g5.tex, 3); this.f("uFade", fading ? this.fade * this.fade * (3 - 2 * this.fade) : 0); this.f("uShine", this.shine); this.all();
  }
}
