// Dev tool: films a real rally. const P = await import('/tests/browser/pov.js'); await P.film({ rally: 0, seat: 1 })
import * as THREE from '/node_modules/.vite/deps/three.js';
let R = null, scene = null;
export async function film(o = {}) {
  const { rally = 0, seat = 1, who = 1, k = null, offs = null, w = innerWidth, h = innerHeight, cols = 8 } = o;
  const [T, B, Y] = await Promise.all([import('/src/render/character.ts'), import('/src/pov/body.ts'), import('/src/pov/rally.ts')]);
  const raw = (await Y.loadRallies())[rally], r = new Y.Rally(raw, seat), P = await import('/src/engine/profiles.ts');
  if (!R) { R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); R.setScissorTest(true); R.domElement.style.cssText = 'position:fixed;left:0;top:0;z-index:99999'; document.body.appendChild(R.domElement);
    scene = new THREE.Scene(); scene.background = new THREE.Color('#8b98a5'); scene.add(new THREE.HemisphereLight('#fff', '#556', 2.2)); const d = new THREE.DirectionalLight('#fff', 2); d.position.set(3, 6, 4); scene.add(d);
    const t = new THREE.Mesh(new THREE.BoxGeometry(1.525, 0.03, 2.74), new THREE.MeshStandardMaterial({ color: '#1d4ed8', transparent: true, opacity: 0.45 })); t.position.y = 0.745; scene.add(t, new THREE.GridHelper(12, 24, '#555', '#777')); }
  const prof = P.makeProfile({ id: 'x' + rally, name: 'X X', nation: 'CHN', style: 'looper', level: 90, hand: r.hands[who], looks: { height: B.heightOf(r, who) } });
  const cv = new T.CharacterView(prof, false), body = new B.ProBody(r, who, cv.model.dims), ball = new THREE.Mesh(new THREE.SphereGeometry(0.025, 12, 10), new THREE.MeshBasicMaterial({ color: '#ff7a00' })); scene.add(cv.group, ball);
  const own = r.shots.filter(s => s.who === who), times = k === null ? Array.from({ length: cols * 2 }, (_, i) => i * r.end / (cols * 2)) : (offs ?? [-0.35, -0.25, -0.16, -0.08, -0.03, 0, 0.05, 0.12]).map(x => own[k].t + x);
  R.setSize(w, h); const rows = Math.ceil(times.length / cols) * 2, tw = w / cols, th = h / rows, cam = new THREE.PerspectiveCamera(28, tw / th, 0.05, 50);
  times.forEach((t, i) => {
    let q = r.shots.findIndex((s, j) => t >= s.t && (j === r.shots.length - 1 || t < r.shots[j + 1].t)); if (q < 0) q = 0; const b = Y.ballAt(r.shots[q], t - r.shots[q].t); ball.position.copy(b.p);
    body.update(t, b.p); cv.place(body.pose, body.blade); const c = i % cols, row = Math.floor(i / cols) * 2, g = body.ground, sd = who ? -1 : 1;
    for (let v = 0; v < 2; v++) { const x = c * tw, y = h - (row + v + 1) * th; R.setViewport(x, y, tw - 2, th - 2); R.setScissor(x, y, tw - 2, th - 2); if (v) cam.position.set(g.x + 4.2, 1.3, g.z); else cam.position.set(g.x, 1.4, g.z - sd * 4.2); cam.lookAt(g.x, 0.9, g.z); R.render(scene, cam); }
  });
  scene.remove(cv.group, ball); cv.dispose(); return { end: r.end, hands: r.hands, own: own.length, shifts: body.hits.map(x => +x.shift.length().toFixed(2)) };
}
export const hide = () => { if (R) R.domElement.style.display = 'none'; };
