// The lake as a photograph. Metres near the water, kilometres in the sky.
// The camera never moves, so everything that takes time is worked out once
// (the mountains) or a little each frame (the clouds), and what each frame does
// is light it. The order:
//   once      noise (a 3D texture), the eroded land (a height map), the bed of
//             the lake, and the view of the land: where each ray lands
//   air       the sky's light from the atmosphere itself, small
//   shadow    how much sun gets through the clouds, over the land
//   cloud     the clouds and the beams between them, small, settling over frames
//   plate     sky, clouds and land together: a wide picture above the horizon
//   waves     a tile of wind waves, from a spectrum; and a pool that notes drop into
//   water     reflections of the plate, the sun's glitter, the bed showing through
//   near      willow and reeds, close to the lens and out of focus
//   develop   glow, exposure, film
export const FULL = `#version 300 es
out vec2 vUV; void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vUV = p; gl_Position = vec4(p * 2. - 1., 0., 1.); }`;

export const TOP = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D;
#define PI 3.14159265
// The plate: directions as x/z and y/z. Land only fills its lowest part.
const float PX = 1.1, PY = 1., GY = .34, EYE = 1.6, TAN = .89, HZ = .5;
uniform float uAspect, uTime, uFrame;
vec3 plateDir(vec2 uv){ return normalize(vec3((uv.x * 2. - 1.) * PX, uv.y * PY, 1.)); }
vec2 plateUV(vec3 d){ float z = max(d.z, .02); return vec2(d.x / z / PX * .5 + .5, d.y / z / PY); }
uint hu(uvec3 q){ q = q * 1664525u + 1013904223u; q.x += q.y * q.z; q.y += q.z * q.x; q.z += q.x * q.y; q ^= q >> 16; q.x += q.y * q.z; q.y += q.z * q.x; q.z += q.x * q.y; return q.x ^ q.y ^ (q.z >> 7); }
float h1(vec3 p){ return float(hu(uvec3(ivec3(floor(p)))) >> 8) / 16777216.; }
vec2 h2(vec2 p){ uint a = hu(uvec3(ivec3(floor(vec3(p, 7.))))); return vec2(float(a & 65535u), float(a >> 16)) / 65535.; }
vec3 h3(vec3 p){ uint a = hu(uvec3(ivec3(floor(p)))), b = a * 1664525u + 1013904223u; return vec3(float(a & 65535u), float(a >> 16), float((b >> 8) & 65535u)) / 65535.; }
float n2(vec2 p){ vec2 i = floor(p), f = p - i; f = f * f * f * (f * (f * 6. - 15.) + 10.); return mix(mix(h1(vec3(i, 1.)), h1(vec3(i + vec2(1, 0), 1.)), f.x), mix(h1(vec3(i + vec2(0, 1), 1.)), h1(vec3(i + vec2(1, 1), 1.)), f.x), f.y); }
float grain(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
`;

// ---- once: noise -----------------------------------------------------------
// r: billows (Perlin shaped by Worley), g: soft cells, b: fine cells, a: broad drifts.
export const noiseFS = TOP + `
uniform float uSlice; in vec2 vUV; out vec4 o;
float worley(vec3 p, float n){ p *= n; vec3 i = floor(p), f = p - i; float m = 1.; for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) { vec3 g = vec3(x, y, z), c = mod(i + g, n); vec3 r = g + h3(c + n * 19.) - f; m = min(m, dot(r, r)); } return 1. - sqrt(m); }
vec3 gr(vec3 c, float n){ return normalize(h3(mod(c, n) + n * 7.) - .5); }
float perlin(vec3 p, float n){ p *= n; vec3 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6. - 15.) + 10.); float r = 0.;
  #define G(a, b, c) dot(gr(i + vec3(a, b, c), n), f - vec3(a, b, c))
  return mix(mix(mix(G(0, 0, 0), G(1, 0, 0), u.x), mix(G(0, 1, 0), G(1, 1, 0), u.x), u.y), mix(mix(G(0, 0, 1), G(1, 0, 1), u.x), mix(G(0, 1, 1), G(1, 1, 1), u.x), u.y), u.z); }
float re(float v, float a, float b, float c, float d){ return c + (v - a) / (b - a) * (d - c); }
void main(){ vec3 p = vec3(vUV, uSlice); float pf = 0., a = 1.; for (int i = 0; i < 5; i++) { pf += perlin(p, 4. * exp2(float(i))) * a; a *= .55; } pf = clamp(pf * .62 + .5, 0., 1.);
  float w4 = worley(p, 4.), w8 = worley(p, 8.), w16 = worley(p, 16.), w = w4 * .625 + w8 * .25 + w16 * .125;
  float broad = 0.; a = 1.; for (int i = 0; i < 4; i++) { broad += perlin(p + .37, 3. * exp2(float(i))) * a; a *= .5; }
  o = vec4(clamp(re(pf, w * .72 - .28, 1., 0., 1.), 0., 1.), w, worley(p, 10.) * .6 + worley(p, 20.) * .28 + worley(p, 32.) * .12, clamp(broad * .75 + .5, 0., 1.)); }`;

// ---- once: the land --------------------------------------------------------
// Height in km. The map covers x -12..12, z 1.5..19.5. Folded hills first, then
// gullies cut down their slopes, each set following the ones before.
const LAND = `
const vec2 L0 = vec2(-12., 1.5), L1 = vec2(24., 18.);
uniform sampler2D uLand;
// Bilinear by hand: 32-bit textures can't always be smoothed by the card.
float landAt(vec2 p){ vec2 s = vec2(textureSize(uLand, 0)), q = (p - L0) / L1 * s - .5, i = floor(q), f = q - i; ivec2 a = ivec2(clamp(i, vec2(0.), s - 2.)); f = clamp(f, 0., 1.);
  return mix(mix(texelFetch(uLand, a, 0).r, texelFetch(uLand, a + ivec2(1, 0), 0).r, f.x), mix(texelFetch(uLand, a + ivec2(0, 1), 0).r, texelFetch(uLand, a + ivec2(1, 1), 0).r, f.x), f.y); }
`;
export const landFS = TOP + `
in vec2 vUV; out vec4 o;
vec3 vn(vec2 p){ vec2 i = floor(p), f = p - i, u = f * f * (3. - 2. * f), du = 6. * f * (1. - f); float A = h1(vec3(i, 5.)), B = h1(vec3(i + vec2(1, 0), 5.)), C = h1(vec3(i + vec2(0, 1), 5.)), D = h1(vec3(i + vec2(1, 1), 5.)); return vec3(A + (B - A) * u.x + (C - A) * u.y + (A - B - C + D) * u.x * u.y, du * (vec2(B - A, C - A) + (A - B - C + D) * u.yx)); }
vec3 gully(vec2 p, vec2 dir){ vec2 i = floor(p), f = p - i; vec3 v = vec3(0.); float w = 0.;
  for (int x = -2; x <= 1; x++) for (int y = -2; y <= 1; y++) { vec2 o_ = vec2(x, y), c = f + o_ - h2(i - o_) * .5; float k = exp(-dot(c, c) * 2.), m = dot(c, dir); w += k; v += vec3(cos(m * 2. * PI), -sin(m * 2. * PI) * dir) * k; } return v / w; }
