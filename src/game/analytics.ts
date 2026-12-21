// Match analytics: everything the post-match dashboard and the AI coach need, computed
// from the engine's point log. Pure functions (unit-tested).

import { PointRecord, ShotRecord, PointReason } from '../engine/match';
import { PlayerIdx } from '../engine/rules';
import { StrokeType, ServeSpin, ServeLength, STROKE_LABEL, SERVE_SPIN_LABEL, SERVE_LENGTH_LABEL } from '../engine/types';
import { TABLE } from '../engine/physics';

export interface StrokeStat { stroke: StrokeType; n: number; inN: number; net: number; out: number; winners: number; quality: number; speed: number; spin: number }
export interface ServeStat { key: string; spin: ServeSpin; length: ServeLength; n: number; won: number; aces: number; faults: number }
export interface Landing { x: number; z: number; stroke: StrokeType; won?: boolean }

export interface MatchStats {
  me: PlayerIdx;
  points: number; won: number;
  serveN: number; serveWon: number; recvN: number; recvWon: number;
  winners: number; unforced: number; forced: number; oppUnforced: number; oppWinners: number;
  aces: number; serveFaults: number;
  avgRally: number; longest: number;
  rallyHist: { len: string; won: number; lost: number }[];
  strokes: StrokeStat[];
  serves: ServeStat[];
  receive: { key: string; n: number; won: number }[];
  myLandings: Landing[]; oppLandings: Landing[];
  readErrors: { inTop: number; perceived: number; err: number; result: ShotRecord['result'] }[];
  meanAbsReadErr: number;
  phases: { rising: number; peak: number; falling: number };
  pressure: { n: number; won: number }; calm: { n: number; won: number };
  reasons: Record<PointReason, number>;
  lostBy: Record<string, number>;
  wingErrors: { fh: number; bh: number; fhN: number; bhN: number };
  netVsLongVsBack: { net: number; long: number; vsBack: number; vsTop: number; netVsBack: number; longVsTop: number };
}

/** rad/s -> revolutions per minute */
export const RPM = 60 / (2 * Math.PI);

const isFinisher = (r: PointReason) => r === 'unreturned' || r === 'ace' || r === 'whiff';

