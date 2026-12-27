// Rally Beat: choosing a rally, the story, playing, the result, its settings.

import { btn, clear, h, row, screens, segmented, slider, toggle } from '../dom';
import { app } from '../../app';
import { sfx } from '../../audio/sfx';
import { CAST, loadHero } from '../../beat/hero';
import { Level, LevelInfo, loadIndex, loadLevel } from '../../beat/level';
import { BeatPlay } from '../../beat/play';
import { MODES, Run } from '../../beat/rules';
import { KEY_COLOR, KEY_GLYPH, LEVEL_PLACE, placeOf } from '../../beat/stage';
import { CHAPTERS, SHORT, Scene } from '../../beat/story';
import { Theatre } from '../../beat/theatre';
import { showMainMenu } from './menu';
import { showProRally } from './pov';

const KEY = 'spin-theory-beat', ORDER = 'DCBAS';
interface Store { mode: number; best: Record<string, { score: number; rank: string }>; seen2: Record<string, boolean>; music: number; offset: number; story: boolean; lite: boolean; flashes: boolean; rumble: boolean; memories: boolean; at: number }
const store: Store = (() => { const d: Store = { mode: 0, best: {}, seen2: {}, music: 0.55, offset: 0, story: true, lite: false, flashes: true, rumble: true, memories: true, at: 0 }; try { return { ...d, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return d; } })();
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* storage unavailable */ } };
let index: LevelInfo[] | null = null, now: BeatPlay | null = null, stageFor = '', theatre: Theatre | null = null, shown = '', visit = 0; const cache = new Map<string, Level>();
const chapter = (id: string) => CHAPTERS.find(c => c.id === id)!;
const best = (id: string, m = store.mode) => store.best[id + ':' + MODES[m].id];
const closePlay = () => { now?.dispose(); now = null; stageFor = ''; }, closeTheatre = () => { theatre?.dispose(); theatre = null; shown = ''; };
const wait = () => screens.show({ el: h('div', { class: 'screen rb-wait' }, h('div', { class: 'rb-ball' }), h('p', null, 'Setting up the hall…')) });
const paint = () => new Promise<void>(r => setTimeout(r, 40));

/** `back` leaves Rally Beat for the main menu */
const leave = () => { visit++; closePlay(); closeTheatre(); showMainMenu(); };

