// Shared by fit.mjs and ../beat/level.mjs: finds the velocity and spin of a shot with the game's own ball physics.
import { createServer } from 'vite';
export const srv = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
export const { solveShot } = await srv.ssrLoadModule('/src/engine/stroke.ts');
export const { stepBall, TABLE, NET, SURFACE_Y, spinComponents, PHYS, predict } = await srv.ssrLoadModule('/src/engine/physics.ts');
export const V = a => ({ x: a[0], y: a[1], z: a[2] }), R3 = v => Math.round(v * 1000) / 1000;

/** ball positions at the given times, plus what the flight touched */
export function fly(p, u, times) {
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
export function solve(A, g) { // Gauss with pivoting
  const n = g.length, M = A.map((r, i) => [...r, g[i]]);
  for (let i = 0; i < n; i++) { let q = i; for (let j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[q][i])) q = j; [M[i], M[q]] = [M[q], M[i]]; for (let j = i + 1; j < n; j++) { const f = M[j][i] / M[i][i]; for (let k = i; k <= n; k++) M[j][k] -= f * M[i][k]; } }
  const x = Array(n).fill(0); for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let k = i + 1; k < n; k++) s -= M[i][k] * x[k]; x[i] = s / M[i][i]; } return x;
}
/** least squares: velocity and spin that follow the measured points, bounce where a legal ball bounces and end at the next contact */
export function fit(p0, times, pts, goal, dir, serve, starts, spin) {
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

