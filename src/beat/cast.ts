// Who plays: the friends of the club and the players across the table. Original people, not portraits of real players.
// Faces and hair: tools/beat/cast.json (built by tools/beat/people.py). Colours: here.

export type Mood = 'calm' | 'fierce' | 'shout' | 'smile' | 'hurt' | 'blink';
export interface Cast { id: string; name: string; /** 0 fair .. 1 deep */ tone: number; /** warmth of the skin */ tint?: string; hair: string; grey?: number; brow?: string; eye: string; beard: number; shirt: string; trim: string; second: string; shorts: string; sock: string; shoe: string; height: number; head?: number; number: number; print: string; cut: 0 | 1 | 2 | 3; glasses?: boolean }

export const CAST: Record<string, Cast> = {
  // the friends of the club
  aren: { id: 'aren', name: 'Aren', tone: 0.24, hair: '#1a100b', eye: '#6b4a22', beard: 0.12, shirt: '#e9ebee', trim: '#c8452a', second: '#1d2a4a', shorts: '#1b2540', sock: '#e8e8e8', shoe: '#e9ecf0', height: 1.77, number: 7, print: '#1d2a4a', cut: 1 },
  milo: { id: 'milo', name: 'Milo', tone: 0.52, hair: '#120b08', eye: '#4a2c14', beard: 0.45, shirt: '#d89a2b', trim: '#1f4a45', second: '#f0ece2', shorts: '#1f3b38', sock: '#f0ece2', shoe: '#23404a', height: 1.72, number: 13, print: '#1f3b38', cut: 2 },
  kaan: { id: 'kaan', name: 'Kaan', tone: 0.22, hair: '#1b1310', eye: '#3a2412', beard: 0.95, shirt: '#1f5a43', trim: '#e6dcc2', second: '#123a2b', shorts: '#15201f', sock: '#d9d5c8', shoe: '#1d1f22', height: 1.86, number: 1, print: '#e6dcc2', cut: 3 },
  teo: { id: 'teo', name: 'Teo', tone: 0.08, hair: '#5a3519', eye: '#5f7a4a', beard: 0.2, shirt: '#574a86', trim: '#d9cdea', second: '#2b2547', shorts: '#231f38', sock: '#e6e2ee', shoe: '#c9c4d6', height: 1.8, number: 22, print: '#d9cdea', cut: 0, glasses: true },
  henrik: { id: 'henrik', name: 'Henrik', tone: 0.06, hair: '#8f8c88', brow: '#6d6964', eye: '#4d6b86', beard: 0.35, shirt: '#1f3a57', trim: '#d6b23c', second: '#e6e6e2', shorts: '#171c26', sock: '#dcdcd8', shoe: '#30343a', height: 1.84, number: 58, print: '#d6b23c', cut: 0, glasses: true },
  kid: { id: 'kid', name: 'Aren', tone: 0.24, hair: '#1a100b', eye: '#6b4a22', beard: 0, shirt: '#d8b348', trim: '#b8412f', second: '#f0ece2', shorts: '#2b4f73', sock: '#efefef', shoe: '#d8d8d8', height: 1.45, head: 1.13, number: 7, print: '#b8412f', cut: 0 },
  // the players across the table
  sol: { id: 'sol', name: 'Sol', tone: 0.42, hair: '#2b140a', eye: '#6a4218', beard: 0.55, shirt: '#b5411f', trim: '#e8c37a', second: '#3a1a1c', shorts: '#2a1518', sock: '#e8dcc8', shoe: '#dfc9a0', height: 1.8, number: 10, print: '#e8c37a', cut: 2 },
  volt: { id: 'volt', name: 'Valentin', tone: 0.05, hair: '#a07a45', brow: '#7a5a34', eye: '#46688f', beard: 0.15, shirt: '#24379a', trim: '#e6c94a', second: '#eef0f4', shorts: '#141a3c', sock: '#f0f0f0', shoe: '#e6e8ee', height: 1.76, number: 5, print: '#e6c94a', cut: 1 },
  onyx: { id: 'onyx', name: 'Ryo', tone: 0.16, hair: '#17110f', eye: '#2a1a12', beard: 0.05, shirt: '#1c1b21', trim: '#b02a35', second: '#4a141c', shorts: '#121116', sock: '#26252b', shoe: '#1b1a1f', height: 1.79, number: 4, print: '#b02a35', cut: 1 },
  comet: { id: 'comet', name: 'Jun', tone: 0.2, hair: '#19120f', eye: '#33200f', beard: 0, shirt: '#4a9c93', trim: '#2b2a5a', second: '#eef2f0', shorts: '#1c1d3a', sock: '#eef2f0', shoe: '#ecf0ee', height: 1.74, number: 9, print: '#2b2a5a', cut: 2 },
  frost: { id: 'frost', name: 'Elias', tone: 0.02, hair: '#b89b6c', brow: '#8c7450', eye: '#5a86a6', beard: 0.3, shirt: '#0f6f69', trim: '#eef2f2', second: '#0b3b46', shorts: '#0c2f38', sock: '#eef2f2', shoe: '#dfe6e8', height: 1.83, number: 11, print: '#eef2f2', cut: 3 },
  nova: { id: 'nova', name: 'Dario', tone: 0.34, hair: '#160d0a', eye: '#4f3216', beard: 0.75, shirt: '#caa03a', trim: '#6e1f4a', second: '#3c1533', shorts: '#30122a', sock: '#ece4d2', shoe: '#5a2344', height: 1.8, number: 88, print: '#3c1533', cut: 1 },
};
