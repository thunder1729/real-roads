import { Color } from 'three';
import { smoothstep, lerp, hash2 } from './noise.js';

const C = (hex) => new Color(hex);
const mix = (out, a, b, t) => out.copy(a).lerp(b, Math.min(1, Math.max(0, t)));

// ---------- Big Sur ----------
const bs = {
  sand: C(0xcdb88f), wetRock: C(0x4a4038), golden: C(0xb59a5a), chap: C(0x5d6b34), rock: C(0x7a6d5e), dark: C(0x3f4a26),
};
// ---------- NYC ----------
const ny = { ground: C(0x55565a), park: C(0x4f7a35), path: C(0x8a8579) };
// ---------- Utah ----------
const ut = { sand: C(0xc9733f), sand2: C(0xd99a62), rockA: C(0xa2482a), rockB: C(0xc96f43), top: C(0x9a7a4a) };
// ---------- Alps ----------
const al = { meadow: C(0x6f9a3c), meadow2: C(0x4d7a2c), forest: C(0x355a24), rock: C(0x8a8a86), snow: C(0xf4f7fb) };
// ---------- PNW ----------
const pn = { moss: C(0x3d5a26), floor: C(0x4d4430), fern: C(0x2f4d1e), rock: C(0x5e605a) };
// ---------- Iceland ----------
const ic = { moss: C(0x6f8240), lava: C(0x26262a), sand: C(0x1c1c1f), snow: C(0xeef2f5), grass: C(0x8c9a4c) };
// ---------- Tuscany ----------
const tu = {
  fields: [C(0xd6b35f), C(0x8ea04a), C(0x9b7a4c), C(0xc9a84a), C(0x6e8f3a), C(0xb88f55)],
  rock: C(0x9c8a6c),
};
// ---------- Keys ----------
const fk = { deep: C(0x1f8c9a), shallow: C(0x7fd3c4), sand: C(0xf0e2c0), green: C(0x5f8f3a) };

