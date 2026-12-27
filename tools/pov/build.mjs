// Step 2 of 2: re-creates every shot with the game's own ball physics and writes the rally file the game reads.
//   node tools/pov/build.mjs raw.json src/pov/data/rallies.json
import { createServer } from 'vite'; import fs from 'fs';
const [, , IN, OUT] = process.argv, srv = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const { solveShot } = await srv.ssrLoadModule('/src/engine/stroke.ts');
const { stepBall, TABLE, NET, SURFACE_Y, spinComponents, PHYS } = await srv.ssrLoadModule('/src/engine/physics.ts');
const V = a => ({ x: a[0], y: a[1], z: a[2] }), R3 = v => Math.round(v * 1000) / 1000;

/** ball positions at the given times, plus what the flight touched */
function fly(p, u, times) {
  const b = { p: V(p), v: V(u), w: V(u.slice(3)) }, at = [], ev = []; let t = 0, net = 9, k = 0;
  const end = times[times.length - 1];
  while (k < times.length) {
    const p0 = { ...b.p }; const e = stepBall(b, PHYS.dt, { noNet: true }); t += PHYS.dt;
    if (p0.z * b.p.z <= 0 && p0.z !== b.p.z) { const f = p0.z / (p0.z - b.p.z); net = p0.y + (b.p.y - p0.y) * f - NET.top; }
    if (e?.kind === 'table') ev.push({ t, side: e.side, x: e.x, z: e.z });
    while (k < times.length && t >= times[k] - 1e-9) { const f = 1 - (t - times[k]) / PHYS.dt; at.push([p0.x + (b.p.x - p0.x) * f, p0.y + (b.p.y - p0.y) * f, p0.z + (b.p.z - p0.z) * f]); k++; }
    if (t > end + 1) break;
  }
  return { at, ev, net, b };
}
function solve(A, g) { // Gauss with pivoting
  const n = g.length, M = A.map((r, i) => [...r, g[i]]);
  for (let i = 0; i < n; i++) { let q = i; for (let j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[q][i])) q = j; [M[i], M[q]] = [M[q], M[i]]; for (let j = i + 1; j < n; j++) { const f = M[j][i] / M[i][i]; for (let k = i; k <= n; k++) M[j][k] -= f * M[i][k]; } }
  const x = Array(n).fill(0); for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let k = i + 1; k < n; k++) s -= M[i][k] * x[k]; x[i] = s / M[i][i]; } return x;
}
/** least squares: velocity and spin that follow the measured points, bounce where a legal ball bounces and end at the next contact */
function fit(p0, times, pts, goal, dir, serve, starts, spin) {
  const res = u => {
    const f = fly(p0, u, times), r = [];
    f.at.forEach((q, i) => { if (pts[i]) for (let c = 0; c < 3; c++) r.push((q[c] - pts[i][c]) / 0.07); else r.push(0, 0, 0); });
    const e = f.at[f.at.length - 1]; for (let c = 0; c < 3; c++) r.push(goal ? (e[c] - goal[c]) / 0.02 : 0);
    const n = Math.hypot(u[0], u[2]) || 1, top = (u[3] * u[2] - u[5] * u[0]) / n, gyro = (u[3] * u[0] + u[5] * u[2]) / n; // the measured spin leads
    r.push((top - spin[0]) / 50, (u[4] - spin[1]) / 60, gyro / 120);
    r.push(goal || f.net < 0.02 ? Math.max(0, 0.025 - f.net) / 0.008 : 0);
    if (goal) { // one bounce on the other side (a serve: own side first)
      const want = serve ? [-dir, dir] : [dir]; let bad = 0;
      want.forEach((s, i) => { const v = f.ev[i]; bad += !v ? 3 : v.side !== s ? 3 : 0; }); bad += Math.max(0, f.ev.length - want.length) * 3; r.push(bad * 8);
      const L = f.ev[want.length - 1]; r.push(L ? (Math.max(0, Math.abs(L.x) - TABLE.halfW + 0.03) + Math.max(0, Math.abs(L.z) - TABLE.halfL + 0.03)) / 0.008 : 0); // clear of the edge, where a ball skids off
    } else r.push(0, 0);
    return r;
  }, cost = r => r.reduce((s, x) => s + x * x, 0);
  let best = null;
  for (const s of starts) {
    let u = [...s], r = res(u), c = cost(r), lam = 0.01;
    for (let it = 0; it < 60; it++) {
      const J = u.map((_, i) => { const h = i < 3 ? 0.01 : 2, q = [...u]; q[i] += h; const a = res(q); return a.map((x, k) => (x - r[k]) / h); });
      const A = J.map((a, i) => J.map((b, j) => a.reduce((t, x, k) => t + x * b[k], 0) * (i === j ? 1 + lam : 1) + (i === j ? 1e-9 : 0))), g = J.map(a => -a.reduce((t, x, k) => t + x * r[k], 0));
      const d = solve(A, g), q = u.map((x, i) => x + d[i]), rq = res(q), cq = cost(rq);
      if (cq < c) { const gain = c - cq; u = q; r = rq; c = cq; lam = Math.max(1e-6, lam * 0.4); if (gain < 1e-4 * c) break; } else if ((lam *= 4) > 1e6) break;
    }
    if (!best || c < best.c) best = { u, c };
  }
  return best;
}

