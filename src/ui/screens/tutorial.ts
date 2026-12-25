// Learn to Play: start the guided lesson and show its closing summary.

import { h, btn, screens } from '../dom';
import { save, persist } from '../../game/state';
import { STORY, npcProfile } from '../../game/roster';
import { FeederController } from '../../game/drills';
import { TutorialRun, TUT_STEPS } from '../../game/tutorial';
import { runMatch, quickPlayer, showMainMenu, showQuickMatch } from './menu';
import { sfx } from '../../audio/sfx';

export function startTutorial(back: () => void = showMainMenu) {
  sfx.ensure();
  const me = save.career ? save.career.player : quickPlayer(50, 'looper');
  let run: TutorialRun | null = null;
  const session = runMatch(
    { me, opp: npcProfile(STORY.coach), format: { bestOf: 1, pointsPerGame: 11 }, seed: 4242, aiLevel: 1, title: 'Learn to Play', practice: true,
      oppController: new FeederController(), firstServer: 1,
      // a forgiving set-up for the lesson, whatever the saved settings are
      tempo: 0.6, assists: { mode: 'easy', guide: true, timing: true, read: 'full', autoReturn: false, recover: true } },
    () => { const finished = !!run?.done; if (finished) { save.tutorialDone = true; persist(); } showTutorialEnd(finished, back); },
    undefined,
    { onEvent: e => run?.onEvent(e), onUpdate: dt => run?.update(dt) },
  );
  run = new TutorialRun(session);
  (session as unknown as { tutorial: TutorialRun }).tutorial = run; // test hook
  session.hud?.message('Learn to Play', 'Coach Henrik feeds the balls. Take your time', 'big', 2.4);
}

function showTutorialEnd(finished: boolean, back: () => void) {
  const last = TUT_STEPS[TUT_STEPS.length - 1];
  const el = h('div', { class: 'screen panel-screen' }, h('div', { class: 'panel' },
    h('div', { class: 'panel-head' }, h('div', null, h('div', { class: 'hub-week' }, 'LEARN TO PLAY'), h('h1', null, finished ? 'Lesson complete' : 'Lesson stopped')),
      btn('Back', back, { cls: 'ghost', hotkey: 'Esc' })),
    h('p', { class: 'note' }, finished ? last.text : 'You can restart the lesson any time from the main menu. The full key list is under Pause → Controls.'),
    finished ? h('table', { class: 'ctable' }, h('tbody', null, ...last.keys.map(([k, what]) => h('tr', null, h('td', null, ...k.split(' ').map(x => h('kbd', null, x))), h('td', null, what))))) : null,
    h('div', { class: 'menu-list row-list' },
      btn('Play a quick match', () => showQuickMatch(), { cls: 'primary' }),
      btn('Repeat the lesson', () => startTutorial(back)),
      btn('Main menu', () => showMainMenu()))));
  screens.show({ el, onBack: back });
}
