// Title, main menu, quick match, settings, pause and timeout screens.

import { h, btn, segmented, slider, toggle, row, screens, clear, Screen, fmtPct } from '../dom';
import { app } from '../../app';
import { save, persist, ASSIST_PRESETS, AssistPreset } from '../../game/state';
import { sfx } from '../../audio/sfx';
import { STORY, FIELD, npcProfile, NPCDef, eloExpected } from '../../game/roster';
import { makeProfile, overall } from '../../engine/profiles';
import { ATTR_KEYS, ATTR_LABEL, RUBBER_TYPE_LABEL, STYLE_INFO, StyleId, AthleteProfile } from '../../engine/types';
import { MatchFormat } from '../../engine/rules';
import { matchProb, priorFromRatings } from '../../engine/winprob';
import { radar } from '../charts';
import { flag } from '../hud';
import { showPostMatch } from './postmatch';
import { computeStats, coachInsights } from '../../game/analytics';
import { MatchSession, SessionConfig, SessionHooks } from '../../game/session';
import { showCareer } from './career';
import { showTraining } from './training';
import { showSpinLab } from './spinlab';
import { showAcademy } from './academy';
import { startTutorial } from './tutorial';
import { showPreMatch, equipmentTable, rubberAdvice } from './prematch';
import { headToHead, recordQuickMatch } from '../../game/h2h';
import { Brain, AIController } from '../../engine/ai';

export const isElectron = () => typeof navigator !== 'undefined' && /Electron/i.test(navigator.userAgent);

// ------------------------------------------------------------------ title

export function showTitle() {
  app.startDemo();
  const el = h('div', { class: 'screen title-screen' },
    h('div', { class: 'logo' }, h('div', { class: 'logo-main' }, 'SPIN', h('span', null, 'THEORY')), h('div', { class: 'logo-sub' }, 'TABLE TENNIS · MEASURED')),
    h('div', { class: 'press' }, 'Press any key or click to start'),
    h('div', { class: 'title-foot' }, 'Physics-driven rallies · a rival who learns · your game in numbers'));
  const go = () => { sfx.ensure(); sfx.ui('select'); sfx.startMusic(); showMainMenu(); };
  el.addEventListener('click', go);
  screens.show({ el, onKey: () => { go(); return true; } });
}

// ------------------------------------------------------------------ main menu

export function showMainMenu() {
  app.startDemo();
  const c = save.career;
  const items = h('div', { class: 'menu-list' },
    btn('Learn to Play', () => startTutorial(), { sub: save.tutorialDone ? 'Replay the two-minute lesson' : 'New here? Two minutes with the ball-machine coach', cls: save.tutorialDone ? 'big' : 'big hl' }),
    btn(c ? 'Continue Career' : 'Career', () => showCareer(), { sub: c ? `${c.player.name} · Season ${c.season}, week ${c.week % 52 + 1}` : 'From club player to world No. 1 — and a rival who studies you', cls: 'big' }),
    btn('Quick Match', () => showQuickMatch(), { sub: 'Pick an opponent, format and difficulty', cls: 'big' }),
    btn('Training Center', () => showTraining(), { sub: 'Drills with scores, charts and a ball-machine coach', cls: 'big' }),
    btn('Spin Lab', () => showSpinLab(), { sub: 'Interactive physics: Magnus, drag, bounce, rubbers', cls: 'big' }),
    btn('Academy', () => showAcademy(), { sub: 'Technique, rules, tactics, history & champions data', cls: 'big' }),
    btn('Settings', () => showSettings(() => showMainMenu()), { cls: 'big' }),
    isElectron() ? btn('Quit', () => { const d = (window as any).desktop; if (d) d.quit(); else window.close(); }, { cls: 'big dim' }) : null,
  );
  const el = h('div', { class: 'screen main-menu' },
    h('div', { class: 'menu-side' },
      h('div', { class: 'logo small' }, h('div', { class: 'logo-main' }, 'SPIN', h('span', null, 'THEORY'))),
      items,
      h('div', { class: 'menu-foot' }, 'Arrows / mouse to navigate · Enter to select · Esc back')),
  );
  screens.show({ el });
}

// ------------------------------------------------------------------ quick match

