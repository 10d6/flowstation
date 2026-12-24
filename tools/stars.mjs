// Makes web/js/world/stars.js, the real stars down to magnitude 7.2, from
// d3-celestial's catalogue:  npm pack d3-celestial, unpack it, then
//   node tools/stars.mjs package/data/stars.8.json
// Six bytes a star, brightest first: galactic longitude and latitude (16 bits
// each), magnitude, colour (B-V).
import fs from "node:fs";
const licence = fs.readFileSync(new URL("../LICENSE", `file://${fs.realpathSync(process.argv[2])}`), "utf8").trim();
const rad = Math.PI / 180, pole = [192.85948 * rad, 27.12825 * rad], lon = 122.93192 * rad;
const stars = JSON.parse(fs.readFileSync(process.argv[2])).features.map((f) => {
  const [a, d] = f.geometry.coordinates.map((v) => v * rad), [ap, dp] = pole;
  const b = Math.asin(Math.sin(d) * Math.sin(dp) + Math.cos(d) * Math.cos(dp) * Math.cos(a - ap));
  const l = lon - Math.atan2(Math.cos(d) * Math.sin(a - ap), Math.sin(d) * Math.cos(dp) - Math.cos(d) * Math.sin(dp) * Math.cos(a - ap));
  return { l: (((l / (2 * Math.PI)) % 1) + 1) % 1, b: b / Math.PI + 0.5, m: Number(f.properties.mag), c: Number(f.properties.bv) || 0.5 };
}).filter((s) => s.m <= 7.2 && s.m > -2).sort((x, y) => x.m - y.m);
const out = Buffer.alloc(stars.length * 6), byte = (v) => Math.max(0, Math.min(255, Math.round(v)));
stars.forEach((s, i) => { out.writeUInt16LE(Math.round(s.l * 65535), i * 6); out.writeUInt16LE(Math.round(s.b * 65535), i * 6 + 2); out[i * 6 + 4] = byte((s.m + 2) * 25); out[i * 6 + 5] = byte((s.c + 0.5) * 80); });
fs.writeFileSync(new URL("../web/js/world/stars.js", import.meta.url), `// ${stars.length} real stars, made by tools/stars.mjs. Positions, magnitudes and colours from the
// catalogue in d3-celestial, whose licence is:
/*
${licence}
*/
export const STARS = "${out.toString("base64")}";\n`);
console.log(stars.length, "stars; brightest:", stars.slice(0, 3).map((s) => `l ${(s.l * 360).toFixed(1)} b ${(s.b * 180 - 90).toFixed(1)} mag ${s.m}`).join(", "));
