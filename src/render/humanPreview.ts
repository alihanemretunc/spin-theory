// Dev-only preview for the procedural athlete (src/render/human.ts).
// Served by vite at /human-preview.html; not part of the production build.
// URL params: ?pose=ready|fh|crouch70|crouch100|overhead|serve|stand  &view=front|side|34|back|face|face34|knee|waist|top
//             &only=<model index>  &clean=1 (hide UI)
// Automation: window.__preview.set({ pose, view, only }) then wait for window.__preview.frame to advance.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { HumanModel, HumanLooks, HumanPose } from './human';

const LOOKS: HumanLooks[] = [
  { skin: '#e3bc9c', hair: '#3b2516', hairStyle: 0, beard: 0, shirt: '#1d4fa8', trim: '#f4f4f4', shorts: '#13161f', height: 1.78, build: 0.5, seed: 1 },
  { skin: '#a8714b', hair: '#17110d', hairStyle: 3, beard: 2, shirt: '#b3202c', trim: '#f2c14e', shorts: '#1b1b1d', height: 1.84, build: 0.75, seed: 2 },
  { skin: '#5b3a27', hair: '#0e0b0a', hairStyle: 2, beard: 1, shirt: '#0f7a4a', trim: '#ffffff', shorts: '#0d2a1e', height: 1.72, build: 0.35, seed: 3 },
  { skin: '#f0cdb4', hair: '#b08a52', hairStyle: 1, beard: 0, shirt: '#f4f4f2', trim: '#1d4fa8', shorts: '#1d4fa8', height: 1.9, build: 0.55, seed: 4 },
];

const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#1c2029');
scene.fog = new THREE.Fog('#1c2029', 14, 40);
const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 100);
const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 1, 0);

// indoor sports hall lighting: hemisphere + high key light with shadows + warm ceiling spots + cool fill
scene.add(new THREE.HemisphereLight('#dfe6ff', '#3b211b', 0.6));
const key = new THREE.DirectionalLight('#ffffff', 2.2);
key.position.set(2.5, 9, 4.5);
key.target.position.set(0, 0.8, 0);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -2, near: 2, far: 20 });
key.shadow.bias = -0.0004;
key.shadow.normalBias = 0.02;
scene.add(key, key.target);
for (const [x, z] of [[-3, -4], [3, -4], [-3, 4], [3, 4]]) {
  const s = new THREE.SpotLight('#ffe9c7', 22, 16, Math.PI / 5, 0.6, 1.6);
  s.position.set(x, 8, z);
  s.target.position.set(0, 0.8, 0);
  scene.add(s, s.target);
}
const fill = new THREE.DirectionalLight('#6b8cff', 0.35);
fill.position.set(-6, 4, -6);
scene.add(fill);

const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: '#23262e', roughness: 0.9 }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);
const court = new THREE.Mesh(new THREE.PlaneGeometry(8, 7), new THREE.MeshStandardMaterial({ color: '#7a1f2b', roughness: 0.7 }));
court.rotation.x = -Math.PI / 2; court.position.y = 0.002; court.receiveShadow = true;
scene.add(court);
const wall = new THREE.Mesh(new THREE.PlaneGeometry(30, 8), new THREE.MeshStandardMaterial({ color: '#2a3040', roughness: 0.95 }));
wall.position.set(0, 4, -6);
scene.add(wall);

// ------------------------------------------------------------------ models
const SPACING = 1.05;
const models: HumanModel[] = [];
const rackets: THREE.Group[] = [];
const balls: THREE.Mesh[] = [];
let buildInfo = '';
LOOKS.forEach((l, i) => {
  const m = new HumanModel(l, true);
  models.push(m);
  scene.add(m.group);
  buildInfo += `#${i}: ${m.triangles} tris, ${m.buildMs.toFixed(1)} ms   `;
  const r = makeRacket();
  rackets.push(r);
  scene.add(r);
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.02, 16, 12), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 }));
  b.castShadow = true;
  balls.push(b);
  scene.add(b);
});