const QUICK_FORMATS: { label: string; f: MatchFormat }[] = [
  { label: '1 game', f: { bestOf: 1, pointsPerGame: 11 } },
  { label: 'Best of 3', f: { bestOf: 3, pointsPerGame: 11 } },
  { label: 'Best of 5', f: { bestOf: 5, pointsPerGame: 11 } },
  { label: 'Best of 7', f: { bestOf: 7, pointsPerGame: 11 } },
];

export function quickPlayer(level: number, style: StyleId): AthleteProfile {
  if (save.career) return save.career.player;
  return makeProfile({ id: 'you', name: 'You', short: 'YOU', nation: 'TUR', style, level, hand: 1, rating: Math.round(1000 + (level - 20) * 20),
    looks: { shirt: '#0ea5e9', trim: '#ffffff', shorts: '#111827', hair: '#3b2618', hairStyle: 0, skin: '#e0ac69', height: 1.78 } });
}

export function showQuickMatch() {
  const opps: NPCDef[] = [STORY.kai, STORY.oskar, STORY.ren, STORY.zhao, ...FIELD].sort((a, b) => a.rating - b.rating);
  let oppIdx = Math.max(0, opps.findIndex(o => o.id === 'kai'));
  let fmt = 1;
  let level = save.career ? 0 : 55;
  let style: StyleId = 'looper';
  let aiLevel = 1;
  const detail = h('div', { class: 'qm-detail' });
  const list = h('div', { class: 'opp-list' });

  const render = () => {
    clear(list);
    opps.forEach((o, i) => {
      const b = h('button', { class: `card-btn opp ${i === oppIdx ? 'on' : ''}` }, flag(o.nation), h('span', { class: 'opp-name' }, o.name), h('span', { class: 'opp-style' }, STYLE_INFO[o.style].name), h('span', { class: 'opp-rating' }, String(o.rating)),
        o.story ? h('span', { class: 'tag' }, 'STORY') : null);
      b.addEventListener('click', () => { oppIdx = i; sfx.ui('move'); render(); });
      b.addEventListener('focus', () => { if (oppIdx !== i) { oppIdx = i; renderDetail(); list.querySelectorAll('.opp').forEach((x, k) => x.classList.toggle('on', k === i)); } });
      list.appendChild(b);
    });
    renderDetail();
    requestAnimationFrame(() => list.querySelector<HTMLElement>('.opp.on')?.scrollIntoView({ block: 'center' }));
  };
  const renderDetail = () => {
    clear(detail);
    const o = opps[oppIdx];
    const op = npcProfile(o);
    const me = quickPlayer(level, style);
    const pr = priorFromRatings(me.rating, op.rating);
    const f = QUICK_FORMATS[fmt].f;
    const wp = matchProb(pr.pa, pr.pb, { games: [0, 0], points: [0, 0], format: f, firstServer: 0 }) * 0.5 + matchProb(pr.pa, pr.pb, { games: [0, 0], points: [0, 0], format: f, firstServer: 1 }) * 0.5;
    detail.append(
      h('div', { class: 'scout-head' }, flag(o.nation), h('div', null, h('div', { class: 'scout-name' }, o.name), h('div', { class: 'scout-sub' }, `${STYLE_INFO[o.style].name} · ${o.hand === 1 ? 'right' : 'left'}-handed · rating ${o.rating}`))),
      o.bio ? h('p', { class: 'scout-bio' }, o.bio) : h('p', { class: 'scout-bio' }, STYLE_INFO[o.style].desc),
      h('div', { class: 'scout-grid' },
        radar(220, ATTR_KEYS.map(k => ATTR_LABEL[k].split(' ')[0]), ATTR_KEYS.map(k => me.attrs[k]), ATTR_KEYS.map(k => op.attrs[k])),
        h('div', { class: 'scout-stats' },
          h('div', { class: 'kv' }, h('span', null, 'Pre-match win probability'), h('b', null, fmtPct(wp))),
          h('div', { class: 'kv' }, h('span', null, 'Elo expected score'), h('b', null, fmtPct(eloExpected(me.rating, op.rating)))),
          h('div', { class: 'kv' }, h('span', null, 'Point on your serve'), h('b', null, fmtPct(pr.pa))),
          h('div', { class: 'kv' }, h('span', null, 'Point on their serve'), h('b', null, fmtPct(pr.pb))),
          h('div', { class: 'kv' }, h('span', null, 'Head to head'), h('b', null, (x => x.w + x.l ? `${x.w} – ${x.l}` : 'first meeting')(headToHead(save, o.id)))),
          h('div', { class: 'kv' }, h('span', null, 'Forehand / backhand rubber'), h('b', null, `${RUBBER_TYPE_LABEL[op.fh.type]} / ${RUBBER_TYPE_LABEL[op.bh.type]}`)),
          h('div', { class: 'kv' }, h('span', null, 'Blade'), h('b', null, op.blade.name)),
          h('div', { class: 'legend' }, h('i', { style: 'background:var(--me)' }), 'You  ', h('i', { style: 'background:var(--opp)' }), o.name.split(' ')[0]),
        )),
      h('p', { class: 'note' }, 'Win probability: an exact Markov chain over ITTF scoring, seeded with rating-based point probabilities.'),
    );
  };

  const settings = h('div', { class: 'qm-settings' },
    row('Format', segmented(QUICK_FORMATS.map((q, i) => ({ value: i, label: q.label })), fmt, v => { fmt = v; renderDetail(); })),
    row('AI sharpness', segmented([{ value: 0.75, label: 'Relaxed' }, { value: 0.9, label: 'Steady' }, { value: 1, label: 'Sharp' }, { value: 1.15, label: 'Ruthless' }], aiLevel, v => { aiLevel = v; })),
    save.career ? row('You play as', h('div', { class: 'note' }, `${save.career.player.name} (career profile, overall ${overall(save.career.player.attrs)})`)) :
      row('Your level', slider(25, 90, 1, level, v => { level = v; renderDetail(); }, v => `${v} · ${v < 40 ? 'club' : v < 60 ? 'league' : v < 75 ? 'national' : 'pro'}`)),
    save.career ? null : row('Your style', segmented((['looper', 'allround', 'hitter', 'penhold', 'chopper', 'blocker'] as StyleId[]).map(s => ({ value: s, label: STYLE_INFO[s].name.split(' ').slice(-1)[0] })), style, v => { style = v; renderDetail(); })),
    row('Difficulty', presetSelector()),
  );

  const start = () => {
    const o = opps[oppIdx];
    const cfg: SessionConfig = { me: quickPlayer(level, style), opp: npcProfile(o), format: QUICK_FORMATS[fmt].f, seed: (Date.now() & 0xffffff) | 1, aiLevel, title: 'Quick Match', brain: new Brain() };
    showPreMatch(cfg, () => runMatch(cfg, r => { save.quickPlayed++; recordQuickMatch(save, r); persist(); showPostMatch(r, () => showQuickMatch()); }), () => showQuickMatch());
  };

  const el = h('div', { class: 'screen panel-screen' },
    h('div', { class: 'panel wide' },
      h('div', { class: 'panel-head' }, h('h1', null, 'Quick Match'), h('div', { class: 'head-actions' }, btn('Back', () => showMainMenu(), { cls: 'ghost', hotkey: 'Esc' }), btn('Play', start, { cls: 'primary', hotkey: 'Enter' }))),
      h('div', { class: 'qm-grid' }, h('div', { class: 'qm-col' }, h('div', { class: 'col-title' }, 'Opponent'), list), h('div', { class: 'qm-col' }, detail, settings)),
    ));
  render();
  screens.show({ el, onBack: () => showMainMenu(), onKey: e => {
    if (e.key === 'Enter' && (document.activeElement as HTMLElement | null)?.classList.contains('opp')) { start(); return true; }
    return false;
  } });
}

