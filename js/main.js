import * as THREE from 'three';
import { buildHorse } from './horseAsset.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

/* ==================================================================== */
/*  Renderer / scene / camera                                           */
/* ==================================================================== */

const canvas = document.getElementById('scene');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
} catch (e) {
  document.getElementById('nogl').hidden = false;
  throw e;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf3d9ae); // placeholder until the HDRI loads
scene.fog = new THREE.Fog(0xf3d9ae, 26, 95);

const camera = new THREE.PerspectiveCamera(
  42, window.innerWidth / window.innerHeight, 0.1, 400
);

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const frac = (x) => x - Math.floor(x);

/* ==================================================================== */
/*  Lights                                                              */
/* ==================================================================== */

const hemi = new THREE.HemisphereLight(0xffe2b8, 0x8f7350, 0.4);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xffd7a3, 2.4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -5;
sun.shadow.camera.right = 5;
sun.shadow.camera.top = 5;
sun.shadow.camera.bottom = -5;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 40;
sun.shadow.bias = -0.0004;
scene.add(sun);

const fill = new THREE.DirectionalLight(0xa8c0d8, 0.3);
fill.position.set(7, 4, 6);
scene.add(fill);

/* ==================================================================== */
/*  Time-of-day presets: real HDRIs (Poly Haven, CC0) as sky + IBL      */
/* ==================================================================== */

const HDRIS = {
  golden: 'assets/hdris/grasslands_sunset.hdr',
  noon: 'assets/hdris/kloofendal_noon.hdr',
  neon: 'assets/hdris/urban_alley.hdr',
};

const PRESETS = {
  golden: {
    hdri: 'golden',
    sunPos: [-7, 3, -5], sunCol: 0xffb877, sunInt: 2.2,
    hemiInt: 0.35, fillInt: 0.25, exposure: 1.0,
    fog: 0xd9a06a, bloom: 0.12, wet: false, groundCol: 0xffffff,
    fillColor: 0xa8c0d8,
  },
  noon: {
    hdri: 'noon',
    sunPos: [5, 10, 3], sunCol: 0xfff2e0, sunInt: 3.0,
    hemiInt: 0.6, fillInt: 0.25, exposure: 1.0,
    fog: 0xcfd8de, bloom: 0.1, wet: false, groundCol: 0xffffff,
    fillColor: 0xa8c0d8,
  },
  neon: {
    hdri: 'neon',
    sunPos: [4, 6, -3], sunCol: 0xbfd4ff, sunInt: 0.55,
    hemiInt: 0.1, fillInt: 0.35, exposure: 1.15,
    fog: 0x14101c, fogFar: 60, bloom: 0.6, wet: true,
    groundCol: 0x4a4a4a,
    fillColor: 0xff77aa,
  },
};

const rgbe = new RGBELoader();
const pmrem = new THREE.PMREMGenerator(renderer);
const hdriCache = {};

function applyPreset(name) {
  const p = PRESETS[name] || PRESETS.golden;
  const url = HDRIS[p.hdri];
  const finish = (tex) => {
    if (!hdriCache[p.hdri]) {
      tex.mapping = THREE.EquirectangularReflectionMapping;
      hdriCache[p.hdri] = { tex, env: pmrem.fromEquirectangular(tex).texture };
    }
    scene.background = hdriCache[p.hdri].tex;
    scene.environment = hdriCache[p.hdri].env;
  };
  if (hdriCache[p.hdri]) finish(hdriCache[p.hdri].tex);
  else rgbe.load(url, finish);

  sun.position.set(...p.sunPos);
  sun.color.set(p.sunCol);
  sun.intensity = p.sunInt;
  hemi.intensity = p.hemiInt;
  fill.color.set(p.fillColor);
  fill.intensity = p.fillInt;
  renderer.toneMappingExposure = p.exposure;
  scene.fog.color.set(p.fog);
  scene.fog.far = p.fogFar || 95;
  groundMat.color.set(p.groundCol || 0xffffff);
  if (bloom) bloom.strength = p.bloom;
  // wet-looking ground for the neon preset
  groundMat.roughness = p.wet ? 0.32 : 1.0;
  groundMat.envMapIntensity = p.wet ? 1.8 : 0.6;
}