function makeRacket(): THREE.Group {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: '#c9a36b', roughness: 0.6 });
  const blade = new THREE.Mesh(new THREE.CylinderGeometry(0.076, 0.076, 0.006, 36), wood);
  blade.rotation.x = Math.PI / 2;
  blade.scale.set(1, 1, 1.04);
  blade.position.y = 0.055 + 0.08;
  const red = new THREE.Mesh(new THREE.CircleGeometry(0.075, 36), new THREE.MeshStandardMaterial({ color: '#c81e2b', roughness: 0.55 }));
  red.position.set(0, 0.135, 0.0032);
  const black = new THREE.Mesh(new THREE.CircleGeometry(0.075, 36), new THREE.MeshStandardMaterial({ color: '#111111', roughness: 0.5 }));
  black.position.set(0, 0.135, -0.0032); black.rotation.y = Math.PI;
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.1, 0.022), new THREE.MeshStandardMaterial({ color: '#8a5a2b', roughness: 0.7 }));
  handle.position.y = 0.0;
  g.add(blade, red, black, handle);
  g.traverse(o => { (o as THREE.Mesh).castShadow = true; });
  return g;
}

// ------------------------------------------------------------------ poses
type V3 = [number, number, number];   // (left, forward, up) relative to the model's ground point
interface Spec {
  knee: number; lean: number; chestYaw: number; pelvisYaw?: number; stance: number; stagger?: number;
  wristR: V3; wristL: V3; elbowR: V3; elbowL: V3;     // elbow = bend hint direction
  palmR: V3; handR: V3; palmL: V3; handL: V3; headPitch?: number; gripL?: boolean; ball?: boolean;
}
const SPECS: Record<string, Spec> = {
  ready: {
    knee: 40, lean: 20, chestYaw: 0, stance: 0.16,
    wristR: [-0.3, 0.42, 0.98], wristL: [0.22, 0.36, 0.97], elbowR: [-0.5, -0.4, -1], elbowL: [0.5, -0.4, -1],
    palmR: [0.35, 0.9, 0.1], handR: [0.15, 0.55, 0.6], palmL: [-0.5, 0.1, -0.8], handL: [0.1, 0.9, 0.2], headPitch: 8,
  },
  fh: {
    knee: 48, lean: 16, chestYaw: -55, pelvisYaw: -25, stance: 0.2, stagger: 0.16,
    wristR: [-0.68, -0.1, 0.8], wristL: [0.3, 0.45, 1.08], elbowR: [-0.3, -0.6, -1], elbowL: [0.6, -0.2, -1],
    palmR: [0.2, 0.55, -0.8], handR: [-0.5, -0.3, -0.35], palmL: [-0.4, 0.2, -0.9], handL: [0.0, 0.9, 0.3], headPitch: 10,
  },
  crouch70: {
    knee: 72, lean: 32, chestYaw: 0, stance: 0.2,
    wristR: [-0.3, 0.5, 0.74], wristL: [0.24, 0.45, 0.74], elbowR: [-0.5, -0.4, -1], elbowL: [0.5, -0.4, -1],
    palmR: [0.4, 0.9, 0.0], handR: [0.1, 0.7, 0.5], palmL: [-0.5, 0.0, -0.85], handL: [0.0, 0.9, 0.2], headPitch: 0,
  },
  crouch100: {
    knee: 100, lean: 40, chestYaw: 0, stance: 0.24,
    wristR: [-0.3, 0.55, 0.6], wristL: [0.25, 0.5, 0.6], elbowR: [-0.5, -0.3, -1], elbowL: [0.5, -0.3, -1],
    palmR: [0.4, 0.9, 0.0], handR: [0.1, 0.7, 0.5], palmL: [-0.5, 0.0, -0.85], handL: [0.0, 0.9, 0.2], headPitch: -10,
  },
  overhead: {
    knee: 12, lean: -4, chestYaw: -15, stance: 0.14,
    wristR: [-0.16, 0.05, 2.3], wristL: [0.22, 0.4, 1.55], elbowR: [-1, -0.3, 0], elbowL: [0.6, -0.2, -1],
    palmR: [0.2, 1, 0], handR: [0, 0, 1], palmL: [0, 0, 1], handL: [0, 0.6, 0.8], headPitch: -35,
  },
  serve: {
    knee: 30, lean: 22, chestYaw: -20, pelvisYaw: -15, stance: 0.2, stagger: 0.1,
    wristR: [-0.36, -0.02, 0.84], wristL: [0.12, 0.38, 0.95], elbowR: [-0.5, -0.4, -1], elbowL: [0.6, -0.4, -1],
    palmR: [0.5, 0.2, -0.8], handR: [-0.2, 0.3, -0.6], palmL: [0, 0, 1], handL: [-0.2, 1, 0], headPitch: 25, ball: true,
  },
};

