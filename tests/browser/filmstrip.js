// Dev tool: renders a stroke frame by frame (front view on top, side view below) from a simulated match.
//   const f = await import('/tests/browser/filmstrip.js'); await f.strip({ stroke: 'loop', wing: 'fh' });
import * as THREE from '/node_modules/.vite/deps/three.js';
let mods = null;
async function load() {
    return (mods ??= {
    T: await import('/src/render/character.ts'), M: await import('/src/engine/match.ts'), A: await import('/src/engine/ai.ts'), P: await import('/src/engine/profiles.ts'),
  });
}
let R = null, scene = null, ball = null;
function setup() {
  if (R) return;
  R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  R.setPixelRatio(1); R.setScissorTest(true);
  R.outputColorSpace = THREE.SRGBColorSpace;
  R.domElement.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;background:#222';
  document.body.appendChild(R.domElement);
  scene = new THREE.Scene(); scene.background = new THREE.Color('#8b98a5');
  scene.add(new THREE.HemisphereLight('#ffffff', '#556', 2.2));
  const d = new THREE.DirectionalLight('#fff', 2); d.position.set(3, 6, 4); scene.add(d);
  const t = new THREE.Mesh(new THREE.BoxGeometry(1.525, 0.03, 2.74), new THREE.MeshStandardMaterial({ color: '#1d4ed8', transparent: true, opacity: 0.45 })); t.position.y = 0.745; scene.add(t);
  const g = new THREE.GridHelper(12, 24, '#555', '#777'); scene.add(g);
  ball = new THREE.Mesh(new THREE.SphereGeometry(0.02, 12, 10), new THREE.MeshBasicMaterial({ color: '#ff7a00' })); scene.add(ball);
}
export async function strip(o = {}) {
  const { stroke = 'loop', wing = 'fh', who = 0, nth = 0, seed = 5, styleA = 'looper', styleB = 'looper', level = 75, hand = 1, offs = null, w = innerWidth, h = innerHeight, side = -1, zoom = 1, slow = 1 } = o;
  const { T, M, A, P } = await load(); setup();
  const offsets = offs ?? [-0.5, -0.38, -0.28, -0.2, -0.14, -0.08, -0.03, 0, 0.05, 0.11, 0.2, 0.32, 0.5, 0.75];
  const mk = () => {
    const a = P.makeProfile({ id: 'fa' + seed, name: 'Alpha One', nation: 'CHN', style: styleA, level, hand });
    const b = P.makeProfile({ id: 'fb' + seed, name: 'Beta Two', nation: 'JPN', style: styleB, level, hand: 1 });
    return new M.MatchEngine(a, b, new A.AIController({ seed: seed * 3 + 1 }), new A.AIController({ seed: seed * 7 + 2 }), { format: { bestOf: 7, pointsPerGame: 11 }, seed });
  };
  // pass 1: when does the wanted stroke happen?
  let m = mk(), tc = null, k = 0;
  m.on(e => { if (tc === null && e.type === 'hit' && e.who === who && e.shot.stroke === stroke && (stroke === 'serve' ? (!o.serveStyle || m.athletes[who].serveStyle === o.serveStyle) : e.shot.wing === wing)) { if (k++ === nth) tc = m.time; } });
  while (tc === null && m.phase !== 'matchOver' && m.time < 900) m.update(1 / 240);
  if (tc === null) return 'not found';
  // pass 2: replay with bodies
  m = mk(); const cv = m.athletes.map(a => new T.CharacterView(a.profile, false));
  scene.add(cv[0].group, cv[1].group); cv[1 - who].group.visible = !!o.both;
  R.setSize(w, h); const n = offsets.length, cols = o.cols ?? Math.ceil(n / 2), rows = Math.ceil(n / cols) * 2;
  const tw = w / cols, th = h / rows;
  let i = 0; const cam = new THREE.PerspectiveCamera(26 / zoom, tw / th, 0.1, 50);
  while (i < n) {
    m.update(1 / 240);
    if (m.time > tc - 2.5) { for (const a of m.athletes) cv[a.idx].update(a, m, m.time); }
    while (i < n && m.time >= tc + offsets[i]) {
      const a = m.athletes[who], c = Math.floor(i % cols), r = Math.floor(i / cols) * 2;
      ball.position.set(m.ball.p.x, m.ball.p.y, m.ball.p.z); ball.visible = m.ballVisible;
      const cx = a.pos.x, cz = a.pos.z;
      for (let v = 0; v < 2; v++) {
        const x = c * tw, y = h - (r + v + 1) * th;
        R.setViewport(x, y, tw - 2, th - 2); R.setScissor(x, y, tw - 2, th - 2);
        if (v === 0) cam.position.set(cx + 0.9 * a.side, 1.5, cz - a.side * 4.6); else cam.position.set(cx + side * a.fhX * -4.6, 1.5, cz - a.side * 0.3);
        cam.lookAt(cx, 0.95, cz - a.side * 0.1);
        R.render(scene, cam);
      }
      i++;
    }
  }
  scene.remove(cv[0].group, cv[1].group); cv.forEach(c => c.dispose());
  return 'ok t=' + tc.toFixed(2);
}
export const hide = () => { if (R) R.domElement.style.display = 'none'; };
export const show = () => { if (R) R.domElement.style.display = ''; };
/** A person holding a direction key: legs from the front (top) and from the side (below). dir -1 left, 1 right; dz forward/back */
export async function run(o = {}) {
  const { dir = 1, dz = 0, from = 0.05, dt = 0.05, n = 16, w = innerWidth, h = innerHeight, hold = 9, speed = 1.35, keys = null } = o; // keys: [[time, dir, dz], ...] = a script of key presses
  const { T, M, A, P } = await load(); setup(); const H = await import('/src/engine/human.ts');
  const inp = H.newHumanInput(), me = P.makeProfile({ id: 'rr', name: 'R R', nation: 'CHN', style: 'looper', level: 60, hand: 1 });
  const m = new M.MatchEngine(me, P.makeProfile({ id: 'r2', name: 'S S', nation: 'CHN', style: 'looper', level: 60, hand: 1 }), new H.HumanController(inp), { update() {} }, { format: { bestOf: 5, pointsPerGame: 11 }, seed: 1, practice: true });
  const cv = new T.CharacterView(me, false); scene.add(cv.group); m.forceServeWait(); const a = m.athletes[0]; a.help = { reach: 0, floor: 0, noise: 1, speed };
  m.controllers[0] = { update(_m, x) { const t = m.time - t0, k = keys ? keys.filter(q => q[0] <= t).pop() ?? [0, 0, 0] : t > 0 && t < hold ? [0, dir, dz] : [0, 0, 0]; x.move.x = t > 0 ? k[1] : 0; x.move.z = t > 0 ? k[2] ?? 0 : 0; x.moveTarget = null; x.sprint = true; x.still = true; } };
  let t0 = 1e9; m.feedBall(1, { p: { x: 0, y: 40, z: -1 }, v: { x: 0, y: 0, z: 0 }, w: { x: 0, y: 0, z: 0 } }); a.pos.x = o.x0 ?? -dir * 1.2; a.pos.z = 2.3 - dz;
  for (let i = 0; i < 200; i++) { m.update(1 / 240); cv.update(a, m, m.time); } t0 = m.time;
  R.setSize(w, h); const cols = n / 2, rows = 4, tw = w / cols, th = h / rows, cam = new THREE.PerspectiveCamera(24, tw / th, 0.1, 50); ball.visible = false; let i = 0;
  while (i < n) { m.update(1 / 240); cv.update(a, m, m.time); if (m.time >= t0 + from + i * dt) { const c = i % cols, r = Math.floor(i / cols) * 2;
    for (let v = 0; v < 2; v++) { const x = c * tw, y = h - (r + v + 1) * th; R.setViewport(x, y, tw - 2, th - 2); R.setScissor(x, y, tw - 2, th - 2); if (v) cam.position.set(a.pos.x + 4.6, 1.2, a.pos.z); else cam.position.set(a.pos.x, 1.2, a.pos.z + 4.6); cam.lookAt(a.pos.x, 0.8, a.pos.z); R.render(scene, cam); } i++; } }
  scene.remove(cv.group); cv.dispose(); return 'ok';
}
/** The fist pump, seen from the match camera (top) and close to the face (below). */
export async function cheer(o = {}) {
  const { from = 0.1, dt = 0.16, n = 16, w = innerWidth, h = innerHeight, hand = 1, seed = 1, who = 0 } = o;
  const { T, M, A, P } = await load(); setup(); const mk = i => P.makeProfile({ id: 'ch' + seed + i, name: 'C H', nation: 'TUR', style: 'looper', level: 60, hand });
  const m = new M.MatchEngine(mk(0), mk(1), { update(_m, x) { x.still = true; } }, { update() {} }, { format: { bestOf: 5, pointsPerGame: 11 }, seed });
  const a = m.athletes[who], cv = new T.CharacterView(a.profile, false); scene.add(cv.group); m.forceServeWait?.();
  const step = () => { m.update(1 / 240); cv.update(a, m, m.time); };
  for (let i = 0; i < 480; i++) step();
  m.points.push({ idx: 0, winner: who, shots: [] }); m.phase = 'pointOver'; m.phaseT = 0; m.ballVisible = false; const ok = m.celebrate(who), t0 = m.time;
  R.setSize(w, h); const cols = n / 2, rows = 4, tw = w / cols, th = h / rows, cam = new THREE.PerspectiveCamera(30, tw / th, 0.05, 50); ball.visible = false; let i = 0;
  while (i < n) { step(); if (m.time >= t0 + from + i * dt) { const c = i % cols, r = Math.floor(i / cols) * 2, H = cv.motion.pose.head, F = cv.motion.pose.headFwd, sd = a.side;
    for (let v = 0; v < 2; v++) { const x = c * tw, y = h - (r + v + 1) * th; R.setViewport(x, y, tw - 2, th - 2); R.setScissor(x, y, tw - 2, th - 2);
      if (v) { cam.position.set(H.x + F.x * 0.95 + 0.15, H.y + 0.02, H.z + F.z * 0.95); cam.lookAt(H.x, H.y, H.z); } else { cam.position.set(a.pos.x + 1.4, 1.6, a.pos.z + 3.6); cam.lookAt(a.pos.x, 1.0, a.pos.z); }
      R.render(scene, cam); } i++; } }
  scene.remove(cv.group); cv.dispose(); return ok;
}
