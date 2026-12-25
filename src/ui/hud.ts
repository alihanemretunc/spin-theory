// In-match HUD: broadcast scoreboard, live win probability, spin read, racket angle, timing feedback.

import { h, clear } from './dom';
import { MatchEngine } from '../engine/match';
import { CHEER_TIME } from '../engine/match';
import { Cue, HumanController, HumanInput, POWER } from '../engine/human';
import { onTable } from '../engine/stroke';
import { SERVE_SPIN_LABEL, SERVE_LENGTH_LABEL, SERVE_STYLE_LABEL, STROKE_LABEL, RUBBER_TYPE_LABEL, StrokeType, ServeSpin } from '../engine/types';
import { spinLabel } from '../engine/physics';
import { RPM } from '../game/analytics';
import { GUIDED_KEYS, SERVE_KEYS, STROKE_KEYS } from './input';
import { clamp } from '../engine/math';

export interface HudState {
  m: MatchEngine;
  hc: HumanController | null;
  inp: HumanInput | null;
  charge: number;
  /** pointer position (px) when the mouse is used, for the power ring */
  pointer: { x: number; y: number } | null;
  winProb: number[];         // P(player 0 wins), one per point
  title: string;
  lastOppStroke: { stroke: StrokeType; rubber: string; type: string } | null;
  showControls: boolean;
  drill?: { title: string; score: string; sub: string } | null;
  tutorial?: import('../game/session').TutorialHud | null;
}

const flagColors: Record<string, string[]> = {
  CHN: ['#de2910', '#ffde00'], JPN: ['#ffffff', '#bc002d'], KOR: ['#ffffff', '#003478'], GER: ['#000000', '#dd0000', '#ffce00'], SWE: ['#006aa7', '#fecc00'],
  FRA: ['#0055a4', '#ffffff', '#ef4135'], BRA: ['#009c3b', '#ffdf00'], EGY: ['#ce1126', '#ffffff', '#000000'], TUR: ['#e30a17', '#ffffff'], IND: ['#ff9933', '#ffffff', '#138808'],
  POR: ['#006600', '#ff0000'], SLO: ['#ffffff', '#0000ff', '#ff0000'], USA: ['#3c3b6e', '#ffffff', '#b22234'], TPE: ['#000095', '#fe0000'], NGR: ['#008751', '#ffffff', '#008751'],
  CRO: ['#ff0000', '#ffffff', '#171796'], HUN: ['#ce2939', '#ffffff', '#477050'],
};
export function flag(nation: string): HTMLElement {
  const cols = flagColors[nation] ?? ['#334155', '#64748b'];
  return h('span', { class: 'flag', title: nation, style: `background:linear-gradient(90deg,${cols.map((c, i) => `${c} ${(i / cols.length) * 100}% ${((i + 1) / cols.length) * 100}%`).join(',')})` });
}

export class Hud {
  el: HTMLElement;
  private sbRows: HTMLElement[] = [];
  private sbGames: HTMLElement[] = [];
  private sbPts: HTMLElement[] = [];
  private sbServe: HTMLElement[] = [];
  private sbHist: HTMLElement;
  private wpBar: HTMLElement; private wpA: HTMLElement; private wpB: HTMLElement; private wpSpark: HTMLCanvasElement;
  private msg: HTMLElement; private msgT = 0;
  private spinPanel: HTMLElement;
  private angle: HTMLElement; private angleNeedle: HTMLElement; private angleVal: HTMLElement;
  private stamina: HTMLElement;
  private charge: HTMLElement; private chargeFill: HTMLElement;
  private feedback: HTMLElement; private fbT = 0;
  private servePanel: HTMLElement;
  private controls: HTMLElement; private controlsMode = '';
  private cue: HTMLElement; private cueKey = '';
  private power: HTMLElement; private powerFill: HTMLElement; private powerTxt: HTMLElement; private ring: HTMLElement; private ringTxt: HTMLElement; private powerT = 0;
  private timing: HTMLElement; private timingFill: HTMLElement;
  private drill: HTMLElement;
  private tut: HTMLElement; private tutKey = '';
  private eventTitle: HTMLElement;
  private lastWpN = -1;