export const BIOMES = [
  {
    id: 'bigsur',
    name: 'Big Sur',
    ground: { flat: 'withered_grass', steep: 'cliff_side', scale: 5 },
    region: 'California, USA',
    tagline: 'Hairpin cliffs above the Pacific on Highway 1.',
    card: ['#f7a35c', '#f3c98b', '#4d7fa3', '#b59a5a'],
    time: 'golden',
    road: { hw: 4.2, line: 'yellow', guard: 'right', xs: [[260, 700], [70, 180], [12, 45]],
      y: (z, R) => 75 + 30 * R.n1(z / 900 + 3.1) + 8 * R.n1(z / 220 + 7.7) },
    water: { level: 0, color: 0x1d5f80, opacity: 0.92 },
    ambience: 'ocean',
    natural(x, z, d, ry, N) {
      if (d < 0) {
        const a = -d;
        const coast = 75 + 45 * N.n2(z / 400, 1.3);
        const t = smoothstep(6, coast, a);
        let h = lerp(ry, -14, Math.pow(t, 0.8));
        h += N.fbm(x / 60, z / 60, 3) * 40 * t * (1 - t);
        const s = N.n2(x / 70, z / 70);
        if (s > 0.62) h += Math.min(1, (s - 0.62) * 8) * (14 + 16 * N.n2(x / 23, z / 23)) * smoothstep(coast, coast + 30, a);
        return h;
      }
      const m = N.fbm(x / 450, z / 450, 5) * 0.5 + 0.5;
      return ry + Math.max(0, d - 6) * 0.25 + 240 * m * smoothstep(10, 500, d) + N.fbm(x / 70, z / 70, 3) * 6 * smoothstep(5, 40, d);
    },
    color(out, h, nY, d, x, z, N) {
      const g = N.n2(x / 140, z / 140);
      mix(out, bs.golden, bs.chap, smoothstep(-0.3, 0.5, g));
      if (g > 0.55) out.lerp(bs.dark, smoothstep(0.55, 0.8, g));
      out.lerp(bs.rock, smoothstep(0.82, 0.6, nY));
      if (h < 2.5) mix(out, nY < 0.8 ? bs.wetRock : bs.sand, out, smoothstep(0.5, 2.5, h));
    },
    props: [
      { type: 'pine', count: 110, scale: [9, 18], tint: 0x6f8a4a, where: (p) => p.d > 14 && p.nY > 0.8 && p.h > 6 && p.N.n2(p.x / 220, p.z / 220) > 0.05 },
      { type: 'olive', count: 90, scale: [4, 8], tint: 0x5b6b33, where: (p) => p.nY > 0.8 && p.h > 4 },
      { type: 'shrub', count: 380, scale: [1, 2.6], tint: 0x6b7340, where: (p) => p.nY > 0.65 && p.h > 2 },
      { type: 'rock', count: 50, scale: [2, 7], tint: 0x6b5f52, where: (p) => p.d < -10 && p.h > -4 && p.h < 4 },
    ],
  },
  {
    id: 'nyc',
    name: 'New York City',
    ground: { flat: 'concrete_pavement', steep: 'concrete_pavement', scale: 4, raw: 0.5 },
    region: 'New York, USA',
    tagline: 'Cruise endless avenues through a canyon of skyscrapers.',
    card: ['#8fb3d9', '#d8e3ee', '#5a5f6b', '#c9b48a'],
    time: 'day',
    road: { hw: 8, line: 'avenue', sidewalk: 5, shoulder: 0, blend: 1, xs: [[90, 1300], [15, 320]],
      y: (z, R) => 2 + 2 * R.n1(z / 800) },
    ambience: 'city',
    natural(x, z, d, ry) { return ry - 0.3; },
    color(out, h, nY, d, x, z, N) {
      const park = N.n2(x / 1600, z / 1600);
      mix(out, ny.ground, ny.park, smoothstep(0.45, 0.5, park) * smoothstep(30, 34, Math.abs(d)));
    },
    props: [
      { type: 'building', count: 260, scale: [16, 36], where: (p) => Math.abs(p.d) > 22 && p.N.n2(p.x / 1600, p.z / 1600) < 0.45 },
      { type: 'olive', count: 220, scale: [5, 9], tint: 0x4f7a32, where: (p) => Math.abs(p.d) > 34 && p.N.n2(p.x / 1600, p.z / 1600) > 0.5 },
    ],
    roadside: [{ type: 'streetlight', spacing: 36, offset: 1.6, side: 'both' }],
  },
  {
    id: 'utah',
    name: 'Utah Desert',
    ground: { flat: 'red_sand', steep: 'cliff_side', scale: 7 },
    region: 'Monument Valley, Utah',
    tagline: 'Endless straights between towering red mesas.',
    card: ['#3f8fd8', '#a9d2f0', '#c9733f', '#a2482a'],
    time: 'day',
    road: { hw: 4.0, line: 'yellow', xs: [[350, 3000], [40, 520]],
      y: (z, R) => 20 + 25 * R.n1(z / 2000) + 4 * R.n1(z / 400) },
    ambience: 'wind',
    natural(x, z, d, ry, N) {
      const ad = Math.abs(d);
      let h = ry - 0.2 + 2.5 * N.fbm(x / 150, z / 150, 3) * smoothstep(8, 40, ad) + ad * 0.01;
      const away = smoothstep(90, 320, ad);
      if (away > 0) {
        const m = N.fbm(x / 900, z / 900, 4) * 0.5 + 0.5;
        let mesa = smoothstep(0.58, 0.62, m) * 110 + smoothstep(0.7, 0.72, m) * 50;
        const b = N.n2(x / 260, z / 260);
        mesa += smoothstep(0.76, 0.8, b) * 170;
        h += mesa * away;
      }
      return h;
    },
    color(out, h, nY, d, x, z, N) {
      mix(out, ut.sand, ut.sand2, N.n2(x / 90, z / 90) * 0.5 + 0.5);
      const band = 0.5 + 0.5 * Math.sin(h * 0.32);
      const steep = smoothstep(0.85, 0.55, nY);
      if (steep > 0) { const r = mix(new Color(), ut.rockA, ut.rockB, band); out.lerp(r, steep); }
    },
    props: [
      { type: 'shrub', count: 420, scale: [0.6, 1.6], tint: 0x8a9168, where: (p) => p.nY > 0.9 },
      { type: 'olive', count: 40, scale: [2, 4], tint: 0x4f5a34, where: (p) => p.nY > 0.9 },
      { type: 'rock', count: 70, scale: [1.5, 6], tint: 0xa0532f, where: () => true },
    ],
  },
  {
    id: 'alps',
    name: 'Swiss Alps',
    ground: { flat: 'leafy_grass', steep: 'cliff_side', snow: 'snow_02', scale: 5 },
    region: 'Grisons, Switzerland',
    tagline: 'Twisting mountain passes under snowy peaks.',
    card: ['#5aa0e6', '#cfe6fb', '#f4f7fb', '#4d7a2c'],
    time: 'day',
    road: { hw: 3.8, line: 'white', guard: 'right', xs: [[220, 650], [80, 170], [18, 55]],
      y: (z, R) => 400 + 180 * R.n1(z / 1800) + 40 * R.n1(z / 400) },
    ambience: 'wind',
    natural(x, z, d, ry, N) {
      const ad = Math.abs(d);
      const valley = ry + ad * 0.18 + 30 * N.fbm(x / 250, z / 250, 3) * smoothstep(10, 120, ad);
      const r = N.ridged(x / 1400, z / 1400, 5);
      return valley + 950 * r * r * smoothstep(150, 1200, ad);
    },
    color(out, h, nY, d, x, z, N) {
      mix(out, al.meadow, al.meadow2, N.n2(x / 120, z / 120) * 0.5 + 0.5);
      out.lerp(al.forest, smoothstep(-0.1, 0.4, N.n2(x / 300, z / 300)) * 0.6);
      out.lerp(al.rock, smoothstep(0.8, 0.6, nY));
      const snowline = 950 + 80 * N.n2(x / 300, z / 300);
      if (h > snowline - 80) out.lerp(al.snow, smoothstep(snowline - 80, snowline, h) * smoothstep(0.45, 0.65, nY));
    },
    props: [
      { type: 'pine', count: 300, scale: [10, 20], tint: 0x3f5f2e, where: (p) => p.h < 850 && p.nY > 0.75 && p.N.n2(p.x / 300, p.z / 300) > -0.15 },
      { type: 'rock', count: 50, scale: [2, 6], tint: 0x85857f, where: (p) => p.nY < 0.9 },
      { type: 'house', count: 3, scale: [8, 12], where: (p) => p.nY > 0.93 && Math.abs(p.d) > 30 && Math.abs(p.d) < 300 },
    ],
  },
  {
    id: 'pnw',
    name: 'Pacific Northwest',
    ground: { flat: 'forest_floor', steep: 'aerial_rocks_02', scale: 4 },
    region: 'Olympic Peninsula, Washington',
    tagline: 'Misty roads through towering old-growth firs.',
    card: ['#8ea3a8', '#cdd6d4', '#2f4d1e', '#4d4430'],
    time: 'overcast',
    road: { hw: 3.8, line: 'yellow', xs: [[160, 700], [45, 170]],
      y: (z, R) => 60 + 35 * R.n1(z / 900) + 6 * R.n1(z / 200) },
    ambience: 'forest',
    fog: [20, 520],
    natural(x, z, d, ry, N) {
      const ad = Math.abs(d);
      return ry + ad * 0.08 + 80 * N.fbm(x / 350, z / 350, 4) * smoothstep(10, 250, ad) + 1.5 * N.fbm(x / 20, z / 20, 2) * smoothstep(6, 20, ad);
    },
    color(out, h, nY, d, x, z, N) {
      mix(out, pn.moss, pn.floor, N.n2(x / 40, z / 40) * 0.5 + 0.5);
      out.lerp(pn.rock, smoothstep(0.75, 0.55, nY));
    },
    props: [
      { type: 'fir', count: 1000, scale: [18, 42], tint: 0x5a7a4a, where: (p) => Math.abs(p.d) > 9 },
      { type: 'shrub', count: 500, scale: [0.8, 1.8], tint: 0x4a7a2e, where: () => true },
      { type: 'rock', count: 30, scale: [1, 3], tint: 0x6a6f60, where: () => true },
    ],
  },
  {
    id: 'iceland',
    name: 'Iceland Ring Road',
    ground: { flat: 'aerial_rocks_02', steep: 'cliff_side', snow: 'snow_02', scale: 6 },
    region: 'South Coast, Iceland',
    tagline: 'Moss-covered lava fields, black sand and glaciers.',
    card: ['#9fb1bd', '#e4e8ea', '#6f8240', '#26262a'],
    time: 'overcast',
    road: { hw: 3.6, line: 'white', xs: [[200, 1000], [30, 220]],
      y: (z, R) => 25 + 12 * R.n1(z / 1200) },
    water: { level: 0, color: 0x23404f, opacity: 0.95 },
    ambience: 'ocean',
    natural(x, z, d, ry, N) {
      const ad = Math.abs(d);
      let h = ry + 3 * N.fbm(x / 35, z / 35, 4) * smoothstep(6, 30, ad) + 0.04 * ad;
      if (d > 0) {
        const m = Math.min(0.75, N.fbm(x / 1100, z / 1100, 4) * 0.5 + 0.6);
        h += 420 * smoothstep(0.35, 0.75, m) * smoothstep(450, 1300, d);
      } else {
        h = lerp(h, -10, smoothstep(380, 700, -d));
      }
      return h;
    },
    color(out, h, nY, d, x, z, N) {
      mix(out, ic.moss, ic.lava, smoothstep(0.1, 0.5, N.n2(x / 80, z / 80)));
      out.lerp(ic.grass, smoothstep(0.3, 0.7, N.n2(x / 300 + 9, z / 300)) * 0.5);
      out.lerp(ic.lava, smoothstep(0.75, 0.5, nY));
      if (h < 3) out.lerp(ic.sand, smoothstep(3, 1, h));
      if (h > 260) out.lerp(ic.snow, smoothstep(260, 320, h));
    },
    props: [
      { type: 'rock', count: 90, scale: [1, 4], tint: 0x3a3a3c, where: (p) => p.h > 1 },
      { type: 'lupine', count: 260, scale: [0.6, 1.2], tint: 0xffffff, where: (p) => p.h > 2 && p.N.n2(p.x / 150, p.z / 150) > 0.3 },
      { type: 'shrub', count: 120, scale: [0.4, 1], tint: 0x7d8a4a, where: (p) => p.h > 2 },
    ],
  },
  {
    id: 'tuscany',
    name: 'Tuscany',
    ground: { flat: 'leafy_grass', steep: 'dry_ground_01', scale: 5 },
    region: "Val d'Orcia, Italy",
    tagline: 'Rolling golden hills lined with cypress trees.',
    card: ['#f2b56b', '#f8dfb0', '#8ea04a', '#d6b35f'],
    time: 'golden',
    road: { hw: 3.6, line: 'white', xs: [[200, 800], [45, 200]],
      y: (z, R) => 110 + 40 * R.n1(z / 900) + 8 * R.n1(z / 250) },
    ambience: 'countryside',
    natural(x, z, d, ry, N) {
      const ad = Math.abs(d);
      return ry + 0.06 * ad + 80 * N.fbm(x / 600, z / 600, 3) * smoothstep(10, 300, ad) + 15 * N.fbm(x / 150, z / 150, 2) * smoothstep(10, 80, ad);
    },
    color(out, h, nY, d, x, z, N) {
      const wx = x + 40 * N.n2(x / 220, z / 220), wz = z + 40 * N.n2(x / 220 + 5, z / 220);
      const f = tu.fields[Math.floor(hash2(Math.floor(wx / 120), Math.floor(wz / 90), 3) * tu.fields.length)];
      out.copy(f).lerp(tu.rock, smoothstep(0.8, 0.6, nY));
    },
    props: [
      { type: 'cypress', count: 70, scale: [9, 16], tint: 0x3f5a2a, where: (p) => p.nY > 0.85 && Math.abs(p.d) > 8 },
      { type: 'olive', count: 120, scale: [3, 6], tint: 0x7d8a55, where: (p) => p.nY > 0.85 && p.N.n2(p.x / 200, p.z / 200) > 0.2 },
      { type: 'house', count: 4, scale: [8, 12], where: (p) => p.nY > 0.95 && Math.abs(p.d) > 30 },
    ],
    roadside: [{ type: 'cypress', spacing: 14, offset: 5, side: 'both', scale: [10, 14], tint: 0x3f5a2a, when: (z, R) => R.n1(z / 500 + 40) > 0.25 }],
  },
  {
    id: 'keys',
    name: 'Florida Keys',
    ground: { flat: 'coast_sand_01', steep: 'coast_sand_01', scale: 4 },
    region: 'Overseas Highway, Florida',
    tagline: 'Island-hop on bridges over turquoise water.',
    card: ['#3fb6e8', '#bfeaf7', '#7fd3c4', '#f0e2c0'],
    time: 'day',
    road: { hw: 4.0, line: 'yellow', bridge: true, guard: 'both', xs: [[400, 2500], [60, 600]],
      y: () => 3.5 },
    water: { level: 0, color: 0x2fb3b8, opacity: 0.72 },
    ambience: 'ocean',
    natural(x, z, d, ry, N) {
      const base = -3 + 1.5 * N.fbm(x / 200, z / 200, 3);
      const i = N.fbm(x / 600, z / 600, 4);
      return base + smoothstep(0.22, 0.4, i) * 5;
    },
    color(out, h, nY, d, x, z, N) {
      mix(out, fk.deep, fk.shallow, smoothstep(-3.5, -0.5, h));
      if (h > -0.3) out.lerp(fk.sand, smoothstep(-0.3, 0.2, h));
      if (h > 0.9) out.lerp(fk.green, smoothstep(0.9, 1.5, h) * (0.6 + 0.4 * N.n2(x / 30, z / 30)));
    },
    props: [
      { type: 'palm', count: 260, scale: [7, 12], tint: 0xffffff, where: (p) => p.h > 0.6 },
      { type: 'shrub', count: 220, scale: [1, 2.2], tint: 0x4f8a34, where: (p) => p.h > 0.5 },
    ],
    roadside: [{ type: 'streetlight', spacing: 80, offset: 0.3, side: 'right' }],
  },
];

export const TIMES = {
  day: { label: 'Day' },
  golden: { label: 'Golden Hour' },
  overcast: { label: 'Overcast' },
  night: { label: 'Night' },
};