/* ==================================================================== */
/*  Ground: real PBR dirt (Poly Haven CC0) + scattered rocks & grass    */
/* ==================================================================== */

const texLoader = new THREE.TextureLoader();
function loadTex(url, srgb) {
  return texLoader.load(url, undefined, undefined, undefined);
}
const dirtDiff = loadTex('assets/ground/dirt_diff_2k.jpg', true);
dirtDiff.colorSpace = THREE.SRGBColorSpace;
const dirtNor = loadTex('assets/ground/dirt_nor_gl_2k.jpg');
const dirtRough = loadTex('assets/ground/dirt_rough_2k.jpg');
for (const t of [dirtDiff, dirtNor, dirtRough]) {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(75, 75);
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
}

const groundMat = new THREE.MeshStandardMaterial({
  map: dirtDiff,
  normalMap: dirtNor,
  roughnessMap: dirtRough,
  roughness: 1.0,
  metalness: 0,
  envMapIntensity: 0.6,
});
groundMat.normalScale.set(0.7, 0.7);

const ground = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), groundMat);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const scenery = [];
{
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x9b8262, roughness: 1, flatShading: true });
  const grassGeo = new THREE.ConeGeometry(0.06, 0.4, 4);
  const grassMat = new THREE.MeshStandardMaterial({ color: 0xb0954e, roughness: 1, flatShading: true });

  for (let i = 0; i < 30; i++) {
    const rock = new THREE.Mesh(rockGeo, rockMat);
    const s = 0.08 + Math.random() * 0.42;
    rock.scale.set(s * (0.7 + Math.random() * 0.6), s * (0.5 + Math.random() * 0.5), s);
    rock.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
    rock.castShadow = true;
    rock.position.set(
      -45 + Math.random() * 90,
      s * 0.3,
      (Math.random() > 0.5 ? 1 : -1) * (2.4 + Math.random() * 24)
    );
    scene.add(rock);
    scenery.push(rock);
  }
  for (let i = 0; i < 46; i++) {
    const t = new THREE.Mesh(grassGeo, grassMat);
    const s = 0.6 + Math.random() * 1.1;
    t.scale.setScalar(s);
    t.position.set(
      -45 + Math.random() * 90,
      0.18 * s,
      (Math.random() > 0.5 ? 1 : -1) * (2.2 + Math.random() * 22)
    );
    t.rotation.z = (Math.random() - 0.5) * 0.3;
    t.castShadow = true;
    scene.add(t);
    scenery.push(t);
  }
}

/* ==================================================================== */
/*  Dust puffs (spawned from real hoof contacts)                        */
/* ==================================================================== */

function makePuffTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 3, 32, 32, 30);
  grad.addColorStop(0, 'rgba(216,190,150,0.9)');
  grad.addColorStop(0.55, 'rgba(205,180,140,0.42)');
  grad.addColorStop(1, 'rgba(205,180,140,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const puffTex = makePuffTexture();
const dust = [];
for (let i = 0; i < 90; i++) {
  const mat = new THREE.SpriteMaterial({
    map: puffTex, transparent: true, opacity: 0, depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.visible = false;
  scene.add(sprite);
  dust.push({ sprite, active: false, life: 0, maxLife: 1, vx: 0, vy: 0, vz: 0, grow: 1, size: 0.2 });
}

function spawnDust(x, z, count, kick) {
  if (!state.dust) return;
  let spawned = 0;
  for (const d of dust) {
    if (spawned >= count) break;
    if (d.active) continue;
    spawned++;
    d.active = true;
    d.life = 0;
    d.maxLife = 0.5 + Math.random() * 0.4;
    d.sprite.visible = true;
    d.sprite.position.set(
      x + (Math.random() - 0.5) * 0.15,
      0.05 + Math.random() * 0.1,
      z + (Math.random() - 0.5) * 0.15
    );
    d.vx = -(1.2 + Math.random() * 2.6) * kick;
    d.vy = 0.35 + Math.random() * 0.75;
    d.vz = (Math.random() - 0.5) * 1.0;
    d.grow = 0.4 + Math.random() * 0.45;
    d.size = 0.10 + Math.random() * 0.10;
    d.sprite.scale.setScalar(d.size);
    d.sprite.material.opacity = 0.42;
  }
}

function updateDust(dt) {
  for (const d of dust) {
    if (!d.active) continue;
    d.life += dt;
    if (d.life >= d.maxLife) {
      d.active = false;
      d.sprite.visible = false;
      continue;
    }
    const k = d.life / d.maxLife;
    d.sprite.position.x += d.vx * dt;
    d.sprite.position.y += d.vy * dt;
    d.sprite.position.z += d.vz * dt;
    d.vy *= 1 - 1.6 * dt; // drag
    const s = d.size + d.grow * d.life;
    d.sprite.scale.set(s, s, 1);
    d.sprite.material.opacity = 0.42 * (1 - k) * (1 - k);
  }
}

/* ==================================================================== */
/*  Horses: scanned GLB (default) + procedural sculpt (menu toggle)     */
/* ==================================================================== */

const state = {
  speed: 1, paused: false,
  gait: 'gallop',          // internal key: walk|trot|tolt|gallop
  dust: true,
  horse: 'scanned',         // scanned | sculpt
};

// procedural sculpt
const sculpt = buildHorse();
sculpt.root.visible = false;
scene.add(sculpt.root);

// scanned horse
let scanned = null;
let mixer = null;
let clipFor = {};   // gait key -> AnimationClip
let scanHoofBones = [];
let scanAction = null;
const SCAN_RATE = { walk: 1, trot: 1, tolt: 1.75, gallop: 1 }; // tolt = walk cadence sped up
let scanRate = 1;

function clipNamed(list, re) {
  return list.find((c) => re.test(c.name)) || null;
}

function applyScannedGait(name) {
  if (!mixer) return;
  const key = normGait(name);
  const clip = clipFor[key];
  scanRate = SCAN_RATE[key] || 1;
  if (clip) {
    const next = mixer.clipAction(clip).reset();
    next.setLoop(THREE.LoopRepeat);
    next.play();
    if (scanAction) scanAction.crossFadeTo(next, 0.35, false);
    scanAction = next;
  }
  mixer.timeScale = state.speed * scanRate;
  state.gait = key;
}

function applyGait(key) {
  state.gait = key;
  if (state.horse === 'scanned') applyScannedGait(key);
  else sculpt.setGait(key);
}

new GLTFLoader().loadAsync('assets/bay-horse.glb').then((gltf) => {
  const model = gltf.scene;
  model.rotation.y = Math.PI / 2; // model faces +Z; the world scrolls along +X
  model.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  scene.add(model);
  scanned = model;
  mixer = new THREE.AnimationMixer(model);

  clipFor = {
    walk: clipNamed(gltf.animations, /walk/i),
    trot: clipNamed(gltf.animations, /trot/i),
    gallop: clipNamed(gltf.animations, /gallop/i),
  };
  clipFor.tolt = clipFor.walk; // four-beat, no suspension: walk cycle at tolt cadence

  model.traverse((o) => {
    if (o.isBone && /hoof|foot|toe|fetlock|coronet/i.test(o.name)) scanHoofBones.push(o);
  });

  applyScannedGait(state.gait);
  document.getElementById('loading').hidden = true;
}).catch((err) => {
  console.error(err);
  const el = document.getElementById('loading');
  el.textContent = 'Could not load the horse model; staying on the procedural sculpt.';
  setTimeout(() => { el.hidden = true; }, 2500);
  state.horse = 'sculpt';
  sculpt.root.visible = true;
});

function activeHoofBones() {
  return state.horse === 'scanned' ? scanHoofBones : sculpt.hoofBones;
}
function activeT0() {
  return state.horse === 'scanned' ? 0.5 : sculpt.T0;
}

let groundSpeed = 8; // m/s, auto-measured from stance-phase hoof motion
const hoofState = [];
const tmpVec = new THREE.Vector3();

function updateHoofEffects(dt, bones) {
  if (!bones.length) return;
  let stanceSum = 0, stanceN = 0;

  bones.forEach((bone, i) => {
    bone.getWorldPosition(tmpVec);
    const st = hoofState[i];
    if (!st) {
      hoofState[i] = { x: tmpVec.x, y: tmpVec.y, z: tmpVec.z };
      return;
    }
    const vx = (tmpVec.x - st.x) / dt;

    // measure ground speed while the hoof is planted and sweeping backwards
    if (tmpVec.y < 0.35 && vx < 0) {
      stanceSum += -vx;
      stanceN++;
    }
    // touchdown / liftoff dust
    if (st.y >= 0.30 && tmpVec.y < 0.30) spawnDust(tmpVec.x, tmpVec.z, 3, 1.0);
    else if (st.y <= 0.34 && tmpVec.y > 0.34) spawnDust(tmpVec.x, tmpVec.z, 2, 1.4);

    st.x = tmpVec.x; st.y = tmpVec.y; st.z = tmpVec.z;
  });

  if (stanceN > 0) {
    groundSpeed += (stanceSum / stanceN - groundSpeed) * Math.min(1, dt * 3);
  }
}

/* ==================================================================== */
/*  Post-processing: SSAO -> bloom -> tone map -> FXAA                  */
/* ==================================================================== */

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));

const ssao = new SSAOPass(scene, camera);
ssao.kernelRadius = 0.35;
ssao.minDistance = 0.0008;
ssao.maxDistance = 0.12;
composer.addPass(ssao);

const bloom = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight), 0.12, 0.5, 0.85
);
composer.addPass(bloom);

