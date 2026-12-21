// Academy: technique, rules, the mathematics of a match, how the AI learns, history and legends.

import { h, btn, screens, clear, slider, fmtPct } from '../dom';
import { suitability } from '../../engine/stroke';
import { SURFACE_Y } from '../../engine/physics';
import { gameProb, matchProb } from '../../engine/winprob';
import { MatchFormat } from '../../engine/rules';
import { Brain, ZONES, ZONE_LABEL } from '../../engine/ai';
import { Rng } from '../../engine/math';
import { StrokeType, STROKE_LABEL } from '../../engine/types';
import { chartCanvas, lineChart, barChart, betaCurves, C } from '../charts';
import { flag } from '../hud';
import { showMainMenu } from './menu';
import { RPM } from '../../game/analytics';

// ------------------------------------------------------------------ data (verified facts only)

export const OLYMPIC: { year: number; city: string; men: [string, string]; women: [string, string] }[] = [
  { year: 1988, city: 'Seoul', men: ['Yoo Nam-kyu', 'KOR'], women: ['Chen Jing', 'CHN'] },
  { year: 1992, city: 'Barcelona', men: ['Jan-Ove Waldner', 'SWE'], women: ['Deng Yaping', 'CHN'] },
  { year: 1996, city: 'Atlanta', men: ['Liu Guoliang', 'CHN'], women: ['Deng Yaping', 'CHN'] },
  { year: 2000, city: 'Sydney', men: ['Kong Linghui', 'CHN'], women: ['Wang Nan', 'CHN'] },
  { year: 2004, city: 'Athens', men: ['Ryu Seung-min', 'KOR'], women: ['Zhang Yining', 'CHN'] },
  { year: 2008, city: 'Beijing', men: ['Ma Lin', 'CHN'], women: ['Zhang Yining', 'CHN'] },
  { year: 2012, city: 'London', men: ['Zhang Jike', 'CHN'], women: ['Li Xiaoxia', 'CHN'] },
  { year: 2016, city: 'Rio de Janeiro', men: ['Ma Long', 'CHN'], women: ['Ding Ning', 'CHN'] },
  { year: 2021, city: 'Tokyo (2020 Games)', men: ['Ma Long', 'CHN'], women: ['Chen Meng', 'CHN'] },
  { year: 2024, city: 'Paris', men: ['Fan Zhendong', 'CHN'], women: ['Chen Meng', 'CHN'] },
];

export const WORLDS: { year: number; men: [string, string]; women: [string, string] }[] = [
  { year: 2001, men: ['Wang Liqin', 'CHN'], women: ['Wang Nan', 'CHN'] },
  { year: 2003, men: ['Werner Schlager', 'AUT'], women: ['Wang Nan', 'CHN'] },
  { year: 2005, men: ['Wang Liqin', 'CHN'], women: ['Zhang Yining', 'CHN'] },
  { year: 2007, men: ['Wang Liqin', 'CHN'], women: ['Guo Yue', 'CHN'] },
  { year: 2009, men: ['Wang Hao', 'CHN'], women: ['Zhang Yining', 'CHN'] },
  { year: 2011, men: ['Zhang Jike', 'CHN'], women: ['Ding Ning', 'CHN'] },
  { year: 2013, men: ['Zhang Jike', 'CHN'], women: ['Li Xiaoxia', 'CHN'] },
  { year: 2015, men: ['Ma Long', 'CHN'], women: ['Ding Ning', 'CHN'] },
  { year: 2017, men: ['Ma Long', 'CHN'], women: ['Ding Ning', 'CHN'] },
  { year: 2019, men: ['Ma Long', 'CHN'], women: ['Liu Shiwen', 'CHN'] },
  { year: 2021, men: ['Fan Zhendong', 'CHN'], women: ['Wang Manyu', 'CHN'] },
  { year: 2023, men: ['Fan Zhendong', 'CHN'], women: ['Sun Yingsha', 'CHN'] },
  { year: 2025, men: ['Wang Chuqin', 'CHN'], women: ['Sun Yingsha', 'CHN'] },
];

