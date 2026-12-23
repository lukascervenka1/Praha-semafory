// Cars and trees made in the page: smooth car bodies whose glass, lamps and gaps are painted by the shader, crowns of leaves.
import * as THREE from "three";
import { lampLit } from "./surfaces.js";

// profile: height of the car along its length (x forward, metres); glass: cowl, start of the roof, end of the roof, tail
const CARS = {
  hatch: { length: 4.25, width: 1.80, belt: 0.95, wheel: 0.325, axles: [1.30, -1.27], doors: [0.78, -0.18, -1.02],
    profile: [[2.12, 0.50], [2.06, 0.72], [1.80, 0.83], [1.02, 0.99], [0.22, 1.42], [-0.55, 1.47], [-1.45, 1.39], [-1.98, 0.99], [-2.06, 0.82], [-2.12, 0.50]], glass: [1.02, 0.22, -1.50, -1.96], side: [0.86, -1.52] },
  wagon: { length: 4.68, width: 1.83, belt: 0.96, wheel: 0.325, axles: [1.45, -1.32], doors: [0.92, -0.08, -0.98],
    profile: [[2.34, 0.50], [2.28, 0.72], [2.00, 0.83], [1.18, 0.99], [0.36, 1.42], [-0.50, 1.47], [-1.75, 1.42], [-2.22, 1.02], [-2.29, 0.84], [-2.34, 0.50]], glass: [1.18, 0.36, -1.80, -2.20], side: [1.00, -1.92] },
  sedan: { length: 4.70, width: 1.82, belt: 0.95, wheel: 0.325, axles: [1.45, -1.32], doors: [0.92, -0.05, -0.92],
    profile: [[2.35, 0.48], [2.29, 0.70], [2.00, 0.81], [1.12, 0.97], [0.28, 1.40], [-0.52, 1.44], [-1.00, 1.38], [-1.72, 1.05], [-2.24, 1.01], [-2.32, 0.80], [-2.35, 0.50]], glass: [1.12, 0.28, -1.00, -1.70], side: [0.95, -1.30] },
  suv: { length: 4.50, width: 1.88, belt: 1.10, wheel: 0.365, axles: [1.36, -1.30], doors: [0.86, -0.12, -1.00],
    profile: [[2.25, 0.58], [2.20, 0.86], [1.95, 0.99], [1.08, 1.14], [0.36, 1.60], [-0.50, 1.67], [-1.55, 1.60], [-2.06, 1.18], [-2.18, 0.98], [-2.25, 0.55]], glass: [1.08, 0.36, -1.60, -2.04], side: [0.92, -1.66] },
  van: { length: 5.60, width: 2.00, belt: 1.22, wheel: 0.35, axles: [1.85, -1.55], doors: [1.42, 0.42, -0.85],
    profile: [[2.80, 0.55], [2.74, 0.90], [2.52, 1.10], [2.05, 1.32], [1.28, 2.12], [0.80, 2.32], [-2.50, 2.34], [-2.70, 2.24], [-2.76, 1.20], [-2.80, 0.50]], glass: [2.05, 1.28, -9, -9], side: [1.92, 0.50] },
  // with a blue light: a van with a high roof and an estate car, equipment on the roof is added in `carGeometry`
  ambulance: { length: 5.90, width: 2.00, belt: 1.22, wheel: 0.35, axles: [2.00, -1.62], doors: [1.57, 0.57, -0.75], van: true, bar: [1.02, 2.66, 0.66],
    profile: [[2.95, 0.55], [2.89, 0.90], [2.67, 1.10], [2.20, 1.32], [1.43, 2.14], [1.10, 2.52], [0.75, 2.62], [-2.62, 2.64], [-2.84, 2.52], [-2.91, 1.20], [-2.95, 0.50]], glass: [2.20, 1.43, -9, -9], side: [2.07, 0.65] },
};
CARS.van.van = true;
CARS.police = { ...CARS.wagon, bar: [-0.12, 1.50, 0.58] };

const along = (points, x) => {
  for (let i = 1; i < points.length; i++) if (x >= points[i][0]) { const [a, b] = [points[i - 1], points[i]]; return b[1] + (a[1] - b[1]) * (x - b[0]) / (a[0] - b[0]); }
  return points.at(-1)[1];
};

