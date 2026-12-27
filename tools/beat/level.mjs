// Builds the levels of Rally Beat: one endless rally out of the real shots of a match, every hit on the beat.
//   node tools/beat/level.mjs fits.json strokes.json src/beat/data
import fs from 'fs'; import { V, R3, fly, fit, solveShot, predict, srv } from '../pov/lib.mjs';
const [, , FITS, STROKES, OUT] = process.argv, fits = JSON.parse(fs.readFileSync(FITS)), lib = JSON.parse(fs.readFileSync(STROKES));
const LEVELS = [
  { id: 'karlsson-jha', event: 'WTT Champions Macao 2022', round: 'Round of 32', a: 'Kristian Karlsson', b: 'Kanak Jha', bpm: 104, hits: 72, from: [['c8ZZ2i2_xmo', 0, 2000]] },
  { id: 'lebrun-gauzy', event: 'WTT Champions Frankfurt 2023', round: 'Day 2', a: 'Félix Lebrun', b: 'Simon Gauzy', bpm: 116, hits: 88, from: [['un2RCvjQbbA', 0, 2000]] },
  { id: 'malong-assar', event: 'WTT Champions Frankfurt 2023', round: 'Day 5', a: 'Ma Long', b: 'Omar Assar', bpm: 126, hits: 100, from: [['wLqZ4xf6bAw', 0, 3000]] },
  { id: 'lin-harimoto', event: 'WTT Champions Macao & Xinxiang 2023', round: 'two matches', a: 'Lin Shidong', b: 'Tomokazu Harimoto and Dang Qiu', bpm: 132, hits: 110, from: [['onQdUOYsAvk', 0, 3000], ['SocQiMtlvbk', 0, 3000]] },
  { id: 'moregardh-falck', event: 'WTT Champions Macao 2022', round: 'Day 4', a: 'Truls Möregårdh', b: 'Mattias Falck', bpm: 138, hits: 116, from: [['KPZErIKDnpI', 0, 3000]] },
  { id: 'fan-lin', event: 'WTT Champions Macao 2022', round: 'Semi-final', a: 'Fan Zhendong', b: 'Lin Yun-Ju', bpm: 148, hits: 128, from: [['53HEdbN2GuE', 0, 3000]] },
];
fs.mkdirSync(OUT, { recursive: true }); const index = [];
const rot = a => [-a[0], a[1], -a[2]], X = (a, r) => (r ? rot(a) : [...a]);
let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