const TIMELINE: { year: string; title: string; text: string; rule?: boolean }[] = [
  { year: '1926', title: 'The ITTF is founded', text: 'Provisionally in Berlin in January, formally in London in December, alongside the first World Championships. Ivor Montagu becomes the first president.' },
  { year: '1950s', title: 'Japan and the sponge', text: 'Japanese players bring sponge rubber to the top: Ichiro Ogimura wins the world title in 1954 and 1956, Toshiaki Tanaka in 1955 and 1957.' },
  { year: '1959', title: 'Rong Guotuan in Dortmund', text: 'Rong Guotuan wins the men\'s world title, China\'s first world champion — the start of a dynasty.' },
  { year: '1988', title: 'Olympic debut', text: 'Table tennis joins the Olympic programme in Seoul. Yoo Nam-kyu and Chen Jing win the first singles golds.' },
  { year: '2000', title: 'The 40 mm ball', text: 'From 1 October 2000 the ball grows from 38 to 40 mm: slower, less spin, longer rallies for spectators.', rule: true },
  { year: '2001', title: '11-point games', text: 'From 1 September 2001 games go to 11 instead of 21, with service changing every two points: every point matters more.', rule: true },
  { year: '2002', title: 'No more hidden serves', text: 'From 1 September 2002 the ball must stay visible to the receiver throughout the service — no hiding contact with the arm or body.', rule: true },
  { year: '2008', title: 'Speed glue banned', text: 'Approvals for VOC-based "speed glue" were withdrawn in 2007, and zero-tolerance racket testing began on 1 September 2008.', rule: true },
  { year: '2014', title: 'Plastic ball', text: 'From 1 July 2014 the celluloid ball gives way to plastic (poly) balls: slightly less spin and speed than celluloid.', rule: true },
  { year: '2019', title: 'World Table Tennis', text: 'WTT is announced as the new professional tour. Its first event is played in Macao in November 2020.' },
  { year: '2021', title: 'Coloured rubbers', text: 'From 1 October 2021 rubbers may be coloured — one side must stay black.', rule: true },
  { year: '2024', title: 'Paris', text: 'Fan Zhendong completes his Grand Slam; Truls Möregårdh takes silver and Félix Lebrun bronze. Chen Meng retains the women\'s title ahead of Sun Yingsha, with Hina Hayata in bronze.' },
  { year: '2025', title: 'New names', text: 'Wang Chuqin wins the men\'s world title (beating Hugo Calderano 4-1), Sun Yingsha retains hers against Wang Manyu 4-3, and Calderano wins the World Cup in Macao against Lin Shidong 4-1.' },
];

