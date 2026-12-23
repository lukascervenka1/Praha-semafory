import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { Cab } from "./cab.js";
import { buildCity } from "./city.js";
import { ground, setTerrain, surface } from "./ground.js";
import { setGround } from "./crowd.js";
import { AREA, download, loadCity, loadWindow } from "./data.js";
import { LENGTH, RAINY, SHOTS, STARTS, SUBTITLES, TRAILS, place } from "./film.js";
import { Rain, Sparks, Trails, WetPass } from "./fx.js";
import { JunctionPanel } from "./junction.js";
import { OcclusionPass } from "./occlusion.js";
import { Results } from "./results.js";
import { Sky } from "./sky.js";
import { groundTexture, loadSurfaces, shared } from "./surfaces.js";
import { Drawer } from "./phone.js";
import { Timeline } from "./timeline.js";
import { buildChurch, buildMuseum } from "./museum.js";
import { Tour } from "./tour.js";
import { Steer } from "./steer.js";
import { Traffic, loadModels } from "./traffic.js";
import { crossings, pickWalker, standing, waitingAt } from "./walker.js";
import { CONTROLLERS, JUNCTIONS, clock, many, minutes, pad, shortly } from "./words.js";

const $ = (id) => document.getElementById(id);
const STREETS = { "náměstí I. P. Pavlova": "I. P. Pavlova" };
const HIDDEN = new Set(["V Tůních", "Ve Smečkách"]);

const canvas = $("scene");
const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: "high-performance", antialias: false });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const HAND = matchMedia("(pointer: coarse)").matches; // a phone: shorter rays, fewer drops, no soft corners
let ratio = Math.min(devicePixelRatio, HAND ? 1.5 : 1.75);
renderer.setPixelRatio(ratio);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 5000);
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) }));
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.3, 0.55, 1.0);
const occlusion = new OcclusionPass(camera);
occlusion.cheap = HAND;
composer.addPass(new RenderPass(scene, camera));
composer.addPass(occlusion);
const wet = new WetPass(camera, () => occlusion.depth, HAND ? 14 : 30);
if (HAND) wet.scale = 0.5;
composer.addPass(wet);
let rain, trails, sparks, cab;
composer.addPass(bloom);
composer.addPass(new OutputPass());

let steer = null; // the hand on the camera, once the city is known

const state = {
  playing: false, camera: "film", controller: "C1", compare: false, wipe: 0.5, names: true,
  film: 0, hour: 0, t: 8, speed: 8, data: {}, // data: controller -> the window now on stage
  event: null, // a scenario of results.json instead of an hour of the day
  rain: null, trails: null, // null: as the film wants it, otherwise as the visitor does
};
let city, traffic, sky, timeline, day, results, why, sheet, labels = [], corners = [];
const cache = new Map();
let days = "data/day"; // the folder with the recorded hours
let lookAtMonuments = null; // hides their small ornaments from afar

function windowOf(controller, hour, event = state.event) {
  const url = event ? `data/scenario/${event.name}-${controller}.bin.gz` : `${days}/${controller}-${pad(hour)}.bin.gz`;
  if (!cache.has(url)) cache.set(url, loadWindow(url).catch((e) => { cache.delete(url); throw e; }));
  return cache.get(url);
}
const available = () => Object.keys(CONTROLLERS).filter((c) => day.hours[c]);
// next to the plan: whatever was watched last; first max pressure, where the difference can be seen
const rivals = () => available().filter((c) => c !== "C1");
const shown = () => (state.compare ? ["C1", state.rival ?? rivals().at(-1)] : [state.controller]);

let view = 38; // the field of view of this camera before anybody zooms
function resize() {
  const w = innerWidth, h = innerHeight;
  if (!w || !h) return; // a tab opened in the background has no size yet
  camera.aspect = w / h;
  view = state.camera === "walk" || state.camera === "ride" ? (w < h ? 74 : 62) : w < h ? 58 : 38;
  camera.fov = view; camera.near = state.camera === "ride" ? 0.12 : 0.5; // the desk is an arm away
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(ratio); composer.setPixelRatio(ratio);
  renderer.setSize(w, h, false); composer.setSize(w, h);
}

// ------------------------------------------------------------ drawing

const inFilm = (hours) => state.camera === "film" && !state.event && !document.body.classList.contains("intro") && hours.has(state.hour);
const EFFECTS = { rain: RAINY, trails: TRAILS };
let shownHour = -1, told = "";
function tellEffects() { // the buttons say what can be seen, also when the film decides
  const now = Object.entries(EFFECTS).map(([id, hours]) => Boolean(state[id] ?? inFilm(hours)));
  if (told === String(now)) return;
  told = String(now);
  Object.keys(EFFECTS).forEach((id, i) => document.querySelector(`[data-effect=${id}]`).setAttribute("aria-pressed", String(now[i])));
}
function effects(dt) {
  const want = Number(state.rain ?? inFilm(RAINY)), r = shared.rain, cut = shownHour !== state.hour;
  shownHour = state.hour; tellEffects();
  r.value = cut ? want : r.value + THREE.MathUtils.clamp(want - r.value, -dt * 0.6, dt * 0.6); // it starts and stops slowly
  wet.enabled = rain.mesh.visible = r.value > 0.01;
  trails.update(state.data[shown()[0]], state.t, !state.compare && (state.trails ?? inFilm(TRAILS)), cut ? 1 : dt);
  sparks.update(state.camera === "ride" ? [] : traffic.wires, dt);
}

