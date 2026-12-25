// Training Center: drill selection, running and results.

import { h, btn, screens, toast, fmtPct } from '../dom';
import { save, persist } from '../../game/state';
import { DRILLS, DRILL_GROUPS, DrillDef, DrillRun, DrillResult, FeederController, SPIN_CLASSES, SPIN_CLASS_LABEL } from '../../game/drills';
import { PartnerController } from '../../game/routines';
import { STORY, npcProfile } from '../../game/roster';
import { runMatch, quickPlayer, showControls, showMainMenu } from './menu';
import { showHub } from './career';
import { lineChart, tableHeat, scatter, C } from '../charts';
import { landingGrid } from '../../game/analytics';
import { addXp, trainAttr } from '../../game/career';
import { ATTR_LABEL } from '../../engine/types';
import { sfx } from '../../audio/sfx';
import { AIController } from '../../engine/ai';

export const debugDrill = (id: string, auto: boolean) => startDrill(DRILLS.find(d => d.id === id) ?? DRILLS[0], false, auto);

const ENERGY_COST = 15;

export function showTraining(career = false) {
  const back = () => (career && save.career ? showHub() : showMainMenu());
  const c = career ? save.career : null;
  const card = (d: DrillDef) => {
    const rec = save.drills[d.id];
    const hist = rec?.history.map(x => x.score) ?? [];
    return h('div', { class: 'drill-card' },
      h('div', { class: 'dc-head' }, h('div', { class: 'dc-name' }, d.name), h('div', { class: 'dc-teach' }, d.teaches)),
      h('p', { class: 'dc-desc' }, d.desc),
      h('div', { class: 'dc-how' }, d.how),
      h('div', { class: 'dc-foot' },
        h('div', { class: 'dc-best' }, rec ? `Best ${rec.best} / ${d.maxScore} · ${rec.history.length} sessions` : 'Not attempted'),
        hist.length >= 2 ? lineChart(160, 44, [{ values: hist.slice(-20), color: C.me }], { yMin: 0, yMax: d.maxScore, yFmt: () => '' }) : null,
        btn('Start', () => startDrill(d, career), { cls: 'primary', disabled: !!c && c.energy < ENERGY_COST })));
  };
  const el = h('div', { class: 'screen panel-screen' }, h('div', { class: 'panel wide tall' },
    h('div', { class: 'panel-head' }, h('div', null, h('h1', null, 'Training Center'),
      h('div', { class: 'note' }, c ? `Coach Henrik feeds. Each session costs ${ENERGY_COST} energy (you have ${Math.round(c.energy)}%) and builds XP and the attributes it trains.` : 'Coach Henrik feeds the balls. Scores are saved so you can track your progress.')),
      h('div', { class: 'head-actions' }, btn('Special shots and controls', () => showControls(() => showTraining(career))), btn('Back', back, { cls: 'ghost', hotkey: 'Esc' }))),
    h('div', { class: 'note', style: 'margin-bottom:10px' }, 'Every drill accepts the special shots too: F smash, R drive, Q flick, E chop, C lob. During a session you find them under Esc → Controls.'),
    h('div', { class: 'scroll pm-body' }, ...DRILL_GROUPS.flatMap(g => [h('div', { class: 'col-title drill-group' }, g), h('div', { class: 'drill-grid' }, ...DRILLS.filter(d => d.group === g).map(card))]))));
  screens.show({ el, onBack: back });
}