composer.addPass(new OutputPass());

const fxaa = new ShaderPass(FXAAShader);
fxaa.material.uniforms.resolution.value.set(
  1 / (window.innerWidth * renderer.getPixelRatio()),
  1 / (window.innerHeight * renderer.getPixelRatio())
);
composer.addPass(fxaa);

/* ==================================================================== */
/*  Camera controls (minimal orbit)                                     */
/* ==================================================================== */

const CAM_HOME = { theta: 0.9, phi: 1.32, radius: 7.0 };
const ctrl = {
  ...CAM_HOME,
  target: new THREE.Vector3(0, 1.1, 0),
  auto: true,
  dragging: false,
};

function updateCamera() {
  const sp = new THREE.Spherical(ctrl.radius, ctrl.phi, ctrl.theta);
  camera.position.setFromSpherical(sp).add(ctrl.target);
  camera.lookAt(ctrl.target);
}

const pointers = new Map();
let pinchDist = 0;

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  ctrl.dragging = true;
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (!pointers.has(e.pointerId)) return;
  const p = pointers.get(e.pointerId);
  const dx = e.clientX - p.x;
  const dy = e.clientY - p.y;
  p.x = e.clientX;
  p.y = e.clientY;

  if (pointers.size === 1) {
    ctrl.theta -= dx * 0.006;
    ctrl.phi = clamp(ctrl.phi - dy * 0.006, 0.25, 1.52);
  } else if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinchDist > 0) ctrl.radius = clamp(ctrl.radius * (pinchDist / d), 3.2, 16);
    pinchDist = d;
  }
});

