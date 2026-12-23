// Vehicles, people and signals of one recorded window, drawn with instancing.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { carGeometry, carMaterial, coachMaterial, personGeometry, personMaterial, treeGeometry, treeMaterials } from "./bodies.js";
import { truckGeometry, truckMaterial } from "./heavy.js";
import { lampLit, shared } from "./surfaces.js";
import { ground, slope, surface } from "./ground.js";
import { T3, lineName, lineOf, tramMaterial, tramShapes } from "./tram.js";

const MODELS = ["bus", "lamp", "signal"];
const BODIES = new Set(["hatch", "wagon", "sedan", "suv", "van", "ambulance", "police"]);
const CARS = ["hatch", "wagon", "suv", "hatch", "suv", "wagon", "sedan", "hatch", "suv", "wagon", "hatch", "van"];
const OWN = { truck: [truckGeometry, truckMaterial] };
const MODEL_OF = { van: "truck", // lorries of the simulation have been recorded under this name
  bus: "bus", ped: "person", ambulance: "ambulance", police: "police" };
// colours of Czech cars by their usual share: white, greys, black, blue, red, few others
const PAINT = [0xdcdcd8, 0xdcdcd8, 0xd2d3d2, 0x9da1a5, 0x8b9094, 0x5b5f64, 0x4a4e53, 0x17181a, 0x17181a, 0x1c1d21, 0x20314f, 0x2c4568, 0x6e1a1b, 0x8a221e, 0x34463b, 0x8d8069];
const COATS = [0x1b1d22, 0x20242c, 0x2f3542, 0x23262a, 0x574a3d, 0x6a302c, 0x34465a, 0xa39b8c, 0x3d4b3a, 0x8a7040, 0x55394a, 0xc4beb2, 0x6f7478];
const LORRIES = [0x9c1a18, 0x9c1a18, 0xd9d9d5, 0xe4e4e0, 0x1f3c78, 0x2a2d31, 0x2f5d8a, 0xc7a21c];
const TRAMS = 80, TRAM_NEAR = 75; // metres to which one sees seats and people behind the panes
const CAPACITY = { truck: 260, person: 1600, hatch: 700, wagon: 700, sedan: 400, suv: 400, van: 220, bus: 40, ambulance: 4, police: 4 };
const SIZE = { truck: [7.1, 2.5], hatch: [4.25, 1.8], wagon: [4.7, 1.85], sedan: [4.7, 1.82], suv: [4.5, 1.9], van: [5.6, 2.0], bus: [12, 2.55], ambulance: [5.9, 2.0], police: [4.7, 1.83] };
const BACK = { car: 1.5, van: 2.1, bus: 3.6, ambulance: 1.95, police: 1.35 }; // rear axle behind the middle, as in `Body` of sim/replay.py
const NEAR = 55; // metres to which a car has all its curves
const ARM_M = 5.75; // middle of the signal over the road
const LAMP = { r: 0xff2a1a, y: 0xffa61a, g: 0x2dff86 };

export const CALM = matchMedia("(prefers-reduced-motion: reduce)").matches; // no flashing for who asked for it
const UP = new THREE.Vector3(0, 1, 0), RIGHT = new THREE.Vector3(0, 0, 1), tip = new THREE.Quaternion();
// turned to `h` and leaning with the street
const lean = (q, x, y, h) => q.setFromAxisAngle(UP, h).multiply(tip.setFromAxisAngle(RIGHT, slope(x, y, h)));

const hash = (n) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };

export async function loadModels() {
  const loader = new GLTFLoader();
  const [tram, ...all] = await Promise.all(["tram_t3", ...MODELS].map((m) => loader.loadAsync(`models/${m}.glb`)));
  return Object.fromEntries([["tram", tramShapes(tram.scene)], ...MODELS.map((m, i) => {
    const parts = [];
    all[i].scene.updateMatrixWorld(true);
    all[i].scene.traverse((o) => { if (o.isMesh) parts.push({ g: o.geometry.clone().applyMatrix4(o.matrixWorld), m: o.material }); });
    return [m, parts];
  })]);
}

function glow(inner, outer) {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d"), r = g.createRadialGradient(64, 64, inner, 64, 64, 64);
  r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.18, "rgba(255,255,255,.42)"); r.addColorStop(0.5, `rgba(255,255,255,${outer})`); r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function under() { // soft shade of a body standing over the ground
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d"), d = g.createImageData(64, 64), edge = (u) => Math.min(1, Math.max(0, (1 - Math.abs(u)) / 0.42)) ** 1.4;
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) d.data[4 * (y * 64 + x) + 3] = 215 * edge((x - 31.5) / 31.5) * edge((y - 31.5) / 31.5);
  g.putImageData(d, 0, 0);
  return new THREE.CanvasTexture(c);
}