function shell(c, level) { // level 0 near, 1 parked, 2 far away
  const half = c.length / 2, xs = [], pos = [], index = [];
  for (const d of [0, 0.02, 0.06, 0.13, 0.24]) xs.push(half - d, -half + d);
  for (const x of c.glass) if (Math.abs(x) < half) xs.push(x, x + 0.09, x - 0.09);
  for (let x = -half + 0.42; x < half - 0.3; x += level ? 0.55 : 0.2) xs.push(x);
  if (level === 2) xs.splice(0, xs.length, half, half - 0.12, ...c.glass.filter((x) => Math.abs(x) < half), 0, 0.12 - half, -half);
  xs.sort((a, b) => b - a);
  const rows = xs.filter((x, i) => !i || xs[i - 1] - x > 0.012);
  const smooth = (x) => { let s = 0; for (let k = -3; k <= 3; k++) s += along(c.profile, Math.max(-half, Math.min(half, x + k * 0.028))); return s / 7; };
  let M = 0;
  for (const x of rows) {
    const e = (half - Math.abs(x)) / 0.55, plan = e < 1 ? 0.80 + 0.20 * Math.sqrt(Math.max(0, 1 - (1 - e) ** 2.4)) : 1;
    const w = c.width / 2 * plan, top = smooth(x), belt = Math.min(c.belt, top - 0.035), up = Math.max(0, top - belt), lean = up > 0.12 ? 0.32 : 0.6;
    const low = 0.20 + 0.10 * Math.max(0, 1 - e * 1.6), roof = Math.max(w * 0.55, w - 0.05 - lean * up * (c.length > 5 ? 0.35 : 1)), corner = Math.min(0.10, up * 0.45);
    const ring = [[0, low], [w * 0.90, low], [w * 0.975, low + 0.07], [w, low + (belt - low) * 0.42], [w * 0.992, low + (belt - low) * 0.80], [w - 0.035, belt],
      [w - 0.05 - (w - 0.05 - roof) * 0.5, belt + (up - corner) * 0.5], [roof, top - corner], [roof - corner * 0.55, top - corner * 0.28], [roof - corner * 1.5, top], [roof * 0.45, top + 0.022], [0, top + 0.03]];
    if (level === 2) ring.splice(0, ring.length, ...[0, 2, 4, 5, 7, 9, 11].map((k) => ring[k]));
    const full = [...ring.map(([y, z]) => [y, z]), ...ring.slice(0, -1).reverse().map(([y, z]) => [-y, z])];
    M = full.length;
    for (const [y, z] of full) pos.push(x, z, -y);
  }
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < M - 1; j++) { const a = i * M + j, b = a + 1, d = a + M, e = d + 1; index.push(a, d, b, b, d, e); }
  for (const [i, flip] of [[0, false], [rows.length - 1, true]]) for (let j = 1; j < M - 2; j++) index.push(...(flip ? [i * M, i * M + j + 1, i * M + j] : [i * M, i * M + j, i * M + j + 1]));
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(index);
  g.computeVertexNormals();
  const n = g.attributes.normal, p = g.attributes.position; // outwards whatever the winding was
  let sum = 0; for (let i = 0; i < p.count; i++) sum += n.getZ(i) * p.getZ(i);
  if (sum < 0) { index.reverse(); g.setIndex(index); g.computeVertexNormals(); }
  return g;
}

export const part = (g, id) => { const flat = g.index ? g.toNonIndexed() : g; flat.deleteAttribute("uv"); flat.setAttribute("aPart", new THREE.BufferAttribute(new Float32Array(flat.attributes.position.count).fill(id), 1)); return flat; };
export function join(list) {
  const out = new THREE.BufferGeometry();
  for (const [name, size] of [["position", 3], ["normal", 3], ["aPart", 1]]) {
    const all = new Float32Array(list.reduce((s, g) => s + g.attributes[name].array.length, 0)); let at = 0;
    for (const g of list) { all.set(g.attributes[name].array, at); at += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(all, size));
  }
  return out;
}

export function carGeometry(name, level = 0) {
  const c = CARS[name], list = [part(shell(c, level), 0)];
  for (const [k, x] of c.axles.entries()) for (const side of [1, -1])
    list.push(part(new THREE.CylinderGeometry(c.wheel, c.wheel, 0.22, [22, 12, 7][level]).rotateX(Math.PI / 2).translate(x, c.wheel, side * (c.width / 2 - 0.105)), 1 + k * 0.1));
  if (level < 2) for (const side of [1, -1]) list.push(part(new THREE.SphereGeometry(0.1, level ? 6 : 10, level ? 4 : 8).scale(0.55, 0.62, 0.95).translate(c.side[0] - 0.10, c.belt + 0.06, side * (c.width / 2 + 0.05)), 2));
  if (c.bar) { // the beacon across the roof: a dark foot, two blue lenses; an ambulance has two more at the back
    const [x, y, w] = c.bar, box = (dx, dy, z, l, h, d, id) => list.push(part(new THREE.BoxGeometry(l, h, d).translate(x + dx, y + dy, z), id));
    box(0, 0.02, 0, 0.20, 0.05, 2 * w, 3); box(0, 0.10, 0, 0.17, 0.10, 0.26, 3);
    for (const z of [1, -1]) box(0, 0.10, z * (0.13 + w) / 2, 0.24, 0.11, w - 0.13, z > 0 ? 4 : 5);
    if (c.van) for (const z of [1, -1]) { box(-3.72, 0.04, z * 0.72, 0.14, 0.12, 0.26, z > 0 ? 5 : 4); }
  }
  return join(list);
}

let words;
function livery() { // what is written on the cars, white on black: rows of a quarter each
  const c = document.createElement("canvas"); c.width = 1024; c.height = 512;
  const g = c.getContext("2d"); g.fillStyle = "#000"; g.fillRect(0, 0, 1024, 512); g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle";
  ["ZÁCHRANNÁ SLUŽBA", "POLICIE", "155", "158"].forEach((t, i) => { g.font = `${i < 2 ? 700 : 800} ${i ? 118 : 96}px Arial, sans-serif`; g.fillText(t, 512, 64 + 128 * i, 1000); });
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8;
  return t;
}

export const REFLECT = `
  vec3 around(vec3 R, vec3 at) { // houses up to a rough skyline, the sky above it
    float roofs = 0.34 + 0.20 * n2(vec2(atan(R.x, R.z) * 5.0 + at.x * 0.05, at.z * 0.05));
    vec3 street_ = (zenith * 0.4 + horizon * 0.5 + sunColor * 0.22) * vec3(0.36, 0.33, 0.29) * mix(0.35, 1.0, smoothstep(-0.25, 0.12, R.y));
    return mix(street_, airColor(vec3(R.x, max(R.y, 0.02), R.z)), smoothstep(roofs - 0.05, roofs + 0.05, R.y));
  }`;

