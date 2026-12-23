// The Tatra T3: the shape comes from the model by SimonStrikesBack (CC BY 4.0) prepared by
// tools/tram/build.py, colours, displays and lamps are painted here.
import * as THREE from "three";
import { REFLECT } from "./bodies.js";
import { lampLit } from "./surfaces.js";

export const T3 = { length: 14, width: 2.5, gap: 1.4 };
// lines that stop at I. P. Pavlova and their termini (timetable of PID); the first half goes east
const LINES = ["4 Čechovo náměstí", "6 Kubánské nám.", "10 Sídliště Ďáblice", "16 Ústřední dílny DP", "21 Kubánské nám.", "22 Nádraží Hostivař", "22 Zahradní Město",
  "4 Radlická", "6 Nádr. Holešovice", "10 Sídliště Řepy", "16 Sídliště Řepy", "21 Slivenec", "22 Bílá Hora", "22 Vypich"];
export const lineName = (i) => LINES[i];
export const lineOf = (east, r) => Math.floor(r * 7) + (east ? 0 : 7);

let signs;
function signPicture() { // displays in rows, fleet numbers below them
  const c = document.createElement("canvas"); c.width = c.height = 1024;
  const g = c.getContext("2d"); g.fillStyle = "#000"; g.fillRect(0, 0, 1024, 1024);
  g.textBaseline = "middle";
  LINES.forEach((l, i) => {
    const [n, ...to] = l.split(" ");
    g.fillStyle = "#d8ff5a"; g.font = "700 46px Bahnschrift, 'Roboto Condensed', sans-serif"; g.textAlign = "left"; g.fillText(n, 34, i * 56 + 29);
    g.font = "600 38px Bahnschrift, 'Roboto Condensed', sans-serif"; g.fillText(to.join(" ").toUpperCase(), 108, i * 56 + 30, 370);
  });
  g.fillStyle = "#fff"; g.font = "700 48px Arial, sans-serif"; g.textAlign = "center";
  for (let i = 0; i < 32; i++) g.fillText(String(8211 + ((i * 97) % 369)), 64 + 128 * (i % 8), 828 + 56 * Math.floor(i / 8), 120); // [illustration]
  // dots of the display
  g.fillStyle = "rgba(0,0,0,.42)"; for (let x = 0; x < 512; x += 5) g.fillRect(x, 0, 1.6, 784); for (let y = 0; y < 784; y += 5) g.fillRect(0, y, 512, 1.6);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/** the three shapes of the file with the attribute `aCar` for each tram: [braking, a number of its own, line + 50 for the second car] */
export function tramShapes(scene) {
  const found = {};
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
    g.setAttribute("aPart", g.attributes._part); g.deleteAttribute("_part");
    found[o.name] = g;
  });
  return found;
}