function draw() {
  const at = skyHour(), sides = shown();
  if (tick++ % every === 0) renderer.shadowMap.needsUpdate = true;
  if (!state.data[sides[0]]) return;
  traffic.look(camera); lookAtMonuments?.(camera);
  // from high up one sees through less haze, or the whole city would be grey
  const high = THREE.MathUtils.smoothstep(camera.position.y - here(), 60, 500);
  scene.fog.density = 0.00095 * (1 - 0.68 * THREE.MathUtils.smoothstep(camera.position.y - here(), 120, 600)) * (1 + (1.3 - 1.1 * high) * shared.rain.value);
  bloom.strength = 0.10 + 0.20 * shared.night.value;
  bloom.threshold = 2.2 - 1.2 * shared.night.value; // by day only the sun and its glints glow
  occlusion.contrast = 1.12 - 0.12 * shared.night.value;
  renderer.toneMappingExposure = sky.exposure;
  if (sides.length === 1) {
    traffic.update(state.data[sides[0]], state.t, at, state.camera === "walk" ? state.walker?.a.id : undefined, state.camera === "ride" ? state.follow?.id : undefined);
    composer.render();
    return;
  }
  const w = innerWidth, h = innerHeight, cut = Math.round(w * state.wipe);
  renderer.setScissorTest(true);
  for (const [i, c] of sides.entries()) {
    if (!state.data[c]) continue;
    renderer.setScissor(i ? cut : 0, 0, i ? w - cut : cut, h);
    traffic.update(state.data[c], state.t, at, state.camera === "walk" && i === 0 ? state.walker?.a.id : undefined, state.camera === "ride" && i === 0 ? state.follow?.id : undefined);
    composer.render();
  }
  renderer.setScissorTest(false);
}

// the old picture stays on top and fades, so a cut is a dissolve
function dissolve() {
  if (!canvas.width || !canvas.height) return; // nothing drawn yet in a background tab
  const o = $("dissolve");
  draw();
  o.width = canvas.width; o.height = canvas.height;
  o.getContext("2d").drawImage(canvas, 0, 0);
  o.classList.remove("fade"); o.style.opacity = 1;
  requestAnimationFrame(() => requestAnimationFrame(() => { o.classList.add("fade"); o.style.opacity = 0; }));
}

let wanted = 0;
async function show(hour, { t = 8, soft = true, event = state.event } = {}) {
  const ticket = ++wanted;
  const loaded = await Promise.all(shown().map(async (c) => [c, await windowOf(c, hour, event)]));
  if (ticket !== wanted) return;
  if (soft && state.data[shown()[0]]) dissolve();
  state.data = Object.fromEntries(loaded);
  state.event = event;
  state.hour = hour; state.t = t; state.follow = state.walker = null; state.told = new Set();
  $("labels").querySelectorAll(".why").forEach((e) => e.remove());
  numbers(); why.set(loaded); caption();
  if (!event) for (const c of shown()) windowOf(c, (hour + 1) % 24).catch(() => {});
}

// ------------------------------------------------------------ time and camera

const skyHour = () => (state.camera === "film" && !state.event ? state.hour + filmPart() : minute() / 60 + state.hour);
const minute = () => (state.event ? state.event.at_min : 30) + state.t / 60; // of the hour, by the recording
const filmPart = () => (state.event ? THREE.MathUtils.clamp(state.t / day.window.seconds, 0, 1) : THREE.MathUtils.clamp((state.film - STARTS[state.hour]) / SHOTS[state.hour].seconds, 0, 0.9999));
// whom an event is about: the first of the named kinds that is on its way
function leader() {
  const d = state.data[shown()[0]];
  for (const kind of state.event?.follow ?? []) { const a = d?.agents.find((x) => x.kind === kind && state.t < x.start + x.count - 3); if (a) return a; }
  return null;
}
// an event has one shot, around the place where it happens
function shotNow() {
  if (!state.event) return SHOTS[state.hour];
  if (leader()) return { kind: "chase" };
  const p = state.event.place, [x, y] = p?.junction ? city.junctions[p.junction] : p ? [Math.max(-230, p.x), p.y] : [57, 31];
  return { kind: "orbit", centre: [x, y], z: 3, from: [286, 31, 175], to: [252, 24, 115] };
}
const here = () => surface(camera.position.x, -camera.position.z); // the street below the camera
const UP = new THREE.Vector3(0, 1, 0), seat = new THREE.Vector3(), look = new THREE.Vector3(), from = new THREE.Vector3(), to = new THREE.Vector3();

function follow(back, up, side, dt) {
  const d = state.data[shown()[0]];
  let a = state.follow;
  if (!a || state.t > a.start + a.count - 2 || (state.camera === "follow" && state.t < a.start)) {
    const clear = back < 0 && d ? traffic.pickClear(d, state.t, { back, side }, shotNow().seconds * state.speed + 1) : null;
    a = state.follow = clear?.agent ?? (state.camera === "follow" ? nextTram(d) : traffic.pick(d, state.t)); state.side = clear?.side ?? side; state.cutIn = true;
  }
  if (back < 0) side = state.side;
  let turn = 0;
  if (state.camera === "follow") { // the hand goes round the tram
    const { yaw, pitch, zoom } = steer.calm;
    turn = -yaw * 2.2; back *= zoom * zoom; up = Math.max(1.6, up * zoom * zoom + pitch * back * 0.9);
  }
  if (!a) return false;
  const p = traffic.pose_(d, a, state.t), swing = back < 0 ? 0 : Math.sin(performance.now() / 9000) * 0.35;
  from.set(p.x - back * Math.cos(p.h + swing + turn) + side * Math.sin(p.h), up, -p.y + back * Math.sin(p.h + swing + turn) + side * Math.cos(p.h));
  const ahead = 9 - 13 * THREE.MathUtils.smoothstep(Math.abs(Math.sin(turn / 2)), 0.02, 0.4); // from the side the tram stays in the middle
  if (back < 0) to.set(p.x + 3 * Math.cos(p.h), 2.3, -p.y - 3 * Math.sin(p.h)); else to.set(p.x + ahead * Math.cos(p.h), 2.2, -p.y - ahead * Math.sin(p.h));
  from.y += surface(p.x, p.y); to.y += surface(to.x, -to.z);
  from.y = Math.max(from.y, surface(from.x, -from.z) + 1.2);
  const k = state.cutIn ? 1 : 1 - Math.exp(-dt * 3.2);
  seat.lerp(from, k); look.lerp(to, state.cutIn ? 1 : 1 - Math.exp(-dt * 5));
  state.cutIn = false;
  camera.position.copy(seat); camera.lookAt(look);
  if (state.camera === "follow") spot.copy(to);
  return true;
}