export function carMaterial(name) {
  const c = CARS[name], f = (x) => x.toFixed(3), half = c.length / 2, w = c.width / 2, r = c.wheel, van = Boolean(c.van), rescue = Boolean(c.bar), police = name === "police";
  if (rescue) words ??= { value: livery() };
  const material = lampLit(new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0 }), `car-${name}`, {
    vertexHead: "attribute float aPart; attribute vec3 aCar; varying vec3 vL; varying vec3 vNL; varying float vPart; varying vec3 vCar;",
    vertex: "vL = position; vNL = normal; vPart = aPart; vCar = aCar;",
    fragmentHead: `${rescue ? "uniform sampler2D words; float word(vec2 st, float row) { return step(0.0, st.x) * step(st.x, 1.0) * step(0.0, st.y) * step(st.y, 1.0) * textureGrad(words, vec2(st.x, 1.0 - (row + 1.0 - st.y) / 4.0), dFdx(st) * vec2(1.0, 0.25), dFdy(st) * vec2(1.0, 0.25)).r; }" : ""} varying vec3 vL; varying vec3 vNL; varying float vPart; varying vec3 vCar; float rough = 0.35; float metal_ = 0.0; vec3 glow_ = vec3(0.0); ${REFLECT}
      float seg(float x, float a, float b, float w_) { return smoothstep(a - w_, a + w_, x) * (1.0 - smoothstep(b - w_, b + w_, x)); }`,
    color: `
      vec3 p = vL; float side = abs(p.z), px = max(length(fwidth(p)), 1e-4), near_ = 1.0 - smoothstep(0.02, 0.07, px);
      vec3 nl = normalize(vNL), V = normalize(vWP - cameraPosition), Nw = inverseTransformDirection(normalize(vNormal), viewMatrix);
      ${rescue ? `{ // livery
        float s = step(0.6, abs(nl.z)), e = px * 0.8; vec2 q = vec2(p.x * sign(p.z), p.y);
        ${police ? `vec3 c = vec3(0.60, 0.61, 0.62); c = mix(c, vec3(0.012, 0.045, 0.30), seg(p.y, 0.52, 0.80, e) * s); c = mix(c, vec3(0.80, 0.78, 0.03), seg(p.y, 0.80, 0.845, e) * s);
          c = mix(c, vec3(0.85), word((q - vec2(-0.62, 0.535)) / vec2(1.30, 0.25), 1.0) * s); c = mix(c, vec3(0.012, 0.045, 0.30), word((vec2(p.z, -p.x) - vec2(-0.55, -1.76)) / vec2(1.10, 0.34), 1.0) * step(0.7, nl.y) * step(1.3, p.x));
          c = mix(c, vec3(0.012, 0.045, 0.30), word((vec2(p.z, p.y) - vec2(-0.42, 0.78)) / vec2(0.84, 0.16), 1.0) * step(0.5, -nl.x));`
        : `vec3 c = vec3(0.80, 0.56, 0.012); c = mix(c, vec3(0.62, 0.012, 0.012), seg(p.y, 0.92, 1.17, e) * s); c = mix(c, vec3(0.86), (seg(p.y, 0.895, 0.92, e) + seg(p.y, 1.17, 1.195, e)) * s);
          c = mix(c, vec3(0.55, 0.012, 0.012), word((q - vec2(p.z > 0.0 ? -2.45 : -0.35, 1.62)) / vec2(2.80, 0.36), 0.0) * s); c = mix(c, vec3(0.012, 0.045, 0.30), word((q - vec2(p.z > 0.0 ? -2.85 : -0.75, 2.02)) / vec2(3.60, 0.34), 2.0) * s);
          float back_ = step(0.6, -nl.x); c = mix(c, vec3(0.62, 0.012, 0.012), back_ * seg(p.y, 0.72, 1.15, e) * step(0.5, fract((abs(p.z) + p.y) * 2.4))); c = mix(c, vec3(0.55, 0.012, 0.012), word((vec2(p.z, p.y) - vec2(-0.72, 2.08)) / vec2(1.44, 0.21), 0.0) * back_);
          c = mix(c, vec3(0.55, 0.012, 0.012), word((vec2(-p.z, p.y) - vec2(-0.66, 2.24)) / vec2(1.32, 0.20), 0.0) * step(0.2, nl.x) * step(2.0, p.y));`}
        diffuseColor.rgb = c; }` : ""}
      vec3 paint_ = diffuseColor.rgb * (vPart > 1.5 ? 0.8 : 1.0); float coat = 1.0, glass = 0.0, black = 0.0;
      ${rescue ? `if (vPart > 2.5) { // beacons: each side flashes twice, then the other
        float beat = fract(uTime * 1.15 + vCar.y), mine = vPart > 4.5 ? fract(beat + 0.5) : beat, flash_ = ${matchMedia("(prefers-reduced-motion: reduce)").matches ? "0.25" : "step(mine, 0.09) + step(0.16, mine) * step(mine, 0.25)"}, lens = step(3.5, vPart);
        diffuseColor.rgb = mix(vec3(0.03), vec3(0.01, 0.05, 0.42), lens); rough = 0.2; glow_ = lens * vec3(0.05, 0.22, 1.0) * (0.25 + flash_ * 16.0);
      } else` : ""} if (vPart > 0.5 && vPart < 1.5) { // wheel
        vec2 q = p.xy - vec2(vPart > 1.05 ? ${f(c.axles[1])} : ${f(c.axles[0])}, ${f(r)}); float R = length(q) / ${f(r)}, a = atan(q.y, q.x) + vCar.y * 6.28;
        float face = step(0.8, abs(nl.z)), rim = face * smoothstep(0.70 + px * 2.0, 0.70 - px * 2.0, R);
        float spoke = smoothstep(0.30, 0.55, abs(sin(a * 2.5)) + 0.35 * (1.0 - smoothstep(0.1, 0.3, R)) + smoothstep(0.58, 0.64, R));
        diffuseColor.rgb = mix(vec3(0.018), mix(vec3(0.02), vec3(0.42, 0.43, 0.45), spoke), rim); rough = mix(0.9, 0.35, rim * spoke); metal_ = 0.7 * rim * spoke; coat = 0.0;
      } else {
        float top_ = p.y, onSide = smoothstep(0.35, 0.65, abs(nl.z)) , front = p.x, e = px * 0.8;
        float belt = ${f(c.belt)} + 0.02;
        // glass: side windows between the pillars, windscreen, rear window
        float up = seg(top_, belt + 0.015, 99.0, e);
        float slopeF = seg(front, ${f(c.glass[1])} + 0.02, ${f(c.glass[0])} - 0.03, e), slopeR = seg(front, ${f(c.glass[3])} + 0.04, ${f(c.glass[2])} - 0.02, e);
        float mid = 1.0 - smoothstep(0.55, 0.75, abs(nl.z));
        float hem = smoothstep(0.0, 0.05, abs(nl.z) - 0.60);
        float sideG = up * hem * seg(front, ${f(c.side[1])}, ${f(c.side[0])}, e) * (1.0 - smoothstep(-e, e, top_ - (${van ? "1.98" : f(Math.max(...c.profile.map((q) => q[1])) - 0.115)})));
        float pillar = seg(front, ${f(c.doors[1])} - 0.045, ${f(c.doors[1])} + 0.045, e) + ${van ? "0.0" : `seg(front, ${f(c.doors[2])} - 0.03, ${f(c.doors[2])} + 0.03, e)`};
        glass = max(sideG, mid * step(belt - 0.05, top_) * max(slopeF, slopeR));
        black = sideG * min(pillar, 1.0); glass *= 1.0 - black;
        ${van ? "" : "black = max(black, up * hem * (seg(front, " + f(c.side[1] - 0.05) + ", " + f(c.side[0] + 0.05) + ", e)) * (1.0 - sideG) * (1.0 - smoothstep(0.02, 0.035, abs(top_ - belt - 0.015))));"}
        // wheel arches, sills, bumpers' mouth
        vec2 a0 = p.xy - vec2(${f(c.axles[0])}, ${f(r)}), a1 = p.xy - vec2(${f(c.axles[1])}, ${f(r)});
        float arch = step(${f(w * 0.72)}, side) * smoothstep(${f(r + 0.065)} + e, ${f(r + 0.065)} - e, min(length(a0), length(a1)));
        float sill = smoothstep(0.30 + e, 0.30 - e, top_);
        float nose = smoothstep(${f(half - 0.30)}, ${f(half - 0.24)}, front), tail = smoothstep(${f(-half + 0.30)}, ${f(-half + 0.24)}, front);
        float mouth = nose * (max(seg(top_, 0.33, 0.47, e) * step(side, ${f(w * 0.70)}), seg(top_, 0.56, 0.66, e) * step(side, ${f(w * 0.42)})));
        black = max(max(black, arch), max(sill, mouth));
        // gaps of doors, bonnet and boot; handles
        float gap = 0.0;
        if (abs(nl.z) > 0.5 && top_ < belt) { gap = max(seg(front, ${f(c.doors[0])} - .006, ${f(c.doors[0])} + .006, e), max(seg(front, ${f(c.doors[1])} - .006, ${f(c.doors[1])} + .006, e), seg(front, ${f(c.doors[2])} - .006, ${f(c.doors[2])} + .006, e))) * step(0.34, top_);
          float handle = seg(top_, belt - 0.16, belt - 0.125, e) * (seg(front, ${f(c.doors[1])} + 0.06, ${f(c.doors[1])} + 0.24, e) + seg(front, ${f(c.doors[2])} + 0.06, ${f(c.doors[2])} + 0.24, e)); gap = max(gap, handle * 0.45); }
        gap = max(gap, step(${f(c.glass[0])}, front) * step(0.6, nl.y) * seg(side, ${f(w * 0.80)} - 0.006, ${f(w * 0.80)} + 0.006, e));
        gap = max(gap, tail * seg(top_, 0.555, 0.567, e));
        // lamps and plates
        float zF = ${f(along(c.profile, half - 0.10) - 0.085)}, zR = ${f(c.belt - 0.13)};
        float head_ = smoothstep(${f(half - 0.46)}, ${f(half - 0.42)}, front) * seg(side, ${f(w * 0.50)}, ${f(w * 1.2)}, e) * seg(top_, zF - 0.075, zF + 0.055, e);
        float rear_ = smoothstep(${f(-half + 0.34)}, ${f(-half + 0.30)}, front) * seg(side, ${f(w * (van ? 0.82 : 0.52))}, ${f(w * 1.2)}, e) * seg(top_, zR - ${van ? "0.30" : "0.085"}, zR + ${van ? "0.20" : "0.075"}, e);
        float plate = (nose * step(0.5, nl.x) * seg(top_, 0.44, 0.55, e) + tail * step(0.5, -nl.x) * seg(top_, 0.62, 0.73, e)) * step(side, 0.26);
        float dust = (0.35 + 0.65 * vCar.y) * smoothstep(0.75, 0.2, top_);
        paint_ = mix(paint_, vec3(0.23, 0.20, 0.17), 0.30 * dust); paint_ *= 1.0 - 0.75 * gap * max(near_, 0.35);
        diffuseColor.rgb = mix(paint_, vec3(0.016), black);
        rough = mix(0.36, 0.75, max(black, dust * 0.4)); coat = (1.0 - 0.75 * black) * (1.0 - 0.45 * dust);
        float seat_ = smoothstep(0.02, 0.0, abs(fract(front * 0.95 + 0.3) - 0.5) - 0.16) * smoothstep(belt + 0.30, belt + 0.26, top_) * hem + mid * seg(abs(side - 0.36), -1.0, 0.13, 0.01) * smoothstep(belt + 0.34, belt + 0.28, top_);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.017, 0.019, 0.020), vec3(0.009), min(seat_, 1.0)), glass); rough = mix(rough, 0.05, glass);
        float lens_ = max(head_, rear_); coat = mix(coat, 1.0, max(glass, lens_));
        vec3 clear_ = mix(vec3(0.10), vec3(0.62), smoothstep(0.045, 0.03, length(vec2(fract(side * 7.0) - 0.5, (top_ - zF) * 7.0)) * 0.12));
        diffuseColor.rgb = mix(diffuseColor.rgb, clear_, head_); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.24, 0.006, 0.008), rear_);
        float sign_ = seg(p.z * sign(p.x), -0.26, -0.225, e); float letters = seg(top_, front > 0.0 ? 0.465 : 0.645, front > 0.0 ? 0.525 : 0.705, e) * step(0.42, hash3(vec3(floor(p.z * 28.0), floor(vCar.y * 900.0), 1.0))) * near_;
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(mix(vec3(0.72), vec3(0.03), letters * 0.8), vec3(0.01, 0.05, 0.35), sign_), plate); coat *= 1.0 - plate * 0.7;
        glow_ = head_ * vec3(1.0, 0.93, 0.80) * (0.16 + 4.0 * night) + rear_ * vec3(1.0, 0.035, 0.02) * (0.05 + 0.75 * night + 2.3 * vCar.x);
        glow_ *= step(vCar.z, 1.5); // parked: no lights
      }
      vec3 R_ = reflect(V, Nw); float fr = 0.045 + 0.955 * pow(1.0 - max(dot(-V, Nw), 0.0), 5.0);
      vec3 mirrored = around(R_, vWP) * (0.72 + 0.56 * n2(R_.xz * 3.0 / (abs(R_.y) + 0.3) + vWP.xz * 0.04)) * fr * coat * (glass > 0.5 ? 1.25 : 1.15);
      float spark = pow(max(dot(R_, sunDir), 0.0), 900.0) * coat; mirror = coat;`,
    roughness: "roughnessFactor = rough;",
    emissive: `totalEmissiveRadiance += mirrored * mix(1.0, 0.75, night) + glow_ ;
      totalEmissiveRadiance += street * night * fr * coat * 1.6;`,
    end: "reflectedLight.directSpecular += sunColor * spark * 14.0 * step(0.1, dot(reflectedLight.directDiffuse, vec3(1.0)) / max(dot(diffuseColor.rgb, vec3(1.0)), 0.02));",
  });
  if (!rescue) return material;
  const inner = material.onBeforeCompile;
  material.onBeforeCompile = (s) => { s.uniforms.words = words; inner(s); };
  return material;
}