const LEGENDS: { name: string; nation: string; tag: string; facts: string[]; lesson: string }[] = [
  { name: 'Jan-Ove Waldner', nation: 'SWE', tag: 'The Mozart of table tennis', facts: ['World champion 1989 and 1997', 'Olympic champion 1992'], lesson: 'Variation and disguise: the same motion produced different spins. Read the racket, not the arm.' },
  { name: 'Deng Yaping', nation: 'CHN', tag: 'Speed and will', facts: ['Olympic champion 1992 and 1996'], lesson: 'Fast footwork and close-to-table tempo: take the ball early and your opponent has no time to set.' },
  { name: 'Liu Guoliang', nation: 'CHN', tag: 'Penhold innovator', facts: ['Olympic champion 1996', 'Pioneered the reverse penhold backhand'], lesson: 'Innovation wins: the reverse backhand gave penholders a topspin backhand.' },
  { name: 'Wang Hao', nation: 'CHN', tag: 'Reverse penhold master', facts: ['World champion 2009', 'Perfected the reverse penhold backhand'], lesson: 'A technical weakness can be rebuilt into a weapon.' },
  { name: 'Zhang Yining', nation: 'CHN', tag: 'Total control', facts: ['Olympic champion 2004 and 2008', 'World champion 2005 and 2009'], lesson: 'Low error rate beats high winner rate. Look at your unforced errors first.' },
  { name: 'Zhang Jike', nation: 'CHN', tag: 'Fastest Grand Slam', facts: ['World champion 2011 and 2013', 'Olympic champion 2012', 'Grand Slam in 445 days'], lesson: 'Aggression on the receive: attack the short serve instead of waiting for the long one.' },
  { name: 'Ma Long', nation: 'CHN', tag: 'The Dragon', facts: ['World champion 2015, 2017, 2019', 'Olympic champion 2016 and 2021', 'Double Grand Slam'], lesson: 'No weaknesses: complete forehand, backhand, serve and receive. Balance your radar.' },
  { name: 'Ding Ning', nation: 'CHN', tag: 'Serve artist', facts: ['World champion 2011, 2015, 2017', 'Olympic champion 2016'], lesson: 'A varied serve sets up the third ball. Check your own serve-and-attack numbers on the post-match screen.' },
  { name: 'Fan Zhendong', nation: 'CHN', tag: 'Power from the backhand', facts: ['World champion 2021 and 2023', 'Olympic champion 2024 — completing the Grand Slam'], lesson: 'Backhand power close to the table: counter-topspin is now the main rally shot.' },
  { name: 'Chen Meng', nation: 'CHN', tag: 'Back-to-back gold', facts: ['Olympic champion 2021 and 2024'], lesson: 'Consistency under pressure: the mental attribute matters most at 9-9.' },
  { name: 'Sun Yingsha', nation: 'CHN', tag: 'Speed of the modern game', facts: ['World champion 2023 and 2025', 'Olympic silver 2024'], lesson: 'Tempo: rising-ball contact gives your opponent less time.' },
  { name: 'Werner Schlager', nation: 'AUT', tag: 'The tactician', facts: ['World champion 2003'], lesson: 'The only non-Chinese men\'s world champion between 2001 and 2025. Intelligence wins: placement and serve-receive plans.' },
  { name: 'Hugo Calderano', nation: 'BRA', tag: 'Athletic power', facts: ['World Cup winner 2025 (Macao)', 'World Championship finalist 2025'], lesson: 'Physical power from far back and a big forehand: footwork is a weapon.' },
  { name: 'Truls Möregårdh', nation: 'SWE', tag: 'Creativity', facts: ['Olympic silver 2024'], lesson: 'Unpredictable shot choice beats pattern-recognition: vary your placement.' },
  { name: 'Ichiro Ogimura', nation: 'JPN', tag: 'Sponge era', facts: ['World champion 1954 and 1956'], lesson: 'Equipment revolutions change the game — know what your rubber does.' },
  { name: 'Rong Guotuan', nation: 'CHN', tag: 'The first', facts: ['World champion 1959 (Dortmund)'], lesson: 'Where China\'s dynasty began.' },
];

// ------------------------------------------------------------------ screen

type TabId = 'technique' | 'rules' | 'math' | 'brain' | 'history' | 'legends';

export function showAcademy(start: TabId = 'technique') {
  const body = h('div', { class: 'scroll pm-body academy' });
  const tabs: { id: TabId; label: string; render: () => HTMLElement }[] = [
    { id: 'technique', label: 'Spin & strokes', render: techniqueTab },
    { id: 'rules', label: 'Rules', render: rulesTab },
    { id: 'math', label: 'Match mathematics', render: mathTab },
    { id: 'brain', label: 'How the AI learns', render: brainSandbox },
    { id: 'history', label: 'History', render: historyTab },
    { id: 'legends', label: 'Legends', render: legendsTab },
  ];
  const bar = h('div', { class: 'tabs' });
  const select = (id: TabId) => {
    [...bar.children].forEach((b, i) => b.classList.toggle('on', tabs[i].id === id));
    clear(body); body.scrollTop = 0;
    body.appendChild(tabs.find(t => t.id === id)!.render());
  };
  tabs.forEach(t => { const b = h('button', { class: 'tab' }, t.label); b.addEventListener('click', () => select(t.id)); bar.appendChild(b); });
  const el = h('div', { class: 'screen panel-screen' }, h('div', { class: 'panel wide tall' },
    h('div', { class: 'panel-head' }, h('h1', null, 'Academy'), btn('Back', () => showMainMenu(), { cls: 'primary', hotkey: 'Esc' })), bar, body));
  select(start);
  screens.show({ el, onBack: () => showMainMenu(), onKey: e => {
    const i = tabs.findIndex(t => bar.children[tabs.indexOf(t)].classList.contains('on'));
    if (e.key === 'q' || e.key === 'Q' || e.key === 'PageUp') { select(tabs[(i + tabs.length - 1) % tabs.length].id); return true; }
    if (e.key === 'e' || e.key === 'E' || e.key === 'PageDown') { select(tabs[(i + 1) % tabs.length].id); return true; }
    return false;
  } });
}

