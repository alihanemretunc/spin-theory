// Rally Beat: choosing a rally, the story, playing, the result, its settings.

import { btn, clear, h, row, screens, segmented, slider, toggle } from '../dom';
import { app } from '../../app';
import { sfx } from '../../audio/sfx';
import { CAST, loadHero } from '../../beat/hero';
import { Level, LevelInfo, loadIndex, loadLevel } from '../../beat/level';
import { BeatPlay } from '../../beat/play';
import { MODES, Run } from '../../beat/rules';
import { KEY_COLOR, KEY_GLYPH, placeOf } from '../../beat/stage';
import { STEPS, WORLDS, levelPlace, preload } from '../../beat/place';
import { CHAPTERS, HASTE, SHORT, Scene } from '../../beat/story';
import { Theatre } from '../../beat/theatre';
import { showMainMenu } from './menu';
import { showProRally } from './pov';

const KEY = 'spin-theory-beat', ORDER = 'DCBAS';
interface Store { mode: number; best3: Record<string, { score: number; rank: string; grew?: number }>; /** no instruments */ bare: boolean; seen3: Record<string, boolean>; music: number; offset: number; story: boolean; lite: boolean; flashes: boolean; rumble: boolean; memories: boolean; at: number }
const store: Store = (() => { const d: Store = { mode: 0, best3: {}, bare: false, seen3: {}, music: 0.55, offset: 0, story: true, lite: false, flashes: true, rumble: true, memories: true, at: 0 }; try { return { ...d, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return d; } })();
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* storage unavailable */ } };
let index: LevelInfo[] | null = null, now: BeatPlay | null = null, stageFor = '', theatre: Theatre | null = null, shown = '', visit = 0; const cache = new Map<string, Level>();
const chapter = (id: string) => CHAPTERS.find(c => c.id === id)!;
const best = (id: string, m = store.mode) => store.best3[id + ':' + MODES[m].id];
const closePlay = () => { now?.dispose(); now = null; stageFor = ''; }, closeTheatre = () => { theatre?.dispose(); theatre = null; shown = ''; };
const wait = () => screens.show({ el: h('div', { class: 'screen rb-wait' }, h('div', { class: 'rb-ball' }), h('p', null, 'Getting there…')) });
const paint = () => new Promise<void>(r => setTimeout(r, 40));

/** `back` leaves Rally Beat for the main menu */
const leave = () => { visit++; closePlay(); closeTheatre(); showMainMenu(); };

