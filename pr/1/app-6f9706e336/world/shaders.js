// The lake, in layers of drawing:
//   1. water    the water's height and slope across the screen, once a frame
//   2. sky      the sky, mountains and far shore, smooth (never seen directly)
//   3. under    the whole scene, smooth: the sky, and the water reflecting it
//   4. strokes  what you see: brush strokes, each fixed to something in the
//               world (a cloud, a tree, a patch of water, a note) and coloured
//               from layer 3 where it sits. Beside its colour, each leaves
//               its thickness, for the light to catch
//   5. rays     light spreading from the sun past the clouds
//   6. finish   light across the thick paint, rays, mist, canvas
// Water is seen in perspective: screen height below the horizon is depth.
import { NOISE_GLSL } from "./noise.js";

export const RIPPLES = 36, DAUBS = 46, RING_STROKES = 150, STRANDS = 44;

const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
#define NR ${RIPPLES}
uniform float uAspect, uTime, uWind, uDrift, uCloudDrift, uCover, uOpen, uMist, uNight, uStorm, uWarm, uCalm, uFine, uMorning;
uniform vec2 uSun;
uniform vec3 cTop, cLow, cSun, cLit, cShade, cFar, cNear, cWater, cReed;
uniform vec4 uRA[NR];   // a note's ripple: x, z, age, strength
uniform vec4 uRB[NR];   // level (held and dying away), hue (0 low .. 1 high), velocity, seed
const float HZ = .49, K = .5;
${NOISE_GLSL}
vec2 proj(vec3 p){ return vec2(p.x / p.z / uAspect + .5, HZ + (p.y - K) / p.z); }
uniform sampler2D uWater, uRings;
// The water map, at a place on screen: height, slope (x, z), gust; and the same for the notes' rings alone.
vec4 water(vec2 uv){ return textureLod(uWater, vec2(uv.x, uv.y / HZ), 0.); }
vec4 ringsAt(vec2 uv){ return textureLod(uRings, vec2(uv.x, uv.y / HZ), 0.); }
float gust(vec2 p){ return vnoise(vec2(p.x * .55 - uDrift, p.y * .35 + uDrift * .13)); }
`;

const FULL = `#version 300 es
out vec2 vUV; void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vUV = p; gl_Position = vec4(p * 2. - 1., 0., 1.); }`;
export const fullVS = FULL;

// ---- 1. the water, from the near edge (v 0) to the horizon (v 1) ----
export const waterFS = HEAD + `// The water's height and slope at a point: wind chop, then every note's rings.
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

in vec2 vUV; layout(location = 0) out vec4 o; layout(location = 1) out vec4 o1;
void main(){ float dy = max(HZ * (1. - vUV.y), .004), z = K / dy; vec2 p = vec2((vUV.x - .5) * uAspect * z, z);
  vec3 c = chop(p) * smoothstep(.0, .1, dy), r = rings(p); o = vec4(c + r, gust(p)); o1 = vec4(r, 0.); }`;

// ---- 2. sky, mountains and far shore. v: 0 at the horizon, 1 at the top. ----
export const skyFS = HEAD + `
uniform int uSteps; in vec2 vUV; out vec4 o;
float density(vec2 q){ q *= vec2(1.5, 2.1); q.x += uCloudDrift * 1.5; float big = vnoise(q * .55 + 9.), n = fbm(q + .5 * big); return n * .66 + big * .42; }
float fine(vec2 q){ q *= vec2(1.5, 2.1); q.x += uCloudDrift * 1.5; return (vnoise(q * 21.) - .5) * .065 + (vnoise(q * 47.) - .5) * .035; }
float ridge(float x, float s, float seed){ return vnoise(vec2(x * s, seed)) * .6 + vnoise(vec2(x * s * 2.7, seed + 5.)) * .27 + vnoise(vec2(x * s * 8., seed + 9.)) * .08; }
float crag(float n){ return 1. - abs(2. * n - 1.); }
float peaks(float x){ return crag(vnoise(vec2(x * 1.15 + 3., 31.))) * .58 + crag(vnoise(vec2(x * 3.1, 37.))) * .25 + crag(vnoise(vec2(x * 8.3, 41.))) * .1 + vnoise(vec2(x * 26., 43.)) * .045; }
float shore(float x){ float rg = ridge(x + 6.2, 4.3, 16.); return .1 * (.12 + rg * rg * 1.75) * (1. - .45 * exp(-pow((x - .22) * 1.9, 2.))) + .024; }
// Firs along a line: how much of one covers this point, and which.
vec2 firs(vec2 p, float n, float tall, float seed, float base){ float best = 0., id = 0.;
  for (int k = -1; k <= 1; k++) { float c = floor(p.x * n) + float(k), h1 = hash(vec2(c, seed)), h2 = hash(vec2(c, seed + 3.)); if (h1 < .16) continue;
    float x = (p.x * n - c - .5 - (h2 - .5) * .7) / n, H = tall * (.45 + .75 * h1), t = (p.y - base) / H; if (t < -.4 || t > 1.) continue;
    float w = H * .235 * (1.02 - t) * (.68 + .32 * fract(t * (5. + 3. * h2) + .15) + .1 * (vnoise(vec2(x * 900., t * 40.)) - .5)); float a = smoothstep(w, w * .72, abs(x)); if (a > best) { best = a; id = h2 + sign(x) * .001; } }
  return vec2(best, id); }
