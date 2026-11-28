import * as THREE from 'three';
import { hash2, rng } from './noise.js';
import { getPropGeometry, propMaterial, buildingMaterial, REAL } from './props.js';
import { makeGroundMaterial } from './ground.js';

const TILE = 256;
const BUILDING_COLORS = [0xb8ad9a, 0x8d7a66, 0x9a5a44, 0x7d8590, 0x5f6b78, 0xc8c2b4, 0x6e5a4a, 0xa69a88].map((c) => new THREE.Color(c));

const WHITE = new THREE.Color(1, 1, 1);

export class Terrain {
  constructor(scene, world, opts = {}) {
    this.scene = scene;
    this.world = world;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.tiles = new Map();
    this.radius = opts.radius ?? 5;
    this.propRadius = opts.propRadius ?? 2;
    this.material = makeGroundMaterial(world.biome);
    this.queue = [];
    this.tmpColor = new THREE.Color();
  }

  lodFor(ring) { return ring <= 1 ? 64 : ring <= 2 ? 32 : 16; }

  update(px, pz, budgetMs = 6) {
    const cx = Math.floor(px / TILE), cz = Math.floor(pz / TILE);
    const want = new Map();
    for (let dz = -this.radius; dz <= this.radius; dz++) {
      for (let dx = -this.radius; dx <= this.radius; dx++) {
        const ring = Math.max(Math.abs(dx), Math.abs(dz));
        if (Math.hypot(dx, dz) > this.radius + 0.5) continue;
        want.set(`${cx + dx},${cz + dz}`, { tx: cx + dx, tz: cz + dz, ring });
      }
    }
    for (const [k, t] of this.tiles) {
      if (!want.has(k)) { this.disposeTile(t); this.tiles.delete(k); }
    }
    const jobs = [];
    for (const [k, w] of want) {
      const t = this.tiles.get(k);
      const lod = this.lodFor(w.ring);
      const needProps = w.ring <= this.propRadius;
      if (!t || t.lod !== lod || (needProps && !t.props) || (!needProps && t.props)) jobs.push({ k, ...w, lod, needProps });
    }
    jobs.sort((a, b) => a.ring - b.ring);
    const start = performance.now();
    for (const j of jobs) {
      if (budgetMs !== Infinity && performance.now() - start > budgetMs) break;
      let t = this.tiles.get(j.k);
      if (!t) { t = { tx: j.tx, tz: j.tz }; this.tiles.set(j.k, t); }
      if (t.lod !== j.lod) {
        if (t.mesh) { this.group.remove(t.mesh); t.mesh.geometry.dispose(); }
        t.mesh = this.buildMesh(j.tx, j.tz, j.lod);
        t.lod = j.lod;
        this.group.add(t.mesh);
      }
      if (j.needProps && !t.props) { t.props = this.buildProps(j.tx, j.tz); this.group.add(t.props); }
      if (!j.needProps && t.props) { this.disposeProps(t.props); t.props = null; }
    }
    return jobs.length;
  }