const UP = new THREE.Vector3(0, 1, 0);
function rotY(v: THREE.Vector3, deg: number) { return v.applyAxisAngle(UP, deg * Math.PI / 180); }

function buildPose(m: HumanModel, root: THREE.Vector3, fwd: THREE.Vector3, sp: Spec): HumanPose {
  const d = m.dims, p = m.standingPose(root, fwd);
  const F = fwd.clone().setY(0).normalize(), Lf = new THREE.Vector3().crossVectors(UP, F);
  const loc = (v: V3, o = new THREE.Vector3()) => o.copy(root).addScaledVector(Lf, v[0]).addScaledVector(F, v[1]).addScaledVector(UP, v[2]);
  const dir = (v: V3) => new THREE.Vector3().addScaledVector(Lf, v[0]).addScaledVector(F, v[1]).addScaledVector(UP, v[2]).normalize();
  const Fp = rotY(F.clone(), sp.pelvisYaw ?? 0), Lp = new THREE.Vector3().crossVectors(UP, Fp);
  // feet
  for (const s of [1, -1]) {
    const L = s > 0;
    const ankle = L ? p.ankleL : p.ankleR, toe = L ? p.toeL : p.toeR;
    ankle.copy(root).addScaledVector(Lf, s * (d.hipHalfWidth + sp.stance)).addScaledVector(F, s < 0 ? -(sp.stagger ?? 0) : 0).setY(root.y + d.ankleY);
    const td = F.clone().addScaledVector(Lf, s * 0.25).normalize();
    toe.copy(ankle).addScaledVector(td, 0.74 * d.footLen).setY(root.y + 0.014 * d.height);
  }
  // pelvis height from knee flexion (two-bone length between hip and ankle)
  const fl = sp.knee * Math.PI / 180;
  const D = Math.sqrt(d.thigh ** 2 + d.shin ** 2 + 2 * d.thigh * d.shin * Math.cos(fl));
  const mid = p.ankleL.clone().add(p.ankleR).multiplyScalar(0.5);
  const lat = Math.max(0, sp.stance - 0.0);
  const hipY = d.ankleY + Math.sqrt(Math.max(0.01, D * D - lat * lat - 0.0025));
  p.pelvis.set(mid.x, root.y + hipY, mid.z).addScaledVector(F, -0.06 * Math.sin(fl / 2));
  p.hipL.copy(p.pelvis).addScaledVector(Lp, d.hipHalfWidth);
  p.hipR.copy(p.pelvis).addScaledVector(Lp, -d.hipHalfWidth);
  p.pelvisFwd.copy(Fp);
  for (const s of [1, -1]) {
    const L = s > 0, hip = L ? p.hipL : p.hipR, ankle = L ? p.ankleL : p.ankleR, knee = L ? p.kneeL : p.kneeR;
    const toAnkle = ankle.clone().sub(hip), dl = toAnkle.length();
    toAnkle.normalize();
    const pole = F.clone().addScaledVector(Lf, s * 0.25);
    pole.addScaledVector(toAnkle, -pole.dot(toAnkle)).normalize();
    const a = (d.thigh ** 2 - d.shin ** 2 + dl * dl) / (2 * dl), h = Math.sqrt(Math.max(0, d.thigh ** 2 - a * a));
    knee.copy(hip).addScaledVector(toAnkle, a).addScaledVector(pole, h);
  }
  // trunk
  const Fc = rotY(F.clone(), sp.chestYaw), Lc = new THREE.Vector3().crossVectors(UP, Fc);
  const ln = sp.lean * Math.PI / 180;
  // the pelvis tilts forward with roughly 40 % of the trunk lean
  p.pelvisFwd.copy(Fp).multiplyScalar(Math.cos(ln * 0.4)).addScaledVector(UP, -Math.sin(ln * 0.4));
  const up = UP.clone().multiplyScalar(Math.cos(ln)).addScaledVector(Fc, Math.sin(ln));
  p.chest.copy(p.pelvis).addScaledVector(up, d.spine);
  p.chestFwd.copy(Fc).multiplyScalar(Math.cos(ln)).addScaledVector(UP, -Math.sin(ln));
  const hl = ln * 0.45;
  p.head.copy(p.chest).addScaledVector(UP.clone().multiplyScalar(Math.cos(hl)).addScaledVector(Fc, Math.sin(hl)), d.neck);
  const hp = (sp.headPitch ?? 0) * Math.PI / 180;
  p.headFwd.copy(rotY(F.clone(), sp.chestYaw * 0.3)).multiplyScalar(Math.cos(hp)).addScaledVector(UP, -Math.sin(hp));
  const upC = new THREE.Vector3().crossVectors(p.chestFwd, Lc).normalize();
  for (const s of [1, -1]) {
    const L = s > 0;
    const sh = L ? p.shoulderL : p.shoulderR, el = L ? p.elbowL : p.elbowR, wr = L ? p.wristL : p.wristR;
    sh.copy(p.chest).addScaledVector(Lc, s * d.shoulderHalfWidth).addScaledVector(upC, -d.shoulderDrop);
    loc(L ? sp.wristL : sp.wristR, wr);
    const tw = wr.clone().sub(sh);
    let dl = tw.length();
    tw.normalize();
    dl = Math.min(dl, (d.upperArm + d.forearm) * 0.999);
    const pole = dir(L ? sp.elbowL : sp.elbowR);
    pole.addScaledVector(tw, -pole.dot(tw)).normalize();
    const a = (d.upperArm ** 2 - d.forearm ** 2 + dl * dl) / (2 * dl), h = Math.sqrt(Math.max(0, d.upperArm ** 2 - a * a));
    el.copy(sh).addScaledVector(tw, a).addScaledVector(pole, h);
    (L ? p.palmL : p.palmR).copy(dir(L ? sp.palmL : sp.palmR));
    (L ? p.handDirL : p.handDirR).copy(dir(L ? sp.handL : sp.handR));
  }
  p.gripR = true;
  p.gripL = !!sp.gripL;
  return p;
}

