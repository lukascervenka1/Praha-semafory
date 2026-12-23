// How people really move on the ways the simulation gave them. The simulator walks everybody along
// the axis of a pavement; here each keeps a side and wanders a little, goes round trees and posts,
// leaves room to the others, and has a step of their own. Nobody comes anywhere sooner or later.
const TAU = 2 * Math.PI, CELL = 4;
const hash = (n) => { const x = Math.sin(n * 91.7 + 4.3) * 43758.5453; return x - Math.floor(x); };

// Simulated pavements run where cars are parked in reality: figures are drawn on the pavement behind.
let walk = null, posts = new Map();
const key = (x, y) => Math.floor(x / CELL) * 4096 + Math.floor(y / CELL);

export function setGround(city) {
  walk = { ...city.walk, data: city.arrays.walk.data, width: city.arrays.walk.width };
  posts = new Map();
  const put = (x, y, r) => { const k = key(x, y); (posts.get(k) ?? posts.set(k, []).get(k)).push([x, y, r]); };
  const { trees: t, lamps: l, benches: b } = city.arrays;
  for (let i = 0; i < t.rows; i++) put(t.data[4 * i], t.data[4 * i + 1], 0.62);
  for (let i = 0; i < l.rows; i++) put(l.data[3 * i], l.data[3 * i + 1], 0.45);
  for (let i = 0; i < (b?.rows ?? 0); i++) put(b.data[2 * i], b.data[2 * i + 1], 1.0);
  for (const s of city.signals) put(s.x, s.y, 0.42);
}

function ground(x, y, out) { // [shift east, shift north, free room to either side]
  out[0] = out[1] = 0; out[2] = 0.5;
  const u = (x - walk.x) / walk.step, v = (y - walk.y) / walk.step, i = Math.floor(u), j = Math.floor(v);
  if (i < 0 || j < 0 || i >= walk.nx - 1 || j >= walk.ny - 1) return;
  const f = u - i, g = v - j, w = walk.width, at = (a, b, k) => walk.data[w * (b * walk.nx + a) + k];
  for (let k = 0; k < w; k++) out[k] = (at(i, j, k) * (1 - f) + at(i + 1, j, k) * f) * (1 - g) + (at(i, j + 1, k) * (1 - f) + at(i + 1, j + 1, k) * f) * g;
}

function calm(v, reach = 4) { // running mean, twice
  const n = v.length, sum = new Float64Array(n + 1);
  for (let round = 0; round < 2; round++) {
    for (let k = 0; k < n; k++) sum[k + 1] = sum[k] + v[k];
    for (let k = 0; k < n; k++) { const r = Math.min(reach, k, n - 1 - k); v[k] = (sum[k + r + 1] - sum[k - r]) / (2 * r + 1); }
  }
}

function own(d, a) { // the way of one person
  const { x, y } = d, n = a.count, o = a.first, g = [0, 0, 0], s = a.id * 1.618;
  const room = new Float32Array(n), way = new Float32Array(n), ux = new Float32Array(n), uy = new Float32Array(n), side = new Float32Array(n);
  const sx = new Float32Array(n), sy = new Float32Array(n);
  for (let k = 0; k < n; k++) { ground(x[o + k], y[o + k], g); sx[k] = g[0]; sy[k] = g[1]; room[k] = g[2]; }
  calm(sx); calm(sy); calm(room); // a zebra begins at once, a person does not jump there
  for (let k = 0; k < n; k++) { x[o + k] += sx[k]; y[o + k] += sy[k]; }
  let hx = Math.cos(d.h[o]), hy = Math.sin(d.h[o]);
  for (let k = 0; k < n; k++) { // direction over four seconds, kept while standing
    const p = o + Math.max(0, k - 2), q = o + Math.min(n - 1, k + 2), dx = x[q] - x[p], dy = y[q] - y[p], m = Math.hypot(dx, dy);
    if (m > 0.8) { hx = dx / m; hy = dy / m; }
    ux[k] = hx; uy[k] = hy; way[k] = k ? way[k - 1] + Math.hypot(x[o + k] - x[o + k - 1], y[o + k] - y[o + k - 1]) : 0;
  }
  const prefer = (hash(s) - 0.42) * 1.7, sway = 0.14 + 0.22 * hash(s + 1), w1 = TAU / (11 + 9 * hash(s + 2)), w2 = TAU / (4.5 + 3 * hash(s + 3)), p1 = TAU * hash(s + 4);
  for (let k = 0; k < n; k++) { const wish = prefer + sway * (Math.sin(way[k] * w1 + p1) + 0.45 * Math.sin(way[k] * w2 + 2 * p1)), most = Math.max(0.05, room[k]); side[k] = most * Math.tanh(wish / most); }
  // round whatever stands in the way, on the side that is nearer
  const met = new Set();
  for (let k = 0; k < n; k += 1) {
    const px = x[o + k] - uy[k] * side[k], py = y[o + k] + ux[k] * side[k];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const c of posts.get(key(px + i * CELL, py + j * CELL)) ?? []) if (!met.has(c) && Math.hypot(c[0] - px, c[1] - py) < 2.2) met.add(c);
  }
  for (const c of met) {
    let best = 1e9, off = 0;
    for (let k = 0; k < n; k++) {
      const cx = c[0] - x[o + k], cy = c[1] - y[o + k], l = cx * ux[k] + cy * uy[k], e = side[k] - (-cx * uy[k] + cy * ux[k]); // e: how far left of the post
      if (Math.abs(l) < best) { best = Math.abs(l); off = e; }
    }
    if (best > 2 || Math.abs(off) >= c[2]) continue;
    const to = (off >= 0 ? 1 : -1) * c[2] - off;
    for (let k = 0; k < n; k++) { const l = (c[0] - x[o + k]) * ux[k] + (c[1] - y[o + k]) * uy[k], near = Math.abs(l) / 2.6, aside = Math.abs(-(c[0] - x[o + k]) * uy[k] + (c[1] - y[o + k]) * ux[k]); if (near < 1 && aside < 3) side[k] += to * Math.cos(near * Math.PI / 2) ** 2; }
  }
  for (let k = 0; k < n; k++) { x[o + k] -= uy[k] * side[k]; y[o + k] += ux[k] * side[k]; }
}

