// Monuments with models of their own: the National Museum (tools/city/museum.py) with its gilding and
// glazed dome, St Ludmila (tools/city/ludmila.py) of brick.
import * as THREE from "three";
import { unpack } from "./data.js";
import { lampLit } from "./surfaces.js";

const UP = "varying float vHigh;";
// At night floodlights stand on the ledges and shine upwards along the walls.
const MUSEUM = {
  id: "museum", tint: "c * c", rooms: "vec3(1.0, 0.66, 0.32) * (0.03 + 0.16 * step(0.55, room))", lamp: "vec3(1.0, 0.74, 0.40)", walls: "0.75 * beam(4.6, 2.6) + 1.15 * beam(10.4, 4.6) + 0.55 * beam(23.5, 3.2) + 1.0 * beam(30.7, 3.4) + 0.7 * beam(38.6, 5.0) + 0.05",
  deep: "mix(vHigh > 10.4 && vHigh < 21.0 ? 1.25 : 0.40, vHigh > 10.4 && vHigh < 21.0 ? 0.72 : 1.0, vOpen)",
};
const LUDMILA = {
  id: "ludmila", tint: "c * 0.85", rooms: "(0.6 + 0.4 * cos(6.283 * (hash3(floor(vWP * vec3(3.1, 2.3, 3.1))) + vec3(0.0, 0.33, 0.67)))) * vec3(1.0, 0.72, 0.42) * 0.07",
  lamp: "vec3(1.0, 0.86, 0.62)", walls: "0.85 * beam(0.5, 7.0) + 0.75 * beam(8.2, 7.5) + 0.8 * beam(23.7, 6.5) + 0.75 * beam(33.0, 6.0) + 0.55 * beam(41.6, 9.0) + 0.04", 
  deep: "mix(0.45, 1.0, vOpen)",
};
const FLOOD = ({ lamp, walls, deep, tint }, strength) => `
  float beam(float from, float reach) { float h = vHigh - from; return h < 0.0 ? 0.0 : exp(-h / reach) * smoothstep(0.0, 0.5, h); }
  vec3 flood(vec3 n, vec3 c) {
    float walls = ${walls};
    vec3 l = normalize(vec3(n.x * 0.55, -0.83, n.z * 0.55) + 1e-4); // from below, close to the wall
    float lit = max(0.0, dot(n, l)); lit = 0.05 + 0.95 * lit * sqrt(lit);
    return ${tint} * ${lamp} * walls * lit * ${deep} * ${strength};
  }`;

export const buildMuseum = (scene) => build(scene, MUSEUM);
export const buildChurch = (scene, level) => build(scene, LUDMILA, level);

