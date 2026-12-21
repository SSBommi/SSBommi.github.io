// Tendon-driven leg: kinematic animation built from the CAD assembly.
// Illustrative only. Motion follows the design geometry and targets in the
// build plan (150 mm thigh and shin, 2.5:1 pulley ratio, 0-120 deg knee),
// not measured test data.
import * as THREE from './vendor/three.module.min.js';
import { STLLoader } from './vendor/STLLoader.js';

const KNEE_Z = -150;          // knee axis height below the hip spool (mm, CAD frame)
const FOOT_DROP = 154;        // knee axis to bottom of foot (mm)
const RATIO = 2.5;            // 20 mm knee pulley / 8 mm spool
const PULLEY_R = 20;          // knee pulley radius (mm)
const LIFT = 45;              // hip raised so the foot clears the floor for swing tests (mm)
const RAIL_X = 27, RAIL_Y = -15;

export function mount(root) {
  const canvas = root.querySelector('canvas');
  const out = {
    knee: root.querySelector('[data-out="knee"]'),
    spool: root.querySelector('[data-out="spool"]'),
    tendon: root.querySelector('[data-out="tendon"]'),
    hip: root.querySelector('[data-out="hip"]'),
    mode: root.querySelector('[data-out="mode"]'),
  };
  const slider = root.querySelector('input[type="range"]');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true }); }
  catch (e) {
    root.classList.add('failed');
    const msg = root.querySelector('.leg-sim-msg');
    if (msg) msg.textContent = 'The interactive model needs WebGL, which this browser has turned off. Showing a still render instead.';
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x0d0d0d);

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x2a2a2a, 1.5));
  const key = new THREE.DirectionalLight(0xffffff, 2.0); key.position.set(300, 400, 500); scene.add(key);
  const rim = new THREE.DirectionalLight(0xe8ff47, 0.35); rim.position.set(-400, 100, -300); scene.add(rim);

  // CAD frame: z up. Rotate so CAD z becomes three.js y.
  const world = new THREE.Group(); world.rotation.x = -Math.PI / 2; scene.add(world);

  const body = new THREE.Group(); world.add(body);          // slides on the rails
  const spoolPivot = new THREE.Group(); body.add(spoolPivot); // hip spool + horn
  const kneePivot = new THREE.Group(); kneePivot.position.set(0, 0, KNEE_Z); body.add(kneePivot);
  const shinHolder = new THREE.Group(); shinHolder.position.set(0, 0, -KNEE_Z); kneePivot.add(shinHolder);

  const part = new THREE.MeshStandardMaterial({ color: 0xd6d6d6, metalness: 0.08, roughness: 0.55 });
  const partDark = new THREE.MeshStandardMaterial({ color: 0x8a8a8a, metalness: 0.2, roughness: 0.5 });

  // Floor and rails
  const floorZ = -(FOOT_DROP - KNEE_Z) ;   // -304
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(420, 260),
    new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 1 }));
  floor.position.set(0, -20, floorZ); world.add(floor);
  const grid = new THREE.GridHelper(420, 21, 0x2c2c2c, 0x222222);
  grid.rotation.x = Math.PI / 2; grid.position.set(0, -20, floorZ + 0.5); world.add(grid);
  const rodMat = new THREE.MeshStandardMaterial({ color: 0x777777, metalness: 0.7, roughness: 0.3 });
  for (const sx of [-1, 1]) {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 440, 24), rodMat);
    rod.rotation.x = Math.PI / 2; rod.position.set(sx * RAIL_X, RAIL_Y, floorZ + 220); world.add(rod);
  }

  // Tendon (hip spool to knee pulley, back side) and return spring
  const tendonMat = new THREE.LineBasicMaterial({ color: 0xe8ff47 });
  const tendonGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-8, 13, 0), new THREE.Vector3(-PULLEY_R, 13, KNEE_Z)]);
  body.add(new THREE.Line(tendonGeo, tendonMat));
  const springMat = new THREE.LineBasicMaterial({ color: 0xff6b35 });
  const springGeo = new THREE.BufferGeometry(); const springPts = new Float32Array(3 * 40);
  springGeo.setAttribute('position', new THREE.BufferAttribute(springPts, 3));
  body.add(new THREE.Line(springGeo, springMat));
  const thighHook = new THREE.Vector3(17, 14, -100);
  const shinHookLocal = new THREE.Vector3(15, 14, -50);   // relative to knee axis

  function updateSpring(theta) {
    const c = Math.cos(theta), s = Math.sin(theta);
    // rotation about CAD y by +theta: x' = x c + z s, z' = -x s + z c
    const hx = shinHookLocal.x * c + shinHookLocal.z * s;
    const hz = -shinHookLocal.x * s + shinHookLocal.z * c + KNEE_Z;
    const a = thighHook, n = 40;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const zig = (i > 2 && i < n - 3) ? (i % 2 ? 3 : -3) : 0;
      springPts[3 * i] = a.x + (hx - a.x) * t + zig;
      springPts[3 * i + 1] = a.y;
      springPts[3 * i + 2] = a.z + (hz - a.z) * t;
    }
    springGeo.attributes.position.needsUpdate = true;
  }

  // Camera
  const camera = new THREE.PerspectiveCamera(32, 1, 5, 5000);
  const target = new THREE.Vector3(0, -95, 0);
  function placeCamera() {
    const r = 860, az = Math.PI - 0.6, el = 0.16;
    camera.position.set(target.x + r * Math.cos(el) * Math.sin(az), target.y + r * Math.sin(el), target.z + r * Math.cos(el) * Math.cos(az));
    camera.lookAt(target);
  }
  placeCamera();

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }

  // Pose
  let theta = 0, dz = 0;
  // Ground contact: hip drop needed to keep the lowest point of the shin on the floor.
  // Uses the real shin mesh once loaded (table every 1 deg), else a point-foot estimate.
  let contact = null;
  function buildContact(geo) {
    const pos = geo.attributes.position, n = pos.count, step = Math.max(1, Math.floor(n / 4000));
    contact = new Float32Array(181);
    for (let d = 0; d <= 180; d++) {
      const t = d * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
      let lo = Infinity;
      for (let i = 0; i < n; i += step) {
        const x = pos.getX(i), zr = pos.getZ(i) - KNEE_Z;
        const z = -x * s + zr * c;
        if (z < lo) lo = z;
      }
      contact[d] = lo;
    }
    const base = contact[0];
    for (let d = 0; d <= 180; d++) contact[d] = contact[d] - base;   // 0 at a straight leg
  }
  function footDrop(th) {
    const d = Math.max(0, Math.min(180, th * 180 / Math.PI));
    if (!contact) return -FOOT_DROP * (1 - Math.cos(th));
    const i = Math.floor(d), f = d - i, a = contact[i], b = contact[Math.min(180, i + 1)];
    return -(a + (b - a) * f);   // negative: hip lowers as the knee bends
  }
  function setPose(th, hipZ, label) {
    theta = th; dz = hipZ;
    kneePivot.rotation.y = th;
    spoolPivot.rotation.y = RATIO * th;
    body.position.z = hipZ;
    updateSpring(th);
    const deg = th * 180 / Math.PI;
    if (out.knee) out.knee.textContent = deg.toFixed(0) + '°';
    if (out.spool) out.spool.textContent = (RATIO * deg).toFixed(0) + '°';
    if (out.tendon) out.tendon.textContent = (PULLEY_R * th).toFixed(1) + ' mm';
    if (out.hip) out.hip.textContent = (hipZ >= 0 ? '+' : '') + hipZ.toFixed(0) + ' mm';
    if (label && out.mode) out.mode.textContent = label;
    if (slider && document.activeElement !== slider) slider.value = Math.round(deg);
  }

  // Motions (time in seconds)
  const D = Math.PI / 180;
  const ease = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  const seg = (t, t0, t1) => Math.min(1, Math.max(0, (t - t0) / (t1 - t0)));
  const motions = {
    bend: { dur: 4.4, label: 'Range of motion (leg lifted)', f(t) {
      const up = ease(seg(t, 0.2, 2.2)), down = ease(seg(t, 2.4, 4.2));
      return [120 * D * (up - down), LIFT];
    } },
    kick: { dur: 3.2, label: 'Kick: load spring, release', f(t) {
      if (t < 1.6) return [95 * D * ease(seg(t, 0.2, 1.6)), LIFT];
      if (t < 1.75) { const k = seg(t, 1.6, 1.75); return [95 * D * (1 - k * k) - 8 * D * Math.sin(Math.PI * k), LIFT]; }
      const k = seg(t, 1.75, 2.6);
      return [-6 * D * Math.exp(-4 * k) * Math.cos(9 * k) * (1 - k), LIFT];
    } },
    jump: { dur: 4.6, label: 'Jump on the rail', f(t) {
      const crouch = 65 * D;
      // 1. stand, 2. crouch and load the spring, 3. latched
      if (t < 0.3) return [0, 0, 'Standing'];
      if (t < 1.3) { const th = crouch * ease(seg(t, 0.3, 1.3)); return [th, footDrop(th), 'Crouching: tendon winds, spring loads']; }
      if (t < 1.7) return [crouch, footDrop(crouch), 'Latched: spring energy stored'];
      // 4. latch releases: knee snaps straight, foot stays on the floor
      const tr = 0.12;
      if (t < 1.7 + tr) { const k = seg(t, 1.7, 1.7 + tr); const th = crouch * (1 - k * k); return [th, footDrop(th), 'Release: spring drives the knee straight']; }
      // 5. flight to about 90 mm (target 5-10 cm): tuck slightly, then extend for landing
      const g = 9810, h = 90, v0 = Math.sqrt(2 * g * h), tf = 2 * v0 / g;
      const tt = t - (1.7 + tr);
      if (tt < tf) {
        const u = tt / tf;
        const th = 18 * D * Math.sin(Math.PI * Math.min(1, u * 1.25));
        return [Math.max(0, th), v0 * tt - 0.5 * g * tt * tt, 'Flight'];
      }
      // 6. land: knee absorbs to 40 deg, then stands back up
      const tl = tt - tf;
      if (tl < 0.22) { const k = ease(seg(tl, 0, 0.22)); const th = 40 * D * k; return [th, footDrop(th), 'Landing: knee absorbs the impact']; }
      const k = ease(seg(tl, 0.32, 1.1)); const th = 40 * D * (1 - k);
      return [th, footDrop(th), k < 1 ? 'Standing back up' : 'Standing'];
    } },
  };

  let active = null, t0 = 0, raf = 0;
  function play(name) {
    const m = motions[name]; if (!m) return;
    if (reduce) { const [th, z] = m.f(m.dur * 0.45); setPose(th, z, m.label + ' (still frame, reduced motion)'); render(); return; }
    if (slider) slider.blur();
    active = m; t0 = performance.now(); if (!raf) raf = requestAnimationFrame(loop);
  }
  function loop(now) {
    raf = 0;
    if (active) {
      const t = (now - t0) / 1000;
      const [th, z, lab] = active.f(Math.min(t, active.dur));
      setPose(th, z, lab || active.label);
      if (t >= active.dur) active = null;
    }
    render();
    if (active) raf = requestAnimationFrame(loop);
  }
  function render() { resize(); renderer.render(scene, camera); }
  // Jump to a given time in a motion (used for still frames and testing).
  root.legSimSeek = (name, t) => { const m = motions[name]; if (!m) return; active = null; const [th, z, lab] = m.f(t); setPose(th, z, lab || m.label); render(); };

  root.querySelectorAll('[data-motion]').forEach(b => b.addEventListener('click', () => play(b.dataset.motion)));
  if (slider) slider.addEventListener('input', () => {
    active = null; const th = (+slider.value) * D;
    setPose(th, LIFT, 'Manual: leg lifted, knee driven by the tendon');
    render();
  });
  new ResizeObserver(render).observe(canvas);

  // Load parts
  const loader = new STLLoader();
  const base = root.dataset.models;
  const parts = [
    ['hip_block', body, part], ['thigh', body, part], ['sensor_bracket', body, partDark],
    ['hip_spool', spoolPivot, partDark], ['servo_horn', spoolPivot, partDark], ['shin', shinHolder, part],
  ];
  let left = parts.length;
  parts.forEach(([n, parent, mat]) => loader.load(`${base}/${n}.stl`, geo => {
    geo.computeVertexNormals();
    if (n === 'shin') buildContact(geo);
    parent.add(new THREE.Mesh(geo, mat));
    if (--left === 0) { root.classList.add('ready'); setPose(0, LIFT, 'Ready'); render(); }
  }, undefined, () => { root.classList.add('failed'); }));
  setPose(0, LIFT, 'Loading CAD…');
}