  constructor(root: HTMLElement, m: MatchEngine, practice = false) {
    const [a, b] = m.athletes;
    const sbRow = (i: number) => {
      const p = m.athletes[i].profile;
      this.sbServe[i] = h('span', { class: 'sb-serve' });
      this.sbGames[i] = h('span', { class: 'sb-games' }, '0');
      this.sbPts[i] = h('span', { class: 'sb-pts' }, '0');
      return (this.sbRows[i] = h('div', { class: `sb-row ${i === 0 ? 'me' : 'opp'}` }, this.sbServe[i], flag(p.nation), h('span', { class: 'sb-name' }, p.short), this.sbGames[i], this.sbPts[i]));
    };
    this.eventTitle = h('div', { class: 'sb-title' }, '');
    this.sbHist = h('div', { class: 'sb-hist' });
    this.wpA = h('span', { class: 'wp-a' }, '50%'); this.wpB = h('span', { class: 'wp-b' }, '50%');
    this.wpBar = h('div', { class: 'wp-fill' });
    this.wpSpark = document.createElement('canvas'); this.wpSpark.width = 240; this.wpSpark.height = 36; this.wpSpark.className = 'wp-spark';
    this.msg = h('div', { class: 'center-msg' });
    this.spinPanel = h('div', { class: 'spin-panel' });
    this.angleNeedle = h('div', { class: 'angle-needle' });
    this.angleVal = h('div', { class: 'angle-val' }, '0°');
    this.angle = h('div', { class: 'angle' }, h('div', { class: 'hud-label' }, 'RACKET ANGLE'), h('div', { class: 'angle-dial' }, h('div', { class: 'angle-arc' }), this.angleNeedle), this.angleVal,
      h('div', { class: 'hud-hint' }, 'wheel ▲ open · ▼ close'));
    this.stamina = h('div', { class: 'bar-fill' });
    this.chargeFill = h('div', { class: 'charge-fill' });
    this.charge = h('div', { class: 'charge' }, this.chargeFill);
    this.feedback = h('div', { class: 'feedback' });
    this.servePanel = h('div', { class: 'serve-panel hidden' });
    this.timingFill = h('div', { class: 'timing-fill' });
    this.timing = h('div', { class: 'timing' }, h('div', { class: 'hud-label' }, 'CONTACT'), h('div', { class: 'timing-ring' }, this.timingFill));
    this.controls = h('div', { class: 'controls-hint' });
    this.cue = h('div', { class: 'cue' });
    this.powerFill = h('div', { class: 'pw-fill' }); this.powerTxt = h('span', null, '');
    const pct = (v: number) => `${v * 100}%`;
    this.power = h('div', { class: 'power' },
      h('div', { class: 'pw-head' }, h('span', null, 'SHOT POWER'), this.powerTxt),
      h('div', { class: 'pw-bar' }, this.powerFill, h('i', { style: `left:${pct(POWER.strong)}` }), h('i', { style: `left:${pct(POWER.risk)}` })),
      h('div', { class: 'pw-zones' }, h('span', { style: `width:${pct(POWER.strong)}` }, 'control'), h('span', { style: `width:${pct(POWER.risk - POWER.strong)}` }, 'strong'), h('span', { style: `width:${pct(1 - POWER.risk)}` }, 'wild')));
    this.ringTxt = h('span', null, ''); this.ring = h('div', { class: 'pw-ring' }, this.ringTxt);
    this.drill = h('div', { class: 'drill-panel hidden' });
    this.tut = h('div', { class: 'tut-panel hidden' });

    const gearOf = (p: typeof a.profile, cls: string) => h('div', { class: `gear ${cls}` }, h('i'), h('div', null, h('div', null, `FH ${RUBBER_TYPE_LABEL[p.fh.type]} · BH ${RUBBER_TYPE_LABEL[p.bh.type]}`), h('span', null, p.blade.name)));
    const gear = h('div', { class: 'sb-gear' }, gearOf(a.profile, 'me'), gearOf(b.profile, 'opp'));
    this.el = h('div', { class: 'hud guided' },
      h('div', { class: 'scoreboard' }, this.eventTitle, sbRow(0), sbRow(1), this.sbHist, practice ? null : gear),
      h('div', { class: 'winprob' }, h('div', { class: 'hud-label' }, 'LIVE WIN PROBABILITY'),
        h('div', { class: 'wp-row' }, h('span', { class: 'wp-name' }, a.profile.short), this.wpA, h('div', { class: 'wp-bar' }, this.wpBar), this.wpB, h('span', { class: 'wp-name' }, b.profile.short)),
        this.wpSpark),
      this.drill,
      this.tut,
      this.msg,
      h('div', { class: 'hud-bl' }, this.angle, h('div', { class: 'stam' }, h('div', { class: 'hud-label' }, 'STAMINA'), h('div', { class: 'bar' }, this.stamina)), this.timing),
      this.charge,
      this.feedback,
      this.spinPanel,
      this.servePanel,
      this.controls,
      this.cue,
      this.power,
      this.ring,
    );
    if (practice) this.el.classList.add('practice');
    root.appendChild(this.el);
  }

