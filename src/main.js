import * as THREE from 'three';
import { BIOMES, TIMES } from './biomes.js';
import { World } from './world.js';
import { Terrain } from './terrain.js';
import { Road } from './road.js';
import { Car } from './car.js';
import { Input } from './input.js';
import { AudioEngine } from './audio.js';
import { makeSky, PALETTES, makePhysicalSky, SKY_PARAMS } from './sky.js';
import { setMaxAnisotropy } from './ground.js';
import { buildingUniforms, loadRealProps } from './props.js';

const $ = (id) => document.getElementById(id);
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
setMaxAnisotropy(renderer.capabilities.getMaxAnisotropy());
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 6000);
scene.fog = new THREE.Fog(0xffffff, 100, 1200);

const sun = new THREE.DirectionalLight(0xffffff, 3);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 600 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);
const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
scene.add(hemi);

const sky = makeSky();
scene.add(sky.mesh);
const envScene = new THREE.Scene();
const envSky = new THREE.Mesh(sky.mesh.geometry, sky.mesh.material);
envScene.add(envSky);
const pSky = makePhysicalSky();
scene.add(pSky);
const envPSky = new THREE.Mesh(pSky.geometry, pSky.material);
envPSky.scale.setScalar(4400);
envScene.add(envPSky);
const pmrem = new THREE.PMREMGenerator(renderer);
let envRT = null;