// ------------------------------------------------------------------ state, views
const params = new URLSearchParams(location.search);
const state = { pose: params.get('pose') ?? 'ready', view: params.get('view') ?? '34', only: params.has('only') ? Number(params.get('only')) : -1 };
if (params.get('clean')) document.body.classList.add('clean');

function layout() {
  models.forEach((m, i) => {
    const vis = state.only < 0 || state.only === i;
    m.group.visible = vis; rackets[i].visible = vis; balls[i].visible = false;
    if (!vis) return;
    const x = state.only < 0 ? (i - (models.length - 1) / 2) * SPACING : 0;
    const root = new THREE.Vector3(x, 0, 0), fwd = new THREE.Vector3(0, 0, 1);
    const pose = state.pose === 'stand' ? m.standingPose(root, fwd) : buildPose(m, root, fwd, SPECS[state.pose] ?? SPECS.ready);
    m.setPose(pose);
    m.getGripTransform('R', rackets[i].position, rackets[i].quaternion);
    if ((SPECS[state.pose] as Spec | undefined)?.ball) {
      const b = balls[i];
      b.visible = true;
      // resting on the open palm
      m.group.updateMatrixWorld(true);
      const hand = m.bones.find(bn => bn.name === 'handL')!;
      b.position.set(0, 0.06 * m.dims.height / 1.78, 0).applyQuaternion(hand.quaternion).add(hand.position);
      b.position.addScaledVector(new THREE.Vector3(1, 0, 0).applyQuaternion(hand.quaternion), 0.032);
    }
  });
}

