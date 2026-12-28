// The story: four friends and their coach play the great rallies in five strange places. Each place knows something
// about patience, but nobody gives a speech. The thought behind it: "Contentment and greed" in Said Nursi's
// Twenty-Second Letter (Second Topic). The sentences here are our own.
import type { Mood } from './cast';
export interface Line { who: string; mood: Mood; text: string }
export interface Scene { place: string; who: string[]; lines: Line[] }
export interface Chapter { id: string; foe: string; name: string; /** the thought that stays after the rally */ word: string; before?: Scene; after?: Scene }

const at = (place: string, who: string[], ...l: [string, Mood, string][]): Scene => ({ place, who, lines: l.map(([who, mood, text]) => ({ who, mood, text })) });
export const CHAPTERS: Chapter[] = [
  // ---- the tree
  { id: 'karlsson-jha', foe: 'milo', name: 'Bare ground', word: 'Roots come first. Nobody claps for roots.',
    before: at('tree:0', ['milo', 'aren', 'teo'], ['milo', 'smile', 'Who puts a table out here?'], ['teo', 'calm', 'Somebody who wanted it quiet. Look, there is even a tree.'], ['aren', 'smile', 'It looks thirsty.'], ['teo', 'calm', 'It has looked like that for nine hundred years. It has never once gone looking for water.'], ['milo', 'fierce', 'Fine. Karlsson against Jha. Whoever hurries, loses.']) },
  { id: 'sathiyan-desai', foe: 'kaan', name: 'First rain', word: 'A tree does not run after the rain.' },
  { id: 'liang-achanta', foe: 'comet', name: 'Standing still', word: 'What it needs comes to where it stands.' },
  { id: 'kallberg-kang', foe: 'frost', name: 'Shade for others', word: 'It never hurried, and it never stopped.' },
  // ---- the bread
  { id: 'lebrun-gauzy', foe: 'volt', name: 'The empty field', word: 'Bread begins as a field.',
    before: at('bread:0', ['volt', 'milo', 'henrik'], ['milo', 'hurt', 'I am hungry. When do we eat?'], ['henrik', 'calm', 'You see the field. Then comes the mill, then the oven.'], ['volt', 'smile', 'Can we skip one?'], ['henrik', 'smile', 'Of course. Which one would you like to chew on: the grain, the flour or the dough?'], ['volt', 'fierce', 'Table. Now. Before I answer that.']) },
  { id: 'falck-pucar', foe: 'teo', name: 'Green', word: 'You cannot pull on the grass to make it grow.' },
  { id: 'robles-sathiyan', foe: 'nova', name: 'The mill', word: 'The mill turns at its own speed.' },
  { id: 'freitas-jorgic', foe: 'sol', name: 'The oven', word: 'Every step had its turn, and none was wasted.' },
  // ---- the stairs
  { id: 'achanta-poret', foe: 'onyx', name: 'Seven steps', word: 'The first step is already the stairs.',
    before: at('stairs:0', ['onyx', 'aren', 'kaan'], ['aren', 'shout', 'I can almost see the top!'], ['kaan', 'calm', 'Good. Now look at your feet.'], ['onyx', 'smile', 'I tried to take three at once this morning.'], ['aren', 'smile', 'And?'], ['onyx', 'hurt', 'The water is cold.']) },
  { id: 'malong-assar', foe: 'kaan', name: 'One more', word: 'Whoever jumps three steps falls four.' },
  { id: 'tanaka-thakkar', foe: 'comet', name: 'Above the water', word: 'Look at the next step, not at the last one.' },
  { id: 'dang-lebrun', foe: 'volt', name: 'Into the clouds', word: 'You came this high one ball at a time.' },
  // ---- the door
  { id: 'jorgic-boll', foe: 'frost', name: 'Nobody there', word: 'Wait with your hands busy.',
    before: at('door:0', ['frost', 'teo', 'aren'], ['aren', 'calm', 'What is behind it?'], ['frost', 'calm', 'A man waited here a whole evening. "He is not coming," he said, and went home.'], ['teo', 'hurt', 'And then?'], ['frost', 'smile', 'A minute later the door opened.'], ['aren', 'fierce', 'Then we stay. Serve.']) },
  { id: 'lin-harimoto', foe: 'onyx', name: 'A light far away', word: 'The guest may be one minute away.' },
  { id: 'ly-sathiyan', foe: 'nova', name: 'Lanterns', word: 'Light the lamp before you hear the steps.' },
  { id: 'kizukuri-falck', foe: 'sol', name: 'It opens', word: 'You do the knocking. The door opens from the other side.' },
  // ---- the night
  { id: 'moregardh-falck', foe: 'frost', name: 'Storm', word: 'Sleep runs from the one who grabs at it.',
    before: at('night:1', ['milo', 'aren', 'henrik'], ['milo', 'hurt', 'Before the final I told myself: sleep, sleep, sleep! I did not close an eye.'], ['aren', 'smile', 'What helped?'], ['milo', 'smile', 'Giving up on it. I was gone in a minute.'], ['henrik', 'calm', 'Same with the big point. Do your part, and open your hand.']) },
  { id: 'cho-liang', foe: 'comet', name: 'Loose grip', word: 'Hold the racket like a small bird.' },
  { id: 'lin-dang', foe: 'volt', name: 'Still water', word: 'Do your part. The rest was never yours to hold.' },
  { id: 'fan-lin', foe: 'onyx', name: 'Enough', word: 'Enough is a kind of victory.',
    after: at('night:4', ['henrik', 'aren', 'milo', 'kaan'], ['henrik', 'smile', 'So. Did you win?'], ['aren', 'smile', 'I forgot to look.'], ['milo', 'shout', 'He forgot to look! Twenty rallies, and he forgot to look!'], ['kaan', 'smile', 'Then he won.'], ['henrik', 'calm', 'Bread, anyone? It should be ready now.']) },
];
/** said when somebody was in a great hurry */
export const HASTE = ['You were in a hurry. The world was not.', 'The ball comes when it comes.', 'Let it come to you. It always does.', 'One breath later would have been enough.'];
const S = (a: string, b: string) => `${a} – ${b}`;
export const SHORT: Record<string, string> = { 'karlsson-jha': S('Karlsson', 'Jha'), 'sathiyan-desai': S('Sathiyan', 'Desai'), 'liang-achanta': S('Liang', 'Achanta'), 'kallberg-kang': S('Källberg', 'Kang'), 'lebrun-gauzy': S('F. Lebrun', 'Gauzy'), 'falck-pucar': S('Falck', 'Pucar'), 'robles-sathiyan': S('Robles', 'Sathiyan'), 'freitas-jorgic': S('Freitas', 'Jorgić'), 'achanta-poret': S('Achanta', 'Poret'), 'malong-assar': S('Ma Long', 'Assar'), 'tanaka-thakkar': S('Tanaka', 'Thakkar'), 'dang-lebrun': S('Dang Qiu', 'F. Lebrun'), 'jorgic-boll': S('Jorgić', 'Boll'), 'lin-harimoto': S('Lin Shidong', 'Harimoto'), 'ly-sathiyan': S('Ly', 'Sathiyan'), 'kizukuri-falck': S('Kizukuri', 'Falck'), 'moregardh-falck': S('Möregårdh', 'Falck'), 'cho-liang': S('Cho', 'Liang Yanning'), 'lin-dang': S('Lin Shidong', 'Dang Qiu'), 'fan-lin': S('Fan Zhendong', 'Lin Yun-Ju') };
