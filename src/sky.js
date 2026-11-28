import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';

export const PALETTES = {
  day: { top: 0x2f6fc4, horizon: 0xbfd8ec, sun: 0xfff4e0, sunI: 3.0, elev: 55, az: 30, hemiSky: 0xbfd8ff, hemiGround: 0x6b5a45, hemiI: 1.1, fog: [80, 1500], exposure: 0.95, stars: 0 },
  golden: { top: 0x3a5f9e, horizon: 0xf6b77a, sun: 0xffb46b, sunI: 3.2, elev: 9, az: -35, hemiSky: 0xffd2a8, hemiGround: 0x5a4636, hemiI: 0.9, fog: [80, 1400], exposure: 1.0, stars: 0 },
  overcast: { top: 0x8a99a6, horizon: 0xcfd6db, sun: 0xf0f0ea, sunI: 1.3, elev: 35, az: 20, hemiSky: 0xdfe6ea, hemiGround: 0x5a5a50, hemiI: 1.6, fog: [40, 900], exposure: 1.0, stars: 0 },
  night: { top: 0x02040c, horizon: 0x1a2440, sun: 0x9fb4ff, sunI: 0.35, elev: 40, az: 120, hemiSky: 0x3a4a80, hemiGround: 0x0a0a10, hemiI: 0.35, fog: [40, 1100], exposure: 1.1, stars: 1 },
};

export function makeSky() {
  const uniforms = {
    uTop: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunColor: { value: new THREE.Color() },
    uStars: { value: 0 },
    uNight: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }`,
    fragmentShader: `
      uniform vec3 uTop, uHorizon, uSunDir, uSunColor; uniform float uStars, uNight; varying vec3 vDir;
      float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164))) * 43758.5453); }
      void main(){
        vec3 d = normalize(vDir);
        float t = clamp(d.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uTop, pow(t, 0.55));
        if (d.y < 0.0) col = uHorizon;
        float s = max(dot(d, normalize(uSunDir)), 0.0);
        col += uSunColor * (pow(s, 8.0) * 0.25 + pow(s, 64.0) * 0.4) * (1.0 - uNight * 0.7);
        col += uSunColor * smoothstep(0.9993, 0.9996, s) * (uNight > 0.5 ? 1.2 : 6.0);
        if (uStars > 0.0 && d.y > 0.0) {
          vec3 g = floor(d * 380.0);
          float st = step(0.9975, h(g));
          col += vec3(st) * uStars * smoothstep(0.0, 0.25, d.y) * (0.5 + 0.5 * h(g + 1.0));
        }
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(4500, 32, 16), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  return { mesh, uniforms };
}

// Physically based (Preetham) sky for daylight palettes.
export const SKY_PARAMS = {
  day: { turbidity: 2.2, rayleigh: 1.1, mieCoefficient: 0.004, mieDirectionalG: 0.82, uGain: 0.62 },
  golden: { turbidity: 4.5, rayleigh: 2.2, mieCoefficient: 0.006, mieDirectionalG: 0.9, uGain: 0.5 },
};
export function makePhysicalSky() {
  const s = new Sky();
  s.scale.setScalar(4400);
  s.frustumCulled = false;
  s.renderOrder = -1;
  s.material.depthWrite = false;
  s.material.uniforms.uGain = { value: 1 };
  s.material.fragmentShader = 'uniform float uGain;\n' + s.material.fragmentShader.replace('gl_FragColor = vec4( retColor, 1.0 );', 'gl_FragColor = vec4( retColor * uGain, 1.0 );');
  return s;
}