// ------------------------------------------------------------ trees

function leafPicture() { // one twig full of leaves
  const n = 256, c = document.createElement("canvas"); c.width = c.height = n;
  const g = c.getContext("2d"); let s = 7;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  g.strokeStyle = "#4b3d2c"; g.lineWidth = 2;
  for (let i = 0; i < 9; i++) { const a = rnd() * 6.28; g.beginPath(); g.moveTo(128, 128); g.quadraticCurveTo(128 + 50 * Math.cos(a + 0.4), 128 + 50 * Math.sin(a + 0.4), 128 + 96 * Math.cos(a), 128 + 96 * Math.sin(a)); g.stroke(); }
  for (let i = 0; i < 230; i++) {
    const a = rnd() * 6.28, r = 112 * Math.sqrt(rnd()), x = 128 + r * Math.cos(a), y = 128 + r * Math.sin(a), size = 9 + 8 * rnd(), l = 0.55 + 0.45 * rnd();
    g.save(); g.translate(x, y); g.rotate(rnd() * 6.28);
    g.fillStyle = `rgb(${Math.round((150 + 40 * rnd()) * l)},${Math.round(205 * l)},${Math.round(95 * l)})`;
    g.beginPath(); g.moveTo(-size, 0); g.quadraticCurveTo(-size * 0.2, -size * 0.75, size, 0); g.quadraticCurveTo(-size * 0.2, size * 0.75, -size, 0); g.fill();
    g.strokeStyle = "rgba(255,255,220,.22)"; g.lineWidth = 1; g.beginPath(); g.moveTo(-size, 0); g.lineTo(size, 0); g.stroke(); g.restore();
  }
  // colour bleeds under the transparent edge, otherwise far leaves get a dark rim
  const d = g.getImageData(0, 0, n, n);
  for (let i = 0; i < d.data.length; i += 4) if (d.data[i + 3] < 8) { d.data[i] = 105; d.data[i + 1] = 135; d.data[i + 2] = 60; }
  const t = new THREE.DataTexture(new Uint8Array(d.data.buffer), n, n);
  t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

/** Trunk with limbs and a crown of leaf cards, 8 m tall; `seed` changes the shape. */
export function treeGeometry(seed) {
  let s = seed * 7919 + 13; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const bark = [], limb = (a, b, r0, r1) => {
    const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r1, r0, d.length(), 7, 1, true).toNonIndexed();
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())).translate(...a.clone().add(b).multiplyScalar(0.5));
    bark.push(part(g, 0));
  };
  const fork = new THREE.Vector3(0.1 * rnd(), 2.7, 0.1 * rnd()), lumps = [];
  limb(new THREE.Vector3(), fork, 0.19, 0.13);
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4 + rnd(), out = i === 0 ? 0.2 : 1.0 + 0.7 * rnd(), end = new THREE.Vector3(out * Math.cos(a), i === 0 ? 6.4 : 4.1 + 2.0 * rnd(), out * Math.sin(a));
    limb(fork, end, 0.085, 0.03); lumps.push([end, 1.15 + 0.55 * rnd()]);
  }
  const N = 190, pos = [], nor = [], uv = [], centre = new THREE.Vector3(0, 4.9, 0), v = new THREE.Vector3(), n = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (let i = 0; i < N; i++) {
    const [at, size] = lumps[i % lumps.length], u = 2 * rnd() - 1, a = rnd() * 6.28, r = size * (0.55 + 0.45 * Math.sqrt(rnd())), w = Math.sqrt(1 - u * u);
    const c = new THREE.Vector3(r * w * Math.cos(a), r * u * 0.85, r * w * Math.sin(a)).add(at);
    n.copy(c).sub(at).normalize().multiplyScalar(0.55).add(v.copy(c).sub(centre).normalize()).normalize();
    q.setFromEuler(e.set(rnd() * 6.28, rnd() * 6.28, rnd() * 6.28));
    const h = 0.62 + 0.35 * rnd();
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      v.set(x * h, y * h, 0).applyQuaternion(q).add(c); pos.push(v.x, Math.max(v.y, 2.2), v.z); nor.push(n.x, n.y, n.z); uv.push((x + 1) / 2, (y + 1) / 2);
    }
  }
  const leaves = new THREE.BufferGeometry();
  leaves.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); leaves.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); leaves.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return { bark: join(bark), leaves };
}