const section = (title: string, ...kids: (HTMLElement | string | null)[]) => h('div', { class: 'card ac-sec' }, h('div', { class: 'card-title' }, title), ...kids);
const p = (t: string) => h('p', { class: 'ac-p' }, t);
const ul = (items: string[]) => h('ul', { class: 'ac-ul' }, ...items.map(i => h('li', null, i)));

// ------------------------------------------------------------------ technique

const HEAT_STROKES: StrokeType[] = ['push', 'block', 'drive', 'loop', 'flick', 'smash', 'chop', 'lob'];

function suitHeat(title: string, heightAbove: number, overTable: boolean): HTMLElement {
  const spins = [-600, -450, -300, -150, 0, 150, 300, 450, 600];
  const cw = 58, rh = 30, lw = 120, top = 46;
  const W = lw + spins.length * cw + 10, H = top + HEAT_STROKES.length * rh + 28;
  const { c, x } = chartCanvas(W, H);
  x.fillStyle = C.text; x.font = '600 13px Bahnschrift, sans-serif'; x.fillText(title, 4, 16);
  x.font = '11px Bahnschrift, sans-serif'; x.fillStyle = C.dim;
  spins.forEach((s, j) => { x.textAlign = 'center'; x.fillText(`${s > 0 ? '+' : ''}${Math.round(s * RPM / 100) / 10}k`, lw + j * cw + cw / 2, top - 8); });
  x.textAlign = 'left';
  HEAT_STROKES.forEach((st, i) => {
    x.fillStyle = C.text; x.fillText(STROKE_LABEL[st], 4, top + i * rh + rh / 2 + 4);
    spins.forEach((s, j) => {
      const v = suitability(st, s, SURFACE_Y + heightAbove, overTable);
      const r = Math.round(248 - (248 - 74) * v), g = Math.round(113 + (222 - 113) * v), b = Math.round(113 + (128 - 113) * v);
      x.fillStyle = `rgba(${r},${g},${b},${0.25 + 0.6 * v})`;
      x.fillRect(lw + j * cw + 1, top + i * rh + 1, cw - 2, rh - 2);
      x.fillStyle = '#0b1220'; x.textAlign = 'center'; x.fillText(v.toFixed(2), lw + j * cw + cw / 2, top + i * rh + rh / 2 + 4); x.textAlign = 'left';
    });
  });
  x.fillStyle = C.dim; x.fillText('incoming spin (rpm, − = backspin, + = topspin)', lw, H - 8);
  return c;
}