void main(){
  float v = vUV.y, sx = (vUV.x - .5) * uAspect; vec2 sun = vec2((uSun.x - .5) * uAspect, uSun.y);
  float asp = 1. - HZ; vec2 d = vec2(sx, v * asp) - vec2(sun.x, sun.y * asp); float ds = length(d);
  vec3 col = mix(cLow, cTop, pow(clamp(v, 0., 1.), .62));
  col = mix(col, cSun, exp(-ds * 3.4) * .55 * (1. - uStorm * .5));
  if (uNight > .02) {   // stars, and the paler band of the Milky Way
    float band = exp(-pow((sx * .55 + v * .9 - .75) * 3.2, 2.)) * (.4 + .9 * fbm(vec2(sx * 5., v * 7.)));
    col += vec3(.2, .25, .38) * band * uNight * .55; }
  float disc = smoothstep(.052, .045, ds);
  vec3 face = mix(cSun, vec3(1., .965, .88), .5); if (uNight > .02) face *= 1. - uNight * .22 * smoothstep(.42, .7, fbm(d * 26. + 4.));
  col = mix(col, face, disc * (1. - uStorm * .6));
  // clouds, on a ceiling that recedes to the horizon
  float cy = 1. / (v * .8 + .28); vec2 q = vec2(sx * cy * 1.05, cy * 1.25);
  float part = uOpen * exp(-ds * ds * 7.) * .34 + uOpen * .07;
  float cut = mix(.68, .3, uCover) + part;
  float body = density(q), n = body + fine(q), dens = smoothstep(cut, cut + .13, n) * smoothstep(.0, .2, v);
  vec2 toSun = normalize(vec2(sun.x - sx, (v - sun.y) * 1.2) + 1e-3) * vec2(1., -1.);
  float shade = 0., wsum = 0.;   // how much cloud stands between here and the sun
  for (int i = 0; i < uSteps; i++) { float f = float(i), w = 1. / (1. + f); shade += (density(q + toSun * .11 * (f + 1.2)) - body) * w; wsum += w; }
  float lit = clamp(.56 - shade / wsum * 4.4 + fine(q) * 3. - .25 * smoothstep(.4, 1., dens), 0., 1.);
  float edge = (1. - smoothstep(0., .75, dens)) * exp(-ds * 2.2);
  vec3 cl = mix(cShade, cLit, lit) + cSun * edge * (.36 + .55 * uOpen);
  cl = mix(cl, cShade * .66, uStorm * .6 * smoothstep(.2, 1., dens));
  col = mix(col, cl, dens * .95);
  // rain hanging from the far clouds
  float veil = smoothstep(.45, .8, vnoise(vec2(sx * 2.1 + v * .7 + uCloudDrift, 77.))) * uStorm * smoothstep(.75, .2, v); col = mix(col, cShade * .8, veil * .55 * (.75 + .25 * vnoise(vec2(sx * 60. + v * 22., v * 3. + uTime))));
  float an = atan(d.x, -d.y + .02), sh = vnoise(vec2(an * 7. + uTime * .025, uTime * .04)) * .65 + vnoise(vec2(an * 17. - uTime * .035, 3.)) * .35;
  float below = smoothstep(.04, -.12, d.y) * exp(-ds * 1.1);
  col += cSun * smoothstep(.42, .8, sh) * below * (.05 + .5 * uOpen) * smoothstep(.12, .6, uCover) * (1. - uNight * .55);
  vec3 haze = mix(cLow, cLit, .3); float side = sign(sun.x - sx);
  // snow mountains, a long way off
  { float h = .1 + .52 * pow(peaks(sx), 1.35) * (1. - .55 * exp(-pow((sx - .24) * 1.8, 2.))), dn = peaks(sx + .012) - peaks(sx - .012);
    float m = smoothstep(h + .004, h - .004, v); if (m > 0.) {
      float down = (h - v) / .3, way = smoothstep(-.05, .05, dn), bend = (vnoise(vec2(sx * 7., v * 12.)) - .5) * .7, face_ = mix(vnoise(vec2(sx * 19. - down * 5. + bend, down * 10.)), vnoise(vec2(sx * 19. + down * 5. + bend, down * 10. + 7.)), way) - .5, facing = clamp(.5 + side * -dn * 6. + face_ * 1.45, 0., 1.);
      vec3 rock = mix(cFar, cTop, .55) * (.5 + .42 * facing); vec3 snow = mix(mix(cTop, cShade, .4) * .95, mix(cLit, cTop, .12), smoothstep(.3, .8, facing));
      float line = smoothstep(.14, .23, v + face_ * .13 + (vnoise(vec2(sx * 70., v * 26.)) - .5) * .05); vec3 mc = mix(rock, snow, line * .92);
      mc = mix(mc, haze, .04 + .6 * exp(-v * 12.) + .12 * uMist); col = mix(col, mc, m); } }
  // wooded hills, nearer and darker
  for (int i = 0; i < 2; i++) { float f = float(i);
    float rg = ridge(sx + f * 3.1, 2.1 + f * 1.1, f * 7. + 2.); float h = mix(.25, .17, f) * (.12 + rg * rg * 1.75) * (1. - .55 * exp(-pow((sx - .22) * 1.9, 2.)) * (1. - f * .3)) + .012 * f;
    vec2 tr = firs(vec2(sx, v), mix(110., 74., f), mix(.022, .036, f), 50. + f * 9., h - .008);
    float cover = max(smoothstep(h + .004, h - .004, v), tr.x);
    vec3 hc = mix(cFar, cNear, .3 + .3 * f); hc *= .82 + .34 * vnoise(vec2(sx * 75., v * 130. + f * 9.)) + (ridge(sx * 2. + v * 1.6, 3., f + 20.) - .5) * .4;
    hc += cSun * .2 * exp(-ds * 2.4) * (.6 + .8 * vnoise(vec2(sx * 40., v * 60.))); hc = mix(hc, haze, .2 * (1. - f) + exp(-v * 14. / (1. + f)) * uMist * .75);
    col = mix(col, hc, cover); }
  // the far shore: firs, two rows, and a cabin with somebody in
  float sb = shore(sx); vec3 dark = cNear * .8;
  vec2 back = firs(vec2(sx, v), 40., .085, 90., sb - .02);
  col = mix(col, mix(dark * (.85 + .4 * back.y), haze, .16 + .3 * uMist), back.x);
  float ground = smoothstep(sb + .003, sb - .003, v); col = mix(col, mix(dark, cReed, .4) * (.8 + .5 * vnoise(vec2(sx * 120., v * 220.))), ground);
  vec2 h0 = vec2(sx + .46, v - shore(-.46) + .012); float lamp = max(uNight, smoothstep(.3, .75, uStorm * .6 + (1. - uMorning) * .55));
  float wall = step(abs(h0.x), .03) * step(0., h0.y) * step(h0.y, .034), roof = step(abs(h0.x), .038 * (1. - (h0.y - .03) / .034)) * step(.03, h0.y) * step(h0.y, .064), flue = step(abs(h0.x - .015), .0035) * step(.04, h0.y) * step(h0.y, .076);
  col = mix(col, mix(vec3(.3, .2, .15), cNear, .35), wall); col = mix(col, mix(cNear * .7, cLit, .16), max(roof, flue));
  float pane = step(abs(abs(h0.x) - .013), .0055) * step(abs(h0.y - .018), .0075); col = mix(col, mix(cNear * .6, vec3(1., .76, .36), lamp), pane); col += vec3(1., .55, .2) * lamp * .22 * exp(-dot(h0 - vec2(0., .018), h0 - vec2(0., .018)) * 900.);
  float puff = smoothstep(.52, .85, vnoise(vec2((h0.x - .015 - (h0.y - .07) * (.25 + uWind)) * 70., h0.y * 24. - uTime * .55))) * exp(-pow((h0.x - .015 - (h0.y - .07) * (.25 + uWind) * .8) / (.007 + (h0.y - .07) * .16), 2.)) * step(.07, h0.y) * smoothstep(.3, .08, h0.y);
  col = mix(col, mix(haze, cLit, .4), puff * .55);
  vec2 frontT = firs(vec2(sx + .013, v), 25., .13, 130., sb - .045); float gap = smoothstep(.055, .085, abs(sx + .46)); vec3 fc = dark * (.62 + .5 * frontT.y) + cSun * .1 * exp(-ds * 2.6); fc *= .82 + .4 * vnoise(vec2(sx * 170., v * 150.));
  col = mix(col, mix(fc, haze, .28 * uMist), frontT.x * gap);
  col = mix(col, haze, exp(-v * 42.) * uMist * .55);
  o = vec4(col, 1.);
}`;

// ---- 3. the smooth scene ----
export const underFS = HEAD + `
uniform sampler2D uSky; in vec2 vUV; out vec4 o;
void main(){
  float y = vUV.y; if (y >= HZ) { o = vec4(texture(uSky, vec2(vUV.x, (y - HZ) / (1. - HZ))).rgb, 1.); return; }
  float dy = HZ - y, z = K / max(dy, .004), sx = (vUV.x - .5) * uAspect; vec2 p = vec2(sx * z, z);
  vec4 W = water(vUV); vec3 s = W.xyz; float g = W.w;
  vec2 ruv = vec2(vUV.x + s.y * .055, clamp(dy / (1. - HZ) * .93 + s.z * .16 + .01, .004, .995));
  vec3 refl = texture(uSky, ruv).rgb;
  float look = smoothstep(.02, .5, dy);
  vec3 col = mix(refl * mix(.97, .8, look), cWater, .16 + .4 * look + .14 * uWind * g);
  // faces of waves turned to the light, and away from it
  col += (cLit - col) * clamp(s.z * 1.25 + s.y * .3, 0., .42) * .75; col *= 1. - clamp(-s.z * 1.0, 0., .28);
  // the sun's path, broken by the waves
  float dx = (vUV.x - uSun.x) * uAspect, w = .035 + .2 * dy + .05 * uWind, path = exp(-dx * dx / (w * w));
  float gl = vnoise(vec2(p.x * 9. / (1. + z * .12), z * 17. / (1. + z * z * .06) - uTime * .8)) + s.z * 1.6;
  col += cSun * path * smoothstep(.52, .92, gl) * (.4 + .45 * uOpen) * (1. - uStorm * .55);
  // the bed showing through close by, and light moving over it
  float bed = smoothstep(.26, .49, dy) * (1. - uStorm * .7); vec2 bp = p + s.yz * .5; float ca = abs(vnoise(bp * 7. + uTime * .16) - vnoise(bp * 7.6 - uTime * .13 + 7.));
  col = mix(col, col * mix(.72, 1.12, vnoise(bp * 5.)), bed * .5); col += mix(cSun, cWater, .35) * smoothstep(.09, .0, ca) * bed * .16 * (1. - uNight * .6);
  // white water where the wind is up
  float foam = smoothstep(.6, .95, vnoise(vec2(p.x * 5. - uDrift * 2., p.y * 16.)) * .6 + g * .55) * smoothstep(.55, 1., uWind); col = mix(col, cLit, foam * .5 * smoothstep(.03, .12, dy));
  // each note lays a little of its colour on the water
  for (int i = 0; i < NR; i++) { vec4 a = uRA[i], b = uRB[i]; if (b.x < .004) continue;
    float d = length((p - a.xy) * vec2(1., .8)); vec3 t = mix(vec3(1., .52, .3), mix(vec3(1., .84, .55), vec3(.68, .88, 1.), smoothstep(.5, 1., b.y)), smoothstep(0., .5, b.y));
    col += (t - col * .6) * exp(-d * d * mix(34., 16., b.z)) * b.x * min(a.w, 1.) * .26; }
  col = mix(col, mix(cLow, cLit, .25), exp(-dy * 15.) * uMist * .75);
  o = vec4(col, 1.);
}`;

export const paintFS = `#version 300 es
precision highp float; uniform sampler2D uTex; in vec2 vUV; layout(location = 0) out vec4 o; layout(location = 1) out vec4 o1; void main(){ o = vec4(texture(uTex, vUV).rgb * .93, 1.); o1 = vec4(.2, 0., 0., 1.); }`;

// ---- 4. strokes ----
const STROKE = HEAD + `
uniform sampler2D uUnder; uniform float uScale, uN;
out vec2 vQ; out vec3 vCol; flat out vec4 vS;   // seed, softness, bristle, dryness
out float vA; flat out float vT;
vec2 C;
// A stroke centred at c (screen), half-length l and half-width w in screen heights, turned by an.
void stroke(vec2 c, float l, float w, float an){ float s = sin(an), k = cos(an); vec2 q = C * vec2(l, w);
  vec2 r = vec2(q.x * k - q.y * s, q.x * s + q.y * k); vec2 p = vec2(c.x + r.x / uAspect, c.y + r.y);
  vQ = C; vT = clamp(w * 125., .16, 1.); gl_Position = vec4(p * 2. - 1., 0., 1.); }
