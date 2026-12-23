// Sun, sky and air of an equinox working day in Prague (summer time).
import * as THREE from "three";
import { SunLight } from "three/addons/lights/SunLight.js";
import { SKY, shared } from "./surfaces.js";

const LATITUDE = THREE.MathUtils.degToRad(50.075), NOON = 12.9; // solar noon on the clock, 22 September

// sun altitude in degrees -> zenith, horizon, sunlight, sun power, ambient power, exposure
const KEYS = [
  [-18, 0x070910, 0x2a2524, 0xa6b3cf, 0.34, 1.7, 1.5],
  [-9, 0x0c1226, 0x3a3440, 0xa6b3cf, 0.26, 1.5, 1.4],
  [-3, 0x1d2c55, 0xc9785a, 0xff8a4a, 0.0, 0.95, 1.1],
  [1, 0x39548a, 0xf2a56b, 0xff9a55, 1.3, 0.85, 0.9],
  [8, 0x4c7ab8, 0xe9cfae, 0xffcf9a, 2.9, 1.0, 0.86],
  [20, 0x3f78c2, 0xc6d8e6, 0xffecd2, 3.6, 1.15, 0.86],
  [40, 0x2f6cba, 0xb9d2e8, 0xfff4e6, 4.0, 1.2, 0.78],
].map(([alt, z, h, s, power, ambient, exposure]) => ({ alt, z: new THREE.Color(z), h: new THREE.Color(h), s: new THREE.Color(s), power, ambient, exposure }));

const GREY = new THREE.Color();

