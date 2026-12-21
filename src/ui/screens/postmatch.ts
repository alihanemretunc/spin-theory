// Post-match analytics dashboard.

import { h, btn, screens, clear, fmtPct } from '../dom';
import { SessionResult } from '../../game/session';
import { computeStats, coachInsights, landingGrid, serveLabel, RPM, wilson, MatchStats } from '../../game/analytics';
import { lineChart, barChart, columnChart, tableHeat, scatter, betaCurves, C } from '../charts';
import { STROKE_LABEL } from '../../engine/types';
import { Brain, ZONES, ZONE_LABEL, SERVES, serveKey } from '../../engine/ai';
import { flag } from '../hud';

export function showPostMatch(r: SessionResult, onContinue: () => void, extra?: HTMLElement) {
  const m = r.m;
  const me = m.athletes[0].profile, op = m.athletes[1].profile;
  const st = computeStats(r.points, 0);
  const os = computeStats(r.points, 1);
  const ins = coachInsights(st);
  const brain = (r.cfg.brain ?? (m.controllers[1] as { brain?: Brain }).brain) as Brain | undefined;

  const tabs: { id: string; label: string; render: () => HTMLElement }[] = [
    { id: 'sum', label: 'Summary', render: () => summaryTab(r, st, os, ins) },
    { id: 'place', label: 'Placement', render: () => placementTab(st) },
    { id: 'strokes', label: 'Strokes', render: () => strokesTab(st) },
    { id: 'serve', label: 'Serve & Receive', render: () => serveTab(st, os) },
    { id: 'spin', label: 'Spin Reading', render: () => spinTab(st) },
  ];
  if (brain) tabs.push({ id: 'brain', label: `${op.short}'s Brain`, render: () => brainTab(brain, op.name) });
  let cur = 'sum';
  const body = h('div', { class: 'pm-body' });
  const tabBar = h('div', { class: 'tabs' });
  const renderTabs = () => {
    clear(tabBar);
    for (const t of tabs) {
      const b = h('button', { class: `tab ${t.id === cur ? 'on' : ''}` }, t.label);
      b.addEventListener('click', () => { cur = t.id; renderTabs(); });
      tabBar.appendChild(b);
    }
    clear(body);
    body.appendChild(tabs.find(t => t.id === cur)!.render());
  };
  renderTabs();

  const won = r.won && !r.aborted;
  const el = h('div', { class: 'screen panel-screen' },
    h('div', { class: 'panel wide tall' },
      h('div', { class: 'panel-head' },
        h('div', { class: 'pm-title' },
          h('div', { class: `pm-result ${r.aborted ? '' : won ? 'win' : 'loss'}` }, r.aborted ? 'ENDED' : won ? 'VICTORY' : 'DEFEAT'),
          h('div', { class: 'pm-score' }, flag(me.nation), ` ${me.name}  `, h('b', null, `${m.score.games[0]} – ${m.score.games[1]}`), `  ${op.name} `, flag(op.nation)),
          h('div', { class: 'pm-games' }, `${r.cfg.title} · ${m.score.history.map(g => g.join('-')).join('  ')}`)),
        btn('Continue', onContinue, { cls: 'primary', hotkey: 'Enter' })),
      extra ?? null,
      tabBar, body));
  screens.show({ el, onBack: onContinue, onKey: e => { if (e.key === 'Enter' && !(document.activeElement instanceof HTMLButtonElement)) { onContinue(); return true; } return false; } });
}

const kv = (k: string, a: string, b: string, better: 0 | 1 | -1 = 0) =>
  h('tr', null, h('td', { class: better === 1 ? 'hi' : '' }, a), h('th', null, k), h('td', { class: better === -1 ? 'hi' : '' }, b));