void main(){ vec2 P = vec2(-12., 1.5) + vUV * vec2(24., 18.);
  // Each finer layer counts for less where the ground is already steep, which leaves clean ridges and rough valleys.
  vec2 q = P * .36 + vec2(3.7, 8.2), sl = vec2(0.); float a = 1., f = 1., sum = 0.; for (int i = 0; i < 11; i++) { vec3 v = vn(q); sl += v.yz; sum += a * v.x / (1. + dot(sl, sl)); a *= .465; q = mat2(1.6, -1.2, 1.2, 1.6) * q; }
  // a valley down the middle, a wall across the end of it, and higher ground behind
  float side = abs(P.x - .35 - .5 * sin(P.y * .45)), wall = smoothstep(1.7, 6.2, side + (P.y - 6.) * .12) * smoothstep(2.6, 5., P.y + side * .3), range = smoothstep(5.2, 10.5, P.y + side * .22), shoreZ = 2.75 + .35 * sin(P.x * 1.3) + .3 * n2(P * 2.) - .16 * side * side;
  float up = max(wall * .8, range), mask = smoothstep(0., .55, up);
  float peak = exp(-pow(length((P - vec2(-2.7, 9.6)) * vec2(1., .8)) / 2.2, 1.45)) + exp(-pow(length((P - vec2(6.4, 12.)) * vec2(1., .8)) / 2.6, 1.6)) * .75 + exp(-pow(length((P - vec2(.6, 15.5)) * vec2(1., .8)) / 2.4, 1.6)) * .6;
  vec2 dir = sl * vec2(1., -1.); dir = dir.yx; dir *= min(1., 1. / (length(dir) + 1e-4)); vec3 g = vec3(0.); a = .5; f = 1.;
  for (int i = 0; i < 3; i++) { g += gully(P * 1.5 * f, dir) * a; a *= .42; f *= 2.2; }
  float low = mix(.2, 1., smoothstep(4.6, 7.6, P.y + max(0., side - 2.6) * 1.1)), h = up * low * (.06 + sum * (.62 + .55 * peak) + peak * .55 + g.x * .085 * mask);
  float sh = P.y - shoreZ; h = mix(-.02 + .02 * smoothstep(-.4, .0, sh), .012 + .05 * n2(P * 3.) + max(h, 0.), smoothstep(-.02, .5, sh)); if (sh < 0.) h = min(h, -.004);
  o = vec4(h, 0., 0., 1.); }`;

// Where every ray of the plate meets the land, with forest standing on it.
// Written with its colour multiplied by coverage, four times over, so edges are smooth.
export const viewFS = TOP + LAND + `
uniform vec2 uJit; uniform float uSteps, uFineK; in vec2 vUV; layout(location = 0) out vec4 o; layout(location = 1) out vec4 o1;
float woods(vec2 p, float h){ vec2 e = vec2(.03, 0.); float sl = length(vec2(landAt(p + e.xy) - landAt(p - e.xy), landAt(p + e.yx) - landAt(p - e.yx))) / .06; float t = n2(p * 2.2) * .5 + n2(p * 7.) * .3 + n2(p * 23.) * .2; return smoothstep(.0, .012, h) * smoothstep(.62, .4, h + (t - .5) * .34) * smoothstep(1.15, .6, sl + (t - .5) * .5) * smoothstep(.22, .36, t + .12 * smoothstep(.2, .0, h)); }
// Conifers: the tallest of the cones around here, its height (km) and which tree it is.
vec2 trees(vec2 p, float w){ if (w < .02) return vec2(0.); float s = 95.; vec2 q = p * s, i = floor(q); float best = 0., id = 0.;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) { vec2 c = i + vec2(x, y), r = h2(c + 31.); vec2 d = (q - c - .15 - r * .7); float k = fract(r.x * 7.3 + r.y * 3.1), H = (.011 + .013 * k) * smoothstep(.12, .5, w + (k - .5) * .5) * smoothstep(.02, .15, w), t = 1. - length(d) / (.42 + .22 * k); float hh = H * t; if (hh > best) { best = hh; id = k; } }
  return vec2(best, id); }
float detail(vec2 p, float h){ return ((n2(p * 9.) - .5) * .012 + (n2(p * 27.) - .5) * .0036 + (n2(p * 71.) - .5) * .0013 + (n2(p * 170.) - .5) * .0005) * smoothstep(.03, .5, h); }
void main(){ vec3 d = plateDir(vec2(vUV.x, vUV.y * GY / PY) + uJit); float t = 1.9, dt, last = t; bool hit = false; vec3 E = vec3(0., EYE * .001, 0.);
  for (float i = 0.; i < uSteps; i++) { vec3 p = E + d * t; if (p.y > 2.6 || t > 21.) break; float c = p.y - landAt(p.xz) - .03; if (c < 0.) { hit = true; break; } last = t; t += max(.012, c * .42) + t * .0012; }
  if (!hit && (t > 20.5 || (E + d * t).y > 2.6)) { discard; }
  // close in, with the trees and the roughness of the rock
  hit = false; float n = uFineK, a = last - .02; vec3 p; float h = 0., w = 0., st = max(.006, (t - last + .09) / n); vec2 tr = vec2(0.);
  for (float i = 0.; i < n * 5.; i++) { t = a + st * i * (1. + i / n * .35); p = E + d * t; if (t > 21.) break; h = landAt(p.xz); if (p.y > h + .06) continue; w = woods(p.xz, h); tr = trees(p.xz, w); float g = h + tr.x + detail(p.xz, h) * (1. - w); if (p.y < g) { hit = true; float lo = t - st * 1.6, hi = t; for (int k = 0; k < 6; k++) { float m = (lo + hi) * .5; vec3 q = E + d * m; float hh = landAt(q.xz), ww = woods(q.xz, hh); vec2 tt = trees(q.xz, ww); if (q.y < hh + tt.x + detail(q.xz, hh) * (1. - ww)) { hi = m; tr = tt; w = ww; h = hh; } else lo = m; } t = hi; p = E + d * t; break; } }
  // A ray that skims flat ground runs out of steps: go on more coarsely until it lands.
  if (!hit) { for (int i = 0; i < 160 && t < 21.; i++) { t *= 1.012; p = E + d * t; h = landAt(p.xz); if (p.y < h) { hit = true; break; } } if (!hit) discard; w = woods(p.xz, h); tr = trees(p.xz, w); }
  float e = max(.004, t * .0009); vec2 x = vec2(e, 0.);
  #define S(q) (landAt(q) + detail(q, h) * (1. - w))
  vec3 nn = normalize(vec3(S(p.xz - x.xy) - S(p.xz + x.xy), 2. * e, S(p.xz - x.yx) - S(p.xz + x.yx)));
  float far = .06; vec2 y = vec2(far, 0.); float cav = (landAt(p.xz + y.xy) + landAt(p.xz - y.xy) + landAt(p.xz + y.yx) + landAt(p.xz - y.yx)) * .25 - h, ao = clamp(1. - cav * 14., .35, 1.);
  float g1 = n2(p.xz * 6.), g2 = n2(p.xz * 41. + p.y * 60.), g3 = n2(p.xz * 160.), strata = n2(vec2(p.y * 46. + g1 * 3., g1 * 5.));
  vec3 rock = mix(vec3(.135, .125, .118), vec3(.27, .25, .23), g2 * .55 + strata * .45) * (.78 + .44 * g3), grass = mix(vec3(.075, .088, .032), vec3(.15, .125, .055), g1 * .6 + g2 * .4) * (.75 + .5 * g3), wood = mix(vec3(.013, .024, .011), vec3(.034, .05, .018), tr.y) * (.8 + .5 * g3);
  vec3 al = mix(grass, rock, smoothstep(.86, .7, nn.y + (g2 - .5) * .2)); al = mix(al, vec3(.075, .068, .056) * (.7 + .6 * g3), smoothstep(.012, .004, h) * (1. - w));
  float line = .62 + (g1 - .5) * .34 + (n2(p.xz * 1.6) - .5) * .4, snow = smoothstep(line, line + .3, h + (nn.y - .72) * .9 + (g2 - .5) * .1) * smoothstep(.42, .62, nn.y + (g3 - .5) * .1);
  al = mix(al, vec3(.86, .88, .91), snow);
  if (w > .02 && tr.x > .0008) { vec2 c = vec2(trees(p.xz + vec2(.0012, 0.), w).x - trees(p.xz - vec2(.0012, 0.), w).x, trees(p.xz + vec2(0., .0012), w).x - trees(p.xz - vec2(0., .0012), w).x) / .0024; nn = normalize(vec3(-c.x * .8, 1., -c.y * .8) + nn * .3); al = wood; ao *= .3 + .7 * smoothstep(.0, .016, tr.x); snow = 0.; }
  o = vec4(t, nn.x, nn.z, ao); o1 = vec4(al, 1.); }`;

// ---- once: the bed of the lake, stones of every size, a tile 2.6 m across ----
export const bedFS = TOP + `
in vec2 vUV; out vec4 o;
vec4 stones(vec2 p, float n, float seed){ p *= n; vec2 i = floor(p), f = p - i; float best = -1.; vec3 res = vec3(0.);
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) { vec2 g = vec2(x, y), c = mod(i + g, n), r = h2(c + seed), s = h2(c + seed + 50.); vec2 d = g + .2 + r * .6 - f; float a = s.x * 6.28, k = mix(.55, 1., s.y); d = mat2(cos(a), -sin(a), sin(a), cos(a)) * d; float q = length(d * vec2(1., 1. / k)) / (.44 + .2 * r.y), hh = sqrt(max(0., 1. - q * q)) * (.6 + .5 * s.x); if (q < 1. && hh > best) { best = hh; res = vec3(r.x, s.y, q); } }
  return vec4(max(best, 0.), res); }