function apart(d, people) { // nobody stands in somebody else
  const by = Array.from({ length: d.seconds }, () => []);
  for (const a of people) for (let k = 0; k < a.count; k++) by[a.start + k]?.push(a.first + k);
  const mx = new Float32Array(d.x.length), my = new Float32Array(d.x.length), LEAST = 0.62;
  for (const now of by) for (let round = 0; round < 2; round++) {
    const cells = new Map();
    for (const i of now) { const k = Math.floor((d.x[i] + mx[i]) / 0.7) * 65536 + Math.floor((d.y[i] + my[i]) / 0.7); (cells.get(k) ?? cells.set(k, []).get(k)).push(i); }
    for (const [k, mine] of cells) for (const step of [0, 1, 65535, 65536, 65537]) for (const j of cells.get(k + step) ?? []) for (const i of mine) {
      if (step === 0 && i >= j) continue;
      let dx = d.x[i] + mx[i] - d.x[j] - mx[j], dy = d.y[i] + my[i] - d.y[j] - my[j], m = Math.hypot(dx, dy);
      if (m >= LEAST) continue;
      if (m < 0.02) { dx = hash(i) - 0.5; dy = hash(j) - 0.5; m = Math.hypot(dx, dy) || 1; }
      const push = 0.5 * (LEAST - Math.min(m, LEAST)) / m;
      mx[i] += dx * push; my[i] += dy * push; mx[j] -= dx * push; my[j] -= dy * push;
    }
  }
  for (const a of people) { // the push comes and goes slowly
    const o = a.first, n = a.count;
    for (const [m, to] of [[mx, d.x], [my, d.y]]) {
      let before = m[o];
      for (let k = 0; k < n; k++) { const here = m[o + k], after = k + 1 < n ? m[o + k + 1] : here; to[o + k] += 0.25 * before + 0.5 * here + 0.25 * after; before = here; }
    }
  }
}

function stride(d, a, step) { // heading and the phase of the step; the feet follow the way really made
  const o = a.first, n = a.count, s = a.id * 1.618, long = 1.24 + 0.24 * hash(s + 5), idle = (hash(s + 6) - 0.5) * 1.1;
  let phase = TAU * hash(s + 7), h = d.h[o];
  for (let k = 0; k < n; k++) {
    const p = o + Math.max(0, k - 1), q = o + Math.min(n - 1, k + 1), dx = d.x[q] - d.x[p], dy = d.y[q] - d.y[p], m = Math.hypot(dx, dy) / Math.max(1, q - p);
    if (m > 0.35) h += Math.atan2(Math.sin(Math.atan2(dy, dx) - h), Math.cos(Math.atan2(dy, dx) - h)) * 0.75;
    d.h[o + k] = m > 0.35 ? h : h + idle * Math.min(1, k / 3) + 0.25 * Math.sin((a.start + k) * 0.17 + s);
    step[o + k] = phase;
    phase += (TAU * m) / (long * (0.72 + 0.28 * Math.min(1.5, m / 1.3))); // slower people make shorter steps
  }
}

export function enliven(d) {
  const people = d.agents.filter((a) => a.kind === "ped");
  for (const a of people) own(d, a);
  apart(d, people);
  d.step = new Float32Array(d.x.length);
  for (const a of people) stride(d, a, d.step);
  return d;
}