  message(text: string, sub = '', kind: 'info' | 'good' | 'bad' | 'big' = 'info', dur = 1.6) {
    clear(this.msg);
    this.msg.className = `center-msg show ${kind}`;
    this.msg.append(h('div', { class: 'cm-main' }, text), sub ? h('div', { class: 'cm-sub' }, sub) : '');
    this.msgT = dur;
  }

  update(s: HudState, dt: number) {
    const m = s.m;
    const sc = m.score;
    this.eventTitle.textContent = s.title;
    for (let i = 0; i < 2; i++) {
      this.sbGames[i].textContent = String(sc.games[i]);
      this.sbPts[i].textContent = String(sc.points[i]);
      this.sbServe[i].classList.toggle('on', sc.server === i && m.phase !== 'matchOver');
    }
    const histText = sc.history.map(g => `${g[0]}-${g[1]}`).join('  ');
    if (this.sbHist.textContent !== histText) this.sbHist.textContent = histText;

    // win probability
    const wp = s.winProb.length ? s.winProb[s.winProb.length - 1] : 0.5;
    this.wpBar.style.width = `${(wp * 100).toFixed(1)}%`;
    this.wpA.textContent = `${Math.round(wp * 100)}%`; this.wpB.textContent = `${Math.round((1 - wp) * 100)}%`;
    if (s.winProb.length !== this.lastWpN) { this.lastWpN = s.winProb.length; this.drawSpark(s.winProb); }

    // messages
    if (this.msgT > 0) { this.msgT -= dt; if (this.msgT <= 0) this.msg.classList.remove('show'); }
    if (this.fbT > 0) { this.fbT -= dt; if (this.fbT <= 0) this.feedback.classList.remove('show'); }

    const me = m.athletes[0];
    this.stamina.style.width = `${me.stamina * 100}%`;
    this.stamina.style.background = me.stamina > 0.5 ? 'var(--good)' : me.stamina > 0.25 ? 'var(--warn)' : 'var(--bad)';

    if (s.inp) {
      const deg = s.inp.openDeg;
      this.angleNeedle.style.transform = `rotate(${-deg * 3}deg)`;
      this.angleVal.textContent = deg === 0 ? 'neutral (auto)' : `${deg > 0 ? '+' : ''}${deg}° ${deg > 0 ? 'open' : 'closed'}`;
      this.angle.classList.toggle('active', deg !== 0);
    }
    this.charge.classList.toggle('show', s.charge > 0);
    this.chargeFill.style.width = `${s.charge * 100}%`;

    // contact quality ring: how good a swing started *now* would be
    const q = s.hc ? s.hc.liveQuality : -1;
    this.timing.classList.toggle('dim', q < 0);
    this.timingFill.style.transform = `scale(${q < 0 ? 0 : 0.25 + 0.75 * q})`;
    this.timingFill.style.background = q > 0.75 ? 'var(--good)' : q > 0.4 ? 'var(--warn)' : 'var(--bad)';

    this.updateSpin(s);
    this.updateServe(s);
    this.controls.classList.toggle('hidden', !s.showControls);
    this.el.classList.toggle('cheering', s.m.athletes[0].still && s.m.time - s.m.athletes[0].cheerT < CHEER_TIME); // nothing in front of the face
    const guided = !!s.inp && s.inp.assists.mode !== 'pro';
    if (this.controlsMode !== String(guided)) { this.controlsMode = String(guided); this.fillControls(guided); this.el.classList.toggle('guided', guided); }
    this.updateCue(s, guided);
    this.updatePower(s, guided, dt);

    if (s.drill) {
      this.drill.classList.remove('hidden');
      clear(this.drill);
      this.drill.append(h('div', { class: 'hud-label' }, s.drill.title), h('div', { class: 'drill-score' }, s.drill.score), h('div', { class: 'drill-sub' }, s.drill.sub));
    } else this.drill.classList.add('hidden');

    const t = s.tutorial;
    if (t && !t.done) {
      const key = `${t.step}|${t.progress}`;
      if (key !== this.tutKey) {
        this.tutKey = key;
        clear(this.tut);
        this.tut.append(
          h('div', { class: 'tut-head' }, h('span', { class: 'hud-label' }, `LESSON ${t.step} / ${t.total}`), t.progress ? h('span', { class: 'tut-prog' }, t.progress) : ''),
          h('div', { class: 'tut-title' }, t.title),
          h('div', { class: 'tut-text' }, t.text),
          h('div', { class: 'tut-keys' }, ...t.keys.map(([k, what]) => h('div', null, ...k.split(' ').map(x => h('kbd', null, x)), ' ', what))));
      }
      this.tut.classList.remove('hidden');
    } else this.tut.classList.add('hidden');
  }