void main(){ vec3 col = vec3(.12, .1, .075); float h = 0.;
  for (int k = 0; k < 4; k++) { float n = k == 0 ? 44. : k == 1 ? 24. : k == 2 ? 13. : 7.; vec4 s = stones(vUV, n, float(k) * 13. + 3.); float show = k == 3 ? step(.55, s.y) : k == 2 ? step(.35, s.y) : 1.; if (s.x > .02 && show > 0.) { float t = fract(s.y * 5.7), sp = n2(vUV * n * 26.); vec3 c = mix(vec3(.2, .185, .17), vec3(.34, .29, .23), t); c = mix(c, vec3(.16, .175, .19), step(.62, fract(s.z * 3.7))); c = mix(c, vec3(.3, .16, .11), step(.9, fract(s.z * 9.1))); c *= (.7 + .5 * sp) * (.35 + .65 * smoothstep(0., .6, s.x)); col = c; h = s.x / n * 6.; } else col *= mix(.62, 1., smoothstep(.0, .5, s.w)); }
  o = vec4(sqrt(col), h); }`;

// ---- the air ----------------------------------------------------------------
const LIGHT = `
uniform vec3 uL, uLC, uLRaw;    // towards the sun or moon; its light here; its light above the air
uniform float uDisc, uNight, uCover, uOpen, uStorm, uHaze, uMist, uWarm, uVeil; uniform vec2 uDrift;
uniform sampler2D uAir;
float az(vec3 d){ return atan(d.x, d.z); }
vec3 air(vec3 d, float lod){ float el = asin(clamp(d.y, 0., 1.)); return textureLod(uAir, vec2(az(d) / PI + .5, sqrt(el / (PI * .5))), lod).rgb; }
vec3 skyAll(){ return textureLod(uAir, vec2(.5, .6), 9.).rgb; }
float hg(float c, float g){ float k = 1. + g * g - 2. * g * c; return (1. - g * g) / (4. * PI * k * sqrt(k)); }
`;
export const airFS = TOP + LIGHT.replace("uniform sampler2D uAir;", "").replace(/float az[\s\S]*?float hg/, "float hg") + `
in vec2 vUV; out vec4 o; const float R = 6371., A = 6431.; const vec3 BR = vec3(5.8e-3, 13.5e-3, 33.1e-3), BO = vec3(.65e-3, 1.88e-3, .085e-3);
float out_(vec3 p, vec3 d, float r){ float b = dot(p, d), c = dot(p, p) - r * r, k = b * b - c; return k < 0. ? -1. : -b + sqrt(k); }
vec3 dens(float h){ return vec3(exp(-h / 8.), exp(-h / 1.3), max(0., 1. - abs(h - 25.) / 15.)); }
void main(){ float a = (vUV.x - .5) * PI, e = vUV.y * vUV.y * PI * .5; vec3 d = vec3(sin(a) * cos(e), sin(e), cos(a) * cos(e)), p = vec3(0., R + .3, 0.); float far = out_(p, d, A), bm = uHaze, mu = dot(d, uL); vec3 sum = vec3(0.), od = vec3(0.);
  float pr = 3. / (16. * PI) * (1. + mu * mu), pm = mix(hg(mu, .8), hg(mu, .35), .4), t0 = 0.;
  for (int i = 0; i < 20; i++) { float t1 = far * pow(float(i + 1) / 20., 2.2), dt = t1 - t0, t = (t0 + t1) * .5; t0 = t1; vec3 q = p + d * t; float h = length(q) - R; vec3 D = dens(h) * dt; od += D * .5;
    float b = dot(q, uL), low = sqrt(max(dot(q, q) - b * b, 0.)), shade = b < 0. ? smoothstep(R - 6., R + 9., low) : 1.; float s1 = out_(q, uL, A); vec3 ol = vec3(0.); for (int j = 0; j < 6; j++) { float u0 = pow(float(j) / 6., 2.), u1 = pow(float(j + 1) / 6., 2.); vec3 r = q + uL * s1 * (u0 + u1) * .5; ol += dens(max(length(r) - R, 0.)) * s1 * (u1 - u0); }
    vec3 T = exp(-(BR * (od.x + ol.x) + bm * 1.1 * (od.y + ol.y) + BO * (od.z + ol.z))), Tv = exp(-(BR * od.x + bm * 1.1 * od.y + BO * od.z));
    sum += T * shade * (BR * D.x * pr + bm * D.y * pm) + Tv * exp(-(BR * ol.x * .35 + bm * ol.y * .3 + BO * ol.z)) * shade * (BR * D.x + bm * D.y) * .045; od += D * .5; }
  // under heavy cloud the light is greyer, and there's less of it
  vec3 c = sum * uLRaw; float g = dot(c, vec3(.25, .6, .15)); c = mix(c, vec3(g) * vec3(.8, .92, 1.05), uStorm * .72) * (1. - .45 * uStorm); o = vec4(c + vec3(.5, .68, 1.) * .0007 * uNight, 1.); }`;

// ---- clouds -----------------------------------------------------------------
const CLOUD = `
uniform sampler3D uNoise; const float C0 = 1.25, C1 = 3.1;
float cloud(vec3 p, bool fine){ float h = (p.y - C0) / (C1 - C0); if (h < 0. || h > 1.) return 0.; vec3 q = p + vec3(uDrift.x, 0., uDrift.y);
  float broad = texture(uNoise, vec3(q.xz * .031, .31)).a, mid = texture(uNoise, vec3(q.xz * .083 + .4, .7)).a; float c = clamp((broad * .65 + mid * .35 - .5) * 2.3 + .5 + (uCover - .52) * 1.75, 0., 1.);
  float to = dot(normalize(p), uL); c = clamp(c - uOpen * (.2 + .75 * smoothstep(.9, .992, to) * (1. - uVeil)) + uVeil * .75 * smoothstep(.84, .975, to), 0., 1.); if (c < .02) return 0.;
  float tall = mix(.45, 1., c), shape = smoothstep(0., .09, h) * smoothstep(tall, tall * .35, h);
  float b = texture(uNoise, q * vec3(.12, .17, .12)).r; float d = clamp((b * shape - (1. - c) * .82) / max(.08, 1. - (1. - c) * .82), 0., 1.);
  if (fine && d > 0.) { vec3 r = q * .62 + vec3(0., -uTime * .0022, 0.); float w = texture(uNoise, r).b * .65 + texture(uNoise, r * 2.7).b * .35; w = mix(1. - w, w, clamp(h * 4., 0., 1.)); d = clamp((d - w * .5 * (1. - d * .8)) / (1. - w * .5 * (1. - d * .8) + 1e-3), 0., 1.); }
  return d * mix(1., 1.5, uStorm) * smoothstep(.0, .3, c); }