  buildMesh(tx, tz, segs) {
    const w = this.world, biome = w.biome, N = w.N;
    const step = TILE / segs;
    const x0 = tx * TILE, z0 = tz * TILE;
    const G = segs + 3; // 1-cell border for normals
    const H = new Float32Array(G * G);
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) H[j * G + i] = w.height(x0 + (i - 1) * step, z0 + (j - 1) * step);
    const V = segs + 1;
    const count = V * V + 4 * V;
    const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), col = new Float32Array(count * 3);
    const c = this.tmpColor;
    for (let j = 0; j < V; j++) {
      for (let i = 0; i < V; i++) {
        const gi = (j + 1) * G + (i + 1);
        const h = H[gi];
        const x = x0 + i * step, z = z0 + j * step;
        const nx = H[gi - 1] - H[gi + 1], nz = H[gi - G] - H[gi + G], ny = 2 * step;
        const inv = 1 / Math.hypot(nx, ny, nz);
        const v = j * V + i;
        pos[v * 3] = x; pos[v * 3 + 1] = h; pos[v * 3 + 2] = z;
        nor[v * 3] = nx * inv; nor[v * 3 + 1] = ny * inv; nor[v * 3 + 2] = nz * inv;
        const d = w.lateral(x, z);
        biome.color(c, h, ny * inv, d, x, z, N);
        col[v * 3] = c.r; col[v * 3 + 1] = c.g; col[v * 3 + 2] = c.b;
      }
    }
    // Skirts hide cracks between LOD levels.
    const edges = [];
    for (let i = 0; i < V; i++) edges.push(i); // bottom row j=0
    for (let i = 0; i < V; i++) edges.push((V - 1) * V + i);
    for (let j = 0; j < V; j++) edges.push(j * V);
    for (let j = 0; j < V; j++) edges.push(j * V + V - 1);
    const skirtDrop = step * 1.5;
    edges.forEach((src, e) => {
      const v = V * V + e;
      pos[v * 3] = pos[src * 3]; pos[v * 3 + 1] = pos[src * 3 + 1] - skirtDrop; pos[v * 3 + 2] = pos[src * 3 + 2];
      for (let k = 0; k < 3; k++) { nor[v * 3 + k] = nor[src * 3 + k]; col[v * 3 + k] = col[src * 3 + k]; }
    });
    const idx = [];
    for (let j = 0; j < segs; j++) for (let i = 0; i < segs; i++) {
      const a = j * V + i, b = a + 1, cc = a + V, d = cc + 1;
      idx.push(a, cc, b, b, cc, d);
    }
    for (let s = 0; s < 4; s++) {
      for (let i = 0; i < segs; i++) {
        const a = edges[s * V + i], b = edges[s * V + i + 1];
        const a2 = V * V + s * V + i, b2 = a2 + 1;
        idx.push(a, b, a2, b, b2, a2, a, a2, b, b, a2, b2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(count > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.receiveShadow = true;
    return mesh;
  }

  buildProps(tx, tz) {
    const w = this.world, biome = w.biome, N = w.N;
    const group = new THREE.Group();
    const r = rng((tx * 73856093) ^ (tz * 19349663) ^ w.seed);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const col = new THREE.Color();
    const ctx = { x: 0, z: 0, d: 0, h: 0, nY: 1, N };
    const hw = w.hw + (biome.road.sidewalk ?? 0);
    for (const def of biome.props || []) {
      const mats = [], cols = [];
      const tint = new THREE.Color(def.tint ?? 0xffffff);
      for (let n = 0; n < def.count; n++) {
        const x = tx * TILE + r() * TILE, z = tz * TILE + r() * TILE;
        const rot = r() * Math.PI * 2, sc = r(), cv = r();
        const d = w.lateral(x, z);
        if (Math.abs(d) < hw + 3) continue;
        const h = w.height(x, z);
        if (h < w.waterLevel + 0.3 && def.type !== 'rock') continue;
        const e = 1.5;
        const gx = w.height(x + e, z) - h, gz = w.height(x, z + e) - h;
        ctx.x = x; ctx.z = z; ctx.d = d; ctx.h = h; ctx.nY = e / Math.hypot(gx, e, gz);
        if (!def.where(ctx)) continue;
        const size = def.scale[0] + (def.scale[1] - def.scale[0]) * sc;
        if (def.type === 'building') {
          const f = w.roadFrame(z);
          const yaw = Math.atan2(f.sin, f.cos);
          const tall = 0.5 + 0.5 * N.n2(x / 900, z / 900);
          const height = 15 + Math.pow(r(), 2.5) * (60 + 260 * tall) + (Math.abs(d) > 60 ? 20 : 0);
          q.setFromAxisAngle(up, yaw);
          s.set(size, height, def.scale[0] + (def.scale[1] - def.scale[0]) * r());
          p.set(x, h - 1, z);
          col.copy(BUILDING_COLORS[Math.floor(cv * BUILDING_COLORS.length)]);
        } else {
          q.setFromAxisAngle(up, rot);
          s.setScalar(size);
          p.set(x, h - (def.type === 'rock' ? size * 0.15 : 0.1), z);
          col.copy(tint).multiplyScalar(0.8 + cv * 0.4);
        }
        mats.push(m4.compose(p, q, s).clone());
        cols.push(col.clone());
      }
      if (!mats.length) continue;
      const real = REAL[def.type];
      const geo = real ? real.geo : getPropGeometry(def.type);
      const mesh = new THREE.InstancedMesh(geo, real ? real.mat : def.type === 'building' ? buildingMaterial : propMaterial, mats.length);
      mats.forEach((m, i) => { mesh.setMatrixAt(i, m); mesh.setColorAt(i, real ? cols[i].lerp(WHITE, 0.55) : cols[i]); });
      mesh.castShadow = def.type !== 'shrub' && def.type !== 'lupine';
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
    return group;
  }

  disposeProps(g) { this.group.remove(g); g.children.forEach((m) => m.dispose()); }
  disposeTile(t) {
    if (t.mesh) { this.group.remove(t.mesh); t.mesh.geometry.dispose(); }
    if (t.props) this.disposeProps(t.props);
  }
  dispose() {
    this.material.dispose();
    for (const t of this.tiles.values()) this.disposeTile(t);
    this.tiles.clear();
    this.scene.remove(this.group);
    this.material.dispose();
  }
}
