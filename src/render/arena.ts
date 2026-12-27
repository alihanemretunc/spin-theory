// The arena: table, net, court, barriers, stands with an animated crowd, lights,
// and a big screen. Everything is procedural (no external assets).

import * as THREE from 'three';
import { TABLE, NET } from '../engine/physics';

export interface ArenaOptions { shadows: boolean; crowd: number /* 0..1 density */ }

export class Arena {
  scene = new THREE.Scene();
  renderer: THREE.WebGLRenderer;
  camera: THREE.PerspectiveCamera;
  screenCanvas: HTMLCanvasElement;
  screenTex: THREE.CanvasTexture;
  crowd: THREE.InstancedMesh | null = null;
  private crowdBase: { x: number; y: number; z: number; ph: number; amp: number }[] = [];
  private crowdExcite = 0;
  private dummy = new THREE.Object3D();
  tableGroup = new THREE.Group();
  umpire = new THREE.Group();

  constructor(canvas: HTMLCanvasElement, public opts: ArenaOptions) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = opts.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.camera = new THREE.PerspectiveCamera(48, 16 / 9, 0.05, 120);
    this.camera.position.set(0, 2.2, 4.8);
    this.camera.lookAt(0, 0.8, -0.5);
    this.scene.background = new THREE.Color('#05070d');
    this.scene.fog = new THREE.Fog('#05070d', 18, 46);

    this.screenCanvas = document.createElement('canvas');
    this.screenCanvas.width = 1024; this.screenCanvas.height = 384;
    this.screenTex = new THREE.CanvasTexture(this.screenCanvas);
    this.screenTex.colorSpace = THREE.SRGBColorSpace;