// Water with analytic wave normals.
const waterUniforms = { uTime: { value: 0 } };
const waterMat = new THREE.MeshStandardMaterial({ color: 0x1d5f80, roughness: 0.12, metalness: 0.05, transparent: true, opacity: 0.9, envMapIntensity: 0.55 });
waterMat.onBeforeCompile = (s) => {
  s.uniforms.uTime = waterUniforms.uTime;
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(position, 1.0)).xyz;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos; uniform float uTime;')
    .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
      vec2 p = vWPos.xz; vec2 g = vec2(0.0);
      vec3 W[4] = vec3[4](vec3(0.8, 0.6, 0.11), vec3(-0.5, 0.86, 0.17), vec3(0.2, -0.98, 0.31), vec3(-0.9, -0.3, 0.6));
      for (int i = 0; i < 4; i++) { vec2 d = W[i].xy; float k = W[i].z; g += d * cos(dot(d, p) * k + uTime * (1.0 + k * 3.0)) * (0.35 / (1.0 + float(i))); }
      float fade = clamp(1.0 - length(vViewPosition) / 900.0, 0.15, 1.0);
      normal = normalize(normal + (viewMatrix * vec4(-g.x, 0.0, -g.y, 0.0)).xyz * 0.35 * fade);`);
};
const water = new THREE.Mesh(new THREE.PlaneGeometry(12000, 12000).rotateX(-Math.PI / 2), waterMat);
water.receiveShadow = true;
scene.add(water);

const car = new Car();
scene.add(car.root);
const input = new Input();
window.__game = {
  car, input, get world() { return world; },
  // Debug helper: advance the simulation without rendering (useful on slow machines).
  sim(seconds, auto = true) {
    const st = { throttle: 0, brake: 0, steer: 0, handbrake: false };
    for (let t = 0; t < seconds; t += 1 / 60) {
      if (auto) car.autopilot(world, st); else st.throttle = 1;
      if (car.update(1 / 60, st, world) === 'drown') car.place(world, car.z);
    }
    terrain.update(car.x, car.z, Infinity); road.update(car.z, 100);
    camPos.set(car.x - Math.sin(car.yaw) * 7, car.y + 2, car.z - Math.cos(car.yaw) * 7); camYaw = car.yaw;
    return { x: car.x, z: car.z, v: car.v, odo: car.odometer };
  },
};
const audio = new AudioEngine();

let world = null, terrain = null, road = null;
let biome = BIOMES[0], timeKey = biome.time, selected = BIOMES[0];
let menuDemo = false;
const demoInput = { throttle: 0, brake: 0, steer: 0, handbrake: false };
let tripStarted = false, playing = false, autopilot = false, camMode = 0, units = 'kmh', hideUI = false;
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage blocked */ } },
};
const savedQuality = store.get('rr-quality');
let quality = savedQuality || 'high';
function applyQuality() {
  const hi = quality === 'high';
  renderer.setPixelRatio(hi ? Math.min(window.devicePixelRatio, 1.5) : Math.min(window.devicePixelRatio, 1) * 0.8);
  renderer.setSize(window.innerWidth, window.innerHeight);
  sun.castShadow = hi;
  if (terrain) { terrain.radius = hi ? 5 : 4; terrain.propRadius = hi ? 2 : 1; }
  $('b-quality').textContent = hi ? 'High quality' : 'Low quality';
}
function toggleQuality() { quality = quality === 'high' ? 'low' : 'high'; fpsChecked = true; store.set('rr-quality', quality); applyQuality(); toast(`Graphics: ${quality}`); }
let fpsAcc = 0, fpsFrames = 0, fpsChecked = !!savedQuality;
const CAM_MODES = ['Chase', 'Far chase', 'Hood', 'Cinematic', 'Drone'];
const TIME_ORDER = ['day', 'golden', 'overcast', 'night'];

// ---------- Palette / lighting ----------
function applyTime() {
  const pal = PALETTES[timeKey];
  const b = biome;
  const horizon = new THREE.Color(pal.horizon);
  if (b.id === 'utah' && timeKey !== 'night') horizon.lerp(new THREE.Color(0xf2d2b0), 0.35);
  if (b.id === 'keys' && timeKey === 'day') horizon.lerp(new THREE.Color(0xd8f2fb), 0.5);
  sky.uniforms.uTop.value.set(pal.top);
  sky.uniforms.uHorizon.value.copy(horizon);
  sky.uniforms.uSunColor.value.set(pal.sun);
  sky.uniforms.uStars.value = pal.stars;
  sky.uniforms.uNight.value = timeKey === 'night' ? 1 : 0;
  const el = THREE.MathUtils.degToRad(pal.elev), az = THREE.MathUtils.degToRad(pal.az);
  const dir = new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az));
  sky.uniforms.uSunDir.value.copy(dir);
  const sp = SKY_PARAMS[timeKey];
  pSky.visible = envPSky.visible = !!sp;
  sky.mesh.visible = envSky.visible = !sp;
  if (sp) {
    for (const k in sp) pSky.material.uniforms[k].value = sp[k];
    pSky.material.uniforms.sunPosition.value.copy(dir);
  }
  sunDir.copy(dir);
  sun.color.set(pal.sun);
  sun.intensity = pal.sunI;
  hemi.color.set(pal.hemiSky);
  hemi.groundColor.set(pal.hemiGround);
  hemi.intensity = pal.hemiI;
  scene.fog.color.copy(horizon);
  const fog = b.fog && timeKey !== 'night' ? b.fog : pal.fog;
  scene.fog.near = fog[0];
  scene.fog.far = Math.min(fog[1], 1200);
  renderer.toneMappingExposure = pal.exposure;
  const night = timeKey === 'night';
  buildingUniforms.uNight.value = night ? 1 : 0;
  car.setNight(night);
  if (road) road.bulbMat.color.set(night ? 0xffe9b0 : 0x9a9a92);
  if (b.water) {
    water.visible = true;
    waterMat.color.set(b.water.color).multiplyScalar(night ? 0.3 : 1);
    waterMat.opacity = b.water.opacity;
    water.position.y = b.water.level ?? 0;
  } else water.visible = false;
  envSky.position.set(0, 0, 0);
  if (envRT) envRT.dispose();
  envRT = pmrem.fromScene(envScene, 0, 0.1, 10000);
  scene.environment = envRT.texture;
  scene.environmentIntensity = night ? 0.25 : sp ? 1 / sp.uGain : 1;
}
const sunDir = new THREE.Vector3(0, 1, 0);

// ---------- Trip management ----------
function nextFrame() { return new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))); }

async function startTrip(b, tKey) {
  const fade = $('fade');
  fade.style.opacity = 1;
  $('loading').classList.remove('hidden');
  $('loadtext').textContent = `Generating ${b.name}…`;
  $('loadbar').style.width = '100%';
  await nextFrame();
  if (terrain) terrain.dispose();
  if (road) road.dispose();
  biome = b; timeKey = tKey;
  world = new World(b, (Math.random() * 1e9) | 0);
  terrain = new Terrain(scene, world);
  road = new Road(scene, world, renderer);
  applyQuality();
  car.place(world, 0);
  car.odometer = 0;
  applyTime();
  road.update(car.z, 100);
  terrain.update(car.x, car.z, Infinity);
  audio.setAmbience(b.ambience);
  $('dest-name').textContent = b.name;
  $('dest-region').textContent = b.region;
  $('menu').classList.add('hidden');
  $('hud').classList.toggle('hidden', hideUI);
  $('loading').classList.add('hidden');
  camYaw = car.yaw;
  camPos.set(car.x - Math.sin(car.yaw) * 8, car.y + 3, car.z - Math.cos(car.yaw) * 8);
  playing = true;
  tripStarted = true;
  if (menuDemo) { menuDemo = false; camMode = 0; autopilot = false; $('b-auto').classList.remove('on'); }
  setTimeout(() => (fade.style.opacity = 0), 50);
  toast(`${b.name} — ${TIMES[timeKey].label}`);
}

let respawning = false;
function respawn() {
  if (respawning || !world) return;
  respawning = true;
  $('fade').style.opacity = 1;
  setTimeout(() => { car.place(world, car.z); respawning = false; $('fade').style.opacity = 0; }, 450);
}

// ---------- Camera ----------
const camPos = new THREE.Vector3();
let camYaw = 0, orbitYaw = 0, orbitPitch = 0, lastDrag = -10, zoom = 1, cineT = 0;
let dragging = false, lx = 0, ly = 0;
canvas.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' || !e.isPrimary) { dragging = true; lx = e.clientX; ly = e.clientY; } });
window.addEventListener('pointerup', () => (dragging = false));
window.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  orbitYaw -= (e.clientX - lx) * 0.006;
  orbitPitch = THREE.MathUtils.clamp(orbitPitch + (e.clientY - ly) * 0.004, -0.3, 1.2);
  lx = e.clientX; ly = e.clientY; lastDrag = clock.elapsedTime;
});
canvas.addEventListener('wheel', (e) => { zoom = THREE.MathUtils.clamp(zoom * (1 + e.deltaY * 0.001), 0.5, 3); }, { passive: true });

const tmpV = new THREE.Vector3(), look = new THREE.Vector3();
function updateCamera(dt) {
  const fwd = new THREE.Vector3(Math.sin(car.yaw), 0, Math.cos(car.yaw));
  const travelYaw = car.v < -1 ? car.yaw + Math.PI : car.yaw;
  let d = camYaw - travelYaw; d = Math.atan2(Math.sin(d), Math.cos(d));
  camYaw = travelYaw + d * Math.exp(-dt * 4);
  if (clock.elapsedTime - lastDrag > 2.5 && !dragging) { orbitYaw *= Math.exp(-dt * 2); orbitPitch *= Math.exp(-dt * 2); }
  const mode = CAM_MODES[camMode];
  const speedK = Math.min(1, Math.abs(car.v) / 80);
  camera.fov += (62 + speedK * 12 - camera.fov) * Math.min(1, dt * 2);
  if (mode === 'Hood') {
    tmpV.set(0, 1.18, 0.95);
    car.root.localToWorld(tmpV);
    camera.position.copy(tmpV);
    look.set(0, 0.95, 25); car.root.localToWorld(look);
    camera.lookAt(look);
    camera.updateProjectionMatrix();
    return;
  }
  let dist, height;
  if (mode === 'Chase') { dist = 6.8 * zoom; height = 2.0 * zoom; }
  else if (mode === 'Far chase') { dist = 12 * zoom; height = 3.6 * zoom; }
  else if (mode === 'Drone') { dist = 26 * zoom; height = 14 * zoom; }
  else { cineT += dt * 0.12; dist = 10 * zoom; height = 2.2 + Math.sin(cineT * 1.7) * 1.5; }
  const yaw = mode === 'Cinematic' ? car.yaw + cineT * 2 + orbitYaw : camYaw + orbitYaw;
  const pitchLift = Math.sin(orbitPitch) * dist;
  const horiz = Math.cos(orbitPitch) * dist;
  tmpV.set(car.x - Math.sin(yaw) * horiz, car.y + height + pitchLift, car.z - Math.cos(yaw) * horiz);
  const ground = world.height(tmpV.x, tmpV.z) + 0.6;
  if (tmpV.y < ground) tmpV.y = ground;
  camPos.lerp(tmpV, 1 - Math.exp(-dt * (mode === 'Cinematic' ? 3 : 12)));
  camera.position.copy(camPos);
  look.set(car.x, car.y + 1.0, car.z).addScaledVector(fwd, mode === 'Drone' ? 6 : 2);
  camera.lookAt(look);
  camera.updateProjectionMatrix();
}

// ---------- UI ----------
let toastTimer = 0;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2000); }

function buildMenu() {
  const cat = $('catalog');
  cat.innerHTML = '';
  for (const b of BIOMES) {
    const [s1, s2, far, near] = b.card;
    const el = document.createElement('div');
    el.className = 'card' + (b === selected ? ' selected' : '');
    el.innerHTML = `
      <div class="art" style="background:linear-gradient(180deg, ${s1}, ${s2})">
        <div class="sun"></div>
        <div class="far" style="background:${far};clip-path:polygon(0 60%,12% 35%,25% 55%,40% 20%,55% 50%,70% 30%,85% 52%,100% 38%,100% 100%,0 100%)"></div>
        <div class="near" style="background:${near}"></div>
        <div class="road"></div>
      </div>
      <div class="info"><h3>${b.name}</h3><div class="region">${b.region}</div><p>${b.tagline}</p></div>`;
    el.onclick = () => { selected = b; menuTime = b.time; buildMenu(); };
    el.ondblclick = () => go();
    cat.appendChild(el);
  }
  const times = $('times');
  times.innerHTML = '';
  for (const k of TIME_ORDER) {
    const c = document.createElement('button');
    c.className = 'chip' + (k === menuTime ? ' on' : '');
    c.textContent = TIMES[k].label;
    c.onclick = () => { menuTime = k; buildMenu(); };
    times.appendChild(c);
  }
}
let menuTime = selected.time;

function go() { audio.start(); startTrip(selected, menuTime); }
$('drive').onclick = go;
$('resume').onclick = () => { $('menu').classList.add('hidden'); playing = true; };

function openMenu() {
  playing = false;
  selected = biome; menuTime = timeKey;
  buildMenu();
  $('resume').classList.toggle('hidden', !tripStarted);
  $('drive').textContent = tripStarted ? 'Drive here' : 'Start driving';
  $('menu').classList.remove('hidden');
}

function toggleAuto() { autopilot = !autopilot; $('b-auto').classList.toggle('on', autopilot); toast(autopilot ? 'Autopilot on — sit back and enjoy' : 'Autopilot off'); }
function cycleCam() { camMode = (camMode + 1) % CAM_MODES.length; toast(`Camera: ${CAM_MODES[camMode]}`); }
function cycleTime() { timeKey = TIME_ORDER[(TIME_ORDER.indexOf(timeKey) + 1) % TIME_ORDER.length]; applyTime(); toast(TIMES[timeKey].label); }
function toggleSound() { audio.setMuted(!audio.muted); $('b-sound').classList.toggle('on', !audio.muted); toast(audio.muted ? 'Sound off' : 'Sound on'); }
function toggleFull() { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.(); else document.exitFullscreen?.(); }
function toggleHide() { hideUI = !hideUI; $('hud').classList.toggle('hidden', hideUI || !playing); }

input.on('escape', () => (playing ? openMenu() : tripStarted && ($('menu').classList.add('hidden'), (playing = true))));
input.on('p', () => playing && toggleAuto());
input.on('c', () => playing && cycleCam());
input.on('t', () => playing && cycleTime());
input.on('m', toggleSound);
input.on('h', () => playing && toggleHide());
input.on('r', () => playing && respawn());
input.on('f', toggleFull);
input.on('q', toggleQuality);
input.on('u', () => (units = units === 'kmh' ? 'mph' : 'kmh'));
$('b-menu').onclick = openMenu;
$('b-auto').onclick = toggleAuto;
$('b-cam').onclick = cycleCam;
$('b-time').onclick = cycleTime;
$('b-sound').onclick = toggleSound;
$('b-full').onclick = toggleFull;
$('b-quality').onclick = toggleQuality;
$('unit').onclick = () => (units = units === 'kmh' ? 'mph' : 'kmh');
$('b-sound').classList.add('on');
document.querySelectorAll('#touch button').forEach((b) => input.bindTouch(b, b.dataset.t));

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---------- Main loop ----------
const clock = new THREE.Clock();
let hudT = 0;
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);
  waterUniforms.uTime.value += dt;
  if (world) {
    if (playing) {
      const st = input.read();
      if (autopilot && (st.brake || st.steer || st.handbrake)) toggleAuto();
      if (autopilot) car.autopilot(world, st);
      const res = car.update(dt, st, world);
      if (res === 'drown') respawn();
      audio.update(car.v, st.throttle);
      if (!fpsChecked) {
        fpsAcc += dt; fpsFrames++;
        if (fpsAcc > 6) {
          fpsChecked = true;
          if (fpsFrames / fpsAcc < 28 && quality === 'high') { quality = 'low'; applyQuality(); toast('Switched to low graphics for smoother driving (Q to change)'); }
          store.set('rr-quality', quality);
        }
      }
    } else {
      if (menuDemo) { car.autopilot(world, demoInput); if (car.update(dt, demoInput, world) === 'drown') car.place(world, car.z); }
      audio.update(0, 0);
    }
    terrain.update(car.x, car.z, 5);
    road.update(car.z, 2);
    updateCamera(dt);
    sky.mesh.position.copy(camera.position);
    pSky.position.copy(camera.position);
    water.position.x = Math.round(car.x / 100) * 100;
    water.position.z = Math.round(car.z / 100) * 100;
    sun.position.set(car.x, car.y, car.z).addScaledVector(sunDir, 300);
    sun.target.position.set(car.x, car.y, car.z);
    hudT += dt;
    if (hudT > 0.1) {
      hudT = 0;
      const k = units === 'kmh' ? 3.6 : 2.23694;
      $('speed').textContent = Math.round(Math.abs(car.v) * k);
      $('unit').textContent = units === 'kmh' ? 'km/h' : 'mph';
      const dist = units === 'kmh' ? `${(car.odometer / 1000).toFixed(1)} km` : `${(car.odometer / 1609.34).toFixed(1)} mi`;
      $('odo').textContent = `${dist} driven${car.offroad ? ' · off-road' : ''}`;
    }
  }
  renderer.render(scene, camera);
}

// ---------- Boot ----------
(async () => {
  try {
    await Promise.all([car.load(`${import.meta.env.BASE_URL}models/car.glb`, (p) => ($('loadbar').style.width = `${Math.round(p * 100)}%`)), loadRealProps(import.meta.env.BASE_URL)]);
  } catch (e) {
    $('loadtext').textContent = 'Could not load the car model.';
    console.error(e);
    return;
  }
  // Menu backdrop: a slow cinematic drive in the first destination.
  biome = BIOMES[0]; timeKey = biome.time;
  world = new World(biome, 12345);
  terrain = new Terrain(scene, world);
  road = new Road(scene, world, renderer);
  applyQuality();
  car.place(world, 0);
  applyTime();
  road.update(0, 100);
  terrain.update(car.x, car.z, Infinity);
  camMode = 3;
  $('loading').classList.add('hidden');
  buildMenu();
  $('menu').classList.remove('hidden');
  menuDemo = true;
  frame();
})();

