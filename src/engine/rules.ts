// ITTF scoring: games to 11 (win by 2), service changes every 2 points and every point
// from 10-10, the player who served first in a game receives first in the next one,
// and in the deciding game ends are changed when a player first reaches 5 points.

export type PlayerIdx = 0 | 1;
export interface MatchFormat { bestOf: 1 | 3 | 5 | 7; pointsPerGame: 5 | 7 | 11 }

export interface PointResultInfo { gameWon: boolean; matchWon: boolean; changeEnds: boolean; winner: PlayerIdx }

export class Score {
  games: [number, number] = [0, 0];
  points: [number, number] = [0, 0];
  history: [number, number][] = [];
  timeoutsUsed: [boolean, boolean] = [false, false];
  private endsChangedInDecider = false;

  constructor(public format: MatchFormat, public firstServer: PlayerIdx) {}

  get gameIndex(): number { return this.games[0] + this.games[1]; }
  get gamesToWin(): number { return Math.ceil(this.format.bestOf / 2); }
  get deuceAt(): number { return this.format.pointsPerGame - 1; }
  get isDecider(): boolean { return this.games[0] === this.gamesToWin - 1 && this.games[1] === this.gamesToWin - 1; }
  get matchOver(): boolean { return this.games[0] >= this.gamesToWin || this.games[1] >= this.gamesToWin; }
  get matchWinner(): PlayerIdx | null { return this.games[0] >= this.gamesToWin ? 0 : this.games[1] >= this.gamesToWin ? 1 : null; }

  firstServerOfGame(g = this.gameIndex): PlayerIdx { return ((this.firstServer + g) % 2) as PlayerIdx; }

  /** Server for a given point state within a game. */
  static serverFor(a: number, b: number, firstServerOfGame: PlayerIdx, deuceAt: number): PlayerIdx {
    const total = a + b;
    const other = (1 - firstServerOfGame) as PlayerIdx;
    if (a >= deuceAt && b >= deuceAt) {
      return (total - 2 * deuceAt) % 2 === 0 ? firstServerOfGame : other;
    }
    return Math.floor(total / 2) % 2 === 0 ? firstServerOfGame : other;
  }

  get server(): PlayerIdx { return Score.serverFor(this.points[0], this.points[1], this.firstServerOfGame(), this.deuceAt); }
  get receiver(): PlayerIdx { return (1 - this.server) as PlayerIdx; }

  isGamePoint(p: PlayerIdx): boolean {
    const me = this.points[p], op = this.points[1 - p];
    return me + 1 >= this.format.pointsPerGame && me + 1 - op >= 2;
  }
  isMatchPoint(p: PlayerIdx): boolean { return this.isGamePoint(p) && this.games[p] === this.gamesToWin - 1; }

  /** 0 (relaxed) .. 1 (match point / deep deuce) */
  pressure(): number {
    const [a, b] = this.points;
    let pr = 0;
    if (a >= this.deuceAt - 2 || b >= this.deuceAt - 2) pr = 0.35;
    if (this.isGamePoint(0) || this.isGamePoint(1)) pr = 0.65;
    if (a >= this.deuceAt && b >= this.deuceAt) pr = 0.75;
    if (this.isMatchPoint(0) || this.isMatchPoint(1)) pr = 1;
    if (this.isDecider) pr = Math.min(1, pr + 0.15);
    return pr;
  }

  awardPoint(w: PlayerIdx): PointResultInfo {
    if (this.matchOver) throw new Error('match is over');
    this.points[w]++;
    const me = this.points[w], op = this.points[1 - w];
    let gameWon = false, matchWon = false, changeEnds = false;
    if (me >= this.format.pointsPerGame && me - op >= 2) {
      gameWon = true;
      this.history.push([this.points[0], this.points[1]]);
      this.games[w]++;
      this.points = [0, 0];
      matchWon = this.matchOver;
      if (!matchWon) changeEnds = true;
    } else if (this.isDecider && !this.endsChangedInDecider && me === (this.format.pointsPerGame === 11 ? 5 : Math.floor(this.format.pointsPerGame / 2))) {
      this.endsChangedInDecider = true;
      changeEnds = true;
    }
    return { gameWon, matchWon, changeEnds, winner: w };
  }

  label(): string { return `${this.games[0]}-${this.games[1]} (${this.points[0]}-${this.points[1]})`; }
}