function endPointer(e) {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinchDist = 0;
  if (pointers.size === 0) ctrl.dragging = false;
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  ctrl.radius = clamp(ctrl.radius * (1 + e.deltaY * 0.0012), 3.2, 16);
}, { passive: false });

/* ==================================================================== */
/*  Menu                                                                */
/* ==================================================================== */

const $ = (id) => document.getElementById(id);
const menu = $('menu');
const menuOpenBtn = $('menuOpen');

$('menuToggle').addEventListener('click', () => {
  menu.classList.remove('open');
  menuOpenBtn.hidden = false;
});
menuOpenBtn.addEventListener('click', () => {
  menu.classList.add('open');
  menuOpenBtn.hidden = true;
});

const gaitSeg = $('gaitSeg');
const normGait = (s) =>
  String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

gaitSeg.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-gait]');
  if (!btn) return;
  applyGait(normGait(btn.dataset.gait));
  for (const b of gaitSeg.querySelectorAll('button')) {
    b.classList.toggle('on', b === btn);
  }
});

const playBtn = $('playBtn');
const speedInput = $('speed');
const speedVal = $('speedVal');
const orbitBtn = $('orbitBtn');
const dustBtn = $('dustBtn');
const aoBtn = $('aoBtn');
const resetBtn = $('resetBtn');
const coatSelect = $('coat');
const lightSelect = $('light');
const climateSelect = $('climate');
const furInput = $('fur');
const horseSelect = $('horse');

function setPaused(p) {
  state.paused = p;
  playBtn.textContent = p ? '▶ Resume' : '⏸ Pause';
  playBtn.classList.toggle('on', p);
}
playBtn.addEventListener('click', () => setPaused(!state.paused));

speedInput.addEventListener('input', () => {
  state.speed = parseFloat(speedInput.value);
  speedVal.textContent = state.speed.toFixed(1) + '×';
  if (mixer) mixer.timeScale = state.speed * scanRate;
});

orbitBtn.addEventListener('click', () => {
  ctrl.auto = !ctrl.auto;
  orbitBtn.classList.toggle('on', ctrl.auto);
  if (ctrl.auto) camPreset.value = 'orbit';
});

dustBtn.addEventListener('click', () => {
  state.dust = !state.dust;
  dustBtn.classList.toggle('on', state.dust);
});

aoBtn.addEventListener('click', () => {
  ssao.enabled = !ssao.enabled;
  aoBtn.classList.toggle('on', ssao.enabled);
});

resetBtn.addEventListener('click', () => {
  Object.assign(ctrl, CAM_HOME);
  ctrl.target.set(0, 1.1, 0);
  updateCamera();
});

coatSelect.addEventListener('change', () => sculpt.setCoat(coatSelect.value));
lightSelect.addEventListener('change', () => { applyPreset(lightSelect.value); applyClimate(); });

/* climate: cold = cooler ambient light, frosted ground, shrunken scrotum */
function applyClimate() {
  const cold = climateSelect.value === 'cold';
  hemi.color.set(cold ? 0xdfe9f5 : 0xffe2b8);
  const p = PRESETS[lightSelect.value] || PRESETS.golden;
  groundMat.color.set(p.groundCol || 0xffffff);
  if (cold) groundMat.color.lerp(new THREE.Color(0xdfe7ee), 0.55);
  if (sculpt.setClimate) sculpt.setClimate(cold);
}
climateSelect.addEventListener('change', applyClimate);
furInput.addEventListener('input', () => {
  sculpt.mesh.material.bumpScale = parseFloat(furInput.value);
});

/* camera presets / FOV / screenshot / fullscreen */
const camPreset = $('camPreset');
const fovInput = $('fov');
const shotBtn = $('shotBtn');
const fsBtn = $('fsBtn');

