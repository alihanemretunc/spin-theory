// Career mode screens.

import { h, btn, segmented, row, screens, clear, toast, fmtPct, bar } from '../dom';
import { save, persist, Career } from '../../game/state';
import {
  newCareer, eventAt, upcoming, TIERS, canEnter, buildDraw, playerMatch, advanceRound, finishTournament, tournamentReward, nameOf, ratingOf,
  formatFor, simMatch, attrRating, recordMatch, addXp, matchXp, advanceWeek, playerRank, playerPoints, rankingTable, careerOpponent,
  spendPoint, attrCost, xpForLevel, matchWinProb, roundTitle, Tournament, CircuitEvent, POINTS_PER_LEVEL,
} from '../../game/career';
import { showPreMatch } from './prematch';
import { Scene, SPEAKERS, preMatchScene, postMatchScenes, hubScenes, SCENES } from '../../game/story';
import { ATTR_KEYS, ATTR_LABEL, STYLE_INFO, StyleId, Hand, AttrKey } from '../../engine/types';
import { RUBBERS, BLADES, rubber, blade } from '../../engine/equipment';
import { overall } from '../../engine/profiles';
import { Brain } from '../../engine/ai';
import { Rng } from '../../engine/math';
import { npcById } from '../../game/roster';
import { lineChart, radar, C } from '../charts';
import { flag } from '../hud';
import { runMatch, showMainMenu, showSettings } from './menu';
import { showPostMatch, brainTab } from './postmatch';
import { showTraining } from './training';
import { SessionResult } from '../../game/session';
import { sfx } from '../../audio/sfx';
import { app } from '../../app';

const weekLabel = (c: Career) => `Season ${c.season} · Week ${(c.week % 52) + 1}`;

export function showCareer() {
  if (!save.career) { showCreator(); return; }
  migrate(save.career);
  showHub();
}

function migrate(c: Career) {
  c.attrProgress ??= {};
  c.tournament ??= null;
  c.flags ??= {};
}

// ------------------------------------------------------------------ dialogue

export function playScenes(scenes: Scene[], then: () => void) {
  if (!scenes.length) { then(); return; }
  const [first, ...rest] = scenes;
  let i = 0;
  const portrait = h('div', { class: 'dlg-portrait' });
  const name = h('div', { class: 'dlg-name' });
  const role = h('div', { class: 'dlg-role' });
  const text = h('div', { class: 'dlg-text' });
  const counter = h('div', { class: 'dlg-count' });
  const box = h('div', { class: 'dlg-box' }, portrait, h('div', { class: 'dlg-main' }, h('div', { class: 'dlg-head' }, name, role, counter), text),
    h('div', { class: 'dlg-hint' }, 'Click / Enter to continue · Esc to skip'));
  const show = () => {
    const ln = first.lines[i];
    const sp = SPEAKERS[ln.who];
    box.classList.toggle('narr', ln.who === 'narrator');
    portrait.style.background = `radial-gradient(circle at 50% 35%, ${sp.color}, #0b1220 75%)`;
    portrait.textContent = sp.initials;
    name.textContent = sp.name; role.textContent = sp.role;
    counter.textContent = `${i + 1}/${first.lines.length}`;
    text.textContent = ln.text;
    text.classList.remove('type'); void text.offsetWidth; text.classList.add('type');
  };
  const next = () => { sfx.ui('move'); i++; if (i >= first.lines.length) playScenes(rest, then); else show(); };
  const el = h('div', { class: 'screen dialogue' }, first.title ? h('div', { class: 'dlg-title' }, first.title) : null, box);
  el.addEventListener('click', next);
  show();
  screens.show({ el, onKey: e => { if (e.key === 'Enter' || e.key === ' ') { next(); return true; } return false; }, onBack: () => playScenes(rest, then) });
}

// ------------------------------------------------------------------ creator

const NATIONS = ['TUR', 'GER', 'SWE', 'FRA', 'BRA', 'JPN', 'KOR', 'CHN', 'IND', 'USA', 'EGY', 'POR', 'SLO', 'CRO', 'NGR', 'TPE', 'HUN'];
const SHIRTS = ['#0ea5e9', '#d7263d', '#1b998b', '#f46036', '#6a4c93', '#ffb400', '#0b3954', '#44af69', '#222222', '#f5f5f5'];
const SKINS = ['#ffdbac', '#f1c9a5', '#e0ac69', '#c68642', '#8d5524'];
const HAIRS = ['#1b1b1b', '#3b2618', '#6b4423', '#a87b44', '#d9b46a', '#b3402a'];

