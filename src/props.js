import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { tex, texAvg } from './ground.js';

function colored(geo, hex) {
  geo = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(hex);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'color'].includes(k)) geo.deleteAttribute(k);
  return geo;
}

function jitter(geo, amt, seed = 1) {
  const p = geo.attributes.position;
  const key = (x, y, z) => `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
  const map = new Map();
  let s = seed;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647 - 0.5; };
  for (let i = 0; i < p.count; i++) {
    const k = key(p.getX(i), p.getY(i), p.getZ(i));
    if (!map.has(k)) map.set(k, [r() * amt, r() * amt, r() * amt]);
    const o = map.get(k);
    p.setXYZ(i, p.getX(i) + o[0], p.getY(i) + o[1], p.getZ(i) + o[2]);
  }
  geo.computeVertexNormals();
  return geo;
}

const TRUNK = 0x6b4f35;

// Conifer built from drooping, jagged branch whorls (reads as a real spruce/fir silhouette).
function conifer(tiers, width, trunkH, seed) {
  let sd = seed;
  const r = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  const pos = [], col = [], idx = [];
  const add = (x, y, z, c) => { pos.push(x, y, z); col.push(c, c * 1.04, c * 0.95); return pos.length / 3 - 1; };
  for (let k = 0; k < tiers; k++) {
    const t = k / (tiers - 1);
    const y = trunkH + (1 - trunkH) * Math.pow(t, 0.9);
    const rad = width * Math.pow(1 - t, 0.85) * (0.85 + r() * 0.3) + 0.015;
    const n = 9, rot = r() * 6.28;
    const top = add(0, y + 0.06 + (1 - t) * 0.04, 0, 0.55);
    const ring = [];
    for (let i = 0; i < n * 2; i++) {
      const a = rot + (i / (n * 2)) * Math.PI * 2;
      const tip = i % 2 === 0, rr = rad * (tip ? 0.9 + r() * 0.25 : 0.45);
      ring.push(add(Math.sin(a) * rr, y - (tip ? rad * 0.55 : rad * 0.2), Math.cos(a) * rr, tip ? 1.0 : 0.7));
    }
    for (let i = 0; i < ring.length; i++) idx.push(top, ring[i], ring[(i + 1) % ring.length]);
    const under = add(0, y - rad * 0.3, 0, 0.35);
    for (let i = 0; i < ring.length; i++) idx.push(under, ring[(i + 1) % ring.length], ring[i]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const trunk = colored(new THREE.CylinderGeometry(0.012, 0.035, trunkH + 0.3, 6).translate(0, (trunkH + 0.3) / 2, 0), TRUNK);
  return mergeGeometries([trunk, g.toNonIndexed()]);
}
function pine() { return conifer(9, 0.34, 0.22, 3); }
function fir() { return conifer(13, 0.19, 0.12, 7); }
function cypress() {
  const parts = [colored(new THREE.CylinderGeometry(0.02, 0.03, 0.12, 5).translate(0, 0.06, 0), TRUNK)];
  const body = new THREE.SphereGeometry(0.5, 8, 6).scale(0.14, 0.95, 0.14).translate(0, 0.53, 0);
  parts.push(colored(jitter(body, 0.03, 7), 0xffffff));
  return mergeGeometries(parts);
}
function olive() {
  const parts = [colored(new THREE.CylinderGeometry(0.05, 0.08, 0.45, 5).translate(0, 0.22, 0), TRUNK)];
  const lobes = [[0, 0.68, 0, 0.3], [0.22, 0.6, 0.08, 0.22], [-0.2, 0.62, -0.1, 0.24], [0.05, 0.62, 0.24, 0.2], [-0.06, 0.6, -0.25, 0.2], [0.1, 0.84, -0.05, 0.2]];
  lobes.forEach(([x, y, z, rr], i) => parts.push(colored(jitter(new THREE.IcosahedronGeometry(rr, 2).scale(1, 0.8, 1).translate(x, y, z), rr * 0.25, 3 + i), i % 2 ? 0xe8f0e0 : 0xffffff)));
  return mergeGeometries(parts);
}
function shrub() { return colored(jitter(new THREE.IcosahedronGeometry(0.5, 2).scale(1, 0.6, 1).translate(0, 0.2, 0), 0.18, 5), 0xffffff); }
function rock() { return colored(jitter(new THREE.DodecahedronGeometry(0.5, 1).scale(1, 0.6, 0.8).translate(0, 0.15, 0), 0.25, 11), 0xffffff); }
function lupine() {
  const parts = [];
  for (let i = 0; i < 5; i++) {
    const a = i * 1.3, r = 0.25 * (i % 3);
    parts.push(colored(new THREE.ConeGeometry(0.07, 0.5, 5).translate(Math.cos(a) * r, 0.35, Math.sin(a) * r), i % 2 ? 0x7a5cc9 : 0x9a6ad9));
    parts.push(colored(new THREE.CylinderGeometry(0.015, 0.015, 0.2, 3).translate(Math.cos(a) * r, 0.1, Math.sin(a) * r), 0x4f7a2e));
  }
  return mergeGeometries(parts);
}
function palm() {
  const parts = [];
  let x = 0, y = 0;
  for (let i = 0; i < 6; i++) {
    const seg = new THREE.CylinderGeometry(0.025, 0.032, 0.16, 6).translate(0, 0.08, 0).rotateZ(-0.06 * i).translate(x, y, 0);
    parts.push(colored(seg, i % 2 ? 0x8a7050 : 0x7a6045));
    x += Math.sin(0.06 * i) * 0.16; y += Math.cos(0.06 * i) * 0.16;
  }
  for (let i = 0; i < 8; i++) {
    const f = new THREE.ConeGeometry(0.06, 0.55, 4).scale(1, 1, 0.25).rotateZ(-Math.PI / 2 - 0.5).translate(0.27, -0.05, 0).rotateY((i / 8) * Math.PI * 2).translate(x, y, 0);
    parts.push(colored(f, i % 2 ? 0x3f7a2a : 0x4d8a30));
  }
  parts.push(colored(new THREE.IcosahedronGeometry(0.05, 0).translate(x, y - 0.02, 0), 0x6b5a2a));
  return mergeGeometries(parts);
}
function house() {
  const walls = colored(new THREE.BoxGeometry(1, 0.6, 0.7).translate(0, 0.3, 0), 0xeadcc0);
  const roof = colored(new THREE.ConeGeometry(0.72, 0.35, 4).rotateY(Math.PI / 4).scale(1, 1, 0.75).translate(0, 0.775, 0), 0xb4563a);
  const door = colored(new THREE.BoxGeometry(0.15, 0.25, 0.02).translate(0, 0.125, 0.355), 0x5a3f2a);
  return mergeGeometries([walls, roof, door]);
}
function streetlight() {
  const pole = colored(new THREE.CylinderGeometry(0.06, 0.09, 8, 6).translate(0, 4, 0), 0x3a3d40);
  const arm = colored(new THREE.BoxGeometry(0.08, 0.08, 2.2).translate(0, 7.9, 1.05), 0x3a3d40);
  const head = colored(new THREE.BoxGeometry(0.35, 0.15, 0.7).translate(0, 7.85, 2.05), 0x2a2c2e);
  return mergeGeometries([pole, arm, head]);
}
function building() {
  const g = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  g.deleteAttribute('uv');
  return g;
}

export const PROP_GEOMETRY = {};
const builders = { pine, fir, cypress, olive, shrub, rock, lupine, palm, house, streetlight, building };
export function getPropGeometry(type) {
  if (!PROP_GEOMETRY[type]) {
    let g = builders[type]();
    if (!['building', 'house', 'streetlight', 'pine', 'fir'].includes(type)) {
      // Smooth normals so foliage reads as rounded masses rather than facets.
      g.deleteAttribute('normal');
      g = mergeVertices(g, 0.02);
      g.computeVertexNormals();
    }
    PROP_GEOMETRY[type] = g;
  }
  return PROP_GEOMETRY[type];
}

// Heights relative to footprint scale: building handled separately.
export const PROP_ASPECT = { pine: 1, fir: 1, cypress: 1, olive: 1, shrub: 1, rock: 1, lupine: 1, palm: 1, house: 1, streetlight: 1 };

export const propMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
// Triplanar photo detail (leaf litter / bark) over the procedural vertex colours.
const propDetail = { tDet: { value: tex('forest_floor') }, nDet: { value: tex('forest_floor', 'nor') }, aDet: { value: texAvg('forest_floor') } };
propMaterial.onBeforeCompile = (s) => {
  Object.assign(s.uniforms, propDetail);
  s.vertexShader = s.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vPW; varying vec3 vPN;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 pw = vec4(transformed, 1.0); vec3 pn = objectNormal;
      #ifdef USE_INSTANCING
        pw = instanceMatrix * pw; pn = mat3(instanceMatrix) * pn;
      #endif
      vPW = (modelMatrix * pw).xyz; vPN = normalize(mat3(modelMatrix) * pn);`);
  s.fragmentShader = s.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vPW; varying vec3 vPN; uniform sampler2D tDet, nDet; uniform vec3 aDet;')
    .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 pn = normalize(vPN); vec3 tw = pow(abs(pn), vec3(4.0)); tw /= tw.x + tw.y + tw.z;
      vec3 q = vPW / 1.6;
      vec3 det = texture2D(tDet, q.zy).rgb * tw.x + texture2D(tDet, q.xz).rgb * tw.y + texture2D(tDet, q.xy).rgb * tw.z;
      float fadeD = smoothstep(150.0, 400.0, distance(vPW, cameraPosition));
      diffuseColor.rgb *= mix(mix(vec3(1.0), clamp(det / aDet, 0.3, 1.8), 0.7) * 0.85, vec3(1.0), fadeD);`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      {
        vec3 pn2 = normalize(vPN); vec3 w2 = pow(abs(pn2), vec3(4.0)); w2 /= w2.x + w2.y + w2.z; vec3 q2 = vPW / 1.6;
        vec3 a = texture2D(nDet, q2.zy).xyz * 2.0 - 1.0, b = texture2D(nDet, q2.xz).xyz * 2.0 - 1.0, c = texture2D(nDet, q2.xy).xyz * 2.0 - 1.0;
        vec3 nb = normalize(vec3(pn2.x, pn2.y + a.y, pn2.z + a.x) * w2.x + vec3(pn2.x + b.x, pn2.y, pn2.z - b.y) * w2.y + vec3(pn2.x + c.x, pn2.y + c.y, pn2.z) * w2.z);
        normal = normalize((viewMatrix * vec4(nb, 0.0)).xyz);
      }`);
};