export function computeStats(points: PointRecord[], me: PlayerIdx): MatchStats {
  const opp = (1 - me) as PlayerIdx;
  const s: MatchStats = {
    me, points: points.length, won: 0, serveN: 0, serveWon: 0, recvN: 0, recvWon: 0, winners: 0, unforced: 0, forced: 0, oppUnforced: 0, oppWinners: 0,
    aces: 0, serveFaults: 0, avgRally: 0, longest: 0, rallyHist: [], strokes: [], serves: [], receive: [], myLandings: [], oppLandings: [],
    readErrors: [], meanAbsReadErr: 0, phases: { rising: 0, peak: 0, falling: 0 }, pressure: { n: 0, won: 0 }, calm: { n: 0, won: 0 },
    reasons: { ace: 0, unreturned: 0, whiff: 0, net: 0, long: 0, wide: 0, ownSide: 0, serveFault: 0, tossFault: 0 }, lostBy: {},
    wingErrors: { fh: 0, bh: 0, fhN: 0, bhN: 0 }, netVsLongVsBack: { net: 0, long: 0, vsBack: 0, vsTop: 0, netVsBack: 0, longVsTop: 0 },
  };
  const strokeMap = new Map<StrokeType, StrokeStat>();
  const serveMap = new Map<string, ServeStat>();
  const recvMap = new Map<string, { key: string; n: number; won: number }>();
  const hist = [0, 0, 0, 0, 0].map(() => ({ won: 0, lost: 0 }));
  let rallySum = 0;

  for (const p of points) {
    const iWon = p.winner === me;
    if (iWon) s.won++;
    s.reasons[p.reason]++;
    if (p.server === me) { s.serveN++; if (iWon) s.serveWon++; } else { s.recvN++; if (iWon) s.recvWon++; }
    const len = p.shots.length;
    rallySum += len; s.longest = Math.max(s.longest, len);
    const bucket = len <= 1 ? 0 : len <= 3 ? 1 : len <= 5 ? 2 : len <= 8 ? 3 : 4;
    if (iWon) hist[bucket].won++; else hist[bucket].lost++;
    if (p.pressure >= 0.6) { s.pressure.n++; if (iWon) s.pressure.won++; } else { s.calm.n++; if (iWon) s.calm.won++; }

    // winners and errors
    const last = p.shots[p.shots.length - 1];
    if (isFinisher(p.reason) && last) {
      if (last.who === me) { s.winners++; if (p.reason === 'ace') s.aces++; } else s.oppWinners++;
    }
    if (p.errorBy === me) { if (p.unforced) s.unforced++; else s.forced++; if (p.reason === 'serveFault' || p.reason === 'tossFault') s.serveFaults++; }
    if (p.errorBy === opp && p.unforced) s.oppUnforced++;
    if (!iWon) {
      const k = p.errorBy === me ? `Your ${p.unforced ? 'unforced' : 'forced'} error (${p.reason})` : `Opponent winner (${p.reason})`;
      s.lostBy[k] = (s.lostBy[k] ?? 0) + 1;
    }

    // serve / receive breakdown
    const sv = p.shots[0];
    if (sv && sv.stroke === 'serve' && sv.serve) {
      const key = `${sv.serve.spin}/${sv.serve.length}`;
      if (sv.who === me) {
        let e = serveMap.get(key);
        if (!e) { e = { key, spin: sv.serve.spin, length: sv.serve.length, n: 0, won: 0, aces: 0, faults: 0 }; serveMap.set(key, e); }
        e.n++; if (iWon) e.won++; if (p.reason === 'ace') e.aces++; if (p.reason === 'serveFault' && p.errorBy === me) e.faults++;
      } else {
        let e = recvMap.get(key);
        if (!e) { e = { key, n: 0, won: 0 }; recvMap.set(key, e); }
        e.n++; if (iWon) e.won++;
      }
    }

    for (const sh of p.shots) {
      if (sh.land) (sh.who === me ? s.myLandings : s.oppLandings).push({ x: sh.land.x, z: sh.land.z, stroke: sh.stroke, won: iWon });
      if (sh.who !== me || sh.stroke === 'serve') continue;
      let st = strokeMap.get(sh.stroke);
      if (!st) { st = { stroke: sh.stroke, n: 0, inN: 0, net: 0, out: 0, winners: 0, quality: 0, speed: 0, spin: 0 }; strokeMap.set(sh.stroke, st); }
      st.n++; st.quality += sh.quality; st.speed += sh.speed; st.spin += Math.abs(sh.top);
      if (sh.result === 'in') st.inN++;
      if (sh.result === 'net') st.net++;
      if (sh.result === 'out' || sh.result === 'ownSide') st.out++;
      if (sh === last && isFinisher(p.reason)) st.winners++;
      s.phases[sh.phase]++;
      s.readErrors.push({ inTop: sh.inTop, perceived: sh.perceivedTop, err: sh.perceivedTop - sh.inTop, result: sh.result });
      const isErr = sh.result === 'net' || sh.result === 'out' || sh.result === 'ownSide';
      if (sh.wing === 'fh') { s.wingErrors.fhN++; if (isErr) s.wingErrors.fh++; } else { s.wingErrors.bhN++; if (isErr) s.wingErrors.bh++; }
      const nv = s.netVsLongVsBack;
      if (sh.inTop < -80) nv.vsBack++;
      if (sh.inTop > 80) nv.vsTop++;
      if (sh.result === 'net') { nv.net++; if (sh.inTop < -80) nv.netVsBack++; }
      if (sh.result === 'out') { nv.long++; if (sh.inTop > 80) nv.longVsTop++; }
    }
  }
  s.avgRally = points.length ? rallySum / points.length : 0;
  const labels = ['1 (serve)', '2-3', '4-5', '6-8', '9+'];
  s.rallyHist = hist.map((h, i) => ({ len: labels[i], ...h }));
  s.strokes = [...strokeMap.values()].map(st => ({ ...st, quality: st.quality / st.n, speed: st.speed / st.n, spin: st.spin / st.n })).sort((a, b) => b.n - a.n);
  s.serves = [...serveMap.values()].sort((a, b) => b.n - a.n);
  s.receive = [...recvMap.values()].sort((a, b) => b.n - a.n);
  s.meanAbsReadErr = s.readErrors.length ? s.readErrors.reduce((a, r) => a + Math.abs(r.err), 0) / s.readErrors.length : 0;
  return s;
}

/** Probability that p1 > p2 given Beta(1+w1, 1+l1) and Beta(1+w2, 1+l2) posteriors (normal approximation). */
export function probGreater(w1: number, n1: number, w2: number, n2: number): number {
  const a1 = 1 + w1, b1 = 1 + n1 - w1, a2 = 1 + w2, b2 = 1 + n2 - w2;
  const m1 = a1 / (a1 + b1), m2 = a2 / (a2 + b2);
  const v1 = (a1 * b1) / ((a1 + b1) ** 2 * (a1 + b1 + 1)), v2 = (a2 * b2) / ((a2 + b2) ** 2 * (a2 + b2 + 1));
  const z = (m1 - m2) / Math.sqrt(v1 + v2);
  return normCdf(z);
}

export function normCdf(z: number): number {
  // Abramowitz-Stegun 7.1.26
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return z >= 0 ? 0.5 * (1 + y) : 0.5 * (1 - y);
}