function showCreator() {
  let name = 'Alex Demir';
  let nation = 'TUR';
  let hand: Hand = 1;
  let style: StyleId = 'looper';
  let shirt = SHIRTS[0], skin = SKINS[2], hair = HAIRS[1];
  let hairStyle: 0 | 1 | 2 | 3 = 0;
  let difficulty = 0.95;
  const nameIn = h('input', { class: 'text-in', type: 'text', value: name, maxlength: 22, autofocus: true }) as HTMLInputElement;
  nameIn.addEventListener('input', () => { name = nameIn.value; });
  nameIn.addEventListener('keydown', e => e.stopPropagation());
  const swatches = (list: string[], cur: string, set: (v: string) => void) => {
    const w = h('div', { class: 'swatches' });
    const render = (v: string) => { clear(w); list.forEach(c => { const b = h('button', { class: `swatch ${c === v ? 'on' : ''}`, style: `background:${c}` }); b.addEventListener('click', () => { set(c); render(c); }); w.appendChild(b); }); };
    render(cur);
    return w;
  };
  const styleDesc = h('div', { class: 'row-hint' }, STYLE_INFO[style].desc);
  const begin = () => {
    const nm = name.trim().replace(/\s+/g, ' ') || 'Alex Demir';
    const c = newCareer({ name: nm, nation, hand, style, looks: { shirt, skin, hair, hairStyle, trim: '#ffffff', shorts: '#111827', height: 1.78 }, difficulty });
    save.career = c; persist();
    sfx.ui('level');
    showHub();
  };
  const el = h('div', { class: 'screen panel-screen' },
    h('div', { class: 'panel' },
      h('div', { class: 'panel-head' }, h('h1', null, 'New Career'), h('div', { class: 'head-actions' }, btn('Back', () => showMainMenu(), { cls: 'ghost', hotkey: 'Esc' }), btn('Begin', begin, { cls: 'primary' }))),
      h('div', { class: 'settings-grid' },
        h('div', null,
          h('div', { class: 'col-title' }, 'Player'),
          row('Name', nameIn),
          row('Nation', segmentedWrap(NATIONS.map(n => ({ value: n, label: n })), nation, v => { nation = v; })),
          row('Hand', segmented<Hand>([{ value: 1, label: 'Right' }, { value: -1, label: 'Left' }], hand, v => { hand = v; })),
          row('Style', segmentedWrap((['looper', 'allround', 'hitter', 'penhold', 'chopper', 'blocker'] as StyleId[]).map(s => ({ value: s, label: STYLE_INFO[s].name })), style, v => { style = v; styleDesc.textContent = STYLE_INFO[v].desc; })),
          styleDesc,
        ),
        h('div', null,
          h('div', { class: 'col-title' }, 'Look'),
          row('Shirt', swatches(SHIRTS, shirt, v => { shirt = v; })),
          row('Skin', swatches(SKINS, skin, v => { skin = v; })),
          row('Hair', swatches(HAIRS, hair, v => { hair = v; })),
          row('Hair style', segmented<0 | 1 | 2 | 3>([{ value: 0, label: 'Short crop' }, { value: 1, label: 'Side part' }, { value: 2, label: 'Buzz cut' }, { value: 3, label: 'Textured' }], hairStyle, v => { hairStyle = v; })),
          h('div', { class: 'col-title', style: 'margin-top:18px' }, 'Challenge'),
          row('Opponent sharpness', segmented([{ value: 0.82, label: 'Relaxed' }, { value: 0.95, label: 'Steady' }, { value: 1.05, label: 'Sharp' }, { value: 1.15, label: 'Ruthless' }], difficulty, v => { difficulty = v; }),
            'How precisely AI players time, read and move. Assists are set in Settings.'),
          h('p', { class: 'note' }, 'You start as a 1200-rated club player with club equipment. Every match is logged and analysed. Your rival learns from every match you play against him.'),
        ))));
  screens.show({ el, onBack: () => showMainMenu() });
}

function segmentedWrap<T extends string | number>(o: { value: T; label: string }[], v: T, f: (v: T) => void) {
  const s = segmented(o, v, f); s.classList.add('wrap'); return s;
}

// ------------------------------------------------------------------ hub