    this.buildLights();
    this.buildCourt();
    this.buildTable();
    this.buildBarriers();
    this.buildStands();
    this.buildUmpire();
    this.resize();
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix(); this.takeover?.resize(w, h);
  }

  setShadows(on: boolean) {
    this.renderer.shadowMap.enabled = on;
    this.scene.traverse(o => { if ((o as THREE.Mesh).material) ((o as THREE.Mesh).material as THREE.Material).needsUpdate = true; });
  }

  private buildLights() {
    this.scene.add(new THREE.HemisphereLight('#9fb4ff', '#1a0f12', 0.55));
    const key = new THREE.DirectionalLight('#ffffff', 2.2);
    key.position.set(2.5, 9, 3.5);
    key.target.position.set(0, 0.7, 0);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const sc = key.shadow.camera;
    sc.left = -5; sc.right = 5; sc.top = 6; sc.bottom = -6; sc.near = 2; sc.far = 20;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    this.scene.add(key, key.target);
    // court spot lights (visual warmth)
    for (const [x, z] of [[-3, -5], [3, -5], [-3, 5], [3, 5]]) {
      const s = new THREE.SpotLight('#ffe9c7', 22, 16, Math.PI / 5, 0.6, 1.6);
      s.position.set(x, 8, z);
      s.target.position.set(0, 0.7, 0);
      this.scene.add(s, s.target);
    }
    const fill = new THREE.DirectionalLight('#6b8cff', 0.35);
    fill.position.set(-6, 4, -6);
    this.scene.add(fill);
  }

  private buildCourt() {
    // arena floor (dark), court mat (classic sports-floor red)
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ color: '#0b0d14', roughness: 0.95 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);
    const mat = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 14), new THREE.MeshStandardMaterial({ color: '#7a1f2b', roughness: 0.7, metalness: 0.0 }));
    mat.rotation.x = -Math.PI / 2; mat.position.y = 0.002;
    mat.receiveShadow = true;
    this.scene.add(mat);
    // subtle court markings
    const lineMat = new THREE.MeshBasicMaterial({ color: '#a33b48' });
    for (const z of [-7, 7]) {
      const l = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 0.04), lineMat);
      l.rotation.x = -Math.PI / 2; l.position.set(0, 0.003, z);
      this.scene.add(l);
    }
  }

  private buildTable() {
    const g = this.tableGroup;
    const topMat = new THREE.MeshStandardMaterial({ color: '#13427a', roughness: 0.42, metalness: 0.05 });
    const top = new THREE.Mesh(new THREE.BoxGeometry(TABLE.W, 0.025, TABLE.L), topMat);
    top.position.y = TABLE.H - 0.0125;
    top.receiveShadow = true; top.castShadow = true;
    g.add(top);
    // white lines: 2 cm side and end lines, 3 mm centre line
    const white = new THREE.MeshStandardMaterial({ color: '#f4f6fb', roughness: 0.5 });
    const y = TABLE.H + 0.0006;
    const addLine = (w: number, l: number, x: number, z: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), white);
      m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; g.add(m);
    };
    addLine(0.02, TABLE.L, TABLE.halfW - 0.01, 0);
    addLine(0.02, TABLE.L, -TABLE.halfW + 0.01, 0);
    addLine(TABLE.W, 0.02, 0, TABLE.halfL - 0.01);
    addLine(TABLE.W, 0.02, 0, -TABLE.halfL + 0.01);
    addLine(0.003, TABLE.L, 0, 0);
    // under-frame & legs
    const dark = new THREE.MeshStandardMaterial({ color: '#15171d', roughness: 0.6, metalness: 0.4 });
    const frame = new THREE.Mesh(new THREE.BoxGeometry(TABLE.W - 0.2, 0.06, TABLE.L - 0.3), dark);
    frame.position.y = TABLE.H - 0.06; frame.castShadow = true; g.add(frame);
    for (const z of [-0.95, 0.95]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.68, 0.06), dark);
      leg.position.set(0, (TABLE.H - 0.08) / 2, z); leg.castShadow = true; g.add(leg);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.04, 0.35), dark);
      foot.position.set(0, 0.02, z); g.add(foot);
    }
    // net: mesh + white top band + posts
    const netMat = new THREE.MeshStandardMaterial({ color: '#0d0f14', transparent: true, opacity: 0.72, roughness: 0.9, side: THREE.DoubleSide });
    const net = new THREE.Mesh(new THREE.PlaneGeometry(NET.halfSpan * 2, NET.h - 0.015), netMat);
    net.position.set(0, TABLE.H + (NET.h - 0.015) / 2, 0);
    g.add(net);
    const band = new THREE.Mesh(new THREE.BoxGeometry(NET.halfSpan * 2, 0.015, 0.004), new THREE.MeshStandardMaterial({ color: '#ffffff' }));
    band.position.set(0, NET.top - 0.0075, 0); g.add(band);
    for (const x of [-NET.halfSpan, NET.halfSpan]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.03, NET.h + 0.02, 0.05), dark);
      post.position.set(x, TABLE.H + NET.h / 2, 0); post.castShadow = true; g.add(post);
    }
    this.scene.add(g);
  }

  private brandTexture(text: string, bg: string, fg: string, accent: string): THREE.CanvasTexture {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 128;
    const x = c.getContext('2d')!;
    const grad = x.createLinearGradient(0, 0, 1024, 0);
    grad.addColorStop(0, bg); grad.addColorStop(0.5, '#0d1b2e'); grad.addColorStop(1, bg);
    x.fillStyle = grad; x.fillRect(0, 0, 1024, 128);
    x.fillStyle = accent; x.fillRect(0, 118, 1024, 10);
    x.font = 'bold 64px Bahnschrift, "Segoe UI", sans-serif';
    x.fillStyle = fg; x.textBaseline = 'middle';
    x.fillText(text, 40, 62);
    // little data sparkline as decoration
    x.strokeStyle = accent; x.lineWidth = 4; x.beginPath();
    for (let i = 0; i < 40; i++) { const px = 640 + i * 9; const py = 64 + Math.sin(i * 0.7) * 18 + Math.cos(i * 0.31) * 10; i ? x.lineTo(px, py) : x.moveTo(px, py); }
    x.stroke();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }

  private buildBarriers() {
    const texts: [string, string][] = [['SPIN THEORY', '#22d3ee'], ['WORLD CIRCUIT', '#f59e0b'], ['MAGNUS LAB', '#a78bfa'], ['DATA • SPIN • SPEED', '#34d399']];
    let k = 0;
    const make = (w: number, x: number, z: number, ry: number) => {
      const [t, a] = texts[k++ % texts.length];
      const mat = new THREE.MeshStandardMaterial({ map: this.brandTexture(t, '#0a1220', '#e8eefc', a), roughness: 0.6, emissive: '#0b1626', emissiveIntensity: 0.4 });
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.7, 0.04), mat);
      b.position.set(x, 0.35, z); b.rotation.y = ry; b.castShadow = true; b.receiveShadow = true;
      this.scene.add(b);
    };
    for (const z of [-7, 7]) for (const x of [-2.5, 0, 2.5]) make(2.48, x, z, 0);
    for (const x of [-3.75, 3.75]) for (const z of [-5.6, -2.8, 0, 2.8, 5.6]) make(2.78, x, z, Math.PI / 2);
    // giant screen behind the far end
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(8, 3), new THREE.MeshBasicMaterial({ map: this.screenTex }));
    scr.position.set(0, 6.2, -15.5);
    this.scene.add(scr);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(8.3, 3.3, 0.2), new THREE.MeshStandardMaterial({ color: '#0a0c12' }));
    frame.position.set(0, 6.2, -15.62);
    this.scene.add(frame);
  }

  private buildStands() {
    // tiered stands on all sides with an instanced crowd
    const standMat = new THREE.MeshStandardMaterial({ color: '#10131c', roughness: 1 });
    const tiers = 7;
    const positions: { x: number; y: number; z: number }[] = [];
    const addBlock = (cx: number, cz: number, w: number, dir: 'x' | 'z', sgn: number) => {
      for (let t = 0; t < tiers; t++) {
        const step = new THREE.Mesh(new THREE.BoxGeometry(dir === 'z' ? w : 0.9, 0.45, dir === 'z' ? 0.9 : w), standMat);
        const off = 1.0 + t * 0.9;
        const y = 0.6 + t * 0.45;
        if (dir === 'z') step.position.set(cx, y - 0.22, cz + sgn * off); else step.position.set(cx + sgn * off, y - 0.22, cz);
        step.receiveShadow = true;
        this.scene.add(step);
        const n = Math.floor(w / 0.55);
        for (let i = 0; i < n; i++) {
          const along = -w / 2 + 0.3 + i * 0.55;
          if (dir === 'z') positions.push({ x: cx + along, y: y + 0.3, z: cz + sgn * off });
          else positions.push({ x: cx + sgn * off, y: y + 0.3, z: cz + along });
        }
      }
    };
    addBlock(0, -8.2, 14, 'z', -1);
    addBlock(0, 8.2, 14, 'z', 1);
    addBlock(-4.8, 0, 15, 'x', -1);
    addBlock(4.8, 0, 15, 'x', 1);
    const keep = positions.filter((_, i) => ((i * 2654435761) % 1000) / 1000 < this.opts.crowd);
    const geo = new THREE.CapsuleGeometry(0.17, 0.42, 3, 6);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.9 });
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, keep.length));
    const palette = ['#2b3a55', '#6b2737', '#d97706', '#1f6f5c', '#3b3b4f', '#9ca3af', '#1e40af', '#7c2d12', '#e5e7eb', '#111827'];
    keep.forEach((p, i) => {
      this.crowdBase.push({ ...p, ph: Math.random() * 6.28, amp: 0.02 + Math.random() * 0.04 });
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.updateMatrix();
      mesh.setMatrixAt(i, this.dummy.matrix);
      mesh.setColorAt(i, new THREE.Color(palette[i % palette.length]).multiplyScalar(0.5 + Math.random() * 0.5));
    });
    mesh.count = keep.length;
    this.crowd = mesh;
    this.scene.add(mesh);
    // people have heads, and hands to clap with
    const tones = ['#f1c9a5', '#d9a679', '#b97f55', '#8a5a3a', '#5e3b26'], hairs = ['#17120f', '#2b1d14', '#4a3222', '#6b6460', '#1b1b22'];
    const part = (g: THREE.BufferGeometry, n: number, col: (i: number) => string) => {
      const q = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: 0.9 }), Math.max(1, n)); q.count = n; q.frustumCulled = false;
      for (let i = 0; i < n; i++) q.setColorAt(i, new THREE.Color(col(i)).multiplyScalar(0.75));
      this.scene.add(q); return q;
    };
    const who = keep.map(() => [Math.floor(Math.random() * 5), Math.floor(Math.random() * 5)]);
    this.crowdHeads = part(new THREE.SphereGeometry(0.105, 10, 8), keep.length, i => tones[who[i][0]]);
    this.crowdHair = part(new THREE.SphereGeometry(0.112, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.52), keep.length, i => hairs[who[i][1]]);
    this.crowdHands = part(new THREE.CapsuleGeometry(0.035, 0.2, 2, 6), keep.length * 2, i => tones[who[i >> 1][0]]);
  }

  private buildUmpire() {
    const chair = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.9, 0.5), new THREE.MeshStandardMaterial({ color: '#1f2937' }));
    chair.position.set(0, 0.45, 0);
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.5, 4, 8), new THREE.MeshStandardMaterial({ color: '#1e3a5f' }));
    body.position.set(0, 1.25, 0);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), new THREE.MeshStandardMaterial({ color: '#d4a373' }));
    head.position.set(0, 1.72, 0);
    const desk = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.75, 0.45), new THREE.MeshStandardMaterial({ color: '#0f172a' }));
    desk.position.set(0, 0.375, 0.55);
    this.umpire.add(chair, body, head, desk);
    this.umpire.position.set(2.75, 0, 0);
    this.umpire.rotation.y = -Math.PI / 2;
    this.umpire.traverse(o => { (o as THREE.Mesh).castShadow = true; });
    this.scene.add(this.umpire);
  }

  private crowdHeads: THREE.InstancedMesh | null = null; private crowdHair: THREE.InstancedMesh | null = null; private crowdHands: THREE.InstancedMesh | null = null;
  private clapping = 0;
  /** the audience claps for a few seconds (0..1 = how many join in) */
  clap(level: number) { this.clapping = Math.max(this.clapping, level); }
  /** crowd reaction (0..1), decays over time */
  cheer(level: number) { this.crowdExcite = Math.max(this.crowdExcite, level); }

  update(time: number, dt: number) {
    if (this.crowd) {
      this.crowdExcite = Math.max(0, this.crowdExcite - dt * 0.45);
      this.clapping = Math.max(0, this.clapping - dt * 0.3);
      const ex = this.crowdExcite;
      for (let i = 0; i < this.crowdBase.length; i++) {
        const b = this.crowdBase[i];
        const jump = ex > 0.05 && b.ph % 1 < ex ? Math.max(0, Math.sin(time * (7 + b.ph * 0.5) + b.ph * 3)) * ex * 0.12 : 0;
        this.dummy.position.set(b.x, b.y + Math.sin(time * 1.3 + b.ph) * b.amp * 0.5 + jump, b.z);
        this.dummy.updateMatrix();
        this.crowd.setMatrixAt(i, this.dummy.matrix);
        // heads look about a little; hands rest in the lap, or meet in front of the chest when clapping
        const d = this.dummy, y = d.position.y, look = Math.atan2(-b.x, -b.z), fx = Math.sin(look), fz = Math.cos(look), nod = Math.sin(time * 0.6 + b.ph * 5) * 0.012;
        d.position.set(b.x + fz * nod, y + 0.47, b.z - fx * nod); d.updateMatrix(); this.crowdHeads!.setMatrixAt(i, d.matrix);
        d.position.x -= fx * 0.018; d.position.z -= fz * 0.018; d.position.y += 0.012; d.updateMatrix(); this.crowdHair!.setMatrixAt(i, d.matrix);
        const on = (b.ph * 7.3) % 1 < this.clapping * 1.3 ? Math.min(1, this.clapping * 6) : 0, gap = on ? 0.035 + 0.1 * Math.abs(Math.sin(time * (9 + b.ph % 1 * 4) + b.ph * 4)) : 0.12;
        for (const sd of [-1, 1]) {
          d.position.set(b.x + fx * 0.24 + fz * gap * sd, y + (on ? 0.2 : -0.08), b.z + fz * 0.24 - fx * gap * sd);
          d.rotation.set(on ? 0.5 : 1.2, look, 0, 'YXZ'); d.updateMatrix(); this.crowdHands!.setMatrixAt(i * 2 + (sd > 0 ? 1 : 0), d.matrix);
        }
        d.rotation.set(0, 0, 0);
      }
      for (const q of [this.crowdHeads, this.crowdHair, this.crowdHands]) if (q) q.instanceMatrix.needsUpdate = true;
      this.crowd.instanceMatrix.needsUpdate = true;
    }
  }

  /** Draw the big screen (scoreboard / message). */
  drawScreen(draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void) {
    const ctx = this.screenCanvas.getContext('2d')!;
    ctx.clearRect(0, 0, this.screenCanvas.width, this.screenCanvas.height);
    draw(ctx, this.screenCanvas.width, this.screenCanvas.height);
    this.screenTex.needsUpdate = true;
  }

  /** another world on the same canvas (Rally Beat); null = the arena */
  takeover: { render(): void; resize(w: number, h: number): void } | null = null;
  render() { if (this.takeover) this.takeover.render(); else this.renderer.render(this.scene, this.camera); }
}