// above the car with a blue light, so that the lane opening ahead of it can be seen
function chase(a, dt) {
  const d = state.data[shown()[0]], p = traffic.pose_(d, a, Math.max(a.start, state.t)), new_ = state.follow !== a;
  state.follow = a;
  if (new_) { state.cutIn = true; state.heading = p.h; }
  state.heading += Math.atan2(Math.sin(p.h - state.heading), Math.cos(p.h - state.heading)) * (1 - Math.exp(-dt * 1.6));
  const c = Math.cos(state.heading), n = Math.sin(state.heading);
  from.set(p.x - 19 * c, 9.5 + surface(p.x, p.y), -p.y + 19 * n); to.set(p.x + 13 * c, 0.8 + surface(p.x, p.y), -p.y - 13 * n);
  seat.lerp(from, state.cutIn ? 1 : 1 - Math.exp(-dt * 3.5)); look.lerp(to, state.cutIn ? 1 : 1 - Math.exp(-dt * 6)); state.cutIn = false;
  camera.position.copy(seat); camera.lookAt(look);
}

// where the head turns from the way ahead
function gaze() {
  const { yaw, pitch, zoom } = steer.calm;
  camera.rotateOnWorldAxis(UP, yaw); camera.rotateX(pitch);
  if (Math.abs(camera.fov - view * zoom) > 0.01) { camera.fov = view * zoom; camera.updateProjectionMatrix(); }
}

// The tram closest to where one was looking. If none runs, the clock moves to when the next one comes.
const spot = new THREE.Vector3();
let seeking = false;
function nextTram(d) {
  if (busy || seeking || !d) return null;
  const a = traffic.nearestTram(d, state.t, spot) ?? traffic.nearestTram(d, 0, spot); // near the end of the window back to its beginning
  if (a && a.start + a.count - state.t < 12) state.t = a.start + 0.5;
  if (a) { if (a.start > state.t) state.t = a.start + 0.5; return a; }
  seeking = true;
  laterTram().finally(() => { seeking = false; });
  return null;
}
async function laterTram() {
  const mode = state.camera, was = state.hour;
  for (let k = 1; k < 24 && state.camera === mode && !state.event; k++) {
    const hour = (was + k) % 24, d = await windowOf(shown()[0], hour).catch(() => null);
    if (!d || !traffic.nearestTram(d, 0, spot)) continue;
    if (state.camera !== mode || state.hour !== was) return;
    await go(hour);
    say(`V tuhle hodinu tu tramvaj nejede. Přeskočili jsme na ${hour}:30.`);
    return;
  }
}

const car = new THREE.Matrix4();
const CAB = [6.06, -0.17, 2.20]; // the eyes of the driver, who is not drawn meanwhile
function ride(dt) {
  const d = state.data[shown()[0]];
  if (!d) return;
  let a = state.follow;
  if (!a || state.t > a.start + a.count - 2 || state.t < a.start) { a = state.follow = nextTram(d); state.cutIn = true; }
  if (!a) { cab.hide(); return; }
  if ($("walk").textContent) $("walk").textContent = "";
  const p = traffic.seat(d, a, state.t, ...CAB), k = state.cutIn ? 1 : 1 - Math.exp(-dt * 9);
  camera.position.set(p.x, p.z, -p.y); spot.copy(camera.position);
  from.set(Math.cos(p.h), p.lean - (innerWidth < innerHeight ? 0.09 : 0.22), -Math.sin(p.h)); // the desk belongs to the view
  look.lerp(from, k); state.cutIn = false; // the body does not follow each twitch of the rails
  camera.lookAt(to.copy(camera.position).add(look));
  gaze();
  cab.update(car, { ...traffic.desk(d, a, state.t, car), clock: `${pad(state.hour)}:${pad(Math.floor(minute()))}` }, state.playing ? dt * state.speed : 0, shared.night.value);
}

function walk(dt) {
  const d = state.data[shown()[0]];
  let w = state.walker;
  if (!d) return;
  if (!w || state.t > w.a.start + w.a.count - 2 || state.t < w.a.start) { w = state.walker = pickWalker(d, state.t); state.cutIn = true; }
  if (!w) { $("walk").textContent = "V tuto chvíli tu nikdo nejde."; return; }
  const p = traffic.pose_(d, w.a, state.t), still = standing(d, w.a, state.t);
  from.set(p.x, 1.66 + (still ? 0 : Math.sin(performance.now() / 130) * 0.018), -p.y);
  to.set(p.x + 12 * Math.cos(p.h), 1.9, -p.y - 12 * Math.sin(p.h));
  from.y += surface(p.x, p.y); to.y += surface(to.x, -to.z);
  seat.lerp(from, state.cutIn ? 1 : 1 - Math.exp(-dt * 12)); look.lerp(to, state.cutIn ? 1 : 1 - Math.exp(-dt * 2.4 * Math.max(1, state.speed / 2)));
  state.cutIn = false;
  camera.position.copy(seat); camera.lookAt(look); gaze();
  const said = still >= 2 ? `Čekáte ${clock(still)} min` : "Jdete";
  if ($("walk").textContent !== said) $("walk").textContent = said;
}

function moveCamera(dt) {
  steer.update(dt);
  if (state.camera !== "ride") cab.hide();
  if (state.camera === "free") return;
  if (state.camera === "ride") { ride(dt); return; }
  if (state.camera === "follow") { follow(24, 11, 0, dt); return; }
  if (state.camera === "walk") { walk(dt); return; }
  const shot = shotNow();
  if (shot.kind === "chase") { chase(leader(), dt); return; }
  if (shot.kind === "follow" && follow(shot.back, shot.up, shot.side, dt)) return;
  place(shot.kind === "follow" ? SHOTS[(state.hour + 1) % 24] : shot, shot.kind === "follow" ? 0 : filmPart(), camera.position, look);
  camera.lookAt(look);
}

