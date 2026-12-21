// Story scenes and their triggers. The cast is fictional.

import { Career } from './state';
import { playerRank } from './career';

export type Speaker = 'hana' | 'selin' | 'kai' | 'oskar' | 'ren' | 'zhao' | 'you' | 'narrator';
export interface Line { who: Speaker; text: string }
export interface Scene { id: string; title?: string; lines: Line[] }

export const SPEAKERS: Record<Speaker, { name: string; role: string; color: string; initials: string }> = {
  hana: { name: 'Henrik Lindqvist', role: 'Coach · Northside TTC', color: '#1b998b', initials: 'HL' },
  selin: { name: 'Selim Aydın', role: 'Performance analyst', color: '#8b5cf6', initials: 'SA' },
  kai: { name: 'Kai Varga', role: 'Rival', color: '#d7263d', initials: 'KV' },
  oskar: { name: 'Oskar Brandt', role: '"The Wall of Kassel"', color: '#c9a227', initials: 'OB' },
  ren: { name: 'Ren Takeda', role: 'Penhold serve master', color: '#e5e7eb', initials: 'RT' },
  zhao: { name: 'Zhao Tianyi', role: 'World No. 1', color: '#c1121f', initials: 'ZT' },
  you: { name: 'You', role: '', color: '#22d3ee', initials: '' },
  narrator: { name: '', role: '', color: '#64748b', initials: '' },
};

const S = (id: string, title: string, ...lines: [Speaker, string][]): Scene => ({ id, title, lines: lines.map(([who, text]) => ({ who, text })) });

