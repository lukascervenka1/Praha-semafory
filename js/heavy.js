// The lorry: a smooth body made of stacked outlines, details painted by the shader.
import * as THREE from "three";
import { REFLECT, join, part } from "./bodies.js";
import { lampLit } from "./surfaces.js";

const f = (x) => x.toFixed(3);

/** rings: [height, half length, half width, how long the rounding of the nose is]; x forward, z to the right */
function hull(rings, n = 2.4, steps = 14) {
  const pos = [], index = [], bow = (hl, w, a, end) => {
    const out = [];
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps - 0.5) * Math.PI, c = Math.cos(t), s = Math.sin(t);
      out.push([end * (hl - a + a * Math.max(0, c) ** (2 / n)), end * w * Math.sign(s) * Math.abs(s) ** (2 / n)]);
    }
    return out;
  };
  const outline = ([, hl, w, a]) => { // front from left to right, then the back; sides get a few points for the light
    const front = bow(hl, w, a, 1), back = bow(hl, w, a, -1), side = (p, q) => [1, 2, 3, 4, 5].map((k) => [p[0] + (q[0] - p[0]) * k / 6, p[1] + (q[1] - p[1]) * k / 6]);
    return [...front, ...side(front.at(-1), back[0]), ...back, ...side(back.at(-1), front[0])];
  };
  const M = outline(rings[0]).length;
  for (const r of rings) for (const [x, z] of outline(r)) pos.push(x, r[0], z);
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < M; j++) { const a = i * M + j, b = i * M + (j + 1) % M; index.push(a, a + M, b, b, a + M, b + M); }
  const top = pos.length / 3, y = rings.at(-1)[0];
  pos.push(0, y + 0.02, 0);
  for (let j = 0; j < M; j++) index.push((rings.length - 1) * M + j, top, (rings.length - 1) * M + (j + 1) % M);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(index); g.computeVertexNormals();
  let sum = 0; for (let i = 0; i < M * rings.length; i++) sum += g.attributes.normal.getZ(i) * g.attributes.position.getZ(i);
  if (sum < 0) { index.reverse(); g.setIndex(index); g.computeVertexNormals(); }
  return g;
}

const box = (x, y, z, w, h, d) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
function rod(a, b, r = 0.03) {
  const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), d = q.clone().sub(p);
  return new THREE.CylinderGeometry(r, r, d.length(), 6).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate(...p.add(q).multiplyScalar(0.5));
}

// ------------------------------------------------------------ lorry: 7.1 m, as long as in the simulation

export function truckGeometry() {
  const list = [
    part(hull([[0.50, 0.98, 1.16, 0.22], [0.70, 1.02, 1.18, 0.24], [1.60, 1.02, 1.18, 0.24], [1.72, 0.99, 1.17, 0.24], [2.55, 0.86, 1.12, 0.26], [2.80, 0.78, 1.05, 0.28], [2.90, 0.62, 0.9, 0.3]], 4, 8).translate(2.50, 0, 0), 0),
    part(box(-1.02, 2.28, 0, 5.00, 2.62, 2.48), 1), part(box(-0.6, 0.82, 0, 5.6, 0.22, 0.95), 2),
    part(box(0.2, 0.68, 0.98, 1.3, 0.42, 0.36), 2), part(box(0.2, 0.68, -0.98, 1.3, 0.42, 0.36), 2), part(box(-3.46, 0.62, 0, 0.08, 0.16, 2.3), 2),
  ];
  for (const x of [2.45, -2.05]) for (const z of [1.02, -1.02]) list.push(part(new THREE.CylinderGeometry(0.48, 0.48, x > 0 ? 0.28 : 0.5, 24).rotateX(Math.PI / 2).translate(x, 0.48, z * (x > 0 ? 1 : 0.92)), 3));
  for (const z of [1, -1]) list.push(part(box(3.30, 2.12, z * 1.36, 0.10, 0.52, 0.22), 2), part(rod([3.15, 2.42, z * 1.08], [3.30, 2.40, z * 1.36], 0.018), 2));
  return join(list);
}

