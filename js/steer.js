// Moving over the map with a mouse, fingers and keys. The map is held by the place under the cursor:
// one finger or the left button moves it, two fingers zoom, turn and tilt, the right button turns.
// In a tram or as a walker the same gestures look around instead.
import * as THREE from "three";

const { clamp, degToRad } = THREE.MathUtils;
const LOW = degToRad(3), HIGH = degToRad(88), NEAR = 7, TAP_MS = 320, TAP_PX = 26;

export class Steer {
  /** `level(x, z)`: height of the ground; `room`: [west, south, east, north] of the map;
      `take()`: called when a gesture wants to leave the film */
  constructor(camera, canvas, { level, room, farthest = 1100, take }) {
    Object.assign(this, { camera, canvas, level, room, farthest, take });
    this.mode = "off"; // "free", "look" or "off"
    this.target = new THREE.Vector3(); this.goal = { target: new THREE.Vector3(), az: 0, el: 0.6, dist: 200 };
    this.now = { target: new THREE.Vector3(), az: 0, el: 0.6, dist: 200 };
    this.gaze = { yaw: 0, pitch: 0, zoom: 1 }; this.calm = { yaw: 0, pitch: 0, zoom: 1 };
    this.fingers = new Map(); this.keys = new Set(); this.speed = new THREE.Vector3(); this.rate = 16;
    this.a = new THREE.Vector3(); this.b = new THREE.Vector3(); this.c = new THREE.Vector3();
    this.held = new THREE.Vector3(); this.gesture = null; this.tapped = { at: 0, x: 0, y: 0 };
    const on = (n, f) => canvas.addEventListener(n, f.bind(this), { passive: false });
    on("pointerdown", this.#down); on("pointermove", this.#move); on("pointerup", this.#up); on("pointercancel", this.#up);
    on("wheel", this.#wheel); on("contextmenu", (e) => e.preventDefault());
    canvas.addEventListener("gesturestart", (e) => e.preventDefault()); // Safari would zoom the page
    addEventListener("keydown", (e) => this.#key(e, true)); addEventListener("keyup", (e) => this.#key(e, false));
    addEventListener("blur", () => this.keys.clear());
  }

  // ------------------------------------------------------------ where the camera is

  /** start from where the camera stands, looking at `target` */
  from(target) {
    const o = this.a.copy(this.camera.position).sub(target), dist = Math.max(NEAR, o.length());
    for (const g of [this.goal, this.now]) { g.target.copy(target); g.dist = dist; g.az = Math.atan2(o.x, o.z); g.el = clamp(Math.asin(clamp(o.y / dist, -1, 1)), LOW, HIGH); }
    this.speed.set(0, 0, 0); this.target.copy(target);
  }

  /** glide to a place; what is left out stays as it is */
  fly({ target, az, el, dist }) {
    const g = this.goal;
    if (target) g.target.copy(target);
    if (az !== undefined) g.az = this.now.az + Math.atan2(Math.sin(az - this.now.az), Math.cos(az - this.now.az));
    if (el !== undefined) g.el = clamp(el, LOW, HIGH);
    if (dist !== undefined) g.dist = clamp(dist, NEAR, this.farthest);
    this.rate = 4; this.speed.set(0, 0, 0);
  }

  zoom(factor) { this.fly({ dist: this.goal.dist * factor }); }

  #offset(g, out) { return out.set(Math.sin(g.az) * Math.cos(g.el), Math.sin(g.el), Math.cos(g.az) * Math.cos(g.el)).multiplyScalar(g.dist); }

  /** the place on the ground under a point of the screen, for the goal the camera glides to */
  #ground(x, y, out) {
    const g = this.goal, r = this.canvas.getBoundingClientRect(), t = Math.tan(degToRad(this.camera.fov / 2));
    const u = ((x - r.left) / r.width * 2 - 1) * t * this.camera.aspect, v = (1 - (y - r.top) / r.height * 2) * t;
    const s = Math.sin(g.az), c = Math.cos(g.az), se = Math.sin(g.el), ce = Math.cos(g.el);
    const dir = this.b.set(-s * ce + u * c - v * s * se, -se + v * ce, -c * ce - u * s - v * c * se);
    const high = se * g.dist, most = Math.max(80, 3.5 * g.dist), flat = Math.hypot(dir.x, dir.z);
    let k = dir.y < -1e-3 ? high / -dir.y : Infinity;
    if (k * flat > most) k = most / flat; // near the horizon the map would run away
    this.#offset(g, out).add(g.target).addScaledVector(dir, k); out.y = g.target.y;
    return out;
  }

  #keep() { // the place that was held stays under the finger
    const g = this.goal, [w, s, e, n] = this.room;
    g.target.x = clamp(g.target.x, w, e); g.target.z = clamp(g.target.z, -n, -s);
    g.dist = clamp(g.dist, NEAR, this.farthest); g.el = clamp(g.el, LOW, HIGH);
  }

  #pull(x, y) { this.#ground(x, y, this.c); this.goal.target.add(this.a.copy(this.held).sub(this.c).setY(0)); this.#keep(); }

  update(dt) {
    const g = this.goal, n = this.now, k = 1 - Math.exp(-dt * this.rate);
    this.#walkKeys(dt);
    if (this.mode === "look") {
      const s = 1 - Math.exp(-dt * 14);
      for (const q of ["yaw", "pitch", "zoom"]) this.calm[q] += (this.gaze[q] - this.calm[q]) * s;
      return;
    }
    if (!this.fingers.size && this.speed.lengthSq() > 1e-4) { g.target.addScaledVector(this.speed, dt); this.speed.multiplyScalar(Math.exp(-dt * 6)); this.#keep(); }
    if (!this.fingers.size) g.target.y += (this.level(g.target.x, g.target.z) + 1 - g.target.y) * (1 - Math.exp(-dt * 5)); // follows the hills
    n.target.lerp(g.target, k); n.az += (g.az - n.az) * k; n.el += (g.el - n.el) * k; n.dist *= (g.dist / n.dist) ** k;
    if (this.rate < 16) this.rate = Math.min(16, this.rate + dt * 6);
    this.camera.position.copy(n.target).add(this.#offset(n, this.a));
    this.camera.position.y = Math.max(this.camera.position.y, this.level(this.camera.position.x, this.camera.position.z) + 1.4);
    this.camera.lookAt(n.target); this.target.copy(n.target);
  }

  // ------------------------------------------------------------ gestures

  #ready() { if (this.mode === "off") this.take(); return this.mode !== "off"; }

  #down(e) {
    if (!this.#ready()) return;
    this.canvas.focus?.({ preventScroll: true });
    try { this.canvas.setPointerCapture(e.pointerId); } catch { /* the finger has already left */ }
    this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.speed.set(0, 0, 0); this.rate = 16;
    if (this.fingers.size === 1) this.first = { x: e.clientX, y: e.clientY, at: e.timeStamp, moved: 0 };
    this.#begin(e);
  }

  #begin(e) { // a new gesture whenever a finger comes or goes
    const p = [...this.fingers.values()];
    if (!p.length) { this.gesture = null; return; }
    if (p.length === 1) {
      const turn = e.pointerType === "mouse" && (e.button === 2 || e.button === 1 || e.ctrlKey || e.shiftKey || (e.buttons & 6));
      this.gesture = { kind: this.mode === "look" ? "look" : turn ? "turn" : "move", x: p[0].x, y: p[0].y, at: e.timeStamp };
      this.canvas.style.cursor = "grabbing";
    } else {
      const [q, r] = p;
      this.gesture = { kind: "two", x: (q.x + r.x) / 2, y: (q.y + r.y) / 2, size: Math.hypot(r.x - q.x, r.y - q.y), angle: Math.atan2(r.y - q.y, r.x - q.x), twist: 0, q: { ...q }, r: { ...r } };
      this.first.moved = 99; // two fingers are never a tap
    }
    if (this.mode === "free") this.#ground(this.gesture.x, this.gesture.y, this.held);
  }

  #move(e) {
    const f = this.fingers.get(e.pointerId), s = this.gesture, g = this.goal;
    if (!f || !s) return;
    f.x = e.clientX; f.y = e.clientY;
    if (s.kind === "two") { this.#two(s, g); return; }
    const dx = f.x - s.x, dy = f.y - s.y, dt = Math.max(1, e.timeStamp - s.at) / 1000;
    this.first.moved = Math.max(this.first.moved, Math.hypot(f.x - this.first.x, f.y - this.first.y));
    s.x = f.x; s.y = f.y; s.at = e.timeStamp;
    if (s.kind === "look") {
      const k = degToRad(this.camera.fov) / innerHeight;
      this.gaze.yaw += dx * k; this.gaze.pitch = clamp(this.gaze.pitch + dy * k, -1.1, 1.1);
    } else if (s.kind === "turn") { g.az -= dx * 0.0052; g.el = clamp(g.el + dy * 0.0042, LOW, HIGH); } else {
      const { x, z } = g.target;
      this.#pull(f.x, f.y);
      this.speed.lerp(this.a.set(g.target.x - x, 0, g.target.z - z).divideScalar(dt), 0.35).clampLength(0, 3 * g.dist);
    }
  }

  #two(s, g) {
    const [q, r] = [...this.fingers.values()], x = (q.x + r.x) / 2, y = (q.y + r.y) / 2, size = Math.max(20, Math.hypot(r.x - q.x, r.y - q.y)), angle = Math.atan2(r.y - q.y, r.x - q.x);
    if (this.mode === "look") { this.gaze.zoom = clamp(this.gaze.zoom * s.size / size, 0.45, 1.35); s.size = size; return; }
    if (!s.way) { // both fingers up or down: tilt; anything else: zoom, turn and move
      const a = q.y - s.q.y, b = r.y - s.r.y, wide = Math.abs(size - s.size);
      const m = Math.hypot(q.x - s.q.x, a), n = Math.hypot(r.x - s.r.x, b); // fingers report one after another
      if (Math.max(m, n) < 9 || (Math.min(m, n) < 4 && Math.max(m, n) < 24)) return;
      s.way = a * b > 0 && Math.min(Math.abs(a), Math.abs(b)) > 3 && wide < 0.6 * Math.abs(a + b) / 2 && Math.abs(x - s.x) < Math.abs(a + b) / 2 ? "tilt" : "map";
    }
    if (s.way === "tilt") g.el = clamp(g.el + (s.y - y) * -0.0065, LOW, HIGH);
    else {
      let d = angle - s.angle; d = Math.atan2(Math.sin(d), Math.cos(d)); s.twist += d;
      g.dist = clamp(g.dist * s.size / size, NEAR, this.farthest);
      if (Math.abs(s.twist) > 0.14) { if (!s.free) s.free = true; else g.az += d; } // a pinch alone does not turn the map
      this.#pull(x, y);
    }
    Object.assign(s, { x, y, size, angle });
  }

  #up(e) {
    if (!this.fingers.delete(e.pointerId)) return;
    const single = !this.fingers.size, stale = this.gesture && e.timeStamp - this.gesture.at > 70;
    if (single && (stale || this.gesture?.kind !== "move")) this.speed.set(0, 0, 0);
    if (single && e.type === "pointerup" && this.first.moved < 8 && e.timeStamp - this.first.at < TAP_MS) this.#tap(e);
    this.#begin(e);
    if (single) this.canvas.style.cursor = "";
  }