for (const L of LEVELS) {
  const R = fits.filter(f => L.from.some(([id, a, b]) => f.id === id && f.start >= a && f.start <= b)).sort((x, y) => L.from.findIndex(q => q[0] === x.id) - L.from.findIndex(q => q[0] === y.id) || x.start - y.start);
  // clean runs of shots inside each rally
  const runs = [];
  for (const f of R) { let run = null; f.shots.forEach((s, i) => { const key = `${f.clip}#${i}`, good = s.ok && s.e < 0.25 && lib.strokes[key] && Math.abs(s.p[0]) < 1.9 && Math.abs(s.p[2]) < 3.6; const hit = { ...s, key, hand: f.hand, start: f.start, id: f.id }; if (!run) { if (good) run = [hit]; } else { run.push(hit); if (!good) { runs.push(run); run = null; } } }); if (run) runs.push(run); }
  const real = new Set(runs.flat().map(h => h.key)), Ts = runs.flatMap(r => r.slice(0, -1).filter(s => !/#0$/.test(s.key)).map(s => s.T)).sort((a, b) => a - b), beatT = Ts[Ts.length >> 1];
  const lefty = R[0].hand.includes(-1), HANDS = lefty ? [1, -1] : [1, 1]; // you are right-handed
  const turnFor = (r, who) => { // seat of the video that plays `who` now: 1 = near. Returns whether the rally must be turned round
    const seat = r[0].who, want = who === 0 ? 1 : 0, t = seat !== want; const near = t ? r[0].hand[0] : r[0].hand[1], far = t ? r[0].hand[1] : r[0].hand[0]; return near === HANDS[0] && far === HANDS[1] ? { t } : null; };
  // the song: first every rally in its real order, then the best ones come back like a chorus, seen from the other side when possible
  const hits = [], phrases = []; let who = 1, n = 0, pass = 0; const order = runs.filter(r => r.length >= 2);
  const add = (run, first) => {
    for (const s of first && /#0$/.test(run[0].key) ? [0] : /#0$/.test(run[0].key) ? [1, 2] : [0, 1]) {
      const r = run.slice(s); if (r.length < (pass ? 3 : 2)) continue; const q = turnFor(r, who); if (!q) continue;
      phrases.push({ hit: hits.length, start: r[0].start, id: r[0].id, n: r.length });
      r.forEach((h, i) => hits.push({ who: (who + i) % 2, p: X(h.p, q.t), v: X(h.v, q.t), w: X(h.w, q.t), T: h.T, top: h.top, key: h.key, land: h.land ? [h.land[0] * (q.t ? -1 : 1), h.land[1] * (q.t ? -1 : 1)] : null, link: i === r.length - 1, ph: phrases.length - 1 }));
      who = (who + r.length) % 2; return true;
    } return false; };
  if (!order.some((r, i) => /#0$/.test(r[0].key) && add(r, true) && order.splice(i, 1))) throw Error('no serve for ' + L.id);
  const all = [...runs.filter(r => r.length >= 2)], best = [...all].sort((a, b) => b.length - a.length).slice(0, 5);
  while (hits.length < L.hits && n < 400) { if (order.length) { const r = order.shift(); add(r, false); } else { pass++; const r = pass % 3 ? best[Math.floor(rnd() * best.length)] : all[Math.floor(rnd() * all.length)]; if (phrases.at(-1).start !== r[0].start) add(r, false); } n++; }
  while (hits.length > L.hits || hits.at(-1).who !== 0) hits.pop(); // the last hit is yours
  // link shots: from the last contact of a phrase to the first contact of the next one
  let worst = 0, links = 0, mended = 0;
  hits.forEach((h, i) => {
    const m = hits[i + 1], dir = h.who === 0 ? -1 : 1; if (!m) { const s = solveShot(V(h.p), { x: -0.62 * Math.sign(h.p[0] || 1), z: -1.2 }, 17, 300, 0, 'rally', 1); h.v = [s.v.x, s.v.y, s.v.z]; const d = Math.hypot(s.v.x, s.v.z); h.w = [300 * s.v.z / d, 0, -300 * s.v.x / d]; h.T = beatT * 2; h.top = 300; return; }
    // as the game will fly it, net and edges included
    const flown = (v, w, T) => { const q = predict({ p: V(h.p), v: V(v), w: V(w.map(x => Math.round(x))) }, T + 0.3, i === 0 ? 3 : 2).samples, e = q[Math.min(q.length - 1, Math.round(T * 240))].p; return Math.hypot(e.x - m.p[0], e.y - m.p[1], e.z - m.p[2]); }; if (!h.link && flown(h.v, h.w, h.T) < 0.08) return; if (!h.link) mended++;
    let b = null; const flat = Math.hypot(m.p[0] - h.p[0], m.p[2] - h.p[2]);
    for (const wide of [false, true]) { if (b?.land && b.e < 0.03) break;
      for (const T of h.link ? (wide ? [0.8, 1, 1.25, 1.5, 1.9, 2.3] : [0.9, 1.1, 1.35, 1.7]).map(k => k * Math.max(beatT, flat / 13)) : wide ? [h.T, h.T * 1.2, h.T * 1.45, h.T * 1.8] : [h.T]) for (const top0 of wide ? [320, 140, -40] : [220, 60]) {
        const st = []; for (const z of wide ? [0.35, 0.55, 0.75, 0.95, 1.15, 1.3] : [0.6, 0.85, 1.05, 1.25]) for (const f of wide ? [0.4, 0.6, 0.8] : [0.55, 0.75]) for (const q of wide ? [0.9, 1.2, 1.5] : [1.15]) { const x = Math.max(-0.7, Math.min(0.7, h.p[0] + (m.p[0] - h.p[0]) * f)); const s = solveShot(V(h.p), { x, z: dir * z }, flat / T * q, top0, 0, 'rally', -dir), d = Math.hypot(s.v.x, s.v.z); if (s.ok) st.push([s.v.x, s.v.y, s.v.z, top0 * s.v.z / d, 0, -top0 * s.v.x / d]); }
        if (!st.length) continue; const r = fit(h.p, [T], [null], m.p, dir, false, st.slice(0, 24), [top0, 0]), g = fly(h.p, r.u, [T]), e = Math.hypot(...g.at[0].map((v, k) => v - m.p[k])), ev = g.ev, legal = ev.length === 1 && ev[0].side === dir && Math.abs(ev[0].x) < 0.75 && g.net > 0.015;
        const c = e * 10 + (legal && flown(r.u.slice(0, 3), r.u.slice(3), T) < 0.1 ? 0 : 50) + Math.abs(T / beatT - 1.1) * 0.4; if (!b || c < b.c) b = { c, u: r.u, T, e, land: legal ? [ev[0].x, ev[0].z] : null, top: top0 };
      } }
    if (!b?.land) throw Error(`no legal link in ${L.id} after hit ${i}: ${h.key} ${h.p.map(R3)} -> ${m.key} ${m.p.map(R3)} link ${h.link} e ${b?.e}`);
    h.v = b.u.slice(0, 3); h.w = b.u.slice(3); h.T = b.T; h.land = b.land; h.top = b.top; if (h.link) links++; worst = Math.max(worst, b.e);
  });
  // on the beat: the real rhythm, rounded to half beats
  let beat = 0, off = 0; hits.forEach((h, i) => { h.b = beat; const want = h.T / beatT; let best = 1, bc = 1e9; for (const d of i === 0 ? [2] : [1, 1.5, 2]) { const c = Math.abs(d - want) + ((beat + d) % 1 ? 0.22 : 0); if (c < bc) { bc = c; best = d; } } beat += best; if (beat % 1) off++; });
  const keys = [...new Set(hits.map(h => h.key))], buf = new Int8Array(keys.length * 23 * 60); keys.forEach((k, i) => buf.set(lib.strokes[k].d, i * 1380));
  const out = { id: L.id, event: L.event, round: L.round, a: L.a, b: L.b, bpm: L.bpm, real: real.size, tempo: Math.round(60 / beatT), hands: HANDS, len: lib.len,
    phrases: phrases.filter(p => p.hit < hits.length), strokes: Buffer.from(buf.buffer).toString('base64'), info: keys.map(k => { const s = lib.strokes[k]; return [s.w === 'fh' ? 1 : 0, s.h, ...s.f]; }),
    hits: hits.map(h => { const sp = Math.hypot(...h.v); return { w: h.who, b: h.b, T: R3(h.T), p: h.p.map(R3), v: h.v.map(R3), s: h.w.map(x => Math.round(x)), k: keys.indexOf(h.key), n: sp < 7 && h.top < 170 ? 't' : 'a', top: h.top, ph: h.ph }; }) };
  fs.writeFileSync(`${OUT}/${L.id}.json`, JSON.stringify(out));
  const mine = out.hits.filter(h => h.w === 0), wing = mine.filter(h => out.info[h.k][0]).length; index.push({ id: L.id, event: L.event, round: L.round, a: L.a, b: L.b, bpm: L.bpm, tempo: out.tempo, real: real.size, hits: mine.length, beats: beat, videos: [...new Map(out.phrases.map(p => [p.id, p.start])).entries()] });
  console.log(L.id, `${real.size} real shots, ${out.hits.length} hits in ${beat} beats = ${(beat * 60 / L.bpm).toFixed(0)} s, ${links} links (worst ${(worst * 100).toFixed(1)} cm), ${mended} mended, ${off} off-beat, yours ${mine.length}: fh ${wing}, touch ${mine.filter(h => h.n === 't').length}, fast ${mine.filter(h => Math.hypot(...h.v) > 14).length}; real tempo ${out.tempo}; ${(fs.statSync(`${OUT}/${L.id}.json`).size / 1024).toFixed(0)} KB`);
}
fs.writeFileSync(`${OUT}/index.json`, JSON.stringify(index)); await srv.close(); process.exit(0);
