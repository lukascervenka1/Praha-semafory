// Height of the ground under a place (metres east and north). A city without `terrain` is flat.
let grid = null, deck = null;

export function setTerrain(city) {
  const t = city.terrain;
  grid = t ? { ...t, data: city.arrays.terrain.data } : null;
  if (!t) { deck = null; return; }
  const [[ax, ay], [bx, by]] = t.deck.ends, long = Math.hypot(bx - ax, by - ay);
  deck = { ax, ay, ux: (bx - ax) / long, uy: (by - ay) / long, long, half: t.deck.half, z: t.deck.z };
}

export const hilly = () => grid !== null;

export function ground(x, y) { // the bare ground, also below the bridge
  if (!grid) return 0;
  const { x0, y1, cell, rows, cols, data } = grid;
  const u = Math.min(cols - 1.001, Math.max(0, (x - x0) / cell - 0.5)), v = Math.min(rows - 1.001, Math.max(0, (y1 - y) / cell - 0.5));
  const j = Math.floor(u), i = Math.floor(v), g = u - j, f = v - i, o = i * cols + j;
  return (data[o] * (1 - g) + data[o + 1] * g) * (1 - f) + (data[o + cols] * (1 - g) + data[o + cols + 1] * g) * f;
}

export function surface(x, y) { // where traffic runs: on the deck of the bridge, else on the ground
  if (deck) {
    const s = (x - deck.ax) * deck.ux + (y - deck.ay) * deck.uy, side = Math.abs((x - deck.ax) * deck.uy - (y - deck.ay) * deck.ux);
    if (s > 0 && s < deck.long && side < deck.half) return deck.z[0] + ((deck.z[1] - deck.z[0]) * s) / deck.long;
  }
  return ground(x, y);
}

export function slope(x, y, h, reach = 2) { // how much something that looks along `h` leans back
  if (!grid) return 0;
  const c = Math.cos(h) * reach, s = Math.sin(h) * reach;
  return Math.atan2(surface(x + c, y + s) - surface(x - c, y - s), 2 * reach);
}
