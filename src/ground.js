import * as THREE from 'three';

const loader = new THREE.TextureLoader();
const cache = new Map();
let maxAniso = 8;
export function setMaxAnisotropy(a) { maxAniso = a; }

// Average colour of each albedo map, so textures can add photographic detail on top of the biome's macro colour.
const avg = new Map();
function measure(name, img) {
  const c = document.createElement('canvas'); c.width = c.height = 8;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0, 8, 8);
  const d = g.getImageData(0, 0, 8, 8).data; let r = 0, gg = 0, b = 0;
  for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; }
  const n = d.length / 4, lin = (v) => Math.pow(v / n / 255, 2.2);
  avg.get(name).set(lin(r), lin(gg), lin(b));
}

export function tex(name, kind = 'diff', shared = true) {
  const key = `${name}_${kind}`;
  if (shared && cache.has(key)) return cache.get(key);
  if (kind === 'diff') avg.set(name, new THREE.Vector3(0.3, 0.3, 0.3));
  const t = loader.load(`./textures/${key}.webp`, (t) => { if (kind === 'diff') measure(name, t.image); });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = kind === 'diff' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = maxAniso;
  if (shared) cache.set(key, t);
  return t;
}
export const texAvg = (name) => { tex(name); return avg.get(name); };

const DEFAULT = { flat: 'leafy_grass', steep: 'cliff_side', scale: 6, raw: 0.3 };

export function makeGroundMaterial(biome) {
  const g = { ...DEFAULT, ...(biome.ground || {}) };
  const snow = g.snow || g.flat;
  const uniforms = {
    tFlat: { value: tex(g.flat) }, nFlat: { value: tex(g.flat, 'nor') }, aFlat: { value: texAvg(g.flat) },
    tSteep: { value: tex(g.steep) }, nSteep: { value: tex(g.steep, 'nor') }, aSteep: { value: texAvg(g.steep) },
    tSnow: { value: tex(snow) }, nSnow: { value: tex(snow, 'nor') }, aSnow: { value: texAvg(snow) },
    uSnow: { value: g.snow ? 1 : 0 }, uScale: { value: g.scale }, uRaw: { value: g.raw },
  };
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWNor;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vWNor = normalize(mat3(modelMatrix) * objectNormal);');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vWPos; varying vec3 vWNor;
uniform sampler2D tFlat, nFlat, tSteep, nSteep, tSnow, nSnow;
uniform vec3 aFlat, aSteep, aSnow; uniform float uSnow, uScale, uRaw;
vec3 gN; float gRock; float gSnowW;
// Two scales per texture hide tiling; triplanar projection for cliffs.
vec4 sampleTop(sampler2D t, vec2 p) { return mix(texture2D(t, p / uScale), texture2D(t, p / (uScale * 4.37) + 0.31), 0.35); }
vec4 sampleTri(sampler2D t, vec3 p, vec3 w) {
  return texture2D(t, p.zy / (uScale * 3.5)) * w.x + texture2D(t, p.xz / (uScale * 3.5)) * w.y + texture2D(t, p.xy / (uScale * 3.5)) * w.z;
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec3 n = normalize(vWNor);
  vec3 w = pow(abs(n), vec3(4.0)); w /= (w.x + w.y + w.z);
  float lum = dot(vColor.rgb, vec3(0.333));
  float sat = max(vColor.r, max(vColor.g, vColor.b)) - min(vColor.r, min(vColor.g, vColor.b));
  gSnowW = uSnow * smoothstep(0.55, 0.75, lum) * (1.0 - smoothstep(0.08, 0.2, sat));
  gRock = smoothstep(0.86, 0.62, n.y) * (1.0 - gSnowW);
  float grassW = 1.0 - gRock - gSnowW;
  vec3 cF = sampleTop(tFlat, vWPos.xz).rgb, cR = sampleTri(tSteep, vWPos, w).rgb, cS = sampleTop(tSnow, vWPos.xz).rgb;
  vec3 detail = cF / aFlat * grassW + cR / aSteep * gRock + cS / aSnow * gSnowW;
  vec3 raw = cF * grassW + cR * gRock + cS * gSnowW;
  float fade = smoothstep(500.0, 1100.0, distance(vWPos, cameraPosition));
  vec3 macro = diffuseColor.rgb;
  diffuseColor.rgb = mix(mix(macro * clamp(detail, 0.0, 2.5), raw * (0.6 + 0.8 * macro / max(vec3(0.05), (aFlat + aSteep) * 0.5)) * 0.5 + raw * 0.5, uRaw), macro, fade);
  vec3 tnF = sampleTop(nFlat, vWPos.xz).xyz * 2.0 - 1.0;
  vec3 tnS = sampleTop(nSnow, vWPos.xz).xyz * 2.0 - 1.0;
  vec3 tnRx = texture2D(nSteep, vWPos.zy / (uScale * 3.5)).xyz * 2.0 - 1.0;
  vec3 tnRy = texture2D(nSteep, vWPos.xz / (uScale * 3.5)).xyz * 2.0 - 1.0;
  vec3 tnRz = texture2D(nSteep, vWPos.xy / (uScale * 3.5)).xyz * 2.0 - 1.0;
  vec3 top = normalize(vec3(n.x + tnF.x * grassW + tnS.x * gSnowW, n.y, n.z - tnF.y * grassW - tnS.y * gSnowW));
  vec3 rx = vec3(n.x, n.y + tnRx.y, n.z + tnRx.x), ry = vec3(n.x + tnRy.x, n.y, n.z - tnRy.y), rz = vec3(n.x + tnRz.x, n.y + tnRz.y, n.z);
  vec3 rock = normalize(rx * w.x + ry * w.y + rz * w.z);
  gN = normalize(mix(mix(top, rock, gRock), n, fade));
}`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize((viewMatrix * vec4(gN, 0.0)).xyz);');
  };
  return mat;
}