/** Wilson score interval for a binomial proportion. */
export function wilson(k: number, n: number, z = 1.96): [number, number] {
  if (n === 0) return [0, 1];
  const p = k / n, d = 1 + z * z / n;
  const c = (p + z * z / (2 * n)) / d, w = (z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))) / d;
  return [Math.max(0, c - w), Math.min(1, c + w)];
}

export const serveLabel = (key: string) => {
  const [spin, length] = key.split('/') as [ServeSpin, ServeLength];
  return `${SERVE_LENGTH_LABEL[length] ?? length} ${SERVE_SPIN_LABEL[spin] ?? spin}`.replace(' (float)', '');
};

export interface Insight { kind: 'strength' | 'weakness' | 'tip' | 'stat'; title: string; text: string; weight: number }

/** The AI coach: rule-based insights with the numbers behind them, ranked by evidence. */
export function coachInsights(s: MatchStats): Insight[] {
  const out: Insight[] = [];
  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

  // serve vs receive edge (Bayesian)
  if (s.serveN >= 6 && s.recvN >= 6) {
    const pg = probGreater(s.serveWon, s.serveN, s.recvWon, s.recvN);
    out.push({ kind: 'stat', title: 'Serve advantage', weight: 0.5,
      text: `You won ${pct(s.serveWon, s.serveN)}% on serve vs ${pct(s.recvWon, s.recvN)}% on receive. Posterior probability that your serve points are genuinely stronger: ${Math.round(pg * 100)}%.` });
  }
  // receive weakness by serve type
  const recvBad = s.receive.filter(r => r.n >= 3).sort((a, b) => a.won / a.n - b.won / b.n)[0];
  if (recvBad && recvBad.won / recvBad.n < 0.4) {
    const [spin, len] = recvBad.key.split('/');
    const tip = len === 'short'
      ? (spin.includes('back') || spin === 'back' ? 'Short backspin: push it long and low to the corners, or open the racket and flick when the ball is at its peak.' : 'Short no-spin/top: the ball floats; push it short with a closed racket or attack with a flick.')
      : (spin.includes('top') || spin === 'top' ? 'Long topspin serve: step back half a step and counter-loop; block with a closed racket.' : 'Long backspin serve: open-face loop with lots of lift — or a long push to the backhand.');
    out.push({ kind: 'weakness', title: `Receiving ${serveLabel(recvBad.key)}`, weight: 1 - recvBad.won / recvBad.n + recvBad.n / 20,
      text: `You won only ${recvBad.won} of ${recvBad.n} points (${pct(recvBad.won, recvBad.n)}%) against this serve. ${tip}` });
  }
  // best serve
  const bestServe = s.serves.filter(v => v.n >= 3).sort((a, b) => b.won / b.n - a.won / a.n)[0];
  if (bestServe && bestServe.won / bestServe.n > 0.6) {
    out.push({ kind: 'strength', title: `Weapon: ${serveLabel(bestServe.key)}`, weight: bestServe.won / bestServe.n,
      text: `${bestServe.won}/${bestServe.n} points won (${pct(bestServe.won, bestServe.n)}%), ${bestServe.aces} direct. Use it at 9-9 and on game points.` });
  }
  const worstServe = s.serves.filter(v => v.n >= 3).sort((a, b) => a.won / a.n - b.won / b.n)[0];
  if (worstServe && worstServe !== bestServe && worstServe.won / worstServe.n < 0.35) {
    out.push({ kind: 'weakness', title: `${serveLabel(worstServe.key)} is being punished`, weight: 0.7,
      text: `Only ${worstServe.won}/${worstServe.n} won. Opponents attack it — vary length and spin, or keep it short and low.` });
  }
  // net vs long errors relative to incoming spin -> racket angle advice
  const nv = s.netVsLongVsBack;
  if (nv.netVsBack >= 2 && nv.netVsBack >= nv.vsBack * 0.25) {
    out.push({ kind: 'tip', title: 'Backspin is pulling you into the net', weight: 0.9,
      text: `${nv.netVsBack} of your ${nv.vsBack} shots against backspin finished in the net. Backspin makes the ball drop off your racket: open the face (mouse wheel up) and lift more, especially on loops.` });
  }
  if (nv.longVsTop >= 2 && nv.longVsTop >= nv.vsTop * 0.2) {
    out.push({ kind: 'tip', title: 'Topspin is kicking your returns long', weight: 0.85,
      text: `${nv.longVsTop} of ${nv.vsTop} replies to topspin went long. Close the racket (wheel down) and play through the ball, not up.` });
  }
  // wings
  const fhE = s.wingErrors.fhN ? s.wingErrors.fh / s.wingErrors.fhN : 0, bhE = s.wingErrors.bhN ? s.wingErrors.bh / s.wingErrors.bhN : 0;
  if (s.wingErrors.fhN >= 5 && s.wingErrors.bhN >= 5 && Math.abs(fhE - bhE) > 0.12) {
    const weak = fhE > bhE ? 'forehand' : 'backhand';
    out.push({ kind: 'weakness', title: `Error rate on the ${weak}`, weight: Math.abs(fhE - bhE) * 2,
      text: `Forehand errors ${Math.round(fhE * 100)}% vs backhand ${Math.round(bhE * 100)}%. Expect opponents (and your rival's learning AI) to target your ${weak}.` });
  }
  // timing
  const tot = s.phases.rising + s.phases.peak + s.phases.falling;
  if (tot >= 8) {
    const fall = s.phases.falling / tot;
    if (fall > 0.45) out.push({ kind: 'tip', title: 'You are late', weight: fall,
      text: `${Math.round(fall * 100)}% of your contacts were on the falling ball. Falling-ball contact gives the opponent time; move in and take it at the top of the bounce.` });
    else if (s.phases.peak / tot > 0.45) out.push({ kind: 'strength', title: 'Great timing', weight: 0.5, text: `${Math.round((s.phases.peak / tot) * 100)}% of contacts at the top of the bounce — the highest-percentage moment to attack.` });
  }
  // rally length
  const short = s.rallyHist.slice(0, 2).reduce((a, h) => ({ w: a.w + h.won, n: a.n + h.won + h.lost }), { w: 0, n: 0 });
  const long = s.rallyHist.slice(3).reduce((a, h) => ({ w: a.w + h.won, n: a.n + h.won + h.lost }), { w: 0, n: 0 });
  if (short.n >= 5 && long.n >= 4) {
    const d = short.w / short.n - long.w / long.n;
    if (Math.abs(d) > 0.15) out.push({ kind: 'stat', title: d > 0 ? 'Win it early' : 'You grind them down', weight: Math.abs(d),
      text: `Points of 1-3 shots: ${pct(short.w, short.n)}% won. Rallies of 6+: ${pct(long.w, long.n)}%. ${d > 0 ? 'Serve-and-attack patterns suit you; avoid long exchanges.' : 'Extend rallies: consistency is your edge.'}` });
  }
  // pressure
  if (s.pressure.n >= 4 && s.calm.n >= 6) {
    const pp = s.pressure.won / s.pressure.n, cp = s.calm.won / s.calm.n;
    if (Math.abs(pp - cp) > 0.12) out.push({ kind: pp > cp ? 'strength' : 'weakness', title: pp > cp ? 'Clutch' : 'Pressure leaks points', weight: Math.abs(pp - cp),
      text: `${pct(s.pressure.won, s.pressure.n)}% won on pressure points (game/match points, deuce) vs ${pct(s.calm.won, s.calm.n)}% otherwise.` });
  }
  // unforced errors
  if (s.unforced >= 4) out.push({ kind: 'weakness', title: 'Unforced errors', weight: s.unforced / Math.max(1, s.points - s.won),
    text: `${s.unforced} unforced errors gave away ${pct(s.unforced, Math.max(1, s.points - s.won))}% of the points you lost. Aim 15 cm inside the lines — a safety margin costs little.` });
  // spin read
  if (s.readErrors.length >= 6) out.push({ kind: 'stat', title: 'Spin reading', weight: 0.4,
    text: `Mean absolute spin-read error: ${Math.round(s.meanAbsReadErr * RPM)} rpm across ${s.readErrors.length} shots.` });
  // strokes
  const loop = s.strokes.find(x => x.stroke === 'loop');
  if (loop && loop.n >= 5) out.push({ kind: loop.inN / loop.n > 0.7 ? 'strength' : 'tip', title: `${STROKE_LABEL.loop} consistency ${pct(loop.inN, loop.n)}%`, weight: 0.45,
    text: `${loop.n} loops, average ${Math.round(loop.spin * RPM)} rpm and ${loop.speed.toFixed(1)} m/s. 95% interval for your make-rate: ${wilson(loop.inN, loop.n).map(v => Math.round(v * 100) + '%').join('–')}.` });
  return out.sort((a, b) => b.weight - a.weight);
}

/** Heat map grid over one half of the table. side: +1 near, -1 far. */
export function landingGrid(lands: Landing[], side: 1 | -1, nx = 6, nz = 5): number[][] {
  const g = Array.from({ length: nz }, () => Array(nx).fill(0));
  for (const l of lands) {
    if (l.z * side <= 0) continue;
    const ix = Math.min(nx - 1, Math.max(0, Math.floor(((l.x + TABLE.halfW) / TABLE.W) * nx)));
    const iz = Math.min(nz - 1, Math.max(0, Math.floor((Math.abs(l.z) / TABLE.halfL) * nz)));
    g[iz][ix]++;
  }
  return g;
}