export function tramMaterial(kind) { // "near", "glass" or "far"
  signs ??= { value: signPicture() };
  const glass = kind === "glass", m = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0, side: THREE.DoubleSide, transparent: glass, depthWrite: !glass });
  lampLit(m, `tram-${kind}`, {
    vertexHead: "attribute float aPart; attribute vec3 aCar; varying vec3 vL; varying vec2 vPlace; flat varying float vPart; varying vec3 vCar;",
    vertex: `vL = position; vPart = aPart; vCar = aCar; vPlace = uv;
      if (aPart > 20.5 && aPart < 21.5) { // people: the driver leads, about half of the seats are taken
        float who = floor(uv.x), second_ = step(50.0, aCar.z), luck = fract(sin(who * 12.9898 + fract(aCar.y) * 78.233) * 43758.5453);
        if (who < 0.5 ? second_ > 0.5 || aCar.y > 5.0 : luck > 0.62) transformed = vec3(0.0, 1.0, 0.0);
      }
      if (aPart > 25.5 && aCar.y > 5.0) transformed = vec3(0.0, 1.0, 0.0); // whoever sits in the cab looks past the blind and the wipers`,
    fragmentHead: `uniform sampler2D signs; varying vec3 vL; varying vec2 vPlace; flat varying float vPart; varying vec3 vCar; float rough = 0.4; vec3 glow_ = vec3(0.0); ${REFLECT}
      bool is(float k) { return abs(vPart - k) < 0.5; }
      vec3 sign_(vec2 st, float row) { float cell = (row + 1.0 - clamp(st.y, 0.0, 1.0)) / 18.2857; return textureGrad(signs, vec2(clamp(st.x, 0.0, 1.0) * 0.5, 1.0 - cell), dFdx(st) * vec2(0.5, 0.055), dFdy(st) * vec2(0.5, 0.055)).rgb; }`,
    color: `
      ${glass ? "if (vCar.y > 5.0 && vL.x > 5.9) discard; // and through clean glass" : ""}
      vec3 p = vL, V = normalize(vWP - cameraPosition), Nw = inverseTransformDirection(normalize(vNormal), viewMatrix) * (gl_FrontFacing ? 1.0 : -1.0);
      float second = step(50.0, vCar.z), row = vCar.z - 50.0 * second, coat = 0.0, room = 0.0, px = max(length(fwidth(p)), 1e-4), near_ = 1.0 - smoothstep(0.02, 0.08, px);
      vec3 white = vec3(0.71, 0.70, 0.66), red = vec3(0.49, 0.015, 0.018), c = vec3(0.03), warm = vec3(1.0, 0.86, 0.62);
      if (is(0.0)) { c = mix(vec3(0.60, 0.55, 0.45), white, smoothstep(0.98, 1.02, p.y)); coat = 1.0; rough = 0.34; }
      else if (is(1.0)) { c = p.y > 0.80 && p.y < 2.0 ? red : vec3(0.03); coat = 1.0; rough = 0.30; }
      else if (is(2.0)) { c = p.y > 2.7 ? vec3(0.135, 0.145, 0.16) : vec3(0.3); rough = 0.55; coat = 0.35; if (p.y < 2.2) room = 1.0; }
      else if (is(3.0) || is(27.0)) { c = vec3(0.022); rough = 0.7; }
      else if (is(4.0)) { bool bumper = p.y < 1.0; c = bumper ? vec3(0.105, 0.032, 0.019) : vec3(0.55); rough = bumper ? 0.6 : 0.2; coat = bumper ? 0.15 : 1.0; }
      else if (is(5.0)) { c = vec3(0.028); rough = 0.75; if (p.y < 0.82 && abs(p.z) > 0.96) c = vec3(0.045, 0.036, 0.030); }
      else if (is(6.0)) { c = vec3(0.42, 0.44, 0.45); room = 1.0; }
      else if (is(7.0)) { c = vec3(0.05); rough = 0.8; room = step(0.55, p.y); }
      else if (is(8.0)) { c = vec3(0.32, 0.38, 0.46); rough = 0.35; room = 1.0; }
      else if (is(9.0)) { c = vec3(0.50, 0.012, 0.012); rough = 0.35; room = 1.0; }
      else if (is(10.0)) { c = vec3(0.62, 0.42, 0.03); rough = 0.35; room = 1.0; }
      else if (is(11.0)) { c = vec3(0.58); room = 1.0; }
      else if (is(12.0)) { c = vec3(0.75); room = 1.0; glow_ += vec3(1.0, 0.95, 0.85) * night * 1.5; }
      else if (is(13.0)) { c = vec3(0.60); rough = 0.12; coat = 1.0; glow_ += vec3(1.0, 0.94, 0.80) * (0.30 + 4.5 * night) * (1.0 - second); }
      else if (is(14.0)) { c = p.y > 5.30 ? vec3(0.10) : vec3(0.62, 0.34, 0.040); rough = 0.5; coat = 0.35; }
      else if (is(15.0)) { c = vec3(0.10, 0.12, 0.14); rough = 0.05; coat = 6.0; }
      else if (is(16.0) || is(17.0)) { // displays
        vec2 st = vPlace; bool back_ = is(17.0); if (back_) st.x = (st.x - 0.12) * 0.20; else st = (st - vec2(0.02, 0.06)) / vec2(0.96, 0.88);
        c = vec3(0.008); coat = 0.5; rough = 0.2; glow_ += sign_(st, row) * step(0.0, st.y) * step(st.y, 1.0) * (0.75 + 0.9 * night);
      }
      else if (is(18.0)) { // the number of the car
        float id = floor(fract(vCar.y) * 31.99); vec2 st = vPlace, at = vec2((mod(id, 8.0) + clamp(st.x, 0.02, 0.98)) / 8.0, 1.0 - (800.0 + 56.0 * (floor(id / 8.0) + 1.0 - clamp(st.y, 0.0, 1.0))) / 1024.0);
        if (textureGrad(signs, at, dFdx(st) * vec2(0.125, 0.055), dFdy(st) * vec2(0.125, 0.055)).r < 0.42) discard;
        c = abs(p.x) < 6.0 ? vec3(0.72, 0.50, 0.05) : vec3(0.80, 0.78, 0.70);
      }
      else if (is(19.0)) { if (length(vPlace - 0.5) > 0.5) discard; c = vec3(0.30, 0.006, 0.006); coat = 0.8; glow_ += vec3(1.0, 0.03, 0.02) * (0.05 + 2.2 * night * second + 2.5 * vCar.x); }
      else if (is(20.0)) { if (p.x < 0.0 && length(vPlace - 0.5) > 0.5) discard; c = p.x < 0.0 || vPlace.y > 0.42 ? vec3(0.78, 0.23, 0.012) : vec3(0.62); coat = 0.9; rough = 0.2; }
      else if (is(21.0)) {
        float who = floor(vPlace.x), look_ = vPlace.y, tone = fract(sin(who * 7.13 + vCar.y * 31.7) * 9341.7); room = 1.0; rough = 0.8;
        c = look_ < 0.5 ? (who < 0.5 ? vec3(0.17, 0.23, 0.32) : mix(vec3(0.05, 0.06, 0.09), vec3(0.42, 0.28, 0.20), tone * tone) * (0.6 + 0.8 * fract(tone * 7.0))) : look_ < 1.5 ? vec3(0.52, 0.33, 0.24) : mix(vec3(0.03, 0.02, 0.015), vec3(0.30, 0.22, 0.12), fract(tone * 5.0));
        if (look_ > 1.5 && p.y < 1.0) discard;
      }
      else if (is(22.0)) { c = vec3(0.075, 0.080, 0.085); rough = 0.6; room = 1.0; }
      else if (is(24.0)) { c = p.y < 3.19 ? red : white; float slit = step(0.5, fract(p.y * 15.0)) * step(3.23, p.y) * step(p.y, 3.40) * step(abs(fract((abs(Nw.y) < 0.6 ? p.x + p.z : 0.0) * 1.9) - 0.5), 0.44); c = mix(c, vec3(0.04), slit * near_); coat = 0.5; }
      else if (is(25.0)) { c = vec3(0.13, 0.135, 0.14); rough = 0.7; c *= mix(1.0, 0.55 + 0.45 * step(0.5, fract(p.x * 7.0)), near_); }
      else if (is(26.0)) { c = vec3(0.62); room = 1.0; }
      ${kind === "far" ? `else if (is(23.0)) { // from afar a pane is dark by day and lit by night
        float cab = step(5.9, p.x), low = smoothstep(2.0, 1.4, p.y); c = mix(vec3(0.045, 0.048, 0.05), vec3(0.02), low); rough = 0.05; coat = 1.0;
        glow_ += warm * night * mix(0.42, 0.10, low) * (1.0 - 0.85 * cab) * (0.7 + 0.5 * step(0.4, fract(p.x * 1.4))); }` : `else if (is(23.0)) { c = vec3(0.03, 0.035, 0.035); rough = 0.05; coat = 1.0; }`}
      if (!gl_FrontFacing && (is(0.0) || is(1.0)) && p.y > 0.9) { c = vec3(0.42, 0.44, 0.45); room = 1.0; coat = 0.0; } // the inner side of the body
      if (coat > 0.0 && room < 0.5 && !is(23.0)) { // dust of the street
        float grime = smoothstep(1.15, 0.45, p.y) * (0.35 + 0.4 * n2(p.xy * 1.7 + vCar.y * 20.0)) + 0.16 * n2(p.xz * 0.8 + 5.0) * smoothstep(2.6, 3.0, p.y);
        c = mix(c, vec3(0.10, 0.085, 0.07), grime * 0.45); rough = mix(rough, 0.8, grime * 0.5); coat *= 1.0 - 0.5 * grime;
      }
      if (room > 0.5) { // less sky gets in; lamps under the ceiling by night, the driver sits in the dark
        float cab = smoothstep(5.35, 5.55, p.x), lamp_ = 0.45 + 0.55 * smoothstep(0.8, 2.6, p.y);
        glow_ += c * warm * night * 0.55 * lamp_ * (1.0 - 0.93 * cab); c *= 0.50; coat = 0.0;
      }
      diffuseColor.rgb = c;
      vec3 R_ = reflect(V, Nw); float fr = 0.045 + 0.955 * pow(1.0 - max(dot(-V, Nw), 0.0), 5.0);
      vec3 mirrored = around(R_, vWP) * (0.75 + 0.5 * n2(R_.xz * 3.0 / (abs(R_.y) + 0.3) + vWP.xz * 0.04)) * min(1.0, fr * coat * 1.2); mirror = min(coat, 1.0);
      ${glass ? "diffuseColor.a = clamp(0.20 + fr * 1.1, 0.0, 1.0); mirrored /= diffuseColor.a;" : ""}
      float spark = pow(max(dot(R_, sunDir), 0.0), 700.0) * mirror;`,
    roughness: "roughnessFactor = rough;",
    emissive: "totalEmissiveRadiance *= mix(1.0, 0.42, night); totalEmissiveRadiance += mirrored * mix(1.0, 0.75, night) + glow_ + street * night * fr * mirror * 1.6;",
    end: "reflectedLight.directSpecular += sunColor * spark * 12.0 * step(0.1, dot(reflectedLight.directDiffuse, vec3(1.0)) / max(dot(diffuseColor.rgb, vec3(1.0)), 0.02));",
  });
  const inner = m.onBeforeCompile;
  m.onBeforeCompile = (s) => { s.uniforms.signs = signs; inner(s); };
  return m;
}
