// The story: four friends, an old hall and the café next door. In the evening they watch the great rallies,
// and then somebody always says: "Let's play that one."
import type { Mood } from './cast';
export interface Line { who: string; mood: Mood; text: string }
export interface Scene { place: string; who: string[]; lines: Line[] }
export interface Chapter { id: string; foe: string; name: string; before: Scene; after: Scene }

const cafe = (who: string[], lines: Line[]): Scene => ({ place: 'cafe', who, lines });
const at = (place: string, who: string[], lines: Line[]): Scene => ({ place, who, lines });
export const CHAPTERS: Chapter[] = [
  { id: 'karlsson-jha', foe: 'milo', name: 'Nobody misses',
    before: cafe(['teo', 'milo', 'aren'], [
      { who: 'teo', mood: 'shout', text: 'Stop, go back! Karlsson against Jha. Count with me. Nobody misses. Nobody!' },
      { who: 'milo', mood: 'smile', text: 'Easy. Aren and I could do that before the pancakes get cold.' },
      { who: 'aren', mood: 'smile', text: 'You could not return the bill last week, Milo.' },
      { who: 'milo', mood: 'fierce', text: 'Hall. Now. I am Jha, you are Karlsson. First one to miss pays.' }]),
    after: at('club', ['milo', 'aren', 'teo'], [
      { who: 'milo', mood: 'hurt', text: 'My legs. My legs are pancakes.' },
      { who: 'teo', mood: 'smile', text: 'You kept it alive to the last ball! And I filmed all of it. Nobody will believe this.' }]) },
  { id: 'lebrun-gauzy', foe: 'volt', name: 'The guest from across the river',
    before: at('mirror', ['volt', 'aren', 'teo'], [
      { who: 'volt', mood: 'smile', text: 'So this is the famous video? I am Valentin. We have a hall with heating, across the river.' },
      { who: 'teo', mood: 'calm', text: 'Lebrun against Gauzy, Frankfurt. Penhold backhand, very early, right after the bounce. Can you do that too?' },
      { who: 'volt', mood: 'shout', text: 'I do it in my sleep. Can he?' },
      { who: 'aren', mood: 'fierce', text: 'Wake up, then.' }]),
    after: at('mirror', ['volt', 'aren'], [
      { who: 'volt', mood: 'smile', text: 'Okay. Okay! Who taught you to stay that low?' },
      { who: 'aren', mood: 'smile', text: 'This mirror. And a coach who never said it was good.' }]) },
  { id: 'malong-assar', foe: 'kaan', name: 'Kaan does not talk much',
    before: at('night', ['kaan', 'aren', 'milo'], [
      { who: 'milo', mood: 'calm', text: 'Kaan carried the table out here. Alone. The lights in the hall are broken again.' },
      { who: 'kaan', mood: 'calm', text: 'Ma Long against Assar. Look at the feet, not at the arm.' },
      { who: 'aren', mood: 'calm', text: 'You hit like Assar, you know that?' },
      { who: 'kaan', mood: 'fierce', text: 'Then be quicker than me.' }]),
    after: at('night', ['kaan', 'aren', 'milo'], [
      { who: 'kaan', mood: 'smile', text: 'Good feet.' },
      { who: 'milo', mood: 'shout', text: 'Two words! He said two words! Aren, frame them!' }]) },
  { id: 'lin-harimoto', foe: 'comet', name: 'Sixteen and not afraid',
    before: at('roof', ['comet', 'teo', 'aren'], [
      { who: 'teo', mood: 'shout', text: 'This is Jun. Sixteen years old. He beat Valentin eleven to three. Three times!' },
      { who: 'comet', mood: 'smile', text: 'Harimoto takes the ball before it is up. I like that. I do not like waiting.' },
      { who: 'aren', mood: 'smile', text: 'I was like that once.' },
      { who: 'comet', mood: 'fierce', text: 'What happened?' }]),
    after: at('roof', ['comet', 'aren'], [
      { who: 'aren', mood: 'smile', text: 'That happened. You still have time, Jun.' },
      { who: 'comet', mood: 'shout', text: 'Again! Tomorrow! No, now!' }]) },
  { id: 'moregardh-falck', foe: 'frost', name: 'Cold hall, warm hands',
    before: at('court', ['frost', 'henrik', 'aren'], [
      { who: 'henrik', mood: 'smile', text: 'Elias and I come from the same town. The hall there was minus two in winter. You learned to have soft hands or none.' },
      { who: 'frost', mood: 'calm', text: 'Möregårdh against Falck. They know everything about each other. So they invent something new in every rally.' },
      { who: 'aren', mood: 'fierce', text: 'Then surprise me.' }]),
    after: at('court', ['frost', 'aren', 'henrik'], [
      { who: 'frost', mood: 'smile', text: 'Henrik said you panic when it gets slow. You do not panic.' },
      { who: 'henrik', mood: 'smile', text: 'Hm. That was good, Aren.' },
      { who: 'aren', mood: 'shout', text: 'Did everybody hear that? He said it!' }]) },
  { id: 'fan-lin', foe: 'onyx', name: 'The big hall',
    before: at('hall', ['onyx', 'milo', 'kaan', 'aren'], [
      { who: 'milo', mood: 'calm', text: 'All these seats. And at the club we argue about who sits on the good chair.' },
      { who: 'onyx', mood: 'calm', text: 'Fan Zhendong against Lin Yun-Ju. A semi-final. I have watched this rally a hundred times. I never found the mistake.' },
      { who: 'kaan', mood: 'smile', text: 'Feet, Aren.' },
      { who: 'aren', mood: 'fierce', text: 'Feet. Let us go, Ryo.' }]),
    after: at('cafe', ['teo', 'aren', 'milo', 'kaan'], [
      { who: 'milo', mood: 'shout', text: 'Sixty-four shots! Six! Ty! Four!' },
      { who: 'teo', mood: 'smile', text: 'Somewhere people are sitting in a café now and watching you. And one of them says: easy.' },
      { who: 'aren', mood: 'smile', text: 'Good. The hall is open every evening.' }]) },
];
export const SHORT: Record<string, string> = { 'karlsson-jha': 'Karlsson – Jha', 'lebrun-gauzy': 'Lebrun – Gauzy', 'malong-assar': 'Ma Long – Assar', 'lin-harimoto': 'Lin Shidong – Harimoto', 'moregardh-falck': 'Möregårdh – Falck', 'fan-lin': 'Fan Zhendong – Lin Yun-Ju' };