export function truckMaterial() {
  return lampLit(new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0 }), "truck", {
    vertexHead: "attribute float aPart; attribute vec3 aCar; varying vec3 vL; varying vec3 vNL; varying float vPart; varying vec3 vCar;",
    vertex: "vL = position; vNL = normal; vPart = aPart; vCar = aCar;",
    fragmentHead: `varying vec3 vL; varying vec3 vNL; varying float vPart; varying vec3 vCar; float rough = 0.4; vec3 glow_ = vec3(0.0); ${REFLECT}
      float seg(float x, float a, float b, float w_) { return smoothstep(a - w_, a + w_, x) * (1.0 - smoothstep(b - w_, b + w_, x)); }`,
    color: `
      vec3 p = vL, nl = normalize(vNL), V = normalize(vWP - cameraPosition), Nw = inverseTransformDirection(normalize(vNormal), viewMatrix), c = diffuseColor.rgb;
      float px = max(length(fwidth(p)), 1e-4), e = px * 0.75, near_ = 1.0 - smoothstep(0.02, 0.08, px), coat = 1.0, glass = 0.0, az = abs(p.z);
      if (vPart < 0.5) {
        float face = step(0.6, nl.x);
        glass = max(face * seg(p.y, 1.72, 2.52, e) * step(az, 1.02), step(0.6, abs(nl.z)) * seg(p.y, 1.62, 2.38, e) * seg(p.x, 2.35, 3.18, e));
        float black = max(face * seg(p.y, 0.92, 1.50, e) * step(az, 0.78) * step(0.38, fract(p.y * 9.0)), face * seg(p.y, 1.64, 2.60, e) * step(az, 1.08) * (1.0 - glass));
        black = max(black, smoothstep(0.70 + e, 0.70 - e, p.y)); float arch = smoothstep(0.60 + e, 0.60 - e, length(p.xy - vec2(2.45, 0.48))) * step(0.6, abs(nl.z)); black = max(black, arch);
        float lamp_ = face * seg(p.y, 0.72, 0.90, e) * seg(az, 0.72, 1.10, e);
        float gap = step(0.6, abs(nl.z)) * (seg(p.x, 2.24, 2.255, e) + seg(p.x, 3.26, 3.275, e)) * step(0.75, p.y); c *= 1.0 - 0.7 * min(gap, 1.0) * max(near_, 0.3);
        c = mix(c, vec3(0.02), black); c = mix(c, vec3(0.014, 0.016, 0.018), glass); c = mix(c, vec3(0.6), lamp_); glow_ += vec3(1.0, 0.93, 0.80) * lamp_ * (0.15 + 4.0 * night); rough = mix(0.36, 0.06, glass); coat = 1.0 - 0.75 * black;
      } else if (vPart < 1.5) {
        vec3 side = vCar.z < 0.45 ? vec3(0.66) : vCar.z < 0.80 ? mix(vec3(dot(c, vec3(0.33))), c, 0.8) * 0.72 : vec3(0.30, 0.32, 0.34);
        float rib = step(0.5, abs(nl.z)) * (1.0 - smoothstep(0.006, 0.006 + 2.0 * e, abs(fract(p.x / 1.25) - 0.5) * 1.25)); c = side * (1.0 - 0.25 * rib * near_);
        c = mix(c, vec3(0.10, 0.10, 0.11), max(smoothstep(1.06 + e, 1.06 - e, p.y), smoothstep(3.52 - e, 3.52 + e, p.y)));
        if (nl.x < -0.5) { float mid = 1.0 - smoothstep(0.008, 0.008 + 2.0 * e, az); c *= 1.0 - 0.7 * mid; float bar = 1.0 - smoothstep(0.018, 0.018 + e, abs(az - 0.32)); c = mix(c, vec3(0.45), bar * 0.8 * near_);
          float rear = seg(p.y, 1.00, 1.09, e) * seg(az, 0.85, 1.18, e); c = mix(c, vec3(0.3, 0.01, 0.01), rear); glow_ += vec3(1.0, 0.03, 0.02) * rear * (0.05 + 0.8 * night + 2.2 * vCar.x); }
        c *= mix(1.0, 0.55, smoothstep(1.9, 1.0, p.y) * n2(p.xy * vec2(1.3, 2.0) + vCar.y * 30.0)); rough = 0.55; coat = 0.35;
      } else if (vPart < 2.5) { c = vec3(0.025); rough = 0.8; coat = 0.1; }
      else { float R = length(p.xy - vec2(p.x > 0.0 ? 2.45 : -2.05, 0.48)) / 0.48, face = step(0.8, abs(nl.z)); c = mix(vec3(0.018), mix(vec3(0.30), vec3(0.04), step(0.12, R) * step(0.5, fract(atan(p.y - 0.48, p.x - (p.x > 0.0 ? 2.45 : -2.05)) * 1.6))), face * step(R, 0.58)); rough = 0.85; coat = 0.0; }
      diffuseColor.rgb = c;
      vec3 R_ = reflect(V, Nw); float fr = 0.045 + 0.955 * pow(1.0 - max(dot(-V, Nw), 0.0), 5.0);
      vec3 mirrored = around(R_, vWP) * fr * coat * 1.15; mirror = coat;`,
    roughness: "roughnessFactor = rough;",
    emissive: "totalEmissiveRadiance += mirrored * mix(1.0, 0.75, night) + glow_ + street * night * fr * coat * 1.4;",
  });
}
