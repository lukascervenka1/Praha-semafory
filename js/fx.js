// Weather and light for the eye only: rain with a wet street, trails of the traffic, sparks of trams.
// Nothing here changes the traffic. What is switched off costs nothing.
import * as THREE from "three";
import { Pass, FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { surface } from "./ground.js";
import { SKY, shared } from "./surfaces.js";

const VERTEX = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";

/** Reflections on wet ground, found in the finished picture: a ray from every wet pixel is followed
    through the depths until it meets something. Where it leaves the picture the sky is reflected. */
export class WetPass extends Pass {
  constructor(camera, depth, steps) {
    super();
    this.camera = camera; this.depth = depth; this.enabled = false; this.scale = 1;
    this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    const { zenith, horizon, sunColor, sunDir, noiseMap, groundMap, groundArea, rain, time, night } = shared;
    this.find = new THREE.ShaderMaterial({
      vertexShader: VERTEX, depthTest: false, depthWrite: false, blending: THREE.NoBlending, defines: { STEPS: steps },
      uniforms: { tDepth: { value: null }, tDiffuse: { value: null }, lens: { value: new THREE.Vector2() }, range: { value: new THREE.Vector2() }, toWorld: { value: new THREE.Matrix4() }, toView: { value: new THREE.Matrix4() },
        zenith, horizon, sunColor, sunDir, noiseMap, groundMap, groundArea, rain, time, night },
      fragmentShader: `
        varying vec2 vUv; uniform sampler2D tDepth, tDiffuse, noiseMap, groundMap; uniform vec4 groundArea; uniform vec2 lens, range; uniform mat4 toWorld, toView; uniform float rain, time, night;
        ${SKY}
        float away(vec2 uv) { float z = textureLod(tDepth, uv, 0.0).x * 2.0 - 1.0; return 2.0 * range.x * range.y / (range.y + range.x - z * (range.y - range.x)); }
        float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return textureLod(noiseMap, (i + f + 0.5) / 256.0, 0.0).r; }
        vec3 dice(vec2 c) { return textureLod(noiseMap, (c + 0.5) / 256.0, 0.0).rgb; }
        vec2 rings(vec2 g, float size, float seed) { // drops that fall into the water
          vec2 c = floor(g / size); vec3 r = dice(c + seed); float t = time * 1.5 + r.x * 7.0, k = fract(t); vec3 q = dice(c + seed + floor(t) * 3.0);
          vec2 v = g - (c + 0.25 + 0.5 * q.xy) * size; float l = length(v), R = k * size * 0.42;
          return v / max(l, 1e-3) * sin((l - R) * 70.0) * smoothstep(0.045, 0.0, abs(l - R)) * (1.0 - k);
        }
        void main() {
          gl_FragColor = vec4(0.0);
          float d = away(vUv); if (d > 420.0) return;
          vec3 P = vec3((vUv * 2.0 - 1.0) * lens * d, -d), W = (toWorld * vec4(P, 1.0)).xyz;
          float high = W.y - textureLod(groundMap, (W.xz - groundArea.xy) / groundArea.zw, 0.0).r;
          float wet = smoothstep(0.34, 0.24, abs(high)) * rain; if (wet < 0.02) return;
          vec2 g = W.xz; float px = d * lens.y * 0.0016, near_ = smoothstep(0.05, 0.012, px);
          float pool = smoothstep(0.50, 0.68, 0.6 * n2(g * 0.16 + 7.0) + 0.4 * n2(g * 0.55 + 31.0)) * rain; // water stands in the hollows
          vec2 rough = (vec2(n2(g * 23.0), n2(g * 23.0 + 90.0)) - 0.5) * mix(0.11, 0.010, pool) * mix(0.35, 1.0, near_) + (vec2(n2(g * 3.1 + 9.0), n2(g * 3.1 + 55.0)) - 0.5) * mix(0.030, 0.008, pool);
          if (near_ > 0.01) rough += (rings(g, 0.42, 3.0) + rings(g + 0.2, 0.31, 71.0)) * near_ * 0.07 * rain;
          vec3 N = normalize(vec3(rough.x, 1.0, rough.y)), eye = toWorld[3].xyz, V = normalize(W - eye), R = reflect(V, N); R.y = max(R.y, 0.012);
          float cosine = max(dot(-V, N), 0.0), fresnel = mix(0.03, 0.05, pool) + 0.95 * pow(1.0 - cosine, 5.0); fresnel = min(1.0, fresnel * mix(1.1, 1.5, pool) + mix(0.05, 0.10, pool));
          float up = smoothstep(0.10, 0.55, R.y);
          vec3 sky = airColor(vec3(R.x, max(R.y, 0.05), R.z)), found = mix(mix(horizon, zenith, 0.4) * vec3(0.34, 0.32, 0.30), sky, up);
          vec3 r = mat3(toView) * R; float t = 0.25, last = 0.0, spin = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          t *= 0.6 + 0.8 * spin; vec2 uv = vUv; float hit = 0.0;
          for (int i = 0; i < STEPS; i++) {
            vec3 q = P + r * t; if (q.z > -range.x) break;
            uv = q.xy / (-q.z * lens) * 0.5 + 0.5; if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
            float deep = -q.z - away(uv);
            if (deep > 0.0 && deep < 0.5 + (t - last) * 1.3) { hit = 1.0; break; }
            last = t; t += 0.10 + t * GROW;
          }
          if (hit > 0.5) {
            float a = last, b = t;
            for (int i = 0; i < 5; i++) { float m = (a + b) * 0.5; vec3 q = P + r * m; vec2 w = q.xy / (-q.z * lens) * 0.5 + 0.5; if (-q.z - away(w) > 0.0) { b = m; uv = w; } else a = m; }
            vec2 e = smoothstep(vec2(0.0), vec2(0.08, 0.10), uv) * smoothstep(vec2(0.0), vec2(0.08, 0.06), 1.0 - uv);
            found = mix(found, min(textureLod(tDiffuse, uv, 0.0).rgb, vec3(9.0)), e.x * e.y);
          }
          gl_FragColor = vec4(found * fresnel * wet, wet * mix(0.40, 0.62, pool)); // the light that is added, how much darker the ground is
        }`,
    });
    this.find.defines.GROW = steps > 20 ? "0.17" : "0.32";
    this.mix = new THREE.ShaderMaterial({ vertexShader: VERTEX, depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: { tDiffuse: { value: null }, tWet: { value: null }, texel: { value: new THREE.Vector2() } },
      fragmentShader: `varying vec2 vUv; uniform sampler2D tDiffuse, tWet; uniform vec2 texel;
        void main() { vec4 c = texture2D(tDiffuse, vUv), w = texture2D(tWet, vUv);
          if (w.a > 0.0) { vec3 s = w.rgb * 0.30; float k = 0.30; // rough water draws the reflections out downwards
            for (int i = 1; i < 5; i++) for (int j = -1; j < 2; j += 2) { vec4 q = texture2D(tWet, vUv + vec2(0.0, float(i * j) * 1.4) * texel); float m = step(0.001, q.a) * (0.20 - 0.035 * float(i)); s += q.rgb * m; k += m; }
            c.rgb = c.rgb * (1.0 - w.a) + s / k; }
          gl_FragColor = c; }` });
    this.quad = new FullScreenQuad(this.find);
  }

  setSize(w, h) { this.w = Math.max(1, Math.round(w * this.scale)); this.h = Math.max(1, Math.round(h * this.scale)); this.target.setSize(this.w, this.h); }

  render(renderer, write, read) {
    const c = this.camera, t = Math.tan(THREE.MathUtils.degToRad(c.fov / 2)), u = this.find.uniforms;
    u.lens.value.set(t * c.aspect, t); u.range.value.set(c.near, c.far); u.tDepth.value = this.depth(); u.tDiffuse.value = read.texture;
    u.toWorld.value.copy(c.matrixWorld); u.toView.value.copy(c.matrixWorldInverse);
    this.quad.material = this.find; renderer.setRenderTarget(this.target); this.quad.render(renderer);
    const m = this.mix.uniforms; m.tDiffuse.value = read.texture; m.tWet.value = this.target.texture; m.texel.value.set(1 / this.w, 1 / this.h);
    this.quad.material = this.mix; renderer.setRenderTarget(this.renderToScreen ? null : write); this.quad.render(renderer);
  }
}

/** Falling drops in a box that goes with the camera; the graphics card moves them. */
export class Rain {
  constructor(scene, drops) {
    const quad = new THREE.InstancedBufferGeometry(), seed = new Float32Array(drops * 4);
    quad.setAttribute("position", new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); quad.setIndex([0, 1, 2, 0, 2, 3]);
    for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    quad.setAttribute("seed", new THREE.InstancedBufferAttribute(seed, 4)); quad.instanceCount = drops;
    const { lampMap, lampArea, horizon, time, rain, night } = shared;
    this.mesh = new THREE.Mesh(quad, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { lampMap, lampArea, horizon, time, rain, night },
      vertexShader: `attribute vec4 seed; uniform float time, rain; uniform sampler2D lampMap; uniform vec4 lampArea; uniform float night; uniform vec3 horizon; varying vec3 vTone; varying vec2 vQ;
        void main() {
          vec3 box = vec3(34.0, 22.0, 34.0), fall = vec3(1.1, -9.5 - 2.0 * seed.w, 0.5), p = seed.xyz * box + fall * time;
          vec3 c = cameraPosition - vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]) * 13.0; // most of the box lies ahead
          p = c + mod(p - c, box) - box * 0.5;
          vec3 along = normalize(fall), side = normalize(cross(along, p - cameraPosition)); float d = distance(p, cameraPosition);
          vec3 q = p + side * position.x * (0.0045 + 0.0006 * d) + along * position.y * -(0.42 + 0.25 * seed.w);
          vec3 lamp = textureLod(lampMap, (p.xz - lampArea.xy) / lampArea.zw, 0.0).rgb;
          vTone = (horizon * mix(0.16, 0.05, night) + lamp * night * 0.42) * smoothstep(0.8, 3.0, d) * step(seed.w, rain * 1.05); vQ = vec2(position.x, position.y);
          gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.0); }`,
      fragmentShader: "varying vec3 vTone; varying vec2 vQ; void main() { gl_FragColor = vec4(vTone * (1.0 - vQ.x * vQ.x) * smoothstep(0.0, 0.3, vQ.y) * smoothstep(1.0, 0.7, vQ.y), 1.0); }",
    }));
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 6;
    scene.add(this.mesh);
  }
}

