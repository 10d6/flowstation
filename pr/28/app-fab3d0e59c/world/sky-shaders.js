// What a night sky is drawn with, whatever's in it: noise, the Milky Way, the stars, and the glow and film at the end.
// (The aurora itself is in aurora-shaders.js.)
export const FULL = `#version 300 es
out vec2 vUV; void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vUV = p; gl_Position = vec4(p * 2. - 1., 0., 1.); }`;

export const TOP = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D;
#define PI 3.14159265
uniform float uAspect, uTime, uFrame;
uint hu(uvec3 q){ q = q * 1664525u + 1013904223u; q.x += q.y * q.z; q.y += q.z * q.x; q.z += q.x * q.y; q ^= q >> 16; q.x += q.y * q.z; q.y += q.z * q.x; q.z += q.x * q.y; return q.x ^ q.y ^ (q.z >> 7); }
float h1(vec3 p){ return float(hu(uvec3(ivec3(floor(p)))) >> 8) / 16777216.; }
vec2 h2(vec2 p){ uint a = hu(uvec3(ivec3(floor(vec3(p, 7.))))); return vec2(float(a & 65535u), float(a >> 16)) / 65535.; }
vec3 h3(vec3 p){ uint a = hu(uvec3(ivec3(floor(p)))), b = a * 1664525u + 1013904223u; return vec3(float(a & 65535u), float(a >> 16), float((b >> 8) & 65535u)) / 65535.; }
float n2(vec2 p){ vec2 i = floor(p), f = p - i; f = f * f * f * (f * (f * 6. - 15.) + 10.); return mix(mix(h1(vec3(i, 1.)), h1(vec3(i + vec2(1, 0), 1.)), f.x), mix(h1(vec3(i + vec2(0, 1), 1.)), h1(vec3(i + vec2(1, 1), 1.)), f.x), f.y); }
float grain(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
`;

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

// The stars, one by one. (Where each goes is the world's own.)
export const starFS = `#version 300 es
precision highp float; in vec3 vC; flat in float vR; out vec4 o; void main(){ vec2 q = (gl_PointCoord - .5) * ceil(vR * 7.) / vR; float k = dot(q, q); o = vec4(vC * (exp(-k * .9) + .012 / (1. + k * 1.5)) * smoothstep(12., 7., k), 0.); }`;

// Developing it: the glow, smaller and smaller and back up.
export const downFS = `#version 300 es
precision highp float; uniform sampler2D uTex; uniform float uFirst; in vec2 vUV; out vec4 o;
void main(){ vec2 e = 1. / vec2(textureSize(uTex, 0)); vec4 s = vec4(0.); float w = 0.; for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) { vec4 c = texture(uTex, vUV + vec2(x, y) * e * 1.5); c = min(c, vec4(400.)); float k = (x == 0 ? 2. : 1.) * (y == 0 ? 2. : 1.); if (uFirst > .5) k /= 1. + max(c.r, max(c.g, c.b)) * .25; s += c * k; w += k; } o = s / w; }`;

export const upFS = `#version 300 es
precision highp float; uniform sampler2D uTex, uSame; uniform float uMix; in vec2 vUV; out vec4 o;
void main(){ vec2 e = 1. / vec2(textureSize(uTex, 0)); vec4 s = vec4(0.); for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) s += texture(uTex, vUV + vec2(x, y) * e) * (x == 0 ? 2. : 1.) * (y == 0 ? 2. : 1.); o = mix(texture(uSame, vUV), s / 16., uMix); }`;

// How film takes bright light (AgX, more or less), and back to the screen.
export const FILM = `vec3 film(vec3 v){ const mat3 M = mat3(.842479062253094, .0423282422610123, .0423756549057051, .0784335999999992, .878468636469772, .0784336, .0792237451477643, .0791661274605434, .879142973793104); v = clamp((log2(max(M * v, 1e-10)) + 12.47393) / 16.5, 0., 1.); vec3 a = v * v, b = a * a; return 15.5 * b * a - 40.14 * b * v + 31.96 * b - 6.868 * a * v + .4298 * a + .1191 * v - .00232; }
const mat3 UNFILM = mat3(1.19687900512017, -.0528968517574562, -.0529716355144438, -.0980208811401368, 1.15190312990417, -.0980434501171241, -.0990297440797205, -.0989611768448433, 1.15107367264116);`;