export async function showBeat() {
  const my = ++visit; closePlay(); wait(); try { index ??= await loadIndex(); await loadHero(); } catch { if (my === visit) screens.show({ el: h('div', { class: 'screen overlay' }, h('div', { class: 'panel small' }, h('h1', null, 'Could not load'), h('p', null, 'The players could not be loaded. Check your internet connection.'), h('div', { class: 'menu-list' }, btn('Try again', () => void showBeat(), { cls: 'big primary' }), btn('Main menu', leave, { cls: 'big' })))), onBack: leave }); return; }
  if (my !== visit) return; await paint(); if (my !== visit) return; store.at = Math.min(store.at, index.length - 1);
  const tabs = h('div', { class: 'rb-worlds', role: 'tablist' }), list = h('div', { class: 'rb-list' }), info = h('div', { class: 'rb-info' }), mode = h('p', { class: 'rb-modetext' }); let timer = 0;
  const scene = () => { const l = index![store.at], c = chapter(l.id); if (shown === l.id && theatre) return; theatre ??= new Theatre(); theatre.set(levelPlace(l.id), [c.foe], true, grown(l.id)); shown = l.id; preload(levelPlace(l.id)); };
  const draw = (move = false) => {
    const l = index![store.at], c = chapter(l.id), d = placeOf(l.id), b = best(l.id); el.style.setProperty('--a', d.a); clear(info); mode.textContent = MODES[store.mode].text;
    info.append(h('p', { class: 'rb-soft' }, `${d.name} · ${store.at % STEPS + 1} of ${STEPS}`), h('h2', null, c.name), h('p', null, `${l.a} vs ${l.b}`), h('p', { class: 'rb-soft' }, `${l.event}, ${l.round}`), h('p', { class: 'rb-soft' }, `Against ${CAST[c.foe].name} · ${Math.round(l.beats * 60 / l.bpm / MODES[store.mode].speed)} seconds`), b ? h('p', null, h('b', { class: `r${b.rank}` }, `Rank ${b.rank}`), ` · best ${b.score.toLocaleString('en-US')}${b.grew !== undefined ? ` · patience ${Math.round(b.grew * 100)}%` : ''}`) : '');
    const wi = Math.floor(store.at / STEPS); [...tabs.children].forEach((x, i) => { x.classList.toggle('on', i === wi); x.setAttribute('aria-selected', String(i === wi)); }); [...list.children].forEach((x, i) => { (x as HTMLElement).hidden = Math.floor(i / STEPS) !== wi; });
    [...list.children].forEach((x, i) => { x.classList.toggle('on', i === store.at); const q = best(index![i].id), e = x.querySelector('em')!; e.textContent = q?.rank ?? ''; e.className = q ? 'r' + q.rank : ''; }); clearTimeout(timer); if (move) timer = window.setTimeout(() => { if (my === visit) scene(); }, 160); else scene();
  };
  WORLDS.forEach((w, i) => { const n = index!.slice(i * STEPS, i * STEPS + STEPS).length; if (!n) return; const x = h('button', { class: 'rb-world', role: 'tab', style: `--a:${w.a}`, 'aria-label': w.name }, w.name.replace('The ', '')); x.addEventListener('click', () => { const t = i * STEPS + (store.at % STEPS); if (t === store.at) return; store.at = Math.min(t, index!.length - 1); keep(); sfx.ui('move'); draw(true); }); tabs.append(x); });
  index.forEach((q, i) => { const c = chapter(q.id), x = h('button', { class: 'rb-card card-btn', style: `--a:${placeOf(q.id).a}` }, h('i', null, String(i + 1)), h('span', null, h('b', null, c.name), h('small', null, SHORT[q.id])), h('em')); const pick = () => { if (store.at !== i) { store.at = i; keep(); sfx.ui('move'); draw(true); } }; x.addEventListener('click', () => { if (store.at === i) void start(i); else pick(); }); x.addEventListener('focus', pick); list.append(x); });
  const el = h('div', { class: 'screen rb-menu' }, h('div', { class: 'rb-shade' }),
    h('div', { class: 'rb-head' }, h('div', { class: 'rb-logo' }, 'RALLY', h('span', null, 'BEAT')), btn('How to play', () => help(() => void showBeat()), { cls: 'ghost' }), btn('The idea', () => idea(() => void showBeat()), { cls: 'ghost' }), btn('Settings', () => settings(() => void showBeat()), { cls: 'ghost' }), btn('Main menu', leave, { cls: 'ghost', hotkey: 'Esc' })),
    h('div', { class: 'rb-side' }, tabs, list, h('div', { class: 'rb-mode' }, segmented(MODES.map((m, i) => ({ value: i, label: m.label })), store.mode, v => { store.mode = v; keep(); draw(); }), mode)), h('div', { class: 'rb-right' }, info, btn('Play', () => void start(store.at), { cls: 'primary rb-play', hotkey: 'Enter' })));
  draw(); screens.show({ el, destroy: () => clearTimeout(timer), onKey: e => { if (e.code === 'Escape') { leave(); return true; } if (e.code === 'ArrowDown' || e.code === 'ArrowUp') { const n = (store.at + (e.code === 'ArrowDown' ? 1 : index!.length - 1)) % index!.length; (list.children[n] as HTMLElement).focus({ preventScroll: true }); return true; } if ((e.code === 'ArrowLeft' || e.code === 'ArrowRight') && !(e.target as HTMLElement).closest?.('.seg,.ghost')) { const n = store.at + (e.code === 'ArrowRight' ? STEPS : -STEPS); if (n >= 0 && n < index!.length) { store.at = n; keep(); sfx.ui('move'); draw(true); (list.children[n] as HTMLElement).focus({ preventScroll: true }); } return true; } if (e.code === 'Enter' && !(e.target as HTMLElement).closest?.('.ghost,.seg,.rb-world')) { void start(store.at); return true; } return false; } }); setTimeout(() => (list.children[store.at] as HTMLElement | undefined)?.focus({ preventScroll: true }), 40);
}