  #tap(e) { // the second one flies closer
    const t = this.tapped, twice = e.timeStamp - t.at < TAP_MS + 60 && Math.hypot(e.clientX - t.x, e.clientY - t.y) < TAP_PX;
    this.tapped = { at: twice ? 0 : e.timeStamp, x: e.clientX, y: e.clientY };
    if (!twice || e.button > 0) return;
    if (this.mode === "look") { this.gaze.yaw = this.gaze.pitch = 0; this.gaze.zoom = 1; return; }
    this.#ground(e.clientX, e.clientY, this.held);
    this.goal.dist = clamp(this.goal.dist * 0.45, NEAR, this.farthest); this.#pull(e.clientX, e.clientY); this.rate = 4;
  }

  #wheel(e) {
    e.preventDefault();
    if (!this.#ready()) return;
    const step = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1), factor = Math.exp(clamp(step, -240, 240) * (e.ctrlKey ? 0.010 : 0.0016));
    if (this.mode === "look") { this.gaze.zoom = clamp(this.gaze.zoom * factor, 0.45, 1.35); return; }
    this.#ground(e.clientX, e.clientY, this.held);
    this.goal.dist = clamp(this.goal.dist * factor, NEAR, this.farthest);
    if (this.fingers.size) return;
    this.#pull(e.clientX, e.clientY); this.speed.set(0, 0, 0); this.rate = Math.min(this.rate, 9);
  }

  // ------------------------------------------------------------ keys

  #key(e, down) {
    const known = { KeyW: "up", ArrowUp: "up", KeyS: "down", ArrowDown: "down", KeyA: "left", ArrowLeft: "left", KeyD: "right", ArrowRight: "right", KeyQ: "ccw", KeyE: "cw", KeyR: "rise", KeyF: "sink", NumpadAdd: "in", Equal: "in", NumpadSubtract: "out", Minus: "out", KeyN: "north" }[e.code];
    if (!known) return;
    if (!down) { this.keys.delete(known); return; }
    if (e.ctrlKey || e.metaKey || e.altKey || document.body.classList.contains("intro") || e.target.closest?.("dialog, select, input, [role=slider], [role=dialog], #wipe") || document.querySelector("dialog[open]")) return;
    if (!this.#ready()) return;
    e.preventDefault();
    if (known === "north") { this.fly({ az: 0 }); return; }
    this.keys.add(known);
    if (!e.repeat) this.#walkKeys(0.1); // a short tap is a step, however fast the finger was
  }

  #walkKeys(dt) {
    const k = this.keys, g = this.goal;
    if (!k.size) return;
    const pair = (a, b) => Number(k.has(a)) - Number(k.has(b)), x = pair("right", "left"), y = pair("up", "down");
    if (this.mode === "look") { this.gaze.yaw -= (x + pair("cw", "ccw")) * dt * 1.2; this.gaze.pitch = clamp(this.gaze.pitch + (y + pair("rise", "sink")) * dt * 0.8, -1.1, 1.1); this.gaze.zoom = clamp(this.gaze.zoom * Math.exp(pair("out", "in") * dt), 0.45, 1.35); return; }
    const s = Math.sin(g.az), c = Math.cos(g.az), v = 0.85 * Math.max(20, g.dist) * dt;
    g.target.x += (x * c - y * s) * v; g.target.z += (-x * s - y * c) * v;
    g.az += pair("cw", "ccw") * dt * 1.3; g.el += pair("rise", "sink") * dt * 0.8; g.dist *= Math.exp(pair("out", "in") * dt * 1.4);
    this.speed.set(0, 0, 0); this.#keep();
  }
}