// how to move here, said once for each way of looking
const COARSE = matchMedia("(pointer: coarse)"), hinted = new Set();
let hintEnds = 0;
function hint(mode) {
  const way = mode === "free" ? "free" : "look";
  $("hint").classList.remove("on");
  if (mode === "film" || hinted.has(way)) return;
  hinted.add(way);
  say(way === "free"
    ? COARSE.matches ? "Jedním prstem mapu posouváte. Dvěma ji přiblížíte, otočíte nebo nakloníte." : "Tažením mapu posouváte, pravým tlačítkem otáčíte, kolečkem přibližujete. Jde to i šipkami a klávesami Q a E."
    : COARSE.matches ? "Tažením se rozhlížíte, dvěma prsty přiblížíte." : "Tažením se rozhlížíte, kolečkem přiblížíte.", way === "look");
}
function say(text, higher = false) {
  $("hint").textContent = text;
  $("hint").classList.add("on"); $("hint").classList.toggle("higher", higher);
  clearTimeout(hintEnds); hintEnds = setTimeout(() => $("hint").classList.remove("on"), 7000);
}

function setCamera(mode) {
  if (mode === state.camera) return;
  if (mode === "free") {
    camera.getWorldDirection(to);
    const reach = to.y < -0.02 ? Math.min(300, (camera.position.y - here()) / -to.y) : 80;
    look.copy(camera.position).addScaledVector(to, reach);
    look.y = Math.max(surface(look.x, -look.z), look.y);
    steer.from(look);
    if (camera.position.y - here() < 25) { // from the street up over the roofs, or the first drag would end in a wall
      look.copy(camera.position).addScaledVector(to, 15); look.y = surface(look.x, -look.z);
      steer.fly({ target: look, el: 0.62, dist: 130 });
    }
    if (state.camera === "film") setSpeed(4);
  }
  if (state.camera === "free") spot.copy(steer.now.target); else if (state.camera !== "follow" && state.camera !== "ride") spot.copy(state.camera === "film" ? look : camera.position);
  if (mode === "film") { state.film = STARTS[state.hour] + 0.01; state.t = 8; setSpeed(8); }
  if (mode === "walk") { state.walker = null; setSpeed(Math.min(2, state.speed)); }
  if (mode === "follow") { state.cutIn = true; state.follow = null; setSpeed(state.speed > 4 ? 4 : state.speed); }
  if (mode === "ride") { state.cutIn = true; state.follow = null; setSpeed(Math.min(2, state.speed)); }
  steer.mode = mode === "free" ? "free" : mode === "film" ? "off" : "look";
  Object.assign(steer.gaze, { yaw: 0, pitch: 0, zoom: 1 }); Object.assign(steer.calm, steer.gaze);
  state.camera = mode;
  $("walk").hidden = mode !== "walk" && mode !== "ride"; $("walk").textContent = "";
  $("nav").hidden = mode === "film"; $("nav").classList.toggle("looking", mode !== "free");
  hint(mode);
  resize();
  mark("cameras", "camera", mode);
}

let busy = false;
function advance(dt) {
  if (!state.playing || busy) return;
  state.t += dt * state.speed;
  if (state.camera === "film" && !state.event) {
    state.film += dt;
    if (state.film >= LENGTH) state.film -= LENGTH;
    let i = STARTS.findIndex((s, k) => state.film < s + SHOTS[k].seconds);
    if (i < 0) i = 0;
    if (i !== state.hour) go(i, false);
  } else if (state.t > day.window.seconds - 2) go(state.hour, false, state.event);
}

let trips = 0; // only the last request may change the page
async function go(hour, jump = true, event = null) {
  busy = true;
  const mine = ++trips;
  try {
    await show(hour, { event, t: event && !event.follow ? 1 : 8 });
    if (mine !== trips) return;
    modeName();
    if (jump || state.camera !== "film") state.film = STARTS[hour] + 0.01;
  } catch (e) {
    console.error(e);
    if (mine === trips) caption();
    if (mine === trips) $("mode-name").textContent = "Tuto hodinu se nepodařilo načíst.";
  } finally { if (mine === trips) busy = false; }
}

// ------------------------------------------------------------ interface

const count = (n) => (n == null ? "–" : Math.round(n / 10) * 10).toLocaleString("cs-CZ");

function numbers() {
  const h = pad(state.hour), c = shown(), e = state.event?.controllers;
  const row = (x) => (e ? { veh_n: e[x]?.cars, per_person: e[x]?.per_person, ped: e[x]?.pedestrians.ped, valid: e[x]?.valid, seeds: e[x]?.seeds } : day.hours[x]?.[h] ?? {});
  const say = (r, key) => (r[key] == null && 2 * r.valid < r.seeds ? "síť stojí" : minutes(r[key])); // jams in most of the runs
  $("s-cars").textContent = count(row(c[0]).veh_n);
  for (const [id, key] of [["s-delay", "per_person"], ["s-ped", "ped"]]) {
    const cell = $(id);
    cell.textContent = say(row(c[0]), key);
    const against = c[1] ?? (c[0] === "C1" ? null : "C1");
    if (against && (row(against)[key] != null || 2 * row(against).valid < row(against).seeds)) {
      const small = document.createElement("small");
      small.textContent = `${CONTROLLERS[against].name}: ${say(row(against), key)}`;
      cell.append(small);
    }
  }
}

function mark(group, key, value) {
  for (const b of $(group).querySelectorAll("button")) b.setAttribute("aria-checked", String(b.dataset[key] === String(value)));
}
const SPEEDS = [1, 2, 4, 8];
function setSpeed(v) { state.speed = v; $("speed").textContent = `${v}×`; }

