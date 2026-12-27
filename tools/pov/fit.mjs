// Step 2: re-creates every shot with the game's own ball physics.  node tools/pov/fit.mjs raw.json fits.json [part/parts]
import fs from 'fs'; import { V, R3, fly, fit, solveShot, spinComponents, srv } from './lib.mjs';
const [, , IN, OUT] = process.argv;
const out = [], all = JSON.parse(fs.readFileSync(IN)), [n0, n1] = (process.argv[4] ?? '0/1').split('/').map(Number);
for (const q of all.filter((_, i) => i % n1 === n0)) {
  const shots = []; let p = q.ball[q.hits[0]], worst = 0, sum = 0, gap = 0;
  try { for (let i = 0; i + 1 < q.hits.length; i++) {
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
    shots.push({ t: R3((a - q.hits[0]) / q.fps), who: dir < 0 ? 1 : 0, T: R3(T), p: p.map(R3), v: u.slice(0, 3).map(R3), w: u.slice(3).map(x => Math.round(x * 10) / 10), land: land && land.side === dir ? [R3(land.x), R3(land.z)] : null, top: Math.round(top0), side: Math.round(-up0), e: R3(err), ok: !!(!goal || (land && land.side === dir)) });
    worst = Math.max(worst, err); sum += err; if (goal) gap = Math.max(gap, Math.hypot(...f.at.at(-1).map((v, k) => v - goal[k])));
    if (goal && !(land && land.side === dir)) worst = 9; // a rally ball that never bounced: not usable
    p = f.at.at(-1);
  } } catch { continue; }
  out.push({ clip: q.clip, id: q.id, start: q.start, fps: q.fps, hand: q.hand, hits: q.hits, shots, worst: R3(worst), mean: R3(sum / shots.length), gap: R3(gap) });
}
fs.writeFileSync(OUT, JSON.stringify(out)); console.log(out.length, 'rallies fitted'); await srv.close(); process.exit(0);