// ---------------------------------------------------------------- pages
function page(title: string, back: () => void, ...body: (HTMLElement | null)[]) { screens.show({ el: h('div', { class: 'screen overlay' }, h('div', { class: 'panel rb-page' }, h('div', { class: 'panel-head' }, h('h1', null, title), btn('Done', back, { cls: 'primary', hotkey: 'Esc' })), ...body)), onBack: back }); }
function help(back: () => void, go = false) {
  const m = MODES[store.mode], k = (g: string, c: string, t: string, s: string, on = true) => on ? h('div', { class: 'rb-key' }, h('kbd', { style: `--c:${c}` }, g), h('div', null, h('b', null, t), h('span', null, s))) : null;
  page(go ? 'Three things to know' : 'How to play', back, h('p', null, 'A real rally is played again, shot for shot. Your player moves by himself. You hit the ball: press the key of the side it flies to, just when the ring closes on the dot.'),
    k('←', KEY_COLOR.left, 'Ball on your left', 'A or F work too. On a phone: tap the left half.'), k('→', KEY_COLOR.right, 'Ball on your right', 'D or J work too. On a phone: tap the right half.'), k('↓', KEY_COLOR.down, 'Soft touch', `from ${MODES.find(x => x.soft)?.label} on`, !go || m.soft), k('↑', KEY_COLOR.up, 'Power shot', `from ${MODES.find(x => x.power)?.label} on`, !go || m.power), k('Space', KEY_COLOR.hop, 'Split step, as the opponent hits', `from ${MODES.find(x => x.hop)?.label} on`, !go || m.hop),
    h('p', null, h('b', null, 'The world grows with your patience. '), 'Meet each ball in its own time. If you grab at it too early, a little withers. If you miss, what has grown stays.'),
    h('p', null, 'The ball wears the colour of the key it needs. Miss it and you lose a heart; the opponent then serves this part of the rally again, after a count of four.'), go ? btn('Got it, serve!', back, { cls: 'primary rb-play' }) : h('p', { class: 'note' }, 'A gamepad works too: direction pad or the four buttons on the right, shoulder buttons for the split step.'));
}
function idea(back: () => void) {
  page('Determined, not greedy', back,
    h('p', null, 'Every world begins bare. It grows while you play, but not faster: only a ball met in its own time lets something grow.'),
    h('p', null, h('b', null, 'If you grab at the ball too early'), ', a little of it withers. ', h('b', null, 'If you miss'), ', it costs a heart, but what has grown stays. You get up, and the opponent serves again.'),
    h('p', null, 'The pictures come from a text we like: "Contentment and greed", the second topic of the Twenty-Second Letter in Said Nursi\'s Risale-i Nur. Trees stay where they are, and what they need comes to them. Bread needs the field, the mill and the oven, in that order; whoever is greedy misses the steps between. Sleep leaves the one who chases it, and a guest arrives a minute after the impatient host has gone.'),
    h('p', { class: 'note' }, 'This is a game, not a lesson in religion. The sentences in it are ours. For the text itself, read it at the source: ', h('a', { href: 'https://www.erisale.com/en/letters/the-twenty-second-letter-second-topic', target: '_blank', rel: 'noopener' }, 'the Twenty-Second Letter, Second Topic'), '.'),
    h('p', { class: 'note' }, 'That is also why nothing here pulls at you: every rally is open from the start, there are no daily rewards, nothing to buy, and nothing is lost when you stop.'));
}
function settings(back: () => void, inGame = false) {
  const set = <K extends keyof Store>(k: K) => (v: Store[K]) => { store[k] = v; keep(); };
  page('Rally Beat settings', back,
    row('Sound of the rally', segmented([{ value: 0, label: 'Electronic beat' }, { value: 1, label: 'Hands and wood' }], store.bare ? 1 : 0, v => { store.bare = v === 1; keep(); }), 'Hands and wood: only claps, steps and knocks, no instruments'),
    row('Volume of it', slider(0, 1, 0.05, store.music, set('music'), v => `${Math.round(v * 100)}%`)), row('Hit timing', slider(-0.15, 0.15, 0.01, store.offset, set('offset'), v => v === 0 ? 'normal' : `${v > 0 ? '+' : ''}${Math.round(v * 1000)} ms`), 'Bluetooth headphones? If you are always "late", move it to the right.'),
    row('Story scenes', toggle(store.story, set('story')), 'the friends before and after each rally'), row('Memories in the sky', toggle(store.memories, set('memories')), 'scenes from past training during the rally'),
    row('Flashes and shock waves', toggle(store.flashes, set('flashes')), 'switch off if you are sensitive to flashing light'), row('Vibration', toggle(store.rumble, set('rumble')), 'phone and gamepad'), row('Simple graphics', toggle(store.lite, set('lite')), 'for slow computers: no friends, reflections or close-ups'),
    inGame ? h('p', { class: 'note' }, 'Changes to pictures and sound count from the next start of a level.') : h('div', { class: 'menu-list' }, btn('Watch and play in first person', () => { visit++; closeTheatre(); void showProRally(); }, { sub: 'The older mode: eight real rallies through the player\'s eyes' })),
    h('p', { class: 'note' }, 'Shots and movement: ', h('a', { href: 'https://nimsi123.github.io/tt4d/', target: '_blank', rel: 'noopener' }, 'TT4D (ACM MM 2026)'), ', measured from WTT broadcasts, adapted, CC BY-NC-SA 4.0, non-commercial. Rallies from WTT Contender events are part of the same data. People: Vitruvian by Sean Buckley and others (CC0), shoes by punkduck (CC BY, MakeHuman community). Skies, rock and bark: Poly Haven (CC0). Built in Blender. All characters are inventions, not portraits of the players. Not connected with WTT or ITTF.',
      index ? h('span', null, ' The original matches: ', ...index.flatMap((l, i) => l.videos.slice(0, 1).map(([id, s]) => h('span', null, i ? ' · ' : '', h('a', { href: `https://www.youtube.com/watch?v=${id}&t=${s - 2}s`, target: '_blank', rel: 'noopener' }, SHORT[l.id]))))) : null));
}