function summaryTab(r: SessionResult, st: MatchStats, os: MatchStats, ins: ReturnType<typeof coachInsights>): HTMLElement {
  const m = r.m;
  // game boundaries for chart markers
  const markers: { i: number; label: string }[] = [];
  let g = 0;
  r.points.forEach((p, i) => { if (p.game !== g) { g = p.game; markers.push({ i, label: `G${g + 1}` }); } });
  const pct = (a: number, b: number) => (b ? fmtPct(a / b) : '–');
  const cmp = (a: number, b: number): 0 | 1 | -1 => (a > b ? 1 : a < b ? -1 : 0);
  const table = h('table', { class: 'cmp' }, h('tbody', null,
    kv('Points won', String(st.won), String(os.won), cmp(st.won, os.won)),
    kv('Won on serve', pct(st.serveWon, st.serveN), pct(os.serveWon, os.serveN), cmp(st.serveWon / Math.max(1, st.serveN), os.serveWon / Math.max(1, os.serveN))),
    kv('Won on receive', pct(st.recvWon, st.recvN), pct(os.recvWon, os.recvN), cmp(st.recvWon / Math.max(1, st.recvN), os.recvWon / Math.max(1, os.recvN))),
    kv('Winners', String(st.winners), String(os.winners), cmp(st.winners, os.winners)),
    kv('Aces', String(st.aces), String(os.aces), cmp(st.aces, os.aces)),
    kv('Unforced errors', String(st.unforced), String(os.unforced), cmp(os.unforced, st.unforced)),
    kv('Forced errors', String(st.forced), String(os.forced), 0),
    kv('Service faults', String(st.serveFaults), String(os.serveFaults), cmp(os.serveFaults, st.serveFaults)),
    kv('Pressure points won', pct(st.pressure.won, st.pressure.n), pct(os.pressure.won, os.pressure.n), cmp(st.pressure.won, os.pressure.won)),
  ));
  return h('div', { class: 'pm-grid' },
    h('div', { class: 'card' },
      h('div', { class: 'card-title' }, 'Momentum · live win probability'),
      lineChart(560, 210, [{ values: r.winProb, color: C.me, fill: true, label: 'Your match win probability' }], { yMin: 0, yMax: 1, ref: 0.5, yFmt: v => `${Math.round(v * 100)}%`, markers, xLabel: 'points' }),
      h('div', { class: 'note' }, `Exact Markov model over the score, with Bayesian (Beta-binomial) updating of serve/receive point rates. Longest rally: ${st.longest} shots · average ${st.avgRally.toFixed(1)}.`)),
    h('div', { class: 'card' }, h('div', { class: 'card-title' }, 'Head to head'), h('div', { class: 'cmp-head' }, h('span', null, m.athletes[0].profile.short), h('span', null, m.athletes[1].profile.short)), table),
    h('div', { class: 'card span2' }, h('div', { class: 'card-title' }, 'AI coach'),
      h('div', { class: 'insights' }, ...(ins.length ? ins.slice(0, 6) : [{ kind: 'tip', title: 'Short match', text: 'Not enough points for reliable insights. Play a longer format for a full report.', weight: 0 }]).map(i =>
        h('div', { class: `insight ${i.kind}` }, h('div', { class: 'ins-kind' }, i.kind.toUpperCase()), h('div', { class: 'ins-title' }, i.title), h('div', { class: 'ins-text' }, i.text))))),
    h('div', { class: 'card' }, columnChart(520, 200, st.rallyHist.map(x => ({ label: x.len, a: x.won, b: x.lost })), { title: 'Rally length — won vs lost', aLabel: 'won', bLabel: 'lost', aColor: C.good, bColor: C.bad })),
    h('div', { class: 'card' }, barChart(480, Object.entries(st.lostBy).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => ({ label: k.replace('Your ', '').replace('Opponent ', 'Opp. '), value: v, color: C.bad })), { title: 'How you lost points', labelW: 250 })),
  );
}