export function treeMaterials() {
  const wind = "float sway = sin(uTime * 1.1 + instanceMatrix[3].x * 0.3 + instanceMatrix[3].z * 0.2) * 0.5 + sin(uTime * 2.7 + position.x * 2.0 + instanceMatrix[3].z) * 0.25; transformed.xz += sway * 0.018 * max(0.0, position.y - 2.0);";
  const bark = lampLit(new THREE.MeshStandardMaterial({ color: 0x4d4136, roughness: 0.95 }), "bark", {
    vertex: wind, color: "diffuseColor.rgb *= 0.6 + 0.8 * n2(vec2(atan(vWP.x, vWP.z) * 90.0, vWP.y * 1.6));" });
  const leaves = lampLit(new THREE.MeshStandardMaterial({ map: leafPicture(), color: 0xffffff, roughness: 0.8, alphaTest: 0.42, side: THREE.DoubleSide }), "leaves", {
    vertexHead: "varying vec3 vCrown; varying float vDeep;", vertex: `${wind} vCrown = mat3(instanceMatrix) * normal; vDeep = smoothstep(0.6, 2.9, length(position - vec3(0.0, 4.9, 0.0)));`,
    fragmentHead: "varying vec3 vCrown; varying float vDeep;",
    color: `bent = normalize(vCrown); diffuseColor.rgb *= vec3(0.50, 0.56, 0.42) * mix(0.42, 1.0, vDeep); skyIn = mix(0.35, 1.0, vDeep);`,
    emissive: `vec3 toEye = normalize(cameraPosition - vWP); float through = pow(max(dot(-toEye, sunDir), 0.0), 3.0) * 0.55 + 0.10;
      totalEmissiveRadiance += diffuseColor.rgb * vec3(1.15, 1.25, 0.45) * sunColor * through * smoothstep(0.0, 0.12, sunDir.y) * vDeep;` });
  return { bark, leaves };
}

