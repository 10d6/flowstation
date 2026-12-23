// The lake, in three layers of drawing:
//   1. sky      the sky and hills, small and smooth (never seen directly)
//   2. under    the whole scene, smooth: the sky, and the water reflecting it
//   3. strokes  what you see: brush strokes, each fixed to something in the
//               world (a cloud, a hill, a patch of water, a note) and coloured
//               from layer 2 where it sits
// Water is seen in perspective: screen height below the horizon is depth.
import { NOISE_GLSL } from "./noise.js";

export const RIPPLES = 36, LANTERNS = 14, DAUBS = 26, RING_STROKES = 72;

const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
#define NR ${RIPPLES}
#define NL ${LANTERNS}
uniform float uAspect, uTime, uWind, uDrift, uCloudDrift, uCover, uOpen, uMist, uNight, uStorm, uWarm, uCalm;
uniform vec2 uSun;
uniform vec3 cTop, cLow, cSun, cLit, cShade, cFar, cNear, cWater, cReed;
uniform vec4 uRA[NR];   // a note's ripple: x, z, age, strength
uniform vec4 uRB[NR];   // level (held and dying away), hue (0 low .. 1 high), velocity, seed
const float HZ = .49, K = .5;
${NOISE_GLSL}
vec2 proj(vec3 p){ return vec2(p.x / p.z / uAspect + .5, HZ + (p.y - K) / p.z); }
float gust(vec2 p){ return vnoise(vec2(p.x * .55 - uDrift, p.y * .35 + uDrift * .13)); }
// The water's height and slope at a point: wind chop, then every note's rings.
vec3 chop(vec2 p){
  float g = .25 + 1.1 * gust(p) * gust(p); vec3 s = vec3(0.);
  float amp = (.0035 + .017 * uWind) * g;
  for (int i = 0; i < 5; i++) { float fi = float(i);
    float an = 1.05 + sin(fi * 2.4) * .75, k = 5. * pow(1.62, fi); vec2 d = vec2(cos(an), sin(an));
    float ph = dot(d, p) * k - uTime * sqrt(k) * 1.05 + fi * 1.7, a = amp * pow(.66, fi);
    s += vec3(sin(ph) * a, d * cos(ph) * a * k); }
  return s;
}
vec3 rings(vec2 p){
  vec3 s = vec3(0.);
  for (int i = 0; i < NR; i++) { vec4 a = uRA[i], b = uRB[i]; if (b.x < .004) continue;
    vec2 d = p - a.xy; float r = length(d) + 1e-4, c = .62, f = c * a.z; if (r > f + .3) continue;
    float k = mix(13., 21., b.y), front = 1. - smoothstep(f - .1, f + .12, r);
    float behind = exp(-(f - r) * mix(1.1, .6, b.z)), spread = 1. / sqrt(1. + r * 5.);
    float e = front * behind * spread * smoothstep(0., .07, r) * min(1., .3 + a.z * 1.5) * b.x * a.w * .027, ph = k * (r - f);
    s += vec3(sin(ph) * e, d / r * cos(ph) * e * k); }
  return s;
}
`;

const FULL = `#version 300 es
out vec2 vUV; void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vUV = p; gl_Position = vec4(p * 2. - 1., 0., 1.); }`;
export const fullVS = FULL;

// ---- 1. sky and hills. v: 0 at the horizon, 1 at the top. ----
export const skyFS = HEAD + `
in vec2 vUV; out vec4 o;
float density(vec2 q){ q *= vec2(1.5, 2.1); q.x += uCloudDrift * 1.5; float big = vnoise(q * .55 + 9.), n = fbm(q + .5 * big); return n * .66 + big * .42; }
float ridge(float x, float s, float seed){ return vnoise(vec2(x * s, seed)) * .6 + vnoise(vec2(x * s * 2.7, seed + 5.)) * .27 + vnoise(vec2(x * s * 8., seed + 9.)) * .08; }
void main(){
  float v = vUV.y, sx = (vUV.x - .5) * uAspect; vec2 sun = vec2((uSun.x - .5) * uAspect, uSun.y);
  float asp = 1. - HZ; vec2 d = vec2(sx, v * asp) - vec2(sun.x, sun.y * asp); float ds = length(d);
  vec3 col = mix(cLow, cTop, pow(clamp(v, 0., 1.), .62));
  col = mix(col, cSun, exp(-ds * 3.4) * .55 * (1. - uStorm * .5));
  // stars, late
  if (uNight > .02) { vec2 g = vec2(sx, v) * 46.; float h = hash(floor(g)); vec2 c = fract(g) - .5 - (vec2(hash(floor(g) + 40.), hash(floor(g) + 80.)) - .5) * .6;
    col += vec3(.9, .95, 1.) * smoothstep(.13, .02, length(c)) * step(.93, h) * uNight * smoothstep(.12, .5, v) * (.65 + .35 * sin(uTime * (1. + h * 2.) + h * 40.)); }
  col = mix(col, cSun * 1.06, smoothstep(.052, .04, ds) * (1. - uStorm * .6));
  // clouds, on a ceiling that recedes to the horizon
  float cy = 1. / (v * .8 + .28); vec2 q = vec2(sx * cy * 1.05, cy * 1.25);
  float part = uOpen * exp(-ds * ds * 7.) * .34 + uOpen * .07;
  float cut = mix(.68, .3, uCover) + part;
  float n = density(q), dens = smoothstep(cut, cut + .15, n) * smoothstep(.0, .2, v);
  vec2 toSun = normalize(vec2(sun.x - sx, (v - sun.y) * 1.2) + 1e-3);
  float lit = clamp((n - density(q + toSun * vec2(.16, -.16))) * 4.2 + .55 - .25 * smoothstep(.4, 1., dens), 0., 1.);
  float edge = (1. - smoothstep(0., .75, dens)) * exp(-ds * 2.2);
  vec3 cl = mix(cShade, cLit, lit) + cSun * edge * (.32 + .5 * uOpen);
  cl = mix(cl, cShade * .72, uStorm * .55 * smoothstep(.2, 1., dens));
  col = mix(col, cl, dens * .94);
  // light parting through: shafts fanning down from the gap
  float an = atan(d.x, -d.y + .02), sh = vnoise(vec2(an * 7. + uTime * .025, uTime * .04)) * .65 + vnoise(vec2(an * 17. - uTime * .035, 3.)) * .35;
  float below = smoothstep(.04, -.12, d.y) * exp(-ds * 1.1);
  col += cSun * smoothstep(.42, .8, sh) * below * (.08 + .8 * uOpen) * smoothstep(.12, .6, uCover) * (1. - uNight * .55);
  // hills, each nearer one darker; haze gathers at their feet
  for (int i = 0; i < 3; i++) { float f = float(i);
    float rg = ridge(sx + f * 3.1, 2.1 + f * 1.1, f * 7. + 2.); float h = mix(.42, .1, f / 2.) * (.12 + rg * rg * 1.75) * (1. - .55 * exp(-pow((sx - .22) * 1.9, 2.)) * (1. - f * .3)) + .012 * f;
    if (i == 2) h += .018 * vnoise(vec2(sx * 60., 4.)) ;
    vec3 hc = mix(cFar, cNear, f / 2.); hc = mix(hc, cLow, .2 * (1. - f / 2.)); hc *= 1. + (ridge(sx * 2. + v * 1.6, 3., f + 20.) - .5) * .34;
    hc += cSun * .16 * exp(-ds * 2.4) + (vnoise(vec2(sx * 22., v * 60. + f * 9.)) - .5) * .07;
    hc = mix(hc, mix(cLow, cLit, .3), exp(-v * 16. / (1. + f)) * uMist * .8);
    col = mix(col, hc, smoothstep(h + .006, h - .006, v)); }
  o = vec4(col, 1.);
}`;

// ---- 2. the smooth scene ----
export const underFS = HEAD + `
uniform sampler2D uSky; in vec2 vUV; out vec4 o;
void main(){
  float y = vUV.y; if (y >= HZ) { o = vec4(texture(uSky, vec2(vUV.x, (y - HZ) / (1. - HZ))).rgb, 1.); return; }
  float dy = HZ - y, z = K / max(dy, .004), sx = (vUV.x - .5) * uAspect; vec2 p = vec2(sx * z, z);
  float far = smoothstep(.0, .1, dy);
  vec3 c = chop(p) * far, r = rings(p), s = c + r;
  vec2 ruv = vec2(vUV.x + s.y * .055, clamp(dy / (1. - HZ) * .93 + s.z * .16 + .01, .004, .995));
  vec3 refl = texture(uSky, ruv).rgb;
  float look = smoothstep(.02, .5, dy);
  float g = gust(p);
  vec3 col = mix(refl * mix(.97, .8, look), cWater, .16 + .4 * look + .14 * uWind * g);
  // faces of waves turned to the light, and away from it
  col += (cLit - col) * clamp(s.z * 1.25 + s.y * .3, 0., .42) * .75; col *= 1. - clamp(-s.z * 1.0, 0., .28);
  // the sun's path, broken by the waves
  float dx = (vUV.x - uSun.x) * uAspect, w = .035 + .2 * dy + .05 * uWind, path = exp(-dx * dx / (w * w));
  float gl = vnoise(vec2(p.x * 9. / (1. + z * .12), z * 17. / (1. + z * z * .06) - uTime * .8)) + s.z * 1.6;
  col += cSun * path * smoothstep(.52, .92, gl) * (.4 + .45 * uOpen) * (1. - uStorm * .55);
  // each note lays a little of its colour on the water
  for (int i = 0; i < NR; i++) { vec4 a = uRA[i], b = uRB[i]; if (b.x < .004) continue;
    float d = length((p - a.xy) * vec2(1., .8)); vec3 t = mix(vec3(1., .52, .3), mix(vec3(1., .84, .55), vec3(.68, .88, 1.), smoothstep(.5, 1., b.y)), smoothstep(0., .5, b.y));
    col += (t - col * .6) * exp(-d * d * mix(34., 16., b.z)) * b.x * min(a.w, 1.) * .26; }
  col = mix(col, mix(cLow, cLit, .25), exp(-dy * 15.) * uMist * .75);
  o = vec4(col, 1.);
}`;

export const paintFS = `#version 300 es
precision highp float; uniform sampler2D uTex; in vec2 vUV; out vec4 o; void main(){ o = vec4(texture(uTex, vUV).rgb * .93, 1.); }`;

// ---- 3. strokes ----
const STROKE = HEAD + `
uniform sampler2D uUnder; uniform float uScale, uN;
out vec2 vQ; out vec3 vCol; flat out vec4 vS;   // seed, softness, bristle, dryness
out float vA;
vec2 C;
// A stroke centred at c (screen), half-length l and half-width w in screen heights, turned by an.
void stroke(vec2 c, float l, float w, float an){ float s = sin(an), k = cos(an); vec2 q = C * vec2(l, w);
  vec2 r = vec2(q.x * k - q.y * s, q.x * s + q.y * k); vec2 p = vec2(c.x + r.x / uAspect, c.y + r.y);
  vQ = C; gl_Position = vec4(p * 2. - 1., 0., 1.); }