  private fillControls(guided: boolean) {
    clear(this.controls);
    this.controls.append(h('div', { class: 'ch-title' }, 'CONTROLS', h('span', { class: 'ch-dim' }, ' (H to hide)')));
    if (guided) this.controls.append(...GUIDED_KEYS.map(k => h('div', null, ...k.keys.map(x => h('kbd', null, x)), ' ', k.label)), h('div', { class: 'ch-dim' }, 'Aim off the table and it goes out'));
    else this.controls.append(
      h('div', null, h('kbd', null, 'WASD'), ' move  ', h('kbd', null, 'Shift'), ' sprint  ', h('span', { class: 'ch-dim' }, 'mouse = aim')),
      ...STROKE_KEYS.map(k => h('div', null, h('kbd', null, k.key), ' ', k.label)),
      h('div', null, h('kbd', null, 'Wheel'), '/', h('kbd', null, 'Z'), h('kbd', null, 'X'), ' racket angle'));
    this.controls.append(h('div', null, h('kbd', null, 'Tab'), ' camera  ', h('kbd', null, 'T'), ' timeout  ', guided ? '' : h('kbd', null, 'G'), guided ? '' : ' celebrate  ', h('kbd', null, 'Esc'), ' pause'));
  }

  /** Shot power: a bar at the bottom and, with the mouse, a ring around the pointer. */
  private updatePower(s: HudState, guided: boolean, dt: number) {
    const hc = s.hc, shot = guided && hc ? hc.shot : null, swinging = guided && s.m.phase === 'rally' && !!s.m.athletes[0].swing && s.m.athletes[0].swing.stroke !== 'serve';
    if (shot || swinging) this.powerT = 0.45; else this.powerT -= dt;
    const on = this.powerT > 0 && !!hc && guided;
    this.power.classList.toggle('show', on);
    const p = shot ? (shot.soft ? Math.min(shot.power, 0.35) : shot.power) : hc ? hc.lastPower : 0;
    const zone = p >= POWER.risk ? 'risk' : p >= POWER.strong ? 'strong' : 'soft';
    if (on) {
      this.power.className = `power show ${zone}`;
      this.powerFill.style.width = `${p * 100}%`;
      this.powerTxt.textContent = `${Math.round(p * 100)}%${shot?.held && p < 1 ? ' · release to set' : ''}`;
    }
    // around the pointer: the same number where you are looking
    const aim = shot?.aim ?? (guided && s.pointer && s.inp ? s.inp.aim : null), out = !!aim && !onTable(aim.x, aim.z);
    const live = guided && !!s.pointer && (!!shot?.aim || (out && (s.m.phase === 'serveWait' && s.m.score.server === 0 || (s.m.phase === 'rally' && s.m.lastHitter === 1))));
    this.ring.className = `pw-ring ${live ? 'show' : ''} ${zone} ${out ? 'out' : ''}`;
    if (live && s.pointer) {
      if (!shot || shot.held) { this.ring.style.left = `${s.pointer.x}px`; this.ring.style.top = `${s.pointer.y}px`; }
      this.ring.style.setProperty('--p', `${(shot ? p : 0) * 360}deg`);
      this.ringTxt.textContent = out ? 'OUT' : shot ? `${Math.round(p * 100)}` : '';
    }
  }