// ------------------------------------------------------------ people

/** A walking person, 1.74 m, looks towards +x. Parts: 0 body, 1 head, 2/3 legs, 4/5 arms, 6 bag. */
export function personGeometry() {
  const head = () => { // narrower towards the chin, the back of the skull rounder than the face
    const g = new THREE.SphereGeometry(0.112, 12, 9), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 0.112, low = Math.max(0, -y); p.setXYZ(i, p.getX(i) * (0.93 - 0.20 * low) + 0.018 * low, p.getY(i) * 1.12, p.getZ(i) * (0.80 - 0.24 * low)); }
    g.computeVertexNormals();
    return g.translate(0.022, 1.632, 0);
  };
  const tube = (rings, id, n = 9) => { // rings: [height, centre x, centre z, half depth, half width]
    const p = [], index = [];
    for (const [y, x, z, a, b] of rings) for (let j = 0; j <= n; j++) { const t = (j / n) * 2 * Math.PI; p.push(x + a * Math.cos(t), y, z - b * Math.sin(t)); }
    for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < n; j++) { const q = i * (n + 1) + j; index.push(q, q + 1, q + n + 1, q + 1, q + n + 2, q + n + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setIndex(index); g.computeVertexNormals();
    return part(g, id);
  };
  const list = [
    tube([[0.74, 0, 0, 0.02, 0.03], [0.745, 0, 0, 0.125, 0.17], [0.92, 0, 0, 0.125, 0.175], [1.08, 0.005, 0, 0.112, 0.155], [1.27, 0.012, 0, 0.122, 0.180], [1.375, 0.002, 0, 0.100, 0.186], [1.435, -0.008, 0, 0.078, 0.140], [1.472, -0.006, 0, 0.062, 0.076], [1.488, -0.002, 0, 0.050, 0.054], [1.565, 0.012, 0, 0.047, 0.049]], 0, 12),
    part(head(), 1),
  ];
  for (const [k, z] of [[2, 0.085], [3, -0.085]]) {
    list.push(tube([[0.86, 0, z, 0.095, 0.085], [0.62, 0.005, z, 0.080, 0.075], [0.46, 0.005, z, 0.062, 0.060], [0.30, -0.012, z, 0.060, 0.056], [0.09, -0.005, z, 0.052, 0.050]], k));
    list.push(part(new THREE.SphereGeometry(0.06, 8, 6).scale(2.2, 0.85, 0.8).translate(0.05, 0.05, z), k));
  }
  for (const [k, z] of [[4, 0.205], [5, -0.205]]) list.push(tube([[1.432, -0.004, z * 0.74, 0.030, 0.030], [1.405, -0.002, z * 0.86, 0.054, 0.048], [1.33, 0, z * 0.94, 0.056, 0.048], [1.10, -0.01, z * 1.03, 0.046, 0.043], [0.88, 0.03, z * 1.10, 0.036, 0.034], [0.78, 0.045, z * 1.09, 0.034, 0.026], [0.755, 0.045, z * 1.09, 0.008, 0.008]], k, 7));
  list.push(tube([[0.98, -0.17, 0, 0.02, 0.05], [1.0, -0.175, 0, 0.075, 0.13], [1.25, -0.17, 0, 0.075, 0.13], [1.36, -0.145, 0, 0.05, 0.10], [1.38, -0.13, 0, 0.01, 0.02]], 6, 8));
  // an umbrella over the right hand, folded away while it is dry
  const roof = [], S = 8, top = [0.10, 2.06, -0.10];
  for (let i = 0; i < S; i++) { const at = (k) => [top[0] + 0.52 * Math.cos((k / S) * 6.2832), 1.86, top[2] + 0.52 * Math.sin((k / S) * 6.2832)]; roof.push(...top, ...at(i + 1), ...at(i)); }
  const shade = new THREE.BufferGeometry(); shade.setAttribute("position", new THREE.Float32BufferAttribute(roof, 3)); shade.computeVertexNormals();
  list.push(part(shade, 7), part(new THREE.CylinderGeometry(0.010, 0.010, 0.86, 4).translate(0.10, 1.62, -0.10), 7));
  return join(list);
}