// the situation on stage: the ordinary day or an event
function caption() {
  $("situation").value = state.event?.name ?? "";
  $("situation-note").textContent = state.event ? `${state.event.note}.` : "";
  document.body.classList.toggle("event", Boolean(state.event));
  labels = labels.filter((l) => { if (l.event) l.e.remove(); return !l.event; });
  const p = state.event?.place;
  if (!p) return;
  const e = document.createElement("span"), [x, y] = p.junction ? city.junctions[p.junction] : [p.x, p.y];
  e.className = "event"; e.textContent = p.text;
  $("labels").append(e);
  labels.push({ e, at: new THREE.Vector3(x, 12 + surface(x, y), -y), event: true });
}

function watch(name) { // from the results into the map
  const s = results.scenarios.find((x) => x.name === name);
  document.body.classList.remove("intro");
  if (s.kind === "hour") return go(s.clock).then(() => play(true));
  if (state.camera === "film") setSpeed(s.follow ? 2 : 4); // a rescue lane is worth watching
  return go(12, true, s).then(() => play(true));
}

function modeName() {
  $("mode-name").textContent = state.compare ? "Dvě řízení vedle sebe" : CONTROLLERS[state.controller].long;
  $("mode-how").textContent = state.compare ? "Vlevo i vpravo jedou stejná auta. Táhněte za čáru uprostřed." : (AREA && CONTROLLERS[state.controller].wide) || CONTROLLERS[state.controller].how;
}

// what the film shows now, in one sentence
function subtitle() {
  const on = state.camera === "film" && !state.event && !document.body.classList.contains("intro");
  const now = day.hours[shown()[0]]?.[pad(state.hour)] ?? {}, say = on ? SUBTITLES[state.hour] : null;
  const part = filmPart(), text = say && part > 0.06 ? say({ cars: count(now.veh_n), delay: now.per_person == null ? null : minutes(now.per_person), ped: now.ped == null ? null : minutes(now.ped) }) : "";
  if ($("subtitle").textContent !== (text ?? "")) $("subtitle").textContent = text ?? "";
}
function setController(id) {
  state.compare = id === "both";
  if (!state.compare) { state.controller = id; if (id !== "C1" && !(AREA && CONTROLLERS[id].wide)) state.rival = id; } // next to its twin nothing would be seen
  mark("controllers", "controller", id);
  const c = shown();
  $("wipe").hidden = !state.compare;
  $("wipe-left").textContent = CONTROLLERS[c[0]].name;
  $("wipe-right").textContent = c[1] ? CONTROLLERS[c[1]].name : "";
  $("wipe-right").disabled = rivals().length < 2;
  modeName();
  timeline.draw(available().filter((x) => c.includes(x) || x === "C1").map((x) => ({ id: x, color: CONTROLLERS[x].color })));
  const t = state.t;
  busy = true;
  show(state.hour, { t, soft: true }).finally(() => { busy = false; });
}

function play(on) { state.playing = on; document.body.classList.toggle("playing", on); }

function moveLabels() {
  const w = innerWidth, h = innerHeight, near = state.camera === "film" ? 0 : state.camera === "walk" || state.camera === "ride" ? 70 : 190;
  for (const l of labels) {
    const v = to.copy(l.at).project(camera), away = camera.position.distanceTo(l.at);
    if (l.crossing) { l.e.style.opacity = near && state.names && l.now && v.z < 1 && Math.abs(v.x) < 0.96 && v.y < 0.75 && v.y > -0.55 && away < near ? 1 : 0; l.e.style.transform = `translate(${(v.x * 0.5 + 0.5) * w}px, ${(0.5 - v.y * 0.5) * h}px) translate(-50%, -100%)`; continue; }
    if (l.junction) { const on = state.camera === "free" && v.z < 1 && Math.abs(v.x) < 0.96 && v.y < 0.8 && v.y > -0.5 && away < 700; l.e.hidden = !on; if (on) l.e.style.transform = `translate(${(v.x * 0.5 + 0.5) * w}px, ${(0.5 - v.y * 0.5) * h}px) translate(-50%, -50%)`; continue; }
    const beside = state.compare && Math.abs((v.x * 0.5 + 0.5 - state.wipe) * w) < 170 && Math.abs(0.5 - v.y * 0.5 - 0.46) < 0.07; // room for the names on the line
    const ok = !beside && (l.why || l.event || (state.names && state.camera !== "walk" && state.camera !== "ride" && camera.position.y > 9 + here())) && v.z < 1 && Math.abs(v.x) < 0.94 && v.y < 0.8 && v.y > -0.62 && !(v.y > 0.5 && Math.abs(v.x) > 0.55) && away < (l.why || l.event ? 700 : 520) && away > 25;
    l.e.style.opacity = ok ? 1 : 0;
    if (ok) l.e.style.transform = `translate(${(v.x * 0.5 + 0.5) * w}px, ${(0.5 - v.y * 0.5) * h}px) translate(-50%, -100%)`;
  }
}

// how many people wait at the crossings near the camera, and how long the first of them
let counted = 0;
function countPeople(now) {
  if (state.camera === "film" || now - counted < 250) return;
  counted = now;
  const d = state.data[shown()[0]];
  for (const l of corners) {
    const x = d && waitingAt(d, l.crossing.j, l.crossing.g, state.t);
    l.now = Boolean(x);
    if (!x) continue;
    l.e.textContent = `${many(x.people, "člověk čeká", "lidé čekají", "lidí čeká")} ${x.seconds} s`;
    l.e.classList.toggle("long", x.seconds >= 60);
  }
}

function tellWhy() {
  const c = shown().find((x) => CONTROLLERS[x].ai), d = state.data[c];
  labels = labels.filter((l) => { if (l.why && performance.now() > l.until) { l.e.remove(); return false; } return true; });
  if (!d || state.compare) return;
  for (const [j, ends] of Object.entries(d.why ?? {})) {
    for (const [at, , reason] of ends) {
      const key = `${j}-${at}`;
      if ((reason[0] !== "earlier" && reason[0] !== "later") || at > state.t || at < state.t - 4 || state.told.has(key)) continue;
      state.told.add(key);
      const span = document.createElement("span");
      span.className = "why"; span.textContent = shortly(reason);
      $("labels").append(span);
      const [x, y] = city.junctions[j];
      labels.push({ e: span, at: new THREE.Vector3(x, 14 + surface(x, y), -y), why: j, until: performance.now() + 2600 });
    }
  }
}

