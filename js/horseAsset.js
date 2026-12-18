import * as THREE from 'three';

/* ==================================================================== */
/*  A horse sculpted in code: lofted organic surfaces, vertex-colour    */
/*  coat, a real bone skeleton, and skinned skeletal animation.        */
/*  No external assets — this file *is* the asset.                      */
/* ==================================================================== */

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const frac = (x) => x - Math.floor(x);
function smooth(a, b, x) {
  x = clamp((x - a) / (b - a), 0, 1);
  return x * x * (3 - 2 * x);
}
const lerp = (a, b, t) => a + (b - a) * t;

/* -------------------------------------------------------------------- */
/*  Palette (sRGB hex; THREE.Color converts to linear)                  */
/* -------------------------------------------------------------------- */

const COL = {
  belly: new THREE.Color(0x7b5433),
  back:  new THREE.Color(0x54351c),
  points: new THREE.Color(0x241a12), // legs below the knee
  mane:  new THREE.Color(0x201509),
  muzzle: new THREE.Color(0x3a2a1c),
};

// coat presets, used by the menu's coat picker
const PALETTES = {
  bay:      { belly: 0x7b5433, back: 0x54351c, points: 0x241a12, mane: 0x201509, muzzle: 0x3a2a1c },
  black:    { belly: 0x332b26, back: 0x1b1613, points: 0x0e0b09, mane: 0x0b0908, muzzle: 0x241d18 },
  chestnut: { belly: 0x93502a, back: 0x71351a, points: 0x502a12, mane: 0x40200e, muzzle: 0x63351c },
  dapple:   { belly: 0xa8a49c, back: 0x87837b, points: 0x55524c, mane: 0x403d38, muzzle: 0x77736c },
  palomino: { belly: 0xcf9c5c, back: 0xb57f40, points: 0x8f6830, mane: 0xe9d9b4, muzzle: 0xa87e42 },
};

const _ca = new THREE.Color(), _cb = new THREE.Color();
function colorFor(p, role, t) {
  if (role === 1) { _ca.set(p.back); _cb.set(p.points); return _ca.lerp(_cb, t); }
  if (role === 2) return _ca.set(p.mane);
  if (role === 3) return _ca.set(p.muzzle);
  _ca.set(p.belly); _cb.set(p.back);
  return _ca.lerp(_cb, t);
}

function bodyColor(y) {
  return COL.belly.clone().lerp(COL.back, clamp((y - 0.85) / 0.65, 0, 1));
}

/* -------------------------------------------------------------------- */
/*  Loft builder: planar-curve tubes with elliptical (super-ish) rings   */
/* -------------------------------------------------------------------- */

const BONE_NAMES = [
  'root', 'spine1', 'spine2', 'spine3', 'neck1', 'neck2', 'head',
  'tail1', 'tail2',
  'shoF_L', 'kneeF_L', 'footF_L', 'shoF_R', 'kneeF_R', 'footF_R',
  'hipH_L', 'hockH_L', 'footH_L', 'hipH_R', 'hockH_R', 'footH_R',
];
const BONE_IDX = Object.fromEntries(BONE_NAMES.map((n, i) => [n, i]));

