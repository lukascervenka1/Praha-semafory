// Signs of the real businesses: a board over the shop, a blade on the wall for a hotel. The names
// come from OpenStreetMap, the lettering is ours.
import * as THREE from "three";
import { lampLit } from "./surfaces.js";

const W = 512, H = 64, COLUMNS = 8, ROWS = 32, TALL = 0.62;
const FONTS = ["600 38px Bahnschrift, 'Roboto Condensed', sans-serif", "700 36px Georgia, serif", "600 36px 'Trebuchet MS', sans-serif", "italic 700 36px Georgia, serif", "700 34px 'Segoe UI', Arial, sans-serif", "400 38px 'Palatino Linotype', 'Book Antiqua', serif"];

export function buildSigns(city, scene) {
  const list = (city.signs ?? []).map((s) => [Math.hypot(s.x - 60, s.y - 30), s]).sort((a, b) => a[0] - b[0]).slice(0, COLUMNS * ROWS).map(([, s]) => s);
  if (!list.length) return;
  const c = document.createElement("canvas"); c.width = W * COLUMNS; c.height = H * ROWS;
  const g = c.getContext("2d"); g.textAlign = "center"; g.textBaseline = "middle";
  const pos = [], uv = [], nor = [];
  const quad = (a, b, d, e, n, [u0, v0, u1, v1]) => { for (const [p, q] of [[a, [u0, v0]], [b, [u1, v0]], [d, [u1, v1]], [a, [u0, v0]], [d, [u1, v1]], [e, [u0, v1]]]) { pos.push(...p); uv.push(...q); nor.push(...n); } };
  list.forEach((s, i) => {
    const cx = (i % COLUMNS) * W, cy = Math.floor(i / COLUMNS) * H, blade = s.k === "blade", text = blade ? s.t.toUpperCase() : s.t;
    g.font = FONTS[s.f];
    const need = g.measureText(text).width + 48, long = blade ? Math.min(7, Math.max(2.4, (need / H) * 0.62)) : s.w, part = Math.min(1, (long / (blade ? 0.62 : TALL)) * H / W), wide = part * W;
    if (s.c[0]) { g.fillStyle = s.c[0]; g.fillRect(cx, cy, W, H); g.strokeStyle = s.c[1]; g.globalAlpha = 0.35; g.lineWidth = 2; g.strokeRect(cx + 5, cy + 5, wide - 10, H - 10); g.globalAlpha = 1; }
    g.fillStyle = s.c[1]; g.fillText(text, cx + wide / 2, cy + H / 2 + 2, wide - 26);
    const u0 = (cx + 1) / c.width, u1 = (cx + wide - 1) / c.width, v0 = 1 - (cy + H - 1) / c.height, v1 = 1 - (cy + 1) / c.height;
    const nx = Math.cos(s.h), ny = Math.sin(s.h), sx = -ny, sy = nx; // out of the wall; to the right for who looks at it
    const at = (side, out, z) => [s.x + sx * side + nx * out, z + (s.b ?? 0), -(s.y + sy * side + ny * out)], dot = [u0 + 0.0004, v1 - 0.0006, u0 + 0.0006, v1 - 0.0004];
    if (!blade) {
      const z0 = 3.14, z1 = z0 + TALL, q = long / 2, out = s.c[0] ? 0.13 : 0.06;
      quad(at(-q, out, z0), at(q, out, z0), at(q, out, z1), at(-q, out, z1), [nx, 0, -ny], [u0, v0, u1, v1]);
      if (s.c[0]) {
        quad(at(-q, 0, z1), at(-q, out, z1), at(q, out, z1), at(q, 0, z1), [0, 1, 0], dot); quad(at(-q, out, z0), at(-q, 0, z0), at(q, 0, z0), at(q, out, z0), [0, -1, 0], dot);
        quad(at(-q, 0, z0), at(-q, out, z0), at(-q, out, z1), at(-q, 0, z1), [-sx, 0, sy], dot); quad(at(q, out, z0), at(q, 0, z0), at(q, 0, z1), at(q, out, z1), [sx, 0, -sy], dot);
      }
      return;
    }
    const z0 = 4.9, z1 = z0 + long, near = 0.18, far = near + 0.62; // reads from below upwards on both sides
    for (const side of [1, -1]) {
      const t = 0.05 * side, n = [sx * side, 0, -sy * side], a = at(t, side > 0 ? far : near, z0), b = at(t, side > 0 ? near : far, z0), d = at(t, side > 0 ? near : far, z1), e = at(t, side > 0 ? far : near, z1);
      for (const [p, q] of [[a, [u0, v1]], [b, [u0, v0]], [d, [u1, v0]], [a, [u0, v1]], [d, [u1, v0]], [e, [u1, v1]]]) { pos.push(...p); uv.push(...q); nor.push(...n); }
    }
    for (const out of [near, far]) quad(at(-0.05, out, z0), at(0.05, out, z0), at(0.05, out, z1), at(-0.05, out, z1), [nx * (out > 0.5 ? 1 : -1), 0, -ny * (out > 0.5 ? 1 : -1)], dot);
  });
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); geometry.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  const mesh = new THREE.Mesh(geometry, lampLit(new THREE.MeshStandardMaterial({ map, roughness: 0.55, side: THREE.DoubleSide, alphaTest: 0.35 }), "signs", {
    color: "", emissive: "totalEmissiveRadiance += diffuseColor.rgb * night * 0.85;",
  }));
  mesh.castShadow = mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
  scene.add(mesh);
}