/** `level`: height of the ground where it stands, if not the one it was made for */
async function build(scene, monument, level) {
  const { head, buf, at } = await unpack(`data/${monument.id}.bin.gz`), lift = level === undefined ? 0 : level - head.z0;
  head.z0 += lift;
  const [offset, rows, width] = head.vertices, data = new Float32Array(buf, at + offset, rows * width);
  const index = new Uint32Array(buf, at + head.index[0], head.index[1]);
  const std = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, ...o });
  const vertex = `vHigh = position.y - (${head.z0.toFixed(2)});`;
  const make = (name, o, more = {}) => lampLit(std(o), `${monument.id}-${name}`, {
    vertexHead: UP, vertex, ...more, fragmentHead: `${UP} ${more.fragmentHead ?? ""} vec3 worldN; ${FLOOD(monument, more.flood ?? "1.9")}`,
    color: `worldN = normalize(vFaceN); if (dot(worldN, cameraPosition - vWP) < 0.0 && !gl_FrontFacing) worldN = -worldN; skyIn = mix(0.22, 1.0, vOpen * vOpen); sunIn = mix(0.75, 1.0, vOpen); ${more.color ?? ""}`,
    emissive: more.emissive ?? "totalEmissiveRadiance += flood(worldN, diffuseColor.rgb) * night;",
  });
  const passN = { vertexHead: `attribute float aOpen; varying float vOpen; ${UP} varying vec3 vFaceN;`, vertex: `${vertex} vFaceN = normal; vOpen = aOpen;` };
  const add = (name, o, more = {}) => make(name, o, { ...passN, ...more, fragmentHead: `varying float vOpen; varying vec3 vFaceN; ${more.fragmentHead ?? ""}` });
  const materials = [
    // sandstone: every block a little different, darker where rain does not wash it
    add("stone", {}, {
      textures: ["plaster_n", "stains_c"],
      color: `
        vec3 A = abs(worldN); vec2 uv = A.y > 0.7 ? vWP.xz : A.x > A.z ? vWP.zy : vWP.xy;
        float px = length(fwidth(vWP)), near_ = 1.0 - smoothstep(0.02, 0.18, px);
        diffuseColor.rgb *= mix(vec3(1.0), wear(stains_c, uv * 0.09), 0.45) * (0.90 + 0.20 * n2(uv * vec2(0.8, 1.8)));
        diffuseColor.rgb *= 1.0 - 0.10 * smoothstep(0.55, 0.9, fbm(vec2(uv.x * 0.9, uv.y * 0.12) + 7.0));
        vec3 T = normalize(cross(vec3(0.0, 1.0, 0.0), A.y > 0.99 ? vec3(1.0, 0.0, 0.0) : worldN)), B = cross(worldN, T);
        bent = tilt(texture2D(plaster_n, uv * 0.7).xy, T, B, worldN, 0.35 * near_);`,
    }),
    add("glass", { roughness: 0.06, metalness: 0.0 }, {
      color: "vec3 V = normalize(vWP - cameraPosition), R = reflect(V, worldN); float fresnel = 0.16 + 0.84 * pow(1.0 - max(dot(-V, worldN), 0.0), 4.0); mirror = 1.0; vec3 base_ = diffuseColor.rgb;",
      emissive: `
        totalEmissiveRadiance += airColor(vec3(R.x, max(R.y, 0.03), R.z)) * fresnel * 0.9;
        float room = hash3(floor(vWP * vec3(0.26, 0.2, 0.26)));
        totalEmissiveRadiance += (base_.r > 0.5 ? vec3(1.0, 0.62, 0.22) * 1.5 : ${monument.rooms}) * night;`,
    }),
    add("gold", { roughness: 0.27, metalness: 1.0, envMapIntensity: 2.4 }, { flood: "2.4",
      emissive: "totalEmissiveRadiance += flood(worldN, diffuseColor.rgb) * night + diffuseColor.rgb * airColor(reflect(normalize(vWP - cameraPosition), worldN)) * 0.35 * (1.0 - night) + diffuseColor.rgb * night * 0.10;" }),
    add("roof", { roughness: 0.42, metalness: 0.25 }, { flood: "0.5" }),
    add("wood", { roughness: 0.7 }),
    add("dome", { roughness: 0.10, metalness: 0.15 }, {
      color: "vec3 V = normalize(vWP - cameraPosition), R = reflect(V, worldN); float fresnel = 0.10 + 0.90 * pow(1.0 - max(dot(-V, worldN), 0.0), 4.0); vec3 pane = diffuseColor.rgb;",
      emissive: "totalEmissiveRadiance += airColor(vec3(R.x, max(R.y, 0.03), R.z)) * fresnel * 0.30 + pane * vec3(0.80, 1.0, 0.72) * night * 0.055 * (0.6 + 0.8 * smoothstep(48.0, 39.5, vHigh)) * smoothstep(28.0, 38.0, vHigh);",
    }),
    add("patina", { roughness: 0.55, metalness: 0.45 }, { flood: "1.6" }),
    add("water", { roughness: 0.05 }, {
      color: "float w = n2(vWP.xz * 3.0 + uTime * vec2(0.6, 0.9)) + n2(vec2(vWP.x + vWP.z, vWP.y * 2.0 + uTime * 5.0) * 4.0); vec3 V = normalize(vWP - cameraPosition), R = reflect(V, normalize(worldN + 0.10 * vec3(w - 1.0, 0.0, 1.0 - w)));",
      emissive: "float falls = 1.0 - abs(worldN.y); totalEmissiveRadiance += airColor(vec3(R.x, max(R.y, 0.05), R.z)) * mix(0.20 + 0.25 * w, 0.10 + 0.35 * w * w, falls) + vec3(0.34, 0.30, 1.0) * (0.10 + 0.45 * w) * night;",
    }),
    add("lamp", { roughness: 0.4 }, { emissive: "totalEmissiveRadiance += vec3(1.0, 0.86, 0.62) * (0.10 + 2.2 * night);" }),
    add("cloth", { roughness: 0.9 }),
    // hard-burnt bricks, none like the next, laid in pale mortar
    add("brick", { roughness: 0.95 }, { flood: "2.6",
      textures: ["plaster_n", "stains_c"],
      color: `
        // the wall runs in one of sixteen directions of the church; a guess from the normal would make the rows swim
        float turn_ = floor((atan(-worldN.z, worldN.x) - 0.2234) / 0.3927 + 0.5) * 0.3927 + 0.2234; vec3 A = abs(worldN), T = vec3(-sin(turn_), 0.0, -cos(turn_)), B = vec3(0.0, 1.0, 0.0), at_ = vWP - vec3(571.0, 0.0, -29.0);
        vec2 uv = A.y > 0.97 ? at_.xz : vec2(dot(at_, T), at_.y); float px = length(fwidth(vWP)), near_ = 1.0 - smoothstep(0.012, 0.05, px), mid_ = 1.0 - smoothstep(0.05, 0.40, px);
        float row = floor(uv.y / 0.077); vec2 q = vec2(uv.x / 0.30 + 0.5 * mod(row, 2.0), uv.y / 0.077), cell = floor(q), w = abs(fract(q) - 0.5);
        float joint = max(smoothstep(0.5 - 0.022 - px * 2.0, 0.5 - 0.012, w.x), smoothstep(0.5 - 0.085 - px * 8.0, 0.5 - 0.05, w.y));
        float one = hash3(vec3(cell, 5.0)), two = hash3(vec3(cell, 9.0));
        vec3 clay = mix(vec3(0.72, 0.62, 0.50), vec3(1.30, 1.20, 1.02), one); clay = mix(clay, vec3(1.18, 0.86, 0.66), step(0.86, two)); clay = mix(clay, vec3(0.55, 0.50, 0.46), step(two, 0.07));
        diffuseColor.rgb *= mix(vec3(1.0), clay, mid_); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.33, 0.27), joint * near_ * 0.75);
        diffuseColor.rgb *= mix(vec3(1.0), wear(stains_c, uv * 0.07), 0.55) * (0.84 + 0.30 * fbm(uv * vec2(0.35, 0.10) + 3.0));
        bent = tilt(texture2D(plaster_n, uv * 0.9).xy, T, B, worldN, 0.4 * near_);`,
    }),
  ];
  const color = head.looks.map(([r, g, b]) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace));
  const p = new Float32Array(3 * rows), q = new Float32Array(3 * rows), c = new Float32Array(3 * rows), open = new Float32Array(rows);
  for (let i = 0; i < rows; i++) {
    const o = i * width, look = Math.floor(data[o + 6]);
    p[3 * i] = data[o]; p[3 * i + 1] = data[o + 2] + lift; p[3 * i + 2] = -data[o + 1];
    q[3 * i] = data[o + 3]; q[3 * i + 1] = data[o + 5]; q[3 * i + 2] = -data[o + 4];
    color[look].toArray(c, 3 * i); open[i] = (data[o + 6] - look) * 32 / 31;
  }
  const shape = { position: new THREE.BufferAttribute(p, 3), normal: new THREE.BufferAttribute(q, 3), color: new THREE.BufferAttribute(c, 3), aOpen: new THREE.BufferAttribute(open, 1) };
  const all = new THREE.BufferAttribute(index, 1), fine = [], centre = new THREE.Vector3(head.centre[0], head.z0 + 20, -head.centre[1]);
  for (const [m, from, count] of head.groups) {
    const g = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(shape)) g.setAttribute(k, a);
    g.setIndex(all); g.setDrawRange(from, count);
    const material = materials[m % 20]; // from 20 on: balusters, capitals, small figures
    material.side = THREE.DoubleSide;
    const mesh = new THREE.Mesh(g, material);
    if (m >= 20) fine.push(mesh);
    mesh.castShadow = m < 20 && m !== 8; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
    scene.add(mesh);
  }
  return (camera) => { const near = camera.position.distanceTo(centre) < 330; for (const m of fine) m.visible = near; };
}