function makeBuilder(ringSegs = 12) {
  const pos = [], col = [], uv = [], wIdx = [], wWgt = [], idx = [];
  const role = [], tpar = [], jit = []; // for coat recolouring

  // station: { p:[x,y], z, w, h, c:THREE.Color, b:[[boneName, weight], ...] }
  function loft(stations) {
    const n = stations.length;
    const rings = [];
    let cum = 0;
    for (let i = 0; i < n; i++) {
      const s = stations[i];
      if (i > 0) {
        cum += Math.hypot(s.p[0] - stations[i - 1].p[0], s.p[1] - stations[i - 1].p[1]);
      }
      const prev = stations[Math.max(0, i - 1)];
      const next = stations[Math.min(n - 1, i + 1)];
      let tx = next.p[0] - prev.p[0], ty = next.p[1] - prev.p[1];
      const tl = Math.hypot(tx, ty) || 1;
      tx /= tl; ty /= tl;
      const hx = -ty, hy = tx; // "up" within the XY plane
      const ring = [];
      for (let j = 0; j < ringSegs; j++) {
        const th = (j / ringSegs) * TAU;
        const cz = Math.cos(th), sy = Math.sin(th);
        // squash the bottom slightly for a barrel-like belly
        const hEff = sy < 0 ? s.h * 0.88 : s.h;
        pos.push(s.p[0] + hx * hEff * sy, s.p[1] + hy * hEff * sy, (s.z || 0) + s.w * cz);
        const jitter = 0.96 + 0.08 * frac(Math.sin(i * 12.9898 + j * 78.233) * 43758.5453);
        col.push(s.c.r * jitter, s.c.g * jitter, s.c.b * jitter);
        role.push(s.role ?? 0);
        tpar.push(s.t ?? 0);
        jit.push(jitter);
        wIdx.push(s.b.map(([nm]) => BONE_IDX[nm]));
        wWgt.push(s.b.map(([, w]) => w));
        uv.push(j / ringSegs, cum * 0.7);
        ring.push(pos.length / 3 - 1);
      }
      rings.push(ring);
    }
    // side walls (winding chosen for outward normals)
    for (let i = 0; i < n - 1; i++) {
      for (let j = 0; j < ringSegs; j++) {
        const j2 = (j + 1) % ringSegs;
        const a = rings[i][j], b = rings[i][j2];
        const c = rings[i + 1][j2], d = rings[i + 1][j];
        idx.push(a, c, b, a, d, c);
      }
    }
    // caps
    for (const [si, flip] of [[0, false], [n - 1, true]]) {
      const s = stations[si];
      const cen = pos.length / 3;
      pos.push(s.p[0], s.p[1], s.z || 0);
      col.push(s.c.r, s.c.g, s.c.b);
      role.push(s.role ?? 0);
      tpar.push(s.t ?? 0);
      jit.push(1);
      uv.push(0.5, cum * 0.7);
      wIdx.push(s.b.map(([nm]) => BONE_IDX[nm]));
      wWgt.push(s.b.map(([, w]) => w));
      for (let j = 0; j < ringSegs; j++) {
        const j2 = (j + 1) % ringSegs;
        if (!flip) idx.push(cen, rings[si][j], rings[si][j2]);
        else idx.push(cen, rings[si][j2], rings[si][j]);
      }
    }
  }

  function build() {
    const geo = new THREE.BufferGeometry();
    const n = pos.length / 3;
    const sIdx = new Uint16Array(n * 4);
    const sWgt = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const ids = wIdx[i], ws = wWgt[i];
      let sum = 0;
      for (let k = 0; k < 4; k++) {
        if (k < ids.length) { sIdx[i * 4 + k] = ids[k]; sWgt[i * 4 + k] = ws[k]; sum += ws[k]; }
      }
      if (sum > 0 && Math.abs(sum - 1) > 1e-4) {
        for (let k = 0; k < 4; k++) sWgt[i * 4 + k] /= sum;
      }
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(sIdx, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sWgt, 4));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  return { loft, build, roles: role, ts: tpar, jits: jit };
}

/* -------------------------------------------------------------------- */
/*  Surface refinement: Catmull-Rom subdivision of the station tables    */
/*  (denser + smoother than linear interpolation, same silhouette)       */
/* -------------------------------------------------------------------- */

