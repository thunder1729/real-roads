import { Noise, smoothstep, lerp } from './noise.js';

// A World binds a biome to a seed and exposes the road + terrain functions.
// The road is a monotonic curve along +Z: x = roadX(z), so lateral offsets are O(1) to compute.
export class World {
  constructor(biome, seed) {
    this.biome = biome;
    this.seed = seed;
    this.N = new Noise(seed);
    this.R = new Noise(seed * 7 + 13);
    this.hw = biome.road.hw;
    this.x0 = 0;
    this.x0 = this.roadX(0);
    this.blend = biome.road.blend ?? 40;
    this.shoulder = biome.road.shoulder ?? 5;
    this.waterLevel = biome.water ? biome.water.level ?? 0 : -Infinity;
  }

  roadX(z) {
    let x = 0;
    const xs = this.biome.road.xs;
    for (let i = 0; i < xs.length; i++) x += xs[i][0] * this.R.n1(z / xs[i][1] + i * 17.31);
    return x - this.x0;
  }

  roadY(z) { return this.biome.road.y(z, this.R); }

  roadSlope(z) { return (this.roadX(z + 0.5) - this.roadX(z - 0.5)); }

  // Returns heading info for the road at z: tangent (sin, cos) of yaw angle.
  roadFrame(z, out = {}) {
    const s = this.roadSlope(z);
    const inv = 1 / Math.sqrt(1 + s * s);
    out.x = this.roadX(z);
    out.y = this.roadY(z);
    out.z = z;
    out.sin = s * inv; // tangent = (sin, 0, cos)
    out.cos = inv;
    return out;
  }

  // Signed lateral distance from the road centerline (positive = +X side when facing +Z, i.e. driver's left).
  lateral(x, z) {
    const s = this.roadSlope(z);
    return (x - this.roadX(z)) / Math.sqrt(1 + s * s);
  }

  natural(x, z, d, ry) { return this.biome.natural(x, z, d, ry, this.N); }

  height(x, z) {
    const s = this.roadSlope(z);
    const d = (x - this.roadX(z)) / Math.sqrt(1 + s * s);
    const ry = this.roadY(z);
    const nat = this.biome.natural(x, z, d, ry, this.N);
    if (this.biome.road.bridge) return nat;
    const ad = Math.abs(d);
    const hw = this.hw;
    if (ad < hw) return ry - 0.3;
    const sh = hw + this.shoulder;
    if (ad < sh) return ry - 0.3 + 0.15 * (ad - hw) / this.shoulder;
    const t = smoothstep(sh, sh + this.blend, ad);
    return lerp(ry - 0.15, nat, t);
  }

  // Drivable surface height (road deck where on the road).
  surface(x, z) {
    const d = this.lateral(x, z);
    if (Math.abs(d) <= this.hw + 0.2) return this.roadY(z);
    return this.height(x, z);
  }
}