// Between two directions of a stroke, which has no front or back: the angles are doubled so none of them jumps.
float turn(float a, float b, float t){ vec2 v = mix(vec2(cos(2. * a), sin(2. * a)), vec2(cos(2. * b), sin(2. * b)), t); return .5 * atan(v.y, v.x + 1e-5); }
void hide(){ vT = 0.; gl_Position = vec4(2., 2., 0., 1.); vA = 0.; vQ = vec2(0.); vCol = vec3(0.); vS = vec4(0.); }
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
  float small = (1. - coarse) * uFine, sz = mix(.55, 1.7, coarse * coarse) * mix(1., .36, smoothstep(.12, .7, small)) * mix(.6, 1.05, smoothstep(0., .5, v)) * uScale;
  vA = smoothstep(0., .22, ph) * smoothstep(1., .78, ph) * mix(.8, .95, rnd(i, 6)) * mix(1., .25 + .75 * smoothstep(.004, .03, length(g)), smoothstep(.2, .6, small));
  vCol = vary(c, rnd(j, 7), rnd(j, 8), mix(.17, .11, small)); vS = vec4(rnd(j, 9), .28, .85, .35);
  float grow = .75 + .25 * smoothstep(0., .3, ph);                    // the brush is drawn along, not switched on
  stroke(a, .036 * sz * mix(.8, 1.45, rnd(i, 10)) * grow, .0088 * sz * mix(.8, 1.3, rnd(i, 11)), an);
}`;

export const hillStrokeVS = STROKE + `
void main(){ corner(); int i = gl_InstanceID; float f = float(i) / uN, fineS = smoothstep(.1, .55, f) * uFine, h = pow(rnd(i, 2), 1.7) * .27;
  vec2 a = vec2(rnd(i, 1) * 1.06 - .03, HZ + h); vec3 c = under(a), up = under(a + vec2(0., .006)), rt = under(a + vec2(.005, 0.)); vec3 L = vec3(.3, .59, .11);
  vec2 g = vec2(dot(rt - c, L), dot(up - c, L)); float edge = smoothstep(.03, .16, length(g)), low = smoothstep(.1, .02, h); a.x += sin(uTime * .8 + a.x * 60.) * .0007 * uWind * low;
  vA = .92 * (1. - .7 * edge * (1. - fineS)); vCol = vary(c, rnd(i, 7), rnd(i, 8), mix(.22, .15, fineS)); vS = vec4(rnd(i, 9), .3, .9, .45);
  float sz = mix(1., .3, fineS), an = mix((rnd(i, 4) - .5) * 1.5 - .3 * sign(a.x - .5), 1.35 + (rnd(i, 4) - .5) * .5, low * step(.35, rnd(i, 5))); an = turn(an, atan(g.x, -g.y), edge * .85 * fineS);
  stroke(a, mix(.016, .012, low) * mix(.6, 1.3, rnd(i, 3)) * uScale * sz, mix(.005, .0042, low) * uScale * mix(1., .42, fineS), an);
}`;

export const waterStrokeVS = STROKE + `
void main(){ corner(); int i = gl_InstanceID; float u = (float(i) + rnd(i, 1)) / uN;      // far to near, so near strokes lie on top
  float P = mix(4.5, 9., rnd(i, 2)), t = uTime / P + rnd(i, 3), ph = fract(t); int cyc = int(floor(t)) & 1023, j = i + cyc * 7919;
  float dy = .004 + pow(u, 1.35) * (HZ + .035), z = K / dy, x = (rnd(j, 4) - .5) * 1.16 * uAspect * z;
  vec2 p = vec2(x, z); float g = water(proj(vec3(x, 0., z))).w; p.x += (ph - .5) * P * (.012 + .1 * uWind * g) * uCalm;
  vec2 b = proj(vec3(p.x, 0., z)); vec3 s = water(b).xyz, r = ringsAt(b).xyz; vec2 a = proj(vec3(p.x, s.x * 1.5, z)); float near = smoothstep(0., .5, dy);
  // on a ring, lie along the ring
  float str = smoothstep(.06, .3, length(r.yz)) * smoothstep(.02, .16, dy); vec2 tang = vec2(-r.z, r.y); vec2 sc = vec2(tang.x / z, -tang.y * K / (z * z)); str *= smoothstep(.25, .75, abs(sc.x) / (length(sc) + 1e-5));
  float an = turn((rnd(i, 5) - .5) * .16 - s.y * .5, atan(sc.y, sc.x), str);
  vec3 col = under(b); float lift = clamp(r.x * 34., -.3, .7); col += (mix(cLit, cSun, .5) - col) * max(lift, 0.) * .8; col *= 1. + min(lift, 0.);
  float glint = step(.965, rnd(j, 12)) * smoothstep(.25, .8, g) * uWind; col = mix(col, cLit, glint * .55);
  float sz = mix(.18, 1.15, pow(near, .75)) * uScale * (1. - .38 * str); float little = smoothstep(.25, .45, rnd(i, 13)) * uFine; sz *= mix(1.05, .4, little);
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
  if (i < 20) {   // light lying on the water
    float a = rnd(sd, 1) * 6.283, r = sqrt(rnd(sd, 2)) * mix(.07, .2, vel) * (1. + age * .22);
    P += vec3(cos(a) * r, 0., sin(a) * r * 1.5); vec3 s = water(proj(P)).xyz; P.y = s.x * 1.5;
    float tw = .7 + .3 * sin(uTime * mix(2., 5., rnd(sd, 3)) + a * 3.);
    vA = B.x * A.w * tw * smoothstep(0., .05 + .12 * f, age) * .85; vCol = mix(tone, vec3(1., .98, .92), (1. - r * 4.) * .5);
    vS = vec4(rnd(sd, 4), .5, .7, .4); float z = P.z;
    stroke(proj(P), mix(.02, .055, rnd(sd, 5)) / z * (1. + vel * .6), mix(.004, .009, rnd(sd, 8)) / z * (.8 + vel * .5), (rnd(sd, 6) - .5) * .3 - s.y * .5);
  } else {       // flicked up
    float th = smoothstep(.42, 1., vel); if (f > .43 + .57 * th || th <= 0.) { hide(); return; }
    float a = rnd(sd, 1) * 6.283, out_ = mix(.05, .34, rnd(sd, 2)) * th, up = mix(.5, 1.25, rnd(sd, 3)) * (.45 + .75 * th), t = age * 1.15, G = 2.3;
    vec3 v0 = vec3(cos(a) * out_, up, sin(a) * out_); P += v0 * t; P.y -= .5 * G * t * t; float T = 2. * up / G; if (t > T) { hide(); return; }
    vec2 s0 = proj(P), s1 = proj(P + vec3(v0.x, up - G * t, v0.z) * .03); vec2 d = (s1 - s0) * vec2(uAspect, 1.);
    float sp = length(d); vA = A.w * smoothstep(0., .06, t) * smoothstep(T, T * .75, t) * .95; vCol = mix(tone, vec3(1.), .25 * rnd(sd, 5));
    float R = mix(.0022, .0068, pow(rnd(sd, 7), 2.)) / P.z; vS = vec4(rnd(sd, 4), .75, .3, 0.); stroke(s0, R + min(sp * .32, R * 1.6), R, atan(d.y, d.x));
  }
}`;

// The rings a note sends out: strokes laid end to end along each ring, carried
// outwards with it. Three rings, the first the strongest.
export const ringStrokeVS = STROKE + `
void main(){ corner(); int n = gl_InstanceID / ${RING_STROKES}, i = gl_InstanceID % ${RING_STROKES}; vec4 A = uRA[n], B = uRB[n]; if (B.x < .004) { hide(); return; }
  int ring = i % 3, k = i / 3, sd = int(B.w * 65536.) + i * 57; float nk = ${RING_STROKES}. / 3., f = float(ring);
  float gap = mix(.3, .19, B.y), r = .5 * A.z + .03 - f * gap * (.6 + .12 * A.z); if (r < .015) { hide(); return; }
  float a = (float(k) + f * .37 + (rnd(sd, 1) - .5) * .9) / nk * 6.2832; r *= 1. + (rnd(sd, 2) - .5) * .07;
  vec3 P = vec3(A.x + cos(a) * r, 0., A.y + sin(a) * r); if (P.z < .85) { hide(); return; } P.y = water(proj(P)).x * 1.5;
  vec3 T = vec3(-sin(a), 0., cos(a)) * .02; vec2 s0 = proj(P), s1 = proj(P + T), d = (s1 - s0) * vec2(uAspect, 1.); d *= sign(d.x + 1e-6);
  float len = 6.2832 * r / nk * .85 * length(d) / .02, fade = exp(-r * mix(1.15, .55, B.z)) * smoothstep(0., .12, A.z) * (1. - f * .24);
  float light = .5 + .5 * sin(a * 1. + 2.2); vec3 u = under(proj(vec3(P.x, 0., P.z)));     // brighter where the ring faces the light
  vCol = vary(mix(u * mix(.62, 1.1, light), mix(cLit, cSun, .35), mix(.25, .85, light) * (1. - .25 * uNight)), rnd(sd, 3), rnd(sd, 4), .12);
  vA = min(1., B.x * (.35 + A.w) * 1.15) * fade * mix(.55, 1., rnd(sd, 5)); vS = vec4(rnd(sd, 6), .45, .85, .45);
  stroke(s0, clamp(len, .006, .09), .0036 / P.z * mix(.5, 1.5, rnd(sd, 7)) * (.75 + .6 * B.z), atan(d.y, d.x));
}`;

export const strokeFS = `#version 300 es
precision highp float; uniform sampler2D uBrush; in vec2 vQ; in vec3 vCol; flat in vec4 vS; in float vA; flat in float vT; layout(location = 0) out vec4 o; layout(location = 1) out vec4 o1;
void main(){
  if (vA < .004) discard;
  vec2 b = vec2(vQ.x * .22 + vS.x * 7.3, vQ.y * .11 + vS.x * 3.1); vec4 t = texture(uBrush, b);
  float e = 1. - abs(vQ.y) - (t.r - .3) * .55 * vS.z, ends = 1. - abs(vQ.x + (t.g - .5) * .35 * vS.z);
  float a = smoothstep(0., vS.y, e) * smoothstep(0., .22 + vS.y * .5, ends);
  if (vS.y > .95) { float d = 1. - min(1., length(vQ)); a = d * d * (3. - 2. * d); }
  a *= 1. - vS.w * smoothstep(.45, .95, t.b) * smoothstep(-.4, 1., vQ.x);      // the brush runs dry along its length
  float ridge = (t.r - texture(uBrush, b + vec2(0., .012)).r) * 1.15 * vS.z;     // light catching the paint's ridges
  vec3 c = vCol * (1. + (t.r - .5) * .16 * vS.z + ridge * .3); a *= vA; o = vec4(c * a, a);
  // paint is thickest where the brush pushed it aside, and at the end of the stroke
  float th = clamp(.24 + t.r * .5 * vS.z + .3 * smoothstep(.45, .85, abs(vQ.y)) + .22 * smoothstep(.45, .95, vQ.x), 0., 1.), k = vS.y > .95 ? 0. : a; o1 = vec4(mix(.42, th, vT) * k, 0., 0., k);
}`;

// Reeds: ribbons, bent by springs in lake.js. aR: x, height, bend, width; aS: seed, lean, depth, head.
export const reedVS = HEAD + `
layout(location = 0) in vec4 aR; layout(location = 1) in vec4 aS; out vec2 vQ; out vec3 vCol; flat out vec4 vS; out float vA; flat out float vT;
void main(){ vT = .5; float s = float(gl_VertexID / 2) / 11., side = float(gl_VertexID & 1) * 2. - 1.; float h = aR.y, bd = aR.z + aS.y;
  vec2 p = vec2(aR.x * uAspect + bd * h * s * s, -.03 + h * (s - .28 * bd * bd * s * s)), d = normalize(vec2(2. * bd * h * s, h * (1. - .56 * bd * bd * s)));
  float w = aR.w * (1. - s * .82); if (aS.w > .5) w += .0045 * smoothstep(.76, .8, s) * smoothstep(.96, .92, s);
  p += vec2(-d.y, d.x) * w * side; vQ = vec2(s * 1.6 - .8, side); vec3 c = mix(cReed, mix(cReed, cLit, .4), s * s * (.3 + .5 * aS.x)); c = mix(c, mix(c, cSun, .4), pow(s, 3.) * uOpen * .6);
  if (aS.w > .5 && s > .76 && s < .96) c = mix(c, vec3(.3, .17, .1), .7);
  vCol = c * mix(1.25, .8, aS.z) * (.86 + .28 * aS.x); vS = vec4(aS.x, .35, .8, .1); vA = .96; gl_Position = vec4(p.x / uAspect * 2. - 1., p.y * 2. - 1., 0., 1.); }`;

// The willow: strands hang into the picture from a tree above it, bent by
// springs in lake.js. uSt: where a strand hangs from (x, y), its length and bend.
export const willowVS = STROKE + `
uniform vec4 uSt[${STRANDS}]; uniform float uLeaves;
void main(){ corner(); int L = int(uLeaves), T = 5, n = gl_InstanceID / (L + T), k = gl_InstanceID % (L + T); vec4 S = uSt[n]; int sd = n * 97 + k;
  float s = k < T ? (float(k) + .5) / float(T) : (float(k - T) + .2 + .8 * rnd(sd, 1)) / float(L), b = S.w;
  vec2 p = vec2(S.x * uAspect + b * S.z * s * s, S.y - S.z * (s - .3 * b * b * s * s)), d = vec2(2. * b * s, -1. + .6 * b * b * s); float dir = atan(d.y, d.x);
  float sunny = exp(-length(p - vec2(uSun.x * uAspect, HZ + uSun.y * (1. - HZ))) * 1.7), front = rnd(n, 5);
  vec3 leaf = mix(cReed * mix(1.15, .7, front), mix(cReed, cLit, .5), .2 + .5 * rnd(sd, 6)); leaf = mix(leaf, cSun, sunny * .45 * rnd(sd, 7)); leaf = mix(leaf, vec3(.36, .52, .16) * (.7 + .6 * rnd(sd, 8)), uMorning * .6); leaf *= 1. - .35 * uStorm;
  if (k < T) { vA = .9; vCol = cReed * .75; vS = vec4(rnd(sd, 9), .5, .5, 0.); stroke(vec2(p.x / uAspect, p.y), S.z / float(T) * .56, .0011, dir); return; }
  float sideW = rnd(sd, 2) > .5 ? 1. : -1., fl = sin(uTime * mix(2.2, 5.5, rnd(sd, 3)) + float(sd)) * (.08 + .5 * uWind); float an = dir + sideW * mix(.08, .55, rnd(sd, 4)) + fl * .7, l = mix(.0095, .021, rnd(sd, 10)) * (1. - .4 * s);
  p += vec2(cos(an), sin(an)) * l * .8; vA = .95; vCol = vary(leaf, rnd(sd, 11), rnd(sd, 12), .3); vS = vec4(rnd(sd, 13), .4, .6, .1);
  stroke(vec2(p.x / uAspect, p.y), l, l * .17 * (.6 + .45 * abs(cos(fl * 3. + float(sd)))), an); }`;

// Water lilies: pads that ride the water, tilted by every ring that passes.
// aP: x, z, size, turn. Each opens with the sky (uOpen).
export const padVS = STROKE + `
layout(location = 0) in vec4 aP; uniform float uShadow; out vec2 vTilt;
void main(){ corner(); float z = aP.y; vec2 uv = proj(vec3(aP.x, 0., z)); vec4 W = water(uv); vec3 P = vec3(aP.x - W.y * .09, 0., z - W.z * .09); float R = aP.z;
  vec3 q = P + vec3(C.x * R, 0., C.y * R); q.y = W.x * 1.5 + dot(vec2(C.x, C.y) * R, W.yz) * .9 + .004 - uShadow * .02; q.x += uShadow * .025; vec2 p = proj(q);
  float t = aP.w; vQ = mat2(cos(t), -sin(t), sin(t), cos(t)) * C; vTilt = W.yz; vCol = mix(mix(cReed, vec3(.24, .43, .22), .35 + .45 * uMorning), mix(cLit, cSun, .4), .16) * (.8 + .4 * fract(t * 3.7)) * (1. - .45 * uNight); vS = vec4(fract(t * 1.7), 0., 0., 0.); vA = 1.; vT = 1.; gl_Position = vec4(p * 2. - 1., 0., 1.); }`;
export const padFS = HEAD + `
uniform sampler2D uBrush; uniform float uShadow; in vec2 vQ, vTilt; in vec3 vCol; flat in vec4 vS; in float vA; layout(location = 0) out vec4 o; layout(location = 1) out vec4 o1;
void main(){ float r = length(vQ), an = atan(vQ.y, vQ.x); vec4 t = texture(uBrush, vec2(an * .16 + vS.x, r * .13 + vS.x * 5.)); float rim = .93 + (t.g - .5) * .12, a = smoothstep(rim, rim - .07, r) * smoothstep(.1, .17, abs(an) + (1. - r) * .13);
  if (uShadow > .5) { a *= .42; o = vec4(cWater * .25 * a, a); o1 = vec4(0.); return; }
  if (a < .01) discard; float vein = smoothstep(.12, .0, abs(fract(an * 2.07 + .5) - .5) * r) * smoothstep(.05, .3, r); vec3 c = vCol * (.82 + .36 * t.r) * (1. + .3 * vein); c *= .8 + .45 * smoothstep(-.5, 1., vQ.y); c = mix(c, vec3(.42, .2, .16), smoothstep(.8, .95, r) * .45);
  c += mix(cLit, cSun, .5) * clamp(.1 + vTilt.y * 1.6 + vTilt.x * .6, 0., .5) * smoothstep(.2, .9, r); o = vec4(c * a, a); o1 = vec4((.35 + .4 * t.r + .25 * smoothstep(.75, .93, r)) * a, 0., 0., a); }`;
export const lilyVS = STROKE + `
layout(location = 0) in vec4 aP;
void main(){ corner(); int k = gl_VertexID; int petal = k / 6, v = k % 6; int m = v < 3 ? v : (v == 3 ? 2 : (v == 4 ? 1 : 3)); C = vec2(float(m & 1) * 2. - 1., float(m >> 1) * 2. - 1.);
  if (fract(aP.w * 5.3) > .4) { hide(); return; } float z = aP.y, R = aP.z; vec4 W = water(proj(vec3(aP.x, 0., z))); vec3 P = vec3(aP.x - W.y * .09 + R * .15, W.x * 1.5 + .012, z - W.z * .09);
  float ring = petal < 8 ? 0. : 1., f = float(petal) + ring * .5, an = f / (petal < 8 ? 8. : 6.) * 6.2832 + aP.w, bloom = clamp(.46 + .7 * uOpen + .1 * sin(uTime * .3 + aP.w * 9.), 0., 1.) * (1. - ring * .35), lean = mix(.18, 1.25, bloom);
  vec2 b = proj(P); float S = R / z * mix(.85, .62, ring); vec2 dir = vec2(cos(an) * sin(lean), cos(lean) + sin(an) * sin(lean) * .32); float l = length(dir); vec3 pet = mix(vec3(1., .93, .95), vec3(.96, .55, .68), .25 + .5 * fract(aP.w * 2.9) - .2 * ring); pet = mix(pet, cSun, .22) * mix(1., .72, uNight);
  vA = .97; vCol = petal >= 14 ? vec3(1., .78, .3) * (1. - .3 * uStorm) : pet * (1. - .3 * uStorm) * mix(vec3(1.), mix(cLow, cLit, .6), .35) * (.86 + .3 * (.5 + .5 * sin(an + .9))); vS = vec4(fract(f * .31 + aP.w), .45, .5, 0.); vec2 c = b + vec2(dir.x / uAspect, dir.y) * S * .5;
  if (petal >= 14) { stroke(b + vec2(0., S * .24), S * .15, S * .12, 0.); return; } stroke(c, S * .52 * l, S * .2, atan(dir.y, dir.x)); }`;

// Small lives. uMode: 0 birds, 1 fireflies, 2 rain, 3 drops on the water, 4 petals and leaves on the wind, 5 stars.
export const lifeVS = STROKE + `
uniform int uMode; uniform vec4 uFlock; uniform float uSpark, uAmount;
void main(){ corner(); int i = gl_InstanceID;
  if (uMode == 0) { int n = i / 2, w = i % 2; if (uFlock.w < .01) { hide(); return; } float r1 = rnd(n, 1), r2 = rnd(n, 2), t = uFlock.z; vec2 lag = vec2(-abs(float(n) - 9.) * .013 - r1 * .02, (float(n) - 9.) * .006 + r2 * .02);
    vec2 p = uFlock.xy + lag * (1. + .1 * t) + vec2(sin(t * 1.3 + r1 * 9.), cos(t * 1.1 + r2 * 9.)) * .006; float flap = sin(uTime * mix(8., 11., r1) + r2 * 6.) * (.55 + .45 * sin(t * .9 + r1 * 20.)), S = mix(.0055, .0085, r2) * (1. - .035 * t), side = w == 0 ? -1. : 1., an = side * (.25 + flap * .75);
    vA = uFlock.w * .85; vCol = mix(cNear * .7, cLow, .12); vS = vec4(r1, .5, .4, 0.); stroke(p + vec2(side * cos(an) * S * .8 / uAspect, abs(sin(an)) * sign(flap + .3) * S * .6), S, S * .2, w == 0 ? 3.1416 - abs(an) * sign(flap + .3) : abs(an) * sign(flap + .3)); return; }
  if (uMode == 1) { int n = i / 2; float r1 = rnd(n, 1), r2 = rnd(n, 2), r3 = rnd(n, 3), t = uTime * mix(.16, .34, r3); vec2 h = vec2(r1 < .55 ? r1 / .55 * .42 : .62 + (r1 - .55) / .45 * .4, .06 + r2 * .47);
    vec2 p = h + vec2(sin(t * 1.7 + r1 * 40.) + .5 * sin(t * 3.1 + r2 * 9.), cos(t * 1.3 + r3 * 40.) + .4 * sin(t * 2.7)) * vec2(.03, .035); float on = smoothstep(.25, .95, sin(uTime * mix(.5, 1.1, r2) + r3 * 40.)); on = max(on * .7, uSpark * smoothstep(.25, .6, fract(r3 * 7.3 + floor(uTime * .4) * .37)));
    vA = on * uAmount * (i % 2 == 0 ? .3 : .95); vCol = i % 2 == 0 ? vec3(.75, .85, .3) : vec3(1., .98, .66); vS = vec4(r1, i % 2 == 0 ? 1. : .8, 0., 0.); float S = mix(.0022, .0042, r2); if (i % 2 == 0) stroke(p, S * 7., S * 7., 0.); else stroke(p, S, S, 0.); return; }
  if (uMode == 2) { float r1 = rnd(i, 1), r2 = rnd(i, 2), dep = rnd(i, 3), sp = mix(1.1, 2.1, dep), t = uTime * sp + r2 * 9.; int cyc = int(floor(t)) & 1023; float y = 1.08 - fract(t) * 1.2, slant = .1 + .32 * uWind, x = rnd(i + cyc * 7919, 4) * 1.4 - .1 - (1. - y) * slant / uAspect * -1.;
    vA = uAmount * mix(.1, .34, dep); vCol = mix(cLow, cLit, .65); vS = vec4(r1, .7, .5, .2); stroke(vec2(x - .2, y), mix(.02, .05, dep), mix(.0006, .0013, dep), -1.5708 + atan(slant)); return; }
  if (uMode == 3) { float P = mix(.5, .9, rnd(i, 1)), t = uTime / P + rnd(i, 2), ph = fract(t); int j = i / 2 * 2 + (int(floor(t)) & 1023) * 7919; P = 1.; float dy = .03 + rnd(j, 3) * .45, z = K / dy; vec2 p = vec2(rnd(j, 4), HZ - dy); int half_ = i % 2;
    float S = (.004 + ph * .02) / z * 1.6; vA = uAmount * (1. - ph) * .7; vCol = mix(under(p), cLit, .7); vS = vec4(rnd(j, 5), .5, .5, .2); stroke(p + vec2(0., (half_ == 0 ? 1. : -1.) * S * .3), S, .0009 / sqrt(z), 0.); return; }
  if (uMode == 5) { float r1 = rnd(i, 1), r2 = pow(rnd(i, 2), 5.), v = sqrt(rnd(i, 3)); vec2 p = vec2(rnd(i, 4), HZ + (.1 + .92 * v) * (1. - HZ)); vec3 u = under(p); float clear = smoothstep(.42, .27, dot(u, vec3(.3, .59, .11)));
    vA = uAmount * clear * mix(.35, 1., r2) * (.72 + .28 * sin(uTime * mix(.7, 2.6, r1) + r1 * 60.)); vCol = mix(mix(vec3(.72, .84, 1.), vec3(1., .88, .7), rnd(i, 5)), vec3(1.), .4); vS = vec4(r1, .8, 0., 0.); float S = mix(.0009, .0031, r2); stroke(p, S, S, 0.); return; }
  float r1 = rnd(i, 1), r2 = rnd(i, 2), r3 = rnd(i, 3), t = uDrift * mix(.35, .75, r3) + r1 * 3.; int cyc = int(floor(t)) & 1023; float x = fract(t) * 1.3 - .15, y0 = .25 + .75 * rnd(i + cyc * 7919, 4), y = y0 - fract(t) * mix(.05, .4, r2) + sin(uTime * mix(.8, 1.9, r2) + r1 * 20.) * .025, spin = uTime * mix(1., 3.2, r3) + r1 * 20.;
  vA = uAmount * smoothstep(0., .1, fract(t)) * smoothstep(1., .9, fract(t)) * .95; vec3 c = mix(mix(vec3(.85, .5, .18), vec3(.7, .3, .15), r2), mix(vec3(1., .93, .94), vec3(.98, .7, .78), r2), uMorning); vCol = mix(c, cSun, .2) * (1. - .45 * uNight) * (.75 + .35 * abs(sin(spin))); vS = vec4(r1, .85, .3, 0.); float S = mix(.004, .0095, r3);
  stroke(vec2(x, y), S, S * (.16 + .42 * abs(sin(spin * .8))), spin * .6); }`;

// ---- 5. light spreading from the sun, past the clouds and the trees ----
export const raysFS = HEAD + `
uniform sampler2D uSky; in vec2 vUV; out vec4 o;
void main(){ vec2 sun = vec2(uSun.x, HZ + uSun.y * (1. - HZ)), d = (sun - vUV) / 30.; float j = hash(gl_FragCoord.xy), sum = 0., w = 1.; vec2 p = vUV + d * j;
  for (int i = 0; i < 30; i++) { if (p.y > HZ) { float l = dot(textureLod(uSky, vec2(p.x, (p.y - HZ) / (1. - HZ)), 0.).rgb, vec3(.3, .59, .11)); vec2 q = (p - sun) * vec2(uAspect, 1.); sum += smoothstep(mix(.74, .5, uNight), 1.02, l) * smoothstep(.0, .09, length(q)) * exp(-dot(q, q) * 8.) * w; } p += d; w *= .985; }
  vec2 q = (vUV - sun) * vec2(uAspect, 1.); o = vec4(vec3(sum / 30. * exp(-length(q) * 1.25) * smoothstep(-.12, .02, uSun.y)), 1.); }`;

// ---- 6. light across the paint, rays, mist, canvas ----
export const finishFS = HEAD + `
uniform sampler2D uTex, uBrush, uThick, uRays, uOld; uniform vec2 uPx; uniform float uRelief, uRay, uFade; in vec2 vUV; out vec4 o;
void main(){ vec3 c = texture(uTex, vUV).rgb; float dy = abs(vUV.y - HZ - .012), sx = (vUV.x - .5) * uAspect;
  if (uRelief > 0.) { vec2 e = max(1., uPx.y / 1080.) * 1.15 / uPx; float hx = texture(uThick, vUV + vec2(e.x, 0.)).r - texture(uThick, vUV - vec2(e.x, 0.)).r, hy = texture(uThick, vUV + vec2(0., e.y)).r - texture(uThick, vUV - vec2(0., e.y)).r;
    vec2 to = (vec2(uSun.x, HZ + max(uSun.y, .1) * (1. - HZ)) - vUV) * vec2(uAspect, 1.); vec3 n = normalize(vec3(-vec2(hx, hy) * 2.3, 1.)), L = normalize(vec3(to / (length(to) + .25), .62)); float near = .5 + .5 * exp(-length(to) * 1.2), lum = dot(c, vec3(.3, .59, .11));
    c *= 1. + (dot(n, L) - L.z) * .5 * uRelief * near; c += mix(cLit, cSun, .5) * (pow(max(dot(n, normalize(L + vec3(0., 0., 1.))), 0.), 46.) - pow(max(normalize(L + vec3(0., 0., 1.)).z, 0.), 46.)) * .2 * uRelief * near * (.25 + lum); }
  float ray = texture(uRays, vUV).r; ray = ray * uRay * (.55 + .75 * uOpen) * (1. - uStorm * .35); vec3 lightC = cSun * (1. - exp(-ray * 1.15)); c = c + lightC * (1. - c * .82) * (1. - .45 * uNight);
  float m = fbm(vec2(sx * 1.6 - uDrift * .22, vUV.y * 9.)) * exp(-dy * dy * 190.); c = mix(c, mix(cLow, cLit, .35), clamp(m * uMist * 1.05, 0., .8));
  vec2 px = vUV * uPx; float weave = texture(uBrush, px / 420.).a; c *= 1. + (weave - .5) * .06;
  vec2 q = vUV - .5; c *= 1. - dot(q, q) * .42; c = mix(c, c * vec3(1.05, 1.005, .93), max(uWarm, 0.) * .8); c = mix(c, c * vec3(.94, .99, 1.07), max(-uWarm, 0.) * .8);
  if (uFade > 0.) c = mix(c, texture(uOld, vUV).rgb, uFade);
  o = vec4(c, 1.); }`;
