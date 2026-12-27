// Dev tool: films the dancers of a level. const B = await import('/tests/browser/beatfilm.js'); await B.film({ id: 'fan-lin', who: 0, from: 1, dt: 0.06 })
import * as THREE from '/node_modules/.vite/deps/three.js';
let R = null, scene = null;
export async function film(o = {}) {
  const { id = 'fan-lin', who = 0, from = 1, dt = 0.06, n = 16, cols = 8, w = 1270, h = 760, views = 2 } = o;
  const [L, D, C, P] = await Promise.all(['/src/beat/level.ts', '/src/beat/dancer.ts', '/src/render/character.ts', '/src/engine/profiles.ts'].map(u => import(u)));
  const lv = await L.loadLevel(id), hand = lv.raw.hands[who];
  if (!R) { R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); R.setScissorTest(true); R.domElement.style.cssText = 'position:fixed;left:0;top:0;z-index:99999'; document.body.appendChild(R.domElement);
    scene = new THREE.Scene(); scene.background = new THREE.Color('#8b98a5'); scene.add(new THREE.HemisphereLight('#fff', '#556', 2.2)); const d = new THREE.DirectionalLight('#fff', 2); d.position.set(3, 6, 4); scene.add(d);
    const t = new THREE.Mesh(new THREE.BoxGeometry(1.525, 0.03, 2.74), new THREE.MeshStandardMaterial({ color: '#1d4ed8', transparent: true, opacity: 0.45 })); t.position.y = 0.745; scene.add(t, new THREE.GridHelper(12, 24, '#555', '#777')); }
  const cv = new C.CharacterView(P.makeProfile({ id: 'q' + who, name: 'X X', nation: 'CHN', style: 'looper', level: 90, hand }), false), dn = new D.Dancer(lv, who, cv.model.dims, hand), ball = new THREE.Mesh(new THREE.SphereGeometry(0.025, 12, 10), new THREE.MeshBasicMaterial({ color: '#ff7a00' })); scene.add(cv.group, ball);
  const { createHumanPose } = await import('/src/render/human.ts'), X = createHumanPose(), b = new THREE.Vector3(); R.setSize(w, h); const rows = Math.ceil(n / cols) * views, tw = w / cols, th = h / rows, cam = new THREE.PerspectiveCamera(28, tw / th, 0.05, 50), sg = who ? -1 : 1;
  for (let i = 0; i < n; i++) { const t = from + i * dt; lv.ball(lv.at(t), t, false, b); ball.position.copy(b); dn.eval(t, b, X); cv.place(X, dn.blade); const c = i % cols, row = Math.floor(i / cols) * views, g = dn.ground;
    for (let v = 0; v < views; v++) { const x = c * tw, y = h - (row + v + 1) * th; R.setViewport(x, y, tw - 2, th - 2); R.setScissor(x, y, tw - 2, th - 2); if (v) cam.position.set(g.x + 4.2, 1.2, g.z); else cam.position.set(g.x, 1.3, g.z + (o.front ? -4.2 : 4.2) * sg); cam.lookAt(g.x, 0.85, g.z); R.render(scene, cam); } }
  scene.remove(cv.group, ball); cv.dispose(); return dn.keys.slice(0, 40).map(k => +k.t.toFixed(2) + (k.fh ? 'F' : 'B') + (k.touch ? 't' : '') + ' ' + k.fix.length().toFixed(2)).join(' ');
}
/** portraits of the cast: every head from the front and at an angle, and each full figure in a stroke */
export async function cast(o = {}) {
  const { w = 1270, h = 760, id = 'malong-assar', t = 5.62, moods = ['calm', 'fierce', 'shout', 'smile', 'hurt', 'fierce', 'calm', 'shout'] } = o; await film({ id, n: 1 });
  const [A, L, D, H] = await Promise.all(['/src/beat/anime.ts', '/src/beat/level.ts', '/src/beat/dancer.ts', '/src/render/human.ts'].map(u => import(u))), lv = await L.loadLevel(id), all = Object.values(A.CAST), cam = new THREE.PerspectiveCamera(26, 1, 0.02, 50), X = H.createHumanPose(), b = new THREE.Vector3(); R.setSize(w, h); const tw = w / all.length, th = h / 3;
  all.forEach((c, i) => { const v = new A.AnimeView(c, 1, false), dn = new D.Dancer(lv, 0, v.dims, 1); scene.add(v.group); dn.eval(t, b.set(0, 1, -1), X); v.place(X, dn.blade, 0.016, moods[i % moods.length]); v.head.setMood(moods[i % moods.length]); const q = v.head.group;
    for (let r = 0; r < 3; r++) { const x = i * tw, y = h - (r + 1) * th; R.setViewport(x, y, tw - 2, th - 2); R.setScissor(x, y, tw - 2, th - 2); cam.aspect = tw / th; cam.updateProjectionMatrix(); const f = new THREE.Vector3(r === 1 ? 0.75 : 0.05, 0.02, 1).normalize().applyQuaternion(q.quaternion); if (r < 2) { cam.position.copy(q.position).addScaledVector(f, 1.25); cam.lookAt(q.position); } else { cam.position.set(dn.ground.x + 1.6, 1.3, dn.ground.z - 5.4); cam.lookAt(dn.ground.x, 0.9, dn.ground.z); } R.render(scene, cam); }
    scene.remove(v.group); v.dispose(); }); return all.length;
}