export function startDrill(d: DrillDef, career: boolean, autoPlayer = false) {
  const me = career && save.career ? save.career.player : quickPlayer(55, 'looper');
  const coach = npcProfile(STORY.coach);
  let run: DrillRun | null = null;
  const session = runMatch(
    { me, opp: coach, format: { bestOf: 1, pointsPerGame: 11 }, seed: (Date.now() & 0xffff) | 1, aiLevel: 1, title: `Training · ${d.name}`, practice: true,
      oppController: d.routine ? new PartnerController(d.routine, Date.now() & 0xffff) : new FeederController(), firstServer: d.id === 'serve' || d.routine?.serve ? 0 : 1, meController: autoPlayer ? new AIController({ level: 1, seed: 5 }) : undefined },
    () => { if (run) showDrillResult(d, run.result(!run.done), career); },
    undefined,
    { onEvent: e => run?.onEvent(e), onUpdate: dt => run?.update(dt), onSpinGuess: k => run?.onSpinGuess(k) },
  );
  run = new DrillRun(d, session, Date.now() & 0xffff);
  session.hud?.message(d.name, d.id === 'spinread' ? 'Call the spin before it bounces: 1 top · 2 back · 3 side · 4 none' : d.id === 'serve' ? 'Hit the yellow rings' : 'Get ready…', 'big', 2.4);
}

/** Cohen's kappa for a square confusion matrix. */
export function cohenKappa(m: number[][]): number {
  const n = m.flat().reduce((a, b) => a + b, 0);
  if (!n) return 0;
  const po = m.reduce((a, r, i) => a + r[i], 0) / n;
  let pe = 0;
  for (let i = 0; i < m.length; i++) {
    const row = m[i].reduce((a, b) => a + b, 0), col = m.reduce((a, r) => a + r[i], 0);
    pe += (row / n) * (col / n);
  }
  return pe >= 1 ? 1 : (po - pe) / (1 - pe);
}