export function personMaterial() {
  // every figure has habits: hands in pockets, a phone, more or less swing, a lean into a quick step
  const swing = `vPart = aPart; vL = position; vWho = aWho;
    { float ph = aWalk.x, am = aWalk.y, go = min(1.0, am * 3.0), h1 = fract(aWho.x * 7.3 + aWho.z * 3.1), h2 = fract(aWho.y * 5.7 + aWho.x * 2.3); bool left = aPart == 2.0 || aPart == 5.0;
      float breath = sin(uTime * 1.3 + aWho.x * 40.0) * (1.0 - go);
      if (aPart > 1.5 && aPart < 3.5) { // legs: heel strike, bent knee in the swing, foot rolls
        float a = sin(ph + (left ? 0.0 : 3.1416)) * am * 0.92 + 0.02 * breath, lift = max(0.0, sin(ph + (left ? 1.15 : 4.29))), knee = lift * lift * am * 1.75 + 0.05 * go, low = max(0.0, 0.46 - transformed.y);
        float foot = smoothstep(0.12, 0.02, transformed.y) * go; transformed.y += foot * (transformed.x * sin(ph + (left ? 0.0 : 3.1416)) * 0.35);
        transformed.x -= sin(knee) * low; transformed.y += (1.0 - cos(knee)) * low;
        vec2 r = vec2(transformed.x, transformed.y - 0.86); transformed.x = r.x * cos(a) - r.y * sin(a); transformed.y = 0.86 + r.x * sin(a) + r.y * cos(a);
      } else if (aPart > 3.5 && aPart < 5.5) { // arms
        bool umbrella = !left && rain > 0.35 && h2 < 0.62, phone = umbrella || (!left && h1 > 0.84 && rain < 0.35), pocket = h1 < 0.20 || (!left && h1 < 0.33);
        float swing_ = pocket || phone ? 0.10 : 0.55 + 0.5 * h2, a = -sin(ph + (left ? 0.0 : 3.1416)) * am * swing_ * 1.05 + (phone ? 0.55 : pocket ? -0.18 : 0.03 * breath);
        float bend = phone ? 1.75 : pocket ? 0.75 : 0.18 + am * (0.45 + 0.5 * h2), low = smoothstep(1.13, 1.03, transformed.y), b = bend * low;
        vec2 e = vec2(transformed.x + 0.01, transformed.y - 1.10); transformed.x = -0.01 + e.x * cos(b) - e.y * sin(b); transformed.y = 1.10 + e.x * sin(b) + e.y * cos(b);
        if (pocket || phone) transformed.z *= 1.0 - 0.24 * low;
        vec2 r = vec2(transformed.x, transformed.y - 1.40); transformed.x = r.x * cos(a) - r.y * sin(a); transformed.y = 1.40 + r.x * sin(a) + r.y * cos(a);
      }
      if (aPart < 0.5 || aPart > 5.5) { float turn = sin(ph) * am * 0.16 * smoothstep(0.9, 1.35, position.y); transformed.xz = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * transformed.xz; } // shoulders against the hips
      if (aPart > 0.5 && aPart < 1.5) { float nod = h1 > 0.84 && rain < 0.35 ? 0.42 : 0.07 * h2, yaw = 0.30 * sin(uTime * (0.23 + 0.3 * h2) + aWho.z * 50.0) * (1.0 - 0.6 * go); vec3 q = transformed - vec3(0.005, 1.535, 0.0); q.xz = mat2(cos(yaw), sin(yaw), -sin(yaw), cos(yaw)) * q.xz; q.xy = mat2(cos(nod), -sin(nod), sin(nod), cos(nod)) * q.xy; transformed = q + vec3(0.005, 1.535, 0.0); } // looks around, or into the phone
      transformed.x += max(0.0, transformed.y - 0.85) * (0.015 + am * (0.05 + 0.10 * h2)); // leans into the step
      transformed.y += (abs(cos(ph)) - 0.65) * 0.042 * am; transformed.z += (sin(ph) * am * 0.030 + 0.012 * breath) * smoothstep(0.2, 0.9, transformed.y); // weight from leg to leg
      if (aPart == 7.0 && (rain < 0.35 || h2 > 0.62)) transformed = vec3(0.0, 1.2, 0.0);
      if (aPart == 6.0 && aWho.x < 0.62) transformed = vec3(0.0, 1.2, 0.0); // most carry no backpack
      if (aWho.y > 0.55 && aPart == 0.0 && position.y < 0.95) { transformed.y -= 0.24 * smoothstep(0.95, 0.75, position.y); transformed.xz *= 1.12; } }`; // long coat
  return lampLit(new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide }), "person", {
    vertexHead: "attribute float aPart; attribute vec2 aWalk; attribute vec3 aWho; varying float vPart; varying vec3 vL; varying vec3 vWho;",
    vertex: swing, fragmentHead: "varying float vPart; varying vec3 vL; varying vec3 vWho;",
    color: `vec3 skin = mix(vec3(0.62, 0.40, 0.29), vec3(0.30, 0.17, 0.11), step(0.9, vWho.x)), coat = diffuseColor.rgb;
      vec3 hair = vWho.z < 0.35 ? vec3(0.035, 0.024, 0.018) : vWho.z < 0.7 ? vec3(0.11, 0.065, 0.035) : vWho.z < 0.88 ? vec3(0.32, 0.21, 0.10) : vec3(0.36);
      vec3 pants = vWho.x < 0.45 ? vec3(0.035, 0.055, 0.10) : vWho.x < 0.75 ? vec3(0.022) : vWho.x < 0.9 ? vec3(0.20, 0.16, 0.11) : vec3(0.10);
      if (vPart < 0.5) diffuseColor.rgb = vL.y > 1.482 ? skin : coat * (1.0 - 0.35 * smoothstep(0.012, 0.004, abs(vL.z)) * step(0.0, vL.x)) * (0.9 + 0.2 * n2(vL.yz * 14.0));
      else if (vPart < 1.5) { diffuseColor.rgb = vL.x < 0.035 + 0.05 * smoothstep(1.62, 1.72, vL.y) - (vWho.y > 0.5 ? 0.0 : 0.07) * step(vL.y, 1.62) || vL.y > 1.705 ? hair : skin;
      if (vL.x > 0.06) { // a face: eyes, brows, nose, mouth
        float z = abs(vL.z), eye = smoothstep(0.013, 0.008, length(vec2((z - 0.034) * 0.75, vL.y - 1.652))), brow = smoothstep(0.004, 0.0, abs(vL.y - 1.674 + 0.2 * abs(z - 0.034))) * smoothstep(0.022, 0.016, abs(z - 0.034));
        float mouth = smoothstep(0.005, 0.001, abs(vL.y - 1.578)) * smoothstep(0.026, 0.018, z), nose = smoothstep(0.012, 0.004, z) * smoothstep(1.60, 1.61, vL.y) * smoothstep(1.655, 1.63, vL.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.02, 0.02), max(eye, brow * 0.7)); diffuseColor.rgb = mix(diffuseColor.rgb, skin * vec3(0.72, 0.42, 0.40), mouth); diffuseColor.rgb *= 1.0 + 0.10 * nose;
        diffuseColor.rgb *= 1.0 - 0.18 * smoothstep(0.03, 0.0, abs(z - 0.034)) * smoothstep(0.02, 0.0, abs(vL.y - 1.655)); } }
      else if (vPart < 3.5) diffuseColor.rgb = vL.y < 0.095 ? mix(vec3(0.03), vec3(0.55), step(0.7, vWho.z)) : pants;
      else if (vPart < 5.5) diffuseColor.rgb = vL.y < 0.86 ? skin : coat * 0.94;
      else if (vPart > 6.5) { float k = fract(vWho.x * 7.0 + vWho.z * 3.0); diffuseColor.rgb = vL.y < 1.85 && length(vL.xz - vec2(0.10, -0.10)) < 0.02 ? vec3(0.2) : k < 0.45 ? vec3(0.018) : k < 0.6 ? vec3(0.03, 0.05, 0.13) : k < 0.72 ? vec3(0.34, 0.02, 0.025) : k < 0.84 ? vec3(0.42, 0.40, 0.36) : vec3(0.02, 0.12, 0.10); }
      else diffuseColor.rgb = mix(vec3(0.03), vec3(0.07, 0.10, 0.12), vWho.y);`,
  });
}