// the part of the day whose results fit the hour on stage
const nearest = (h) => (h >= 22 || h < 6 ? "night" : h < 10 ? "morning" : h < 14 ? "midday" : h < 20 ? "afternoon" : "night");

function wire() {
  const box = $("controllers"), ids = available();
  for (const id of [...ids, ...(ids.length > 1 ? ["both"] : [])]) {
    const b = document.createElement("button");
    b.setAttribute("role", "radio"); b.dataset.controller = id;
    b.textContent = id === "both" ? "Vedle sebe" : CONTROLLERS[id].name;
    if (CONTROLLERS[id]?.ai) b.dataset.ai = "";
    b.onclick = () => setController(id);
    box.append(b);
  }
  const drawer = new Drawer();
  const high = THREE.MathUtils.degToRad(84), slant = THREE.MathUtils.degToRad(32);
  const nav = {
    north: () => steer.fly({ az: 0 }),
    in: () => (steer.mode === "look" ? (steer.gaze.zoom = Math.max(0.45, steer.gaze.zoom * 0.8)) : steer.zoom(0.62)),
    out: () => (steer.mode === "look" ? (steer.gaze.zoom = Math.min(1.35, steer.gaze.zoom / 0.8)) : steer.zoom(1.6)),
    tilt: () => steer.fly({ el: steer.goal.el > 1.1 ? slant : high }),
    home: () => { if (steer.mode === "look") Object.assign(steer.gaze, { yaw: 0, pitch: 0, zoom: 1 }); else steer.fly({ target: look.set(70, surface(70, 30) + 1, -30), az: -0.2, el: 0.62, dist: innerWidth < innerHeight ? 330 : 260 }); },
  };
  $("nav").onclick = (e) => nav[e.target.closest("button")?.dataset.nav]?.();
  $("play").onclick = () => play(!state.playing);
  $("cameras").onclick = (e) => { const m = e.target.dataset?.camera; if (m) setCamera(m); };
  $("speed").onclick = () => setSpeed(SPEEDS[(SPEEDS.indexOf(state.speed) + 1) % SPEEDS.length]);
  const pick = $("situation");
  for (const s of results.scenarios.filter((x) => x.kind === "event")) pick.querySelector("optgroup").append(new Option(s.title, s.name));
  pick.onchange = () => (pick.value ? watch(pick.value) : go(12).then(() => play(true)));
  $("results-open").onclick = () => sheet.open(state.event?.name ?? nearest(state.hour));
  for (const b of document.querySelectorAll("[data-effect]")) b.onclick = () => { const id = b.dataset.effect; state[id] = !(state[id] ?? inFilm(EFFECTS[id])); };
  $("why-toggle").onclick = () => { why.open(!why.shown); };
  $("names").onclick = (e) => { state.names = !state.names; e.currentTarget.setAttribute("aria-pressed", String(state.names)); e.currentTarget.textContent = state.names ? "Skrýt popisky" : "Ukázat popisky"; };
  const tour = new Tour($("tour"), drawer);
  $("help").onclick = () => { const was = state.playing; play(false); tour.open(() => play(was)); };
  $("about-open").onclick = () => { $("about").showModal(); $("about").scrollTop = 0; };
  $("about-close").onclick = () => $("about").close();
  $("start").onclick = () => { document.body.classList.remove("intro"); state.film = 0; go(0).then(() => play(true)); };
  $("start-results").onclick = () => { document.body.classList.remove("intro"); state.film = STARTS[7]; go(7); sheet.open("morning"); };
  addEventListener("keydown", (e) => { if (e.code === "Space" && !document.body.classList.contains("intro") && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); play(!state.playing); } });
  $("wipe-right").onclick = () => { const r = rivals(); state.rival = r[(r.indexOf(shown()[1]) + 1) % r.length]; setController("both"); };
  const handle = $("wipe-handle");
  handle.onpointerdown = (e) => handle.setPointerCapture(e.pointerId);
  const wipeTo = (v) => { state.wipe = THREE.MathUtils.clamp(v, 0.05, 0.95); $("wipe").style.left = `${state.wipe * 100}%`; };
  handle.onpointermove = (e) => { if (handle.hasPointerCapture(e.pointerId)) wipeTo(e.clientX / innerWidth); };
  handle.onkeydown = (e) => { const s = { ArrowLeft: -0.03, ArrowRight: 0.03 }[e.key]; if (s) wipeTo(state.wipe + s); };
  addEventListener("resize", resize);
}