export class Sky {
  constructor(scene, renderer) {
    this.scene = scene; this.renderer = renderer;
    this.sun = new SunLight(0xffffff, 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.far = 900;
    this.sun.shadow.normalBias = 0.6; this.sun.shadow.bias = -0.0004;
    this.air = new THREE.HemisphereLight(0xffffff, 0x55504a, 1);
    scene.add(this.sun, this.air);
    scene.fog = new THREE.FogExp2(0xffffff, 0.00095);
    const { zenith, horizon, sunColor, sunDir, clouds, noiseMap, time, night } = shared;
    this.uniforms = { zenith, horizon, sunColor, sunDir, clouds, noiseMap, time, night, stars: { value: 0 } };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(4000, 48, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: this.uniforms,
      vertexShader: "varying vec3 d; void main() { d = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }",
      fragmentShader: `varying vec3 d; uniform float stars, clouds, time, night; uniform sampler2D noiseMap; ${SKY}
        float h(vec3 p) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.55); }
        float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); return textureLod(noiseMap, (i + f + 0.5) / 256.0, 0.0).g; }
        float puff(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 6; i++) { s += a * n(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 11.3; a *= 0.5; } return s; }
        void main() { vec3 v = normalize(d); float up = max(v.y, 0.0);
          vec3 c = airColor(v);
          float day = smoothstep(-0.12, 0.02, sunDir.y), s = max(dot(v, sunDir), 0.0), disc = smoothstep(0.99955, 0.9998, s) * 6.0;
          vec3 cell = floor(v * 260.0); float st = step(0.9975, h(cell));
          vec3 far = stars * st * smoothstep(0.05, 0.4, up) * vec3(0.75, 0.82, 1.0) * h(cell + 3.0) * 0.8 + sunColor * disc * day;
          float cover = 0.0;
          if (v.y > 0.012) {
            vec2 p = v.xz / (v.y + 0.09) * 1.35 + time * vec2(0.0035, 0.0012);
            float body = puff(p), fair = 1.0 - clouds;
            cover = smoothstep(fair, fair + 0.26, body);
            float toward = smoothstep(fair, fair + 0.34, puff(p + normalize(sunDir.xz + 1e-4) * 0.16)); // how much cloud stands before the sun
            float veil = smoothstep(0.35, 0.95, puff(p * vec2(0.35, 1.5) + 40.0)) * 0.30;
            vec3 white = sunColor * (0.62 + 0.5 * pow(s, 8.0)) * day + mix(horizon, zenith, 0.35) * 0.75, grey = mix(horizon, zenith, 0.55) * 0.62 + sunColor * 0.10 * day;
            white = mix(white, vec3(0.075, 0.062, 0.060), night * 0.92); grey = mix(grey, vec3(0.040, 0.034, 0.038), night * 0.92); // lit by the city from below
            vec3 cloud = mix(white, grey, clamp(toward * 0.85 + cover * 0.15, 0.0, 1.0));
            cloud += sunColor * pow(s, 24.0) * (1.0 - cover) * 1.2 * day; // silver lining
            float low = smoothstep(0.012, 0.16, v.y);
            cover *= low; veil *= low * smoothstep(0.0, 0.18, sunDir.y);
            c = mix(c, white, veil * (1.0 - cover)); c = mix(c, cloud, cover * 0.94);
          }
          gl_FragColor = vec4(c + far * (1.0 - cover), 1.0); }`,
    }));
    this.dome.frustumCulled = false; this.dome.renderOrder = -10;
    scene.add(this.dome);
    this.small = new THREE.Scene(); // what glass and paint reflect
    this.small.add(new THREE.Mesh(this.dome.geometry, this.dome.material));
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.reflected = -99;
  }

  set(hour, rain = 0) {
    const angle = ((hour - NOON) / 24) * 2 * Math.PI; // declination 0
    const up = Math.cos(LATITUDE) * Math.cos(angle);
    const dir = this.uniforms.sunDir.value.set(-Math.sin(angle), up, Math.sin(LATITUDE) * Math.cos(angle)).normalize();
    const alt = THREE.MathUtils.radToDeg(Math.asin(dir.y));
    let i = 0;
    while (i < KEYS.length - 2 && alt > KEYS[i + 1].alt) i++;
    const a = KEYS[i], b = KEYS[i + 1], k = THREE.MathUtils.clamp((alt - a.alt) / (b.alt - a.alt), 0, 1);
    const mix = (key) => a[key] + (b[key] - a[key]) * k, u = this.uniforms;
    u.zenith.value.lerpColors(a.z, b.z, k); u.horizon.value.lerpColors(a.h, b.h, k); u.sunColor.value.lerpColors(a.s, b.s, k);
    const night = 1 - THREE.MathUtils.smoothstep(alt, -5, 4);
    u.stars.value = (1 - THREE.MathUtils.smoothstep(alt, -14, -6)) * (1 - rain);
    u.clouds.value = 0.45 + 0.50 * rain;
    for (const [c, dim] of [[u.zenith.value, 0.62], [u.horizon.value, 0.70], [u.sunColor.value, 0.5]]) { // a grey sky
      const l = 0.3 * c.r + 0.55 * c.g + 0.15 * c.b; c.lerp(GREY.setRGB(l * 0.94, l, l * 1.08).multiplyScalar(dim), 0.85 * rain);
    }
    this.sun.color.copy(u.sunColor.value); this.sun.intensity = mix("power") * 1.3 * (1 - 0.93 * rain);
    if (alt > -2) this.sun.position.copy(dir).setY(Math.max(dir.y, 0.03)).multiplyScalar(100);
    else this.sun.position.set(-45, 80, 40); // the moon
    this.air.color.copy(u.zenith.value).lerp(u.horizon.value, 0.6).lerp(new THREE.Color(1, 0.97, 0.92), 0.6 * (1 - night));
    this.air.intensity = mix("ambient") * 1.15;
    this.scene.fog.color.copy(u.horizon.value);
    shared.night.value = night;
    shared.lit.value = night * (hour < 5 || hour >= 23.5 ? 0.05 : hour < 7 ? 0.16 : hour > 22 ? 0.2 : 0.42);
    shared.shops.value = hour > 7 && hour < 21 ? 0.72 : hour < 5 || hour > 23 ? 0.1 : 0.32;
    this.night = night; this.exposure = mix("exposure");
    if (Math.abs(hour - this.reflected) > 0.24 || Math.abs(rain - (this.rained ?? 0)) > 0.2) {
      this.reflected = hour; this.rained = rain;
      this.env?.dispose();
      this.env = this.pmrem.fromScene(this.small, 0, 1, 5000);
      this.scene.environment = this.env.texture;
      this.scene.environmentIntensity = 0.42;
    }
  }
}