  /** The one thing to do now, in big letters. */
  private updateCue(s: HudState, guided: boolean) {
    const m = s.m, serving = guided && m.phase === 'serveWait' && m.score.server === 0;
    const cue = guided && s.hc ? s.hc.cue : null, c: Cue | 'serve' = serving ? 'serve' : cue === 'ready' ? null : cue; // once called, the power bar takes over
    const lastPt = m.points[m.points.length - 1], cheer = !c && !m.opts.practice && !!s.hc && (m.phase === 'pointOver' || m.phase === 'prePoint' || m.phase === 'matchOver') && lastPt?.winner === 0 && m.athletes[0].cheered !== lastPt.idx;
    const home = !!s.hc?.cueHome, id = `${cheer ? 'cheer' : c ?? ''}${s.pointer ? 'm' : ''}${home ? 'h' : ''}`;
    if (id === this.cueKey) return;
    this.cueKey = id;
    clear(this.cue);
    this.cue.className = `cue ${c ? 'show ' + c : ''} ${home ? 'home' : ''}`;
    const put = (keys: string[], text: string) => this.cue.append(...keys.map(k => h('kbd', null, k)), h('span', null, text));
    if (cheer) { this.cue.className = 'cue show cheer'; put(['G'], 'celebrate'); }
    else if (c === 'left') put(['A'], home ? '◄ back to the middle' : '◄ go left');
    else if (c === 'right') put(['D'], home ? 'back to the middle ►' : 'go right ►');
    else if (c === 'in') put(['W'], home ? '▲ back in position' : '▲ step in');
    else if (c === 'back') put(['S'], home ? '▼ back in position' : '▼ step back');
    else if (c === 'hit') put(s.pointer ? ['Click'] : ['←', '↑', '→'], s.pointer ? 'where you want it' : 'hit!');
    else if (c === 'serve') put(s.pointer ? ['Click'] : ['←', '↑', '→'], s.pointer ? 'where to serve' : 'serve');
  }

  shotFeedback(text: string, sub: string, good: boolean) {
    clear(this.feedback);
    this.feedback.className = `feedback show ${good ? 'good' : 'bad'}`;
    this.feedback.append(h('div', { class: 'fb-main' }, text), h('div', { class: 'fb-sub' }, sub));
    this.fbT = 1.4;
  }

