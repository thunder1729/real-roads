import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const WHEELBASE = 2.78, TRACK = 1.7, VMAX = 97;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export class Car {
  constructor() {
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.body);
    this.wheels = [];
    this.emissive = { head: [], tail: [] };
    this.x = 0; this.y = 0; this.z = 0; this.yaw = 0; this.v = 0; this.steer = 0;
    this.pitch = 0; this.roll = 0; this.odometer = 0; this.offroad = false; this.braking = false;
    this.autoSpeed = 27;
    this.lights = [];
    for (const sx of [-0.7, 0.7]) {
      const l = new THREE.SpotLight(0xfff3dd, 0, 140, 0.42, 0.55, 1.1);
      l.position.set(sx, 0.75, 2.2);
      l.target.position.set(sx * 1.5, 0, 30);
      this.root.add(l, l.target);
      this.lights.push(l);
    }
  }

  async load(url, onProgress) {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const gltf = await loader.loadAsync(url, (e) => e.total && onProgress?.(e.loaded / e.total));
    const model = gltf.scene;
    model.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        const m = o.material;
        if (m.transmission > 0) {
          m.transmission = 0;
          m.transparent = true;
          m.opacity = m.name === 'M_GlassRed' ? 0.75 : 0.35;
          m.roughness = 0.05;
          m.metalness = 0.2;
          m.depthWrite = false;
          o.castShadow = false;
        }
        if (m.name === 'HeadLights' || m.name === 'M_Emitter') this.emissive.head.push(m);
        if (m.name === 'Emission_Red') { this.emissive.tail.push(m); m.emissive = new THREE.Color(0xff1a10); }
        if (m.name === 'M_CarPaint') { m.envMapIntensity = 1.3; }
      }
    });
    for (const key of ['FL', 'FR', 'RL', 'RR']) {
      const ctrl = model.getObjectByName(`CTRL_Wheel_${key}_${{ FL: 1, FR: 3, RL: 5, RR: 7 }[key]}`);
      if (!ctrl) continue;
      const spin = new THREE.Group();
      [...ctrl.children].forEach((c) => spin.add(c));
      ctrl.add(spin);
      this.wheels.push({ ctrl, spin, front: key[0] === 'F' });
    }
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    model.position.y = -box.min.y;
    this.size = box.getSize(new THREE.Vector3());
    this.body.add(model);
    this.model = model;
  }

  setNight(n) {
    for (const l of this.lights) l.intensity = n ? 900 : 0;
    for (const m of this.emissive.head) m.emissiveIntensity = n ? 4 : 1;
    this.night = n;
  }

  place(world, z, keepSpeed = false) {
    const f = world.roadFrame(z);
    const off = -world.hw * 0.45;
    this.x = f.x + f.cos * off;
    this.z = f.z - f.sin * off;
    this.yaw = Math.atan2(f.sin, f.cos);
    this.y = world.surface(this.x, this.z);
    if (!keepSpeed) this.v = 0;
    this.steer = 0;
  }

  autopilot(world, input) {
    const dir = Math.cos(this.yaw) >= 0 ? 1 : -1;
    const speed = Math.abs(this.v);
    const L = 5 + speed * 0.45;
    const f = world.roadFrame(this.z + dir * L);
    const off = -dir * world.hw * 0.45;
    const tx = f.x + f.cos * off, tz = f.z - f.sin * off;
    const desired = Math.atan2(tx - this.x, tz - this.z);
    const delta = wrap(desired - this.yaw);
    input.steer = clamp(-delta * 3, -1, 1);
    // Slow for the sharpest bend within braking range: v = sqrt(latAcc / curvature).
    const step = 6, range = 30 + speed * speed / 8;
    let prev = Math.atan(world.roadSlope(this.z)), target = this.autoSpeed;
    for (let s = step; s <= range; s += step) {
      const z = this.z + dir * s, h = Math.atan(world.roadSlope(z));
      const k = Math.abs(h - prev) / (step / Math.cos(h)) + 1e-4;
      const vk = Math.sqrt(4 / k), dist = Math.max(0, s - 8);
      target = Math.min(target, Math.sqrt(vk * vk + 2 * 5 * dist));
      prev = h;
    }
    target = Math.max(target, 7);
    input.throttle = this.v < target ? clamp((target - this.v) * 0.3, 0.15, 1) : 0;
    input.brake = this.v > target + 1.5 ? clamp((this.v - target) * 0.25, 0.2, 1) : 0;
  }

  update(dt, input, world) {
    const v = this.v;
    let a = 0;
    if (input.throttle > 0) a += input.throttle * (v < 0 ? 14 : 12 * (1 - (v / VMAX) ** 2));
    if (input.brake > 0) {
      if (v > 0.5) a -= 16 * input.brake;
      else if (v > -16) a -= 6 * input.brake;
    }
    if (input.handbrake) a -= Math.sign(v) * 9;
    a -= Math.sign(v) * (0.25 + 0.0009 * v * v);
    const d = world.lateral(this.x, this.z);
    const bridge = world.biome.road.bridge;
    this.offroad = !bridge && Math.abs(d) > world.hw + 0.6;
    if (this.offroad) a -= Math.sign(v) * (0.8 + 0.012 * v * v);
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const hF = world.surface(this.x + fx * 1.4, this.z + fz * 1.4);
    const hB = world.surface(this.x - fx * 1.4, this.z - fz * 1.4);
    const hL = world.surface(this.x + fz * 0.85, this.z - fx * 0.85);
    const hR = world.surface(this.x - fz * 0.85, this.z + fx * 0.85);
    const slope = (hF - hB) / 2.8;
    a -= 9.8 * slope / Math.sqrt(1 + slope * slope);
    let nv = v + a * dt;
    if (Math.sign(nv) !== Math.sign(v) && v !== 0 && !(input.brake > 0 && Math.abs(v) < 0.6) && !(input.throttle > 0)) nv = 0;
    if (!input.throttle && !input.brake && Math.abs(nv) < 1.2 && Math.abs(slope) < 0.25) nv *= Math.max(0, 1 - dt * 6);
    this.v = clamp(nv, -16, VMAX);

    const maxSteer = Math.min(0.55, Math.atan((14 * WHEELBASE) / (this.v * this.v + 1)));
    this.steer += (input.steer * maxSteer - this.steer) * Math.min(1, dt * 7);
    const yawRate = (-this.v * Math.tan(this.steer)) / WHEELBASE * (input.handbrake ? 1.5 : 1);
    this.yaw = wrap(this.yaw + yawRate * dt);
    this.x += Math.sin(this.yaw) * this.v * dt;
    this.z += Math.cos(this.yaw) * this.v * dt;
    this.odometer += Math.abs(this.v) * dt;

    if (bridge) {
      const nd = world.lateral(this.x, this.z), lim = world.hw - 1.0;
      if (Math.abs(nd) > lim) {
        const f = world.roadFrame(this.z);
        const push = Math.abs(nd) - lim;
        this.x -= Math.sign(nd) * f.cos * push;
        this.z += Math.sign(nd) * f.sin * push;
        const roadYaw = Math.atan2(f.sin, f.cos) + (Math.cos(this.yaw - Math.atan2(f.sin, f.cos)) < 0 ? Math.PI : 0);
        this.yaw = wrap(this.yaw + wrap(roadYaw - this.yaw) * Math.min(1, dt * 6));
        this.v *= 1 - dt * 0.8;
      }
    }

    const ground = (hF + hB + hL + hR) / 4;
    const targetY = Math.max(ground, world.surface(this.x, this.z));
    this.y += (targetY - this.y) * Math.min(1, dt * 18);
    const bump = this.offroad ? (Math.random() - 0.5) * Math.min(0.06, Math.abs(this.v) * 0.003) : 0;
    const tp = -Math.atan(slope), tr = Math.atan((hL - hR) / TRACK) + clamp(-yawRate * this.v * 0.0035, -0.06, 0.06);
    this.pitch += (tp - this.pitch + clamp(-a * 0.002, -0.03, 0.03)) * Math.min(1, dt * 8);
    this.roll += (tr - this.roll) * Math.min(1, dt * 8);
    this.braking = input.brake > 0 && this.v > 0.5;

    if (this.y < world.waterLevel - 0.4) return 'drown';

    this.root.position.set(this.x, this.y + bump, this.z);
    this.root.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');
    for (const w of this.wheels) {
      w.spin.rotation.x += (this.v * dt) / 0.34;
      if (w.front) w.ctrl.rotation.y = -this.steer;
    }
    for (const m of this.emissive.tail) m.emissiveIntensity = this.braking ? 6 : this.night ? 2.5 : 0.6;
    return null;
  }
}