export function showHub() {
  const c = save.career!;
  migrate(c);
  if (c.tournament && !c.tournament.done) { showTournament(); return; }
  if (c.tournament && c.tournament.done) { collectTournament(); return; }
  const scenes = hubScenes(c);
  if (scenes.length) { persist(); playScenes(scenes, () => showHub()); return; }
  persist();
  app.startDemo();

  const ev = eventAt(c.week);
  const rank = playerRank(c);
  const pts = playerPoints(c);
  const kaiRank = rankingTable(c).findIndex(r => r.id === 'kai') + 1;
  const h2h = c.h2h.kai ?? { w: 0, l: 0 };

  const evCard = ev ? eventCard(c, ev) : h('div', { class: 'card ev-card' }, h('div', { class: 'ev-tier', style: 'color:var(--dim)' }, 'TRAINING WEEK'),
    h('div', { class: 'ev-name' }, 'No event this week'), h('div', { class: 'note' }, 'Train in the Training Center, adjust your equipment, or rest to recover energy.'));

  const next = upcoming(c.week + 1, 6);
  const cal = h('div', { class: 'cal' }, ...next.map(e => h('div', { class: 'cal-item' }, h('div', { class: 'cal-wk' }, `W${(e.week % 52) + 1}`),
    h('div', { class: 'cal-dot', style: `background:${TIERS[e.tier].color}` }), h('div', { class: 'cal-name' }, e.name), h('div', { class: 'cal-tier' }, TIERS[e.tier].name),
    h('div', { class: `cal-ok ${canEnter(c, e.tier).ok ? 'ok' : ''}` }, canEnter(c, e.tier).ok ? 'eligible' : 'locked'))));

  const xpNeed = xpForLevel(c.level);
  const el = h('div', { class: 'screen panel-screen' },
    h('div', { class: 'panel wide hub' },
      h('div', { class: 'panel-head' },
        h('div', null, h('div', { class: 'hub-week' }, weekLabel(c)), h('h1', null, c.player.name)),
        h('div', { class: 'head-actions' }, btn('Settings', () => showSettings(() => showHub())), btn('Main menu', () => showMainMenu(), { cls: 'ghost', hotkey: 'Esc' }))),
      h('div', { class: 'hub-grid' },
        h('div', { class: 'hub-col' },
          h('div', { class: 'card player-card' },
            h('div', { class: 'pc-top' }, flag(c.player.nation), h('div', null, h('div', { class: 'pc-style' }, `${STYLE_INFO[c.player.style].name} · ${c.player.hand === 1 ? 'right' : 'left'}-handed`),
              h('div', { class: 'pc-ovr' }, String(overall(c.player.attrs)), h('span', null, ' OVR')))),
            h('div', { class: 'stat-grid' },
              stat('World rank', `#${rank}`), stat('Ranking pts', String(pts)), stat('Rating', String(c.player.rating)),
              stat('Level', String(c.level)), stat('Money', `$${c.money.toLocaleString()}`), stat('Attr. points', String(c.attrPoints))),
            h('div', { class: 'mini' }, h('span', null, `XP ${c.xp}/${xpNeed}`), bar(c.xp, xpNeed)),
            h('div', { class: 'mini' }, h('span', null, `Energy ${Math.round(c.energy)}%`), bar(c.energy, 100, c.energy > 50 ? 'var(--good)' : c.energy > 25 ? 'var(--warn)' : 'var(--bad)')),
          ),
          c.ratingHistory.length > 2 ? h('div', { class: 'card' }, lineChart(360, 150, [{ values: c.ratingHistory.map(r => r.rating), color: C.me, fill: true }], { title: 'Rating history', yFmt: v => v.toFixed(0) })) : null,
        ),
        h('div', { class: 'hub-col' },
          evCard,
          h('div', { class: 'card' }, h('div', { class: 'card-title' }, 'Circuit calendar'), cal),
        ),
        h('div', { class: 'hub-col' },
          h('div', { class: 'menu-list' },
            btn('Training Center', () => showTraining(true), { sub: 'Drills: XP and attribute growth (costs energy)' }),
            btn('Player & Equipment', () => showPlayer(), { sub: c.attrPoints ? `${c.attrPoints} attribute points to spend` : 'Attributes, rubbers, blades' }),
            btn('World Ranking', () => showRanking(), { sub: `You #${rank} · Kai #${kaiRank}` }),
            c.flags.brain ? btn('Rival Dossier', () => showDossier(), { sub: `Kai Varga · H2H ${h2h.w}-${h2h.l}` }) : btn('Rival Dossier', () => { }, { sub: 'Locked — meet your rival first', disabled: true }),
            btn('Match Log', () => showLog(), { sub: `${c.matchLog.length} matches` }),
            btn(ev ? 'Skip event & rest' : 'Rest · next week', () => { advanceWeek(c, true); persist(); showHub(); }, { sub: '+45 energy, advance one week' }),
          ),
        ),
      )));
  screens.show({ el, onBack: () => showMainMenu() });
}