/** Trails as on a photograph exposed for seconds: white where cars come, red where they leave.
    Every second of every recorded drive is one short stripe, the shader shows the last ones. */
export class Trails {
  constructor(scene) {
    this.amount = 0; this.of = null;
    this.uniforms = { now: { value: 0 }, amount: { value: 0 }, span: { value: 14 }, night: shared.night };
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: this.uniforms,
      vertexShader: `attribute vec3 a, b; attribute vec2 more; uniform float now, amount, span; varying vec3 vTone; varying float vSide;
        void main() { float age = now - more.x; vec3 p = mix(a, b, position.x), way = b - a; float size = length(way.xz);
          float on = step(0.0, age + 1.0) * step(age, span) * smoothstep(0.25, 1.2, size); if (age < 0.0) p = mix(a, b, position.x * clamp(age + 1.0, 0.0, 1.0));
          vec3 dir = way / max(size, 1e-3), to = normalize(cameraPosition - p); float d = distance(cameraPosition, p), come = dot(normalize(dir.xz + 1e-5), normalize(to.xz + 1e-5));
          float fade = pow(1.0 - clamp((age + 1.0 - position.x) / span, 0.0, 1.0), 1.6);
          vTone = mix(vec3(1.0, 0.035, 0.012), vec3(1.0, 0.80, 0.52), smoothstep(-0.15, 0.15, come)) * fade * amount * on; vSide = position.y;
          vec3 side = normalize(vec3(-dir.z, 0.0, dir.x)) * (0.16 + 0.0011 * d);
          p += side * position.y;
          p += normalize(vec3(-dir.z, 0.0, dir.x)) * more.y * 0.62; p.y += 0.62;
          gl_Position = on > 0.0 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0); }`,
      fragmentShader: "varying vec3 vTone; varying float vSide; void main() { gl_FragColor = vec4(vTone * (1.0 - vSide * vSide) * 1.5, 1.0); }",
    });
    this.mesh = null; this.scene = scene;
  }

  #build(d) {
    const cars = d.agents.filter((a) => !/^(ped|tram_mid|tram_rear)/.test(a.kind));
    let n = 0; for (const a of cars) n += Math.max(0, a.count - 1);
    const p = new Float32Array(n * 2 * 6), more = new Float32Array(n * 2 * 2); let k = 0;
    for (const a of cars) for (let i = a.first; i < a.first + a.count - 1; i++) for (const side of [-1, 1]) { // two lamps
      p.set([d.x[i], surface(d.x[i], d.y[i]), -d.y[i], d.x[i + 1], surface(d.x[i + 1], d.y[i + 1]), -d.y[i + 1]], 6 * k); more.set([a.start + i - a.first, side], 2 * k); k++;
    }
    const g = new THREE.InstancedBufferGeometry(), both = new THREE.InstancedInterleavedBuffer(p, 6);
    g.setAttribute("position", new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute("a", new THREE.InterleavedBufferAttribute(both, 3, 0)); g.setAttribute("b", new THREE.InterleavedBufferAttribute(both, 3, 3)); g.setAttribute("more", new THREE.InstancedBufferAttribute(more, 2)); g.instanceCount = k;
    if (this.mesh) { this.mesh.geometry.dispose(); this.mesh.geometry = g; } else { this.mesh = new THREE.Mesh(g, this.material); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.scene.add(this.mesh); }
    this.of = d;
  }

  update(d, t, wanted, dt) {
    this.amount += ((wanted ? 1 : 0) - this.amount) * (1 - Math.exp(-dt * 3));
    const on = this.amount > 0.02;
    if (on && d && this.of !== d) this.#build(d);
    if (this.mesh) this.mesh.visible = on;
    this.uniforms.now.value = t; this.uniforms.amount.value = this.amount * (0.35 + 0.65 * shared.night.value);
  }
}