/** Dev/test entry: ?qm=<oppId>&auto=1&bo=1 jumps straight into a match (auto = AI plays for you). */
export function debugQuick(oppId: string, auto: boolean, bestOf: 1 | 3 | 5 | 7) {
  const o = [STORY.kai, STORY.oskar, STORY.ren, STORY.zhao, ...FIELD].find(x => x.id === oppId) ?? STORY.kai;
  const cfg: SessionConfig = { me: quickPlayer(60, 'looper'), opp: npcProfile(o), format: { bestOf, pointsPerGame: 11 }, seed: 12345, aiLevel: 1, title: 'Test Match', brain: new Brain() };
  if (auto) cfg.meController = new AIController({ level: 1, seed: 99 });
  sfx.ensure();
  runMatch(cfg, r => showPostMatch(r, () => showMainMenu()));
}

function presetSelector(): HTMLElement {
  const wrap = h('div', { class: 'preset' });
  const desc = h('div', { class: 'row-hint' });
  const set = (p: AssistPreset) => {
    save.settings.preset = p;
    if (p !== 'custom') {
      const pr = ASSIST_PRESETS[p];
      save.settings.assists = { ...pr.assists }; save.settings.tempo = pr.tempo; save.settings.spinVision = pr.spinVision; save.settings.showLanding = pr.showLanding;
      desc.textContent = pr.desc;
    } else desc.textContent = 'Your own mix (see Settings).';
    persist();
  };
  wrap.append(segmented<AssistPreset>([{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }, { value: 'pro', label: 'Pro' }, ...(save.settings.preset === 'custom' ? [{ value: 'custom' as const, label: 'Custom' }] : [])], save.settings.preset, set), desc);
  desc.textContent = save.settings.preset !== 'custom' ? ASSIST_PRESETS[save.settings.preset].desc : 'Your own mix (see Settings).';
  return wrap;
}

