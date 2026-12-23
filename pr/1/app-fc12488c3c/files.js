// The files an idea is saved as: a 24-bit WAV and a standard MIDI file.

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

// Played freely, so there's no real tempo: 120 bpm, and the notes at the times they were played.
export function midiFile({ events, seconds }, name) {
  const PPQ = 960, tick = (t) => Math.round(t * 2 * PPQ);
  const vlq = (n) => { const b = [n & 127]; while ((n >>= 7)) b.unshift((n & 127) | 128); return b; };
  const track = (list, end) => {
    const d = [];
    let at = 0;
    for (const [t, b] of list) { d.push(...vlq(t - at)); for (const x of b) d.push(x); at = t; }
    d.push(...vlq(Math.max(0, end - at)), 0xff, 0x2f, 0);
    return [0x4d, 0x54, 0x72, 0x6b, d.length >>> 24, (d.length >> 16) & 255, (d.length >> 8) & 255, d.length & 255].concat(d);
  };
  const label = [...new TextEncoder().encode(name)].slice(0, 120), end = tick(seconds);
  const list = events.map(([t, b], i) => [tick(t), (b[0] & 0xf0) === 0xd0 || (b[0] & 0xf0) === 0xc0 ? b.slice(0, 2) : b, i]).sort((a, b) => a[0] - b[0] || a[2] - b[2]);
  return new Uint8Array([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, 2, PPQ >> 8, PPQ & 255]
    .concat(track([[0, [0xff, 0x51, 3, 0x07, 0xa1, 0x20]], [0, [0xff, 0x58, 4, 4, 2, 24, 8]]], end), track([[0, [0xff, 0x03, label.length, ...label]], ...list], end)));
}