function techniqueTab(): HTMLElement {
  return h('div', { class: 'ac-grid' },
    section('Which stroke for which ball? (the game\'s own suitability model)',
      p('Every shot in Spin Theory is scored for how well the stroke fits the incoming ball. 1.00 = the right tool, lower values mean lower speed, more scatter and more errors. Two situations:'),
      h('div', { class: 'heat-pair' }, suitHeat('Low ball over the table (10 cm high)', 0.10, true), suitHeat('Ball away from the table at chest height (35 cm)', 0.35, false)),
      p('Read it like a coach: against heavy backspin a block falls apart and a push is natural; over the table a loop has no room (flick instead); away from the table a chop or lob becomes legitimate. The smash only works from height.')),
    section('Spin, racket angle and the error you see',
      ul([
        'Topspin makes the ball jump off your racket upward → close the racket (tilt the face toward the table). Misread topspin = ball flies long.',
        'Backspin makes the ball drop off your racket → open the racket and lift. Misread backspin = ball in the net.',
        'Sidespin kicks the ball sideways off your racket → aim against it. Misread sidespin = ball wide.',
        'No-spin (knuckle) looks like backspin but has nothing on it → players who open for backspin pop it up high.',
      ]),
      p('This is exactly how the game computes a misread: the difference between the real spin and the spin you perceived is converted into a launch-angle error, scaled by how sensitive your stroke and rubber are. Pushes and blocks are the most sensitive, a loop with its own heavy spin the least.')),
    section('The five clues to read spin',
      ul([
        'Racket path: brushing upward = topspin, under the ball = backspin, across = sidespin.',
        'Contact sound: a thin brush sounds different from a flat hit.',
        'Flight: topspin dips, backspin floats; heavy backspin can even appear to slow down.',
        'Bounce: topspin kicks forward and low, backspin checks and sits up.',
        'Logo: on slow serves you can sometimes see the ball\'s logo spinning — no visible logo spin = little spin.',
      ]),
      p('Use the Spin Reader drill in the Training Center to measure your accuracy — it ends with your personal confusion matrix.')),
    section('Timing: rising, peak, falling',
      p('Hitting the ball on the rise gives your opponent less time but is more sensitive to their spin; at the peak you have the best angle; falling gives you the most time but the least pressure. In the game, rising-ball contact adds 5% speed, falling-ball contact loses 7%, and each phase changes how much incoming spin affects you.')),
  );
}

// ------------------------------------------------------------------ rules

function rulesTab(): HTMLElement {
  return h('div', { class: 'ac-grid' },
    section('Scoring',
      ul([
        'A game is won by the first player to 11 points, with a two-point margin (12-10, 13-11, …).',
        'Service changes every 2 points; from 10-10 it alternates every point.',
        'Matches are best of an odd number of games: 3, 5 or 7.',
        'Players change ends after each game, and in the deciding game when the first player reaches 5 points.',
      ])),
    section('The service',
      ul([
        'The ball rests on the open, flat palm of the free hand, behind the end line and above the playing surface.',
        'It is tossed near-vertically at least 16 cm and struck while falling.',
        'It must bounce once on the server\'s half, then on the receiver\'s half (in doubles, right half to right half diagonally).',
        'The ball must stay visible to the receiver throughout — no hiding it with the body or free arm (since 2002).',
      ])),
    section('Lets — the point is replayed when…',
      ul(['the serve touches the net assembly and then lands correctly', 'the receiver is not ready and does not attempt a return', 'play is disturbed by something outside the players\' control'])),
    section('You lose the point when…',
      ul(['you fail to make a good service or return', 'the ball touches your side twice, or you hit it twice', 'you obstruct the ball — touch it while it is above your half or still travelling towards it, before it has bounced', 'you touch the net assembly or move the table while the ball is in play', 'your free hand touches the playing surface'])),
    section('Equipment',
      ul(['Ball: 40 mm plastic since 2014.', 'Table: 2.74 m × 1.525 m, 76 cm high; a ball dropped from 30 cm must bounce about 23 cm.', 'Net: 15.25 cm high.', 'Racket: one side black, the other a contrasting colour (coloured rubbers allowed since October 2021).'])),
    section('Time-out and the expedite system',
      ul([
        'Each player may call one time-out of up to one minute per match. Press T in a match: the game gives you 60 seconds of live analytics.',
        'Expedite: if a game is unfinished after 10 minutes (unless at least 18 points have been scored), the expedite system applies for the rest of the match.',
        'Under expedite, service alternates every point and if the receiver makes 13 good returns, the receiver wins the point.',
      ])),
  );
}