const stat = (k: string, v: string) => h('div', { class: 'stat' }, h('div', { class: 'stat-v' }, v), h('div', { class: 'stat-k' }, k));

function eventCard(c: Career, ev: CircuitEvent): HTMLElement {
  const t = TIERS[ev.tier];
  const ok = canEnter(c, ev.tier);
  return h('div', { class: 'card ev-card', style: `border-top:3px solid ${t.color}` },
    h('div', { class: 'ev-tier', style: `color:${t.color}` }, `THIS WEEK · ${t.name.toUpperCase()}`),
    h('div', { class: 'ev-name' }, ev.name),
    h('div', { class: 'ev-facts' }, h('span', null, `${t.draw}-player draw`), h('span', null, `Winner: ${t.points} pts`), h('span', null, `Prize: $${t.prize.toLocaleString()}`)),
    ok.ok ? btn('Enter tournament', () => enterEvent(ev), { cls: 'primary' }) : h('div', { class: 'locked' }, `Locked · ${ok.why}`),
    h('div', { class: 'note' }, 'Each match costs energy. Low energy = less stamina on court.'));
}

function enterEvent(ev: CircuitEvent) {
  const c = save.career!;
  if (c.energy < 12) { toast('Too tired to compete — rest first.', 'bad'); return; }
  c.tournament = buildDraw(c, ev);
  c.lastEvent = ev.name;
  persist();
  showTournament();
}

// ------------------------------------------------------------------ tournament

export function showTournament() {
  const c = save.career!;
  const t = c.tournament!;
  const pm = playerMatch(t);
  const info = TIERS[t.tier];
  const bracket = h('div', { class: 'bracket' });
  t.rounds.forEach((round, r) => {
    const col = h('div', { class: 'br-col' }, h('div', { class: 'br-title' }, round.length === 1 ? 'Champion' : roundTitle(round.length)));
    if (round.length === 1) col.appendChild(h('div', { class: `br-match champ ${round[0] === 'player' ? 'me' : ''}` }, h('div', { class: 'br-p' }, nameOf(c, round[0]))));
    else for (let i = 0; i < round.length; i += 2) {
      const winners = t.rounds[r + 1];
      const p = (id: string) => h('div', { class: `br-p ${id === 'player' ? 'me' : ''} ${winners ? (winners.includes(id) ? 'win' : 'lose') : ''}` },
        h('span', null, nameOf(c, id)), h('span', { class: 'br-r' }, String(ratingOf(c, id))));
      col.appendChild(h('div', { class: 'br-match' }, p(round[i]), p(round[i + 1]), t.scores[`${r}:${i / 2}`] ? h('div', { class: 'br-s' }, t.scores[`${r}:${i / 2}`].split(' ')[0]) : null));
    }
    bracket.appendChild(col);
  });

  let side: HTMLElement;
  if (pm) {
    const opp = careerOpponent(c, pm.opp)!;
    const left = t.rounds[t.rounds.length - 1].length;
    const f = formatFor(t.tier, left, save.settings.matchLength);
    const wp = matchWinProb(attrRating(c.player), opp.rating, f);
    side = h('div', { class: 'card tour-side' },
      h('div', { class: 'ev-tier', style: `color:${info.color}` }, `${roundTitle(left).toUpperCase()} · BEST OF ${f.bestOf}`),
      h('div', { class: 'scout-head' }, flag(opp.nation), h('div', null, h('div', { class: 'scout-name' }, opp.name), h('div', { class: 'scout-sub' }, `${STYLE_INFO[opp.style].name} · ${opp.hand === 1 ? 'R' : 'L'} · rating ${opp.rating}`))),
      radar(230, ATTR_KEYS.map(k => ATTR_LABEL[k].split(' ')[0]), ATTR_KEYS.map(k => c.player.attrs[k]), ATTR_KEYS.map(k => opp.attrs[k])),
      h('div', { class: 'kv' }, h('span', null, 'Model win probability'), h('b', null, fmtPct(wp))),
      h('div', { class: 'kv' }, h('span', null, 'Head to head'), h('b', null, `${c.h2h[pm.opp]?.w ?? 0}-${c.h2h[pm.opp]?.l ?? 0}`)),
      h('div', { class: 'kv' }, h('span', null, 'Equipment'), h('b', null, `${opp.fh.name} / ${opp.bh.name}`)),
      h('div', { class: 'menu-list', style: 'margin-top:12px' },
        btn('Play match', () => playCareerMatch(pm.opp), { cls: 'primary' }),
        npcById(pm.opp)?.story
          ? btn('Simulate', () => {}, { disabled: true, sub: 'a story match has to be played' })
          : btn('Simulate', () => simCareerMatch(pm.opp), { sub: 'decided by ratings · half XP' }),
        btn('Withdraw', () => { advanceRound(c, t, false, 'w/o'); finishTournament(c, t); persist(); showHub(); }, { cls: 'danger', sub: 'counts as a loss' })));
  } else {
    side = h('div', { class: 'card tour-side' }, h('div', { class: 'ev-name' }, t.out ? 'Eliminated' : 'Tournament complete'),
      btn('Continue', () => { if (!t.done) finishTournament(c, t); persist(); collectTournament(); }, { cls: 'primary' }));
  }

  const el = h('div', { class: 'screen panel-screen' },
    h('div', { class: 'panel wide tall' },
      h('div', { class: 'panel-head' }, h('div', null, h('div', { class: 'hub-week' }, `${weekLabel(c)} · ${info.name}`), h('h1', null, t.name)),
        h('div', { class: 'head-actions' }, btn('Hub', () => { persist(); showMainMenu(); }, { cls: 'ghost', hotkey: 'Esc' }))),
      h('div', { class: 'tour-grid' }, h('div', { class: 'scroll bracket-wrap' }, bracket), side)));
  screens.show({ el, onBack: () => showMainMenu() });
}

