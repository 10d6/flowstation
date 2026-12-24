// The same value noise in JavaScript and in the shaders, so the wind that
// bends a reed (moved here) is the wind that darkens the water (drawn there).
export const NOISE_GLSL = `
uint hashu(uvec2 q){ q = q * 1664525u + 1013904223u; q.x += q.y * 1664525u; q.y += q.x * 1664525u; q ^= q >> 16; q.x += q.y * 1664525u; q.y += q.x * 1664525u; return q.x ^ (q.y >> 16); }
float hash(vec2 p){ return float(hashu(uvec2(ivec2(floor(p)))) >> 8) / 16777216.; }
float rnd(int i, int k){ return float(hashu(uvec2(i, k)) >> 8) / 16777216.; }
float vnoise(vec2 p){ vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 17.3; a *= .5; } return s; }
`;
const M = 1664525, A = 1013904223;
export function hash(x, y) {
  let a = (Math.imul(x | 0, M) + A) >>> 0, b = (Math.imul(y | 0, M) + A) >>> 0;
  a = (a + Math.imul(b, M)) >>> 0; b = (b + Math.imul(a, M)) >>> 0;
  a = (a ^ (a >>> 16)) >>> 0; b = (b ^ (b >>> 16)) >>> 0;
  a = (a + Math.imul(b, M)) >>> 0; b = (b + Math.imul(a, M)) >>> 0;
  return ((a ^ (b >>> 16)) >>> 8) / 16777216;
}
export function vnoise(x, y) {
  const i = Math.floor(x), j = Math.floor(y);
  let u = x - i, v = y - j;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
