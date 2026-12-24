// The files a piece is saved as, and reading them back: a 24-bit WAV, a
// standard MIDI file, and a zip for browsers that can't write a folder.

export function wavFile(left, right, sampleRate) {
  const n = left.length, out = new DataView(new ArrayBuffer(44 + n * 6));
  const text = (at, s) => { for (let i = 0; i < s.length; i++) out.setUint8(at + i, s.charCodeAt(i)); };
  text(0, "RIFF"); out.setUint32(4, 36 + n * 6, true); text(8, "WAVEfmt ");
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 2, true);
  out.setUint32(24, sampleRate, true); out.setUint32(28, sampleRate * 6, true); out.setUint16(32, 6, true); out.setUint16(34, 24, true);
  text(36, "data"); out.setUint32(40, n * 6, true);
  let o = 44;
  for (let i = 0; i < n; i++) for (const v of [left[i], right[i]]) {
    const s = Math.round(Math.max(-1, Math.min(1, v)) * 8388607);
    out.setUint8(o++, s & 255); out.setUint8(o++, (s >> 8) & 255); out.setUint8(o++, (s >> 16) & 255);
  }
  return new Uint8Array(out.buffer);
}

// With beats (seconds, from 0) the file has a tempo for each, so the notes sit
// where they should against the bar lines and still sound as they're timed.
// Without, there's no real tempo: 120 bpm, and the notes at the times they were played.
// about: anything flowStation wants to find in the file again (the instrument), as a text event.
export function midiFile({ events, seconds, beats }, name, about = null) {
  const PPQ = 960, us = (s) => Math.max(1, Math.min(0xffffff, Math.round(s * 1e6)));
  const marks = [[0, 500000, 0]];   // [tick, microseconds a beat, second]
  if (beats?.length > 1) {
    marks.length = 0;
    let at = 0;
    for (let i = 0; i + 1 < beats.length; i++) { if (!marks.length || Math.abs(us(beats[i + 1] - beats[i]) - marks.at(-1)[1]) > 1) marks.push([i * PPQ, us(beats[i + 1] - at), at]); at += marks.at(-1)[1] / 1e6; }
  }
  const tick = (t) => { let m = marks[0]; for (const x of marks) if (x[2] <= t + 1e-9) m = x; else break; return Math.max(0, Math.round(m[0] + ((t - m[2]) * 1e6 * PPQ) / m[1])); };
  const vlq = (n) => { const b = [n & 127]; while ((n >>= 7)) b.unshift((n & 127) | 128); return b; };
  const track = (list, end) => {
    const d = [];
    let at = 0;
    for (const [t, b] of list) { d.push(...vlq(t - at)); for (const x of b) d.push(x); at = t; }
    d.push(...vlq(Math.max(0, end - at)), 0xff, 0x2f, 0);
    return [0x4d, 0x54, 0x72, 0x6b, d.length >>> 24, (d.length >> 16) & 255, (d.length >> 8) & 255, d.length & 255].concat(d);
  };
  const label = [...new TextEncoder().encode(name)].slice(0, 120), end = tick(seconds);
  const own = about ? [...new TextEncoder().encode(`flowStation ${JSON.stringify(about)}`)] : null;
  const list = events.map(([t, b], i) => [tick(t), (b[0] & 0xf0) === 0xd0 || (b[0] & 0xf0) === 0xc0 ? b.slice(0, 2) : b, i]).sort((a, b) => a[0] - b[0] || a[2] - b[2]);
  return new Uint8Array([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, 2, PPQ >> 8, PPQ & 255]
    .concat(track([[0, [0xff, 0x58, 4, 4, 2, 24, 8]], ...marks.map(([t, u]) => [t, [0xff, 0x51, 3, u >> 16, (u >> 8) & 255, u & 255]])], end), track([[0, [0xff, 0x03, label.length, ...label]], ...(own ? [[0, [0xff, 0x01, ...vlq(own.length), ...own]]] : []), ...list], end)));
}