export async function showBeat() {
  const my = ++visit; closePlay(); wait(); try { index ??= await loadIndex(); await loadHero(); } catch { if (my === visit) screens.show({ el: h('div', { class: 'screen overlay' }, h('div', { class: 'panel small' }, h('h1', null, 'Could not load'), h('p', null, 'The players could not be loaded. Check your internet connection.'), h('div', { class: 'menu-list' }, btn('Try again', () => void showBeat(), { cls: 'big primary' }), btn('Main menu', leave, { cls: 'big' })))), onBack: leave }); return; }
  if (my !== visit) return; await paint(); if (my !== visit) return; store.at = Math.min(store.at, index.length - 1);
  const list = h('div', { class: 'rb-list' }), info = h('div', { class: 'rb-info' }), mode = h('p', { class: 'rb-modetext' }); let timer = 0;
  const scene = () => { const l = index![store.at], c = chapter(l.id); if (shown === l.id && theatre) return; theatre ??= new Theatre(); theatre.set(LEVEL_PLACE[l.id], [c.foe], true); shown = l.id; };
  const draw = (move = false) => {
    const l = index![store.at], c = chapter(l.id), d = placeOf(l.id), b = best(l.id); el.style.setProperty('--a', d.a); clear(info); mode.textContent = MODES[store.mode].text;
    info.append(h('h2', null, c.name), h('p', null, `${l.a} vs ${l.b}`), h('p', { class: 'rb-soft' }, `${l.event}, ${l.round}`), h('p', { class: 'rb-soft' }, `Against ${CAST[c.foe].name} · ${d.name} · ${Math.round(l.beats * 60 / l.bpm / MODES[store.mode].speed)} seconds`), b ? h('p', null, h('b', { class: `r${b.rank}` }, `Rank ${b.rank}`), ` · best ${b.score.toLocaleString('en-US')}`) : '');
    [...list.children].forEach((x, i) => { x.classList.toggle('on', i === store.at); const q = best(index![i].id), e = x.querySelector('em')!; e.textContent = q?.rank ?? ''; e.className = q ? 'r' + q.rank : ''; }); clearTimeout(timer); if (move) timer = window.setTimeout(() => { if (my === visit) scene(); }, 160); else scene();
  };
  index.forEach((q, i) => { const c = chapter(q.id), x = h('button', { class: 'rb-card card-btn', style: `--a:${placeOf(q.id).a}` }, h('i', null, String(i + 1)), h('span', null, h('b', null, SHORT[q.id]), h('small', null, c.name)), h('em')); const pick = () => { if (store.at !== i) { store.at = i; keep(); sfx.ui('move'); draw(true); } }; x.addEventListener('click', () => { if (store.at === i) void start(i); else pick(); }); x.addEventListener('focus', pick); list.append(x); });
  const el = h('div', { class: 'screen rb-menu' }, h('div', { class: 'rb-shade' }),
    h('div', { class: 'rb-head' }, h('div', { class: 'rb-logo' }, 'RALLY', h('span', null, 'BEAT')), btn('How to play', () => help(() => void showBeat()), { cls: 'ghost' }), btn('Settings', () => settings(() => void showBeat()), { cls: 'ghost' }), btn('Main menu', leave, { cls: 'ghost', hotkey: 'Esc' })),
    h('div', { class: 'rb-side' }, list, h('div', { class: 'rb-mode' }, segmented(MODES.map((m, i) => ({ value: i, label: m.label })), store.mode, v => { store.mode = v; keep(); draw(); }), mode)), h('div', { class: 'rb-right' }, info, btn('Play', () => void start(store.at), { cls: 'primary rb-play', hotkey: 'Enter' })));
  draw(); screens.show({ el, destroy: () => clearTimeout(timer), onKey: e => { if (e.code === 'Escape') { leave(); return true; } if (e.code === 'ArrowDown' || e.code === 'ArrowUp') { const n = (store.at + (e.code === 'ArrowDown' ? 1 : index!.length - 1)) % index!.length; (list.children[n] as HTMLElement).focus({ preventScroll: true }); return true; } if (e.code === 'Enter' && !(e.target as HTMLElement).closest?.('.ghost,.seg')) { void start(store.at); return true; } return false; } }); setTimeout(() => (list.children[store.at] as HTMLElement | undefined)?.focus({ preventScroll: true }), 40);
}