function careerFormat(c: Career, t: Tournament) {
  return formatFor(t.tier, t.rounds[t.rounds.length - 1].length, save.settings.matchLength);
}

function playCareerMatch(oppId: string) {
  const c = save.career!;
  const t = c.tournament!;
  const scene = preMatchScene(c, oppId);
  persist();
  const go = () => {
    const opp = careerOpponent(c, oppId)!;
    const brain = oppId === 'kai' ? new Brain(c.rivalBrain) : new Brain();
    const f = careerFormat(c, t);
    const left = t.rounds[t.rounds.length - 1].length;
    const cfg = { me: c.player, opp, format: f, seed: (Date.now() & 0xffffff) | 1, aiLevel: c.difficulty * (oppId === 'zhao' ? 1.08 : 1), brain, title: `${t.name} · ${roundTitle(left)}` };
    showPreMatch(cfg, () => {
      const session = runMatch(cfg, r => onCareerResult(oppId, r), () => { app.endSession(); onCareerForfeit(oppId); });
      session.m.athletes[0].stamina = 0.55 + 0.45 * (c.energy / 100);
    }, () => showTournament());
  };
  if (scene) playScenes([scene], go); else go();
}

function onCareerResult(oppId: string, r: SessionResult) {
  const c = save.career!;
  const t = c.tournament!;
  const won = r.won;
  const elo = recordMatch(c, oppId, won);
  const xp = matchXp(t.tier, won, r.stats.won, r.stats.points);
  const levels = addXp(c, xp);
  const games = r.m.score.games[0] + r.m.score.games[1];
  c.energy = Math.max(0, c.energy - (8 + games * 3));
  const scoreText = `${r.m.score.games[0]}-${r.m.score.games[1]} (${r.m.score.history.map(g => g.join('-')).join(', ')})`;
  const st = r.stats;
  c.matchLog.unshift({ week: c.week, opp: oppId, oppName: nameOf(c, oppId), won, score: scoreText, event: t.name, pointsWon: st.won, pointsPlayed: st.points,
    servePct: st.serveN ? st.serveWon / st.serveN : 0, recvPct: st.recvN ? st.recvWon / st.recvN : 0, winners: st.winners, errors: st.unforced, avgRally: st.avgRally, readErr: st.meanAbsReadErr });
  if (c.matchLog.length > 200) c.matchLog.pop();
  advanceRound(c, t, won, scoreText);
  persist();
  if (levels) sfx.ui('level');
  const extra = h('div', { class: 'career-reward' },
    h('span', null, `Rating ${elo.before} → `, h('b', { class: elo.after >= elo.before ? 'up' : 'down' }, String(elo.after))),
    h('span', null, `+${xp} XP`), levels ? h('span', { class: 'up' }, `LEVEL UP ×${levels} (+${levels * POINTS_PER_LEVEL} attribute points)`) : null,
    h('span', null, `Energy ${Math.round(c.energy)}%`));
  showPostMatch(r, () => {
    const scenes = postMatchScenes(c, oppId, won);
    persist();
    playScenes(scenes, () => showHub());
  }, extra);
}

function onCareerForfeit(oppId: string) {
  const c = save.career!;
  const t = c.tournament!;
  recordMatch(c, oppId, false);
  c.energy = Math.max(0, c.energy - 6);
  advanceRound(c, t, false, 'retired');
  persist();
  showHub();
}