// Any standard MIDI file: its notes, pedals and wheels in seconds (all tracks
// as one), when its beats fall, its name, and what flowStation wrote in it.
export function readMidi(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), text = (a, n) => new TextDecoder().decode(bytes.subarray(a, a + n));
  if (bytes.length < 14 || text(0, 4) !== "MThd") throw new Error("That isn't a MIDI file");
  const ppq = v.getUint16(12);
  if (ppq & 0x8000) throw new Error("That MIDI file counts in film frames, which flowStation can't read");
  const list = [], marks = [];
  let at = 8 + v.getUint32(4), end = 0, name = "", about = null, order = 0;
  while (at + 8 <= bytes.length) {
    const size = v.getUint32(at + 4), stop = Math.min(bytes.length, at + 8 + size), ours = text(at, 4) === "MTrk";
    let p = at + 8, tick = 0, status = 0;
    const vlq = () => { let n = 0, c; do { c = bytes[p++]; n = n * 128 + (c & 127); } while (c & 128 && p < stop); return n; };
    while (ours && p < stop) {
      tick += vlq();
      if (bytes[p] & 128) status = bytes[p++];
      if (status === 0xff) {
        const kind = bytes[p++], n = vlq();
        if (kind === 0x51) marks.push([tick, v.getUint32(p - 1) & 0xffffff]);
        else if (kind === 0x03 && !name) name = text(p, n).trim();
        else if (kind === 0x01 && text(p, 12) === "flowStation ") try { about = JSON.parse(text(p + 12, n - 12)); } catch { /* someone else's words */ }
        p += n;
      } else if (status >= 0xf0) p += vlq();
      else { const two = (status & 0xe0) !== 0xc0; list.push([tick, [status, bytes[p], two ? bytes[p + 1] : 0], order++]); p += two ? 2 : 1; }
    }
    end = Math.max(end, tick); at += 8 + size;
  }
  marks.sort((a, b) => a[0] - b[0]);
  if (!marks.length || marks[0][0] > 0) marks.unshift([0, 500000]);
  let s = 0;
  const steps = marks.map(([t, us], i) => { if (i) s += ((t - marks[i - 1][0]) / ppq) * marks[i - 1][1] / 1e6; return [t, us, s]; });
  let k = 0;
  const secs = (t) => { if (t < steps[k][0]) k = 0; while (k + 1 < steps.length && steps[k + 1][0] <= t) k++; return steps[k][2] + ((t - steps[k][0]) / ppq) * steps[k][1] / 1e6; };
  const round = (x) => Math.round(x * 1e4) / 1e4;
  const events = list.sort((a, b) => a[0] - b[0] || a[2] - b[2]).map(([t, b]) => [round(secs(t)), b]);
  const beats = [];
  k = 0;
  for (let t = 0; t <= end + ppq; t += ppq) beats.push(round(secs(t)));
  return { name, about, events, beats, seconds: round(secs(end)) };
}

// ---- zip ---------------------------------------------------------------------
const CRC = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0; } return t; })();
const crc = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
// files: [[path, bytes]…], stored as they are.
export function zipFile(files) {
  const parts = [], index = [];
  let at = 0;
  const head = (sig, n) => { const v = new DataView(new ArrayBuffer(n)); v.setUint32(0, sig, true); return v; };
  for (const [path, bytes] of files) {
    const name = new TextEncoder().encode(path), sum = crc(bytes);
    const fill = (v, o) => { v.setUint16(o, 20, true); v.setUint16(o + 2, 0x800, true); v.setUint16(o + 8, 0x21, true); v.setUint32(o + 10, sum, true); v.setUint32(o + 14, bytes.length, true); v.setUint32(o + 18, bytes.length, true); v.setUint16(o + 22, name.length, true); };
    const a = head(0x04034b50, 30), b = head(0x02014b50, 46);
    fill(a, 4); b.setUint16(4, 20, true); fill(b, 6); b.setUint32(42, at, true);
    parts.push(new Uint8Array(a.buffer), name, bytes); index.push(new Uint8Array(b.buffer), name);
    at += 30 + name.length + bytes.length;
  }
  const size = index.reduce((n, p) => n + p.length, 0), e = head(0x06054b50, 22);
  e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, at, true);
  const out = new Uint8Array(at + size + 22);
  let o = 0;
  for (const p of [...parts, ...index, new Uint8Array(e.buffer)]) { out.set(p, o); o += p.length; }
  return out;
}
// → [[path, bytes]…]. Also reads zips made elsewhere, which are squeezed.
export async function readZip(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), out = [];
  let e = bytes.length - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error("That zip can't be read");
  for (let n = v.getUint16(e + 10, true), p = v.getUint32(e + 16, true); n > 0; n--) {
    const how = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), len = v.getUint16(p + 28, true), skip = v.getUint16(p + 30, true) + v.getUint16(p + 32, true), at = v.getUint32(p + 42, true), path = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + len));
    const from = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), raw = bytes.subarray(from, from + size);
    if (!path.endsWith("/")) out.push([path, how === 0 ? raw.slice() : new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer())]);
    p += 46 + len + skip;
  }
  return out;
}
