// The night sky with an aurora. Heights and distances are in kilometres. The order:
//   curtain   where the curtains stand, seen from above: thin folded lines, with
//             the rays in them and the light the notes have put there
//   aurora    straight up through that, from 95 to 320 km: each height glows its own colour
//   cloud     thin low cloud, lit from above by the aurora
//   sky       the dusk that's left, the Milky Way, and then the stars one by one
//   develop   glow and film
import { FILM, TOP } from "./photo-shaders.js";

const EYE = TOP + `
// Looking up a little, so nothing is in view but sky.
const float TILT = .47, WIDE = .92, NEAR = 70., FAR = 1500., SIDE = 1.75;
vec3 look(vec2 uv){ vec3 v = vec3((uv.x - .5) * uAspect * WIDE, (uv.y - .5) * WIDE, 1.); return normalize(vec3(v.x, v.y * cos(TILT) + sin(TILT), cos(TILT) - v.y * sin(TILT))); }
vec3 back(vec3 d){ return vec3(d.x, d.y * cos(TILT) - d.z * sin(TILT), d.y * sin(TILT) + d.z * cos(TILT)); }
vec2 seen(vec3 d){ vec3 v = back(d); return v.z < .05 ? vec2(9.) : vec2(v.x / v.z / WIDE / uAspect, v.y / v.z / WIDE) + .5; }
// The map of the curtains: finer nearby, coarser far off.
vec2 onMap(vec2 p){ return vec2(p.x / max(p.y, 1.) / SIDE * .5 + .5, log(max(p.y, 1.) / NEAR) / log(FAR / NEAR)); }
vec3 thin(vec3 d){ return exp(-vec3(.05, .08, .14) / (max(d.y, 0.) + .07)); }
`;

export const curtainFS = EYE + `
uniform sampler2D uTouch; uniform float uFlow, uAct, uStorm, uShine; in vec2 vUV; out vec4 o;
vec2 bend(vec2 p){ float t = uFlow;
  p += (vec2(n2(p * .33 + vec2(t * .05, 3.)), n2(p * .33 + vec2(9., t * .043))) - .5) * vec2(3.2, 4.6);
  p += (vec2(n2(p * 1.05 + vec2(t * .13, 17.)), n2(p * 1.05 + vec2(31. - t * .1, 5.))) - .5) * (1.25 + .7 * uAct);
  p += (vec2(n2(p * 3.1 + vec2(-t * .31, 41.)), n2(p * 3.1 + vec2(t * .27, 53.))) - .5) * (.12 + .26 * uAct); return p; }
float fine(float s, float t){ float a = n2(vec2(s * 7., t * .5)), b = n2(vec2(s * 19. + 7., t * .9)), c = n2(vec2(s * 47. + 3., t * 1.3)); return a * .45 + b * .35 + c * .2; }
// The notes' light, by where across the view it is. x: warmth that lingers, y: the touch itself.
vec2 touch(float x){ float c = clamp(x, 0., 1.) * 128. - .5, i = floor(c); return mix(texelFetch(uTouch, ivec2(clamp(i, 0., 127.), 0), 0).xy, texelFetch(uTouch, ivec2(clamp(i + 1., 0., 127.), 0), 0).xy, smoothstep(0., 1., c - i)); }
void main(){ float z = NEAR * exp(vUV.y * log(FAR / NEAR)), x = (vUV.x * 2. - 1.) * SIDE * z; vec2 p = vec2(x, z) / 100.; const float E = .04;
  vec2 q = bend(p); float gx = bend(p + vec2(E, 0.)).y - q.y, gy = bend(p + vec2(0., E)).y - q.y, slope = max(length(vec2(gx, gy)) / E, .35);
  // what's seen at this place, about 130 km up
  vec2 e = touch(seen(normalize(vec3(x, 130., z))).x); float live = clamp(uAct + e.x * .8, 0., 1.6), all = 0., glow = 0., rays = 0., high = 0.;
  for (int k = 0; k < 4; k++) { float at = k == 0 ? 2.7 : k == 1 ? 4.5 : k == 2 ? 7. : 1.35, on = k == 0 ? 1. : k == 1 ? .75 : k == 2 ? .55 : smoothstep(.45, 1.1, live) * .8; float d = (q.y - at) / slope, s = q.x + float(k) * 13.7;
    float w = mix(.05, .034, clamp(live, 0., 1.)) * (1. + .12 * at), body = exp(-d * d / (w * w)), veil = d > 0. ? exp(-d / .42) : exp(-d * d / .01);
    float along = smoothstep(.22, .72, n2(vec2(s * .55 - uFlow * .11, float(k) * 7. + uFlow * .03))), r = fine(s, uFlow), ray = mix(1., .25 + 1.9 * smoothstep(.34, .74, r), clamp(.3 + .7 * live, 0., 1.));
    float b = on * (.18 + .82 * along); all += body * b * ray; glow += veil * b * .11; rays += body * b * ray * r; high += body; }
  float power = .3 + .75 * uAct + 1.5 * e.x + 1.1 * e.y + .8 * uShine, h = clamp(.12 + .4 * rays / max(all, .05) * live + .5 * e.x + .35 * e.y, 0., 1.4);
  o = vec4(all * power, h, glow * (.5 + .5 * power), clamp(uStorm * .9 + .22 * live + .3 * e.x, 0., 1.5)); }`;