`;
// The sun that reaches the ground, over 28 km by 28.
const SHADE = `
uniform sampler2D uShade; const vec2 S0 = vec2(-14., -4.); const float SW = 28.;
float sunAt(vec3 p){ vec2 g = p.xz - uL.xz / max(uL.y, .06) * p.y * 0. ; vec2 q = (g + uL.xz * 0. - S0) / SW; return textureLod(uShade, clamp(q, .002, .998), 0.).r; }
`;
export const shadeFS = TOP + LIGHT + CLOUD + `
in vec2 vUV; out vec4 o;
void main(){ vec3 p = vec3(vec2(-14., -4.) + vUV * 28., 0.).xzy; vec3 L = normalize(vec3(uL.x, max(uL.y, .1), uL.z)); float t0 = C0 / L.y, t1 = C1 / L.y, od = 0.; for (int i = 0; i < 12; i++) { float t = mix(t0, t1, (float(i) + .5) / 12.); od += cloud(p + L * t, false); } o = vec4(exp(-od * min(t1 - t0, 5.) / 12. * 7.), 0., 0., 1.); }`;

// Clouds (colour and how much shows through) and, beside them, the beams:
// sunlit haze along each ray to the land and to the far sky, and the same with no clouds.
export const cloudFS = TOP + LIGHT + CLOUD + SHADE + `
uniform sampler2D uView, uWas, uWas1; uniform float uSteps, uKeep; uniform vec2 uShift; in vec2 vUV; layout(location = 0) out vec4 o; layout(location = 1) out vec4 o1;
void main(){ vec3 d = plateDir(vUV); float j = fract(grain(gl_FragCoord.xy) + uFrame * .61803399), mu = dot(d, uL); vec3 E = vec3(0., .0016, 0.), amb = skyAll(), col = vec3(0.); float T = 1., reach = 0., wsum = 0.;
  if (d.y > .012) { float t0 = C0 / d.y, t1 = min(C1 / d.y, 60.); if (t0 < 55.) { t1 = min(t1, t0 + 22.); float n = uSteps, dt = (t1 - t0) / n, t = t0 + dt * j; float ph = mix(hg(mu, .82), hg(mu, -.18), .32), ph1 = mix(hg(mu, .45), hg(mu, -.1), .4), ph2 = .08;
      for (float i = 0.; i < n; i++) { vec3 p = E + d * t; float s = cloud(p, true); if (s > .003) { float od = 0., l = .045; vec3 q = p; for (int k = 0; k < 6; k++) { q += uL * l; od += cloud(q, k < 2) * l; l *= 1.75; }
            float k = 30., x = od * k, h = (p.y - C0) / (C1 - C0); float lit = exp(-x) * ph + exp(-x * .28) * ph1 * .55 + exp(-x * .07) * ph2 * .55; lit *= mix(1., 1. - exp(-s * 9.), .4 * clamp(.6 - mu * .5, 0., 1.));
            vec3 S = uLC * 1.12 * lit * PI * .85 + amb * (.34 + .75 * h) * (1. - .35 * uStorm); float ex = exp(-s * k * dt); col += T * (1. - ex) * S; reach += T * (1. - ex) * t; wsum += T * (1. - ex); T *= ex; if (T < .012) break; } t += dt; }
      float at = wsum > 0. ? reach / wsum : t0, see = exp(-at * (.02 + uHaze * .55)); vec3 hz = air(normalize(vec3(d.x, max(d.y * .45, .01), d.z)), 0.); col = col * see + hz * (1. - see) * (1. - T); } }
  // beams
  float land = texture(uView, vec2(vUV.x, vUV.y * PY / GY)).r / max(texture(uView, vec2(vUV.x, vUV.y * PY / GY)).a, 1e-3); if (vUV.y * PY > GY || texture(uView, vec2(vUV.x, vUV.y * PY / GY)).a < .01) land = 99.;
  float B = 0., U = 0., Bl = 0., Ul = 0., t = 0.; for (int i = 0; i < 28; i++) { float t1 = 16. * pow((float(i) + 1.) / 28., 1.5), dt = t1 - t, m = t + dt * j; vec3 p = E + d * m; if (p.y > C0) break; vec3 g = p - uL * (p.y / max(uL.y, .1)); float w = exp(-p.y / .75) * exp(-m * .09) * dt, s = sunAt(vec3(g.x, 0., g.z)); B += w * s; U += w; if (m < land) { Bl += w * s; Ul += w; } t = t1; }
  // The march stops at .012, so that's nothing.
  T = max(0., T - .012) / .988;
  vec4 c = vec4(col, T), b = vec4(B, U, Bl, Ul); if (uKeep > 0.) {
    // Last time's clouds, looked up where they were then.
    vec2 was = vUV; if (d.y > .012) was = plateUV(d * (wsum > .02 ? reach / wsum : 1.5 / d.y) + vec3(uShift.x, 0., uShift.y)); float moved = length((was - vUV) * vec2(textureSize(uWas, 0))), kc = uKeep * mix(1., .82, smoothstep(.5, 4., moved)); was = mix(vUV, was, smoothstep(.15, .8, moved)); if (was.x < 0. || was.x > 1. || was.y > 1.) kc = 0.;
    c = mix(c, texture(uWas, was), kc); b = mix(b, texture(uWas1, vUV), uKeep); } o = c; o1 = b; }`;
// uView above is the land's colours (a: coverage); depth comes with it here:
export const viewLowFS = TOP + `
uniform sampler2D uG0, uG1; in vec2 vUV; out vec4 o; void main(){ float a = texture(uG1, vUV).a; o = vec4(texture(uG0, vUV).r, 0., 0., a); }`;

// ---- the plate: everything above the water ------------------------------------
// The night sky turns as one piece. uSky takes a direction here to galactic
// coordinates, which the stars' catalogue and the Milky Way are both in.
const NIGHT = `
const float GALAXY = .05;
vec3 thick(vec3 d){ return exp(-vec3(.045, .07, .12) / (max(d.y, 0.) + .06)) * smoothstep(0., .06, d.y); }   // lower down there's more air to come through
`;
// The Milky Way, painted once: 360 degrees round and 45 either side. The middle of
// the galaxy, the arms' star clouds, and the dust in front of them.
export const galaxyFS = TOP + `
in vec2 vUV; out vec4 o;
float n3(vec3 p){ vec3 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); vec4 a = vec4(h1(i), h1(i + vec3(1, 0, 0)), h1(i + vec3(0, 1, 0)), h1(i + vec3(1, 1, 0))), b = vec4(h1(i + vec3(0, 0, 1)), h1(i + vec3(1, 0, 1)), h1(i + vec3(0, 1, 1)), h1(i + vec3(1, 1, 1))); a = mix(a, b, f.z); return mix(mix(a.x, a.y, f.x), mix(a.z, a.w, f.x), f.y); }
float fb(vec3 p, int n){ float s = 0., a = .5, w = 0.; for (int i = 0; i < n; i++) { s += a * n3(p); w += a; a *= .55; p = p.yzx * 2.03 + 17.3; } return s / w; }
float ridge(vec3 p, int n){ float s = 0., a = .5, w = 0.; for (int i = 0; i < n; i++) { float v = 1. - abs(n3(p) * 2. - 1.); s += a * v * v; w += a; a *= .55; p = p.yzx * 2.1 + 9.1; } return s / w; }
float th_(vec3 d, vec3 w){ return fb(d * 13. + w * 1.5 + 3., 6); }
float hump(float x, float at, float w){ x = mod(x - at + PI, 2. * PI) - PI; return exp(-x * x / (w * w)); }
void main(){ float l = (vUV.x - .5) * 2. * PI, b = (vUV.y - .5) * PI * .5; vec3 d = vec3(cos(l) * cos(b), sin(l) * cos(b), sin(b)) + 40.;
  vec3 wv = vec3(fb(d * 5., 4), fb(d * 5. + 31., 4), fb(d * 5. + 67., 4)) - .5; float bw = b + wv.x * .09, mid = hump(l, 0., .62);
  float along = .3 + .55 * hump(l, 0., 1.15) + .28 * hump(l, 1.35, .35) + .34 * hump(l, -1.25, .4) + .1 * hump(l, 2.2, .4);
  float disc = exp(-abs(bw) / mix(.045, .062, mid)) * .95 + exp(-bw * bw / .03) * .07, lumps = smoothstep(.32, .7, fb(d * 16. + wv * 1.4, 7));
  float bulge = exp(-pow(length(vec2(l, bw * 2.1) / .27), 1.4)); float light = along * disc * (.35 + 1.25 * lumps) + bulge * (.75 + .5 * lumps);
  // dust: a rift along the middle that splits the band from the centre to the Swan, breaking up into threads and dark clouds
  float at = bw + (th_(d, wv) - .5) * .05 - .01 - .045 * hump(l, .6, .45), wide = mix(.026, .05, mid), rift = exp(-at * at / (wide * wide)) * (.25 + .6 * max(mid, hump(l, .7, .7)) + .35 * hump(l, -1.1, .4));
  float near = exp(-bw * bw / .02), thread = ridge(d * 17. + wv * 1.6, 7), cl = fb(d * 26. + wv * 1.8, 7), big = fb(d * 9. + wv * 1.2 + 8., 6);
  float dust = rift * smoothstep(.2, .65, cl * .6 + big * .4) * 1.15 + near * (smoothstep(.5, .85, thread) * smoothstep(.4, .65, big) * .7 + smoothstep(.54, .72, cl) * .6);
  vec3 T = exp(-dust * 2.3 * vec3(.78, 1., 1.3)); vec3 tint = mix(vec3(.74, .84, 1.), vec3(1., .84, .64), clamp(mid * .7 + bulge * .6, 0., 1.));
  vec3 c = tint * light * T; float hii = smoothstep(.7, .85, fb(d * 21. + 5., 4)) * exp(-bw * bw / .0025); c += vec3(1., .25, .4) * hii * .35 * along;
  c = pow(c, vec3(1.25)) * (.8 + .4 * n3(d * 420.)); c *= smoothstep(.785, .55, abs(b)); o = vec4(sqrt(clamp(c * .55, 0., 1.)), 1.); }`;
// The stars, one by one, laid on the plate behind the clouds and the mountains.
export const starVS = TOP + NIGHT + `
layout(location = 0) in vec2 aAt; layout(location = 1) in vec2 aLook; uniform mat3 uSky; uniform sampler2D uCloud, uG1; uniform float uNight, uWide; out vec3 vC; flat out float vR;
void main(){ float l = aAt.x * 2. * PI, b = (aAt.y - .5) * PI; vec3 d = vec3(cos(l) * cos(b), sin(l) * cos(b), sin(b)) * uSky; gl_Position = vec4(2., 2., 0., 1.); gl_PointSize = 1.; vC = vec3(0.); vR = 1.;
  vec2 uv = plateUV(d); if (d.z < .1 || d.y < .004 || uv.x < 0. || uv.x > 1. || uv.y > 1.) return;
  float m = aLook.x * 10.2 - 2., bv = aLook.y * 3.1875 - .5, open = textureLod(uCloud, uv, 0.).a; vec2 g = vec2(uv.x, uv.y * PY / GY); if (g.y < 1.) open *= 1. - textureLod(uG1, g, 0.).a; if (open < .02) return;
  // About a third of them twinkle, each in its own uneven time; the rest are steady, but for a shimmer low down.
  float who = fract(aAt.x * 7919. + aAt.y * 3571.), own = fract(who * 57.), lead = smoothstep(6., 3., m), some = smoothstep(.0, .08, who - mix(.64, .4, lead)), t = uTime * (1.6 + own * 2.6) + who * 600.;
  float wave = sin(t) * .5 + sin(t * 1.73 + 2.) * .3 + sin(t * 2.91 + 5.) * .2, low = smoothstep(.5, .06, d.y), tw = mix(1. + wave * .16 * low, exp((wave - .25) * mix(1., 2.2, lead) * (1. + .3 * low)), some);   // bright ones are past what film can show, so theirs swings wider
  // Brighter stars are a little larger, as film and eyes have it, and never smaller than the plate can hold still.
  float F = pow(10., -.4 * m * .93), px = uWide / 3072., r = max(.9, (.8 + .6 * pow(F * tw, .35)) * px);
  vec3 c = mix(mix(vec3(.62, .75, 1.), vec3(1., .97, .93), smoothstep(-.25, .55, bv)), vec3(1., .68, .42), smoothstep(.6, 1.8, bv));
  c *= 1. + vec3(.16, 0., -.16) * sin(t * 1.3 + 1.) * some;
  vC = c * F * tw * open * open * thick(d) * uNight * 2.6 * px * px / (r * r); vR = r; gl_PointSize = ceil(r * 7.); gl_Position = vec4(uv * 2. - 1., 0., 1.); }`;
export const starFS = `#version 300 es
precision highp float; in vec3 vC; flat in float vR; out vec4 o; void main(){ vec2 q = (gl_PointCoord - .5) * ceil(vR * 7.) / vR; float k = dot(q, q); o = vec4(vC * (exp(-k * .9) + .012 / (1. + k * 1.5)) * smoothstep(12., 7., k), 0.); }`;

export const plateFS = TOP + NIGHT + LAND + LIGHT + SHADE + `
uniform sampler2D uG0, uG1, uCloud, uBeam, uGalaxy; uniform mat3 uSky; uniform float uSunSteps; in vec2 vUV; out vec4 o;
void main(){ vec3 d = plateDir(vUV), col = air(d, 0.); float mu = dot(d, uL), ang = acos(clamp(mu, -1., 1.));
  if (uNight > .01) { vec3 g = uSky * d, m = textureLod(uGalaxy, vec2(atan(g.y, g.x) / (2. * PI) + .5, asin(clamp(g.z, -1., 1.)) / (PI * .5) + .5), 0.).rgb; col += m * m * GALAXY * uNight * thick(d); }
  float R = mix(.0095, .014, uNight), disc = smoothstep(R, R * .94, ang); if (disc > 0.) { float lm = sqrt(max(0., 1. - pow(ang / R, 2.))); vec3 u = normalize(cross(vec3(0, 1, 0), uL)), v = cross(uL, u); vec2 m = vec2(dot(d, u), dot(d, v)) / R; float face = mix(.45 + .55 * lm, 1. - .5 * smoothstep(.4, .7, n2(m * 2.1 + 5.) * .65 + n2(m * 5.3) * .35), uNight); vec4 cv = texture(uCloud, vUV); col += uLC * uDisc * disc * face * cv.a * cv.a * smoothstep(.06, .6, cv.a) * (1. - uVeil); }
  col += uLC * (hg(mu, .985) * .0025 + hg(mu, .93) * .006) * (1. - .7 * uStorm) * PI;
  vec4 c = texture(uCloud, vUV), b = texture(uBeam, vUV); col = col * c.a + c.rgb; vec3 S = uLC * mix(hg(mu, .72), hg(mu, .2), .45) * uHaze * 9.;
  vec2 g = vec2(vUV.x, vUV.y * PY / GY); float cov = 0.;
  col = max(col - S * (b.y - b.x) * .5, col * .5) + S * b.x * .5;
  if (g.y < 1.) { vec4 G1 = texture(uG1, g); cov = G1.a; if (cov > .004) { vec4 G0 = texture(uG0, g) / cov; vec3 al = G1.rgb / cov, n = normalize(vec3(G0.y, sqrt(max(.02, 1. - G0.y * G0.y - G0.z * G0.z)), G0.z)), p = d * G0.x + vec3(0., .0016, 0.);
      float sun = 1., t = .02 + G0.x * .002; vec3 q0 = p + n * .012; for (float i = 0.; i < uSunSteps; i++) { vec3 q = q0 + uL * t; if (q.y > 2.7) break; float c_ = q.y - landAt(q.xz); sun = min(sun, .5 + 26. * c_ / t); if (sun < 0.) break; t += max(.03, c_ * .7) * (1. + 14. / uSunSteps * .5); } sun = smoothstep(0., 1., clamp(sun, 0., 1.));
      float nl = max(dot(n, uL), 0.), cs = sunAt(vec3(p.xz - uL.xz * p.y / max(uL.y, .1), 0.).xzy); vec3 A = skyAll(); float back = pow(max(dot(uL, -d) * -.5 + .5, 0.), 3.);
      vec3 E = uLC * (nl * sun * cs) + A * PI * G0.w * (.55 + .45 * n.y) + uLC * sun * cs * .05 * G0.w * max(.2 + dot(-uL, n) * .5, 0.); vec3 L = al / PI * E; if (al.g < .06) L += al * uLC * sun * cs * .22 * back * hg(mu, .5);
      vec3 hz = air(normalize(vec3(d.x, .02, d.z)), 0.); vec3 T = exp(-(vec3(5.8e-3, 13.5e-3, 33.1e-3) * 1.15 + uHaze * 1.2) * G0.x * mix(1., .72, clamp(p.y, 0., 1.))); L = L * T + hz * (1. - T); L = max(L - S * (b.w - b.z) * .5, L * .55) + S * b.z * .5;
      // mist lying on the water and between the trees
      float m = uMist * exp(-max(p.y, 0.) / .035) * (.35 + 1.1 * n2(vec2(p.x * 1.6 + uDrift.x * 4., p.y * 32. - uTime * .012)) * n2(vec2(p.x * 4.3 - uDrift.x * 3., p.y * 60. + 3.)) * 2.); L = mix(L, hz * .8 + A * .3, 1. - exp(-m * 1.5));
      col = mix(col, L, cov); } }
  o = vec4(max(col, 0.), 1. - cov); }`;

// ---- the water ----------------------------------------------------------------
export const WAVES = 44;
// A tile of wind waves: height and slope, and the slopes squared, so that far
// away, where waves are smaller than a pixel, their roughness is still known.
export const waveFS = TOP + `
uniform vec4 uW[${WAVES}]; in vec2 vUV; layout(location = 0) out vec4 o; layout(location = 1) out vec4 o1;
void main(){ vec3 s = vec3(0.); for (int i = 0; i < ${WAVES}; i++) { vec4 w = uW[i]; float a = dot(w.xy, vUV) * 2. * PI + w.w; s += vec3(cos(a), -sin(a) * normalize(w.xy)) * w.z; } o = vec4(s, 1.); o1 = vec4(s.y * s.y, s.z * s.z, s.y * s.z, 1.); }`;
// The pool in front of you, 16 m square, as a sheet of water: height (r) and speed (g).
export const poolFS = TOP + `
uniform sampler2D uPool; uniform vec4 uDrop[24]; uniform vec4 uRain[8]; uniform float uC, uDt; in vec2 vUV; out vec4 o;
void main(){ vec2 e = 1. / vec2(textureSize(uPool, 0)); vec4 c = texture(uPool, vUV); float a = texture(uPool, vUV + vec2(e.x, 0.)).r + texture(uPool, vUV - vec2(e.x, 0.)).r + texture(uPool, vUV + vec2(0., e.y)).r + texture(uPool, vUV - vec2(0., e.y)).r, b = texture(uPool, vUV + e).r + texture(uPool, vUV - e).r + texture(uPool, vUV + vec2(e.x, -e.y)).r + texture(uPool, vUV + vec2(-e.x, e.y)).r;
  float lap = (a * 4. + b - 20. * c.r) / 6.; float v = c.g + lap * uC; vec2 p = vec2(-8., 2.5) + vUV * 16.;
  for (int i = 0; i < 24; i++) { vec4 d = uDrop[i]; if (d.w == 0.) continue; vec2 r = (p - d.xy) / d.z; float q = dot(r, r); if (q < 9.) v += d.w * (1. - q * .5) * exp(-q); }
  for (int i = 0; i < 8; i++) { vec4 d = uRain[i]; if (d.w == 0.) continue; vec2 r = (p - d.xy) / d.z; float q = dot(r, r); if (q < 9.) v += d.w * (1. - q * .5) * exp(-q); }
  vec2 k = smoothstep(vec2(0.), vec2(.08), vUV) * smoothstep(vec2(1.), vec2(.92), vUV); float edge = k.x * k.y; v *= mix(.9, .9975, edge); o = vec4((c.r + v * uDt) * mix(.96, .9996, edge), v, 0., 1.); }`;

export const waterFS = TOP + LIGHT + SHADE + `
uniform sampler2D uCloud, uPlate, uWave, uWave2, uFineW, uFineW2, uPool, uBed; uniform float uTaps, uLods, uWindK; in vec2 vUV; out vec4 o;
vec2 poolSlope(vec2 p, float f){ vec2 u = (p - vec2(-8., 2.5)) / 16.; if (u.x < .01 || u.x > .99 || u.y < .01 || u.y > .99) return vec2(0.); float e = max(1. / 512., f / 16.); return vec2(texture(uPool, u + vec2(e, 0.)).r - texture(uPool, u - vec2(e, 0.)).r, texture(uPool, u + vec2(0., e)).r - texture(uPool, u - vec2(0., e)).r) / (2. * e * 16.); }
float gust(vec2 p){ vec2 q = p * .055 - uDrift * 260. * vec2(1., .35); return .5 + n2(q) * .75 + n2(q * 3.1 + 4.) * .35; }
vec3 plate(vec3 r, float lod){ return textureLod(uPlate, clamp(plateUV(r), vec2(.003), vec2(.997)), lod).rgb; }
void main(){ vec3 d = normalize(vec3((vUV.x - .5) * uAspect * TAN, (vUV.y - HZ) * TAN, 1.));
  if (d.y >= -.0004) { o = vec4(textureLod(uPlate, plateUV(d), 0.).rgb, 1.); return; }
  float t = EYE / -d.y; vec2 p = d.xz * t; float px = TAN / float(textureSize(uPlate, 0).y) * t;
  vec2 dx = dFdx(p), dy = dFdy(p); vec2 ua = p / 41., ub = mat2(.8, -.6, .6, .8) * p / 5.3; mat2 back = mat2(.8, .6, -.6, .8); float g = gust(p) * smoothstep(-.1, 1., min(1., t / 12.) + .35);
  vec4 A = textureGrad(uWave, ua, dx / 41., dy / 41.), Bv = textureGrad(uFineW, ub, mat2(.8, -.6, .6, .8) * dx / 5.3, mat2(.8, -.6, .6, .8) * dy / 5.3); vec4 A2 = textureGrad(uWave2, ua, dx / 41., dy / 41.), B2 = textureGrad(uFineW2, ub, mat2(.8, -.6, .6, .8) * dx / 5.3, mat2(.8, -.6, .6, .8) * dy / 5.3);
  float near = smoothstep(3., 9., t) * .75 + .25; vec2 ring = poolSlope(p, length(dy) * .35); vec2 s = (A.yz + back * Bv.yz) * g * near + ring;
  float var = (max(A2.x - A.y * A.y, 0.) + max(A2.y - A.z * A.z, 0.) + max(B2.x - Bv.y * Bv.y, 0.) + max(B2.y - Bv.z * Bv.z, 0.)) * .5 * g * g * near * near + 1.2e-5 + uWindK * .00035 * g;
  float sd = sqrt(var), cosv = -d.y; vec3 col = vec3(0.); float F0 = .02, Fs = 0., wt = 0.;
  // the sky and the land, seen in a spread of facets as rough as the water is
  for (float i = 0.; i < uTaps; i++) { float u = (i + .5) / uTaps, a = i * 2.39996 + 1.1; float r = sqrt(-2. * log(1. - u * .96)) * sd; vec2 q = s + (uTaps > 1.5 ? vec2(cos(a), sin(a)) * r : vec2(0.)); vec3 n = normalize(vec3(-q.x, 1., -q.y)); float c = dot(n, -d); if (c < .01) { n = normalize(n + d * (.015 - c)); c = .015; } vec3 R = reflect(d, n); R.y = abs(R.y) + .002; float F = F0 + (1. - F0) * pow(1. - c, 5.), w = max(c / max(cosv, .02), .05); w = min(w, 3.); col += plate(R, max(0., log2(sd * 700. / sqrt(uTaps) + 1.) * .9)) * F * w; Fs += F * w; wt += w; }
  col /= wt; Fs /= wt;
  // the sun in it: how many of those facets face just the right way
  vec3 H = normalize(uL - d); if (H.y > .02) { vec2 hs = -H.xz / H.y - s; float v = var + 9e-5, P = exp(-dot(hs, hs) / (2. * v)) / (2. * PI * v), F = F0 + (1. - F0) * pow(1. - clamp(dot(H, uL), 0., 1.), 5.); float ahead = smoothstep(.2, .45, uL.z), cl = 0.; vec2 su = plateUV(uL); for (int i = 0; i < 5; i++) cl += textureLod(uCloud, su + vec2(i == 1 ? 1. : i == 2 ? -1. : 0., i == 3 ? 1. : i == 4 ? -1. : 0.) * .004, 0.).a * .2; cl = mix(pow(sunAt(vec3(0., 0., .6)), 3.), cl * cl, ahead); float seen = mix(1., textureLod(uPlate, plateUV(uL), 1.5).a, ahead) * (1. - uVeil) * smoothstep(-.01, .02, uL.y); float k = F * P / (4. * max(cosv, .03) * pow(H.y, 4.)); col += uLC * min(k, 90.) * seen * cl; }
  // under the surface: the bed close by, and the lake's own colour further out
  vec3 n = normalize(vec3(-s.x, 1., -s.y)), r = refract(d, n, .75); float deep = .16 + max(0., t - 3.4) * .115 + .1 * n2(p * .35), path = deep / max(-r.y, .2); vec2 bp = p + r.xz * path; vec4 bed = textureGrad(uBed, bp / 2.6, dx / 2.6, dy / 2.6); vec3 al = bed.rgb * bed.rgb; vec3 amb = skyAll();
  float e = .035; vec2 sl = poolSlope(bp + vec2(e, 0.), .02) - poolSlope(bp - vec2(e, 0.), .02), sm = poolSlope(bp + vec2(0., e), .02) - poolSlope(bp - vec2(0., e), .02); vec4 c0 = texture(uFineW, mat2(.8, -.6, .6, .8) * (bp + vec2(e, 0.)) / 5.3, 1.) - texture(uFineW, mat2(.8, -.6, .6, .8) * (bp - vec2(e, 0.)) / 5.3, 1.), c1 = texture(uFineW, mat2(.8, -.6, .6, .8) * (bp + vec2(0., e)) / 5.3, 1.) - texture(uFineW, mat2(.8, -.6, .6, .8) * (bp - vec2(0., e)) / 5.3, 1.); float cv = (sl.x + sm.y) / (2. * e) + ((back * c0.yz).x + (back * c1.yz).y) * g / (2. * e) * .8, ca = clamp(pow(max(1. + cv * deep * .28, .15), 1.6), .25, 4.);
  float cs = sunAt(vec3(0., 0., .2)); vec3 K = vec3(.62, .2, .22), Tw = exp(-K * path * 1.35); vec3 lit = uLC * max(uL.y, .02) * 1.1 * cs * ca * exp(-K * deep) + amb * PI * .8; vec3 body = (uLC * max(uL.y, .03) * cs + amb * PI) / PI * vec3(.006, .021, .022); vec3 under = al * .55 / PI * lit * Tw + body * (1. - Tw); col += under * (1. - Fs) * .95;
  float hzT = 1. - exp(-t * .001 * (uHaze * 1.1 + .02) - uMist * smoothstep(60., 1500., t) * .55 * (.5 + n2(vec2(p.x * .006 + uDrift.x * 3., t * .002)))); vec3 hz = air(normalize(vec3(d.x, .02, d.z)), 0.); col = mix(col, hz * .85 + amb * .2, hzT);
  o = vec4(max(col, 0.), 1.); }`;

// ---- close to the lens: willow leaves and reeds, out of focus -------------------
const NEAR = TOP + LIGHT + `
out vec2 vQ; out vec4 vC; void put(vec2 c, float l, float w, float an, vec2 q){ float s = sin(an), k = cos(an); vec2 r = vec2(q.x * l * k - q.y * w * s, q.x * l * s + q.y * w * k); vQ = q; gl_Position = vec4((c.x + r.x) / uAspect * 2. - 1., (c.y + r.y) * 2. - 1., 0., 1.); }
float rn(int i, int k){ return h1(vec3(float(i), float(k), 3.)); }
vec3 leafLight(vec2 p, vec3 al, float thin){ vec3 d = normalize(vec3((p.x - .5 * uAspect) * TAN, (p.y - HZ) * TAN, 1.)); float mu = dot(d, uL); return al * (skyAll() * 2.1 + uLC * .05) + al * vec3(1.25, 1.15, .5) * uLC * (hg(mu, .6) * .9 + .02) * thin * (1. - .8 * uStorm); }
`;
export const leafVS = NEAR + `
uniform vec4 uSt[44]; uniform float uLeaves, uWindK;
void main(){ vec2 q = vec2((gl_VertexID & 1) * 2 - 1, (gl_VertexID >> 1) * 2 - 1); int L = int(uLeaves), T = 6, n = gl_InstanceID / (L + T), k = gl_InstanceID % (L + T), sd = n * 97 + k; vec4 S = uSt[n]; float s = k < T ? (float(k) + .5) / float(T) : (float(k - T) + rn(sd, 1)) / float(L), b = S.w;
  vec2 p = vec2(S.x * uAspect + b * S.z * s * s, S.y - S.z * (s - .3 * b * b * s * s)), t = vec2(2. * b * s, -1. + .6 * b * b * s); float dir = atan(t.y, t.x);
  if (k < T) { vC = vec4(leafLight(p, vec3(.05, .04, .02), .1), 1.); put(p, S.z / float(T) * .56, .0013, dir, q); return; }
  float sw = rn(sd, 2) > .5 ? 1. : -1., an = dir + sw * mix(.1, .5, rn(sd, 4)) + sin(uTime * mix(2.2, 5., rn(sd, 3)) + float(sd)) * (.05 + .3 * uWindK), l = mix(.012, .026, rn(sd, 10)) * (1. - .35 * s); p += vec2(cos(an), sin(an)) * l; vec3 al = mix(vec3(.03, .055, .012), vec3(.09, .105, .025), rn(sd, 6)); vC = vec4(leafLight(p, al, mix(.4, 1., rn(sd, 7))), .97); put(p, l, l * .115 * mix(.35, 1., abs(cos(uTime * .7 * rn(sd, 8) + float(sd)))), an, q); }`;
export const reedVS = NEAR + `
layout(location = 0) in vec4 aR; layout(location = 1) in vec4 aS;
void main(){ float s = float(gl_VertexID / 2) / 11., side = float(gl_VertexID & 1) * 2. - 1., h = aR.y, bd = aR.z + aS.y; vec2 p = vec2(aR.x * uAspect + bd * h * s * s, -.05 + h * (s - .28 * bd * bd * s * s)), d = normalize(vec2(2. * bd * h * s, h * (1. - .56 * bd * bd * s))); float w = aR.w * 1.25 * (1. - s * .85), head = aS.w * step(.74, s) * step(s, .93); w += .0052 * head;
  p += vec2(-d.y, d.x) * w * side; vQ = vec2(0., side); vec3 al = mix(vec3(.055, .06, .02), vec3(.13, .105, .04), aS.x); if (head > .5) al = vec3(.05, .024, .012); vC = vec4(leafLight(p, al, head > .5 ? .05 : .7 * s), 1.); gl_Position = vec4(p.x / uAspect * 2. - 1., p.y * 2. - 1., 0., 1.); }`;
export const leafFS = `#version 300 es
precision highp float; in vec2 vQ; in vec4 vC; out vec4 o; void main(){ float a = smoothstep(1., .55, abs(vQ.y) + vQ.x * vQ.x * .92) * vC.a; o = vec4(vC.rgb * (1. + .25 * vQ.y) * a, a); }`;
// Rain: streaks caught by the light.
export const rainVS = NEAR + `
uniform float uWindK, uAmount, uPx;
void main(){ vec2 q = vec2((gl_VertexID & 1) * 2 - 1, (gl_VertexID >> 1) * 2 - 1); int i = gl_InstanceID; float dep = rn(i, 1), t = uTime * mix(1.3, 2.7, dep) + rn(i, 2) * 9.; int c = i + (int(floor(t)) & 1023) * 7919; float y = 1.1 - fract(t) * 1.25, sl = .06 + .28 * uWindK; vec2 p = vec2((rn(c, 3) * 1.3 - .25 + (1. - y) * sl / uAspect) * uAspect, y); vC = vec4(skyAll() * 2.2 + uLC * .02, uAmount * mix(.05, .2, dep)); float wd = mix(.0005, .0012, dep), wp = max(wd, uPx * 1.1); vC.a *= wd / wp * .75; put(p, mix(.035, .1, dep), wp, -1.5708 + sl, q); }`;

// ---- developing it ------------------------------------------------------------
export const downFS = `#version 300 es
precision highp float; uniform sampler2D uTex; uniform float uFirst; in vec2 vUV; out vec4 o;
void main(){ vec2 e = 1. / vec2(textureSize(uTex, 0)); vec4 s = vec4(0.); float w = 0.; for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) { vec4 c = texture(uTex, vUV + vec2(x, y) * e * 1.5); c = min(c, vec4(400.)); float k = (x == 0 ? 2. : 1.) * (y == 0 ? 2. : 1.); if (uFirst > .5) k /= 1. + max(c.r, max(c.g, c.b)) * .25; s += c * k; w += k; } o = s / w; }`;
export const upFS = `#version 300 es
precision highp float; uniform sampler2D uTex, uSame; uniform float uMix; in vec2 vUV; out vec4 o;
void main(){ vec2 e = 1. / vec2(textureSize(uTex, 0)); vec4 s = vec4(0.); for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) s += texture(uTex, vUV + vec2(x, y) * e) * (x == 0 ? 2. : 1.) * (y == 0 ? 2. : 1.); o = mix(texture(uSame, vUV), s / 16., uMix); }`;
// How bright the picture is, followed slowly, as an eye does.
export const meterFS = `#version 300 es
precision highp float; uniform sampler2D uTex, uWas; uniform float uRate; out vec4 o;
void main(){ float s = 0., w = 0.; for (int x = 0; x < 12; x++) for (int y = 0; y < 8; y++) { vec2 u = (vec2(x, y) + .5) / vec2(12., 8.); vec3 c = textureLod(uTex, u, 0.).rgb; float k = 1. - .6 * length(u - vec2(.5, .5)); s += log(max(dot(c, vec3(.2126, .7152, .0722)), 1e-5)) * k; w += k; } float v = s / w, was = texelFetch(uWas, ivec2(0), 0).r; o = vec4(uRate >= 1. ? v : mix(was, v, uRate), 0., 0., 1.); }`;
// How film takes bright light (AgX, more or less), and back to the screen.
export const FILM = `vec3 film(vec3 v){ const mat3 M = mat3(.842479062253094, .0423282422610123, .0423756549057051, .0784335999999992, .878468636469772, .0784336, .0792237451477643, .0791661274605434, .879142973793104); v = clamp((log2(max(M * v, 1e-10)) + 12.47393) / 16.5, 0., 1.); vec3 a = v * v, b = a * a; return 15.5 * b * a - 40.14 * b * v + 31.96 * b - 6.868 * a * v + .4298 * a + .1191 * v - .00232; }
const mat3 UNFILM = mat3(1.19687900512017, -.0528968517574562, -.0529716355144438, -.0980208811401368, 1.15190312990417, -.0980434501171241, -.0990297440797205, -.0989611768448433, 1.15107367264116);`;
export const developFS = TOP + `
uniform sampler2D uTex, uGlow, uNear, uMeter, uOld; uniform float uNight, uWarm, uFade, uShine, uStorm; in vec2 vUV; out vec4 o;
${FILM}
void main(){ vec3 c = texture(uTex, vUV).rgb; vec4 n = texture(uNear, vUV); c = c * (1. - n.a) + n.rgb; c = mix(c, texture(uGlow, vUV).rgb, .055 + .03 * uShine);
  float ev = exp(texelFetch(uMeter, ivec2(0), 0).r), heavy = smoothstep(.45, .8, uStorm), key = mix(mix(.21, .115, heavy), .055, uNight); c *= key / max(ev, 1e-4) * (1. + .18 * uShine);
  vec2 q = (vUV - .5) * vec2(uAspect, 1.); c *= 1. / pow(1. + dot(q, q) * .28, 2.); c *= mix(vec3(1.), vec3(1.07, 1., .9), uWarm * .8 + .12);
  c = film(c); float l = dot(c, vec3(.2126, .7152, .0722)); c = pow(max(c, 0.), vec3(1.12)); c = max(mix(vec3(pow(l, 1.12)), c, mix(mix(1.28, .72, heavy), .95, uNight)), 0.); c = clamp(UNFILM * c, 0., 1.);
  float gr = h1(vec3(gl_FragCoord.xy, floor(uTime * 24.))) - .5; c += gr * .022 * (1. - .6 * l); if (uFade > 0.) c = mix(c, texture(uOld, vUV).rgb, uFade); o = vec4(c, 1.); }`;