  private updateSpin(s: HudState) {
    const m = s.m, me = m.athletes[0];
    const incoming = m.phase === 'rally' && m.lastHitter === 1;
    const r = me.read;
    const mode = s.inp?.assists.read ?? 'read';
    if (!incoming || !r) { this.spinPanel.classList.remove('show'); this.spinPanel.dataset.key = ''; return; }
    this.spinPanel.classList.add('show');
    const key = `${m.curShots.length}|${mode}|${r.top.toFixed(1)}`;
    if (this.spinPanel.dataset.key === key) return;
    this.spinPanel.dataset.key = key;
    clear(this.spinPanel);
    const opp = s.lastOppStroke;
    this.spinPanel.append(h('div', { class: 'hud-label' }, "OPPONENT'S SHOT"));
    if (opp) this.spinPanel.append(h('div', { class: 'sp-stroke' }, `${STROKE_LABEL[opp.stroke]}`, h('span', { class: 'sp-rubber' }, ` · ${opp.rubber} · ${opp.type}`)));
    if (mode === 'pro') {
      this.spinPanel.append(h('div', { class: 'sp-label' }, 'Read it yourself'), h('div', { class: 'sp-sub' }, 'Watch the stroke & rubber. Set the racket angle.'));
      return;
    }
    const top = r.top * RPM, side = r.side * RPM;
    const sig = mode === 'full' ? 0 : r.sigma * RPM;
    const lbl = spinLabel(r.top, r.side);
    const scale = 7000;
    const pos = (v: number) => clamp(50 + (v / scale) * 50, 0, 100);
    const band = h('div', { class: 'sp-band', style: `left:${pos(top - 1.64 * sig)}%;width:${Math.max(1.5, pos(top + 1.64 * sig) - pos(top - 1.64 * sig))}%` });
    const dot = h('div', { class: 'sp-dot', style: `left:${pos(top)}%` });
    this.spinPanel.append(
      h('div', { class: `sp-label ${r.top > 50 ? 'top' : r.top < -50 ? 'back' : ''}` }, lbl),
      h('div', { class: 'sp-scale' }, h('span', { class: 'sp-end back' }, 'BACK'), h('div', { class: 'sp-track' }, band, dot, h('div', { class: 'sp-zero' })), h('span', { class: 'sp-end top' }, 'TOP')),
      h('div', { class: 'sp-sub' }, mode === 'full' ? `${Math.round(Math.abs(top))} rpm${Math.abs(side) > 600 ? ` · side ${Math.round(Math.abs(side))}` : ''}` : `≈ ${Math.round(Math.abs(top) / 100) * 100} rpm ± ${Math.round((1.64 * sig) / 100) * 100} (90% CI)`),
    );
  }

  private updateServe(s: HudState) {
    const m = s.m;
    const serving = (m.phase === 'serveWait' || m.phase === 'toss') && m.score.server === 0 && !!s.inp;
    this.servePanel.classList.toggle('hidden', !serving);
    if (!serving || !s.inp) return;
    const key = `${s.inp.serveSpin}|${s.inp.serveLength}|${s.inp.serveStyle}|${m.phase}|${s.inp.assists.timing}|${s.inp.assists.mode}`;
    if (this.servePanel.dataset.key === key) return;
    this.servePanel.dataset.key = key;
    clear(this.servePanel);
    this.servePanel.append(
      h('div', { class: 'hud-label' }, 'YOUR SERVE'),
      h('div', { class: 'sv-grid' }, ...SERVE_KEYS.map((k: ServeSpin, i) => h('div', { class: `sv-opt ${s.inp!.serveSpin === k ? 'on' : ''}` }, h('kbd', null, String(i + 1)), SERVE_SPIN_LABEL[k]))),
      h('div', { class: 'sv-len' }, h('kbd', null, 'Z'), ...(['short', 'half', 'long'] as const).map(l => h('span', { class: `sv-l ${s.inp!.serveLength === l ? 'on' : ''}` }, SERVE_LENGTH_LABEL[l])), h('kbd', null, 'X')),
      h('div', { class: 'sv-len' }, h('kbd', null, 'V'), h('span', { class: 'sv-l on' }, SERVE_STYLE_LABEL[s.inp.serveStyle])),
      h('div', { class: 'sv-go' }, m.phase === 'serveWait' ? (s.inp.assists.mode !== 'pro' ? 'Click where the serve should land, or ← ↑ →' : 'A / D to choose where you stand · aim with the mouse · Click / Space to toss') : s.inp.assists.timing ? 'Striking…' : 'Click again to strike — low contact = better'),
    );
  }

  private drawSpark(wp: number[]) {
    const c = this.wpSpark, x = c.getContext('2d')!;
    x.clearRect(0, 0, c.width, c.height);
    x.strokeStyle = 'rgba(255,255,255,0.15)'; x.setLineDash([3, 3]); x.beginPath(); x.moveTo(0, c.height / 2); x.lineTo(c.width, c.height / 2); x.stroke(); x.setLineDash([]);
    if (wp.length < 2) return;
    const n = Math.max(wp.length, 20);
    x.lineWidth = 2; x.strokeStyle = '#22d3ee'; x.beginPath();
    wp.forEach((v, i) => { const px = (i / (n - 1)) * c.width, py = (1 - v) * (c.height - 4) + 2; i ? x.lineTo(px, py) : x.moveTo(px, py); });
    x.stroke();
  }

  destroy() { this.el.remove(); }
}
