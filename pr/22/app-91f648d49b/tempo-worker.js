// Works out an idea's tempo away from the page, so painting never waits for it.
import { readTempo } from "./tempo.js";
onmessage = ({ data: { id, events, times } }) => { let tempo = null; try { tempo = readTempo(events, times); } catch (err) { console.error(err); } postMessage({ id, tempo }); };