/** Big flat panes and enamel of trams and buses; they come from Sculta models without windows' detail. */
export function coachMaterial(material, kind) {
  const glass = kind === "glass";
  return lampLit(material, `coach-${kind}`, {
    fragmentHead: REFLECT,
    color: `vec3 V = normalize(vWP - cameraPosition), Nw = inverseTransformDirection(normalize(vNormal), viewMatrix);
      vec3 R_ = reflect(V, Nw); float fr = 0.045 + 0.955 * pow(1.0 - max(dot(-V, Nw), 0.0), 5.0); mirror = 1.0;
      diffuseColor.rgb *= ${glass ? "0.55" : "0.78 - 0.16 * n2(vWP.xy * 1.7 + vWP.z) * smoothstep(1.6, 0.3, vWP.y)"};`,
    roughness: `roughnessFactor = ${glass ? "0.06" : "0.34"};`,
    emissive: `totalEmissiveRadiance += around(R_, vWP) * fr * ${glass ? "1.5" : "0.9"}; totalEmissiveRadiance += street * night * fr * 1.5;
      ${glass ? "totalEmissiveRadiance += vec3(1.0, 0.86, 0.66) * night * 0.55 * smoothstep(0.9, 2.4, vWP.y) * step(abs(Nw.y), 0.5);" : ""}`,
  });
}