export const auroraFS = EYE + `
uniform sampler2D uCurtain, uWas; uniform float uSteps, uKeep; in vec2 vUV; out vec4 o;
void main(){ vec3 d = look(vUV), c = vec3(0.); float up = max(d.y, .045), jit = fract(grain(gl_FragCoord.xy) + uFrame * .61803399), was = 94.;
  float turn = length(d.xz) / up;
  for (float i = 0.; i < uSteps; i++) { float k = (i + jit) / uSteps, h = 94. + 230. * pow(k, 1.75), dh = 230. * 1.75 * pow(max(k, .002), .75) / uSteps; vec2 p = d.xz / up * h; if (p.y > FAR) break;
    // Seen from the ground, one step up is this far across the map: blur to match, so steps never show as copies.
    vec2 m = onMap(p); if (m.y < 0.) continue; float lod = clamp(log2(dh / h * float(textureSize(uCurtain, 0).y) / 3.2) - .6, 0., 4.); vec4 s = textureLod(uCurtain, m, lod);
    float tall = 9. + 62. * s.g, g = smoothstep(94., 103., h) * exp(-max(h - 103., 0.) / tall), red = smoothstep(150., 235., h) * exp(-max(h - 235., 0.) / 60.) * s.a, low = exp(-pow((h - 97.) / 4.5, 2.)) * smoothstep(.35, 1.1, s.g), top = smoothstep(115., 175., h) * exp(-max(h - 175., 0.) / 45.) * s.g;
    c += smoothstep(322., 215., h) * dh * ((s.r * 1.15 + s.b) * g * vec3(.1, 1., .36) + (s.r * .5 + s.b * .9) * red * vec3(1., .06, .16) * .42 + s.r * low * vec3(1., .16, .55) * 1.1 + s.r * top * vec3(.36, .22, 1.) * .3); }
  c *= min(1. / up, 4.5) * .0125 * thin(d) * smoothstep(.02, .13, d.y);
  o = vec4(mix(c, texture(uWas, vUV).rgb, uKeep), 1.); }`;

export const veilFS = EYE + `
uniform sampler3D uNoise; uniform sampler2D uAurora; uniform float uCover, uDusk, uMist; uniform vec2 uDrift; in vec2 vUV; out vec4 o;
float dens(vec2 p){ float a = textureLod(uNoise, vec3(p * .045, .31), 0.).a, b = textureLod(uNoise, vec3(p * .16, .67), 0.).r, c = textureLod(uNoise, vec3(p * .61, .13), 0.).g; return a * .5 + b * .38 + c * .16; }
void main(){ vec3 d = look(vUV); vec2 p = d.xz / (max(d.y, 0.) + .12) * 5. + uDrift; float n = dens(p), k = mix(.86, .4, uCover), a = smoothstep(k, k + .24, n), thick = smoothstep(k, k + .5, n);
  a *= .9 * smoothstep(.0, .25, uCover); vec3 lit = textureLod(uAurora, vec2(.5, .55), 5.).rgb * .5 + textureLod(uAurora, vUV, 4.).rgb * .55; vec3 c = lit * (.3 + .5 * (1. - thick)) + vec3(.35, .55, 1.) * (.0016 + .02 * uDusk) * (1. - .5 * thick);
  float haze = uMist * .5 * exp(-max(d.y, 0.) * 7.); c = mix(c, lit * .4 + vec3(.3, .5, .9) * (.003 + .03 * uDusk), haze); a = 1. - (1. - a) * (1. - haze); o = vec4(c, a); }`;