// Buildings: procedural windows computed in-shader from object-space coordinates.
export const buildingUniforms = { uNight: { value: 0 } };
export const buildingMaterial = new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0.1 });
buildingMaterial.onBeforeCompile = (shader) => {
  shader.uniforms.uNight = buildingUniforms.uNight;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vLocal; varying vec3 vLNormal; varying float vSeed;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
      vLocal = position * sc; vLNormal = normal; vSeed = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
      uniform float uNight; varying vec3 vLocal; varying vec3 vLNormal; varying float vSeed;
      float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float isWall = 1.0 - step(0.5, abs(vLNormal.y));
      float hx = abs(vLNormal.x) > 0.5 ? vLocal.z : vLocal.x;
      vec2 cell = vec2(hx / (2.6 + vSeed * 1.2), vLocal.y / 3.6);
      vec2 f = fract(cell);
      float win = step(0.18, f.x) * step(f.x, 0.82) * step(0.25, f.y) * step(f.y, 0.85) * isWall * step(3.0, vLocal.y);
      float lit = step(0.55 - 0.15 * vSeed, h21(floor(cell) + vSeed * 31.0 + vLNormal.xz * 7.0));
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.08, 0.1, 0.13), vec3(0.35, 0.45, 0.55), (1.0 - uNight) * 0.6), win * 0.85);
      totalEmissiveRadiance += win * lit * uNight * vec3(1.0, 0.78, 0.45) * 1.4;`);
};

// Photoscanned CC0 models (Poly Haven) that replace procedural props once loaded.
export const REAL = {};
const REAL_SOURCES = { rock: 'boulder_01', boulder: 'namaqualand_boulder_02' };
export async function loadRealProps(base) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  await Promise.all(Object.entries(REAL_SOURCES).map(async ([type, file]) => {
    try {
      const gltf = await loader.loadAsync(`${base}models/props/${file}.glb`);
      let mesh = null;
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
      const geo = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
      geo.computeBoundingBox();
      const b = geo.boundingBox, size = b.getSize(new THREE.Vector3());
      const s = 1 / Math.max(size.x, size.z);
      geo.translate(-(b.min.x + b.max.x) / 2, -b.min.y - size.y * 0.12, -(b.min.z + b.max.z) / 2).scale(s, s, s);
      const mat = mesh.material.clone();
      mat.vertexColors = false;
      REAL[type] = { geo, mat };
    } catch (e) { console.warn('prop load failed', file, e); }
  }));
}
