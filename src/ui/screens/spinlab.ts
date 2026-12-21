// Spin Lab: interactive ball-flight physics using the game's own engine.

import * as THREE from 'three';
import { h, btn, screens, slider, clear, segmented } from '../dom';
import { app } from '../../app';
import { predict, spinFrom, spinComponents, BallState, PHYS, TABLE, NET, SURFACE_Y, Path } from '../../engine/physics';
import { STROKES } from '../../engine/stroke';
import { RUBBERS } from '../../engine/equipment';
import { RAD, lerp } from '../../engine/math';
import { chartCanvas, barChart, C } from '../charts';
import { showMainMenu } from './menu';

interface LabParams { speed: number; elev: number; az: number; top: number; side: number; height: number; dist: number }

const PRESETS: { name: string; p: LabParams; note: string }[] = [
  { name: 'Topspin loop', p: { speed: 17, elev: 11.5, az: 0, top: 100, side: 0, height: 1.0, dist: 1.2 }, note: 'Magnus force pulls the ball down: at 17 m/s this loop leaves the racket at 11.5° and lands deep — without spin the same ball would need about 2° to stay on the table. Spin buys you net clearance. After the bounce it kicks forward and low.' },
  { name: 'Heavy chop', p: { speed: 7.5, elev: 12, az: 0, top: -100, side: 0, height: 0.75, dist: 2.0 }, note: 'Backspin produces lift: the ball floats, travels further than gravity alone allows, then checks and stays low after the bounce.' },
  { name: 'Banana flick', p: { speed: 11, elev: 9, az: 3, top: 40, side: -50, height: 0.92, dist: 0.25 }, note: 'Sidespin bends the ball sideways in flight (curving toward the side the spin is "on") and kicks it sideways off the opponent\'s racket.' },
  { name: 'Smash', p: { speed: 25, elev: -12.5, az: 0, top: 12, side: 0, height: 1.55, dist: 0.6 }, note: 'Almost no spin: a straight line down. Drag matters most here — it costs about a third of the speed over the table.' },
  { name: 'Defensive lob', p: { speed: 14.5, elev: 50.5, az: 0, top: 85, side: 0, height: 0.9, dist: 4.0 }, note: 'High and spinny from far back. Topspin makes the lob dip and jump off the table, awkward to smash.' },
  { name: 'Knuckle ball', p: { speed: 9, elev: 22.5, az: 0, top: -3, side: 0, height: 0.8, dist: 1.6 }, note: 'A "no-spin" ball looks like backspin but drops faster — opponents who expect backspin open their racket and pop it up.' },
];

/** Gravity + optional drag/Magnus integration without collisions (comparison curves). Stops at table or floor height. */
function flyVariant(b0: BallState, drag: boolean, magnus: boolean): { x: number; y: number; z: number }[] {
  const p = { ...b0.p }, v = { ...b0.v }, w = { ...b0.w };
  const out = [{ ...p }];
  const dt = 1 / 240;
  for (let i = 0; i < 240 * 3; i++) {
    const sp = Math.hypot(v.x, v.y, v.z);
    let ax = 0, ay = -PHYS.g, az = 0;
    if (drag) { ax -= PHYS.kD * sp * v.x; ay -= PHYS.kD * sp * v.y; az -= PHYS.kD * sp * v.z; }
    if (magnus) {
      let mx = PHYS.kM * (w.y * v.z - w.z * v.y), my = PHYS.kM * (w.z * v.x - w.x * v.z), mz = PHYS.kM * (w.x * v.y - w.y * v.x);
      const mm = Math.hypot(mx, my, mz); if (mm > PHYS.magnusMax) { mx *= PHYS.magnusMax / mm; my *= PHYS.magnusMax / mm; mz *= PHYS.magnusMax / mm; }
      ax += mx; ay += my; az += mz;
      const d = Math.exp(-dt / PHYS.spinTau); w.x *= d; w.y *= d; w.z *= d;
    }
    v.x += ax * dt; v.y += ay * dt; v.z += az * dt;
    p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt;
    out.push({ ...p });
    const over = Math.abs(p.x) <= TABLE.halfW && Math.abs(p.z) <= TABLE.halfL;
    if ((over && p.y <= SURFACE_Y && v.y < 0) || p.y < 0.02) break;
  }
  return out;
}