function placementTab(st: MatchStats): HTMLElement {
  const myGrid = landingGrid(st.myLandings, -1);
  const opGrid = landingGrid(st.oppLandings, 1);
  return h('div', { class: 'pm-grid' },
    h('div', { class: 'card' }, tableHeat(380, myGrid, st.myLandings.map(l => ({ x: l.x, z: l.z, color: l.stroke === 'serve' ? '#fde047' : l.won ? '#4ade80' : '#f8fafc' })), { title: 'Where your shots landed (opponent\'s half)', side: -1 }),
      h('div', { class: 'note' }, 'Yellow = serves, green = points you went on to win. The net is at the bottom.')),
    h('div', { class: 'card' }, tableHeat(380, opGrid, st.oppLandings.map(l => ({ x: l.x, z: l.z, color: l.stroke === 'serve' ? '#fde047' : '#f43f5e' })), { title: 'Where the opponent attacked you (your half)', side: 1 }),
      h('div', { class: 'note' }, 'Hot zones show where you were targeted. Net at the top, your end line at the bottom.')),
  );
}

function strokesTab(st: MatchStats): HTMLElement {
  const rows = st.strokes;
  return h('div', { class: 'pm-grid' },
    h('div', { class: 'card' }, barChart(520, rows.map(s => ({ label: `${STROKE_LABEL[s.stroke]} (${s.n})`, value: s.inN, value2: s.net + s.out, color: C.good, color2: C.bad, note: fmtPct(s.inN / s.n) })), { title: 'Make rate by stroke (green = in)', labelW: 120 })),
    h('div', { class: 'card' }, h('div', { class: 'card-title' }, 'Stroke profile'),
      h('table', { class: 'data' }, h('thead', null, h('tr', null, ...['Stroke', 'n', 'In %', '95% CI', 'Net', 'Out', 'Winners', 'Contact', 'Speed', 'Spin'].map(x => h('th', null, x)))),
        h('tbody', null, ...rows.map(s => { const ci = wilson(s.inN, s.n); return h('tr', null, h('td', null, STROKE_LABEL[s.stroke]), h('td', null, String(s.n)), h('td', null, fmtPct(s.inN / s.n)),
          h('td', { class: 'dim' }, `${Math.round(ci[0] * 100)}–${Math.round(ci[1] * 100)}%`), h('td', null, String(s.net)), h('td', null, String(s.out)), h('td', null, String(s.winners)),
          h('td', null, fmtPct(s.quality)), h('td', null, `${s.speed.toFixed(1)} m/s`), h('td', null, `${Math.round(s.spin * RPM)} rpm`)); }))),
      h('div', { class: 'note' }, 'Contact = how close to the ideal contact point you were (timing + footwork). CI = Wilson score interval.')),
    h('div', { class: 'card' }, barChart(420, [
      { label: 'Rising (early)', value: st.phases.rising, color: C.me },
      { label: 'Top of bounce', value: st.phases.peak, color: C.good },
      { label: 'Falling (late)', value: st.phases.falling, color: C.warn }], { title: 'Contact timing' })),
    h('div', { class: 'card' }, barChart(420, [
      { label: 'Forehand errors', value: st.wingErrors.fh, note: `${st.wingErrors.fh}/${st.wingErrors.fhN}`, color: C.bad },
      { label: 'Backhand errors', value: st.wingErrors.bh, note: `${st.wingErrors.bh}/${st.wingErrors.bhN}`, color: C.bad }], { title: 'Errors by wing', max: Math.max(1, st.wingErrors.fhN, st.wingErrors.bhN) })),
  );
}

function serveTab(st: MatchStats, os: MatchStats): HTMLElement {
  return h('div', { class: 'pm-grid' },
    h('div', { class: 'card' }, st.serves.length ? barChart(520, st.serves.map(s => ({ label: `${serveLabel(s.key)} (${s.n})`, value: s.won, value2: s.n - s.won, color: C.good, color2: C.bad, note: fmtPct(s.won / s.n) })), { title: 'Your serves — points won', labelW: 210 }) : h('div', { class: 'note' }, 'You did not serve.')),
    h('div', { class: 'card' }, st.receive.length ? barChart(520, st.receive.map(s => ({ label: `${serveLabel(s.key)} (${s.n})`, value: s.won, value2: s.n - s.won, color: C.me, color2: C.bad, note: fmtPct(s.won / s.n) })), { title: 'Receiving their serves — points won', labelW: 210 }) : h('div', { class: 'note' }, 'No receive points.')),
    h('div', { class: 'card span2' }, h('div', { class: 'note' }, `In this match ${fmtPct(st.points ? (st.rallyHist[0].won + st.rallyHist[0].lost + st.rallyHist[1].won + st.rallyHist[1].lost) / st.points : 0)} of points ended within three shots. Serve + third ball and receive + fourth ball are where most points are shaped — practise them as patterns, not as isolated strokes. You won ${os.serveN - os.serveWon} of ${os.serveN} points on the opponent's serve.`)),
  );
}