/** a scene with the friends; `done` when it is over */
async function talk(s: Scene, done: () => void) {
  const my = ++visit; closePlay(); wait(); await paint(); if (my !== visit) return; theatre ??= new Theatre(); theatre.set(s.place, s.who, false, 0); shown = ''; let i = 0, timer = 0; const name = h('b'), text = h('p'), L = s.lines;
  const end = () => { clearInterval(timer); if (my === visit) done(); };
  const el = h('div', { class: 'screen rb-talk' }, h('button', { class: 'btn ghost rb-skip' }, 'Skip', h('kbd', null, 'Esc')), h('div', { class: 'rb-box' }, name, text, h('small', null, h('kbd', null, 'Enter'), ' or click')));
  const show = () => { const q = L[i]; theatre?.say(q.who, q.mood); name.textContent = CAST[q.who].name; text.textContent = ''; let n = 0; clearInterval(timer); timer = window.setInterval(() => { n += 2; text.textContent = q.text.slice(0, n); if (n >= q.text.length) clearInterval(timer); }, 22); };
  const next = () => { if (text.textContent !== L[i].text) { clearInterval(timer); text.textContent = L[i].text; return; } sfx.ui('move'); if (++i >= L.length) end(); else show(); };
  el.addEventListener('click', e => { if ((e.target as HTMLElement).closest('.rb-skip')) end(); else next(); }); screens.show({ el, onKey: e => { if (e.code === 'Escape') { end(); return true; } if (e.code === 'Enter' || e.code === 'Space') { if (!e.repeat) next(); return true; } return false; } }); show();
}