const CAM_PRESETS = {
  orbit: null, // keep current framing, re-enable auto-orbit
  side:  { theta: 0,           phi: 1.35, radius: 6.5, target: [0, 1.05, 0] },
  front: { theta: Math.PI / 2, phi: 1.30, radius: 6.0, target: [0.4, 1.1, 0] },
  close: { theta: 0.5,         phi: 1.35, radius: 2.6, target: [1.05, 1.75, 0] },
  low:   { theta: 0.4,         phi: 1.50, radius: 5.0, target: [0, 0.8, 0] },
  top:   { theta: 0.8,         phi: 0.45, radius: 8.0, target: [0, 1.0, 0] },
};

camPreset.addEventListener('change', () => {
  const p = CAM_PRESETS[camPreset.value];
  if (camPreset.value === 'orbit') {
    ctrl.auto = true;
  } else if (p) {
    ctrl.auto = false;
    ctrl.theta = p.theta;
    ctrl.phi = p.phi;
    ctrl.radius = p.radius;
    ctrl.target.set(...p.target);
  }
  orbitBtn.classList.toggle('on', ctrl.auto);
});

fovInput.addEventListener('input', () => {
  camera.fov = parseFloat(fovInput.value);
  camera.updateProjectionMatrix();
});

let pendingShot = false;
shotBtn.addEventListener('click', () => { pendingShot = true; });

fsBtn.addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => {});
});

horseSelect.addEventListener('change', () => {
  state.horse = horseSelect.value;
  const isScan = state.horse === 'scanned' && !!scanned;
  sculpt.root.visible = !isScan;
  if (scanned) scanned.visible = isScan;
  hoofState.length = 0;
  groundSpeed = 8;
  if (isScan) applyScannedGait(state.gait);
  else sculpt.setGait(state.gait);
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && e.target === document.body) {
    e.preventDefault();
    setPaused(!state.paused);
  }
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  fxaa.material.uniforms.resolution.value.set(
    1 / (window.innerWidth * renderer.getPixelRatio()),
    1 / (window.innerHeight * renderer.getPixelRatio())
  );
});

/* ==================================================================== */
/*  Main loop                                                           */
/* ==================================================================== */

applyPreset('golden');
applyClimate();
sculpt.setGait(state.gait);
updateCamera();

const clock = new THREE.Clock();
let phase = 0;

renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);

  if (!state.paused) {
    if (state.horse === 'scanned' && mixer) {
      mixer.update(dt);
    } else {
      phase = frac(phase + (dt * state.speed) / sculpt.T0);
      sculpt.update(phase);
    }
    updateHoofEffects(dt, activeHoofBones());

    // ground & scenery stream backwards at the measured hoof speed,
    // so planted hooves never slide
    groundTexOffset(dt);
    updateDust(dt);
  }

  if (ctrl.auto && !ctrl.dragging) ctrl.theta += 0.08 * dt;
  updateCamera();
  composer.render();

  if (pendingShot) {
    pendingShot = false;
    const a = document.createElement('a');
    a.download = 'gallop.png';
    a.href = renderer.domElement.toDataURL('image/png');
    a.click();
  }
});

// one texture tile = 4 m
function groundTexOffset(dt) {
  dirtDiff.offset.x += (groundSpeed * dt) / 4;
  dirtNor.offset.x = dirtDiff.offset.x;
  dirtRough.offset.x = dirtDiff.offset.x;
  for (const obj of scenery) {
    obj.position.x -= groundSpeed * dt;
    if (obj.position.x < -45) obj.position.x += 90;
  }
}

// small debug hook (used for tuning/verification)
window.__gallop = {
  ctrl,
  state,
  sculpt,
  applyPreset,
  get scene() { return scene; },
  get scanned() { return scanned; },
  get mixer() { return mixer; },
  get hoofBones() { return scanHoofBones; },
  setPhase(p) {
    phase = p;
    sculpt.update(phase);
    sculpt.mesh.updateMatrixWorld(true);
  },
  get groundSpeed() { return groundSpeed; },
};