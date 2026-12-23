// What the city is made of: photographed surfaces, windows with depth, street light, air.
import * as THREE from "three";

export const shared = {
  lampMap: { value: null }, lampArea: { value: new THREE.Vector4() },
  night: { value: 0 }, lit: { value: 0.3 }, shops: { value: 0.7 }, time: { value: 0 },
  zenith: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, sunColor: { value: new THREE.Color() },
  groundMap: { value: levelGround() }, groundArea: { value: new THREE.Vector4(0, 0, 1, 1) }, // height of the street
  rain: { value: 0 }, beacons: { value: [new THREE.Vector4(), new THREE.Vector4()] }, // blue lights: place and strength
  sunDir: { value: new THREE.Vector3(0, 1, 0) }, clouds: { value: 0.45 }, noiseMap: { value: noiseTexture() },
};

const NAMES = ["asphalt", "cobble", "tiles", "plaster", "stains", "grass"];

export async function loadSurfaces(renderer) {
  const loader = new THREE.TextureLoader(), sharp = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  await Promise.all(NAMES.flatMap((n) => ["c", "n"].map(async (k) => {
    const t = await loader.loadAsync(`textures/${n}_${k}.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = sharp;
    if (k === "c") t.colorSpace = THREE.SRGBColorSpace;
    shared[`${n}_${k}`] = { value: t };
  })));
}

function levelGround() { const t = new THREE.DataTexture(new Float32Array(1), 1, 1, THREE.RedFormat, THREE.FloatType); t.needsUpdate = true; return t; }

/** Street light is strongest near the street, so the shaders have to know how high the street is. */
export function groundTexture({ x0, y1, cell, rows, cols }, height) {
  const d = new Float32Array(rows * cols);
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) d[i * cols + j] = height(x0 + (j + 0.5) * cell, y1 - (i + 0.5) * cell);
  const t = new THREE.DataTexture(d, cols, rows, THREE.RedFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  shared.groundMap.value = t; shared.groundArea.value.set(x0, -y1, cols * cell, rows * cell);
}

function noiseTexture() { // four independent smooth-able noises, tiles
  const n = 256, d = new Uint8Array(n * n * 4);
  let s = 1234567;
  for (let i = 0; i < d.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; d[i] = s >>> 24; }
  const t = new THREE.DataTexture(d, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

export const SKY = `
  uniform vec3 zenith, horizon, sunColor, sunDir;
  vec3 airColor(vec3 v) {
    vec3 c = mix(horizon, zenith, pow(smoothstep(0.0, 0.75, max(v.y, 0.0)), 0.55));
    float s = max(dot(v, sunDir), 0.0);
    return c + sunColor * (pow(s, 6.0) * 0.16 + pow(s, 60.0) * 0.35) * smoothstep(-0.12, 0.02, sunDir.y);
  }`;

const COMMON = `
  varying vec3 vWP;
  uniform sampler2D lampMap, noiseMap, groundMap; uniform vec4 lampArea, groundArea; uniform float night, lit, shops, uTime; uniform vec4 beacons[2];
  float above() { return vWP.y - texture2D(groundMap, (vWP.xz - groundArea.xy) / groundArea.zw).r; }
  ${SKY}
  float hash3(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return textureLod(noiseMap, (i + f + 0.5) / 256.0, 0.0).r; }
  float fbm(vec2 p) { return 0.55 * n2(p) + 0.28 * n2(p * 2.13 + 17.0) + 0.17 * n2(p * 4.31 + 41.0); }
  vec3 bent = vec3(0.0); // world normal set by the surface, zero = leave the flat one
  float sunIn = 1.0, skyIn = 1.0, mirror = 0.0;
  vec3 tilt(vec2 t, vec3 T, vec3 B, vec3 N, float k) { vec2 q = (t * 2.0 - 1.0) * k; return normalize(T * q.x + B * q.y + N); }
  // the colour of a picture relative to its own mean: the paint stays ours, the wear is photographed
  vec3 wear(sampler2D map, vec2 uv) { return texture2D(map, uv).rgb / max(textureLod(map, vec2(0.5), 12.0).rgb, 0.02); }`;

/** Street light falls on everything through one map seen from above; hundreds of real lights would not run. */
export function lampLit(material, name, more = {}) {
  const textures = more.textures ?? [];
  material.customProgramCacheKey = () => name;
  material.onBeforeCompile = (s) => {
    for (const k of ["groundMap", "groundArea", "lampMap", "lampArea", "night", "lit", "shops", "noiseMap", "zenith", "horizon", "sunColor", "sunDir", "beacons"]) s.uniforms[k] = shared[k];
    s.uniforms.uTime = shared.time; s.uniforms.rain = shared.rain;
    for (const k of textures) s.uniforms[k] = shared[k];
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vWP;\nuniform float uTime, rain;\n${more.vertexHead ?? ""}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${more.vertex ?? ""}`)
      .replace("#include <project_vertex>", `#include <project_vertex>
        vec4 wp4 = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp4 = instanceMatrix * wp4;
        #endif
        vWP = (modelMatrix * wp4).xyz;`);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\n${COMMON}\n${textures.map((k) => `uniform sampler2D ${k};`).join("\n")}\n${more.fragmentHead ?? ""}`)
      .replace("#include <color_fragment>", `#include <color_fragment>\n${more.color ?? ""}`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>\n${more.roughness ?? ""}`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        if (dot(bent, bent) > 0.1) normal = normalize((viewMatrix * vec4(bent, 0.0)).xyz);`)
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
        reflectedLight.directDiffuse *= sunIn; reflectedLight.directSpecular *= sunIn;
        reflectedLight.indirectDiffuse *= skyIn; reflectedLight.indirectSpecular *= skyIn * (1.0 - mirror);
        ${more.end ?? ""}`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        vec3 street = texture2D(lampMap, (vWP.xz - lampArea.xy) / lampArea.zw).rgb;
        totalEmissiveRadiance += diffuseColor.rgb * street * night * 3.6 * skyIn * exp(-max(0.0, above() - 2.0) / 5.5) * smoothstep(-2.5, -0.8, above()); // nothing under a bridge
        for (int i = 0; i < 2; i++) if (beacons[i].w > 0.0) { vec3 to_ = beacons[i].xyz - vWP; float r2 = dot(to_, to_);
          totalEmissiveRadiance += diffuseColor.rgb * vec3(0.05, 0.20, 1.0) * beacons[i].w * exp(-r2 / 900.0) / (1.0 + r2 / 45.0) * (0.25 + 0.75 * abs(dot(normalize(vNormal), normalize((viewMatrix * vec4(to_, 0.0)).xyz)))); }
        ${more.emissive ?? ""}`)
      .replace("#include <fog_fragment>", `
        #ifdef USE_FOG
          vec3 ray = vWP - cameraPosition; float way = length(ray); ray /= way;
          float haze = 1.0 - exp(-fogDensity * fogDensity * way * way); ${more.haze ?? ""}
          vec3 air = airColor(normalize(vec3(ray.x, 0.0, ray.z))); // the same haze as the sky at the horizon
          gl_FragColor.rgb = mix(gl_FragColor.rgb, air, haze);
        #endif`);
  };
  return material;
}

export const ROOF = {
  textures: ["tiles_c", "tiles_n", "plaster_n", "stains_c"],
  // the exact slope: one guessed from pixels makes the tiles jump about, more so far from the origin
  vertexHead: "flat varying vec3 vFace;", vertex: "vFace = normal;",
  fragmentHead: "flat varying vec3 vFace; float metal = 0.0; float grain = 0.9; float pane_ = 0.0; vec3 attic = vec3(0.0);",
  color: `
    vec3 N = normalize(vFace); if (dot(N, cameraPosition - vWP) < 0.0) N = -N;
    float px = length(fwidth(vWP));
    float near_ = 1.0 - smoothstep(0.05, 0.35, px);
    vec3 T = abs(N.y) > 0.995 ? vec3(1.0, 0.0, 0.0) : normalize(cross(vec3(0.0, 1.0, 0.0), N)), B = cross(N, T);
    vec2 uv = vec2(dot(vWP, T), dot(vWP, B));
    vec3 c0 = diffuseColor.rgb;
    if (abs(N.y) < 0.12) { // gable, chimney, parapet
      diffuseColor.rgb *= mix(vec3(1.0), wear(stains_c, uv * 0.13), 0.9) * (0.86 + 0.2 * n2(uv * vec2(2.0, 0.3)));
      bent = tilt(texture2D(plaster_n, uv * 0.55).xy, T, B, N, 0.8 * near_);
    } else if (c0.r > c0.b * 1.45 && abs(N.y) < 0.97) { // fired clay
      float a = n2(vWP.xz * 0.05 + 3.0), moss = smoothstep(0.52, 0.85, fbm(vWP.xz * 0.35)) * (0.25 + 0.75 * step(0.0, N.z) );
      vec3 t = mix(vec3(1.0), wear(tiles_c, uv * 0.62), 0.35 + 0.65 * near_);
      diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.4, 0.5, 0.1))), diffuseColor.rgb, 0.74) * 1.12;
      diffuseColor.rgb *= t * (0.72 + 0.45 * a) * (0.86 + 0.28 * n2(vWP.xz * 1.9));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.085, 0.055), moss * 0.42);
      vec4 g = texture2D(tiles_n, uv * 0.62);
      bent = tilt(g.xy, T, B, N, 1.1 * near_); grain = mix(0.85, g.b, near_);
      vec2 cell = floor(uv / vec2(4.2, 5.0)), q = uv - (cell + 0.5) * vec2(4.2, 5.0); // roof windows of the attics
      if (hash3(vec3(cell, 3.0)) < 0.17) {
        vec2 e = vec2(px * 0.7), k = smoothstep(vec2(0.50, 0.72) + e, vec2(0.50, 0.72) - e, abs(q)), in_ = smoothstep(vec2(0.41, 0.62) + e, vec2(0.41, 0.62) - e, abs(q));
        float rim = k.x * k.y, pane = in_.x * in_.y;
        diffuseColor.rgb = mix(mix(diffuseColor.rgb, vec3(0.10), rim), vec3(0.02), pane);
        if (rim > 0.5) bent = N;
        vec3 V = normalize(vWP - cameraPosition), R = reflect(V, N); pane_ = pane;
        attic = airColor(vec3(R.x, max(R.y, 0.02), R.z)) * (0.05 + 0.90 * pow(1.0 - max(dot(-V, N), 0.0), 5.0)) * pane
          + vec3(1.0, 0.66, 0.36) * step(hash3(vec3(cell, 8.0)), lit * 0.8) * night * 0.7 * pane;
      }
    } else { // sheet metal with standing seams, or a tarred flat roof
      float flat_ = step(0.97, abs(N.y)), seam = abs(fract(uv.x / 0.62) - 0.5) * 0.62;
      float ridge = smoothstep(0.03 + px, 0.0, 0.31 - seam) * (1.0 - flat_) * near_;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.33))) * vec3(1.06, 1.0, 0.94), 0.8 * flat_);
      diffuseColor.rgb *= mix(vec3(1.0), wear(stains_c, uv * 0.05), 0.8) * (0.85 + 0.3 * n2(uv * 0.4)) * (1.0 - 0.4 * ridge);
      metal = 0.35 * (1.0 - flat_); grain = mix(0.55, 0.95, flat_);
    }`,
  roughness: "roughnessFactor = mix(grain, 0.08, pane_);",
  emissive: "totalEmissiveRadiance += attic;",
};

const ground = (body) => `
  vec3 N = vec3(0.0, 1.0, 0.0), T = vec3(1.0, 0.0, 0.0), B = vec3(0.0, 0.0, -1.0);
  vec2 g = vec2(vWP.x, -vWP.z); float px = length(fwidth(g)), near_ = 1.0 - smoothstep(0.03, 0.22, px);
  ${body}`;

export const ROAD = {
  textures: ["asphalt_c", "asphalt_n"], fragmentHead: "float grain = 0.9;",
  color: ground(`
    float old_ = smoothstep(0.42, 0.68, n2(g * 0.06 + 11.0));
    vec3 a = mix(vec3(1.0), wear(asphalt_c, g * 0.31), 0.25 + 0.75 * old_), b = mix(vec3(1.0), wear(asphalt_c, mat2(0.8, 0.6, -0.6, 0.8) * g * 0.083 + 0.37), 0.35);
    float big = fbm(g * 0.045), spots = smoothstep(0.62, 0.70, n2(g * vec2(0.11, 0.17) + 5.0)); // mended patches
    diffuseColor.rgb *= mix(vec3(1.0), a * mix(vec3(1.0), b, 0.7), 0.9) * (0.92 + 0.50 * big) * (1.0 - 0.16 * spots);
    vec4 t = texture2D(asphalt_n, g * 0.31);
    bent = tilt(t.xy, T, B, N, 0.9 * near_); grain = clamp(mix(0.80, t.b * 0.92, near_) - 0.10 * big - 0.12 * spots, 0.35, 1.0);`),
  roughness: "roughnessFactor = grain;",
};

export const PAVING = { // small Prague cobbles laid in two colours
  textures: ["cobble_c", "cobble_n"], fragmentHead: "float grain = 0.9;",
  color: ground(`
    vec2 uv = g * 0.62; vec3 a = wear(cobble_c, uv);
    vec2 stone = floor(g / 0.09) * 0.09, k = abs(fract(stone / 1.35) - 0.5), kind = floor(stone / 21.0);
    float pattern = hash3(vec3(kind, 4.0)), dark = pattern < 0.62 ? step(max(k.x, k.y), 0.235) * (1.0 - step(max(k.x, k.y), 0.075)) : step(k.x + k.y, 0.26);
    dark *= 1.0 - smoothstep(0.08, 0.45, px);
    diffuseColor.rgb *= mix(vec3(1.0), a, 0.35 + 0.6 * near_) * (0.80 + 0.40 * fbm(g * 0.12)) * (1.06 - 0.30 * dark);
    vec4 t = texture2D(cobble_n, uv);
    bent = tilt(t.xy, T, B, N, 1.0 * near_); grain = mix(0.85, t.b, near_);`),
  roughness: "roughnessFactor = grain;",
};

export const GRASS = {
  textures: ["grass_c", "grass_n"],
  color: ground(`
    vec3 a = wear(grass_c, g * 0.5) * mix(vec3(1.0), wear(grass_c, g.yx * 0.13 + 0.2), 0.6);
    diffuseColor.rgb *= mix(vec3(1.0), a, 0.85) * (0.66 + 0.65 * fbm(g * 0.16));
    bent = tilt(texture2D(grass_n, g * 0.5).xy, T, B, N, 1.2 * near_);`),
};

export const KERB = { // granite blocks
  textures: ["plaster_n", "stains_c"],
  color: ground(`
    float block = hash3(vec3(floor(g * 0.9), 2.0));
    diffuseColor.rgb *= (0.80 + 0.30 * block) * (0.82 + 0.36 * n2(g * 5.0)) * mix(vec3(1.0), wear(stains_c, g * 0.2), 0.6);
    bent = tilt(texture2D(plaster_n, g * 0.9).xy, T, B, N, 0.7 * near_);`),
};

export const KIOSK = { // panes of the metro entrance
  color: `vec3 N = normalize(cross(dFdx(vWP), dFdy(vWP))), V = normalize(vWP - cameraPosition); if (dot(N, V) > 0.0) N = -N;
    vec3 R = reflect(V, N); float fresnel = 0.12 + 0.88 * pow(1.0 - max(dot(-V, N), 0.0), 5.0); mirror = 1.0;
    diffuseColor.rgb = mix(vec3(0.05, 0.06, 0.06), vec3(0.16, 0.15, 0.13), n2(vWP.xz * 0.8 + vWP.y)); vec3 pane_ = airColor(vec3(R.x, max(R.y, 0.05), R.z)) * fresnel * 0.8;`,
  emissive: "totalEmissiveRadiance += pane_ + vec3(1.0, 0.86, 0.62) * night * 0.55 * smoothstep(3.2, 1.0, above());",
};

export const BED = { // tram track: slabs of worn concrete
  textures: ["asphalt_c", "asphalt_n"],
  color: ground(`
    diffuseColor.rgb *= mix(vec3(1.0), wear(asphalt_c, g.yx * 0.43), 0.55) * (0.78 + 0.44 * fbm(g * 0.3)) * mix(0.86, 1.0, smoothstep(0.30, 0.60, fbm(g * 0.5 + 3.0)));
    bent = tilt(texture2D(asphalt_n, g.yx * 0.43).xy, T, B, N, 0.7 * near_);`),
};

export const PAINT = { // worn through where the stones stick out
  textures: ["asphalt_c"],
  color: ground(`
    float worn = smoothstep(0.45, 0.80, fbm(g * 1.1)) * 0.55 + 0.35 * smoothstep(1.25, 0.6, wear(asphalt_c, g * 0.31).g);
    diffuseColor.rgb = mix(diffuseColor.rgb * (0.82 + 0.2 * n2(g * 0.7)), vec3(0.075), worn);`),
};