export const skyFS = EYE + `
uniform sampler2D uAurora, uVeil, uGalaxy; uniform mat3 uSky; uniform float uDusk; in vec2 vUV; out vec4 o;
void main(){ vec3 d = look(vUV), g = uSky * d; vec3 m = textureLod(uGalaxy, vec2(atan(g.y, g.x) / (2. * PI) + .5, asin(clamp(g.z, -1., 1.)) / (PI * .5) + .5), 0.).rgb;
  vec3 c = vec3(.42, .62, 1.) * .0012 + vec3(.3, .75, .5) * .0016 * exp(-d.y * 3.5);                     // the air's own faint light
  c += uDusk * (vec3(.03, .1, .3) * .085 * exp(-d.y * 1.6) + vec3(.1, .3, .46) * .1 * exp(-d.y * 5.) + vec3(1., .4, .16) * .07 * exp(-d.y * 12.));
  c += m * m * .055 * thin(d) * (1. - .8 * uDusk); c += texture(uAurora, vUV).rgb; vec4 v = texture(uVeil, vUV); o = vec4(c * (1. - v.a) + v.rgb * v.a, 1.); }`;

export const pointVS = EYE + `
layout(location = 0) in vec2 aAt; layout(location = 1) in vec2 aLook; uniform mat3 uSky; uniform sampler2D uVeil; uniform float uTall, uDusk; out vec3 vC; flat out float vR;
void main(){ float l = aAt.x * 2. * PI, b = (aAt.y - .5) * PI; vec3 d = vec3(cos(l) * cos(b), sin(l) * cos(b), sin(b)) * uSky; gl_Position = vec4(2., 2., 0., 1.); gl_PointSize = 1.; vC = vec3(0.); vR = 1.;
  vec2 uv = seen(d); if (d.y < .01 || uv.x < 0. || uv.x > 1. || uv.y < 0. || uv.y > 1.) return; float open = 1. - textureLod(uVeil, uv, 0.).a; if (open < .02) return;
  float m = aLook.x * 10.2 - 2., bv = aLook.y * 3.1875 - .5, px = uTall / 1080.;
  // About a third of them twinkle, each in its own uneven time, as over the lake.
  float who = fract(aAt.x * 7919. + aAt.y * 3571.), own = fract(who * 57.), lead = smoothstep(6., 3., m), some = smoothstep(.0, .08, who - mix(.64, .4, lead)), t = uTime * (1.6 + own * 2.6) + who * 600., low = smoothstep(.5, .06, d.y);
  float wave = sin(t) * .5 + sin(t * 1.73 + 2.) * .3 + sin(t * 2.91 + 5.) * .2, tw = mix(1. + wave * .16 * low, exp((wave - .25) * mix(1., 2.2, lead) * (1. + .3 * low)), some), F = pow(10., -.4 * m * .93), r = max(.75, (.62 + .55 * pow(F * tw, .35)) * px);
  vec3 c = mix(mix(vec3(.62, .75, 1.), vec3(1., .97, .93), smoothstep(-.25, .55, bv)), vec3(1., .68, .42), smoothstep(.6, 1.8, bv)); c *= 1. + vec3(.16, 0., -.16) * sin(t * 1.3 + 1.) * some;
  vC = c * F * tw * open * open * thin(d) * (1. - .75 * uDusk) * 3. * px * px / (r * r); vR = r; gl_PointSize = ceil(r * 7.); gl_Position = vec4(uv * 2. - 1., 0., 1.); }`;

export const finishFS = EYE + `
uniform sampler2D uTex, uGlow, uOld; uniform float uFade, uShine; in vec2 vUV; out vec4 o; ${FILM}
void main(){ vec3 c = mix(texture(uTex, vUV).rgb, texture(uGlow, vUV).rgb, .09 + .03 * uShine); vec2 q = (vUV - .5) * vec2(uAspect, 1.); c *= 5.2 / pow(1. + dot(q, q) * .22, 2.);
  c = film(c); float l = dot(c, vec3(.2126, .7152, .0722)); c = pow(max(c, 0.), vec3(1.16)); c = max(mix(vec3(pow(l, 1.16)), c, 1.22), 0.); c = clamp(UNFILM * c, 0., 1.);
  c += (h1(vec3(gl_FragCoord.xy, floor(uTime * 24.))) - .5) * .018; if (uFade > 0.) c = mix(c, texture(uOld, vUV).rgb, uFade); o = vec4(c, 1.); }`;