function beam() { // light of headlights on the road, from above
  const c = document.createElement("canvas"); c.width = 128; c.height = 64;
  const g = c.getContext("2d"), d = g.createImageData(128, 64);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 128; x++) {
    const u = x / 127, v = (y - 31.5) / 31.5, w = 0.22 + 0.72 * u;
    const a = Math.max(0, 1 - (v / w) ** 2) ** 1.6 * Math.min(1, u * 9) * (1 - u) ** 1.7;
    d.data.set([255, 255, 255, 255 * a], 4 * (y * 128 + x));
  }
  g.putImageData(d, 0, 0);
  return new THREE.CanvasTexture(c);
}

export class Traffic {
  constructor(scene, models, city) {
    this.scene = scene; this.city = city;
    this.fleet = {};
    this.wires = []; // where the pantographs of near trams are
    for (const [name, capacity] of Object.entries(CAPACITY)) this.fleet[name] = BODIES.has(name) || OWN[name] ? this.#cars(name, capacity) : name === "person" ? this.#people(capacity) : this.#instances(models[name], capacity, name);
    for (const name of BODIES) this.fleet[`${name} far`] = this.#cars(name, CAPACITY[name], 2);
    this.fleet.t3 = this.#trams([[models.tram.near, "near"], [models.tram.glass, "glass"]]);
    this.fleet["t3 far"] = this.#trams([[models.tram.far, "far"]]);
    const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0.5, 0, 0);
    this.beams = new THREE.InstancedMesh(flat, new THREE.MeshBasicMaterial({ map: beam(), color: 0xffe2b0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }), 2200);
    this.beams.frustumCulled = false; this.beams.renderOrder = 3;
    scene.add(this.beams);
    this.under = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: under(), color: 0x000000, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }), 2200);
    this.under.frustumCulled = false; this.under.renderOrder = 2;
    scene.add(this.under);
    // blue light thrown around by a beacon
    this.blue = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glow(0, 0.12), color: 0x2050ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }), 8);
    this.blue.frustumCulled = false; this.blue.renderOrder = 3; this.blue.count = 0;
    scene.add(this.blue);
    this.#furniture(models, city);
    this.#signals(models, city);
    this.#parked(city);
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.v = new THREE.Vector3(); this.s = new THREE.Vector3(1, 1, 1);
    this.up = new THREE.Vector3(0, 1, 0); this.c = new THREE.Color(); this.pose = { x: 0, y: 0, h: 0, speed: 0, slowing: false };
  }

  #material(source, name) {
    const o = { color: source.color, roughness: source.roughness, metalness: source.metalness };
    const kind = source.name || "part";
    if (kind === "headlight" || kind === "taillight" || kind === "sign") {
      const m = new THREE.MeshStandardMaterial({ ...o, emissive: source.emissive });
      m.userData.light = kind;
      return m;
    }
    const m = new THREE.MeshStandardMaterial(o);
    if (kind === "glass" || kind === "paint" || kind === "red" || kind === "white") return coachMaterial(m, kind);
    return lampLit(m, "vehicle");
  }

  #cars(name, capacity, level = 0) {
    const matrix = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 16), 16), car = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    matrix.setUsage(THREE.DynamicDrawUsage); car.setUsage(THREE.DynamicDrawUsage);
    const g = OWN[name] ? OWN[name][0]() : carGeometry(name, level); g.setAttribute("aCar", car); // brake lights, a number of its own, ambulance
    const mesh = new THREE.InstancedMesh(g, OWN[name] ? OWN[name][1]() : carMaterial(name), capacity);
    mesh.instanceMatrix = matrix; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.userData.part = "paint";
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3).fill(1), 3);
    this.scene.add(mesh);
    return { meshes: [mesh], matrix, car, walk: null, capacity, n: 0, paint: [mesh], brake: [] };
  }

  #trams(shapes) {
    const matrix = new THREE.InstancedBufferAttribute(new Float32Array(TRAMS * 16), 16), car = new THREE.InstancedBufferAttribute(new Float32Array(TRAMS * 3), 3);
    matrix.setUsage(THREE.DynamicDrawUsage); car.setUsage(THREE.DynamicDrawUsage);
    const meshes = shapes.map(([g, kind]) => {
      g.setAttribute("aCar", car);
      const mesh = new THREE.InstancedMesh(g, tramMaterial(kind), TRAMS);
      mesh.instanceMatrix = matrix; mesh.castShadow = kind !== "glass"; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.renderOrder = kind === "glass" ? 4 : 0;
      this.scene.add(mesh);
      return mesh;
    });
    return { meshes, matrix, car, walk: null, capacity: TRAMS, n: 0, paint: [], brake: [] };
  }

  // cars in the real parking places; which of them stand there is an illustration
  #parked(city) {
    const { data: p, rows: n } = city.arrays.parked, KINDS = ["hatch", "wagon", "suv", "sedan", "van"], lists = KINDS.map(() => []), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), c = new THREE.Color(), q = new THREE.Quaternion(), m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      const k = hash(i + 0.17), at = new THREE.Vector3(p[3 * i], ground(p[3 * i], p[3 * i + 1]), -p[3 * i + 1]);
      lists[k < 0.36 ? 0 : k < 0.62 ? 1 : k < 0.83 ? 2 : k < 0.95 ? 3 : 4].push({ at, m: new THREE.Matrix4().compose(at, lean(q, p[3 * i], p[3 * i + 1], p[3 * i + 2]), one), c: new THREE.Color(PAINT[Math.floor(hash(i + 0.61) * PAINT.length)]), r: hash(i + 0.9) });
    }
    this.lots = lists.map((mine, k) => ({ mine, meshes: [1, 2].map((level) => {
      const g = carGeometry(KINDS[k], level), mesh = new THREE.InstancedMesh(g, carMaterial(KINDS[k]), Math.max(1, mine.length));
      g.setAttribute("aCar", new THREE.InstancedBufferAttribute(new Float32Array(mine.length * 3 || 3), 3));
      mesh.setColorAt(0, c); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.count = 0;
      this.scene.add(mesh);
      return mesh;
    }) }));
    const flat = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), this.under.material, n);
    for (let i = 0; i < n; i++) flat.setMatrixAt(i, m.compose(new THREE.Vector3(p[3 * i], 0.05 + ground(p[3 * i], p[3 * i + 1]), -p[3 * i + 1]), lean(q, p[3 * i], p[3 * i + 1], p[3 * i + 2]), new THREE.Vector3(5.5, 1, 2.8)));
    flat.frustumCulled = false; flat.renderOrder = 2;
    this.scene.add(flat);
    this.stood = new THREE.Vector3(1e6, 0, 0);
  }

  // near the camera the full shape, further a simple one; sorted again when the camera has moved
  look(camera) {
    this.eye = camera.position;
    if (this.stood.distanceToSquared(camera.position) < 16) return;
    this.stood.copy(camera.position);
    for (const { mine, meshes } of this.lots) {
      const n = [0, 0];
      for (const car of mine) {
        const level = car.at.distanceToSquared(camera.position) < NEAR * NEAR ? 0 : 1, mesh = meshes[level], i = n[level]++;
        car.m.toArray(mesh.instanceMatrix.array, 16 * i); car.c.toArray(mesh.instanceColor.array, 3 * i); mesh.geometry.attributes.aCar.array.set([0, car.r, 2], 3 * i);
      }
      meshes.forEach((mesh, level) => { mesh.count = n[level]; mesh.visible = n[level] > 0; mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = mesh.geometry.attributes.aCar.needsUpdate = true; });
    }
  }

  #people(capacity) {
    const buffer = (size) => { const b = new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size); b.setUsage(THREE.DynamicDrawUsage); return b; };
    const matrix = buffer(16), walk = buffer(2), who = buffer(3), g = personGeometry();
    g.setAttribute("aWalk", walk); g.setAttribute("aWho", who);
    const mesh = new THREE.InstancedMesh(g, personMaterial(), capacity);
    mesh.instanceMatrix = matrix; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.userData.part = "paint";
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3).fill(1), 3);
    this.scene.add(mesh);
    return { meshes: [mesh], matrix, car: who, walk, capacity, n: 0, paint: [mesh], brake: [] };
  }

  #instances(parts, capacity, name) {
    const matrix = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 16), 16);
    matrix.setUsage(THREE.DynamicDrawUsage);
    const meshes = parts.map(({ g, m }) => {
      const mesh = new THREE.InstancedMesh(g, this.#material(m, name), capacity);
      mesh.instanceMatrix = matrix; // all parts of a car move together
      mesh.castShadow = m.name !== "headlight" && m.name !== "taillight"; mesh.receiveShadow = true;
      mesh.frustumCulled = false; mesh.userData.part = m.name;
      if (m.name === "paint" || m.name === "taillight") mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3).fill(1), 3);
      if (m.name === "paint") mesh.material.color.set(0xffffff);
      this.scene.add(mesh);
      return mesh;
    });
    return { meshes, matrix, walk: null, capacity, n: 0, paint: meshes.filter((x) => x.userData.part === "paint"), brake: meshes.filter((x) => x.userData.part === "taillight") };
  }

  #static(parts, places, name) {
    for (const { g, m } of parts) {
      const light = m.name === "bulb";
      const material = light ? new THREE.MeshStandardMaterial({ color: m.color, emissive: m.emissive }) : lampLit(new THREE.MeshStandardMaterial({ color: m.color, roughness: m.roughness, metalness: m.metalness }), name);
      const mesh = new THREE.InstancedMesh(g, material, places.length);
      places.forEach((p, i) => { mesh.setMatrixAt(i, p); });
      mesh.castShadow = !light; mesh.receiveShadow = true;
      this.scene.add(mesh);
      if (light) this.bulbs = material;
    }
  }

  #furniture(models, city) {
    const place = (x, y, h, s = 1, on = ground) => new THREE.Matrix4().compose(new THREE.Vector3(x, 0.1 + on(x, y), -y), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), h), new THREE.Vector3(s, s, s));
    const { data: t, rows: n } = city.arrays.trees, { data: l, rows: k } = city.arrays.lamps;
    const { bark, leaves } = treeMaterials(), KINDS = 4;
    for (let k = 0; k < KINDS; k++) {
      const mine = Array.from({ length: n }, (_, i) => i).filter((i) => i % KINDS === k), tree = treeGeometry(k + 1);
      for (const [g, material] of [[tree.bark, bark], [tree.leaves, leaves]]) {
        const mesh = new THREE.InstancedMesh(g, material, mine.length);
        mine.forEach((i, at) => { mesh.setMatrixAt(at, place(t[4 * i], t[4 * i + 1], t[4 * i + 3], t[4 * i + 2])); if (material === leaves) mesh.setColorAt(at, new THREE.Color().setHSL(0.17 + 0.09 * hash(i), 0.42, 0.62 + 0.25 * hash(i + 0.5))); });
        mesh.castShadow = mesh.receiveShadow = true;
        this.scene.add(mesh);
      }
    }
    this.#static(models.lamp, Array.from({ length: k }, (_, i) => place(l[3 * i], l[3 * i + 1], l[3 * i + 2], 1, surface)), "lamp");
    const p = new Float32Array(k * 3);
    for (let i = 0; i < k; i++) p.set([l[3 * i] + 1.8 * Math.cos(l[3 * i + 2]), 8.2 + surface(l[3 * i], l[3 * i + 1]), -l[3 * i + 1] - 1.8 * Math.sin(l[3 * i + 2])], 3 * i);
    this.halos = this.#points(p, 6.5, new THREE.Color(0xffb066));
  }

  #points(position, size, color) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(position, 3));
    const m = new THREE.PointsMaterial({ map: this.halo ??= glow(0, 0.07), size, sizeAttenuation: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    if (color) m.color = color; else { g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(position.length), 3)); m.vertexColors = true; }
    const o = new THREE.Points(g, m);
    o.frustumCulled = false; o.renderOrder = 5;
    this.scene.add(o);
    return o;
  }

  #signals(models, city) {
    const heads = city.signals, y = new THREE.Vector3(0, 1, 0);
    const at = (s) => { const low = s.kind === "ped" ? 0.8 : 1; return new THREE.Matrix4().compose(new THREE.Vector3(s.x, 0.1 + ground(s.x, s.y), -s.y), new THREE.Quaternion().setFromAxisAngle(y, s.h), new THREE.Vector3(low, low, low)); };
    const arms = heads.filter((s) => s.kind === "arm"), low = heads.filter((s) => s.kind !== "arm"), reach = (s) => Math.hypot(s.hx - s.x, s.hy - s.y);
    this.#static(models.signal, low.map(at), "signal");
    this.#static(models.signal.filter(({ m }) => m.name !== "pole"), arms.map((s) => new THREE.Matrix4().makeRotationY(s.h).setPosition(s.hx, ARM_M - 3.0 + ground(s.x, s.y), -s.hy)), "signal");
    // the arched arm: a mast at the kerb that bends over the lanes
    const steel = lampLit(new THREE.MeshStandardMaterial({ color: 0x59605f, roughness: 0.5, metalness: 0.3 }), "mast");
    for (const s of arms) {
      const n = reach(s), way = new THREE.Vector3((s.hx - s.x) / n, 0, -(s.hy - s.y) / n), v = (d, y) => new THREE.Vector3(s.x, y + ground(s.x, s.y), -s.y).addScaledVector(way, d);
      const curve = new THREE.CatmullRomCurve3([v(0, 0.1), v(0, 3.4), v(0.03, 5.1), v(Math.min(0.55, n * 0.2), 6.0), v(Math.min(1.6, n * 0.5), 6.35), v(n, 6.42)], false, "centripetal");
      const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 26, 0.075, 8), steel);
      mesh.castShadow = mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
      this.scene.add(mesh);
    }
    this.bulb = []; // [head, what it shows, x, y, z]
    heads.forEach((s, i) => {
      const m = s.kind === "arm" ? new THREE.Matrix4().makeRotationY(s.h).setPosition(s.hx, ARM_M - 3.0 + ground(s.x, s.y), -s.hy) : at(s), spots = s.kind === "ped" ? [["r", 3.35], ["g", 2.65]] : [["r", 3.35], ["y", 3.0], ["g", 2.65]];
      for (const [what, z] of spots) this.bulb.push([i, what, new THREE.Vector3(0.245, z, 0).applyMatrix4(m), s.h]);
    });
    const disc = new THREE.CircleGeometry(0.125, 18).rotateY(Math.PI / 2);
    this.lights = new THREE.InstancedMesh(disc, new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }), this.bulb.length);
    const p = new Float32Array(this.bulb.length * 3), m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
    this.bulb.forEach(([, , v, h], i) => { this.lights.setMatrixAt(i, m.compose(v, q.setFromAxisAngle(y, h), one)); p.set([v.x + 0.25 * Math.cos(h), v.y, v.z - 0.25 * Math.sin(h)], 3 * i); this.lights.setColorAt(i, new THREE.Color(0)); });
    this.lights.frustumCulled = false;
    this.scene.add(this.lights);
    this.shine = this.#points(p, 5);
  }

  // The rear axle goes from one second to the next in the direction of the wheels (cubic Hermite,
  // the speeds are harmonic means, so that nothing overshoots where a car stops).
  #roll(d, o0, o, o2, o3, f, back) {
    const p = this.pose, c0 = Math.cos(d.h[o]), s0 = Math.sin(d.h[o]), c1 = Math.cos(d.h[o2]), s1 = Math.sin(d.h[o2]);
    const x0 = d.x[o] - back * c0, y0 = d.y[o] - back * s0, x1 = d.x[o2] - back * c1, y1 = d.y[o2] - back * s1;
    const way = (i, j) => Math.hypot(d.x[j] - d.x[i], d.y[j] - d.y[i]), here = way(o, o2);
    const mean = (u) => (u + here > 0 ? (2 * u * here) / (u + here) : 0), v0 = o0 === o ? here : mean(way(o0, o)), v1 = o3 === o2 ? here : mean(way(o2, o3));
    const g = f * f, h = g * f, a = 2 * h - 3 * g + 1, b = h - 2 * g + f, c = h - g;
    p.x = a * x0 + b * v0 * c0 + (1 - a) * x1 + c * v1 * c1; p.y = a * y0 + b * v0 * s0 + (1 - a) * y1 + c * v1 * s1;
  }

  pose_(d, a, t) { // Catmull-Rom between whole seconds; standing things stay put
    const k = Math.min(a.count - 1, Math.max(0, t - a.start)), i = Math.floor(k), f = k - i, o = a.first + i, last = a.first + a.count - 1;
    const o0 = Math.max(a.first, o - 1), o2 = Math.min(last, o + 1), o3 = Math.min(last, o + 2), p = this.pose;
    const dx = d.x[o2] - d.x[o], dy = d.y[o2] - d.y[o], step = Math.hypot(dx, dy);
    const back = BACK[a.kind];
    if (step < 0.06) { p.x = d.x[o] + dx * f; p.y = d.y[o] + dy * f; } else if (back) this.#roll(d, o0, o, o2, o3, f, back); else {
      const cr = (a0, a1, a2, a3) => a1 + 0.5 * f * (a2 - a0 + f * (2 * a0 - 5 * a1 + 4 * a2 - a3 + f * (3 * (a1 - a2) + a3 - a0)));
      p.x = cr(d.x[o0], d.x[o], d.x[o2], d.x[o3]); p.y = cr(d.y[o0], d.y[o], d.y[o2], d.y[o3]);
    }
    let turn = d.h[o2] - d.h[o];
    if (step > 9) turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    p.h = d.h[o] + turn * f; p.speed = step;
    if (back && step >= 0.06) { p.x += back * Math.cos(p.h); p.y += back * Math.sin(p.h); }
    p.slowing = step < 0.3 || Math.hypot(d.x[o] - d.x[o0], d.y[o] - d.y[o0]) > step + 0.6;
    return p;
  }

  // every tram is a pair of Tatra T3 [illustration, low-floor 15T run here too]; the recording
  // holds three stiff parts of 31 m, two cars are laid along the same line
  #train(d, a, t) { // where the two cars stand
    const third = 31 / 6, line = [];
    let slowing = false;
    for (let k = 0; k < 3; k++) {
      const p = this.pose_(d, d.agents[a.id + k], t), c = Math.cos(p.h), n = Math.sin(p.h);
      if (!k) { line.push([p.x + third * c, p.y + third * n]); slowing = p.slowing; }
      line.push(k < 2 ? [p.x - third * c, p.y - third * n] : [p.x + third * c, p.y + third * n]);
    }
    const at = (x) => { const k = Math.min(2, Math.floor(x / (2 * third))), f = x / (2 * third) - k; return [line[k][0] + (line[k + 1][0] - line[k][0]) * f, line[k][1] + (line[k + 1][1] - line[k][1]) * f]; };
    const cars = [0, 1].map((k) => {
      const middle = 0.8 + T3.length / 2 + k * (T3.length + T3.gap), [x0, y0] = at(middle - 3.2), [x1, y1] = at(middle + 3.2);
      return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, h: Math.atan2(y0 - y1, x0 - x1) };
    });
    return { cars, slowing };
  }

  #line(d, a) { // which of the lines that stop here, it goes to the right side of the city
    const end = a.first + a.count - 1, east = a.count > 1 && Math.abs(d.x[end] - d.x[a.first]) > 2 ? d.x[end] > d.x[a.first] : Math.cos(d.h[a.first]) > 0;
    return lineOf(east, hash(a.id + 0.77));
  }

  /** what the driver of a tram sees on the desk, and where its first car stands */
  desk(d, a, t, place) {
    const { x, y, h } = this.#train(d, a, t).cars[0], p = this.pose_(d, a, t);
    place.compose(new THREE.Vector3(x, surface(x, y), -y), lean(new THREE.Quaternion(), x, y, h), new THREE.Vector3(1, 1, 1));
    return { speed: p.speed, braking: p.slowing, line: lineName(this.#line(d, a)) };
  }

  /** a seat in the first car: `along` its axis, `side` to the right, `up` from the rails */
  seat(d, a, t, along, side, up) {
    const { x, y, h } = this.#train(d, a, t).cars[0], c = Math.cos(h), n = Math.sin(h), X = x + along * c + side * n, Y = y + along * n - side * c;
    return { x: X, y: Y, z: surface(x, y) + along * slope(x, y, h) + up, h, lean: slope(x, y, h) };
  }

  #tram(d, a, t, beams, unders, night, ridden) {
    const { m, q, v, s } = this, { cars, slowing } = this.#train(d, a, t);
    const edge = Math.min(1, (t - a.start) / 0.6 + (a.start === 0 ? 1 : 0), (a.start + a.count - 1 - t) / 0.6 + (a.start + a.count >= d.seconds ? 1 : 0));
    for (let k = 0; k < 2; k++) {
      const { x, y, h } = cars[k];
      const far = this.eye && (x - this.eye.x) ** 2 + (y + this.eye.z) ** 2 + this.eye.y ** 2 > TRAM_NEAR * TRAM_NEAR, fleet = this.fleet[far ? "t3 far" : "t3"];
      if (fleet.n >= fleet.capacity) break;
      const i = fleet.n++;
      if (!far) this.wires.push([a.id * 2 + k, x + 3.1 * Math.cos(h), 5.45 + surface(x, y), -y - 3.1 * Math.sin(h)]);
      m.compose(v.set(x, surface(x, y), -y), lean(q, x, y, h), s.setScalar(Math.max(0.01, edge))).toArray(fleet.matrix.array, i * 16);
      fleet.car.array.set([slowing ? 1 : 0, hash(a.id + 0.9 + k * 0.37) + (ridden && !k ? 10 : 0), this.#line(d, a) + 50 * k], i * 3);
      m.compose(v.set(x, 0.05 + surface(x, y), -y), q, s.set((T3.length + 0.8) * edge, 1, (T3.width + 0.9) * edge)).toArray(this.under.instanceMatrix.array, 16 * unders++);
      if (night > 0.05 && !k) m.compose(v.set(x + 7 * Math.cos(h), 0.06 + surface(x + 7 * Math.cos(h), y + 7 * Math.sin(h)), -y - 7 * Math.sin(h)), q, s.set(17, 1, 8.5)).toArray(this.beams.instanceMatrix.array, 16 * beams++);
    }
    return [beams, unders];
  }

  update(d, t, hour, hidden, ridden) { // `ridden`: the tram without a driver, the camera sits there; `hidden`: whose eyes the camera has
    const me = hidden === undefined ? null : d.agents[hidden], eyes = me && { ...this.pose_(d, me, t) };
    const night = shared.night.value, { m, q, v, s, up, c } = this;
    for (const f of Object.values(this.fleet)) f.n = 0;
    let beams = 0, unders = 0, blues = 0; this.wires.length = 0;
    for (const b of shared.beacons.value) b.w = 0;
    for (const a of d.agents) {
      if (t < a.start || t > a.start + a.count - 1 || a.id === hidden) continue;
      if (a.kind.startsWith("tram_")) { if (a.kind === "tram_front") { [beams, unders] = this.#tram(d, a, t, beams, unders, night, a.id === ridden); } continue; }
      const name = MODEL_OF[a.kind] ?? CARS[Math.floor(hash(a.id) * CARS.length)], ped = name === "person", p = this.pose_(d, a, t);
      const far = this.eye && BODIES.has(name) && (p.x - this.eye.x) ** 2 + (p.y + this.eye.z) ** 2 + this.eye.y ** 2 > NEAR * NEAR, f = this.fleet[far ? `${name} far` : name];
      if (f.n >= f.capacity) continue;
      if (eyes && ped && Math.hypot(p.x - eyes.x, p.y - eyes.y) < 1.3) continue; // nobody walks through the camera
      const i = f.n++;
      // things at the edge of the map grow in and out instead of popping
      const edge = Math.min(1, (t - a.start) / 0.6 + (a.start === 0 ? 1 : 0), (a.start + a.count - 1 - t) / 0.6 + (a.start + a.count >= d.seconds ? 1 : 0));
      if (ped) { const tall = 0.90 + 0.17 * hash(a.id + 0.3), stout = tall * (0.90 + 0.24 * hash(a.id + 0.47)); s.set(stout, tall, stout).multiplyScalar(Math.max(0.01, edge)); }
      else s.setScalar(Math.max(0.01, edge));
      const level = surface(p.x, p.y);
      m.compose(v.set(p.x, (ped ? 0.08 : 0.0) + level, -p.y), ped ? q.setFromAxisAngle(up, p.h) : lean(q, p.x, p.y, p.h), s).toArray(f.matrix.array, i * 16);
      const palette = ped ? COATS : name === "truck" ? LORRIES : PAINT;
      if (f.paint.length) {
        c.set(name === "van" && hash(a.id) < 0.6 ? 0xeeeeea : palette[Math.floor(hash(a.id + 0.7) * palette.length)]);
        for (const mesh of f.paint) c.toArray(mesh.instanceColor.array, i * 3);
      }
      if (ped) {
        const k = Math.min(a.count - 1, Math.max(0, t - a.start)), at = a.first + Math.floor(k), to = Math.min(a.first + a.count - 1, at + 1), part = k - Math.floor(k);
        f.walk.array[2 * i] = d.step[at] + (d.step[to] - d.step[at]) * part;
        f.walk.array[2 * i + 1] = Math.min(1.25, p.speed / 1.25) * (0.46 + 0.14 * hash(a.id + 0.81));
      }
      if (f.car) f.car.array.set(ped ? [hash(a.id + 0.11), hash(a.id + 0.23), hash(a.id + 0.37)] : [p.slowing ? 1 : 0, hash(a.id + 0.9), name === "truck" ? hash(a.id + 0.55) : 0], i * 3);
      if ((name === "ambulance" || name === "police") && blues < 8) {
        const beat = (shared.time.value * 1.15 + hash(a.id + 0.9)) % 1, on = !CALM && (beat % 0.5 < 0.09 || (beat % 0.5 > 0.16 && beat % 0.5 < 0.25));
        m.compose(v.set(p.x, 0.07 + level, -p.y), q, s.set(1, 1, 1).multiplyScalar(on ? 26 : 0.01)).toArray(this.blue.instanceMatrix.array, 16 * blues);
        if (blues < 2) shared.beacons.value[blues].set(p.x, level + 2.7, -p.y, (on ? 1 : CALM ? 0.3 : 0) * (0.8 + 1.5 * night));
        blues++;
      }
      if (!ped && unders < 2200) {
        const [long, wide] = SIZE[name]; // sky does not reach under a car
        m.compose(v.set(p.x, 0.05 + level, -p.y), q, s.set((long + 1.1) * edge, 1, (wide + 1.0) * edge)).toArray(this.under.instanceMatrix.array, 16 * unders++);
      }
      for (const mesh of f.brake) c.setScalar(p.slowing ? 3.2 : 0.35 + 0.65 * night).toArray(mesh.instanceColor.array, i * 3);
      if (night > 0.05 && !ped && beams < 2200) {
        const front = a.kind === "bus" ? 6 : a.kind === "van" ? 3.4 : 2.2;
        m.compose(v.set(p.x + front * Math.cos(p.h), 0.06 + surface(p.x + front * Math.cos(p.h), p.y + front * Math.sin(p.h)), -p.y - front * Math.sin(p.h)), q, s.set(17, 1, 8.5)).toArray(this.beams.instanceMatrix.array, 16 * beams++);
      }
    }
    for (const f of Object.values(this.fleet)) {
      f.matrix.needsUpdate = true;
      if (f.walk) f.walk.needsUpdate = true;
      if (f.car) f.car.needsUpdate = true;
      for (const mesh of f.meshes) {
        mesh.count = f.n; mesh.visible = f.n > 0;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        const kind = mesh.material.userData.light;
        if (kind === "headlight") mesh.material.emissiveIntensity = 0.7 + 7 * night;
        else if (kind === "sign") mesh.material.emissiveIntensity = 1 + 1.5 * night;
        else if (kind === "taillight") { mesh.material.emissiveIntensity = 0.5 + 1.6 * night; }
      }
    }
    this.blue.count = blues; this.blue.instanceMatrix.needsUpdate = true; this.blue.material.opacity = 0.10 + 0.55 * night;
    this.under.count = unders; this.under.instanceMatrix.needsUpdate = true;
    this.beams.count = beams; this.beams.instanceMatrix.needsUpdate = true;
    this.beams.material.opacity = 0.42 * night;
    this.bulbs.emissiveIntensity = 9 * night;
    this.halos.material.opacity = 0.30 * night * (1 + 0.8 * shared.rain.value); this.halos.visible = night > 0.02;
    this.#show(d, t, night);
  }

  state(d, j, t) {
    const list = d.signals[j] ?? []; // a junction without a recording stays dark
    let s = list[0]?.[1] ?? "";
    for (const [at, value] of list) { if (at > t) break; s = value; }
    return s;
  }

  #show(d, t, night) {
    const now = {}, c = this.c, color = this.shine.geometry.attributes.color;
    this.bulb.forEach(([i, what], k) => {
      const head = this.city.signals[i], link = (now[head.j] ??= this.state(d, head.j, t))[head.link] ?? (d.signals[head.j] ? "r" : "o"), x = link.toLowerCase();
      const on = what === "r" ? x === "r" || x === "u" : what === "y" ? x === "y" || x === "u" : x === "g";
      c.set(LAMP[what]).multiplyScalar(on ? 5 : 0.035);
      this.lights.setColorAt(k, c);
      c.set(LAMP[what]).multiplyScalar(on ? (0.10 + 0.32 * night) * (head.kind === "ped" ? 0.55 : 1) : 0).toArray(color.array, 3 * k);
    });
    this.lights.instanceColor.needsUpdate = true; color.needsUpdate = true;
  }

  // a tram and the side to film it from where nothing drives through the picture for `seconds`
  pickClear(d, t, { back, side }, seconds) {
    const large = d.agents.filter((a) => /^(tram_|bus|van|ambulance|police)/.test(a.kind)), end = Math.min(d.seconds - 1, t + seconds);
    let best = null, least = Infinity;
    for (const a of d.agents) {
      if (a.kind !== "tram_front" || a.start > t + 0.5 || a.start + a.count - 2 < end) continue;
      const own = new Set([a.id, a.id + 1, a.id + 2]), others = large.filter((b) => !own.has(b.id));
      const seen = [a.first + Math.floor(t - a.start), a.first + Math.floor(end - a.start)], way = Math.hypot(d.x[seen[1]] - d.x[seen[0]], d.y[seen[1]] - d.y[seen[0]]);
      for (const [i, s] of [side, side * 2, 0].entries()) {
        let blocked = 0;
        for (let q = t; q <= end; q += 1) {
          const { x, y, h } = this.pose_(d, a, q), c = Math.cos(h), n = Math.sin(h);
          const points = [1, 0.75, 0.5].map((f) => [x - f * (back * c - s * n), y - f * (back * n + s * c)]);
          if (others.some((b) => {
            if (q < b.start || q > b.start + b.count - 1) return false;
            const p = this.pose_(d, b, q), long = (b.kind.startsWith("tram_") ? 5.2 : b.kind === "bus" ? 6 : 3.4) + 1.5, u = Math.cos(p.h), v = Math.sin(p.h);
            return points.some(([X, Y]) => Math.abs((X - p.x) * u + (Y - p.y) * v) < long && Math.abs((Y - p.y) * u - (X - p.x) * v) < 2.1);
          })) blocked++;
        }
        const cost = blocked * 100 + i * 20 - Math.min(way, 150);
        if (cost < least) { least = cost; best = { agent: a, side: s, blocked }; }
      }
    }
    return best;
  }

  /** The tram to ride: close to `spot`, with a good part of its way ahead, running now or soon after. */
  nearestTram(d, t, spot) {
    let best = null, least = Infinity;
    for (const a of d.agents) {
      const from = Math.max(t, a.start), left = a.start + a.count - from;
      if (a.kind !== "tram_front" || left < 12) continue;
      const o = a.first + Math.floor(from - a.start), away = Math.hypot(d.x[o] - spot.x, -d.y[o] - spot.z);
      const cost = away + 6 * Math.max(0, 50 - left) + 20 * (from - t);
      if (cost < least) { least = cost; best = a; }
    }
    return best;
  }

  // the longest visible tram (or car) of the window, for the following camera
  pick(d, t, kind = "tram_front") {
    let best = null, most = 0;
    for (const a of d.agents) {
      if (a.kind !== kind || a.start > t + 0.5) continue;
      const left = a.start + a.count - t;
      if (left <= 3) continue;
      const o = a.first + Math.max(0, Math.floor(t - a.start)), e = a.first + a.count - 1;
      const way = Math.hypot(d.x[e] - d.x[o], d.y[e] - d.y[o]) + Math.min(left, 60);
      if (way > most) { most = way; best = a; }
    }
    return best ?? (kind === "tram_front" ? this.pick(d, t, "car") : null);
  }
}