// ---------------------------------------------------------------- pages
function page(title: string, back: () => void, ...body: (HTMLElement | null)[]) { screens.show({ el: h('div', { class: 'screen overlay' }, h('div', { class: 'panel rb-page' }, h('div', { class: 'panel-head' }, h('h1', null, title), btn('Done', back, { cls: 'primary', hotkey: 'Esc' })), ...body)), onBack: back }); }
function help(back: () => void, go = false) {
  const m = MODES[store.mode], k = (g: string, c: string, t: string, s: string, on = true) => on ? h('div', { class: 'rb-key' }, h('kbd', { style: `--c:${c}` }, g), h('div', null, h('b', null, t), h('span', null, s))) : null;
  page(go ? 'Three things to know' : 'How to play', back, h('p', null, 'A real rally is played again, shot for shot. Your player moves by himself. You hit the ball: press the key of the side it flies to, just when the ring closes on the dot.'),
    k('←', KEY_COLOR.left, 'Ball on your left', 'A or F work too. On a phone: tap the left half.'), k('→', KEY_COLOR.right, 'Ball on your right', 'D or J work too. On a phone: tap the right half.'), k('↓', KEY_COLOR.down, 'Soft touch', `from ${MODES.find(x => x.soft)?.label} on`, !go || m.soft), k('↑', KEY_COLOR.up, 'Power shot', `from ${MODES.find(x => x.power)?.label} on`, !go || m.power), k('Space', KEY_COLOR.hop, 'Split step, as the opponent hits', `from ${MODES.find(x => x.hop)?.label} on`, !go || m.hop),
    h('p', null, 'The ball wears the colour of the key it needs. Miss it and you lose a heart; the opponent then serves this part of the rally again, after a count of four.'), go ? btn('Got it, serve!', back, { cls: 'primary rb-play' }) : h('p', { class: 'note' }, 'A gamepad works too: direction pad or the four buttons on the right, shoulder buttons for the split step.'));
}
function settings(back: () => void, inGame = false) {
  const set = <K extends keyof Store>(k: K) => (v: Store[K]) => { store[k] = v; keep(); };
  page('Rally Beat settings', back,
    row('Music', slider(0, 1, 0.05, store.music, set('music'), v => `${Math.round(v * 100)}%`)), row('Hit timing', slider(-0.15, 0.15, 0.01, store.offset, set('offset'), v => v === 0 ? 'normal' : `${v > 0 ? '+' : ''}${Math.round(v * 1000)} ms`), 'Bluetooth headphones? If you are always "late", move it to the right.'),
    row('Story scenes', toggle(store.story, set('story')), 'the friends before and after each rally'), row('Memories on the wall', toggle(store.memories, set('memories')), 'scenes from past training during the rally'),
    row('Flashes and impact pictures', toggle(store.flashes, set('flashes')), 'switch off if you are sensitive to flashing light'), row('Vibration', toggle(store.rumble, set('rumble')), 'phone and gamepad'), row('Simple graphics', toggle(store.lite, set('lite')), 'for slow computers: no friends at the side, no close-ups'),
    inGame ? h('p', { class: 'note' }, 'Changes to pictures and music count from the next start of a level.') : h('div', { class: 'menu-list' }, btn('Watch and play in first person', () => { visit++; closeTheatre(); void showProRally(); }, { sub: 'The older mode: eight real rallies through the player\'s eyes' })),
    h('p', { class: 'note' }, 'Shots and movement: ', h('a', { href: 'https://nimsi123.github.io/tt4d/', target: '_blank', rel: 'noopener' }, 'TT4D (ACM MM 2026)'), ', measured from WTT broadcasts, adapted, CC BY-NC-SA 4.0, non-commercial. Bodies made with MakeHuman, places photographed for Poly Haven, both CC0. All characters are inventions, not portraits of the players. Not connected with WTT or ITTF.',
      index ? h('span', null, ' The original matches: ', ...index.flatMap((l, i) => l.videos.slice(0, 1).map(([id, s]) => h('span', null, i ? ' · ' : '', h('a', { href: `https://www.youtube.com/watch?v=${id}&t=${s - 2}s`, target: '_blank', rel: 'noopener' }, SHORT[l.id]))))) : null));
}

/** a scene with the friends; `done` when it is over */
async function talk(s: Scene, done: () => void) {
  const my = ++visit; closePlay(); wait(); await paint(); if (my !== visit) return; theatre ??= new Theatre(); theatre.set(s.place, s.who); shown = ''; let i = 0, timer = 0; const name = h('b'), text = h('p'), L = s.lines;
  const end = () => { clearInterval(timer); if (my === visit) done(); };
  const el = h('div', { class: 'screen rb-talk' }, h('button', { class: 'btn ghost rb-skip' }, 'Skip', h('kbd', null, 'Esc')), h('div', { class: 'rb-box' }, name, text, h('small', null, h('kbd', null, 'Enter'), ' or click')));
  const show = () => { const q = L[i]; theatre?.say(q.who, q.mood); name.textContent = CAST[q.who].name; text.textContent = ''; let n = 0; clearInterval(timer); timer = window.setInterval(() => { n += 2; text.textContent = q.text.slice(0, n); if (n >= q.text.length) clearInterval(timer); }, 22); };
  const next = () => { if (text.textContent !== L[i].text) { clearInterval(timer); text.textContent = L[i].text; return; } sfx.ui('move'); if (++i >= L.length) end(); else show(); };
  el.addEventListener('click', e => { if ((e.target as HTMLElement).closest('.rb-skip')) end(); else next(); }); screens.show({ el, onKey: e => { if (e.code === 'Escape') { end(); return true; } if (e.code === 'Enter' || e.code === 'Space') { if (!e.repeat) next(); return true; } return false; } }); show();
}