export const SCENES: Record<string, Scene> = {
  intro: S('intro', 'Northside, 6:40 a.m.',
    ['narrator', 'Northside Table Tennis Club. Four tables, one working radiator, and a banner from a regional title nobody here remembers winning.'],
    ['hana', 'You\'re early. Good. Early is the only advantage that costs nothing.'],
    ['hana', 'Three years ago two kids trained on table three. One of them left for the national academy at fifteen. Kai Varga. Left-handed, fast, and he never once picked up the balls.'],
    ['hana', 'The other one is standing in front of me. Rating 1200. Nobody has heard of you. That\'s about to change.'],
    ['selin', 'Hi — Selim. I measure things. Ball speed, spin, where you put the ball and where you lose points.'],
    ['selin', 'Every match you play, I log every shot. After it, you get the numbers. During it, you get one timeout — use it and I\'ll tell you what the data says.'],
    ['hana', 'And he\'s going to tell you things you don\'t want to hear. Listen to him anyway.'],
    ['hana', 'The circuit runs every other week: club opens, regional challengers, then the real circuit — Contender, Star, Champions, Masters. Best eight results in a year make your ranking. The top sixteen go to the Finals.'],
    ['hana', 'Start small. Win a club open. Then we\'ll talk about Kai.'],
  ),
  first_event: S('first_event', 'Debrief',
    ['hana', 'First event done. How it felt doesn\'t matter. What did the numbers say?'],
    ['selin', 'Check where you lost points — serve, receive, or the rally. Most club players lose the point in the first four shots and blame the tenth.'],
    ['hana', 'Train between events. The Training Center costs energy, not weeks. Rest when you\'re empty — a tired player reads spin late.'],
  ),
  kai_draw: S('kai_draw', 'An old friend',
    ['kai', 'Well, well. Table three, all grown up.'],
    ['kai', 'They teach us video analysis at the academy. I watched your last matches. All of them.'],
    ['kai', 'You still push long to the forehand when you\'re nervous. I\'ll be waiting there.'],
    ['hana', 'Ignore him. He talks when he\'s worried.'],
  ),
  kai_after_win: S('kai_after_win', 'Handshake',
    ['kai', '...Lucky.'],
    ['kai', 'Enjoy it. Next time I\'ll know more about you than you do.'],
    ['selin', 'That last sentence bothers me. Give me a day with the data.'],
  ),
  kai_after_loss: S('kai_after_loss', 'Handshake',
    ['kai', 'Told you. Forehand side, every time it mattered.'],
    ['kai', 'Don\'t take it personally. It\'s statistics.'],
    ['selin', 'He\'s not bluffing. I want to check something.'],
  ),
  brain: S('brain', 'Selim\'s discovery',
    ['selin', 'I went through Kai\'s placements against you, shot by shot. He isn\'t following a fixed plan. He\'s exploring.'],
    ['selin', 'Early in a match he tries every zone. Then he keeps hitting the ones that worked — but never stops testing the others completely. That\'s a multi-armed bandit. Thompson sampling, almost certainly.'],
    ['selin', 'For each zone he keeps a belief: a Beta distribution over "how often does this cause trouble". He samples from those beliefs, picks the best sample, and updates after every point.'],
    ['hana', 'In English, please.'],
    ['selin', 'He learns. Across matches. The more you play him, the sharper he gets — unless you change.'],
    ['selin', 'The good news: a learning opponent is a predictable one if you can see what it has learned. I rebuilt his model from the data. It\'s in your Rival dossier now.'],
    ['hana', 'So we use his own homework against him. Fix the zones he likes. Then he has to start exploring again — and exploring costs points.'],
  ),
  oskar: S('oskar', 'The Wall of Kassel',
    ['oskar', 'Young attacker. I have seen many of you.'],
    ['oskar', 'You will loop. I will chop. Somewhere around shot twelve you will get impatient. That is where your tournament ends.'],
    ['hana', 'Long pips. Remember the physics: his pimples return your topspin as backspin. The harder you loop, the heavier the chop that comes back.'],
    ['selin', 'Open your racket against his backhand — and vary the spin. A no-spin push to his long pips comes back with almost nothing on it. Then attack.'],
  ),
  ren: S('ren', 'Fifty serves',
    ['ren', 'Hello. Do you like serves?'],
    ['ren', 'I have one motion. From it, six spins. You will guess. Sometimes correctly.'],
    ['selin', 'His deception is high: the read error on his serves will be larger than usual. If you can\'t read it, play it safe — a short push with an open racket against anything that looks like backspin.'],
  ),
  zhao: S('zhao', 'World No. 1',
    ['narrator', 'The hall goes quiet in the way halls only do for one player.'],
    ['zhao', 'I read your numbers. Your receive is improving. Your third ball is not.'],
    ['zhao', 'Let\'s see which one is true today.'],
    ['hana', 'No pressure. Nobody expects anything. That\'s the most dangerous position in sport — for him.'],
  ),
  rank40: S('rank40', 'On the map',
    ['selin', 'You just broke into the world top 40. Your name now appears in other people\'s scouting reports.'],
    ['hana', 'Which means they\'ll start preparing for you. Keep changing.'],
  ),
  rank20: S('rank20', 'Top 20',
    ['hana', 'Top twenty. Sponsors are calling — I told them you\'re busy training.'],
    ['kai', '(text message) Congrats on top 20. Still behind me.'],
  ),
  rank10: S('rank10', 'Top 10',
    ['selin', 'Top ten. Your serve win rate is better than the average of everyone above you. Your receive is still the gap.'],
    ['hana', 'You remember that radiator at Northside? They fixed it. Apparently we\'re famous now.'],
  ),
  rank1: S('rank1', 'World No. 1',
    ['narrator', 'The ranking list updates at midnight. At 00:01 there is a new name at the top.'],
    ['hana', 'From table three.'],
    ['selin', 'I made a chart.'],
    ['hana', 'Of course you did.'],
  ),
  finals_in: S('finals_in', 'The Finals',
    ['hana', 'Top sixteen. You\'re going to the World Circuit Finals.'],
    ['selin', 'Fifteen opponents, every one of them with a file on you. Including Kai. Including Zhao.'],
    ['hana', 'Then let\'s give them something new to file.'],
  ),
  champion: S('champion', 'Champion',
    ['narrator', 'Match point. A loop, a block, a counter — and then silence, and then noise.'],
    ['hana', 'World Circuit champion.'],
    ['kai', 'Hey. ...Good match. Table three, huh?'],
    ['selin', 'For the record: my model had you as an outsider before the first round. Models are useful. They are not destiny.'],
    ['hana', 'Take a day off. Then we go again. Everybody has a file on you now.'],
  ),
  finals_lost: S('finals_lost', 'Next year',
    ['hana', 'The Finals. A year ago you were a 1200 at a club with no heating.'],
    ['selin', 'Every match you lost this season is in the data. That\'s next season\'s training plan.'],
    ['hana', 'Rest. Then we go again.'],
  ),
  low_energy: S('low_energy', 'Running on empty',
    ['hana', 'Your energy is low. Tired legs are late legs, and late legs mean late contact. Rest a week — the ranking can wait seven days.'],
  ),
};