function about() {
  const ids = available();
  // the mean of a day only from hours that every controller got through, or they could not be compared
  const hours = Object.keys(day.hours[ids[0]]).filter((h) => ids.every((c) => day.hours[c][h]?.per_person != null));
  const mean = (c, k) => { const v = hours.map((h) => day.hours[c][h]).filter((r) => r[k] != null); return v.reduce((n, r) => n + r[k] * r.veh_n, 0) / v.reduce((n, r) => n + r.veh_n, 0); };
  const jams = (c) => Object.values(day.hours[c]).reduce((n, r) => n + r.seeds - r.valid, 0), first = Object.values(day.hours[ids[0]]);
  const table = ids.map((c) => `<tr><td>${CONTROLLERS[c].name}</td><td>${minutes(mean(c, "per_person"))}</td><td>${minutes(mean(c, "ped"))}</td><td>${jams(c)} z ${first.reduce((n, r) => n + r.seeds, 0)}</td></tr>`).join("");
  $("about-text").innerHTML = `
    <p>Je to počítačový model dopravy. Ulice, křižovatky a počty aut jsou skutečné, jednotlivá auta a lidé jsou vymyšlení. Nevidíte živý přenos a semafory tu svítí jinak než venku.</p>
    <table><tr><th>Průměr za ${hours.length === 24 ? "celý den" : `${hours.length} hodin, které zvládla všechna řízení`}</th><th>Průměrný člověk se zdrží</th><th>Chodec čeká</th><th>Ulice se ucpaly</th></tr>${table}</table>
    ${AREA ? "<p>Tohle je náhled širší oblasti. Čísla jsou zkušební, z jediného opakování každé hodiny, takže z nich nejde dělat závěry. Umělá inteligence se tu učila stejně jako ostatní, ale nic lepšího než pevný plán nenašla. Proto do něj nezasahuje a její čísla jsou stejná.</p>" : `<h3>Co z toho plyne</h3>
    <p>Výsledek a kdo na něm prodělal najdete pod tlačítkem „Jak to dopadlo?“. Umělá inteligence se učila na jiných dnech, než na kterých se tu porovnává, aby nemohla opisovat.</p>`}
    <h3>Odkud jsou čísla</h3>
    <p>Kolik jezdí aut, vychází ze sčítání Technické správy komunikací za průměrný pracovní den roku 2025. Tramvaje, autobusy a metro jedou podle jízdních řádů PID. Chodci jsou ze sčítání z roku 2013, které zveřejnil IPR Praha, novější nemáme. Mezi půlnocí a čtvrtou ráno proto v modelu žádní nejsou. Ve špičce může být aut ve skutečnosti víc, protože sčítání zachytí jen ta, která projela.</p>
    <p>Na Sokolské je zavřený jeden pruh, tak jako ve skutečnosti od května 2026.</p>
    <h3>Jak vznikl film</h3>
    <p>Každou hodinu dne jsme spočítali zvlášť. Film z ní ukazuje pár zrychlených minut. Čísla jsou průměry nejvýš ze ${first[0].seeds} opakování celé hodiny s náhodně jinými řidiči. Opakování, ve kterém se ulice úplně ucpaly, se do průměru nepočítá. Když se některé řízení ucpe ve většině opakování, číslo u té hodiny nemá.</p>
    <h3>Co je skutečné a co dokreslené</h3>
    ${AREA ? "" : `<p>Sanitka a policie jedou podle vlastních pravidel vedle simulace: uličkou mezi levým a sousedním pruhem, auta před nimi zpomalí a uhnou, ostatní směry a chodci počkají. Rychlosti a vzdálenosti jsou odhad. Semafory o nich nevědí a čísla v porovnání jsou z běhů bez uličky.</p>`}
    <p>Déšť, světelné stopy, jiskry i deštníky jsou jen pro oko, výpočet se s nimi nemění.</p>
    <p>Skutečné jsou půdorysy domů, koleje, chodníky, parkovací místa, trávníky a stromy. Asi padesát domů kolem náměstí má barvu, okna, římsy a balkony podle skutečné podoby, ostatní fasády jsou dokreslené. Názvy podniků na cedulích jsou z OpenStreetMap a můžou být zastaralé, vzhled cedulí je náš a loga jsme nepřebírali. Výlohy, mraky a lidé jsou dokreslení. Která místa jsou zrovna zaparkovaná, je odhad. Všechny tramvaje jsou tu vozy T3, ve skutečnosti jezdí i nízkopodlažní. Za zábranami na Sokolské je výkop jen naznačený.</p>
    <p class="fine">Simulátor SUMO. Mapa © přispěvatelé OpenStreetMap (ODbL). Parkování, zeleň a letecké snímky ke kontrole © IPR Praha (CC BY 4.0). Vykresluje Three.js (MIT). Fotografie povrchů Poly Haven (CC0). Modely autobusů, semaforů a lamp vytvořené v programu Sculta. Tramvaj upravená z modelu „Tatra T3“, autor SimonStrikesBack, <a href="https://sketchfab.com/3d-models/tatra-t3-2c08e2e39ace45569c45a2fdbb4052c0" target="_blank" rel="noopener">Sketchfab</a> (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>).</p>`;
}

// ------------------------------------------------------------ start

let last = 0, slow = 0, frames = 0, spent = 0, before = null, sharp = false, every = HAND ? 2 : 1, tick = 0;
renderer.shadowMap.autoUpdate = false;
/** A slow graphics card first loses what is hardly missed, sharpness comes last and only if it helps. */
function lighten(late, mean) {
  if (before) {
    if (mean > before.mean * 0.93) { ratio = before.ratio; sharp = true; resize(); } // fewer pixels changed nothing but the picture
    before = null;
  }
  if (!late) return;
  if (wet.enabled && wet.scale > 0.5) { wet.scale = 0.5; resize(); }
  else if (!occlusion.cheap) occlusion.cheap = true;
  else if (every < 4) every++;
  else if (!sharp && ratio > 0.75) { before = { ratio, mean }; ratio = Math.max(0.75, ratio * 0.82); resize(); }
}
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000 || 0.016);
  last = now;
  if (state.camera === "film" && document.body.classList.contains("intro")) { // the city turns behind the title
    place({ centre: [70, 20], z: 10, from: [236, 15, 420], to: [226, 14, 380] }, 0.5 + 0.5 * Math.sin(now / 16000), camera.position, look);
    camera.lookAt(look);
    state.t = 8 + ((now / 1000) * 2) % 200;
    sky.set(19.05);
  } else {
    advance(dt);
    moveCamera(dt);
    const at = skyHour();
    effects(dt);
    sky.set(at, shared.rain.value);
    timeline.set(state.event ? -1 : state.camera === "film" ? at : state.hour + 0.5);
    const shownMinutes = state.camera === "film" && !state.event ? (at % 1) * 60 : minute();
    $("time").textContent = `${pad(state.hour)}:${pad(Math.floor(shownMinutes))}`;
    tellWhy(); countPeople(now); why.at(state.t); subtitle();
  }
  shared.time.value = now / 1000;
  draw();
  moveLabels();
  if (state.camera === "free") $("needle").style.transform = `rotate(${steer.now.az}rad)`;
  if (dt > 0.026) slow++;
  spent += dt;
  if (++frames === 90) { lighten(slow > 55, spent / frames); frames = slow = spent = 0; }
}

