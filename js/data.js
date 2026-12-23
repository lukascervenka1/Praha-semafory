// Files made by tools/city/build.py and semafor.experiments.day: a JSON header and packed columns.
import { enliven } from "./crowd.js";

export const download = { bytes: 0, tell: null }; // how much has come, for the start button

async function receive(res) {
  if (!download.tell || !res.body) return res.arrayBuffer();
  const parts = [], reader = res.body.getReader();
  let size = 0;
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    parts.push(part.value); size += part.value.length; download.bytes += part.value.length; download.tell(download.bytes);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  return all.buffer;
}

export async function unpack(url) {
  const res = await fetch(url, { cache: "no-cache" }); // a new recording must show at once
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  let buf = await receive(res);
  const magic = new Uint8Array(buf, 0, 2);
  if (magic[0] === 0x1f && magic[1] === 0x8b) {
    buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  }
  const n = new DataView(buf).getUint32(0, true);
  return { head: JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), buf, at: 4 + n };
}

// the wider city is still being built, it shows only with ?oblast=siroka
export const AREA = new URLSearchParams(location.search).get("oblast") ?? document.documentElement.dataset.area ?? "";

export async function loadCity(area = "") {
  const { head, buf, at } = await unpack(`data/city${area && `_${area}`}.bin.gz`);
  const arrays = {};
  for (const [k, [offset, rows, width]] of Object.entries(head.arrays)) {
    const view = new Float32Array(buf, at + offset, rows * width);
    arrays[k] = { data: view.length > 2e6 ? view : view.slice(), rows, width }; // a small one kept for later must not hold the whole file
  }
  return { ...head, arrays };
}

// One recorded window: who is where every second.
export async function loadWindow(url) {
  const { head, buf, at } = await unpack(url);
  const all = new Int16Array(buf, at), n = all.length / 3, turn = (2 * Math.PI) / head.turn;
  const x = new Float32Array(n), y = new Float32Array(n), h = new Float32Array(n);
  let i = 0;
  const agents = head.agents.map(([kind, start, count], id) => {
    let a = 0, b = 0, c = 0;
    const first = i;
    for (const end = i + count; i < end; i++) {
      a += all[i]; b += all[n + i]; c += all[2 * n + i];
      x[i] = a * head.unit_m; y[i] = b * head.unit_m; h[i] = c * turn;
    }
    return { kind: head.kinds[kind], start, count, first, id };
  });
  return enliven({ ...head, agents, x, y, h });
}
