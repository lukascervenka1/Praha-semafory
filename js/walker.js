// The street with the eyes of somebody who walks: whom to follow, and who waits at the crossings.
const STILL = 0.12; // metres in a second

// the longest wait of every person in the window, the longest first
function waits(d) {
  const out = [];
  for (const a of d.agents) {
    if (a.kind !== "ped" || a.count < 12) continue;
    let from = -1, best = null;
    for (let k = 1; k <= a.count; k++) {
      const o = a.first + k, still = k < a.count && Math.hypot(d.x[o] - d.x[o - 1], d.y[o] - d.y[o - 1]) < STILL;
      if (still && from < 0) from = k - 1;
      if (!still && from >= 0) { if (!best || k - from > best[1] - best[0]) best = [from, k]; from = -1; }
    }
    // somebody who arrives, waits and then walks on is worth watching
    if (best && best[1] - best[0] >= 12 && best[1] < a.count - 4) out.push({ a, from: a.start + best[0], to: a.start + best[1] });
  }
  return out;
}

export function pickWalker(d, t) {
  d.waits ??= waits(d);
  const rate = (w) => Math.min(w.to - Math.max(t, w.from), 60) - Math.max(0, w.from - t) * 1.5 + Math.min(8, w.from - w.a.start);
  const now = d.waits.filter((w) => w.a.start <= t && w.to > t + 4);
  if (now.length) return now.reduce((p, w) => (rate(w) > rate(p) ? w : p));
  const any = d.agents.filter((a) => a.kind === "ped" && a.start <= t && a.start + a.count > t + 8).sort((p, q) => q.start + q.count - p.start - p.count)[0];
  return any ? { a: any, from: Infinity, to: Infinity } : null;
}

// seconds the person has been standing at second t
export function standing(d, a, t) {
  let k = Math.min(a.count - 1, Math.floor(t - a.start)), n = 0;
  while (k > 0 && Math.hypot(d.x[a.first + k] - d.x[a.first + k - 1], d.y[a.first + k] - d.y[a.first + k - 1]) < STILL) { k--; n++; }
  return n;
}

// where the crossings are: between the two signal heads of each
export function crossings(city) {
  const found = new Map();
  for (const s of city.signals) {
    if (s.kind !== "ped") continue;
    const key = `${s.j}.${s.g}`, c = found.get(key) ?? found.set(key, { j: s.j, g: s.g, x: 0, y: 0, n: 0 }).get(key);
    c.x += s.x; c.y += s.y; c.n++;
  }
  return [...found.values()].map((c) => ({ ...c, x: c.x / c.n, y: c.y / c.n }));
}

export function waitingAt(d, j, g, t) {
  let now = null;
  for (const note of d.waiting?.[j]?.[g] ?? []) { if (note[0] > t) break; now = note; }
  return now && now[1] ? { people: now[1], seconds: Math.max(0, Math.round(t - now[2])) } : null;
}
