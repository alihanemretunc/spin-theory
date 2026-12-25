// Binds a MatchEngine to the 3D scene: characters, ball, trail, markers, camera.

import * as THREE from 'three';
import { Arena } from './arena';
import { CharacterView } from './character';
import { MatchEngine, MatchEvent, CHEER_TIME } from '../engine/match';
import { TABLE, SURFACE_Y, spinComponents } from '../engine/physics';
import { clamp } from '../engine/math';
import { AIM_LIMIT, onTable } from '../engine/stroke';

export type CameraMode = 'behind' | 'broadcast' | 'high' | 'orbit';

export interface ViewOptions { spinVision: boolean; showLanding: boolean; camera: CameraMode }

export class MatchView {
  chars: [CharacterView, CharacterView];
  ball: THREE.Mesh;
  ballShadow: THREE.Mesh;
  trail: THREE.Line;
  private trailPts: THREE.Vector3[] = [];
  private trailCols: THREE.Color[] = [];
  reticle: THREE.Group;
  landing: THREE.Mesh;
  /** Easy / Normal: the three zones of the far half */
  private lanes: THREE.Mesh[] = [];
  private laneLit = [0, 0, 0];
  /** footwork guide: a floor ring where the human should stand for the next ball */
  guide: THREE.Mesh;
  private guideMat: THREE.MeshBasicMaterial;
  /** tutorial: a yellow ring on the floor to walk into */
  floorTarget: THREE.Mesh;
  private rings: { mesh: THREE.Mesh; t: number }[] = [];
  private root = new THREE.Group();
  private camPos = new THREE.Vector3(0, 2.3, 5);
  private camLook = new THREE.Vector3(0, 0.8, -0.6);
  private unsub: () => void;
  private orbitT = 0;
  private shake = 0;
  aim = new THREE.Vector3(0, TABLE.H, -1);
  private ray = new THREE.Raycaster();

