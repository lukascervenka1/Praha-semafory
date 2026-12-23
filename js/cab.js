// The desk of a T3 driver, drawn only for who sits there. The speed, the brake, the line and the
// clock are those of the ridden tram; the current is told from how it speeds up. The rest is scenery.
// Metres of the first car: x ahead, y up from the rails, z to the right, as in tram.js.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const MIDDLE = -0.17, WIDE = 0.62; // in front of the driver
const FOOT = [6.47, 1.855], TOP = [6.665, 2.04]; // lower and upper edge of the sloping face
const SLOPE = Math.atan2(TOP[1] - FOOT[1], TOP[0] - FOOT[0]), TALL = Math.hypot(TOP[0] - FOOT[0], TOP[1] - FOOT[1]);
const FONT = "Bahnschrift, 'Roboto Condensed', Arial, sans-serif", MOST = 80, W = 1536, H = Math.round(W * TALL / WIDE);
// dials on the face: middle and radius in metres, from the middle of the face and from its foot
const SPEED = { at: [0, 0.165], r: 0.078, from: 220, span: 260 }, CURRENT = { at: [-0.186, 0.160], r: 0.058, from: 200, span: 220 }, SCREEN = { at: [0.190, 0.160], size: [0.172, 0.098] };

const paint = (g, color) => { const flat = g.index ? g.toNonIndexed() : g, c = new THREE.Color(color), n = flat.attributes.position.count, a = new Float32Array(3 * n); for (let i = 0; i < n; i++) c.toArray(a, 3 * i); flat.setAttribute("color", new THREE.BufferAttribute(a, 3)); flat.deleteAttribute("uv"); return flat; };

/** a sheet or a body given by its outline seen from the side, `z0`..`z1` wide */
function profile(points, z0, z1, color) {
  const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  return paint(new THREE.ExtrudeGeometry(s, { depth: z1 - z0, bevelEnabled: false }).translate(0, 0, z0), color);
}

/** from the plane of the face (right, up, out of it) to the car */
const FACE = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(Math.cos(SLOPE), Math.sin(SLOPE), 0), new THREE.Vector3(-Math.sin(SLOPE), Math.cos(SLOPE), 0)).setPosition(FOOT[0], FOOT[1], MIDDLE);
const onFace = (g) => g.applyMatrix4(FACE);

function dial(g, d, name, unit, most, step, small, red) { // painted once, the needles are bodies
  const x = (d.at[0] / WIDE + 0.5) * W, y = H - (d.at[1] / TALL) * H, r = (d.r / WIDE) * W;
  const ring = g.createLinearGradient(x, y - r, x, y + r); ring.addColorStop(0, "#c9ccce"); ring.addColorStop(1, "#53575a");
  g.fillStyle = ring; g.beginPath(); g.arc(x, y, r * 1.07, 0, 7); g.fill();
  g.fillStyle = "#0b0c0d"; g.beginPath(); g.arc(x, y, r * 0.98, 0, 7); g.fill();
  const at = (v) => ((d.from - (v / most) * d.span) * Math.PI) / 180;
  if (red !== undefined) { g.strokeStyle = "#c8281e"; g.lineWidth = r * 0.05; g.beginPath(); g.arc(x, y, r * 0.90, -at(red), -at(most)); g.stroke(); }
  g.strokeStyle = g.fillStyle = "#eef0ea"; g.textAlign = "center"; g.textBaseline = "middle";
  for (let v = 0; v <= most + 1e-6; v += small) {
    const big = Math.abs(v / step - Math.round(v / step)) < 1e-6, a = at(v), c = Math.cos(a), s = -Math.sin(a);
    g.lineWidth = r * (big ? 0.035 : 0.016); g.beginPath(); g.moveTo(x + c * r * 0.90, y + s * r * 0.90); g.lineTo(x + c * r * (big ? 0.76 : 0.82), y + s * r * (big ? 0.76 : 0.82)); g.stroke();
    if (big) { g.font = `600 ${r * 0.21}px ${FONT}`; g.fillText(String(Math.round(unit === "A" ? (v - most / 2) : v)), x + c * r * 0.58, y + s * r * 0.58); }
  }
  g.font = `600 ${r * 0.155}px ${FONT}`; g.fillText(name, x, y + r * 0.62); g.fillStyle = "#9da3a6"; g.font = `500 ${r * 0.14}px ${FONT}`; g.fillText(unit, x, y + r * 0.80);
}

