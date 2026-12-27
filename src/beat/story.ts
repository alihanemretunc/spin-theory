// The story of Rally Beat, told in a few lines before and after each level.
import type { Mood } from './anime';
export interface Line { who: string; mood: Mood; text: string }
export interface Chapter { id: string; foe: string; name: string; short: string; before: Line[]; after: Line[] }

export const PROLOGUE: Line[] = [
  { who: 'henrik', mood: 'calm', text: 'This radio belonged to your grandfather, Aren. He never watched a match. He listened.' },
  { who: 'aren', mood: 'calm', text: 'Listened? To table tennis?' },
  { who: 'henrik', mood: 'smile', text: 'Tock, tick, tock. He said every great rally is a song for two players. Close your eyes. Turn the dial.' },
  { who: 'aren', mood: 'fierce', text: 'The table... it is glowing.' },
];
export const CHAPTERS: Chapter[] = [
  { id: 'karlsson-jha', foe: 'sol', name: 'First Light', short: 'Karlsson – Jha',
    before: [{ who: 'sol', mood: 'smile', text: 'So somebody found the frequency! I am Sol, an echo. I keep the rhythm of one real match, shot by shot.' }, { who: 'aren', mood: 'calm', text: 'What do I have to do?' }, { who: 'sol', mood: 'fierce', text: 'Do not break the song. Hit when the ring closes.' }],
    after: [{ who: 'sol', mood: 'shout', text: 'You kept it alive! Did you hear it? The melody was you.' }] },
  { id: 'lebrun-gauzy', foe: 'volt', name: 'Blue Lightning', short: 'Lebrun – Gauzy',
    before: [{ who: 'volt', mood: 'shout', text: 'Too slow, too slow! Frankfurt, two Frenchmen, no time to breathe. Keep up!' }, { who: 'aren', mood: 'fierce', text: 'You talk faster than you play.' }],
    after: [{ who: 'volt', mood: 'hurt', text: 'Okay. That was... quick.' }, { who: 'henrik', mood: 'smile', text: 'He is smiling, Aren. Echoes only smile when the song was good.' }] },
  { id: 'malong-assar', foe: 'onyx', name: 'The Quiet Fire', short: 'Ma Long – Assar',
    before: [{ who: 'onyx', mood: 'calm', text: 'The best in the world do not hurry. They arrive.' }, { who: 'aren', mood: 'calm', text: 'My hands are shaking.' }, { who: 'onyx', mood: 'fierce', text: 'Good. Then you are listening.' }],
    after: [{ who: 'onyx', mood: 'smile', text: 'You did not chase the ball. You waited for it. Remember this feeling.' }] },
  { id: 'lin-harimoto', foe: 'comet', name: 'Twin Comets', short: 'Lin Shidong – Harimoto',
    before: [{ who: 'comet', mood: 'smile', text: 'Two matches, one teenager, no fear. I carry both. Which one breaks you?' }, { who: 'aren', mood: 'fierce', text: 'Neither.' }],
    after: [{ who: 'comet', mood: 'shout', text: 'Ha! Again! No? Fine. The next one is cold, I warn you.' }] },
  { id: 'moregardh-falck', foe: 'frost', name: 'Northern Lights', short: 'Möregårdh – Falck',
    before: [{ who: 'frost', mood: 'calm', text: 'Two Swedes who know each other by heart. Every trick answered by another trick.' }, { who: 'henrik', mood: 'smile', text: 'I was there for this one. Trust your ears, not your eyes.' }],
    after: [{ who: 'frost', mood: 'smile', text: 'Your grandfather stopped here. He never heard the last song.' }, { who: 'aren', mood: 'calm', text: 'Then I will play it for him.' }] },
  { id: 'fan-lin', foe: 'nova', name: 'The Last Frequency', short: 'Fan Zhendong – Lin Yun-Ju',
    before: [{ who: 'nova', mood: 'fierce', text: 'A semi-final at one hundred and fifty beats a minute. Real people played this. With real hearts.' }, { who: 'aren', mood: 'fierce', text: 'Mine is ready.' }],
    after: [{ who: 'nova', mood: 'smile', text: 'Listen. The radio is quiet.' }, { who: 'aren', mood: 'smile', text: 'No. It is just waiting for the next rally.' }, { who: 'henrik', mood: 'smile', text: 'He would have loved this, Aren.' }] },
];