function cr(a, b, c, d, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * ((2 * b) + (-a + c) * t +
    (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
}

function subdivide(stations, factor) {
  const val = (i, key) => {
    const s = stations[clamp(i, 0, stations.length - 1)];
    if (key === 'x' || key === 'y') return s.p[key === 'x' ? 0 : 1];
    if (key === 'z') return s.z || 0;
    return s[key];
  };
  const out = [];
  for (let i = 0; i < stations.length - 1; i++) {
    for (let k = 0; k < factor; k++) {
      const t = k / factor;
      const s = stations[i];
      out.push({
        p: [
          cr(val(i - 1, 'x'), val(i, 'x'), val(i + 1, 'x'), val(i + 2, 'x'), t),
          cr(val(i - 1, 'y'), val(i, 'y'), val(i + 1, 'y'), val(i + 2, 'y'), t),
        ],
        z: cr(val(i - 1, 'z'), val(i, 'z'), val(i + 1, 'z'), val(i + 2, 'z'), t),
        w: Math.max(0.005, cr(val(i - 1, 'w'), val(i, 'w'), val(i + 1, 'w'), val(i + 2, 'w'), t)),
        h: Math.max(0.005, cr(val(i - 1, 'h'), val(i, 'h'), val(i + 1, 'h'), val(i + 2, 'h'), t)),
        b: s.b, c: s.c, role: s.role, t: s.t, dorsal: s.dorsal,
      });
    }
  }
  out.push(stations[stations.length - 1]);
  return out;
}

/* -------------------------------------------------------------------- */
/*  Rest-pose stations (metres, facing +X, hooves on y=0)               */
/* -------------------------------------------------------------------- */

const B = (name, w = 1) => [[name, w]];
const BB = (a, aw, b, bw) => [[a, aw], [b, bw]];

function bodyStations() {
  const s = [];
  const st = (p, w, h, b, c) => s.push({
    p, w, h, b, c: c || bodyColor(p[1]),
    role: c ? 3 : 0, t: clamp((p[1] - 0.85) / 0.65, 0, 1),
  });
  // anatomical top line / belly line: deep girth behind the elbow, tuck-up
  // rising behind it, withers peak, flat back, point of hip and buttock
  st([0.85, 1.15], 0.26, 0.20, B('spine1'));             // point of chest
  st([0.62, 1.175], 0.30, 0.325, B('spine1'));           // shoulder / triceps
  st([0.35, 1.165], 0.33, 0.385, BB('spine1', 0.6, 'spine2', 0.4)); // girth, deepest
  st([0.10, 1.225], 0.34, 0.305, BB('spine1', 0.2, 'spine2', 0.8)); // barrel
  st([-0.15, 1.27], 0.30, 0.25, B('spine2'));            // loin
  st([-0.45, 1.30], 0.31, 0.25, BB('spine2', 0.6, 'spine3', 0.4));  // hip
  st([-0.72, 1.30], 0.28, 0.20, B('spine3'));            // gluteal / point of buttock
  st([-0.92, 1.285], 0.20, 0.135, B('spine3'));          // tail root cap
  return s;
}

function neckHeadStations() {
  // one continuous loft: chest -> arched neck -> poll -> skull -> cheek ->
  // nasal bridge -> nostril -> lip; plus a separate jaw mass
  const s = [];
  const st = (p, w, h, b, c) => s.push({
    p, w, h, b, c: c || bodyColor(p[1]),
    role: c ? 3 : 0, t: clamp((p[1] - 0.85) / 0.65, 0, 1),
  });
  st([0.58, 1.30], 0.26, 0.34, BB('spine1', 0.7, 'neck1', 0.3)); // buried in chest
  st([0.70, 1.48], 0.22, 0.30, B('neck1'));
  st([0.82, 1.66], 0.18, 0.26, BB('neck1', 0.6, 'neck2', 0.4));
  st([0.94, 1.82], 0.14, 0.20, B('neck2'));
  st([1.06, 1.94], 0.11, 0.14, BB('neck2', 0.6, 'head', 0.4));   // poll
  st([1.14, 1.94], 0.12, 0.15, B('head'));                       // skull / forehead
  st([1.26, 1.88], 0.115, 0.14, B('head'));                      // cheek
  st([1.40, 1.79], 0.085, 0.10, B('head'));                      // nasal bridge
  st([1.52, 1.71], 0.075, 0.085, B('head'), COL.muzzle.clone()); // nostril flare
  st([1.56, 1.66], 0.060, 0.060, B('head'), COL.muzzle.clone()); // lip / chin
  // jaw, overlapped deep into the skull
  st([1.10, 1.86], 0.09, 0.07, B('head'));
  st([1.30, 1.80], 0.07, 0.06, B('head'));
  st([1.46, 1.70], 0.05, 0.045, B('head'));
  return s;
}

function maneStations() {
  const s = [];
  const st = (p, w, h, b) => s.push({ p, w, h, b, c: COL.mane.clone(), role: 2 });
  // crest ridge sitting ON the neck loft surface: each point is the neck
  // station centre offset along the local surface normal (crest faces up-back)
  st([0.42, 1.52], 0.030, 0.08, BB('spine1', 0.5, 'neck1', 0.5));
  st([0.45, 1.65], 0.034, 0.09, B('neck1'));
  st([0.61, 1.81], 0.032, 0.08, BB('neck1', 0.4, 'neck2', 0.6));
  st([0.79, 1.95], 0.026, 0.07, B('neck2'));
  st([0.99, 2.06], 0.022, 0.05, BB('neck2', 0.3, 'head', 0.7)); // forelock
  return s;
}

function tailStations() {
  const s = [];
  const st = (p, w, h, b) => s.push({ p, w, h, b, c: COL.mane.clone(), role: 2 });
  st([-0.90, 1.30], 0.070, 0.080, B('tail1'));
  st([-1.02, 1.12], 0.060, 0.070, BB('tail1', 0.5, 'tail2', 0.5));
  st([-1.10, 0.93], 0.045, 0.055, B('tail2'));
  st([-1.14, 0.76], 0.022, 0.030, B('tail2'));
  return s;
}

// loose strands hanging beside the main tail so it reads as hair, not a stick
function tailStrandStations(zOff, len) {
  const s = [];
  const st = (p, w, h, b) => s.push({ p, z: zOff, w, h, b, c: COL.mane.clone(), role: 2 });
  st([-0.88, 1.28], 0.028, 0.032, B('tail1'));
  st([-0.98, 1.28 - 0.34 * len], 0.022, 0.026, BB('tail1', 0.4, 'tail2', 0.6));
  st([-1.06, 1.28 - 0.62 * len], 0.012, 0.014, B('tail2'));
  return s;
}

function foreLegStations(side) {
  const z = side === '_L' ? 0.17 : -0.17;
  const s = [];
  const st = (p, w, h, b) => s.push({
    p, z, w, h, b, c: legColorBlend(p[1]).clone(),
    role: 1, t: 1 - smooth(0.46, 0.62, p[1]),
  });
  // shoulder -> forearm mass -> knee -> cannon -> fetlock -> pastern -> hoof
  // weights split sharply at the joint line so folds crease instead of stretch
  st([0.58, 1.30], 0.150, 0.180, B('shoF' + side));
  st([0.57, 1.05], 0.105, 0.115, B('shoF' + side));
  st([0.56, 0.85], 0.092, 0.098, B('shoF' + side));
  st([0.55, 0.62], 0.078, 0.080, B('kneeF' + side));
  st([0.545, 0.45], 0.052, 0.055, BB('kneeF' + side, 0.6, 'footF' + side, 0.4));
  st([0.54, 0.24], 0.050, 0.052, B('footF' + side));
  st([0.535, 0.14], 0.055, 0.058, B('footF' + side));   // pastern slope
  st([0.53, 0.05], 0.075, 0.075, B('footF' + side));    // hoof, flared wall
  return s;
}

function hindLegStations(side) {
  const z = side === '_L' ? 0.18 : -0.18;
  const s = [];
  const st = (p, w, h, b) => s.push({
    p, z, w, h, b, c: legColorBlend(p[1]).clone(),
    role: 1, t: 1 - smooth(0.46, 0.62, p[1]),
  });
  // thigh mass -> stifle -> gaskin -> hock -> cannon -> fetlock -> hoof
  st([-0.52, 1.32], 0.180, 0.200, B('hipH' + side));
  st([-0.48, 1.05], 0.135, 0.150, B('hipH' + side));    // quadriceps mass
  st([-0.46, 0.88], 0.090, 0.100, BB('hipH' + side, 0.7, 'hockH' + side, 0.3));
  st([-0.60, 0.65], 0.088, 0.098, BB('hipH' + side, 0.3, 'hockH' + side, 0.7));
  st([-0.72, 0.45], 0.070, 0.074, B('hockH' + side));   // hock
  st([-0.71, 0.32], 0.050, 0.054, BB('hockH' + side, 0.6, 'footH' + side, 0.4));
  st([-0.70, 0.22], 0.048, 0.050, B('footH' + side));
  st([-0.70, 0.05], 0.072, 0.072, B('footH' + side));   // hoof, flared wall
  return s;
}

// blend dark points in below the knee
const _lc = new THREE.Color();
function legColorBlend(y) {
  return _lc.copy(COL.points).lerp(COL.back, smooth(0.62, 0.46, y));
}

/* -------------------------------------------------------------------- */
/*  Skeleton                                                            */
/* -------------------------------------------------------------------- */

const REST = {
  root:   [0, 1.15, 0],
  spine1: [0.35, 1.30, 0],
  spine2: [-0.10, 1.32, 0],
  spine3: [-0.50, 1.36, 0],
  neck1:  [0.72, 1.52, 0],
  neck2:  [0.92, 1.78, 0],
  head:   [1.10, 1.96, 0],
  tail1:  [-0.95, 1.30, 0],
  tail2:  [-1.08, 1.02, 0],
};
for (const s of ['_L', '_R']) {
  const z = s === '_L' ? 0.17 : -0.17;
  const zh = s === '_L' ? 0.18 : -0.18;
  REST['shoF' + s]  = [0.58, 1.28, z];
  REST['kneeF' + s] = [0.55, 0.62, z];
  REST['footF' + s] = [0.54, 0.24, z];
  REST['hipH' + s]  = [-0.52, 1.28, zh];
  REST['hockH' + s] = [-0.72, 0.45, zh];
  REST['footH' + s] = [-0.70, 0.24, zh];
}
const PARENT = {
  root: null,
  spine1: 'root', spine2: 'spine1', spine3: 'spine2',
  neck1: 'spine1', neck2: 'neck1', head: 'neck2',
  tail1: 'spine3', tail2: 'tail1',
  shoF_L: 'spine1', kneeF_L: 'shoF_L', footF_L: 'kneeF_L',
  shoF_R: 'spine1', kneeF_R: 'shoF_R', footF_R: 'kneeF_R',
  hipH_L: 'spine3', hockH_L: 'hipH_L', footH_L: 'hockH_L',
  hipH_R: 'spine3', hockH_R: 'hipH_R', footH_R: 'hipH_R',
};

/* -------------------------------------------------------------------- */
/*  Gaits: footfall timing + body motion                                */
/* -------------------------------------------------------------------- */

const GAITS = {
  gallop: {
    // transverse gallop: hind pair lands first (phases 0.00/0.06), the fore
    // pair follows ~0.7 of the cycle later (0.70/0.76), one flight window
    T0: 0.30, bob: 0.16, roll: 0.02, windows: [[0.40, 0.72]],
    legs: [
      { pair: 0, side: '_L', phase: 0.70, d: 0.30, reach: 0.26, lift: 0.55, ease: 1.10, bend: 1 },
      { pair: 0, side: '_R', phase: 0.76, d: 0.30, reach: 0.26, lift: 0.55, ease: 1.10, bend: 1 },
      { pair: 1, side: '_L', phase: 0.00, d: 0.35, reach: 0.26, lift: 0.55, ease: 0.60, bend: -1 },
      { pair: 1, side: '_R', phase: 0.06, d: 0.35, reach: 0.26, lift: 0.55, ease: 0.60, bend: -1 },
    ],
  },
  trot: {
    T0: 0.42, bob: 0.10, roll: 0.03, windows: [[0.42, 0.58], [0.92, 1.08]],
    legs: [
      { pair: 0, side: '_L', phase: 0.00, d: 0.45, reach: 0.26, lift: 0.30, ease: 1.0, bend: 1 },
      { pair: 0, side: '_R', phase: 0.50, d: 0.45, reach: 0.26, lift: 0.30, ease: 1.0, bend: 1 },
      { pair: 1, side: '_L', phase: 0.50, d: 0.45, reach: 0.26, lift: 0.30, ease: 0.70, bend: -1 },
      { pair: 1, side: '_R', phase: 0.00, d: 0.45, reach: 0.26, lift: 0.30, ease: 0.70, bend: -1 },
    ],
  },
  // Icelandic four-beat: even footfalls, no suspension, glass-smooth ride
  tolt: {
    T0: 0.55, bob: 0.015, roll: 0.025, windows: [],
    legs: [
      { pair: 0, side: '_L', phase: 0.25, d: 0.50, reach: 0.26, lift: 0.22, ease: 0.8, bend: 1 },
      { pair: 0, side: '_R', phase: 0.75, d: 0.50, reach: 0.26, lift: 0.22, ease: 0.8, bend: 1 },
      { pair: 1, side: '_L', phase: 0.00, d: 0.50, reach: 0.26, lift: 0.22, ease: 0.8, bend: -1 },
      { pair: 1, side: '_R', phase: 0.50, d: 0.50, reach: 0.26, lift: 0.22, ease: 0.8, bend: -1 },
    ],
  },
  walk: {
    T0: 0.90, bob: 0.03, roll: 0.012, windows: [],
    legs: [
      { pair: 0, side: '_L', phase: 0.25, d: 0.62, reach: 0.22, lift: 0.16, ease: 1.0, bend: 1 },
      { pair: 0, side: '_R', phase: 0.75, d: 0.62, reach: 0.22, lift: 0.16, ease: 1.0, bend: 1 },
      { pair: 1, side: '_L', phase: 0.00, d: 0.62, reach: 0.22, lift: 0.16, ease: 0.70, bend: -1 },
      { pair: 1, side: '_R', phase: 0.50, d: 0.62, reach: 0.22, lift: 0.16, ease: 0.70, bend: -1 },
    ],
  },
};

/* -------------------------------------------------------------------- */
/*  Procedural coat: hair-stroke texture for colour + bump relief        */
/* -------------------------------------------------------------------- */

function makeCoatTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 12000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const len = 5 + Math.random() * 11;
    const a = 0.08 + Math.random() * 0.14;
    g.strokeStyle = Math.random() > 0.5
      ? `rgba(70,45,25,${a})`
      : `rgba(255,240,215,${a})`;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + len * 0.25, y + len); // strokes run along the coat
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

const LINK = {
  0: { l1: 0.6607, l2: 0.3801 }, // foreleg: sho->knee->foot
  1: { l1: 0.8537, l2: 0.2109 }, // hindleg: hip->hock->foot
};
const GROUND_Y = 0.24; // fetlock height when the hoof is planted

/* -------------------------------------------------------------------- */
/*  buildHorse()                                                        */
/* -------------------------------------------------------------------- */

export function buildHorse() {
  const builder = makeBuilder(52);
  const D = 8; // subdivision factor: ~50k triangles overall
  builder.loft(subdivide(bodyStations(), D));
  builder.loft(subdivide(neckHeadStations(), D));
  builder.loft(subdivide(maneStations(), D));
  builder.loft(subdivide(tailStations(), D));
  builder.loft(subdivide(tailStrandStations(0.045, 1.0), D));
  builder.loft(subdivide(tailStrandStations(-0.045, 0.9), D));
  builder.loft(subdivide(tailStrandStations(0.02, 0.7), D));
  builder.loft(subdivide(tailStrandStations(-0.02, 0.8), D));
  builder.loft(subdivide(foreLegStations('_L'), D));
  builder.loft(subdivide(foreLegStations('_R'), D));
  builder.loft(subdivide(hindLegStations('_L'), D));
  builder.loft(subdivide(hindLegStations('_R'), D));
  const geo = builder.build();

  const coatTex = makeCoatTexture();
  const mat = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    map: coatTex,
    bumpMap: coatTex,
    bumpScale: 0.7,
    roughness: 0.62,
    metalness: 0,
    sheen: 0.35,
    sheenColor: new THREE.Color(0x8a6a4a),
  });

  const mesh = new THREE.SkinnedMesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;

  // skeleton
  const bones = {};
  for (const name of BONE_NAMES) {
    const b = new THREE.Bone();
    b.name = name;
    bones[name] = b;
  }
  for (const name of BONE_NAMES) {
    const parent = PARENT[name];
    const [x, y, z] = REST[name];
    if (parent) {
      const [px, py, pz] = REST[parent];
      bones[name].position.set(x - px, y - py, z - pz);
      bones[parent].add(bones[name]);
    } else {
      bones[name].position.set(x, y, z);
    }
  }
  const skeleton = new THREE.Skeleton(BONE_NAMES.map((n) => bones[n]));
  mesh.add(bones.root);
  mesh.updateMatrixWorld(true);          // bone inverses need real world matrices
  skeleton.calculateInverses();
  mesh.bind(skeleton, new THREE.Matrix4());

  // eyes & ears ride on the head bone so they follow the animation
  const earMat = new THREE.MeshStandardMaterial({ color: 0x54351c, roughness: 0.7 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x120c08, roughness: 0.25 });
  for (const s of ['_L', '_R']) {
    const sign = s === '_L' ? 1 : -1;
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.16, 6), earMat);
    ear.position.set(-0.06, 0.10, 0.06 * sign); // base sunk into the skull
    ear.rotation.set(0.12 * sign, 0, -0.10);
    ear.castShadow = true;
    bones.head.add(ear);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 6), eyeMat);
    eye.position.set(0.02, 0.02, 0.085 * sign);
    bones.head.add(eye);
  }

  const root = new THREE.Group();
  root.add(mesh);

  /* ---------------- animation ---------------- */

  let gait = GAITS.gallop;
  const legs = gait.legs.map((def) => ({
    ...def,
    upper: bones[(def.pair ? 'hipH' : 'shoF') + def.side],
    lower: bones[(def.pair ? 'hockH' : 'kneeF') + def.side],
    foot: bones[(def.pair ? 'footH' : 'footF') + def.side],
    link: LINK[def.pair],
  }));
  const hoofBones = [
    bones.footF_L, bones.footF_R, bones.footH_L, bones.footH_R,
  ];

  const hipPos = new THREE.Vector3();

  function footTarget(u, leg, hipX, out) {
    const { d, reach, lift, ease } = leg;
    if (u < d) {
      out.x = hipX + reach - 2 * reach * (u / d);
      out.y = GROUND_Y;
    } else {
      const s = (u - d) / (1 - d);
      out.x = hipX - reach + 2 * reach * Math.pow(s, ease);
      out.y = GROUND_Y + lift * Math.pow(Math.sin(Math.PI * s), 0.9);
    }
    return out;
  }

  function solveLeg(leg, tx, ty) {
    const { l1, l2 } = leg.link;
    let D = Math.hypot(tx, ty);
    const Dmax = l1 + l2 - 0.02;
    if (D > Dmax) {
      const k = Dmax / D;
      tx *= k; ty *= k; D = Dmax;
    }
    const thetaT = Math.atan2(tx, -ty);
    const cosH = (l1 * l1 + D * D - l2 * l2) / (2 * l1 * D);
    const hipOff = Math.acos(clamp(cosH, -1, 1));
    const a = thetaT + leg.bend * hipOff;
    const kx = l1 * Math.sin(a), ky = -l1 * Math.cos(a);
    const b = Math.atan2(tx - kx, -(ty - ky)) - a;
    leg.upper.rotation.z = a;
    leg.lower.rotation.z = b;
    leg.foot.rotation.z = -b * 0.3; // pastern keeps the hoof near-vertical
  }

  const target = { x: 0, y: 0 };

  function flightAt(uu) {
    let f = 0;
    for (const [a, b] of gait.windows) {
      f = Math.max(f, smooth(a - 0.14, a, uu) * (1 - smooth(b, b + 0.14, uu)));
    }
    return f;
  }

  function update(phase) {
    const uu = frac(phase);
    const flight = flightAt(uu);

    // body: rise through suspension, settle under load
    bones.root.position.y = REST.root[1] + (-0.05 + gait.bob * flight);
    bones.root.rotation.z =
      0.04 * Math.sin(TAU * (uu + 0.40)) + 0.02 * Math.sin(TAU * 2 * (uu + 0.15));
    bones.root.rotation.x = (gait.roll || 0) * Math.sin(TAU * (uu + 0.25));
    bones.spine1.rotation.z = 0.020 * Math.sin(TAU * (uu + 0.45));
    bones.spine2.rotation.z = 0.025 * Math.sin(TAU * (uu + 0.50));
    bones.spine3.rotation.z = 0.020 * Math.sin(TAU * (uu + 0.55));
    bones.neck1.rotation.z = -0.06 * flight + 0.03 * Math.sin(TAU * (uu + 0.60));
    bones.neck2.rotation.z = -0.05 * flight;
    bones.head.rotation.z = -0.06 * flight + 0.05 * Math.sin(TAU * (uu + 0.72));
    bones.tail1.rotation.z = 0.15 - 0.35 * flight + 0.08 * Math.sin(TAU * (uu - 0.10));
    bones.tail1.rotation.y = 0.15 * Math.sin(TAU * uu - 0.5);
    bones.tail2.rotation.z = 0.12 + 0.10 * Math.sin(TAU * (uu - 0.25));
    bones.tail2.rotation.y = 0.18 * Math.sin(TAU * uu - 1.0);

    // legs: IK from footfall trajectories
    for (const leg of legs) {
      leg.upper.getWorldPosition(hipPos);
      const u = frac(uu + leg.phase);
      footTarget(u, leg, hipPos.x, target);
      solveLeg(leg, target.x - hipPos.x, target.y - hipPos.y);
    }
  }

  function setGait(name) {
    const key = String(name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    gait = GAITS[key] || GAITS.gallop;
    for (let i = 0; i < legs.length; i++) {
      Object.assign(legs[i], gait.legs[i]);
      legs[i].link = LINK[legs[i].pair];
    }
  }

  function setCoat(key) {
    const p = PALETTES[key] || PALETTES.bay;
    const arr = geo.attributes.color.array;
    for (let i = 0; i < builder.roles.length; i++) {
      const c = colorFor(p, builder.roles[i], builder.ts[i]);
      const j = builder.jits[i];
      arr[i * 3] = c.r * j;
      arr[i * 3 + 1] = c.g * j;
      arr[i * 3 + 2] = c.b * j;
    }
    geo.attributes.color.needsUpdate = true;
    earMat.color.set(p.back);
    maneMat.color.set(p.mane);
  }

  update(0);

  return {
    root,
    mesh,
    bones,
    hoofBones,
    update,
    setGait,
    setCoat,
    get T0() { return gait.T0; },
    get gaitName() { return Object.keys(GAITS).find((k) => GAITS[k] === gait); },
  };
}