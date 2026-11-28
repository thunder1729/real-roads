import * as THREE from 'three';
import { getPropGeometry, propMaterial, REAL } from './props.js';
import { rng } from './noise.js';
import { tex, texAvg } from './ground.js';

const CHUNK = 128;
const STEP = 2;
const TEX_LEN = 12;

function makeRoadTexture(type, hw) {
  const W = 512, H = 512;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  g.fillStyle = '#3a3b3e';
  g.fillRect(0, 0, W, H);
  const img = g.getImageData(0, 0, W, H);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 26;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  const px = (m) => (m / (2 * hw)) * W; // meters across -> pixels
  const py = (m) => (m / TEX_LEN) * H;
  const lineW = px(0.15);
  const white = 'rgba(235,235,230,0.92)', yellow = 'rgba(232,184,48,0.95)';
  const edge = (off) => { g.fillStyle = white; g.fillRect(px(off) - lineW / 2, 0, lineW, H); };
  edge(0.35); edge(2 * hw - 0.35);
  const c = W / 2;
  if (type === 'yellow' || type === 'avenue') {
    g.fillStyle = yellow;
    g.fillRect(c - lineW * 1.8, 0, lineW, H);
    g.fillRect(c + lineW * 0.8, 0, lineW, H);
  } else {
    g.fillStyle = white;
    g.fillRect(c - lineW / 2, 0, lineW, py(4));
  }
  if (type === 'avenue') {
    g.fillStyle = white;
    for (const off of [hw / 2, hw * 1.5]) g.fillRect(px(off) - lineW / 2, 0, lineW, py(3));
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export class Road {
  constructor(scene, world, renderer) {
    this.scene = scene;
    this.world = world;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.chunks = new Map();
    this.arc = new Map([[0, 0]]);
    const roadTex = makeRoadTexture(world.biome.road.line, world.hw);
    roadTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const nor = tex('asphalt_02', 'nor', false);
    nor.repeat.set(world.hw * 2 / 3.5, TEX_LEN / 3.5);
    this.material = new THREE.MeshStandardMaterial({ map: roadTex, normalMap: nor, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 0.88, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    const asph = { tAsph: { value: tex('asphalt_02') }, aAsph: { value: texAvg('asphalt_02') }, uRep: { value: new THREE.Vector2(world.hw * 2 / 3.5, TEX_LEN / 3.5) } };
    this.material.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, asph);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D tAsph; uniform vec3 aAsph; uniform vec2 uRep;')
        .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= clamp(texture2D(tAsph, vMapUv * uRep).rgb / aAsph, 0.0, 2.0);');
    };
    this.extraMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.2, side: THREE.DoubleSide });
    this.bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff1c9 });
    this.range = 1400;
  }

  chunkLen(k) {
    const w = this.world;
    let s = 0, px = w.roadX(k * CHUNK);
    for (let z = k * CHUNK + STEP; z <= (k + 1) * CHUNK; z += STEP) { const x = w.roadX(z); s += Math.hypot(x - px, STEP); px = x; }
    return s;
  }

  arcStart(k) {
    if (this.arc.has(k)) return this.arc.get(k);
    if (k > 0) { let j = k; while (!this.arc.has(j)) j--; for (; j < k; j++) this.arc.set(j + 1, this.arc.get(j) + this.chunkLen(j)); }
    else { let j = k; while (!this.arc.has(j)) j++; for (; j > k; j--) this.arc.set(j - 1, this.arc.get(j) - this.chunkLen(j - 1)); }
    return this.arc.get(k);
  }

  update(pz, budget = 3) {
    const k0 = Math.floor((pz - this.range) / CHUNK), k1 = Math.floor((pz + this.range) / CHUNK);
    for (const [k, c] of this.chunks) if (k < k0 - 1 || k > k1 + 1) { this.disposeChunk(c); this.chunks.delete(k); }
    const ck = Math.floor(pz / CHUNK);
    const order = [];
    for (let k = k0; k <= k1; k++) if (!this.chunks.has(k)) order.push(k);
    order.sort((a, b) => Math.abs(a - ck) - Math.abs(b - ck));
    for (let i = 0; i < Math.min(budget, order.length); i++) {
      const c = this.buildChunk(order[i]);
      this.chunks.set(order[i], c);
      this.group.add(c);
    }
  }

  buildChunk(k) {
    const w = this.world, b = w.biome, hw = w.hw;
    const group = new THREE.Group();
    const n = CHUNK / STEP + 1;
    const pos = [], uv = [], idx = [];
    const f = {};
    let s = this.arcStart(k), prevX = null;
    const frames = [];
    for (let i = 0; i < n; i++) {
      const z = k * CHUNK + i * STEP;
      w.roadFrame(z, f);
      if (prevX !== null) s += Math.hypot(f.x - prevX, STEP);
      prevX = f.x;
      const nx = f.cos, nz = -f.sin;
      frames.push({ x: f.x, y: f.y, z, nx, nz, sin: f.sin, cos: f.cos, s });
      for (const side of [-1, 1]) {
        const vx = f.x + nx * hw * side, vz = z + nz * hw * side;
        pos.push(vx, w.roadY(vz), vz);
        uv.push(side < 0 ? 0 : 1, s / TEX_LEN);
      }
    }
    for (let i = 0; i < n - 1; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.receiveShadow = true;
    group.add(mesh);

    // Extra strips: sidewalks, guard rails, bridge deck.
    const ep = [], ec = [], ei = [];
    const strip = (fn, color) => {
      const c = new THREE.Color(color);
      const base = ep.length / 3;
      for (let i = 0; i < n; i++) {
        const [a, bb] = fn(frames[i]);
        ep.push(...a, ...bb);
        ec.push(c.r, c.g, c.b, c.r, c.g, c.b);
      }
      for (let i = 0; i < n - 1; i++) { const a = base + i * 2; ei.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    };
    const at = (fr, d, dy) => { const x = fr.x + fr.nx * d, z = fr.z + fr.nz * d; return [x, w.roadY(z) + dy, z]; };
    const sw = b.road.sidewalk;
    if (sw) {
      for (const side of [-1, 1]) {
        strip((fr) => [at(fr, side * hw, 0), at(fr, side * hw, 0.18)], 0x9a9790);
        strip((fr) => [at(fr, side * hw, 0.18), at(fr, side * (hw + sw), 0.18)], 0xa8a49b);
      }
    }
    const guard = b.road.guard;
    if (guard) {
      const sides = guard === 'both' ? [-1, 1] : guard === 'right' ? [-1] : [1];
      const bridge = b.road.bridge;
      for (const side of sides) {
        const d = side * (hw + (bridge ? 0.2 : 0.6));
        if (bridge) {
          strip((fr) => [at(fr, d, 0), at(fr, d, 0.9)], 0xc9c4b8);
          strip((fr) => [at(fr, d, 0.9), at(fr, d + side * 0.4, 0.9)], 0xd6d1c4);
        } else {
          strip((fr) => [at(fr, d, 0.45), at(fr, d, 0.8)], 0xb8bcc0);
        }
      }
    }
    if (b.road.bridge) {
      for (const side of [-1, 1]) strip((fr) => [at(fr, side * (hw + 0.6), 0), at(fr, side * (hw + 0.6), -1.3)], 0xbdb8ac);
      strip((fr) => [at(fr, -(hw + 0.6), -1.3), at(fr, hw + 0.6, -1.3)], 0x9f9a8f);
      strip((fr) => [at(fr, -(hw + 0.6), 0), at(fr, -hw, 0)], 0xbdb8ac);
      strip((fr) => [at(fr, hw, 0), at(fr, hw + 0.6, 0)], 0xbdb8ac);
    }
    if (ep.length) {
      const g2 = new THREE.BufferGeometry();
      g2.setAttribute('position', new THREE.Float32BufferAttribute(ep, 3));
      g2.setAttribute('color', new THREE.Float32BufferAttribute(ec, 3));
      g2.setIndex(ei);
      g2.computeVertexNormals();
      const m2 = new THREE.Mesh(g2, this.extraMat);
      m2.receiveShadow = true; m2.castShadow = true;
      group.add(m2);
    }

    // Instanced items: posts, pillars, roadside props.
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const addInstanced = (geo, mat, list, shadow = true) => {
      if (!list.length) return;
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((it, i) => { im.setMatrixAt(i, it.m); if (it.c) im.setColorAt(i, it.c); });
      im.castShadow = shadow; im.receiveShadow = true;
      im.computeBoundingSphere();
      group.add(im);
    };
    const sampleAtS = (target) => {
      for (let i = 0; i < n - 1; i++) if (frames[i + 1].s >= target) {
        const a = frames[i], c = frames[i + 1], t = (target - a.s) / (c.s - a.s || 1);
        return { x: a.x + (c.x - a.x) * t, z: a.z + (c.z - a.z) * t, nx: a.nx, nz: a.nz, sin: a.sin, cos: a.cos };
      }
      return null;
    };
    const s0 = frames[0].s, s1 = frames[n - 1].s;
    if (guard && !b.road.bridge) {
      const sides = guard === 'both' ? [-1, 1] : guard === 'right' ? [-1] : [1];
      const posts = [];
      for (let ss = Math.ceil(s0 / 4) * 4; ss < s1; ss += 4) {
        const fr = sampleAtS(ss); if (!fr) continue;
        for (const side of sides) {
          const x = fr.x + fr.nx * side * (hw + 0.65), z = fr.z + fr.nz * side * (hw + 0.65);
          posts.push({ m: m4.compose(p.set(x, w.roadY(z) - 0.2, z), q.identity(), sc.set(1, 1, 1)).clone() });
        }
      }
      if (!this.postGeo) this.postGeo = new THREE.BoxGeometry(0.12, 1.0, 0.12).translate(0, 0.5, 0);
      if (!this.postMat) this.postMat = new THREE.MeshStandardMaterial({ color: 0x8a8d90, metalness: 0.4, roughness: 0.6 });
      addInstanced(this.postGeo, this.postMat, posts, false);
    }
    if (b.road.bridge) {
      const pil = [];
      for (let ss = Math.ceil(s0 / 32) * 32; ss < s1; ss += 32) {
        const fr = sampleAtS(ss); if (!fr) continue;
        const top = w.roadY(fr.z) - 1.3, bot = w.height(fr.x, fr.z) - 1;
        if (top - bot < 0.5) continue;
        q.setFromAxisAngle(up, Math.atan2(fr.sin, fr.cos));
        pil.push({ m: m4.compose(p.set(fr.x, bot, fr.z), q, sc.set(hw * 1.6, top - bot, 1.4)).clone() });
      }
      if (!this.pillarGeo) this.pillarGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
      if (!this.pillarMat) this.pillarMat = new THREE.MeshStandardMaterial({ color: 0xb5b0a4, roughness: 0.9 });
      addInstanced(this.pillarGeo, this.pillarMat, pil);
    }
    for (const rs of b.roadside || []) {
      const items = [], bulbs = [];
      const r = rng(k * 9176 + 7);
      const sides = rs.side === 'both' ? [-1, 1] : rs.side === 'right' ? [-1] : [1];
      for (let ss = Math.ceil(s0 / rs.spacing) * rs.spacing; ss < s1; ss += rs.spacing) {
        const fr = sampleAtS(ss); if (!fr) continue;
        if (rs.when && !rs.when(fr.z, w.R)) continue;
        for (const side of sides) {
          const d = side * (hw + (b.road.sidewalk ?? 0) + rs.offset);
          const x = fr.x + fr.nx * d, z = fr.z + fr.nz * d;
          const y = b.road.bridge || rs.type === 'streetlight' ? w.roadY(z) + (b.road.sidewalk ? 0.18 : 0) : w.height(x, z) - 0.1;
          const yaw = Math.atan2(-side * fr.nx, -side * fr.nz);
          q.setFromAxisAngle(up, yaw);
          const size = rs.scale ? rs.scale[0] + (rs.scale[1] - rs.scale[0]) * r() : 1;
          items.push({ m: m4.compose(p.set(x, y, z), q, sc.setScalar(size)).clone(), c: new THREE.Color(rs.tint ?? 0xffffff).multiplyScalar(0.85 + r() * 0.3) });
          if (rs.type === 'streetlight') {
            const bx = x - side * fr.nx * 2.05, bz = z - side * fr.nz * 2.05;
            bulbs.push({ m: m4.compose(p.set(bx, y + 7.75, bz), q, sc.set(1, 1, 1)).clone() });
          }
        }
      }
      const real = REAL[rs.type];
      addInstanced(real ? real.geo : getPropGeometry(rs.type), real ? real.mat : propMaterial, items);
      if (bulbs.length) {
        if (!this.bulbGeo) this.bulbGeo = new THREE.BoxGeometry(0.28, 0.06, 0.6);
        addInstanced(this.bulbGeo, this.bulbMat, bulbs, false);
      }
    }
    return group;
  }

  disposeChunk(c) {
    this.group.remove(c);
    c.traverse((o) => { if (o.isInstancedMesh) o.dispose(); else if (o.isMesh) o.geometry.dispose(); });
  }

  dispose() {
    for (const c of this.chunks.values()) this.disposeChunk(c);
    this.chunks.clear();
    this.scene.remove(this.group);
    this.material.map.dispose();
    this.material.normalMap.dispose();
    this.material.dispose();
    this.extraMat.dispose();
  }
}
