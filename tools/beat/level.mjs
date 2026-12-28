// Builds the levels of Rally Beat: one endless rally out of the real shots of a match, every hit on the beat.
//   node tools/beat/level.mjs fits.json strokes.json src/beat/data
import fs from 'fs'; import { V, R3, fly, fit, solveShot, predict, srv } from '../pov/lib.mjs';
const [, , FITS, STROKES, OUT] = process.argv, fits = JSON.parse(fs.readFileSync(FITS)), lib = JSON.parse(fs.readFileSync(STROKES));
const LEVELS = [
  {"id": "karlsson-jha", "event": "WTT Champions Macao 2022", "round": "Round of 32", "a": "Kristian Karlsson", "b": "Kanak Jha", "bpm": 100, "hits": 66, "from": [["c8ZZ2i2_xmo", 0, 2000]]},
  {"id": "sathiyan-desai", "event": "WTT Star Contender Goa 2023", "round": "Day 1", "a": "Sathiyan Gnanasekaran", "b": "Harmeet Desai", "bpm": 104, "hits": 72, "from": [["rB-dZZr6vBI", 0, 9999]]},
  {"id": "liang-achanta", "event": "WTT Contender Novo Mesto 2021", "round": "Main draw", "a": "Liang", "b": "Sharath Kamal Achanta", "bpm": 107, "hits": 76, "from": [["DAO1uoiHxts", 0, 9999]]},
  {"id": "kallberg-kang", "event": "WTT Star Contender Bangkok 2023", "round": "Day 2", "a": "Anton Källberg", "b": "Kang Dongsoo", "bpm": 110, "hits": 80, "from": [["RAwEr9ezmsM", 0, 9999]]},
  {"id": "lebrun-gauzy", "event": "WTT Champions Frankfurt 2023", "round": "Day 2", "a": "Félix Lebrun", "b": "Simon Gauzy", "bpm": 112, "hits": 84, "from": [["un2RCvjQbbA", 0, 2000]]},
  {"id": "falck-pucar", "event": "WTT Contender Rio de Janeiro 2023", "round": "Day 2", "a": "Mattias Falck", "b": "Tomislav Pucar", "bpm": 114, "hits": 86, "from": [["RVBAHTfVAEs", 0, 9999]]},
  {"id": "robles-sathiyan", "event": "WTT Contender Tunis 2021", "round": "Main draw", "a": "Álvaro Robles", "b": "Sathiyan Gnanasekaran", "bpm": 116, "hits": 90, "from": [["8bWwHhGsjBA", 0, 99999]]},
  {"id": "freitas-jorgic", "event": "WTT Champions Macao 2022", "round": "Day 2", "a": "Marcos Freitas", "b": "Darko Jorgić", "bpm": 118, "hits": 92, "from": [["c8ZZ2i2_xmo", 15000, 17000]]},
  {"id": "achanta-poret", "event": "WTT Contender Lagos 2024", "round": "Quarter-final", "a": "Sharath Kamal Achanta", "b": "Thibault Poret", "bpm": 120, "hits": 94, "from": [["TU7rYY_94VE", 0, 99999]]},
  {"id": "malong-assar", "event": "WTT Champions Frankfurt 2023", "round": "Day 5", "a": "Ma Long", "b": "Omar Assar", "bpm": 122, "hits": 98, "from": [["wLqZ4xf6bAw", 0, 3000]]},
  {"id": "tanaka-thakkar", "event": "WTT Contender Muscat 2024", "round": "Round of 32", "a": "Yuta Tanaka", "b": "Manav Vikash Thakkar", "bpm": 124, "hits": 100, "from": [["tx10u2xANfE", 0, 9999]]},
  {"id": "dang-lebrun", "event": "WTT Champions Frankfurt 2023", "round": "Day 5", "a": "Dang Qiu", "b": "Félix Lebrun", "bpm": 126, "hits": 102, "from": [["wLqZ4xf6bAw", 6000, 8000]]},
  {"id": "jorgic-boll", "event": "WTT Star Contender European Summer Series 2022", "round": "Day 3", "a": "Darko Jorgić", "b": "Timo Boll", "bpm": 128, "hits": 106, "from": [["kKndHTCjzIQ", 0, 9999]]},
  {"id": "lin-harimoto", "event": "WTT Champions Macao 2023", "round": "Day 2", "a": "Lin Shidong", "b": "Tomokazu Harimoto", "bpm": 130, "hits": 108, "from": [["onQdUOYsAvk", 0, 3000]]},
  {"id": "ly-sathiyan", "event": "WTT Star Contender Bangkok 2024", "round": "Day 2", "a": "Edward Ly", "b": "Sathiyan Gnanasekaran", "bpm": 132, "hits": 110, "from": [["-HiS8djHPsE", 0, 9999]]},
  {"id": "kizukuri-falck", "event": "WTT Contender Novo Mesto 2021", "round": "Main draw", "a": "Yuto Kizukuri", "b": "Mattias Falck", "bpm": 134, "hits": 112, "from": [["8YxUET8qQ0o", 0, 9999]]},
  {"id": "moregardh-falck", "event": "WTT Champions Macao 2022", "round": "Day 4", "a": "Truls Möregårdh", "b": "Mattias Falck", "bpm": 137, "hits": 116, "from": [["KPZErIKDnpI", 0, 3000]]},
  {"id": "cho-liang", "event": "WTT Star Contender Goa 2023", "round": "Round of 64", "a": "Cho Seungmin", "b": "Liang Yanning", "bpm": 140, "hits": 118, "from": [["4ipLhYHzE6Y", 0, 99999]]},
  {"id": "lin-dang", "event": "WTT Champions Xinxiang 2023", "round": "Day 4", "a": "Lin Shidong", "b": "Dang Qiu", "bpm": 143, "hits": 122, "from": [["SocQiMtlvbk", 0, 3000]]},
  {"id": "fan-lin", "event": "WTT Champions Macao 2022", "round": "Semi-final", "a": "Fan Zhendong", "b": "Lin Yun-Ju", "bpm": 147, "hits": 128, "from": [["53HEdbN2GuE", 0, 3000]]},
];
const only = process.argv[5]?.split('/').map(Number); // part/parts: levels in parallel
fs.mkdirSync(OUT, { recursive: true }); const index = [];
const rot = a => [-a[0], a[1], -a[2]], X = (a, r) => (r ? rot(a) : [...a]);
const pairOf = (a, b) => `${a.key} ${a.p[0].toFixed(2)} > ${b.key} ${b.p[0].toFixed(2)}`;
let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/** clean runs of shots inside each rally */
function runsOf(R) {
  const runs = [];
  for (const f of R) { let run = null; f.shots.forEach((s, i) => { const key = `${f.clip}#${i}`, there = Math.abs(s.p[2]) > 1.0, good = s.ok && s.e < 0.25 && lib.strokes[key] && Math.abs(s.p[0]) < 1.9 && Math.abs(s.p[2]) < 3.6 && Math.abs(s.p[2]) > 1.0; const hit = { ...s, key, hand: f.hand, start: f.start, id: f.id }; if (!run) { if (good) run = [hit]; } else if (!there) { runs.push(run); run = null; } else { run.push(hit); if (!good) { runs.push(run); run = null; } } }); if (run) runs.push(run); }
  return runs;
}
for (const [li, L] of LEVELS.entries()) { if (only && li % only[1] !== only[0]) continue;
  const bad = new Set(); for (let go = 0; ; go++) try { seed = 1 + li * 7919; build(L, bad); break; } catch (e) { if (!e.pair || go > 400) throw e; bad.add(e.pair); } // two balls that cannot be joined legally: choose again
}
function build(L, bad) {
  const R = fits.filter(f => L.from.some(([id, a, b]) => f.id === id && f.start >= a && f.start <= b)).sort((x, y) => L.from.findIndex(q => q[0] === x.id) - L.from.findIndex(q => q[0] === y.id) || x.start - y.start);
  // clean runs of shots inside each rally
  const runs = runsOf(R);
  const real = new Set(runs.flat().map(h => h.key)), Ts = runs.flatMap(r => r.slice(0, -1).filter(s => !/#0$/.test(s.key)).map(s => s.T)).sort((a, b) => a - b), beatT = Ts[Ts.length >> 1];
  const lefty = R[0].hand.includes(-1), HANDS = lefty ? [1, -1] : [1, 1]; // you are right-handed
  const turnFor = (r, who) => { // seat of the video that plays `who` now: 1 = near. Returns whether the rally must be turned round
    const seat = r[0].who, want = who === 0 ? 1 : 0, t = seat !== want; const near = t ? r[0].hand[0] : r[0].hand[1], far = t ? r[0].hand[1] : r[0].hand[0]; return near === HANDS[0] && far === HANDS[1] ? { t } : null; };
  // the rally: any stretch of real play can follow, seen from either side of the table when the hands allow it. Chosen again
  // and again is the stretch that is long, fresh, and keeps both of your sides busy. The first one starts with a serve.
  const hits = [], phrases = [], used = new Map(); let who = 1;
  const place = (r, t) => { phrases.push({ hit: hits.length, start: r[0].start, id: r[0].id, n: r.length }); r.forEach((h, i) => { used.set(h.key, (used.get(h.key) ?? 0) + 1); hits.push({ who: (who + i) % 2, p: X(h.p, t), v: X(h.v, t), w: X(h.w, t), T: h.T, top: h.top, key: h.key, land: h.land ? [h.land[0] * (t ? -1 : 1), h.land[1] * (t ? -1 : 1)] : null, link: i === r.length - 1, ph: phrases.length - 1 }); }); who = (who + r.length) % 2; };
  const at = (h, t) => ({ key: h.key, p: X(h.p, t) }), whole = (q, t) => q.every((h, i) => !i || !bad.has(pairOf(at(q[i - 1], t), at(h, t))));
  const serves = q => q.filter(r => /#0$/.test(r[0].key)).flatMap(r => r.map((_, i) => r.slice(0, i + 1))).filter(r => r.length >= 2 && Math.abs(r[0].p[2]) > 1.2 && r[0].p[1] < 1.35).map(r => [r, turnFor(r, 1)]).filter(x => x[1] && whole(x[0], x[1].t)).sort((x, y) => y[0].length - x[0].length);
  let open = serves(runs)[0]; if (!open) { const l = serves(runsOf(fits.filter(f => f.hand.includes(-1) === lefty)))[0]; if (!l) throw Error('no serve for ' + L.id); open = [l[0].slice(0, 2), l[1]]; console.log(L.id, 'opens with a borrowed serve'); }
  place(open[0], open[1].t); const parts = []; for (const r of runs) { const from = /#0$/.test(r[0].key) ? 1 : 0; for (let a = from; a < r.length; a++) for (let b = a + 1; b <= r.length; b++) parts.push({ r, q: r.slice(a, b) }); } let last = open[0];
  while (hits.length < L.hits + 2) {
    const mine = hits.filter(h => h.who === 0), left = mine.filter(h => h.p[0] < 0).length; let streak = 0; for (let i = mine.length - 1; i >= 0 && (mine[i].p[0] < 0) === (mine.at(-1).p[0] < 0); i--) streak++; let best = null;
    for (const { r, q } of parts) for (const t of [false, true]) {
      const seat = t ? 1 - q[0].who : q[0].who; if (seat !== (who === 0 ? 1 : 0)) continue; const near = t ? q[0].hand[0] : q[0].hand[1], far = t ? q[0].hand[1] : q[0].hand[0]; if (near !== HANDS[0] || far !== HANDS[1]) continue;
      if (bad.has(pairOf(hits.at(-1), at(q[0], t))) || !whole(q, t)) continue;
      const m = q.filter((_, i) => (who + i) % 2 === 0).map(h => (t ? -h.p[0] : h.p[0]) < 0), l = m.filter(Boolean).length, share = (left + l) / Math.max(1, mine.length + m.length); let run = m.length && mine.length && m[0] === (mine.at(-1).p[0] < 0) ? streak : 0, worst = run; m.forEach((x, i) => { run = i && x !== m[i - 1] ? 1 : run + 1; worst = Math.max(worst, run); });
      const c = q.reduce((n, h) => n + (used.get(h.key) ?? 0), 0) / q.length * 0.55 - Math.min(q.length, 7) * 0.30 + (q.length === 1 ? 1.2 : 0) + Math.abs(share - 0.5) * Math.min(mine.length + m.length, 20) * 0.45 + Math.max(0, worst - 4) * 0.8 + (r === last ? 0.9 : 0) + rnd() * 0.35; if (!best || c < best.c) best = { c, r, q, t };
    }
    if (!best) throw Error('no stretch fits in ' + L.id); place(best.q, best.t); last = best.r;
  }
  while (hits.length > L.hits || hits.at(-1).who !== 0) hits.pop(); // the last hit is yours
  // link shots: from the last contact of a phrase to the first contact of the next one
  let worst = 0, links = 0, mended = 0;
  hits.forEach((h, i) => {
    const m = hits[i + 1], dir = h.who === 0 ? -1 : 1; if (!m) { const s = solveShot(V(h.p), { x: -0.62 * Math.sign(h.p[0] || 1), z: -1.2 }, 17, 300, 0, 'rally', 1); h.v = [s.v.x, s.v.y, s.v.z]; const d = Math.hypot(s.v.x, s.v.z); h.w = [300 * s.v.z / d, 0, -300 * s.v.x / d]; h.T = beatT * 2; h.top = 300; return; }
    // it has to come down on the other side well before it is hit
    const bounces = (v, w, T) => { const f = fly(h.p, [...v, ...w], [T * 0.93]), e = f.ev; return i === 0 || (e.length >= 1 && e[0].side === dir && Math.abs(e[0].x) < 0.76); };
    // as the game will fly it, net and edges included
    const flown = (v, w, T) => { const q = predict({ p: V(h.p), v: V(v), w: V(w.map(x => Math.round(x))) }, T + 0.3, i === 0 ? 3 : 2).samples, e = q[Math.min(q.length - 1, Math.round(T * 240))].p; return Math.hypot(e.x - m.p[0], e.y - m.p[1], e.z - m.p[2]); }; if (!h.link && flown(h.v, h.w, h.T) < 0.08 && bounces(h.v, h.w, h.T)) return; if (!h.link) mended++;
    const ck = pairOf(h, m); let b = ck ? L.links?.get(ck) ?? null : null; const known = !!b, flat = Math.hypot(m.p[0] - h.p[0], m.p[2] - h.p[2]);
    if (!known) for (const wide of [false, true]) { if (b?.land && b.e < 0.03) break;
      for (const T of h.link ? (wide ? [0.8, 1, 1.25, 1.5, 1.9, 2.3] : [0.9, 1.1, 1.35, 1.7]).map(k => k * Math.max(beatT, flat / 13)) : wide ? [h.T, h.T * 1.2, h.T * 1.45, h.T * 1.8] : [h.T]) for (const top0 of wide ? [320, 140, -40] : [220, 60]) {
        const st = []; for (const z of wide ? [0.35, 0.55, 0.75, 0.95, 1.15, 1.3] : [0.6, 0.85, 1.05, 1.25]) for (const f of wide ? [0.4, 0.6, 0.8] : [0.55, 0.75]) for (const q of wide ? [0.9, 1.2, 1.5] : [1.15]) { const x = Math.max(-0.7, Math.min(0.7, h.p[0] + (m.p[0] - h.p[0]) * f)); const s = solveShot(V(h.p), { x, z: dir * z }, flat / T * q, top0, 0, 'rally', -dir), d = Math.hypot(s.v.x, s.v.z); if (s.ok) st.push([s.v.x, s.v.y, s.v.z, top0 * s.v.z / d, 0, -top0 * s.v.x / d]); }
        if (!st.length) continue; const r = fit(h.p, [T], [null], m.p, dir, false, st.slice(0, 24), [top0, 0]), g = fly(h.p, r.u, [T]), e = Math.hypot(...g.at[0].map((v, k) => v - m.p[k])), ev = g.ev, legal = ev.length === 1 && ev[0].side === dir && Math.abs(ev[0].x) < 0.75 && g.net > 0.015;
        const c = e * 10 + (legal && flown(r.u.slice(0, 3), r.u.slice(3), T) < 0.1 && bounces(r.u.slice(0, 3), r.u.slice(3), T) ? 0 : 50) + Math.abs(T / beatT - 1.1) * 0.4; if (!b || c < b.c) b = { c, u: r.u, T, e, land: legal ? [ev[0].x, ev[0].z] : null, top: top0 };
      } }
    if (ck && b) (L.links ??= new Map()).set(ck, b);
    if (!b?.land || b.c > 50) throw Object.assign(Error(`no legal link in ${L.id} after hit ${i}: ${h.key} ${h.p.map(R3)} -> ${m.key} ${m.p.map(R3)} link ${h.link} e ${b?.e}`), { pair: pairOf(h, m) });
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
if (only) fs.writeFileSync(`${OUT}/index.${only[0]}.part`, JSON.stringify(index)); else fs.writeFileSync(`${OUT}/index.json`, JSON.stringify(index)); await srv.close(); process.exit(0);