function setView() {
  const one = state.only >= 0;
  const h = one ? models[state.only].dims.height : 1.8;
  const tgt = new THREE.Vector3(0, h * 0.55, 0);
  const far = one ? 3.4 : 5.2;
  let pos: THREE.Vector3;
  switch (state.view) {
    case 'front': pos = new THREE.Vector3(0, 1.25, far); break;
    case 'side': pos = new THREE.Vector3(far, 1.2, 0.0); break;
    case 'back': pos = new THREE.Vector3(0, 1.4, -far); break;
    case 'top': pos = new THREE.Vector3(0.8, far * 0.9, far * 0.6); break;
    case 'face': tgt.set(0, h * 0.925, 0); pos = new THREE.Vector3(0, h * 0.93, 0.75); break;
    case 'face34': tgt.set(0, h * 0.925, 0); pos = new THREE.Vector3(0.5, h * 0.94, 0.6); break;
    case 'faceside': tgt.set(0, h * 0.925, 0); pos = new THREE.Vector3(0.75, h * 0.93, 0.05); break;
    case 'knee': tgt.set(0, 0.5, 0); pos = new THREE.Vector3(0.9, 0.7, 1.4); break;
    case 'waist': tgt.set(0, 1.0, 0); pos = new THREE.Vector3(1.2, 1.3, 1.4); break;
    case 'hand': tgt.set(-0.3, 0.95, 0.35); pos = new THREE.Vector3(-0.7, 1.15, 1.1); break;
    default: pos = new THREE.Vector3(far * 0.7, 1.35, far * 0.7);
  }
  if (!one && state.view.startsWith('face')) { /* face views assume a single model */ }
  camera.position.copy(pos);
  controls.target.copy(tgt);
  controls.update();
}

// ------------------------------------------------------------------ UI
const ui = document.getElementById('ui')!;
function row(label: string, items: string[], keyName: 'pose' | 'view' | 'only') {
  const r = document.createElement('div');
  r.className = 'row';
  r.append(label);
  for (const it of items) {
    const b = document.createElement('button');
    b.textContent = it;
    b.onclick = () => { set({ [keyName]: keyName === 'only' ? (it === 'all' ? -1 : Number(it)) : it }); };
    b.dataset.k = keyName; b.dataset.v = it;
    r.append(b);
  }
  ui.append(r);
}
row('pose', ['stand', ...Object.keys(SPECS)], 'pose');
row('view', ['front', 'side', '34', 'back', 'top', 'face', 'face34', 'faceside', 'knee', 'waist', 'hand'], 'view');
row('model', ['all', ...models.map((_, i) => String(i))], 'only');
const stats = document.createElement('div');
stats.id = 'stats';
ui.append(stats);
function refreshUI() {
  ui.querySelectorAll('button').forEach(b => {
    const k = b.dataset.k as 'pose' | 'view' | 'only', v = b.dataset.v!;
    const cur = k === 'only' ? (state.only < 0 ? 'all' : String(state.only)) : state[k];
    b.classList.toggle('on', cur === v);
  });
  stats.textContent = buildInfo;
}

function set(s: Partial<typeof state>) {
  const viewChanged = s.view !== undefined || s.only !== undefined;
  Object.assign(state, s);
  layout();
  if (viewChanged) setView();
  refreshUI();
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();
layout();
setView();
refreshUI();

/** render synchronously and return a PNG data URL (works while the tab is hidden) */
function snapshot(s: Partial<typeof state>, w = 1280, h = 800): string {
  set(s);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  controls.update();
  renderer.render(scene, camera);
  const url = canvas.toDataURL('image/png');
  resize();
  return url;
}
const preview = { frame: 0, set, models, ready: false, snapshot };
(window as unknown as { __preview: typeof preview }).__preview = preview;
renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
  preview.frame++;
  preview.ready = preview.frame > 2;
});