  constructor(public arena: Arena, public m: MatchEngine, public opts: ViewOptions) {
    this.chars = [new CharacterView(m.athletes[0].profile), new CharacterView(m.athletes[1].profile)];
    this.root.add(this.chars[0].group, this.chars[1].group);

    // ball: white with an orange band so rotation is readable
    const c = document.createElement('canvas'); c.width = 128; c.height = 64;
    const x = c.getContext('2d')!;
    x.fillStyle = '#fbfbf7'; x.fillRect(0, 0, 128, 64);
    x.fillStyle = '#ff7a1a'; x.fillRect(0, 26, 128, 12);
    x.fillStyle = '#1b1b1b'; x.beginPath(); x.arc(32, 14, 6, 0, 7); x.fill();
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.021, 20, 14), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35, emissive: '#ffffff', emissiveIntensity: 0.18 }));
    this.ball.castShadow = true;
    this.ballShadow = new THREE.Mesh(new THREE.CircleGeometry(0.024, 20), new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.45, depthWrite: false }));
    this.ballShadow.rotation.x = -Math.PI / 2;
    this.root.add(this.ball, this.ballShadow);

    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(40 * 3), 3));
    tg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(40 * 3), 3));
    this.trail = new THREE.Line(tg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.75 }));
    this.trail.frustumCulled = false;
    this.root.add(this.trail);

    // aim reticle on the opponent's half
    this.reticle = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.055, 0.07, 32), new THREE.MeshBasicMaterial({ color: '#22d3ee', transparent: true, opacity: 0.9, depthWrite: false }));
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.012, 16), new THREE.MeshBasicMaterial({ color: '#22d3ee', depthWrite: false }));
    ring.rotation.x = dot.rotation.x = -Math.PI / 2;
    this.reticle.add(ring, dot);
    this.reticle.position.set(0, TABLE.H + 0.002, -1);
    this.root.add(this.reticle);

    for (let i = 0; i < 3; i++) {
      const w = TABLE.W / 3 - 0.03, mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.16), new THREE.MeshBasicMaterial({ color: '#22d3ee', transparent: true, opacity: 0, depthWrite: false }));
      mesh.rotation.x = -Math.PI / 2; mesh.position.set((i - 1) * TABLE.W / 3, TABLE.H + 0.0015, -0.74); mesh.visible = false;
      this.lanes.push(mesh); this.root.add(mesh);
    }

    this.landing = new THREE.Mesh(new THREE.RingGeometry(0.03, 0.045, 24), new THREE.MeshBasicMaterial({ color: '#fbbf24', transparent: true, opacity: 0.85, depthWrite: false }));
    this.landing.rotation.x = -Math.PI / 2;
    this.landing.visible = false;
    this.root.add(this.landing);

    this.guideMat = new THREE.MeshBasicMaterial({ color: '#22d3ee', transparent: true, opacity: 0.0, depthWrite: false });
    this.guide = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.25, 40), this.guideMat);
    this.guide.rotation.x = -Math.PI / 2;
    this.guide.visible = false;
    this.root.add(this.guide);
    this.floorTarget = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.27, 40), new THREE.MeshBasicMaterial({ color: '#fbbf24', transparent: true, opacity: 0.9, depthWrite: false }));
    this.floorTarget.rotation.x = -Math.PI / 2;
    this.floorTarget.visible = false;
    this.root.add(this.floorTarget);

    arena.scene.add(this.root);
    this.unsub = m.on(e => this.onEvent(e));
  }

  private onEvent(e: MatchEvent) {
    if (e.type === 'bounce') {
      const r = new THREE.Mesh(new THREE.RingGeometry(0.02, 0.03, 24), new THREE.MeshBasicMaterial({ color: e.edge ? '#f43f5e' : '#ffffff', transparent: true, opacity: 0.9, depthWrite: false }));
      r.rotation.x = -Math.PI / 2; r.position.set(e.x, TABLE.H + 0.003, e.z);
      this.root.add(r); this.rings.push({ mesh: r, t: 0 });
    }
    if (e.type === 'hit' && e.shot.stroke === 'smash') this.shake = 0.5;
    if (e.type === 'celebrate') { this.arena.clap(e.who === 0 ? 1 : 0.6); this.arena.cheer(0.5); }
    if (e.type === 'point') {
      this.arena.clap(0.45);
      const n = e.rec.shots.length;
      this.arena.cheer(clamp(0.3 + n * 0.08 + e.rec.pressure * 0.4, 0, 1));
    }
  }

  /** World point under the pointer at table height: anywhere on the far half, beside it or beyond it. */
  setAimFromNdc(nx: number, ny: number): { x: number; z: number } {
    this.ray.setFromCamera(new THREE.Vector2(nx, ny), this.arena.camera);
    const side = this.m.athletes[1].side, d = this.ray.ray.direction, o = this.ray.ray.origin;
    // above the horizon there is no point on the plane: take the far limit along the same line of sight
    let t = d.y < -1e-3 ? (TABLE.H - o.y) / d.y : 1e9;
    if ((o.z + d.z * t) * side > AIM_LIMIT.z) t = (AIM_LIMIT.z * side - o.z) / d.z;
    this.aim.set(clamp(o.x + d.x * t, -AIM_LIMIT.x, AIM_LIMIT.x), TABLE.H, clamp((o.z + d.z * t) * side, 0.1, AIM_LIMIT.z) * side);
    return { x: this.aim.x, z: this.aim.z };
  }
  /** Pointer target: cyan on the table, red off it, green once the shot is locked in. */
  setTarget(p: { x: number; z: number }, locked: boolean) {
    this.aim.set(p.x, TABLE.H, p.z);
    const col = !onTable(p.x, p.z) ? '#f43f5e' : locked ? '#4ade80' : '#22d3ee';
    for (const c of this.reticle.children) ((c as THREE.Mesh).material as THREE.MeshBasicMaterial).color.set(col);
  }

  setAimWorld(a: { x: number; z: number }) { this.aim.set(a.x, TABLE.H, a.z); }

  private targets: THREE.Mesh[] = [];
  /** Drill target rings on the table. */
  setTargets(list: { x: number; z: number; r: number; color: string }[]) {
    for (const t of this.targets) { this.root.remove(t); t.geometry.dispose(); (t.material as THREE.Material).dispose(); }
    this.targets = list.map(t => {
      const m = new THREE.Mesh(new THREE.RingGeometry(t.r * 0.82, t.r, 40), new THREE.MeshBasicMaterial({ color: t.color, transparent: true, opacity: 0.85, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.position.set(t.x, TABLE.H + 0.0025, t.z);
      this.root.add(m);
      return m;
    });
  }

  setFloorTarget(p: { x: number; z: number } | null) {
    this.floorTarget.visible = !!p;
    if (p) this.floorTarget.position.set(p.x, 0.007, p.z);
  }

  /** Light up the zones the player can hit to; `lit` = the chosen or pointed-at one. */
  setLanes(show: boolean, lit: -1 | 0 | 1 | null, chosen: boolean, dt: number) {
    for (let i = 0; i < 3; i++) {
      const on = lit !== null && i === lit + 1, want = !show ? 0 : on ? (chosen ? 0.6 : 0.34) : 0.13;
      this.laneLit[i] += (want - this.laneLit[i]) * (1 - Math.exp(-dt * 16));
      const mat = this.lanes[i].material as THREE.MeshBasicMaterial;
      mat.opacity = this.laneLit[i]; mat.color.set(on && chosen ? '#4ade80' : '#22d3ee');
      this.lanes[i].visible = this.laneLit[i] > 0.01;
    }
  }

  update(time: number, dt: number, showReticle: boolean) {
    const m = this.m;
    this.chars[0].update(m.athletes[0], m, time);
    this.chars[1].update(m.athletes[1], m, time);

    // ball
    const b = m.ball;
    this.ball.visible = m.ballVisible;
    this.ball.position.set(b.p.x, b.p.y, b.p.z);
    const w = new THREE.Vector3(b.w.x, b.w.y, b.w.z);
    const wl = w.length();
    if (wl > 1e-3) this.ball.rotateOnWorldAxis(w.normalize(), Math.min(wl * dt * 0.035, 0.9));
    // shadow on table or floor
    const overTable = Math.abs(b.p.x) <= TABLE.halfW && Math.abs(b.p.z) <= TABLE.halfL && b.p.y >= TABLE.H;
    const gy = overTable ? TABLE.H + 0.002 : 0.004;
    this.ballShadow.position.set(b.p.x, gy, b.p.z);
    const hgt = Math.max(0, b.p.y - gy);
    this.ballShadow.scale.setScalar(1 + hgt * 0.8);
    (this.ballShadow.material as THREE.MeshBasicMaterial).opacity = clamp(0.5 - hgt * 0.25, 0.08, 0.5);
    this.ballShadow.visible = m.ballVisible;

    // trail coloured by spin (Spin Vision): orange = topspin, blue = backspin, green = side
    const spin = spinComponents(b.w, b.v);
    const col = new THREE.Color();
    if (this.opts.spinVision) {
      const t = clamp(spin.top / 500, -1, 1), sd = clamp(Math.abs(spin.side) / 500, 0, 1);
      if (t > 0.08) col.setRGB(1, 0.55 - 0.3 * t, 0.15);
      else if (t < -0.08) col.setRGB(0.25, 0.55 + 0.2 * -t, 1);
      else col.setRGB(0.95, 0.95, 0.95);
      if (sd > Math.abs(t)) col.lerp(new THREE.Color('#4ade80'), sd * 0.7);
    } else col.setRGB(1, 1, 1);
    const speed = Math.hypot(b.v.x, b.v.y, b.v.z);
    if (m.ballVisible && (m.phase === 'rally' || m.phase === 'pointOver') && speed > 0.5) {
      this.trailPts.push(new THREE.Vector3(b.p.x, b.p.y, b.p.z)); this.trailCols.push(col);
    } else if (this.trailPts.length) { this.trailPts.shift(); this.trailCols.shift(); }
    while (this.trailPts.length > 40) { this.trailPts.shift(); this.trailCols.shift(); }
    const pos = this.trail.geometry.getAttribute('position') as THREE.BufferAttribute;
    const cl = this.trail.geometry.getAttribute('color') as THREE.BufferAttribute;
    const n = this.trailPts.length;
    for (let i = 0; i < 40; i++) {
      const p = this.trailPts[Math.min(i, n - 1)] ?? this.ball.position;
      pos.setXYZ(i, p.x, p.y, p.z);
      const c = this.trailCols[Math.min(i, n - 1)] ?? col; const fade = n ? i / n : 0;
      cl.setXYZ(i, c.r * fade, c.g * fade, c.b * fade);
    }
    pos.needsUpdate = true; cl.needsUpdate = true;
    this.trail.geometry.setDrawRange(0, Math.max(0, Math.min(40, n)));

    // reticle + predicted landing
    this.reticle.visible = showReticle;
    this.reticle.position.set(this.aim.x, TABLE.H + 0.002, this.aim.z);
    this.reticle.rotation.y += dt * 1.5;
    this.landing.visible = false;
    if (this.opts.showLanding && m.phase === 'rally' && m.path && m.bouncesSinceHit === 0) {
      const ev = m.path.events.find(e => e.ev.kind === 'table');
      if (ev && ev.ev.kind === 'table') { this.landing.visible = true; this.landing.position.set(ev.ev.x, TABLE.H + 0.003, ev.ev.z); }
    }
    // footwork guide (human only): cyan while you are on the way, green once you are in position
    const me = m.athletes[0], gs = me.guideSpot;
    if (gs && (m.phase === 'rally')) {
      const d = Math.hypot(me.pos.x - gs.x, me.pos.z - gs.z);
      this.guide.visible = true;
      this.guide.position.set(gs.x, 0.006, gs.z);
      this.guideMat.color.set(d < 0.22 ? '#4ade80' : '#22d3ee');
      this.guideMat.opacity = Math.min(0.85, this.guideMat.opacity + dt * 5);
    } else { this.guideMat.opacity = Math.max(0, this.guideMat.opacity - dt * 5); this.guide.visible = this.guideMat.opacity > 0.01; }
    for (const r of this.rings) {
      r.t += dt;
      r.mesh.scale.setScalar(1 + r.t * 6);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.9 - r.t * 1.6);
    }
    this.rings = this.rings.filter(r => { if (r.t > 0.6) { this.root.remove(r.mesh); r.mesh.geometry.dispose(); return false; } return true; });

    this.updateCamera(dt);
  }

  private updateCamera(dt: number) {
    const me = this.m.athletes[0];
    const b = this.m.ball.p;
    let pos: THREE.Vector3, look: THREE.Vector3;
    switch (this.opts.camera) {
      case 'broadcast':
        pos = new THREE.Vector3(5.6, 3.2, 0.6); look = new THREE.Vector3(0, 0.75, 0); break;
      case 'high':
        pos = new THREE.Vector3(me.pos.x * 0.3, 4.4, 5.2); look = new THREE.Vector3(0, 0.6, -0.7); break;
      case 'orbit':
        this.orbitT += dt * 0.08;
        const ang = 0.35 + Math.sin(this.orbitT) * 1.25; // sweep the front/side arc, never behind the umpire
        pos = new THREE.Vector3(-Math.sin(ang) * 7.2, 3.0 + Math.sin(this.orbitT * 0.7) * 0.6, Math.cos(ang) * 7.2);
        look = new THREE.Vector3(0, 0.8, 0); break;
      default: {
        // high enough over the player's shoulder that the far court stays visible
        const px = clamp(me.pos.x * 0.35, -1.0, 1.0);
        pos = new THREE.Vector3(px, 3.35, Math.max(me.pos.z + 3.2, TABLE.halfL + 3.9));
        look = new THREE.Vector3(px * 0.25 + clamp(b.x, -1, 1) * 0.06, 0.45, -0.6);
      }
    }
    // celebrating: move in, so that the face can be seen
    const cheer = this.m.time - me.cheerT, close = this.opts.camera !== 'orbit' && me.still && cheer > 0.05 && cheer < CHEER_TIME - 0.15;
    if (close) {
      const c = this.chars[0].motion.pose.chest;
      pos.set(c.x + 1.25, 1.62, c.z + 2.5); look.set(c.x + 0.05, 1.3, c.z);
    }
    const k = 1 - Math.exp(-dt * (this.opts.camera === 'orbit' ? 2 : close ? 5.5 : 4));
    this.camPos.lerp(pos, k); this.camLook.lerp(look, k);
    const cam = this.arena.camera;
    cam.position.copy(this.camPos);
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 2.5);
      cam.position.x += (Math.random() - 0.5) * 0.02 * this.shake;
      cam.position.y += (Math.random() - 0.5) * 0.02 * this.shake;
    }
    cam.lookAt(this.camLook);
  }

  snapCamera() { this.updateCamera(10); }

  dispose() {
    this.unsub();
    this.arena.scene.remove(this.root);
    this.chars.forEach(c => c.dispose());
  }
}

export { SURFACE_Y };
