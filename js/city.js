// The real city: OpenStreetMap footprints with procedural facades, lanes of the simulated network.
import * as THREE from "three";
import { FACADE } from "./facade.js";
import { buildSigns } from "./signs.js";
import { BED, GRASS, KERB, KIOSK, PAINT, PAVING, ROAD, ROOF, lampLit, shared } from "./surfaces.js";

const LAMP_TEXELS = 1024;

// z up (east, north, up) -> y up; a rotation, so triangles keep their front side
function geometry({ data, rows, width }) {
  const p = new Float32Array(rows * 3);
  for (let i = 0; i < rows; i++) {
    const o = i * width;
    p[3 * i] = data[o]; p[3 * i + 1] = data[o + 2]; p[3 * i + 2] = -data[o + 1];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(p, 3));
  return g;
}

function column(array, from, size) {
  const { data, rows, width } = array, out = new Float32Array(rows * size);
  for (let i = 0; i < rows; i++) for (let k = 0; k < size; k++) out[i * size + k] = data[i * width + from + k];
  return new THREE.BufferAttribute(out, size);
}

function linear(attribute) {
  const c = new THREE.Color();
  for (let i = 0; i < attribute.count; i++) {
    c.setRGB(attribute.getX(i), attribute.getY(i), attribute.getZ(i), THREE.SRGBColorSpace);
    attribute.setXYZ(i, c.r, c.g, c.b);
  }
  return attribute;
}

export function buildCity(city, scene) {
  const a = city.arrays;
  const add = (g, material, cast = false, receive = true) => {
    g.computeVertexNormals(); // vertices are not shared: flat faces
    const m = new THREE.Mesh(g, material);
    m.castShadow = cast; m.receiveShadow = receive; m.matrixAutoUpdate = false;
    scene.add(m);
    return m;
  };
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, ...o });

  const walls = geometry(a.walls);
  walls.setAttribute("aWall", column(a.walls, 3, 4));
  const floors = new Float32Array(a.walls.rows * 2), { data, width } = a.walls;
  for (let i = 0; i < a.walls.rows; i++) { floors[2 * i] = data[i * width + 7]; floors[2 * i + 1] = data[i * width + 11]; }
  walls.setAttribute("aFloors", new THREE.BufferAttribute(floors, 2)); // storeys, those with a parapet
  walls.setAttribute("color", linear(column(a.walls, 8, 3)));
  walls.setAttribute("aLook", column(a.walls, 12, 4));
  walls.setAttribute("aGrid", column(a.walls, 16, 4));
  walls.setAttribute("aTone", column(a.walls, 20, 4));

  const lift = new Float32Array(a.walls.rows); // the height on which each house stands
  if (width > 24) for (let i = 0; i < a.walls.rows; i++) lift[i] = data[i * width + 24];
  walls.setAttribute("aLift", new THREE.BufferAttribute(lift, 1));
  add(walls, lampLit(std({ vertexColors: true }), "facade", FACADE), true);

  const roofs = geometry(a.roofs);
  roofs.setAttribute("color", linear(column(a.roofs, 3, 3)));
  add(roofs, lampLit(std({ vertexColors: true, side: THREE.DoubleSide }), "roof", ROOF), true);

  // paint and tracks lie a finger above the road; the offset keeps them from flickering far away
  const lifted = (k) => ({ polygonOffset: true, polygonOffsetFactor: -k, polygonOffsetUnits: -2 * k });
  add(geometry(a.paving), lampLit(std({ color: 0x8f8a82 }), "paving", PAVING));
  add(geometry(a.road), lampLit(std({ color: 0x625f5b }), "road", ROAD));
  add(geometry(a.stone), lampLit(std({ color: 0xb3aa9b }), "stone", KERB));
  add(geometry(a.kerb), lampLit(std({ color: 0xa39d92, side: THREE.DoubleSide }), "kerb"));
  add(geometry(a.grass), lampLit(std({ color: 0x4f6138 }), "grass", GRASS));
  add(geometry(a.soil), lampLit(std({ color: 0x4a4034 }), "soil", GRASS));
  add(geometry(a.bush), lampLit(std({ color: 0x4d6638, side: THREE.DoubleSide }), "bush", GRASS), true);
  add(geometry(a.bed), lampLit(std({ color: 0x9a9080, ...lifted(1) }), "bed", BED));
  add(geometry(a.joint), lampLit(std({ color: 0x4c463d, ...lifted(2) }), "joint"));
  add(geometry(a.paint), lampLit(std({ color: 0xe4e2da, ...lifted(2) }), "paint", PAINT));
  add(geometry(a.rail), lampLit(std({ color: 0x6d6a66, roughness: 0.42, metalness: 0.75, ...lifted(3) }), "rail"));

  if (a.bridge) {
    const bridge = geometry(a.bridge);
    bridge.setAttribute("color", linear(column(a.bridge, 3, 3)));
    add(bridge, lampLit(std({ vertexColors: true, side: THREE.DoubleSide }), "bridge"), true);
  }

  const steel = geometry(a.steel);
  steel.setAttribute("color", linear(column(a.steel, 3, 3)));
  add(steel, lampLit(std({ vertexColors: true, roughness: 0.55, metalness: 0.15 }), "steel"), true);
  add(geometry(a.glass), lampLit(std({ color: 0x141a1d, roughness: 0.1, side: THREE.DoubleSide }), "kiosk", KIOSK));
  // wires are a pixel wide; their tone fades with the distance like everything else
  const wires = new THREE.LineSegments(geometry(a.wires), new THREE.LineBasicMaterial({ color: 0x24272a, transparent: true, opacity: 0.62 }));
  wires.matrixAutoUpdate = false; scene.add(wires);

  const far = new THREE.Mesh(new THREE.CircleGeometry(6000, 48).rotateX(-Math.PI / 2), std({ color: 0x77736b }));
  far.position.y = a.terrain ? -52 : -0.6; // below the lowest valley
  // behind the last streets of the larger model there is only haze, no grey plain
  if (a.terrain) lampLit(far.material, "far", { haze: "haze = 1.0;" });
  scene.add(far);
  buildSigns(city, scene);
  lampMap(city);
}