// Between two directions of a stroke, which has no front or back: the angles are doubled so none of them jumps.
float turn(float a, float b, float t){ vec2 v = mix(vec2(cos(2. * a), sin(2. * a)), vec2(cos(2. * b), sin(2. * b)), t); return .5 * atan(v.y, v.x + 1e-5); }
void hide(){ gl_Position = vec4(2., 2., 0., 1.); vA = 0.; vQ = vec2(0.); vCol = vec3(0.); vS = vec4(0.); }
vec3 under(vec2 uv){ return textureLod(uUnder, clamp(uv, .002, .998), 0.).rgb; }
vec3 vary(vec3 c, float a, float b, float k){ float l = dot(c, vec3(.3, .59, .11)); c = mix(vec3(l), c, 1.1); return c * (1. + (a - .5) * k) + vec3(.05, .008, -.045) * (b - .5) * k * 2.4; }
void corner(){ C = vec2((gl_VertexID & 1) * 2 - 1, (gl_VertexID >> 1) * 2 - 1); }
`;

export const skyStrokeVS = STROKE + `
void main(){ corner(); int i = gl_InstanceID;
  float P = mix(7., 13., rnd(i, 1)), t = uTime / P + rnd(i, 2), ph = fract(t); int cyc = int(floor(t)) & 1023, j = i + cyc * 7919;
  float coarse = 1. - float(i) / uN;                                  // big strokes first, small ones over them
  vec2 a = vec2(rnd(j, 3) * 1.16 - .08, HZ - .01 + rnd(j, 4) * (1.03 - HZ)); float v = (a.y - HZ) / (1. - HZ);
  float speed = (.011 + .035 * uWind) * (v * .85 + .2) * uCalm;       // as the clouds move: faster overhead
  a.x -= (ph - .5) * P * speed / uAspect * .95;
  vec3 c = under(a), cx = under(a + vec2(.012, 0.)), cu = under(a + vec2(0., .016));
  vec3 L = vec3(.3, .59, .11); vec2 g = vec2(dot(cx - c, L), dot(cu - c, L));
  float flow = (vnoise(vec2(a.x * uAspect * 2.2 + uCloudDrift * .5, a.y * 5.)) - .5) * 2.1;
  g.y -= .012; float edge = smoothstep(.02, .08, length(g)), along = atan(g.x, -g.y);
  vec2 ds = (a - vec2(uSun.x, HZ + uSun.y * (1. - HZ))) * vec2(uAspect, 1.); float round_ = atan(ds.y, ds.x) + 1.5708;
  flow *= smoothstep(0., .45, v); float an = turn(flow, along, edge * .8 * smoothstep(-.05, .3, v)); an = turn(an, round_, exp(-dot(ds, ds) * 13.) * .85 * (1. - uStorm));
  float sz = mix(.55, 1.7, coarse * coarse) * mix(.6, 1.05, smoothstep(0., .5, v)) * uScale;
  vA = smoothstep(0., .22, ph) * smoothstep(1., .78, ph) * mix(.8, .95, rnd(i, 6));
  vCol = vary(c, rnd(j, 7), rnd(j, 8), .17); vS = vec4(rnd(j, 9), .28, .85, .35);
  float grow = .75 + .25 * smoothstep(0., .3, ph);                    // the brush is drawn along, not switched on
  stroke(a, .036 * sz * mix(.8, 1.45, rnd(i, 10)) * grow, .0088 * sz * mix(.8, 1.3, rnd(i, 11)), an);
}`;

export const hillStrokeVS = STROKE + `
void main(){ corner(); int i = gl_InstanceID; float h = pow(rnd(i, 2), 1.5) * .2;
  vec2 a = vec2(rnd(i, 1) * 1.1 - .05, HZ + h); vec3 c = under(a), up = under(a + vec2(0., .012));
  float edge = smoothstep(.05, .2, length(up - c)); a.x += sin(uTime * .6 + a.x * 30.) * .0006 * uWind;
  vA = .88 * (1. - .75 * edge); vCol = vary(c, rnd(i, 7), rnd(i, 8), .26); vS = vec4(rnd(i, 9), .3, .9, .5);
  float low = smoothstep(.07, .0, h);
  stroke(a, mix(.017, .013, low) * mix(.6, 1.3, rnd(i, 3)) * uScale, mix(.0052, .0042, low) * uScale, mix((rnd(i, 4) - .5) * 1.5 - .3 * sign(a.x - .5), 1.35 + (rnd(i, 4) - .5) * .5, low * step(.45, rnd(i, 5))));
}`;

export const waterStrokeVS = STROKE + `
void main(){ corner(); int i = gl_InstanceID; float u = (float(i) + rnd(i, 1)) / uN;      // far to near, so near strokes lie on top
  float P = mix(4.5, 9., rnd(i, 2)), t = uTime / P + rnd(i, 3), ph = fract(t); int cyc = int(floor(t)) & 1023, j = i + cyc * 7919;
  float dy = .004 + pow(u, 1.35) * (HZ + .035), z = K / dy, x = (rnd(j, 4) - .5) * 1.16 * uAspect * z;
  vec2 p = vec2(x, z); float g = gust(p); p.x += (ph - .5) * P * (.012 + .1 * uWind * g) * uCalm;
  vec3 c = chop(p) * smoothstep(0., .1, dy), r = rings(p), s = c + r;
  vec2 a = proj(vec3(p.x, s.x * 1.5, z)), b = proj(vec3(p.x, 0., z)); float near = smoothstep(0., .5, dy);
  // on a ring, lie along the ring
  float str = smoothstep(.06, .3, length(r.yz)) * smoothstep(.02, .16, dy); vec2 tang = vec2(-r.z, r.y); vec2 sc = vec2(tang.x / z, -tang.y * K / (z * z)); str *= smoothstep(.25, .75, abs(sc.x) / (length(sc) + 1e-5));
  float an = turn((rnd(i, 5) - .5) * .16 - s.y * .5, atan(sc.y, sc.x), str);
  vec3 col = under(b); float lift = clamp(r.x * 34., -.3, .7); col += (mix(cLit, cSun, .5) - col) * max(lift, 0.) * .8; col *= 1. + min(lift, 0.);
  float glint = step(.965, rnd(j, 12)) * smoothstep(.25, .8, g) * uWind; col = mix(col, cLit, glint * .55);
  float sz = mix(.18, 1.15, pow(near, .75)) * uScale * (1. - .38 * str);
  vA = smoothstep(0., .25, ph) * smoothstep(1., .72, ph) * mix(.7, .95, near) * smoothstep(1.2, .9, abs(b.x - .5) * 2.);
  vCol = vary(col, rnd(j, 7), rnd(j, 8), .2); vS = vec4(rnd(j, 9), .25, .9, .45);
  stroke(a, .05 * sz * mix(.6, 1.4, rnd(i, 10)), .0074 * sz * mix(.75, 1.3, rnd(i, 11)) * (1. + abs(s.z) * .5), an);
}`;

// What a note throws up: a soft press leaves a slow glimmer on the surface, a
// hard one flicks paint into the air that falls back.
export const noteStrokeVS = STROKE + `
#define ND ${DAUBS}
void main(){ corner(); int n = gl_InstanceID / ND, i = gl_InstanceID % ND; vec4 A = uRA[n], B = uRB[n]; if (B.x < .004) { hide(); return; }
  int sd = int(B.w * 65536.) + i * 131; float age = A.z, vel = B.z, f = float(i) / float(ND), hue = B.y;
  vec3 tone = mix(vec3(.98, .46, .27), mix(vec3(1., .85, .58), vec3(.76, .92, 1.), smoothstep(.5, 1., hue)), smoothstep(0., .5, hue));
  tone = mix(tone, cSun, .25); vec3 P = vec3(A.x, 0., A.y);
  if (i < 9) {   // light lying on the water
    float a = rnd(sd, 1) * 6.283, r = sqrt(rnd(sd, 2)) * mix(.07, .2, vel) * (1. + age * .22);
    P += vec3(cos(a) * r, 0., sin(a) * r * 1.5); vec3 s = rings(P.xz) + chop(P.xz); P.y = s.x * 1.5;
    float tw = .7 + .3 * sin(uTime * mix(2., 5., rnd(sd, 3)) + a * 3.);
    vA = B.x * A.w * tw * smoothstep(0., .05 + .12 * f, age) * .85; vCol = mix(tone, vec3(1., .98, .92), (1. - r * 4.) * .5);
    vS = vec4(rnd(sd, 4), .5, .7, .4); float z = P.z;
    stroke(proj(P), mix(.045, .085, rnd(sd, 5)) / z * (1. + vel * .6), .0125 / z * (.8 + vel * .5), (rnd(sd, 6) - .5) * .3 - s.y * .5);
  } else {       // flicked up
    float th = smoothstep(.42, 1., vel); if (f > .35 + .65 * th || th <= 0.) { hide(); return; }
    float a = rnd(sd, 1) * 6.283, out_ = mix(.05, .34, rnd(sd, 2)) * th, up = mix(.5, 1.25, rnd(sd, 3)) * (.45 + .75 * th), t = age * 1.15, G = 2.3;
    vec3 v0 = vec3(cos(a) * out_, up, sin(a) * out_); P += v0 * t; P.y -= .5 * G * t * t; float T = 2. * up / G; if (t > T) { hide(); return; }
    vec2 s0 = proj(P), s1 = proj(P + vec3(v0.x, up - G * t, v0.z) * .03); vec2 d = (s1 - s0) * vec2(uAspect, 1.);
    float sp = length(d); vA = A.w * smoothstep(0., .06, t) * smoothstep(T, T * .75, t) * .95; vCol = mix(tone, vec3(1.), .25 * rnd(sd, 5));
    vS = vec4(rnd(sd, 4), .35, .5, .2); stroke(s0, .0075 / P.z + sp * .9, .0062 / P.z * mix(.7, 1.3, rnd(sd, 7)), atan(d.y, d.x));
  }
}`;

// The rings a note sends out: strokes laid end to end along each ring, carried
// outwards with it. Three rings, the first the strongest.
export const ringStrokeVS = STROKE + `
void main(){ corner(); int n = gl_InstanceID / ${RING_STROKES}, i = gl_InstanceID % ${RING_STROKES}; vec4 A = uRA[n], B = uRB[n]; if (B.x < .004) { hide(); return; }
  int ring = i % 3, k = i / 3, sd = int(B.w * 65536.) + i * 57; float nk = ${RING_STROKES}. / 3., f = float(ring);
  float gap = mix(.3, .19, B.y), r = .5 * A.z + .03 - f * gap * (.6 + .12 * A.z); if (r < .015) { hide(); return; }
  float a = (float(k) + f * .37 + (rnd(sd, 1) - .5) * .9) / nk * 6.2832; r *= 1. + (rnd(sd, 2) - .5) * .07;
  vec3 P = vec3(A.x + cos(a) * r, 0., A.y + sin(a) * r); if (P.z < .85) { hide(); return; } vec3 c = chop(P.xz); P.y = c.x * 1.5;
  vec3 T = vec3(-sin(a), 0., cos(a)) * .02; vec2 s0 = proj(P), s1 = proj(P + T), d = (s1 - s0) * vec2(uAspect, 1.); d *= sign(d.x + 1e-6);
  float len = 6.2832 * r / nk * .62 * length(d) / .02, fade = exp(-r * mix(1.15, .55, B.z)) * smoothstep(0., .12, A.z) * (1. - f * .24);
  float light = .5 + .5 * sin(a * 1. + 2.2); vec3 u = under(proj(vec3(P.x, 0., P.z)));     // brighter where the ring faces the light
  vCol = vary(mix(u * mix(.62, 1.1, light), mix(cLit, cSun, .35), mix(.25, .85, light) * (1. - .25 * uNight)), rnd(sd, 3), rnd(sd, 4), .12);
  vA = min(1., B.x * (.35 + A.w) * 1.15) * fade * mix(.55, 1., rnd(sd, 5)); vS = vec4(rnd(sd, 6), .45, .85, .45);
  stroke(s0, clamp(len, .006, .09), .0056 / P.z * mix(.6, 1.4, rnd(sd, 7)) * (.75 + .5 * B.z), atan(d.y, d.x));
}`;

// Lanterns: a phrase each. uLA: x, z, lift, size. uLB: glow, kept, seed, playing.
export const lanternVS = STROKE + `
uniform vec4 uLA[NL], uLB[NL];
void main(){ corner(); int n = gl_InstanceID / 12, i = gl_InstanceID % 12; vec4 A = uLA[n], B = uLB[n]; if (B.x < .004) { hide(); return; }
  float z = A.y, s = A.w / z, sd = B.z, fl = .9 + .1 * sin(uTime * 7. + sd * 50.) * sin(uTime * 4.3 + sd * 20.); fl += B.w * .35 * (.6 + .4 * sin(uTime * 5.));
  vec2 b = proj(vec3(A.x, A.z, z)); vec3 warm = mix(vec3(.8, .7, .55), vec3(1., .62, .24), .35 + .65 * B.y), hot = mix(vec3(.96, .88, .72), vec3(1., .9, .62), .4 + .6 * B.y);
  float k = B.x; vec2 c = b; float l, w, an = 0.; vS = vec4(fract(sd * 7. + float(i) * .37), .3, .75, .3);
  if (i == 0) { l = .15 * s; w = .13 * s; c.y += .045 * s; vA = (.12 + .26 * B.y + .2 * B.w) * k * fl; vCol = warm; vS.y = 1.; vS.z = 0.; }
  else if (i < 6) { float f = float(i); c.y -= (.012 + f * .021) * s; c.x += sin(uTime * 1.7 + f * 1.9 + sd * 9.) * .004 * f * s * (1. + uWind); l = (.034 - f * .0033) * s; w = .0075 * s; vA = (.75 - f * .11) * k * fl * (.45 + .55 * B.y); vCol = mix(warm, hot, .3); }
  else if (i == 6) { c.y += .004 * s; l = .044 * s; w = .0085 * s; vA = k; vCol = mix(cNear, warm, .25); }
  else if (i < 11) { float f = float(i) - 7.; an = 1.5708 + (f - 1.5) * .07; c.x += (f - 1.5) * .0155 * s / uAspect; c.y += (.043 + .003 * sin(f * 9.)) * s; l = .036 * s; w = .0125 * s; vA = k * .96; vCol = mix(warm, hot, .75 - abs(f - 1.5) * .3) * (.72 + .3 * fl); }
  else { c.y += .04 * s; l = .019 * s; w = .011 * s; an = 1.5708; vA = k * (.55 + .45 * B.y); vCol = vec3(1., .97, .82) * fl; vS.y = .8; }
  stroke(c, l, w, an);
}`;

export const strokeFS = `#version 300 es
precision highp float; uniform sampler2D uBrush; in vec2 vQ; in vec3 vCol; flat in vec4 vS; in float vA; out vec4 o;
void main(){
  if (vA < .004) discard;
  vec2 b = vec2(vQ.x * .22 + vS.x * 7.3, vQ.y * .11 + vS.x * 3.1); vec4 t = texture(uBrush, b);
  float e = 1. - abs(vQ.y) - (t.r - .3) * .55 * vS.z, ends = 1. - abs(vQ.x + (t.g - .5) * .35 * vS.z);
  float a = smoothstep(0., vS.y, e) * smoothstep(0., .22 + vS.y * .5, ends);
  if (vS.y > .95) { float d = 1. - min(1., length(vQ)); a = d * d * (3. - 2. * d); }
  a *= 1. - vS.w * smoothstep(.45, .95, t.b) * smoothstep(-.4, 1., vQ.x);      // the brush runs dry along its length
  float ridge = (t.r - texture(uBrush, b + vec2(0., .012)).r) * 1.15 * vS.z;     // light catching the paint's ridges
  vec3 c = vCol * (1. + (t.r - .5) * .16 * vS.z + ridge * .3); a *= vA; o = vec4(c * a, a);
}`;

// Reeds: ribbons, bent by springs in lake.js. aR: x, height, bend, width; aS: seed, lean, depth, head.
export const reedVS = HEAD + `
layout(location = 0) in vec4 aR; layout(location = 1) in vec4 aS; out vec2 vQ; out vec3 vCol; flat out vec4 vS; out float vA;
void main(){ float s = float(gl_VertexID / 2) / 11., side = float(gl_VertexID & 1) * 2. - 1.; float h = aR.y, bd = aR.z + aS.y;
  vec2 p = vec2(aR.x * uAspect + bd * h * s * s, -.03 + h * (s - .28 * bd * bd * s * s)), d = normalize(vec2(2. * bd * h * s, h * (1. - .56 * bd * bd * s)));
  float w = aR.w * (1. - s * .82); if (aS.w > .5) w += .0045 * smoothstep(.76, .8, s) * smoothstep(.96, .92, s);
  p += vec2(-d.y, d.x) * w * side; vQ = vec2(s * 1.6 - .8, side); vec3 c = mix(cReed, mix(cReed, cLit, .4), s * s * (.3 + .5 * aS.x)); c = mix(c, mix(c, cSun, .4), pow(s, 3.) * uOpen * .6);
  if (aS.w > .5 && s > .76 && s < .96) c = mix(c, vec3(.3, .17, .1), .7);
  vCol = c * mix(1.25, .8, aS.z) * (.86 + .28 * aS.x); vS = vec4(aS.x, .35, .8, .1); vA = .96; gl_Position = vec4(p.x / uAspect * 2. - 1., p.y * 2. - 1., 0., 1.); }`;

// Mist and the last touches: canvas weave, a little vignette.
export const finishFS = HEAD + `
uniform sampler2D uTex, uBrush; uniform vec2 uPx; in vec2 vUV; out vec4 o;
void main(){ vec3 c = texture(uTex, vUV).rgb; float dy = abs(vUV.y - HZ - .012), sx = (vUV.x - .5) * uAspect;
  float m = fbm(vec2(sx * 1.6 - uDrift * .22, vUV.y * 9.)) * exp(-dy * dy * 190.); c = mix(c, mix(cLow, cLit, .35), clamp(m * uMist * 1.05, 0., .8));
  vec2 px = vUV * uPx; float weave = texture(uBrush, px / 420.).a; c *= 1. + (weave - .5) * .085;
  vec2 q = vUV - .5; c *= 1. - dot(q, q) * .42; c = mix(c, c * vec3(1.05, 1.005, .93), max(uWarm, 0.) * .8); c = mix(c, c * vec3(.94, .99, 1.07), max(-uWarm, 0.) * .8);
  o = vec4(c, 1.); }`;