async function start() {
  download.tell = (bytes) => { $("start").textContent = `Stahuji město… ${Math.round(bytes / 1e6)} MB`; };
  const json = (url) => fetch(url, { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.json(); });
  const [c, models, d, found] = await Promise.all([loadCity(AREA), loadModels(), json(`data/day${AREA && `_${AREA}`}/day.json`).catch(() => null), json("data/results.json"), loadSurfaces(renderer)]);
  if (AREA && d) days = `data/day_${AREA}`; // until it is recorded, the traffic of the first area runs there
  city = c; day = d ?? await json("data/day/day.json"); results = found; setGround(city);
  setTerrain(city);
  if (city.terrain) document.querySelector("#legal strong").nextSibling.textContent = " Mapa © přispěvatelé OpenStreetMap, © IPR Praha, © ČÚZK. ";
  if (city.terrain) groundTexture(city.terrain, surface);
  $("start").textContent = "Stavím město…";
  buildCity(city, scene);
  const monuments = await Promise.all([buildChurch(scene, city.terrain ? undefined : 0), ...(city.terrain ? [buildMuseum(scene)] : [])]);
  $("start").textContent = "Stavím město…"; // the last bytes are here
  lookAtMonuments = (eye) => monuments.forEach((look) => look(eye));
  sky = new Sky(scene, renderer);
  sky.set(19.05);
  traffic = new Traffic(scene, models, city);
  rain = new Rain(scene, HAND ? 1500 : 5000); trails = new Trails(scene); sparks = new Sparks(scene); cab = new Cab(scene);
  labels = city.labels.filter((l) => !HIDDEN.has(l.name)).map((l) => {
    const e = document.createElement("span");
    e.textContent = STREETS[l.name] ?? l.name;
    $("labels").append(e);
    return { e, at: new THREE.Vector3(l.x, 9 + surface(l.x, l.y), -l.y) };
  });
  corners = crossings(city).map((crossing) => {
    const e = document.createElement("span");
    e.className = "people";
    $("labels").append(e);
    return { e, crossing, at: new THREE.Vector3(crossing.x, 3.6 + ground(crossing.x, crossing.y), -crossing.y) };
  });
  const lights = Object.entries(city.junctions).map(([j, [x, y]]) => {
    const e = document.createElement("button");
    e.className = "light"; e.title = `${JUNCTIONS[j]}: proč semafor přepnul`; e.setAttribute("aria-label", e.title); e.hidden = true;
    e.onclick = () => why.pick(j);
    $("labels").append(e);
    return { e, junction: j, at: new THREE.Vector3(x, 13 + ground(x, y), -y) };
  });
  labels.push(...corners, ...lights);
  why = new JunctionPanel($("why"), (t) => { play(false); state.t = t; state.told = new Set(); }, (j) => {
    const [x, y] = city.junctions[j];
    setCamera("free");
    steer.fly({ target: look.set(x, surface(x, y) + 1, -y), az: -0.28, el: 0.59, dist: 110 });
  });
  sheet = new Results($("results"), results, watch);
  timeline = new Timeline($("timeline"), day.hours, (at) => {
    const h = Math.floor(at);
    if (h !== state.hour) go(h);
  });
  const spots = Object.values(city.junctions), far = AREA ? 700 : 420;
  steer = new Steer(camera, canvas, {
    level: (x, z) => surface(x, -z), farthest: AREA ? 1700 : 900,
    room: [Math.min(...spots.map((p) => p[0])) - far, Math.min(...spots.map((p) => p[1])) - (AREA ? 1300 : far), Math.max(...spots.map((p) => p[0])) + far, Math.max(...spots.map((p) => p[1])) + far],
    take: () => { if (!document.body.classList.contains("intro")) setCamera("free"); }, // touching the picture ends the film
  });
  wire(); about(); resize();
  mark("cameras", "camera", "film"); setSpeed(8);
  const first = available().includes("C1") ? "C1" : available()[0];
  state.controller = first;
  state.told = new Set();
  state.hour = Number(Object.keys(day.hours[first]).includes("19") ? 19 : Object.keys(day.hours[first]).at(-1));
  await show(state.hour, { soft: false });
  mark("controllers", "controller", first);
  modeName();
  city.arrays = null; // the graphics card has its own copy
  timeline.draw(available().map((x) => ({ id: x, color: CONTROLLERS[x].color })));
  window.stage = { frame, composer, occlusion, shared, state, scene, camera, renderer, traffic, sky, why, sheet, watch, go, setCamera, setController, play, look, steer, wet, trails, sparks: () => sparks, cab: () => cab, ratio: () => ratio };
  renderer.setAnimationLoop(frame);
  download.tell = null;
  $("start").disabled = false;
  $("start").textContent = "Přehrát den";
  $("start-results").hidden = Boolean(AREA);
  if (AREA) { // no comparison and no events on the wider area yet
    $("results-open").hidden = true; $("situation").hidden = true;
    document.querySelector("#legal strong").textContent = "Zkušební čísla. Simulace, stav semaforů není skutečný.";
  }
}

start().catch((e) => {
  console.error(e);
  $("start").textContent = "Scénu se nepodařilo načíst";
  document.querySelector("#welcome p").textContent = /WebGL/i.test(e.message) ? "Tenhle prohlížeč neumí 3D grafiku (WebGL 2). Zkuste jiný nebo novější."
    : /40[134]/.test(e.message) ? "Nepodařilo se stáhnout soubory města, k tomuhle odkazu k nim nemáte přístup." : "Město se nepodařilo načíst. Zkuste stránku otevřít znovu.";
});
