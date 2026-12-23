// Corners, courtyards and the ground under cars get less sky. Reads depth only, half resolution.
import * as THREE from "three";
import { Pass, FullScreenQuad } from "three/addons/postprocessing/Pass.js";

const VERTEX = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
const DEPTH = `
  varying vec2 vUv; uniform sampler2D tDepth; uniform vec2 lens; uniform vec2 range;
  float away(vec2 uv) { float z = texture2D(tDepth, uv).x * 2.0 - 1.0; return 2.0 * range.x * range.y / (range.y + range.x - z * (range.y - range.x)); }
  vec3 at(vec2 uv) { float d = away(uv); return vec3((uv * 2.0 - 1.0) * lens * d, -d); }`;

const shader = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending });

export class OcclusionPass extends Pass {
  constructor(camera) {
    super();
    this.camera = camera; this.cheap = false; this.strength = 1; this.contrast = 1.1;
    const o = { type: THREE.UnsignedByteType, depthBuffer: false };
    this.a = new THREE.WebGLRenderTarget(1, 1, o); this.b = new THREE.WebGLRenderTarget(1, 1, o);
    const view = { tDepth: { value: null }, lens: { value: new THREE.Vector2() }, range: { value: new THREE.Vector2() } };
    this.view = view;
    this.find = shader(`${DEPTH} uniform vec2 texel;
      void main() {
        vec3 p = at(vUv); float d = -p.z;
        if (d > 1500.0) { gl_FragColor = vec4(1.0); return; }
        vec3 r = at(vUv + vec2(texel.x, 0.0)) - p, l = p - at(vUv - vec2(texel.x, 0.0)), u = at(vUv + vec2(0.0, texel.y)) - p, b = p - at(vUv - vec2(0.0, texel.y));
        vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(b.z) ? u : b));
        float spin = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2832;
        vec2 dark = vec2(0.0);
        for (int i = 0; i < 16; i++) { // eight samples near, eight at the scale of a street
          bool wide = i > 7; float k = float(i & 7), radius = wide ? 5.0 : 0.8;
          float angle = spin + k * 2.39996, way = radius * sqrt((k + 0.6) / 8.0);
          vec2 step_ = vec2(cos(angle), sin(angle)) * way / (d * lens) * 0.5;
          float most = wide ? 0.16 : 0.10, size = length(step_);
          if (size > most) step_ *= most / size;
          vec3 v = at(vUv + step_) - p; float vv = dot(v, v);
          float hit = max(dot(v, n) - 0.012 * d * 0.12 - 0.02, 0.0) / sqrt(vv + 1e-4) * max(0.0, 1.0 - vv / (radius * radius * 1.7));
          if (wide) dark.y += hit; else dark.x += hit;
        }
        float o = (1.0 - min(dark.x / 8.0 * 1.7, 0.8)) * (1.0 - min(dark.y / 8.0 * 1.5, 0.7));
        gl_FragColor = vec4(mix(o, 1.0, smoothstep(350.0, 1100.0, d)), 0.0, 0.0, 1.0);
      }`, { ...view, texel: { value: new THREE.Vector2() } });
    this.blur = shader(`${DEPTH} uniform sampler2D tMap; uniform vec2 dir;
      void main() { float d = away(vUv), sum = 0.0, w = 0.0;
        for (int i = -3; i <= 3; i++) { vec2 uv = vUv + dir * float(i); float k = exp(-float(i * i) * 0.12) * exp(-abs(away(uv) - d) * 14.0 / (0.6 + 0.05 * d)); sum += texture2D(tMap, uv).r * k; w += k; }
        gl_FragColor = vec4(sum / w, 0.0, 0.0, 1.0); }`, { ...view, tMap: { value: null }, dir: { value: new THREE.Vector2() } });
    this.mix = shader(`varying vec2 vUv; uniform sampler2D tMap, tDiffuse; uniform float strength, contrast;
      void main() { vec4 c = texture2D(tDiffuse, vUv); float o = mix(1.0, texture2D(tMap, vUv).r, strength);
        o = mix(o, 1.0, smoothstep(0.7, 1.6, max(c.r, max(c.g, c.b)))); // lamps and lit windows stay
        vec3 k = max(c.rgb, 0.0) * mix(vec3(o), vec3(1.0), (1.0 - o) * vec3(0.10, 0.05, 0.0));
        k = pow(k / 0.20, vec3(contrast)) * 0.20; // a little more contrast, as a camera would have
        gl_FragColor = vec4(k, c.a); }`, { tMap: { value: null }, tDiffuse: { value: null }, strength: { value: 1 }, contrast: { value: 1.1 } });
    this.quad = new FullScreenQuad(this.find);
  }

  setSize(w, h) {
    this.w = Math.max(1, Math.round(w / 2)); this.h = Math.max(1, Math.round(h / 2));
    this.a.setSize(this.w, this.h); this.b.setSize(this.w, this.h);
  }

  render(renderer, write, read) {
    this.depth = read.depthTexture; // for passes after this one
    this.mix.uniforms.tDiffuse.value = read.texture; this.mix.uniforms.contrast.value = this.contrast; this.mix.uniforms.strength.value = this.cheap ? 0 : this.strength;
    if (this.cheap) { this.#draw(renderer, this.mix, this.renderToScreen ? null : write); return; }
    const c = this.camera, t = Math.tan(THREE.MathUtils.degToRad(c.fov / 2));
    this.view.lens.value.set(t * c.aspect, t); this.view.range.value.set(c.near, c.far); this.view.tDepth.value = read.depthTexture;
    this.find.uniforms.texel.value.set(1 / this.w, 1 / this.h);
    this.#draw(renderer, this.find, this.a);
    this.blur.uniforms.tMap.value = this.a.texture; this.blur.uniforms.dir.value.set(1 / this.w, 0);
    this.#draw(renderer, this.blur, this.b);
    this.blur.uniforms.tMap.value = this.b.texture; this.blur.uniforms.dir.value.set(0, 1 / this.h);
    this.#draw(renderer, this.blur, this.a);
    this.mix.uniforms.tMap.value = this.a.texture;
    this.#draw(renderer, this.mix, this.renderToScreen ? null : write);
  }

  #draw(renderer, material, target) { this.quad.material = material; renderer.setRenderTarget(target); this.quad.render(renderer); }
}