function simCareerMatch(oppId: string) {
  const c = save.career!;
  const t = c.tournament!;
  const f = careerFormat(c, t);
  const s = simMatch(attrRating(c.player), ratingOf(c, oppId), f.bestOf, new Rng((Date.now() & 0xffff) + c.week));
  const elo = recordMatch(c, oppId, s.aWins);
  const xp = Math.round(matchXp(t.tier, s.aWins, 0, 0) / 2);
  const levels = addXp(c, xp);
  c.energy = Math.max(0, c.energy - 8);
  c.matchLog.unshift({ week: c.week, opp: oppId, oppName: nameOf(c, oppId), won: s.aWins, score: `${s.score} (sim)`, event: t.name, pointsWon: 0, pointsPlayed: 0, servePct: 0, recvPct: 0, winners: 0, errors: 0, avgRally: 0, readErr: 0 });
  advanceRound(c, t, s.aWins, s.score);
  persist();
  toast(`${s.aWins ? 'Won' : 'Lost'} ${s.score} vs ${nameOf(c, oppId)} · rating ${elo.before}→${elo.after} · +${xp} XP${levels ? ' · LEVEL UP' : ''}`, s.aWins ? 'good' : 'bad');
  showTournament();
}

function collectTournament() {
  const c = save.career!;
  const t = c.tournament!;
  if (!t.done) finishTournament(c, t);
  const rw = tournamentReward(t);
  c.rankingResults.push({ week: c.week, points: rw.points, event: t.name });
  c.money += rw.prize;
  const bonus = Math.round(TIERS[t.tier].xp * (rw.result === 'Champion' ? 1.5 : 0.3));
  const levels = addXp(c, bonus);
  const champ = t.rounds[t.rounds.length - 1][0];
  const wasFinals = t.tier === 'finals';
  c.tournament = null;
  advanceWeek(c, false);
  persist();
  const scenes: Scene[] = [];
  if (!c.flags.first_event) { c.flags.first_event = true; scenes.push(SCENES.first_event); }
  if (wasFinals) scenes.push(rw.result === 'Champion' ? SCENES.champion : SCENES.finals_lost);
  persist();
  const el = h('div', { class: 'screen panel-screen' },
    h('div', { class: 'panel small result-panel' },
      h('div', { class: 'ev-tier' }, t.name.toUpperCase()),
      h('h1', null, rw.result),
      h('div', { class: 'stat-grid' }, stat('Ranking points', `+${rw.points}`), stat('Prize money', `$${rw.prize.toLocaleString()}`), stat('Bonus XP', `+${bonus}`)),
      levels ? h('div', { class: 'up' }, `Level up! +${levels * POINTS_PER_LEVEL} attribute points`) : null,
      h('p', { class: 'note' }, `Champion: ${nameOf(c, champ)}. You are now world No. ${playerRank(c)} with ${playerPoints(c)} points.`),
      h('div', { class: 'menu-list' }, btn('Continue', () => playScenes(scenes, () => showHub()), { cls: 'primary' }))));
  screens.show({ el, onBack: () => playScenes(scenes, () => showHub()) });
}

// ------------------------------------------------------------------ player & equipment