const KAI_LINES = [
  'My model says you go to the backhand at 8-8. Let\'s see if it\'s right.',
  'Back for more data?',
  'You changed your serve. Cute. I\'ll adapt in about four points.',
  'Head to head says it all. Or it will, after today.',
  'Coach says I shouldn\'t talk to you before matches. Coach also says a lot of things.',
];

/** A short pre-match line from Kai for repeat meetings. */
export function kaiLine(c: Career): Scene {
  const h = c.h2h.kai ?? { w: 0, l: 0 };
  const k = (h.w * 3 + h.l * 7 + c.week) % KAI_LINES.length;
  const lines: [Speaker, string][] = [['kai', KAI_LINES[k]]];
  if (h.w > h.l) lines.push(['hana', `You lead the head-to-head ${h.w}-${h.l}. He knows it. That's why he's talking.`]);
  else if (h.l > h.w) lines.push(['selin', `He leads ${h.l}-${h.w}. Check the dossier: his model has a favourite zone. Take it away from him.`]);
  return S('kai_rematch', 'Rivalry', ...lines);
}

/** Pre-match scene for this opponent, if any (marks it seen). */
export function preMatchScene(c: Career, oppId: string): Scene | null {
  const once = (id: string) => { if (c.flags[id]) return null; c.flags[id] = true; return SCENES[id]; };
  if (oppId === 'kai') return once('kai_draw') ?? kaiLine(c);
  if (oppId === 'oskar') return once('oskar');
  if (oppId === 'ren') return once('ren');
  if (oppId === 'zhao') return once('zhao');
  return null;
}

/** Post-match scenes (first Kai match -> discovery of his learning model). */
export function postMatchScenes(c: Career, oppId: string, won: boolean): Scene[] {
  const out: Scene[] = [];
  if (oppId === 'kai' && !c.flags.kai_after) {
    c.flags.kai_after = true;
    out.push(won ? SCENES.kai_after_win : SCENES.kai_after_loss);
    c.flags.brain = true;
    out.push(SCENES.brain);
  }
  return out;
}

/** Scenes triggered when arriving at the hub (milestones). */
export function hubScenes(c: Career): Scene[] {
  const out: Scene[] = [];
  const once = (id: string) => { if (!c.flags[id]) { c.flags[id] = true; out.push(SCENES[id]); } };
  if (!c.flags.intro) once('intro');
  const r = playerRank(c);
  if (r <= 40 && c.rankingResults.length) once('rank40');
  if (r <= 20 && c.rankingResults.length) once('rank20');
  if (r <= 10 && c.rankingResults.length) once('rank10');
  if (r === 1 && c.rankingResults.length) once('rank1');
  if (c.energy < 25 && !c.flags[`low_energy_${c.season}`]) { c.flags[`low_energy_${c.season}`] = true; out.push(SCENES.low_energy); }
  return out;
}