async function start(i: number) {
  const id = index![i].id, c = chapter(id); store.at = i; sfx.ensure(); if (!cache.has(id)) { try { cache.set(id, await loadLevel(id)); } catch { void showBeat(); return; } }
  const go = () => { if (!store.seen3.help) { store.seen3.help = true; keep(); help(() => void play(i), true); } else void play(i); };
  if (c.before && store.story && !store.seen3[id]) { store.seen3[id] = true; keep(); void talk(c.before!, go); } else go();
}
async function play(i: number) {
  const id = index![i].id, my = ++visit; if (now && stageFor === id) { screens.show(null); now.begin(MODES[store.mode]); return; } // the hall still stands: straight to the next count
  closePlay(); wait(); await paint(); if (my !== visit) return; closeTheatre(); await loadHero(); if (my !== visit) return;
  now = new BeatPlay(app.hudRoot, cache.get(id)!, MODES[store.mode], CAST[chapter(id).foe], { index: i, bare: store.bare, music: store.music, offset: store.offset, lite: store.lite, flashes: store.flashes, rumble: store.rumble, memories: store.memories }, { onEnd: (r, won) => finish(i, r, won), onPause: () => pause(i) }); stageFor = id; screens.show(null);
}
function pause(i: number) {
  const p = now; if (!p || p.paused) return; p.setPaused(true); const go = () => { screens.show(null); p.setPaused(false); };
  screens.show({ el: h('div', { class: 'screen overlay' }, h('div', { class: 'panel small' }, h('h1', null, 'Paused'), h('p', { class: 'note' }, 'You go on with a serve and a full count.'), h('div', { class: 'menu-list' }, btn('Continue', go, { cls: 'big primary' }), btn('Restart the level', () => void play(i), { cls: 'big' }), btn('Settings', () => settings(() => { p.paused = false; pause(i); }, true), { cls: 'big' }), btn('All rallies', () => void showBeat(), { cls: 'big' })))), onBack: go });
}
function finish(i: number, r: Run, won: boolean) {
  const id = index![i].id, k = id + ':' + MODES[store.mode].id, old = store.best3[k], better = won && (!old || r.score > old.score); if (won) { store.best3[k] = { grew: Math.max(r.growth, old?.grew ?? 0), score: Math.max(r.score, old?.score ?? 0), rank: old && ORDER.indexOf(old.rank) > ORDER.indexOf(r.rank) ? old.rank : r.rank }; keep(); }
  const last = i + 1 >= index!.length, next = won && !last;
  const card = () => {
    const c = r.count, line = (a: string, b: string | number) => h('div', { class: 'pov-line' }, h('span', null, a), h('b', null, String(b))), done = Math.round(Math.min(1, r.t / r.L.end) * 100), again = () => void play(i);
    screens.show({ el: h('div', { class: 'screen overlay' }, h('div', { class: 'panel small rb-result' }, won ? h('div', { class: `rb-rank big r${r.rank}` }, r.rank) : null, h('h1', null, won ? 'Rally won' : 'Down, not out'), h('p', { class: 'rb-word' }, word(i, r, won)), h('p', { class: 'note' }, won ? (r.assisted ? 'Finished with extra hearts. Without them the rank can go higher.' : better && old ? 'New best score' : `${r.L.raw.a} vs ${r.L.raw.b}`) : `You came ${done}% of the way.`),
      h('div', { class: 'pov-stats' }, line('Patience', `${Math.round(r.growth * 100)}%`), line('Score', r.score.toLocaleString('en-US')), line('Longest streak', r.best), line('Perfect · great · ok', `${c.perfect} · ${c.great} · ${c.ok}`), line('Missed', c.miss + c.wrong), r.rushed ? line('Too soon', r.rushed) : null), rest(),
      h('div', { class: 'menu-list' }, next ? btn(`Next: ${SHORT[index![i + 1].id]}`, () => void start(i + 1), { cls: 'big primary' }) : null, !won ? btn('Go on from here', () => { screens.show(null); now?.goOn(); }, { cls: 'big primary', sub: 'new hearts, same rally' }) : null, btn(won ? 'Again' : 'Try again', again, { cls: `big ${won && last ? 'primary' : ''}`, sub: won ? undefined : 'from the beginning' }), won && store.mode < MODES.length - 1 ? btn(`Harder: ${MODES[store.mode + 1].label}`, () => { store.mode++; keep(); again(); }, { cls: 'big' }) : null, !won && store.mode > 0 ? btn(`Easier: ${MODES[store.mode - 1].label}`, () => { store.mode--; keep(); again(); }, { cls: 'big' }) : null, btn('All rallies', () => void showBeat(), { cls: 'big' })))), onKey: e => { if (e.code === 'Escape') { void showBeat(); return true; } return false; } });
  };
  const after = chapter(id).after; if (won && after && store.story && !store.seen3[id + ':after']) { store.seen3[id + ':after'] = true; keep(); void talk(after, card); } else card();
}
/** one sentence to take along */
const word = (i: number, r: Run, won: boolean): string => !won ? 'What has grown stays. Get up and go on.' : r.rushed > 6 || r.growth < 0.6 ? HASTE[(i + r.rushed) % HASTE.length] : CHAPTERS.find(c => c.id === index![i].id)!.word;
const since = Date.now(); let told = false;
/** after a long evening the game itself says that it is enough */
function rest(): HTMLElement | null { if (told || Date.now() - since < 40 * 60000) return null; told = true; return h('p', { class: 'note rb-rest' }, 'You have played for a while. This would be a good place to stop; everything will still be here tomorrow.'); }
/** how full the world of a level is: as far as you once brought it */
const grown = (id: string): number => Math.max(0, ...MODES.map(m => store.best3[id + ':' + m.id]?.grew ?? 0));
/** for tests in the browser */
export const beatPlay = () => now;