function showPlayer() {
  const c = save.career!;
  const p = c.player;
  const body = h('div', { class: 'player-grid' });
  const render = () => {
    clear(body);
    const attrs = h('div', { class: 'card' }, h('div', { class: 'card-title' }, `Attributes · ${c.attrPoints} points available`),
      ...ATTR_KEYS.map((k: AttrKey) => h('div', { class: 'attr-row' },
        h('span', { class: 'attr-k' }, ATTR_LABEL[k]), bar(p.attrs[k], 100), h('b', null, String(p.attrs[k])),
        (c.attrProgress[k] ?? 0) ? h('span', { class: 'attr-prog' }, `+${c.attrProgress[k]}%`) : h('span', { class: 'attr-prog' }),
        btn(`+ (${attrCost(p.attrs[k])})`, () => { if (spendPoint(c, k)) { persist(); render(); } }, { disabled: c.attrPoints < attrCost(p.attrs[k]) || p.attrs[k] >= 99, cls: 'tiny' }))),
      h('p', { class: 'note' }, 'Forehand/Backhand: stroke precision per wing. Serve: serve precision & spin. Receive/Read: spin-reading accuracy. Footwork: speed & reach. Spin, Power, Control, Stamina, Mental (pressure points).'));
    const equip = h('div', { class: 'card' }, h('div', { class: 'card-title' }, `Equipment · $${c.money.toLocaleString()}`),
      h('div', { class: 'kv' }, h('span', null, 'Forehand rubber'), h('b', null, p.fh.name)),
      h('div', { class: 'kv' }, h('span', null, 'Backhand rubber'), h('b', null, p.bh.name)),
      h('div', { class: 'kv' }, h('span', null, 'Blade'), h('b', null, p.blade.name)),
      h('div', { class: 'col-title', style: 'margin-top:14px' }, 'Rubbers'),
      ...RUBBERS.map(r => {
        const own = c.owned.includes(r.id);
        return h('div', { class: 'shop-row' },
          h('div', { class: 'shop-info' }, h('b', null, r.name), h('span', { class: 'dim' }, ` · speed ${r.speed.toFixed(2)} · spin ${r.spin.toFixed(2)} · control ${r.control.toFixed(2)}`), h('div', { class: 'row-hint' }, r.blurb)),
          own ? h('div', { class: 'shop-act' },
            btn('FH', () => { p.fh = rubber(r.id); persist(); render(); }, { cls: `tiny ${p.fh.id === r.id ? 'primary' : ''}` }),
            btn('BH', () => { p.bh = rubber(r.id); persist(); render(); }, { cls: `tiny ${p.bh.id === r.id ? 'primary' : ''}` }))
            : btn(`Buy $${r.price}`, () => buy(r.id, r.price), { cls: 'tiny', disabled: c.money < r.price }));
      }),
      h('div', { class: 'col-title', style: 'margin-top:14px' }, 'Blades'),
      ...BLADES.map(b => {
        const own = c.owned.includes(b.id);
        return h('div', { class: 'shop-row' },
          h('div', { class: 'shop-info' }, h('b', null, b.name), h('span', { class: 'dim' }, ` · speed ${b.speed.toFixed(2)} · control ${b.control.toFixed(2)}`), h('div', { class: 'row-hint' }, b.blurb)),
          own ? btn(p.blade.id === b.id ? 'Equipped' : 'Equip', () => { p.blade = blade(b.id); persist(); render(); }, { cls: `tiny ${p.blade.id === b.id ? 'primary' : ''}` })
            : btn(`Buy $${b.price}`, () => buy(b.id, b.price), { cls: 'tiny', disabled: c.money < b.price }));
      }));
    body.append(h('div', null, h('div', { class: 'card' }, radar(300, ATTR_KEYS.map(k => ATTR_LABEL[k].split(' ')[0]), ATTR_KEYS.map(k => p.attrs[k]))), attrs), equip);
  };
  const buy = (id: string, price: number) => { if (c.money >= price && !c.owned.includes(id)) { c.money -= price; c.owned.push(id); persist(); sfx.ui('level'); render(); } };
  render();
  const el = h('div', { class: 'screen panel-screen' }, h('div', { class: 'panel wide tall' },
    h('div', { class: 'panel-head' }, h('h1', null, 'Player & Equipment'), btn('Back', () => showHub(), { cls: 'primary', hotkey: 'Esc' })),
    h('div', { class: 'scroll pm-body' }, body)));
  screens.show({ el, onBack: () => showHub() });
}

// ------------------------------------------------------------------ ranking, dossier, log

function showRanking() {
  const c = save.career!;
  const rows = rankingTable(c);
  const ranks = c.ratingHistory.filter(r => r.rank > 0);
  const el = h('div', { class: 'screen panel-screen' }, h('div', { class: 'panel wide tall' },
    h('div', { class: 'panel-head' }, h('h1', null, 'World Ranking'), btn('Back', () => showHub(), { cls: 'primary', hotkey: 'Esc' })),
    h('div', { class: 'rank-grid' },
      h('div', { class: 'scroll pm-body' }, h('table', { class: 'data' },
        h('thead', null, h('tr', null, ...['#', '', 'Player', 'Style', 'Rating', 'Points'].map(x => h('th', null, x)))),
        h('tbody', null, ...rows.map((r, i) => h('tr', { class: r.isPlayer ? 'me-row' : r.id === 'kai' ? 'rival-row' : '' },
          h('td', null, String(i + 1)), h('td', null, flag(r.nation)), h('td', null, r.name), h('td', { class: 'dim' }, r.isPlayer ? STYLE_INFO[c.player.style].name : STYLE_INFO[npcById(r.id)!.style].name),
          h('td', null, String(r.rating)), h('td', null, String(r.points))))))),
      h('div', null,
        ranks.length > 2 ? h('div', { class: 'card' }, lineChart(420, 200, [{ values: ranks.map(r => -r.rank), color: C.me, fill: false }], { title: 'Your world rank over time', yFmt: v => `#${Math.round(-v)}` })) : null,
        h('div', { class: 'card' }, h('div', { class: 'note' }, 'Ranking = sum of your best 8 tournament results in the last 52 weeks. Points per tier (winner): Club 20 · Regional 60 · Contender 150 · Star 300 · Champions 600 · Masters 1000 · Finals 1500. Losing finalists get 70%, semi-finalists 45%, quarter-finalists 25%.'),
          h('div', { class: 'note' }, 'Rating is an Elo number (K = 28): it moves after every match by how surprising the result was.'))))));
  screens.show({ el, onBack: () => showHub() });
}