const out = [];
for (const q of JSON.parse(fs.readFileSync(IN))) {
  const shots = []; let p = q.ball[q.hits[0]]; const log = [];
  for (let i = 0; i + 1 < q.hits.length; i++) {
    const a = q.hits[i], e = q.hits[i + 1], last = i + 2 === q.hits.length, dir = q.ball[a][2] > 0 ? -1 : 1;
    const times = [], pts = []; for (let k = a + 1; k <= e; k++) { times.push((k - a) / q.fps); pts.push(k < e && q.ball[k][0] !== null ? q.ball[k] : null); }
    const A = q.ball[e - 1], B = q.ball[e], goal = last ? null : B.map((v, c) => A[c] === null ? v : (A[c] + v) / 2);
    const [, v0, w0] = q.init[i], hx = v0[0], hz = v0[2], n = Math.hypot(hx, hz) || 1, T = times[times.length - 1], g = goal ?? pts.filter(Boolean).pop();
    const guess = [(g[0] - p[0]) / T * 1.15, 1.5, (g[2] - p[2]) / T * 1.2], top0 = q.spin[i][0] * 2 * Math.PI, up0 = q.spin[i][1] * 2 * Math.PI, spin = s => [hz / n * s, up0, -hx / n * s];
    const starts = [[...v0, ...w0.map(x => x * 0.5)], ...[0.6, 1, 1.4].flatMap(s => [[...v0, ...spin(s * top0)], [...guess, ...spin(s * top0)]])];
    // legal flights that bounce somewhere on the way to the next contact
    if (i > 0 && goal) for (const z of [0.6, 0.85, 1.05, 1.25]) for (const f of [0.5, 0.65, 0.8]) for (const sp of [1, 1.25]) { const x = p[0] + (goal[0] - p[0]) * f; if (Math.abs(x) > 0.74) continue; const L = solveShot(V(p), { x, z: dir * z }, Math.hypot(hx, hz) * sp, top0, -up0, 'rally', -dir); if (L.ok) starts.push([L.v.x, L.v.y, L.v.z, ...spin(top0)]); }
    if (i === 0) for (const vy of [-2, -0.8, 0.3]) for (const sp of [4, 6, 8]) starts.push([hx / n * sp, vy, hz / n * sp, ...spin(-120)]);
    const { u } = fit(p, times, pts, goal, dir, i === 0, starts, [top0, up0]), f = fly(p, u, times);
    const err = Math.sqrt(f.at.reduce((s, x, k) => s + (pts[k] ? (x[0] - pts[k][0]) ** 2 + (x[1] - pts[k][1]) ** 2 + (x[2] - pts[k][2]) ** 2 : 0), 0) / pts.filter(Boolean).length);
    // where it comes down when nobody touches it
    const free = fly(p, u, [T + 1.2]), land = free.ev[i === 0 ? 1 : 0], c = spinComponents(V(u.slice(3)), V(u));
    shots.push({ t: R3((a - q.hits[0]) / q.fps), who: dir < 0 ? 1 : 0, T: R3(T), p: p.map(R3), v: u.slice(0, 3).map(R3), w: u.slice(3).map(x => Math.round(x * 10) / 10), land: land && land.side === dir ? [R3(land.x), R3(land.z)] : null, top: Math.round(top0), side: Math.round(-up0) });
    log.push(`${dir < 0 ? 'near' : 'far '} ${Math.hypot(...u.slice(0, 3)).toFixed(1)}m/s top${c.top.toFixed(0)} side${c.side.toFixed(0)} net+${(f.net * 100).toFixed(0)}cm bounces[${f.ev.map(v => v.side).join()}] ${land ? 'lands ' + land.x.toFixed(2) + ',' + land.z.toFixed(2) : 'no landing'} err ${(err * 100).toFixed(0)}cm goal ${goal ? (Math.hypot(...f.at.at(-1).map((v, k) => v - goal[k])) * 100).toFixed(1) : '-'}cm`);
    p = f.at.at(-1);
  }
  console.log(`# ${q.id} hands ${q.hand}`); log.forEach(l => console.log('  ' + l));
  const from = q.hits[0], bodies = q.bodies.map(b => b.slice(from).map(fr => fr.flat().map(v => Math.round(v * 1000))));
  out.push({ id: q.id, start: q.start, fps: q.fps, hand: q.hand, shots, frames: bodies[0].length, bodies: bodies.map(b => Buffer.from(Int16Array.from(b.flat()).buffer).toString('base64')) });
}
fs.mkdirSync(OUT.replace(/[^/\\]*$/, ''), { recursive: true }); fs.writeFileSync(OUT, JSON.stringify(out)); console.log('written', (fs.statSync(OUT).size / 1024).toFixed(0), 'KB'); await srv.close();