/** Sparks where the pantograph of a tram meets a joint of the wire. */
export class Sparks {
  constructor(scene) {
    this.n = 240; this.at = 0; this.seen = new Map();
    this.p = new Float32Array(this.n * 3); this.c = new Float32Array(this.n * 3); this.v = Array.from({ length: this.n }, () => ({ x: 0, y: 0, z: 0, left: 0, life: 1, hot: 0 }));
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(this.p, 3)); g.setAttribute("color", new THREE.BufferAttribute(this.c, 3));
    const dot = document.createElement("canvas"); dot.width = dot.height = 32; const q = dot.getContext("2d"), r = q.createRadialGradient(16, 16, 0, 16, 16, 16);
    r.addColorStop(0, "#fff"); r.addColorStop(0.3, "rgba(255,255,255,.6)"); r.addColorStop(1, "rgba(255,255,255,0)"); q.fillStyle = r; q.fillRect(0, 0, 32, 32);
    this.points = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.16, map: new THREE.CanvasTexture(dot), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    this.points.frustumCulled = false; this.points.visible = false; this.points.renderOrder = 7;
    scene.add(this.points);
  }

  /** `wires`: [id, x, height, z] of the pantographs that can be seen now */
  update(wires, dt) {
    const live = new Set();
    for (const [id, x, y, z] of wires) {
      live.add(id);
      const joint = Math.floor((x * 0.93 + z * 0.37) / 46), was = this.seen.get(id);
      this.seen.set(id, joint);
      if (was === undefined || was === joint || Math.abs(was - joint) > 1) continue;
      for (let i = 0; i < 26; i++) {
        const k = this.at++ % this.n, a = Math.random() * 6.283, s = 0.6 + 2.6 * Math.random() ** 2;
        this.p.set([x, y, z], 3 * k); Object.assign(this.v[k], { x: Math.cos(a) * s, y: 0.4 + 2.2 * Math.random(), z: Math.sin(a) * s, life: 0.35 + 0.65 * Math.random(), left: 0, hot: i < 4 ? 1 : 0 });
        this.v[k].left = this.v[k].life;
      }
    }
    for (const id of this.seen.keys()) if (!live.has(id)) this.seen.delete(id);
    let any = false;
    for (let k = 0; k < this.n; k++) {
      const v = this.v[k];
      if (v.left <= 0) { this.c.fill(0, 3 * k, 3 * k + 3); continue; }
      any = true; v.left -= dt; v.y -= 7.5 * dt;
      this.p[3 * k] += v.x * dt; this.p[3 * k + 1] += v.y * dt; this.p[3 * k + 2] += v.z * dt;
      const f = Math.max(0, v.left / v.life);
      this.c.set(v.hot ? [6 * f, 9 * f, 14 * f] : [9 * f, 4.2 * f * f, 1.1 * f * f * f], 3 * k);
    }
    this.points.visible = any; this.points.geometry.attributes.position.needsUpdate = this.points.geometry.attributes.color.needsUpdate = any;
  }
}