// ------------------------------------------------------------------ mathematics

function curve(pp: number[], f: (p: number) => number) { return pp.map(f); }

function mathTab(): HTMLElement {
  const pp = Array.from({ length: 41 }, (_, i) => 0.3 + i * 0.01);
  const g = curve(pp, q => gameProb(q, q, 0, 0, 0, 11));
  const fmt = (bo: number): MatchFormat => ({ bestOf: bo as MatchFormat['bestOf'], pointsPerGame: 11 });
  const m5 = curve(pp, q => matchProb(q, q, { games: [0, 0], points: [0, 0], format: fmt(5), firstServer: 0 }));
  const m7 = curve(pp, q => matchProb(q, q, { games: [0, 0], points: [0, 0], format: fmt(7), firstServer: 0 }));
  const chart = lineChart(620, 300, [
    { values: pp, color: '#64748b', label: 'point', dash: [4, 4] },
    { values: g, color: C.warn, label: 'game (to 11)' },
    { values: m5, color: C.me, label: 'match, best of 5' },
    { values: m7, color: C.good, label: 'match, best of 7' },
  ], { title: 'Small edges compound: point → game → match (x = 30% … 70% of points won)', yMin: 0, yMax: 1, ref: 0.5, yFmt: v => `${Math.round(v * 100)}%` });

  const out = h('div', { class: 'calc-out' });
  let sv = 0.58, rv = 0.45, bo = 5;
  const calc = () => {
    clear(out);
    const gp = gameProb(sv, rv, 0, 0, 0, 11);
    const mp = matchProb(sv, rv, { games: [0, 0], points: [0, 0], format: fmt(bo), firstServer: 0 });
    const avg = (sv + rv) / 2;
    out.append(
      h('div', { class: 'kv' }, h('span', null, 'Average points won'), h('b', null, fmtPct(avg, 1))),
      h('div', { class: 'kv' }, h('span', null, 'Game win probability (you serve first)'), h('b', null, fmtPct(gp, 1))),
      h('div', { class: 'kv big' }, h('span', null, `Match win probability, best of ${bo}`), h('b', null, fmtPct(mp, 1))));
  };
  calc();
  const calcCard = section('Calculator: your serve and receive',
    p('Enter the share of points you win on your own serve and on your opponent\'s serve — the numbers the post-match screen gives you.'),
    h('div', { class: 'lab-row' }, h('span', null, 'Points won on serve'), slider(0.3, 0.8, 0.01, sv, v => { sv = v; calc(); }, v => fmtPct(v))),
    h('div', { class: 'lab-row' }, h('span', null, 'Points won on receive'), slider(0.2, 0.7, 0.01, rv, v => { rv = v; calc(); }, v => fmtPct(v))),
    h('div', { class: 'lab-row' }, h('span', null, 'Best of'), slider(3, 7, 2, bo, v => { bo = v; calc(); }, v => String(v))),
    out);

  const at = (q: number) => matchProb(q, q, { games: [0, 0], points: [0, 0], format: fmt(7), firstServer: 0 });
  return h('div', { class: 'ac-grid' },
    section('Why 55% is a lot', chart,
      p(`If you win 52% of points you win ${fmtPct(gameProb(0.52, 0.52, 0, 0, 0, 11))} of games and ${fmtPct(at(0.52))} of best-of-7 matches. At 55% that becomes ${fmtPct(gameProb(0.55, 0.55, 0, 0, 0, 11))} of games and ${fmtPct(at(0.55))} of matches. At 60%: ${fmtPct(at(0.6))}. Longer formats favour the better player — which is why upsets happen more often in best-of-3 early rounds.`)),
    calcCard,
    section('How the live win probability is computed',
      p('The bar at the top of the screen during a match is an exact Markov-chain calculation, not a guess. Each point is a coin flip with probability p (on your serve) or q (on the opponent\'s serve). From any score the game-win probability follows by recursion over the next point, with a closed form for deuce:'),
      h('div', { class: 'eq' }, 'P(win from deuce) = p·q′ / (p·q′ + (1−p)·(1−q′)) — where q′ is the receive-point probability'),
      p('Game probabilities feed a second recursion over games. The point probabilities start from the two players\' ratings (an Elo-style prior) and are updated after every rally with a Beta-binomial posterior: the more points are played, the more the model trusts what it actually sees.'),
      h('div', { class: 'eq' }, 'p̂ = (α₀ + serve points won) / (α₀ + β₀ + serve points played),  α₀ + β₀ = 16')),
  );
}