function showDrillResult(d: DrillDef, r: DrillResult, career: boolean) {
  const rec = (save.drills[d.id] ??= { best: 0, history: [] });
  const counted = !r.aborted || r.score > 0;
  const isBest = counted && r.score > rec.best;
  if (counted) { rec.history.push({ t: Date.now(), score: r.score }); if (rec.history.length > 100) rec.history.shift(); rec.best = Math.max(rec.best, r.score); }
  const rewards: HTMLElement[] = [];
  if (career && save.career && counted) {
    const c = save.career;
    const frac = Math.min(1, r.score / d.maxScore);
    c.energy = Math.max(0, c.energy - ENERGY_COST);
    const xp = Math.round(20 + 60 * frac);
    const lv = addXp(c, xp);
    rewards.push(h('span', null, `+${xp} XP`));
    for (const k of d.attrs) {
      const gain = trainAttr(c, k, Math.round((40 + 120 * frac) / d.attrs.length));
      rewards.push(h('span', { class: gain ? 'up' : '' }, gain ? `${ATTR_LABEL[k]} +${gain}!` : `${ATTR_LABEL[k]} ${c.attrProgress[k] ?? 0}% → next point`));
    }
    if (lv) { rewards.push(h('span', { class: 'up' }, `LEVEL UP ×${lv}`)); sfx.ui('level'); }
  }
  persist();
  if (isBest) toast(`New personal best in ${d.name}: ${r.score}`, 'good');

  const panels: HTMLElement[] = [];
  if (d.id === 'spinread') {
    const m = r.confusion;
    const total = m.flat().reduce((a, b) => a + b, 0);
    const correct = m.reduce((a, row, i) => a + row[i], 0);
    panels.push(h('div', { class: 'card' }, h('div', { class: 'card-title' }, 'Confusion matrix (rows = actual spin, columns = your call)'),
      h('table', { class: 'confusion' }, h('thead', null, h('tr', null, h('th', null, ''), ...SPIN_CLASSES.map(s => h('th', null, SPIN_CLASS_LABEL[s])), h('th', null, 'Recall'))),
        h('tbody', null, ...m.map((row, i) => {
          const n = row.reduce((a, b) => a + b, 0);
          return h('tr', null, h('th', null, SPIN_CLASS_LABEL[SPIN_CLASSES[i]]), ...row.map((v, j) => h('td', { style: `background:rgba(${i === j ? '74,222,128' : '248,113,113'},${n ? (v / n) * 0.7 : 0})` }, String(v))),
            h('td', null, n ? fmtPct(row[i] / n) : '–'));
        }))),
      h('div', { class: 'note' }, `Accuracy ${total ? fmtPct(correct / total) : '–'} on ${total} called balls. Cohen's κ = ${cohenKappa(m).toFixed(2)} (0 = no better than chance, 1 = perfect). The most common confusion in real play is backspin vs no-spin: they look identical until the ball reaches your racket.`)));
  } else if (d.id === 'serve') {
    const pts = r.serveErrors.filter(e => e.pts > 0 || e.dx || e.dz);
    const mx = pts.length ? pts.reduce((a, e) => a + e.dx, 0) / pts.length : 0, mz = pts.length ? pts.reduce((a, e) => a + e.dz, 0) / pts.length : 0;
    const sd = (k: 'dx' | 'dz', mu: number) => pts.length > 1 ? Math.sqrt(pts.reduce((a, e) => a + (e[k] - mu) ** 2, 0) / (pts.length - 1)) : 0;
    panels.push(h('div', { class: 'card' }, scatter(460, 300, pts.map(e => ({ x: e.dx * 100, y: -e.dz * 100, color: e.pts >= 5 ? C.good : C.warn })), { xr: [-50, 50], yr: [-50, 50], xLabel: 'lateral error (cm)', yLabel: 'depth error (cm, + = long)', title: 'Serve dispersion around the target' }),
      h('div', { class: 'note' }, `Bias (accuracy): ${(mx * 100).toFixed(1)} cm lateral, ${(-mz * 100).toFixed(1)} cm depth. Spread (precision): σx ${(sd('dx', mx) * 100).toFixed(1)} cm, σz ${(sd('dz', mz) * 100).toFixed(1)} cm. Faults: ${r.serveErrors.length - pts.length}. Bias you can fix by aiming; spread you fix with repetition (Serve attribute).`)));
  } else {
    panels.push(h('div', { class: 'card' }, tableHeat(360, landingGrid(r.landings.map(l => ({ ...l, stroke: 'loop' as const })), -1), r.landings.map(l => ({ x: l.x, z: l.z, color: l.good ? '#4ade80' : '#f8fafc' })), { title: 'Your landing spots', side: -1 })));
  }
  if (rec.history.length >= 2) panels.push(h('div', { class: 'card' }, lineChart(420, 200, [{ values: rec.history.map(x => x.score), color: C.me, fill: true }], { title: 'Progress over sessions', yMin: 0, yMax: d.maxScore })));

  const again = () => startDrill(d, career);
  const backTo = () => showTraining(career);
  const el = h('div', { class: 'screen panel-screen' }, h('div', { class: 'panel wide' },
    h('div', { class: 'panel-head' }, h('div', null, h('div', { class: 'hub-week' }, 'TRAINING RESULT'), h('h1', null, d.name)),
      h('div', { class: 'head-actions' }, btn('Again', again, { disabled: !!(career && save.career && save.career.energy < ENERGY_COST) }), btn('Done', backTo, { cls: 'primary', hotkey: 'Esc' }))),
    h('div', { class: 'stat-grid wide' },
      h('div', { class: 'stat' }, h('div', { class: 'stat-v' }, `${r.score}`, h('span', { class: 'dim' }, ` / ${d.maxScore}`)), h('div', { class: 'stat-k' }, isBest ? 'NEW BEST' : 'Score')),
      h('div', { class: 'stat' }, h('div', { class: 'stat-v' }, String(rec.best)), h('div', { class: 'stat-k' }, 'Best')),
      h('div', { class: 'stat' }, h('div', { class: 'stat-v' }, String(r.streakBest)), h('div', { class: 'stat-k' }, 'Best streak')),
      h('div', { class: 'stat' }, h('div', { class: 'stat-v' }, r.aborted ? 'ended early' : 'complete'), h('div', { class: 'stat-k' }, 'Session'))),
    rewards.length ? h('div', { class: 'career-reward' }, ...rewards) : null,
    h('div', { class: 'pm-grid' }, ...panels)));
  screens.show({ el, onBack: backTo });
}