// ------------------------------------------------------------------ running a match (pause / timeout plumbing)

export function runMatch(cfg: SessionConfig, onDone: (r: import('../../game/session').SessionResult) => void, onQuit?: () => void, extra: Partial<SessionHooks> = {}): MatchSession {
  screens.show(null);
  // test hook: let the AI play the human side (used by automated play-throughs)
  if ((window as any).__autoHuman && !cfg.meController) cfg = { ...cfg, meController: new AIController({ level: 1, seed: 3 }) };
  let session: MatchSession;
  session = app.startMatch(cfg, {
    onEnd: r => { app.endSession(); app.startDemo(); onDone(r); },
    onPause: () => { if (!session.paused) showPause(session, onQuit ?? (() => { app.endSession(); showMainMenu(); })); },
    onTimeout: () => showTimeout(session),
    ...extra,
  });
  return session;
}

export function showPause(session: MatchSession, onQuit: () => void) {
  session.setPaused(true);
  const resume = () => { screens.show(null); session.setPaused(false); };
  const el = h('div', { class: 'screen overlay' },
    h('div', { class: 'panel small' },
      h('h1', null, 'Paused'),
      h('div', { class: 'note' }, `${session.cfg.title} · ${session.m.score.label()}`),
      h('div', { class: 'menu-list' },
        btn('Resume', resume, { hotkey: 'Esc' }),
        btn('Settings', () => showSettings(() => showPause(session, onQuit), true)),
        btn('Controls and special shots', () => showControls(() => showPause(session, onQuit))),
        session.cfg.practice ? null : btn('Blades and rubbers', () => showEquipment(session, () => showPause(session, onQuit))),
        session.cfg.practice ? btn('End session', () => session.finish(true)) : btn('Forfeit & quit', () => { session.setPaused(false); session.ended = true; onQuit(); }, { cls: 'danger' }),
      )));
  screens.show({ el, onBack: resume });
}