async function start(i: number) {
  const id = index![i].id, c = chapter(id); store.at = i; sfx.ensure(); if (!cache.has(id)) { try { cache.set(id, await loadLevel(id)); } catch { void showBeat(); return; } }
  const go = () => { if (!store.seen2.help) { store.seen2.help = true; keep(); help(() => void play(i), true); } else void play(i); };
  if (store.story && !store.seen2[id]) { store.seen2[id] = true; keep(); void talk(c.before, go); } else go();
}
async function play(i: number) {
  const id = index![i].id, my = ++visit; if (now && stageFor === id) { screens.show(null); now.begin(MODES[store.mode]); return; } // the hall still stands: straight to the next count
  closePlay(); wait(); await paint(); if (my !== visit) return; closeTheatre(); await loadHero(); if (my !== visit) return;
  now = new BeatPlay(app.hudRoot, cache.get(id)!, MODES[store.mode], CAST[chapter(id).foe], { music: store.music, offset: store.offset, lite: store.lite, flashes: store.flashes, rumble: store.rumble, memories: store.memories }, { onEnd: (r, won) => finish(i, r, won), onPause: () => pause(i) }); stageFor = id; screens.show(null);
}
function pause(i: number) {
  const p = now; if (!p || p.paused) return; p.setPaused(true); const go = () => { screens.show(null); p.setPaused(false); };
  screens.show({ el: h('div', { class: 'screen overlay' }, h('div', { class: 'panel small' }, h('h1', null, 'Paused'), h('p', { class: 'note' }, 'You go on with a serve and a full count.'), h('div', { class: 'menu-list' }, btn('Continue', go, { cls: 'big primary' }), btn('Restart the level', () => void play(i), { cls: 'big' }), btn('Settings', () => settings(() => { p.paused = false; pause(i); }, true), { cls: 'big' }), btn('All rallies', () => void showBeat(), { cls: 'big' })))), onBack: go });
}
function finish(i: number, r: Run, won: boolean) {
  const id = index![i].id, k = id + ':' + MODES[store.mode].id, old = store.best[k], better = won && (!old || r.score > old.score); if (won) { store.best[k] = { score: Math.max(r.score, old?.score ?? 0), rank: old && ORDER.indexOf(old.rank) > ORDER.indexOf(r.rank) ? old.rank : r.rank }; keep(); }
  const last = i + 1 >= index!.length, next = won && !last;
  const card = () => {
    const c = r.count, line = (a: string, b: string | number) => h('div', { class: 'pov-line' }, h('span', null, a), h('b', null, String(b))), done = Math.round(Math.min(1, r.t / r.L.end) * 100), again = () => void play(i);
    screens.show({ el: h('div', { class: 'screen overlay' }, h('div', { class: 'panel small rb-result' }, won ? h('div', { class: `rb-rank big r${r.rank}` }, r.rank) : null, h('h1', null, won ? 'Rally won' : 'So close'), h('p', { class: 'note' }, won ? (r.assisted ? 'Finished with extra hearts. Without them the rank can go higher.' : better && old ? 'New best score' : `${r.L.raw.a} vs ${r.L.raw.b}`) : `You came ${done}% of the way.`),
      h('div', { class: 'pov-stats' }, line('Score', r.score.toLocaleString('en-US')), line('Longest streak', r.best), line('Perfect · great · ok', `${c.perfect} · ${c.great} · ${c.ok}`), line('Missed', c.miss + c.wrong)),
      h('div', { class: 'menu-list' }, next ? btn(`Next: ${SHORT[index![i + 1].id]}`, () => void start(i + 1), { cls: 'big primary' }) : null, !won ? btn('Go on from here', () => { screens.show(null); now?.goOn(); }, { cls: 'big primary', sub: 'new hearts, same rally' }) : null, btn(won ? 'Again' : 'Try again', again, { cls: `big ${won && last ? 'primary' : ''}`, sub: won ? undefined : 'from the beginning' }), won && store.mode < MODES.length - 1 ? btn(`Harder: ${MODES[store.mode + 1].label}`, () => { store.mode++; keep(); again(); }, { cls: 'big' }) : null, !won && store.mode > 0 ? btn(`Easier: ${MODES[store.mode - 1].label}`, () => { store.mode--; keep(); again(); }, { cls: 'big' }) : null, btn('All rallies', () => void showBeat(), { cls: 'big' })))), onKey: e => { if (e.code === 'Escape') { void showBeat(); return true; } return false; } });
  };
  if (won && store.story && !store.seen2[id + ':after']) { store.seen2[id + ':after'] = true; keep(); void talk(chapter(id).after, card); } else card();
}
/** for tests in the browser */
export const beatPlay = () => now;