export function showSpinLab() {
  app.endSession();
  const arena = app.arena;
  const group = new THREE.Group();
  arena.scene.add(group);
  arena.drawScreen((x, w, hh) => { x.fillStyle = '#050a14'; x.fillRect(0, 0, w, hh); x.fillStyle = '#22d3ee'; x.font = '700 90px Bahnschrift, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('MAGNUS LAB', w / 2, hh / 2); });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.022, 20, 14), new THREE.MeshStandardMaterial({ color: '#fbfbf7', emissive: '#ffffff', emissiveIntensity: 0.3 }));
  group.add(ball);
  const lines: THREE.Object3D[] = [];
  let path: Path | null = null;
  let animT = 0;
  let camMode = 0;
  const cams = [
    { pos: new THREE.Vector3(4.6, 1.5, 0.3), look: new THREE.Vector3(0, 0.95, 0) },
    { pos: new THREE.Vector3(0.0, 2.2, 4.6), look: new THREE.Vector3(0, 0.8, -0.6) },
    { pos: new THREE.Vector3(0.01, 6.5, 0.0), look: new THREE.Vector3(0, 0.76, 0) },
  ];
  const p: LabParams = { ...PRESETS[0].p };
  const info = h('div', { class: 'lab-info' });
  const chartHost = h('div', { class: 'lab-chart' });
  const note = h('div', { class: 'note' }, PRESETS[0].note);

  const ballState = (): BallState => {
    const p0 = { x: 0, y: p.height, z: TABLE.halfL + p.dist };
    const e = p.elev * RAD, a = p.az * RAD;
    const v = { x: p.speed * Math.cos(e) * Math.sin(a), y: p.speed * Math.sin(e), z: -p.speed * Math.cos(e) * Math.cos(a) };
    return { p: p0, v, w: spinFrom(p.top * 2 * Math.PI, p.side * 2 * Math.PI, v.x, v.z) };
  };

  const mkLine = (pts: { x: number; y: number; z: number }[], color: string, dashed: boolean) => {
    const g = new THREE.BufferGeometry().setFromPoints(pts.map(q => new THREE.Vector3(q.x, q.y, q.z)));
    const mat = dashed ? new THREE.LineDashedMaterial({ color, dashSize: 0.05, gapSize: 0.04, transparent: true, opacity: 0.8 }) : new THREE.LineBasicMaterial({ color });
    const l = new THREE.Line(g, mat);
    if (dashed) l.computeLineDistances();
    return l;
  };

  const recompute = () => {
    for (const l of lines) { group.remove(l); (l as THREE.Line).geometry.dispose(); }
    lines.length = 0;
    const b0 = ballState();
    path = predict(b0, 3, 2);
    const full = path.samples.map(s => s.p);
    const noSpin = predict({ ...b0, w: { x: 0, y: 0, z: 0 } }, 3, 2).samples.map(s => s.p);
    const vac = flyVariant(b0, false, false);
    const col = p.top > 15 ? '#fb923c' : p.top < -15 ? '#60a5fa' : '#e2e8f0';
    lines.push(mkLine(full, col, false), mkLine(noSpin, '#94a3b8', true), mkLine(vac, '#475569', true));
    for (const ev of path.events) if (ev.ev.kind === 'table') {
      const r = new THREE.Mesh(new THREE.RingGeometry(0.025, 0.04, 24), new THREE.MeshBasicMaterial({ color: '#fbbf24', depthWrite: false }));
      r.rotation.x = -Math.PI / 2; r.position.set(ev.ev.x, TABLE.H + 0.003, ev.ev.z); lines.push(r);
    }
    lines.forEach(l => group.add(l));
    animT = 0;
    renderInfo(b0, full, noSpin, vac);
  };

  const renderInfo = (b0: BallState, full: { x: number; y: number; z: number }[], noSpin: { x: number; y: number; z: number }[], vac: { x: number; y: number; z: number }[]) => {
    clear(info); clear(chartHost);
    const P = path!;
    const bounces = P.events.filter(e => e.ev.kind === 'table');
    const first = bounces[0];
    const netEv = P.events.find(e => e.ev.kind === 'net');
    let clearance: number | null = null;
    for (let i = 1; i < P.samples.length; i++) if (P.samples[i - 1].p.z > 0 && P.samples[i].p.z <= 0) { clearance = P.samples[i].p.y - BALL_R_NET; break; }
    const maxH = Math.max(...full.map(q => q.y));
    const sp0 = Math.hypot(b0.v.x, b0.v.y, b0.v.z);
    const wv = { x: b0.w.y * b0.v.z - b0.w.z * b0.v.y, y: b0.w.z * b0.v.x - b0.w.x * b0.v.z, z: b0.w.x * b0.v.y - b0.w.y * b0.v.x };
    const magnus = Math.min(PHYS.magnusMax, PHYS.kM * Math.hypot(wv.x, wv.y, wv.z));
    const drag = PHYS.kD * sp0 * sp0;
    const kv = (k: string, v: string) => h('div', { class: 'kv' }, h('span', null, k), h('b', null, v));
    info.append(
      kv('Launch speed', `${sp0.toFixed(1)} m/s (${(sp0 * 3.6).toFixed(0)} km/h)`),
      kv('Spin', `${Math.round(Math.abs(p.top) * 60)} rpm ${p.top >= 0 ? 'top' : 'back'}${p.side ? ` · ${Math.round(Math.abs(p.side) * 60)} rpm side` : ''}`),
      kv('Magnus acceleration', `${magnus.toFixed(1)} m/s² (${(magnus / PHYS.g).toFixed(2)} g)`),
      kv('Drag deceleration', `${drag.toFixed(1)} m/s² (${(drag / PHYS.g).toFixed(2)} g)`),
      kv('Net clearance', netEv ? (netEv.ev.kind === 'net' && netEv.ev.over ? 'net cord — trickles over' : 'hits the net') : clearance !== null ? `${(clearance * 100).toFixed(1)} cm` : '—'),
      kv('Apex height', `${((maxH - TABLE.H) * 100).toFixed(0)} cm above the table`),
    );
    if (first && first.ev.kind === 'table') {
      const before = P.samples[Math.max(0, first.index - 1)], after = P.samples[Math.min(P.samples.length - 1, first.index + 1)];
      const sb = spinComponents(before.w, before.v), sa = spinComponents(after.w, after.v);
      const hb = Math.hypot(before.v.x, before.v.z), ha = Math.hypot(after.v.x, after.v.z);
      info.append(
        kv('First bounce', `${first.ev.side === -1 ? 'opponent\'s half' : 'your half'}, ${Math.abs(first.ev.z).toFixed(2)} m from the net at t = ${first.t.toFixed(2)} s`),
        kv('Bounce: forward speed', `${hb.toFixed(1)} → ${ha.toFixed(1)} m/s (${ha >= hb ? 'kick' : 'check'})`),
        kv('Bounce: rebound angle', `${(Math.atan2(after.v.y, ha) / RAD).toFixed(0)}° above the table`),
        kv('Bounce: spin', `${Math.round(sb.top * 60 / (2 * Math.PI))} → ${Math.round(sa.top * 60 / (2 * Math.PI))} rpm`),
      );
    } else info.append(kv('First bounce', 'misses the table'));
    // side-view chart
    const W = 560, H = 210;
    const { c, x } = chartCanvas(W, H);
    const zMin = -2.2, zMax = TABLE.halfL + p.dist + 0.2, yMax = Math.max(1.6, maxH + 0.15);
    const X = (z: number) => 10 + ((zMax - z) / (zMax - zMin)) * (W - 20);
    const Y = (y: number) => H - 14 - (y / yMax) * (H - 24);
    x.fillStyle = '#1e3a8a'; x.fillRect(X(TABLE.halfL), Y(TABLE.H), X(-TABLE.halfL) - X(TABLE.halfL), 4);
    x.fillStyle = '#e2e8f0'; x.fillRect(X(0) - 1, Y(NET.top), 2, Y(TABLE.H) - Y(NET.top));
    x.strokeStyle = 'rgba(148,163,184,0.25)'; x.beginPath(); x.moveTo(0, Y(0)); x.lineTo(W, Y(0)); x.stroke();
    const draw = (pts: { y: number; z: number }[], col: string, dash: number[]) => { x.strokeStyle = col; x.lineWidth = 2; x.setLineDash(dash); x.beginPath(); pts.forEach((q, i) => (i ? x.lineTo(X(q.z), Y(q.y)) : x.moveTo(X(q.z), Y(q.y)))); x.stroke(); x.setLineDash([]); };
    draw(vac, '#475569', [2, 4]); draw(noSpin, '#94a3b8', [6, 4]); draw(full, p.top > 15 ? C.top : p.top < -15 ? C.back : '#e2e8f0', []);
    x.fillStyle = C.text; x.font = '12px Bahnschrift, sans-serif';
    x.fillText('side view — full model (solid) · no spin (dashed) · vacuum (dotted)', 12, 14);
    chartHost.append(c);
  };

  const sliders = h('div', { class: 'lab-sliders' });
  const mkSliders = () => {
    clear(sliders);
    const s = (label: string, k: keyof LabParams, min: number, max: number, step: number, fmt: (v: number) => string) =>
      h('div', { class: 'lab-row' }, h('span', null, label), slider(min, max, step, p[k], v => { p[k] = v; recompute(); }, fmt));
    sliders.append(
      s('Speed', 'speed', 2, 32, 0.5, v => `${v} m/s`),
      s('Elevation', 'elev', -20, 50, 1, v => `${v}°`),
      s('Direction', 'az', -15, 15, 1, v => `${v}°`),
      s('Topspin / backspin', 'top', -160, 160, 2, v => `${v > 0 ? '+' : ''}${v} rps · ${Math.round(Math.abs(v) * 60)} rpm`),
      s('Sidespin', 'side', -100, 100, 2, v => `${v} rps`),
      s('Contact height', 'height', 0.78, 1.8, 0.01, v => `${v.toFixed(2)} m`),
      s('Distance behind table', 'dist', 0, 4.5, 0.05, v => `${v.toFixed(2)} m`),
    );
  };
  mkSliders();

  const presetBar = h('div', { class: 'lab-presets' }, ...PRESETS.map(pr => btn(pr.name, () => { Object.assign(p, pr.p); note.textContent = pr.note; mkSliders(); recompute(); }, { cls: 'tiny' })));

  // rubber lab: same formula the engine uses for the outgoing spin
  const spinOut = (stroke: 'block' | 'push', incRpm: number, r: typeof RUBBERS[number]) => {
    const def = STROKES[stroke];
    const inc = incRpm * 2 * Math.PI / 60;
    const top = lerp(def.top[0], def.top[1], 0.5) * r.spin * (0.68 + 0.32 * 0.6) + r.carry * def.carry * inc;
    return top * 60 / (2 * Math.PI);
  };
  const rubberLab = h('div', { class: 'card' },
    h('div', { class: 'card-title' }, 'Rubber lab — what comes back'),
    barChart(520, RUBBERS.map(r => { const v = spinOut('block', 4500, r); return { label: r.name, value: Math.abs(v), color: v >= 0 ? C.top : C.back, note: `${v >= 0 ? '+' : ''}${Math.round(v)} rpm` }; }), { title: 'Blocking a 4,500 rpm topspin loop', labelW: 170, max: 5000 }),
    barChart(520, RUBBERS.map(r => { const v = spinOut('push', -3000, r); return { label: r.name, value: Math.abs(v), color: v >= 0 ? C.top : C.back, note: `${v >= 0 ? '+' : ''}${Math.round(v)} rpm` }; }), { title: 'Pushing a 3,000 rpm backspin ball', labelW: 170, max: 5000 }),
    h('div', { class: 'note' }, 'Orange = topspin, blue = backspin. Inverted rubber grips the ball and adds its own spin; long pips flex and send the incoming spin back reversed — your heavy loop becomes their heavy backspin. This is exactly the model the matches use.'));

  const physics = h('div', { class: 'card' }, h('div', { class: 'card-title' }, 'The model'),
    h('div', { class: 'eq' }, 'a = g + a_drag + a_Magnus'),
    h('div', { class: 'eq' }, `a_drag = −k_D·|v|·v,   k_D = ½ρC_D·A/m = ${PHYS.kD.toFixed(3)} m⁻¹`),
    h('div', { class: 'eq' }, `a_Magnus = k_M·(ω × v),   k_M = ${PHYS.kM} (capped at ${PHYS.magnusMax} m/s²)`),
    h('div', { class: 'eq' }, `ω(t) = ω₀·e^(−t/τ),   τ = ${PHYS.spinTau} s`),
    h('div', { class: 'eq' }, 'Bounce: e(vₙ) = 0.935 − 0.013·vₙ; friction impulse ≤ μ·Jₙ (μ = 0.25) on a hollow sphere, I = ⅔·m·r²'),
    h('div', { class: 'note' }, 'Ball: 40 mm, 2.7 g. The ITTF requires a ball dropped from 30.5 cm onto a steel block to bounce 24–26 cm; a table must give about 23 cm from 30 cm. The restitution law here is calibrated to that table test. Integration: RK2 at 240 Hz.'));

  const animStop = app.onFrame(dt => {
    const cam = cams[camMode];
    arena.camera.position.lerp(cam.pos, 1 - Math.exp(-dt * 4));
    arena.camera.lookAt(cam.look);
    arena.update(performance.now() / 1000, dt);
    if (path) {
      animT += dt * 0.6;
      const T = path.samples[path.samples.length - 1].t + 0.6;
      const t = animT % T;
      const i = Math.min(path.samples.length - 1, Math.round(t / PHYS.dt));
      const s = path.samples[i];
      ball.position.set(s.p.x, s.p.y, s.p.z);
    }
  });

  const cleanup = () => {
    animStop();
    for (const l of lines) { group.remove(l); if ((l as THREE.Mesh).geometry) (l as THREE.Mesh).geometry.dispose(); }
    arena.scene.remove(group);
  };
  const leave = () => showMainMenu();

  const flightTab = h('div', { class: 'lab-tab' }, presetBar, note, sliders, chartHost, info);
  const theoryTab = h('div', { class: 'lab-tab', style: 'display:none' }, physics, rubberLab);
  const tabs = segmented([{ value: 0, label: 'Flight lab' }, { value: 1, label: 'Rubbers & equations' }], 0, v => { flightTab.style.display = v === 0 ? '' : 'none'; theoryTab.style.display = v === 1 ? '' : 'none'; });
  const el = h('div', { class: 'screen lab' },
    h('div', { class: 'lab-left panel' },
      h('div', { class: 'panel-head' }, h('h1', null, 'Spin Lab'), h('div', { class: 'head-actions' }, btn('Camera', () => { camMode = (camMode + 1) % cams.length; }, { cls: 'tiny' }), btn('Back', leave, { cls: 'ghost tiny', hotkey: 'Esc' }))),
      tabs, flightTab, theoryTab));
  recompute();
  screens.show({ el, onBack: leave, destroy: cleanup });
}

const BALL_R_NET = NET.top;
