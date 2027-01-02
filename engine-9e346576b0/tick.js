// A steady clock for playing ideas back: page timers can wait on painting.
let t; onmessage = (e) => { clearInterval(t); if (e.data) t = setInterval(() => postMessage(0), 4); };
