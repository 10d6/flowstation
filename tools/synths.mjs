// What there is to play on, in the order it's offered: each is a submodule in instruments/, built to build/<dir>.wasm.
//   dir: its folder there; target: its name in CMake. Read by build.sh (node tools/synths.mjs) and build.mjs.
export const SYNTHS = [
  { dir: "piano", target: "piano" },
  { dir: "string-model", target: "stringmodel" },
  { dir: "flute", target: "flute" },
  { dir: "horn", target: "horn" },
  { dir: "reedorgan", target: "reed_organ" },
];
if (process.argv[1]?.endsWith("synths.mjs")) for (const s of SYNTHS) console.log(s.dir, s.target);