function showEquipment(session: MatchSession, back: () => void) {
  const [a, b] = session.m.athletes;
  screens.show({ el: h('div', { class: 'screen overlay' }, h('div', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h1', null, 'Blades and rubbers'), btn('Back', back, { cls: 'primary', hotkey: 'Esc' })), equipmentTable(a.profile, b.profile), ...rubberAdvice(b.profile))), onBack: back });
}

/** ITTF: one timeout of up to 1 minute per player per match. We use it for a live analytics briefing. */
export function showTimeout(session: MatchSession) {
  session.setPaused(true);
  const st = computeStats(session.m.points, 0);
  const ins = coachInsights(st).slice(0, 4);
  let left = 60;
  const timer = h('div', { class: 'timeout-timer' }, '1:00');
  const resume = () => { stop(); screens.show(null); session.setPaused(false); session.hud?.message('PLAY', 'timeout over', 'info', 1); };
  const stop = app.onFrame(dt => {
    left -= dt;
    timer.textContent = `0:${String(Math.max(0, Math.ceil(left))).padStart(2, '0')}`;
    if (left <= 0) resume();
  });
  const opp = session.m.athletes[1].profile;
  const brain = (session.ai as { brain?: Brain }).brain;
  const tendencies: HTMLElement[] = [];
  if (brain) {
    const z = Object.entries(brain.data.zones).map(([k, v]) => ({ k, m: v[0] / (v[0] + v[1]), n: v[0] + v[1] - 2 })).filter(x => x.n >= 2).sort((a, b) => b.m - a.m);
    if (z[0]) tendencies.push(h('li', null, `${opp.short} has learned to target your `, h('b', null, zoneName(z[0].k)), ` (success estimate ${fmtPct(z[0].m)} after ${Math.round(z[0].n)} tries).`));
  }
  const el = h('div', { class: 'screen overlay' },
    h('div', { class: 'panel' },
      h('div', { class: 'panel-head' }, h('h1', null, 'Timeout'), timer),
      h('div', { class: 'note' }, `Coach Henrik and analyst Selim, live from the bench. Score ${session.m.score.label()}.`),
      h('div', { class: 'kv-row' },
        kv('Points won', `${st.won}/${st.points}`), kv('On serve', st.serveN ? fmtPct(st.serveWon / st.serveN) : '–'), kv('On receive', st.recvN ? fmtPct(st.recvWon / st.recvN) : '–'),
        kv('Unforced errors', String(st.unforced)), kv('Winners', String(st.winners)), kv('Win prob.', fmtPct(session.winProb[session.winProb.length - 1] ?? 0.5))),
      h('div', { class: 'insights' }, ...(ins.length ? ins : [{ kind: 'tip', title: 'Not enough data yet', text: 'Play a few more points — the model needs evidence.', weight: 0 }]).map(i =>
        h('div', { class: `insight ${i.kind}` }, h('div', { class: 'ins-title' }, i.title), h('div', { class: 'ins-text' }, i.text)))),
      tendencies.length ? h('ul', { class: 'tendencies' }, ...tendencies) : null,
      h('div', { class: 'menu-list row-list' }, btn('Back to the table', resume, { cls: 'primary', hotkey: 'Esc' })),
    ));
  screens.show({ el, onBack: resume, destroy: stop });
}

export const zoneName = (k: string) => ({ fhLong: 'deep forehand', midLong: 'deep elbow (crossover point)', bhLong: 'deep backhand', fhShort: 'short forehand', midShort: 'short middle', bhShort: 'short backhand' } as Record<string, string>)[k] ?? k;
const kv = (k: string, v: string) => h('div', { class: 'kv-box' }, h('div', { class: 'kv-v' }, v), h('div', { class: 'kv-k' }, k));

// ------------------------------------------------------------------ settings

export function showSettings(back: () => void, inMatch = false) {
  const s = save.settings;
  const apply = () => { s.preset = 'custom'; app.applySettings(); };
  const el = h('div', { class: `screen ${inMatch ? 'overlay' : 'panel-screen'}` },
    h('div', { class: 'panel' },
      h('div', { class: 'panel-head' }, h('h1', null, 'Settings'), btn('Done', () => { persist(); back(); }, { cls: 'primary', hotkey: 'Esc' })),
      h('div', { class: 'settings-grid' },
        h('div', null,
          h('div', { class: 'col-title' }, 'Gameplay'),
          row('Difficulty', presetSelector()),
          row('Automatic soft return', toggle(s.assists.autoReturn, v => { s.assists.autoReturn = v; apply(); }), 'Easy: if you are in place but press nothing, the ball still goes back gently'),
          row('Recover after your shot', toggle(s.assists.recover, v => { s.assists.recover = v; apply(); }), 'after you hit, the player steps back to the ready position. Running to the ball is always up to you'),
          row('Footwork ring', toggle(s.assists.guide, v => { s.assists.guide = v; apply(); }), 'shows on the floor where to stand for the next ball'),
          row('Timing assist (Pro)', toggle(s.assists.timing, v => { s.assists.timing = v; apply(); }), 'press early and the swing fires at the best moment'),
          row('Spin reading', segmented([{ value: 'full', label: 'Exact' }, { value: 'read', label: 'Estimated' }, { value: 'pro', label: 'Pro (none)' }], s.assists.read, v => { s.assists.read = v; apply(); }),
            'Estimated = your Receive attribute decides the error; Pro = read the stroke and set the racket angle yourself'),
          row('Game speed', slider(0.5, 1, 0.02, s.tempo, v => { s.tempo = v; apply(); }, v => `${Math.round(v * 100)}%`), '100% = real ball speed'),
          row('Spin Vision trail', toggle(s.spinVision, v => { s.spinVision = v; apply(); }), 'orange = topspin, blue = backspin, green = sidespin'),
          row('Landing prediction', toggle(s.showLanding, v => { s.showLanding = v; apply(); })),
          row('Controls overlay', toggle(s.showControls, v => { s.showControls = v; persist(); })),
          row('Match length (career)', segmented([{ value: 'quick', label: '1 game' }, { value: 'standard', label: 'Best of 3' }, { value: 'full', label: 'Real formats' }], s.matchLength, v => { s.matchLength = v; persist(); })),
        ),
        h('div', null,
          h('div', { class: 'col-title' }, 'Audio & video'),
          row('Camera', segmented([{ value: 'behind', label: 'Player' }, { value: 'high', label: 'High' }, { value: 'broadcast', label: 'TV' }], s.camera, v => { s.camera = v; if (app.session && !app.session.cfg.demo) app.session.view.opts.camera = v; persist(); })),
          row('Sound volume', slider(0, 1, 0.05, s.volume, v => { s.volume = v; app.applySettings(); }, v => `${Math.round(v * 100)}%`)),
          row('Music', slider(0, 1, 0.05, s.music, v => { s.music = v; app.applySettings(); if (v === 0) sfx.stopMusic(); }, v => `${Math.round(v * 100)}%`)),
          row('Umpire voice', toggle(s.voice, v => { s.voice = v; app.applySettings(); })),
          row('Shadows', toggle(s.shadows, v => { s.shadows = v; app.applySettings(); }), 'turn off for more FPS on laptops'),
          h('div', { class: 'note' }, `Rendering at ~${Math.round(app.fps)} FPS.`),
        ),
      )));
  screens.show({ el, onBack: () => { persist(); back(); } });
}

export function showControls(back: () => void) {
  const k = (keys: string, what: string) => h('tr', null, h('td', null, ...keys.split(' ').map(x => h('kbd', null, x))), h('td', null, what));
  const head = (t: string) => h('tr', null, h('th', { colspan: 2 }, t));
  const el = h('div', { class: 'screen overlay' },
    h('div', { class: 'panel' },
      h('div', { class: 'panel-head' }, h('h1', null, 'Controls'), btn('Back', back, { cls: 'primary', hotkey: 'Esc' })),
      h('div', { class: 'controls-grid' },
        h('table', { class: 'ctable' }, h('tbody', null,
          head('Easy and Normal'),
          k('A D', 'run to the ball: you stop at the right spot by yourself'), k('Click', 'hit exactly where you point. Point off the table and the ball goes out'), k('← ↑ →', 'or hit to the left, middle or right with the keys'),
          k('Hold', 'power: a tap is a controlled ball, a long hold a hard one. In the red zone the shot goes wild'), k('↓', 'soft return (or right click)'), k('Space', 'hit to the open side'), k('W S', 'step in / step back'),
          head('Special shots (any level, hold for power)'),
          k('F', 'smash: high balls'), k('R', 'drive: fast and flat'), k('Q', 'flick: attack a short ball over the table'), k('E', 'chop: heavy backspin from far back'), k('C', 'lob: high and deep, buys time'),
          head('Serving'),
          k('Click', 'serve exactly where you point (short or long)'), k('← ↑ →', 'or to a side, with the length from Z X'), k('1 2 3 4 5 6', 'spin: back · top · side · side-back · side-top · no-spin'), k('Z X', 'shorter / longer'), k('V', 'technique: forehand pendulum · reverse pendulum · backhand · tomahawk'),
        )),
        h('table', { class: 'ctable' }, h('tbody', null,
          head('Match'),
          k('Tab', 'camera'), k('T', 'timeout (once per match): live analytics'), k('H', 'show / hide controls'), k('Esc', 'pause'),
          head('Pro (manual controls)'),
          k('W A S D', 'move freely'), k('Shift', 'sprint'), k('Mouse', 'exact aim, on the table or off it'),
          k('LMB', 'loop: hold for power, release to swing'), k('RMB Space', 'push · block'), k('R Q F E C', 'drive · flick · smash · chop · lob'), k('Wheel', 'racket angle: open against backspin, close against topspin'),
          head('Gamepad'),
          h('tr', null, h('td', null, 'Easy / Normal'), h('td', null, 'left stick move · A hit (right stick = side) · X soft · d-pad = side')),
          h('tr', null, h('td', null, 'Pro'), h('td', null, 'sticks move / aim · A X B Y loop, push, block, smash · LB RB LT RT flick, drive, chop, sprint')),
        )),
      )));
  screens.show({ el, onBack: back });
}