// ------------------------------------------------------------------ bandit sandbox

function brainSandbox(): HTMLElement {
  const truth: Record<string, number> = { fhLong: 0.38, midLong: 0.62, bhLong: 0.44, fhShort: 0.52, midShort: 0.4, bhShort: 0.46 };
  let brain = new Brain();
  let rng = new Rng(7);
  let picks: Record<string, number> = {};
  let regret: number[] = [];
  let total = 0, wins = 0;
  const view = h('div', { class: 'bandit-view' });
  const best = () => Math.max(...ZONES.map(z => truth[z]));
  const play = (n: number) => {
    for (let i = 0; i < n; i++) {
      let bz: string = ZONES[0], bs = -1;
      for (const z of ZONES) { const s = brain.sampleZone(z, rng); if (s > bs) { bs = s; bz = z; } }
      const won = rng.next() < truth[bz];
      brain.rewardZone(bz, won ? 1 : 0);
      picks[bz] = (picks[bz] ?? 0) + 1;
      total++; if (won) wins++;
      regret.push((regret[regret.length - 1] ?? 0) + best() - truth[bz]);
    }
    render();
  };
  const reset = () => { brain = new Brain(); rng = new Rng((Date.now() & 0xffff) | 1); picks = {}; regret = []; total = 0; wins = 0; render(); };
  const colors = ['#22d3ee', '#fb923c', '#a78bfa', '#4ade80', '#f472b6', '#facc15'];
  const render = () => {
    clear(view);
    const items = ZONES.map((z, i) => { const e = brain.data.zones[z] ?? [1, 1]; return { label: ZONE_LABEL[z], a: e[0], b: e[1], color: colors[i] }; });
    view.append(
      h('div', { class: 'bandit-charts' },
        betaCurves(560, 240, items, `AI's belief about its win rate per target zone after ${total} points`),
        barChart(420, ZONES.map((z, i) => ({ label: ZONE_LABEL[z], value: picks[z] ?? 0, color: colors[i], note: `${picks[z] ?? 0} × · true ${fmtPct(truth[z])}` })), { title: 'How often it attacked each zone', labelW: 120 })),
      regret.length > 1 ? lineChart(560, 160, [{ values: regret, color: C.bad, label: 'cumulative regret' }], { title: 'Regret: points lost by not always picking the best zone', yMin: 0 }) : h('div'),
      h('div', { class: 'note' }, total ? `AI won ${wins}/${total} points (${fmtPct(wins / total)}); always hitting the best zone would win ${fmtPct(best())}.` : 'Press a button to let the AI play against the opponent you defined.'));
  };
  const sliders = h('div', { class: 'bandit-sliders' }, ...ZONES.map(z => h('div', { class: 'lab-row' }, h('span', null, ZONE_LABEL[z]),
    slider(0.1, 0.9, 0.01, truth[z], v => { truth[z] = v; }, v => `AI wins ${fmtPct(v)}`))));
  render();
  return h('div', { class: 'ac-grid' },
    section('Thompson sampling — how every opponent in this game learns you',
      p('Every AI opponent keeps a Beta distribution for each of six target zones and nine serves: "how often do I win the point when I go there?". Before each shot it draws one random sample from every distribution and plays the zone with the highest draw. Zones it is unsure about get tried (exploration); zones that keep winning get used more and more (exploitation). Its beliefs update after every point.'),
      p('Kai Varga, your rival, keeps his distributions between matches. Below, play the opponent: set how often the AI wins when it targets each zone (your true weaknesses), then watch it find them.'),
      sliders,
      h('div', { class: 'head-actions', style: 'margin:10px 0' }, btn('Play 1 point', () => play(1), { cls: 'tiny' }), btn('Play 10', () => play(10), { cls: 'tiny primary' }), btn('Play 100', () => play(100), { cls: 'tiny' }), btn('Reset', reset, { cls: 'tiny ghost' })),
      view,
      p('The lesson for your own game: an opponent who learns will find your weakest zone within a few dozen points. Fix the weakness — or keep the zone\'s win rate noisy by varying what you do there.')),
  );
}