function face() {
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d");
  g.fillStyle = "#2b2f31"; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? "255,255,255" : "0,0,0"},${0.035 * Math.random()})`; g.fillRect(Math.random() * W, Math.random() * H, 2, 2); } // grained paint
  g.strokeStyle = "rgba(255,255,255,.10)"; g.lineWidth = 3; g.strokeRect(14, 14, W - 28, H - 28);
  dial(g, SPEED, "RYCHLOST", "km/h", MOST, 10, 5, 60);
  dial(g, CURRENT, "PROUD", "A", 600, 100, 50);
  for (const [x, y] of [[40, 40], [W - 40, 40], [40, H - 40], [W - 40, H - 40]]) { g.fillStyle = "#8b9092"; g.beginPath(); g.arc(x, y, 11, 0, 7); g.fill(); g.strokeStyle = "#303335"; g.lineWidth = 3; g.beginPath(); g.moveTo(x - 7, y - 5); g.lineTo(x + 7, y + 5); g.stroke(); }
  g.fillStyle = "#cfd3d2"; g.font = `600 30px ${FONT}`; g.textAlign = "center"; g.textBaseline = "alphabetic";
  g.textAlign = "left"; g.textBaseline = "middle";
  LAMPS.forEach(({ text, at }) => g.fillText(text, ((at + 0.016) / WIDE + 0.5) * W, H * (1 - ROW / TALL)));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const ROW = 0.244; // height of the lamps on the face, above the small dial and the screen
const LAMPS = [
  { key: "power", text: "JÍZDA", at: -0.236, color: 0x35e06a }, { key: "brake", text: "BRZDA", at: -0.152, color: 0xff3a22 },
  { key: "stand", text: "STOJÍ", at: 0.118, color: 0xffb224 }, { key: "lights", text: "SVĚTLA", at: 0.200, color: 0x4aa3ff },
];

export class Cab {
  constructor(scene) {
    this.group = new THREE.Group(); this.group.visible = false; this.group.matrixAutoUpdate = false;
    const [fx, fy] = FOOT, [tx, ty] = TOP, dark = 0x34393c, grey = 0x4a5053, left = MIDDLE - WIDE / 2, right = MIDDLE + WIDE / 2, solid = [], lit = [];
    // the housing with a hood over the dials
    solid.push(profile([[fx - 0.03, fy - 0.09], [fx - 0.006, fy - 0.012], [tx + 0.004, ty - 0.010], [tx + 0.05, ty], [tx + 0.13, ty - 0.12], [tx + 0.12, fy - 0.09]], left - 0.012, right + 0.012, dark));
    solid.push(profile([[tx - 0.055, ty + 0.016], [tx + 0.055, ty + 0.012], [tx + 0.055, ty - 0.004], [tx - 0.010, ty - 0.004], [tx - 0.050, ty + 0.009]], left - 0.016, right + 0.016, 0x121415));
    // wings turned to the driver, with rows of switches
    const wing = (sign) => {
      const list = [], w = 0.36, m = new THREE.Matrix4().makeTranslation(fx, 0, sign > 0 ? right + 0.014 : left - 0.014).multiply(new THREE.Matrix4().makeRotationY(sign * 0.52));
      const z = (v) => sign * v, a = Math.min(z(0), z(w)), b = Math.max(z(0), z(w));
      list.push(profile([[-0.03, fy - 0.09], [-0.012, fy - 0.004], [0.15, fy + 0.095], [0.21, fy + 0.095], [0.25, fy - 0.09]], a, b, grey));
      const slope = Math.atan2(0.099, 0.162), up = (along, h, zz) => [-0.012 + along * Math.cos(slope) - h * Math.sin(slope), fy - 0.004 + along * Math.sin(slope) + h * Math.cos(slope), z(zz)];
      const put = (g, along, h, zz) => { const [x, y, q] = up(along, h, zz); return g.rotateZ(slope).translate(x, y, q); };
      const caps = sign > 0 ? [0xd8d4c8, 0xd8d4c8, 0x2f8f4a, 0xd8d4c8, 0xc02a20, 0xe0a51c, 0xd8d4c8, 0xd8d4c8, 0x2b5fa8, 0xd8d4c8, 0xd8d4c8, 0xd8d4c8] : [0xc02a20, 0xd8d4c8, 0xd8d4c8, 0xe0a51c, 0xd8d4c8, 0x2f8f4a, 0xd8d4c8, 0xd8d4c8, 0xd8d4c8, 0x2b5fa8, 0xd8d4c8, 0xd8d4c8];
      caps.forEach((color, i) => {
        const zz = 0.055 + 0.052 * (i % 6), along = i < 6 ? 0.135 : 0.075, glow = [2, 5, 8].includes(i);
        list.push(paint(put(new THREE.BoxGeometry(0.034, 0.008, 0.036), along, 0.003, zz), 0x0c0d0e));
        const cap = put(new THREE.BoxGeometry(0.024, 0.014, 0.026), along, 0.011, zz);
        (glow ? lit : list).push(glow ? { g: paint(cap, color), m } : paint(cap, color));
      });
      return list.map((g) => g.applyMatrix4(m));
    };
    solid.push(...wing(1), ...wing(-1));
    const lamps = lit.map(({ g, m }) => g.applyMatrix4(m));
    // the lever of the direction with its red knob, a microphone on a bent neck
    solid.push(paint(new THREE.CylinderGeometry(0.022, 0.026, 0.02, 18).translate(6.40, 1.80, -0.60), 0x8d9295), paint(new THREE.CylinderGeometry(0.006, 0.006, 0.10, 10).rotateZ(0.35).translate(6.385, 1.85, -0.60), 0xb8bcbe), paint(new THREE.SphereGeometry(0.019, 16, 12).translate(6.367, 1.905, -0.60), 0xb01c14));
    const neck = new THREE.CatmullRomCurve3([[6.60, 1.90, 0.24], [6.60, 2.03, 0.235], [6.55, 2.11, 0.20], [6.47, 2.115, 0.15]].map((p) => new THREE.Vector3(...p)));
    solid.push(paint(new THREE.TubeGeometry(neck, 24, 0.0045, 8), 0x26292b), paint(new THREE.CapsuleGeometry(0.012, 0.030, 4, 12).rotateX(Math.PI / 2).rotateY(1.0).translate(6.455, 2.113, 0.142), 0x0e0f10));
    const body = new THREE.Mesh(mergeGeometries(solid), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, envMapIntensity: 0.7 })); body.receiveShadow = true;
    this.dim = new THREE.MeshBasicMaterial({ vertexColors: true });
    const caps = new THREE.Mesh(mergeGeometries(lamps), this.dim);
    const sheet = onFace(new THREE.PlaneGeometry(WIDE, TALL).translate(0, TALL / 2, 0.001));
    const map = face();
    this.sheet = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.45, envMapIntensity: 0.6 });
    this.group.add(body, caps, new THREE.Mesh(sheet, this.sheet));
    // needles turn round their dials
    this.needles = [SPEED, CURRENT].map((d, i) => {
      const pivot = new THREE.Group(), arm = new THREE.Mesh(mergeGeometries([new THREE.BoxGeometry(d.r * 1.02, d.r * 0.045, 0.002).translate(d.r * 0.33, 0, 0.005), new THREE.CylinderGeometry(d.r * 0.12, d.r * 0.12, 0.006, 20).rotateX(Math.PI / 2).translate(0, 0, 0.005)]), new THREE.MeshBasicMaterial({ color: i ? 0xe8ebe6 : 0xff7a1c }));
      const holder = new THREE.Group(); holder.matrixAutoUpdate = false; holder.matrix.copy(FACE).multiply(new THREE.Matrix4().makeTranslation(...d.at, 0));
      pivot.add(arm); holder.add(pivot); this.group.add(holder);
      return pivot;
    });
    this.lamps = LAMPS.map(({ key, at, color }) => {
      const m = new THREE.Mesh(onFace(new THREE.CylinderGeometry(0.0078, 0.0088, 0.007, 18).rotateX(Math.PI / 2).translate(at, ROW, 0.003)), new THREE.MeshBasicMaterial()); this.group.add(m);
      return { key, on: new THREE.Color(color), off: new THREE.Color(color).multiplyScalar(0.10), m };
    });
    // the computer on board
    this.canvas = document.createElement("canvas"); this.canvas.width = 512; this.canvas.height = Math.round(512 * SCREEN.size[1] / SCREEN.size[0]);
    this.picture = new THREE.CanvasTexture(this.canvas); this.picture.colorSpace = THREE.SRGBColorSpace; this.picture.anisotropy = 4;
    const [w, h] = SCREEN.size, frame = onFace(new THREE.BoxGeometry(w + 0.018, h + 0.018, 0.010).translate(...SCREEN.at, 0.004));
    this.glass = new THREE.MeshBasicMaterial({ map: this.picture });
    this.group.add(new THREE.Mesh(frame, new THREE.MeshStandardMaterial({ color: 0x0d0e0f, roughness: 0.4 })), new THREE.Mesh(onFace(new THREE.PlaneGeometry(w, h).translate(...SCREEN.at, 0.0102)), this.glass));
    this.group.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
    scene.add(this.group);
    this.speed = 0; this.push = 0; this.shown = "";
  }

  hide() { this.group.visible = false; this.fresh = true; }

  /** `place`: matrix of the car; `now`: {speed m/s, braking, line, clock}; `dt`: seconds of the tram */
  update(place, now, dt, night) {
    dt = THREE.MathUtils.clamp(dt, 0, 1);
    this.group.visible = true; this.group.matrix.copy(place); this.group.matrixWorldNeedsUpdate = true;
    const was = this.speed, k = this.fresh ? 1 : 1 - Math.exp(-dt * 4);
    this.speed += (now.speed - this.speed) * k;
    const gain = this.fresh || dt < 1e-3 ? 0 : (this.speed - was) / dt; this.fresh = false;
    this.push += (THREE.MathUtils.clamp(gain * 210 + (this.speed > 1 && gain > -0.15 ? 25 : 0), -290, 290) - this.push) * (1 - Math.exp(-dt * 3));
    const turn = (d, share) => ((d.from - THREE.MathUtils.clamp(share, 0, 1) * d.span) * Math.PI) / 180;
    this.needles[0].rotation.z = turn(SPEED, (this.speed * 3.6) / MOST); this.needles[1].rotation.z = turn(CURRENT, this.push / 600 + 0.5);
    const stand = this.speed < 0.3, on = { power: !stand && this.push > 40, brake: stand || now.braking || this.push < -60, stand, lights: night > 0.3 };
    for (const l of this.lamps) l.m.material.color.copy(on[l.key] ? l.on : l.off);
    this.sheet.emissiveIntensity = 0.42 * night; this.dim.color.setScalar(1 - 0.45 * night); this.glass.color.setScalar(1 - 0.25 * night);
    const text = `${now.line}|${now.clock}|${Math.round(this.speed * 3.6)}`;
    if (text !== this.shown) { this.shown = text; this.#write(now, Math.round(this.speed * 3.6)); }
  }

  #write({ line, clock }, kmh) {
    const { canvas: c } = this, g = c.getContext("2d"), [n, ...to] = line.split(" "), H_ = c.height;
    g.fillStyle = "#06140c"; g.fillRect(0, 0, 512, H_); g.textBaseline = "middle";
    g.fillStyle = "#0d2a19"; g.fillRect(0, 0, 512, 58);
    g.fillStyle = "#7dffa8"; g.font = `600 34px ${FONT}`; g.textAlign = "left"; g.fillText("LINKA", 18, 31); g.textAlign = "right"; g.fillText(clock, 494, 31);
    g.fillStyle = "#d4ffe0"; g.textAlign = "left"; g.font = `700 104px ${FONT}`; g.fillText(n, 18, 124); g.font = `600 42px ${FONT}`; g.fillText(to.join(" "), 150, 124, 346);
    g.strokeStyle = "#1f5a37"; g.lineWidth = 2; g.beginPath(); g.moveTo(16, 186); g.lineTo(496, 186); g.stroke();
    g.fillStyle = "#7dffa8"; g.font = `600 36px ${FONT}`; g.fillText("RYCHLOST", 18, H_ - 50); g.textAlign = "right"; g.fillStyle = "#d4ffe0"; g.font = `700 62px ${FONT}`; g.fillText(`${kmh} km/h`, 494, H_ - 50);
    this.picture.needsUpdate = true;
  }
}
