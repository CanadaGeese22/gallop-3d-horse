import * as THREE from 'three';
import { buildHorse } from './horseAsset.js';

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
const camera = new THREE.PerspectiveCamera(
  42, window.innerWidth / window.innerHeight, 0.1, 400
);

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const frac = (x) => x - Math.floor(x);

/* ==================================================================== */
/*  Sky dome + time-of-day presets                                      */
/* ==================================================================== */

const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  depthWrite: false,
  uniforms: {
    top:     { value: new THREE.Color(0x86aecf) },
    horizon: { value: new THREE.Color(0xf3d9ae) },
    sunDir:  { value: new THREE.Vector3(0, 1, 0) },
    sunCol:  { value: new THREE.Color(0xffc07a) },
  },
  vertexShader: /* glsl */`
    varying vec3 vDir;
    void main() {
      vDir = normalize(position);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */`
    varying vec3 vDir;
    uniform vec3 top, horizon, sunCol, sunDir;
    void main() {
      float h = vDir.y;
      vec3 c = mix(horizon, top, pow(smoothstep(0.0, 0.45, h), 0.75));
      c = mix(c, horizon * 0.92, smoothstep(0.0, -0.25, h));
      float d = max(dot(vDir, sunDir), 0.0);
      c += sunCol * (pow(d, 90.0) * 1.1 + pow(d, 10.0) * 0.16);
      gl_FragColor = vec4(c, 1.0);
    }`,
});
scene.add(new THREE.Mesh(new THREE.SphereGeometry(150, 32, 16), skyMat));

const LIGHT_PRESETS = {
  golden: {
    sunPos: [-9, 7, -5], sunCol: 0xffd7a3, sunInt: 2.4,
    hemiInt: 0.45, fillInt: 0.35, exposure: 1.05,
    top: 0x86aecf, horizon: 0xf3d9ae, glow: 0xffc07a,
  },
  noon: {
    sunPos: [4, 12, 3], sunCol: 0xfff2e0, sunInt: 3.0,
    hemiInt: 0.7, fillInt: 0.25, exposure: 1.0,
    top: 0x74a8d8, horizon: 0xdfe9ee, glow: 0xfff4dc,
  },
  dusk: {
    sunPos: [-10, 2.5, -4], sunCol: 0xff9a5e, sunInt: 2.0,
    hemiInt: 0.35, fillInt: 0.3, exposure: 1.1,
    top: 0x4a5a8a, horizon: 0xe89a62, glow: 0xff8a4a,
  },
};

/* ==================================================================== */
/*  Lights                                                              */
/* ==================================================================== */

const hemi = new THREE.HemisphereLight(0xffe2b8, 0x8f7350, 0.45);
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

const fill = new THREE.DirectionalLight(0xa8c0d8, 0.35);
fill.position.set(7, 4, 6);
scene.add(fill);

scene.fog = new THREE.Fog(0xf3d9ae, 26, 95);

function applyLight(name) {
  const p = LIGHT_PRESETS[name] || LIGHT_PRESETS.golden;
  sun.position.set(...p.sunPos);
  sun.color.set(p.sunCol);
  sun.intensity = p.sunInt;
  hemi.intensity = p.hemiInt;
  fill.intensity = p.fillInt;
  renderer.toneMappingExposure = p.exposure;
  skyMat.uniforms.top.value.set(p.top);
  skyMat.uniforms.horizon.value.set(p.horizon);
  skyMat.uniforms.sunCol.value.set(p.glow);
  skyMat.uniforms.sunDir.value.set(...p.sunPos).normalize();
  scene.fog.color.set(p.horizon);
}
applyLight('golden');

/* ==================================================================== */
/*  Environment map (warm sky + ground bounce + sun, for PBR reflections) */
/* ==================================================================== */

{
  const envScene = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      sky:    { value: new THREE.Color(0xbdd7ee) },
      ground: { value: new THREE.Color(0xb59a72) },
      sunDir: { value: new THREE.Vector3(-0.6, 0.45, -0.4).normalize() },
      sunCol: { value: new THREE.Color(0xffd9a0).multiplyScalar(6) },
    },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vDir;
      uniform vec3 sky, ground, sunCol, sunDir;
      void main() {
        vec3 c = mix(ground, sky, smoothstep(-0.15, 0.35, vDir.y));
        c += sunCol * pow(max(dot(vDir, sunDir), 0.0), 24.0);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), mat));
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(envScene, 0.02).texture;
  pmrem.dispose();
}

/* ==================================================================== */
/*  Ground (scrolling dirt) + scattered rocks & grass                   */
/* ==================================================================== */

function makeGroundTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#c8a878';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1400; i++) {
    const shade = 0.82 + Math.random() * 0.36;
    const r = Math.round(200 * shade), gg = Math.round(168 * shade), b = Math.round(120 * shade);
    g.fillStyle = `rgba(${r},${gg},${b},${0.25 + Math.random() * 0.4})`;
    const s = 1 + Math.random() * 3;
    g.fillRect(Math.random() * 256, Math.random() * 256, s, s);
  }
  g.globalAlpha = 0.08;
  for (let i = 0; i < 26; i++) {
    g.fillStyle = Math.random() > 0.5 ? '#8a6f4a' : '#e0c294';
    g.fillRect(0, Math.random() * 256, 256, 1 + Math.random() * 2);
  }
  g.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(60, 60);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}

const groundTex = makeGroundTexture();
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(300, 300),
  new THREE.MeshStandardMaterial({ map: groundTex, roughness: 1, metalness: 0 })
);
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
    d.grow = 0.5 + Math.random() * 0.55;
    d.size = 0.14 + Math.random() * 0.14;
    d.sprite.scale.setScalar(d.size);
    d.sprite.material.opacity = 0.55;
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
    d.sprite.material.opacity = 0.55 * (1 - k) * (1 - k);
  }
}

/* ==================================================================== */
/*  The horse: sculpted + rigged in js/horseAsset.js                    */
/* ==================================================================== */

const state = { speed: 1, paused: false, gait: 'Gallop', dust: true };
const horse = buildHorse();
scene.add(horse.root);

let groundSpeed = 8; // m/s, auto-measured from stance-phase hoof motion
const hoofState = [];
const tmpVec = new THREE.Vector3();

function updateHoofEffects(dt) {
  let stanceSum = 0, stanceN = 0;

  horse.hoofBones.forEach((bone, i) => {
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

// gait segmented buttons
const gaitSeg = $('gaitSeg');
gaitSeg.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-gait]');
  if (!btn) return;
  state.gait = btn.dataset.gait;
  horse.setGait(state.gait);
  for (const b of gaitSeg.querySelectorAll('button')) {
    b.classList.toggle('on', b === btn);
  }
});

const playBtn = $('playBtn');
const speedInput = $('speed');
const speedVal = $('speedVal');
const orbitBtn = $('orbitBtn');
const dustBtn = $('dustBtn');
const resetBtn = $('resetBtn');
const coatSelect = $('coat');
const lightSelect = $('light');
const furInput = $('fur');

function setPaused(p) {
  state.paused = p;
  playBtn.textContent = p ? '▶ Resume' : '⏸ Pause';
  playBtn.classList.toggle('on', p);
}
playBtn.addEventListener('click', () => setPaused(!state.paused));

speedInput.addEventListener('input', () => {
  state.speed = parseFloat(speedInput.value);
  speedVal.textContent = state.speed.toFixed(1) + '×';
});

orbitBtn.addEventListener('click', () => {
  ctrl.auto = !ctrl.auto;
  orbitBtn.classList.toggle('on', ctrl.auto);
});

dustBtn.addEventListener('click', () => {
  state.dust = !state.dust;
  dustBtn.classList.toggle('on', state.dust);
});

resetBtn.addEventListener('click', () => {
  Object.assign(ctrl, CAM_HOME);
  ctrl.target.set(0, 1.1, 0);
  updateCamera();
});

coatSelect.addEventListener('change', () => horse.setCoat(coatSelect.value));
lightSelect.addEventListener('change', () => applyLight(lightSelect.value));
furInput.addEventListener('input', () => {
  horse.mesh.material.bumpScale = parseFloat(furInput.value);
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
});

/* ==================================================================== */
/*  Main loop                                                           */
/* ==================================================================== */

const clock = new THREE.Clock();
let phase = 0;

renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);

  if (!state.paused) {
    phase = frac(phase + (dt * state.speed) / horse.T0);
    horse.update(phase);
    updateHoofEffects(dt);

    // ground & scenery stream backwards at the measured hoof speed,
    // so planted hooves never slide
    groundTex.offset.x += (groundSpeed * dt) / 4; // one texture tile = 4 m
    for (const obj of scenery) {
      obj.position.x -= groundSpeed * dt;
      if (obj.position.x < -45) obj.position.x += 90;
    }

    updateDust(dt);
  }

  if (ctrl.auto && !ctrl.dragging) ctrl.theta += 0.08 * dt;
  updateCamera();
  renderer.render(scene, camera);
});

updateCamera();

// small debug hook (used for tuning/verification)
window.__gallop = {
  ctrl,
  state,
  horse,
  setPhase(p) {
    phase = p;
    horse.update(phase);
    horse.mesh.updateMatrixWorld(true);
  },
  get groundSpeed() { return groundSpeed; },
};