// ------------------------------------------------------------------ history

function countBy(names: [string, string][]): Map<string, number> {
  const m = new Map<string, number>();
  for (const [, n] of names) m.set(n, (m.get(n) ?? 0) + 1);
  return m;
}

function historyTab(): HTMLElement {
  const olyNat = countBy(OLYMPIC.flatMap(o => [o.men, o.women]));
  const worldsPl = new Map<string, number>();
  for (const w of WORLDS) for (const pl of [w.men, w.women]) worldsPl.set(pl[0], (worldsPl.get(pl[0]) ?? 0) + 1);
  const topPl = [...worldsPl.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const champsTable = (title: string, rows: HTMLElement[], head: string[]) => section(title, h('table', { class: 'data' }, h('thead', null, h('tr', null, ...head.map(x => h('th', null, x)))), h('tbody', null, ...rows)));
  const chn = (olyNat.get('CHN') ?? 0), total = OLYMPIC.length * 2;
  return h('div', { class: 'ac-grid' },
    section('Timeline', h('div', { class: 'timeline' }, ...TIMELINE.map(t => h('div', { class: `tl-item ${t.rule ? 'rule' : ''}` }, h('div', { class: 'tl-year' }, t.year), h('div', null, h('div', { class: 'tl-title' }, t.title, t.rule ? h('span', { class: 'tl-tag' }, 'RULE') : null), h('div', { class: 'tl-text' }, t.text)))))),
    section('Olympic singles gold medals by nation, 1988–2024',
      barChart(520, [...olyNat.entries()].sort((a, b) => b[1] - a[1]).map(([n, v]) => ({ label: n, value: v, color: n === 'CHN' ? C.bad : C.me, note: `${v} of ${total}` })), { labelW: 60 }),
      p(`China has won ${chn} of the ${total} Olympic singles titles (${fmtPct(chn / total)}). Since 2008 China has won every one.`)),
    section('Most world singles titles, 2001–2025',
      barChart(520, topPl.map(([n, v]) => ({ label: n, value: v, color: C.warn, note: `${v}` })), { labelW: 140 })),
    champsTable('Olympic champions', OLYMPIC.map(o => h('tr', null, h('td', null, String(o.year)), h('td', { class: 'dim' }, o.city), h('td', null, flag(o.men[1]), ' ', o.men[0]), h('td', null, flag(o.women[1]), ' ', o.women[0]))), ['Year', 'Host', 'Men', 'Women']),
    champsTable('World champions (singles)', WORLDS.map(w => h('tr', null, h('td', null, String(w.year)), h('td', null, flag(w.men[1]), ' ', w.men[0]), h('td', null, flag(w.women[1]), ' ', w.women[0]))), ['Year', 'Men', 'Women']),
    section('Note', p('Career mode uses a fictional circuit and fictional players. The history here is real.')),
  );
}

// ------------------------------------------------------------------ legends

function legendsTab(): HTMLElement {
  return h('div', { class: 'legend-grid' }, ...LEGENDS.map(l => h('div', { class: 'legend' },
    h('div', { class: 'lg-head' }, flag(l.nation), h('div', null, h('div', { class: 'lg-name' }, l.name), h('div', { class: 'lg-tag' }, l.tag))),
    ul(l.facts), h('div', { class: 'lg-lesson' }, l.lesson))));
}