function spinTab(st: MatchStats): HTMLElement {
  const pts = st.readErrors.map(r => ({ x: r.inTop * RPM, y: r.perceived * RPM, color: r.result === 'in' ? C.good : r.result === 'net' ? C.back : C.bad }));
  return h('div', { class: 'pm-grid' },
    h('div', { class: 'card' }, scatter(520, 320, pts, { xr: [-7000, 7000], yr: [-7000, 7000], xLabel: 'actual spin at contact (rpm, + = topspin)', yLabel: 'what you read', diag: true, title: 'Spin read: perception vs reality' }),
      h('div', { class: 'note' }, 'Points on the dashed line = perfect read. Green = shot went in, blue = net, red = long/wide. Below the line against backspin means you underestimated it — the classic cause of netted loops.')),
    h('div', { class: 'card' }, h('div', { class: 'card-title' }, 'Reading accuracy'),
      h('div', { class: 'big-num' }, `${Math.round(st.meanAbsReadErr * RPM)}`, h('span', null, ' rpm')),
      h('div', { class: 'note' }, 'Mean absolute error of your spin read across all your shots. Train it in the Spin Reader drill. In "Exact" assist mode this is zero; in Pro mode it equals the full incoming spin.')),
  );
}

export function brainTab(brain: Brain, name: string): HTMLElement {
  const zones = ZONES.map(z => { const e = brain.data.zones[z] ?? [1, 1]; return { z, a: e[0], b: e[1], m: e[0] / (e[0] + e[1]), n: e[0] + e[1] - 2 }; });
  const serves = SERVES.map(s => { const k = serveKey(s); const e = brain.data.serves[k] ?? [1, 1]; return { k, a: e[0], b: e[1], m: e[0] / (e[0] + e[1]), n: e[0] + e[1] - 2 }; });
  const cols = ['#22d3ee', '#a78bfa', '#f472b6', '#fbbf24', '#4ade80', '#fb923c'];
  return h('div', { class: 'pm-grid' },
    h('div', { class: 'card span2' }, h('div', { class: 'note' }, `${name} plays with a Thompson-sampling bandit: for every placement zone and serve type it keeps a Beta(α, β) belief about how often it causes you trouble, samples from those beliefs before each shot, and updates after every point. Over a match — and across matches in Career — it learns your weaknesses. These are its current beliefs.`)),
    h('div', { class: 'card' }, barChart(480, zones.map(z => ({ label: ZONE_LABEL[z.z], value: z.m * 100, note: `${Math.round(z.m * 100)}% · n=${Math.round(z.n)}`, color: C.opp })), { title: 'Placement zones: estimated success vs you', max: 100, labelW: 130 })),
    h('div', { class: 'card' }, betaCurves(480, 220, zones.map((z, i) => ({ label: ZONE_LABEL[z.z], a: z.a, b: z.b, color: cols[i] })), 'Posterior Beta densities (zones)'),
      h('div', { class: 'legend wrap' }, ...zones.map((z, i) => h('span', null, h('i', { style: `background:${cols[i]}` }), ZONE_LABEL[z.z])))),
    h('div', { class: 'card span2' }, barChart(900, serves.map(s => ({ label: serveLabel(s.k), value: s.m * 100, note: `${Math.round(s.m * 100)}% · n=${Math.round(s.n)}`, color: C.warn })), { title: 'Serve types: estimated quick-point rate', max: 100, labelW: 220 })),
  );
}