function showDossier() {
  const c = save.career!;
  const brain = new Brain(c.rivalBrain);
  const h2h = c.h2h.kai ?? { w: 0, l: 0 };
  const vsKai = c.matchLog.filter(m => m.opp === 'kai');
  const el = h('div', { class: 'screen panel-screen' }, h('div', { class: 'panel wide tall' },
    h('div', { class: 'panel-head' }, h('div', null, h('div', { class: 'hub-week' }, 'RIVAL DOSSIER'), h('h1', null, 'Kai Varga')), btn('Back', () => showHub(), { cls: 'primary', hotkey: 'Esc' })),
    h('div', { class: 'scroll pm-body' },
      h('div', { class: 'stat-grid wide' }, stat('Head to head', `${h2h.w}-${h2h.l}`), stat('Kai rating', String(ratingOf(c, 'kai'))), stat('Kai rank', `#${rankingTable(c).findIndex(r => r.id === 'kai') + 1}`),
        stat('Matches in his model', String(c.rivalBrain.matches))),
      vsKai.length ? h('table', { class: 'data', style: 'margin:12px 0' }, h('thead', null, h('tr', null, ...['Week', 'Event', 'Result', 'Score', 'Serve %', 'Receive %'].map(x => h('th', null, x)))),
        h('tbody', null, ...vsKai.map(m => h('tr', null, h('td', null, String((m.week % 52) + 1)), h('td', null, m.event), h('td', { class: m.won ? 'up' : 'down' }, m.won ? 'W' : 'L'), h('td', null, m.score),
          h('td', null, m.pointsPlayed ? fmtPct(m.servePct) : '–'), h('td', null, m.pointsPlayed ? fmtPct(m.recvPct) : '–'))))) : null,
      brainTab(brain, 'Kai Varga'))));
  screens.show({ el, onBack: () => showHub() });
}

function showLog() {
  const c = save.career!;
  const L = c.matchLog;
  const played = L.filter(m => m.pointsPlayed > 0).slice().reverse();
  const el = h('div', { class: 'screen panel-screen' }, h('div', { class: 'panel wide tall' },
    h('div', { class: 'panel-head' }, h('h1', null, 'Match Log'), btn('Back', () => showHub(), { cls: 'primary', hotkey: 'Esc' })),
    h('div', { class: 'scroll pm-body' },
      played.length >= 3 ? h('div', { class: 'pm-grid' },
        h('div', { class: 'card' }, lineChart(520, 190, [{ values: played.map(m => m.servePct), color: C.me, label: 'serve points won' }, { values: played.map(m => m.recvPct), color: C.warn, label: 'receive points won' }], { title: 'Serve vs receive, match by match', yMin: 0, yMax: 1, ref: 0.5, yFmt: v => `${Math.round(v * 100)}%` })),
        h('div', { class: 'card' }, lineChart(520, 190, [{ values: played.map(m => m.readErr * 60 / (2 * Math.PI)), color: C.back, label: 'mean spin-read error (rpm)' }], { title: 'Spin reading trend', yMin: 0 }))) : null,
      h('table', { class: 'data' }, h('thead', null, h('tr', null, ...['Wk', 'Event', 'Opponent', '', 'Score', 'Pts', 'Winners', 'UE', 'Avg rally'].map(x => h('th', null, x)))),
        h('tbody', null, ...L.map(m => h('tr', null, h('td', null, String((m.week % 52) + 1)), h('td', null, m.event), h('td', null, m.oppName), h('td', { class: m.won ? 'up' : 'down' }, m.won ? 'W' : 'L'),
          h('td', null, m.score), h('td', null, m.pointsPlayed ? `${m.pointsWon}/${m.pointsPlayed}` : '–'), h('td', null, m.pointsPlayed ? String(m.winners) : '–'), h('td', null, m.pointsPlayed ? String(m.errors) : '–'),
          h('td', null, m.pointsPlayed ? m.avgRally.toFixed(1) : '–'))))))));
  screens.show({ el, onBack: () => showHub() });
}