// Sum of the light of all lamps on the ground, drawn once into a small texture.
function lampMap(city) {
  const [x0, y0, x1, y1] = city.bounds, c = document.createElement("canvas");
  c.width = c.height = LAMP_TEXELS;
  const g = c.getContext("2d"), sx = LAMP_TEXELS / (x1 - x0), sy = LAMP_TEXELS / (y1 - y0);
  g.fillStyle = "#0a0806"; g.fillRect(0, 0, LAMP_TEXELS, LAMP_TEXELS);
  g.globalCompositeOperation = "lighter";
  const { lamps, glow } = city.arrays, spots = [];
  for (let i = 0; i < lamps.rows; i++) spots.push([lamps.data[3 * i] + 1.8 * Math.cos(lamps.data[3 * i + 2]), lamps.data[3 * i + 1] + 1.8 * Math.sin(lamps.data[3 * i + 2])]);
  for (let i = 0; i < glow.rows; i++) spots.push([glow.data[2 * i], glow.data[2 * i + 1]]);
  for (const [east, north] of spots) {
    const x = (east - x0) * sx, y = (y1 - north) * sy, r = 27 * sx;
    const p = g.createRadialGradient(x, y, 0, x, y, r);
    p.addColorStop(0, "rgba(255,186,108,.62)"); p.addColorStop(0.25, "rgba(255,170,88,.32)");
    p.addColorStop(0.6, "rgba(255,150,70,.09)"); p.addColorStop(1, "rgba(255,140,60,0)");
    g.fillStyle = p; g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  const t = new THREE.CanvasTexture(c);
  t.flipY = false;
  t.colorSpace = THREE.SRGBColorSpace;
  shared.lampMap.value = t;
  shared.lampArea.value.set(x0, -y1, x1 - x0, y1 - y0);
}
