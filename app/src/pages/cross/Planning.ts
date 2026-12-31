// What happens with one scramble in the Planner: trying something, going back to the scramble, and following a solution. It decides what the
// cube on screen and the tiles show, for a smart cube as well as for the mouse and the keyboard. It draws nothing itself.
//
// While a smart cube is connected, the cube on screen only ever shows its position. So whatever is asked of someone starts from there: first
// the turns that lead back to the scramble, and then the solution. Without one, the cube on screen goes back by itself.

import type { Slot } from '../../cases/cases.ts';
import type { Solution } from '../../cross/list.ts';
import { frontOf, inHands, TURN_TO } from '../../cross/holding.ts';
import { sideColors } from '../../cube/colors.ts';
import { applyMove, applyMoves, type CubeState, SOLVED, turnBack } from '../../cube/cube.ts';
import { type Face, FACES } from '../../cube/geometry.ts';
import { inverse, join, type Move } from '../../cube/notation.ts';
import { type Pieces, toPieces } from '../../cube/pieces.ts';
import { LIVE_TURN } from '../../cube3d/CubeView.ts';
import { TypedCube } from '../../keys/typing.ts';
import { NOT_PLAYING, type PausingTurner, Player, type PlayerStatus } from '../../playback/Player.ts';
import type { Scramble } from '../../scramble/ScrambleLine.ts';
import { type FindRoute, Following, type FollowStatus } from '../../smart/Following.ts';
import { crossGoal } from '../../smart/goals.ts';
import { countMoves } from '../../smart/ScrambleGuide.ts';
import type { SmartCube } from '../../smart/SmartCube.ts';
import { tidy, type Trail, wayBackFrom } from '../../smart/Trail.ts';
import { watchWholeTurns } from '../../smart/WholeTurns.ts';

/** A solution that starts from where the cube was, and not from the scramble. */
export interface Here {
  solution: Solution;
  /** The same turns with the usual side in front. */
  usual: Move[];
  /** How the whole cube was turned already, to be held like this. */
  turn: Move;
}

/** How far someone is with a scramble. It's kept while the app is open, also when another page is on screen. */
export interface Plan {
  scramble: Scramble | null;
  /** back: turning back to the scramble on a real cube. solution: one is on screen. */
  stage: 'plan' | 'back' | 'solution';
  /** Which hints are open. */
  hints: readonly boolean[];
  /** Which one of the list. */
  pick: number;
  here: Here | null;
  /** What was turned since the scramble, when the solution or the way back was asked for. */
  own: readonly Move[];
  /** The way back to the scramble. It comes before the solution. */
  way: readonly Move[];
  /** Where all of that starts. */
  from: CubeState;
  step: number;
  /** What was turned on screen while planning. */
  typed: readonly Move[];
  /** In how many moves someone solved it. */
  won: number | null;
  tab: 'solutions' | 'options';
  /** The two ways out next to the cube. Stretching is only shown when it opens. */
  bar: 'closed' | 'open';
  isStuck: boolean;
  /** It opened by itself. That happens once for each scramble. */
  hasOpened: boolean;
  firstTurnAt: number | null;
}

const FRESH = { stage: 'plan', hints: [], pick: 0, here: null, own: [], way: [], step: 0, typed: [], won: null, bar: 'closed', isStuck: false, firstTurnAt: null } as const;
export const newPlan = (scramble: Scramble | null): Plan => ({ ...FRESH, scramble, from: scramble?.state ?? SOLVED, tab: 'options', hasOpened: false });

/** The tiles of a solution: how to hold the cube, when that's different, and then the moves. */
export const tilesOf = ({ front, moves }: Solution): Move[] => (front ? [TURN_TO[front], ...moves] : moves);

export interface PlanningStatus {
  plan: Plan;
  player: PlayerStatus;
  /** What a smart cube does with the scramble. */
  follow: FollowStatus | null;
  /** How many turns were made since the scramble, while planning. */
  turns: number;
  /** moving: the cube on screen goes back by itself. looking: a solution from here is being worked out. */
  busy: 'moving' | 'looking' | null;
  problem: string | null;
}

/** After this long the bar opens by itself, in ms, but never this soon after a turn. */
export const STUCK = { cross: 60_000, withPairs: 120_000, quiet: 2000 };
const LOOK_EVERY = 400;
/** Going back by itself takes at most so long for one turn, and for all of them. */
const GO_BACK = { turn: 170, all: 1100 };
/** Putting the scramble on the cube takes at most this long for each turn. */
const APPLY = 150;
/** A turn with the keyboard takes at most this long. */
const TYPED_TURN = 100;

export interface Outside {
  view: PausingTurner;
  cube: SmartCube;
  trail: Trail;
  findRoute: FindRoute;
  solveHere: (position: Pieces, slots: readonly Slot[], names: string) => Promise<Solution | null>;
  turnTime: () => number;
  wantsLessMotion: () => boolean;
  /** Nothing else is in front of the page, like a menu. */
  isInFront: () => boolean;
  changed: () => void;
  now?: () => number;
}

export class Planning {
  private readonly out: Outside;
  private readonly now: () => number;
  private readonly player: Player;
  private readonly following: Following;
  private readonly stops: (() => void)[];
  private plan: Plan;
  private typed = new TypedCube();
  private isDone: (state: CubeState) => boolean = () => false;
  private busy: PlanningStatus['busy'] = null;
  private problem: string | null = null;
  private playerStatus: PlayerStatus = NOT_PLAYING;
  private wasLive: boolean;
  private lastTurnAt = 0;
  /** Goes up when something else is on screen, so that an answer to an older question is ignored. */
  private round = 0;
  /** Ends going back at once. */
  private arrive: (() => void) | null = null;
  status: PlanningStatus;

  constructor(outside: Outside, plan: Plan) {
    this.out = outside;
    this.plan = plan;
    this.now = outside.now ?? (() => performance.now());
    const { cube, view } = outside;
    this.player = new Player(view, outside.turnTime, (status) => { this.playerStatus = status; this.publish(); }, true);
    // First, so that it knows about every turn before anything here does.
    this.following = new Following(cube, outside.findRoute, { changed: () => this.publish(), mayStart: () => true, started: () => {}, finished: () => {}, show: () => {} });
    this.wasLive = this.isLive;
    this.status = this.look();
    const timer = setInterval(() => this.openWhenStuck(), LOOK_EVERY);
    this.stops = [
      () => clearInterval(timer),
      () => this.following.stop(),
      cube.on('turn', ({ move, state }) => this.liveTurn(move, state)),
      cube.on('jump', () => this.meet()),
      cube.subscribe(() => { if (this.wasLive && !this.isLive) this.lose(); }),
      watchWholeTurns(cube, () => this.waitsForTurn, () => false, () => cube.colors.top),
    ];
    this.start(true);
  }

  /** Returns how far it got, to go on from there later. */
  stop(): Plan {
    this.arrive?.();
    this.round++;
    this.busy = null;
    this.player.halt();
    this.stops.forEach((s) => s());
    return { ...this.plan, step: this.playerStatus.step, typed: this.typed.turns };
  }

  /** Another scramble is on screen, or none. */
  open(scramble: Scramble | null): void {
    if (scramble === this.plan.scramble) return;
    this.arrive?.();
    this.plan = newPlan(scramble);
    this.start(false);
  }

  private get isLive(): boolean {
    return this.out.cube.position !== null;
  }
  /** The scramble is on the real cube, or was. */
  private get isScrambled(): boolean {
    return ['ready', 'solving', 'over'].includes(this.following.status.mode);
  }
  private get scrambled(): CubeState {
    return this.plan.scramble?.state ?? SOLVED;
  }
  private get slots(): readonly Slot[] {
    return this.plan.scramble?.cross?.pairs ?? [];
  }

  private start(isFirst: boolean): void {
    this.round++;
    this.busy = null;
    this.problem = null;
    const { plan } = this;
    this.isDone = crossGoal(this.slots);
    this.typed = new TypedCube(this.scrambled);
    plan.typed.forEach((m) => this.typed.turn(m));
    this.aim();
    if (this.isLive) {
      if (isFirst) this.out.view.setState(this.out.cube.position!);
      this.meetPlan();
    } else if (plan.stage === 'solution') {
      // On screen the way back isn't needed any more.
      if (!plan.here) this.set({ from: this.scrambled, way: [], own: [], step: Math.max(0, plan.step - plan.way.length) });
      this.player.load(this.plan.from, this.path, this.plan.step);
    } else {
      this.set({ stage: 'plan', way: [], own: [] });
      this.showTyped();
    }
    this.publish();
  }

  /** The real cube follows the scramble, unless it was scrambled already. */
  private aim(): void {
    const { scramble } = this.plan;
    this.following.aim(scramble && { moves: scramble.moves, state: scramble.state, isDone: this.isDone }, false);
    if (scramble && this.isLive && this.out.trail.since(scramble.state)?.length) this.following.resume();
  }

  private showTyped(): void {
    this.player.letGo();
    this.out.view.setState(this.typed.state);
  }

  // ---------------------------------------------------------------- what is on screen

  get solution(): Solution | null {
    const { here, pick, scramble } = this.plan;
    return here?.solution ?? scramble?.cross?.list.solutions[pick] ?? null;
  }
  /** What is followed: the way back, if there is one, and then the solution. */
  private get path(): Move[] {
    const { stage, way, here } = this.plan;
    if (stage === 'back' || !this.solution) return [...way];
    return [...way, ...(here ? here.solution.moves : tilesOf(this.solution))];
  }

  private set(change: Partial<Plan>): void {
    this.plan = { ...this.plan, ...change };
  }
  private look(): PlanningStatus {
    const { mode } = this.following.status;
    return { plan: this.plan, player: this.playerStatus, follow: mode === 'off' || !this.isLive ? null : this.following.status, turns: this.turns, busy: this.busy, problem: this.problem };
  }
  private publish(): void {
    if (!this.stops) return;
    this.status = this.look();
    this.out.changed();
  }

  /** What someone turned on their real cube since the scramble, or null when nobody knows or it isn't scrambled yet. */
  private get real(): Move[] | null {
    return this.plan.scramble && this.isLive && this.isScrambled ? this.out.trail.since(this.scrambled) : null;
  }
  private get turns(): number {
    if (this.plan.stage !== 'plan' || !this.plan.scramble) return 0;
    if (this.isLive) return tidy(this.real ?? []).length;
    return this.typed.straight === this.scrambled ? 0 : this.typed.count;
  }

  // ---------------------------------------------------------------- the real cube

  private liveTurn(move: Move, state: CubeState): void {
    this.lastTurnAt = this.now();
    const { stage } = this.plan;
    if (stage !== 'plan' && ['solving', 'over'].includes(this.following.status.mode)) this.player.follow(move);
    else this.out.view.turn(move, LIVE_TURN, () => {});
    // Scrambled just now, so from here on the solution is followed.
    if (stage === 'solution' && this.following.status.mode === 'ready') this.player.attach(this.plan.from, this.path, state);
    if (stage === 'back' && state === this.scrambled) this.isBack();
    if (stage === 'plan') this.tried(this.isScrambled && this.isDone(state) ? countMoves(this.real ?? []) : 0);
    this.publish();
  }

  /** After an own turn. `won` is in how many moves it's solved now, or 0. */
  private tried(won: number): void {
    if (!this.turns) return;
    this.set({ firstTurnAt: this.plan.firstTurnAt ?? this.now(), ...(won && this.plan.won === null && { won }) });
  }

  /** The real cube is at the scramble again, so everything starts from there. */
  private isBack(): void {
    this.set({ ...FRESH, hints: this.plan.hints });
    this.typed = new TypedCube(this.scrambled);
    this.aim();
  }

  /** It connected, lost turns, or its sides got other names. The cube on screen goes where the real one is. */
  private meet(): void {
    this.arrive?.();
    this.wasLive = true;
    this.round++;
    this.busy = null;
    this.player.letGo();
    this.out.view.setState(this.out.cube.position!);
    if (this.plan.scramble) {
      const own = this.out.trail.since(this.scrambled);
      const isFollowed = ['solving', 'over'].includes(this.following.status.mode);
      // Nobody knows how it got there, so it's scrambled again from here.
      if (own === null ? isFollowed : !isFollowed && own.length > 0) this.aim();
    }
    this.meetPlan();
    this.publish();
  }

  /** What's asked of someone starts from where the real cube is now. */
  private meetPlan(): void {
    const { stage, here, from } = this.plan;
    const position = this.out.cube.position!;
    if (stage === 'plan') {
      this.set({ typed: [] });
      return;
    }
    // Still somewhere on the way, like after connecting again.
    const { path } = this;
    if (this.isScrambled && isOn(from, path, position)) {
      if (stage === 'back' && position === this.scrambled) this.isBack();
      else this.player.attach(from, path, position);
      return;
    }
    if (stage === 'back') {
      if (this.real?.length) this.askBack();
      else this.isBack();
      return;
    }
    if (here) this.set({ here: null });
    if (this.isScrambled && isOn(this.scrambled, tilesOf(this.solution!), position)) {
      this.set({ from: this.scrambled, own: [], way: [] });
      this.player.attach(this.scrambled, this.path, position);
    } else this.askSolution();
  }

  /** On the real cube: first the way back to the scramble, if it was turned, and then the solution. */
  private askSolution(): void {
    const own = this.real;
    const position = this.out.cube.position!;
    this.set(own?.length ? { from: position, own: tidy(own), way: wayBackFrom(own) } : { from: this.scrambled, own: [], way: [] });
    this.player.attach(this.plan.from, this.path, own?.length ? position : this.scrambled);
  }
  private askBack(): void {
    const own = this.real!;
    const from = this.out.cube.position!;
    this.set({ ...FRESH, hints: this.plan.hints, stage: 'back', from, own: tidy(own), way: wayBackFrom(own) });
    this.player.attach(from, this.path, from);
  }

  /** It isn't connected any more. The cube on screen stays as it was, and the mouse and the keyboard can go on from there. */
  private lose(): void {
    this.wasLive = false;
    this.round++;
    this.busy = null;
    const { stage, here } = this.plan;
    const own = this.plan.scramble && this.isScrambled ? this.out.trail.since(this.scrambled) : null;
    this.typed = new TypedCube(this.scrambled);
    own?.forEach((m) => this.typed.turn(m));
    if (stage === 'back') this.set({ ...FRESH, hints: this.plan.hints });
    if (stage !== 'solution') {
      if (own === null) this.showTyped();
    } else if (own === null && !here) {
      this.set({ from: this.scrambled, own: [], way: [] });
      this.player.load(this.scrambled, this.path);
    }
    this.publish();
  }

  /** While the tile that turns the whole cube is next, the motion sensor may see it. It never decides that anything is wrong. */
  private get waitsForTurn() {
    const { step, back, half } = this.playerStatus;
    const next = this.path[step];
    if (!this.isLive || this.plan.stage !== 'solution' || !this.isScrambled || back.length || half || !next || !TURN_TO.includes(next)) return null;
    return { status: { turning: false }, position: this.out.cube.position!, wholeTurn: next, turn: () => this.player.passRotation() };
  }

  // ---------------------------------------------------------------- the mouse, the keyboard and the player

  /** Someone took hold of the cube on screen. */
  grab(): void {
    this.arrive?.();
    this.player.halt();
  }

  turn(move: Move): void {
    this.arrive?.();
    if (this.isLive) return;
    this.lastTurnAt = this.now();
    // With the solution on screen its tiles follow along.
    if (this.plan.stage === 'solution') return this.player.type(move);
    const before = this.typed.state;
    this.typed.turn(move);
    this.spin(before, move);
  }

  undo(): void {
    this.arrive?.();
    if (this.isLive) return;
    if (this.plan.stage === 'solution') return this.player.untype();
    const before = this.typed.state;
    const move = this.typed.undo();
    if (move) this.spin(before, move);
  }

  private spin(before: CubeState, move: Move): void {
    this.player.letGo();
    this.out.view.setState(before);
    this.out.view.turn(move, Math.min(this.out.turnTime(), TYPED_TURN), () => {});
    if (this.plan.scramble) this.tried(this.isDone(this.typed.straight) ? this.typed.count : 0);
    this.publish();
  }

  /** The buttons and tiles of the player. A real cube can't play along. */
  play(what: (player: Player) => void): void {
    if (this.isLive || this.busy || this.plan.stage !== 'solution') return;
    what(this.player);
  }

  /** Puts the scramble on the cube on screen, turn by turn. */
  apply(): void {
    const { scramble } = this.plan;
    if (!scramble || this.isLive) return;
    this.arrive?.();
    this.round++;
    this.busy = null;
    if (this.plan.stage === 'solution' && !this.plan.here) {
      this.set({ from: this.scrambled, own: [], way: [] });
      this.player.load(this.scrambled, this.path);
    } else this.set({ ...FRESH, hints: this.plan.hints });
    this.typed = new TypedCube(this.scrambled);
    this.player.preview(SOLVED, scramble.moves, APPLY);
    this.publish();
  }

  /** The cube on screen goes back to the scramble by itself, and then something else happens. */
  private goBack(then: () => void): void {
    const { view } = this.out;
    this.player.halt();
    const turned = this.plan.stage === 'solution' ? [...this.plan.own, ...this.player.turned].reduce<Move[]>((all, m) => join(all, [m]), []) : this.typed.turns;
    const moves = inverse(turned);
    this.player.letGo();
    const finish = () => {
      this.arrive = null;
      this.busy = null;
      view.setState(this.scrambled);
      this.typed = new TypedCube(this.scrambled);
      then();
      this.publish();
    };
    if (!moves.length || this.out.wantsLessMotion()) return finish();
    this.busy = 'moving';
    this.arrive = finish;
    const time = Math.min(GO_BACK.turn, GO_BACK.all / moves.length);
    const next = () => {
      if (this.arrive !== finish) return;
      const move = moves.shift();
      if (move) view.turn(move, time, next);
      else finish();
    };
    next();
    this.publish();
  }

  // ---------------------------------------------------------------- the buttons

  setHint(number: number, isOpen: boolean): void {
    if (this.plan.stage !== 'plan') return;
    const hints = [...this.plan.hints];
    hints[number] = isOpen;
    this.set({ hints });
    this.publish();
  }

  /** "Show solution", and "Compare solutions" after solving it. */
  show(): void {
    if (!this.plan.scramble || this.busy === 'moving') return;
    this.leaveLooking();
    const go = () => {
      this.set({ stage: 'solution', tab: 'solutions', here: null, bar: 'closed', won: null, own: [], way: [], from: this.scrambled });
      if (this.isLive) this.askSolution();
      else this.player.load(this.scrambled, this.path);
    };
    if (this.isLive) {
      go();
      this.publish();
    } else this.goBack(go);
  }

  /** Another one from the list. */
  choose(pick: number): void {
    if (this.busy || this.plan.here || this.plan.stage !== 'solution' || pick === this.plan.pick) return;
    if (this.isLive) {
      this.set({ pick });
      this.askSolution();
      this.publish();
    } else {
      this.goBack(() => {
        this.set({ pick, own: [], way: [], from: this.scrambled });
        this.player.load(this.scrambled, this.path);
      });
    }
  }

  /** "Try it again": everything from the start, with all hints closed. */
  tryAgain(): void {
    if (this.busy) return;
    this.set({ tab: 'options' });
    if (this.isLive) {
      const own = tidy(this.real ?? []);
      if (own.length) this.askBack();
      else if (this.isScrambled) this.isBack();
      else this.set(FRESH);
      this.set({ hints: [] });
      this.publish();
    } else {
      this.goBack(() => {
        this.set(FRESH);
        this.showTyped();
      });
    }
  }

  /** "Back to the scramble". */
  back(): void {
    if (this.busy === 'moving' || this.plan.stage !== 'plan') return;
    this.leaveLooking();
    if (this.isLive) {
      if (tidy(this.real ?? []).length) this.askBack();
      this.publish();
    } else {
      this.goBack(() => {
        this.set({ ...FRESH, hints: this.plan.hints });
        this.showTyped();
      });
    }
  }

  setBar(isOpen: boolean): void {
    this.set({ bar: isOpen ? 'open' : 'closed', isStuck: false });
    this.publish();
  }
  setTab(tab: Plan['tab']): void {
    this.set({ tab });
    this.publish();
  }

  private openWhenStuck(): void {
    const { plan, turns, busy } = this;
    if (plan.stage !== 'plan' || plan.won !== null || plan.hasOpened || plan.firstTurnAt === null || !turns || busy) return;
    const now = this.now();
    if (now - plan.firstTurnAt < (this.slots.length ? STUCK.withPairs : STUCK.cross) || now - this.lastTurnAt < STUCK.quiet || !this.out.isInFront()) return;
    this.set({ bar: 'open', isStuck: true, hasOpened: true });
    this.publish();
  }

  private leaveLooking(): void {
    if (this.busy !== 'looking') return;
    this.round++;
    this.busy = null;
  }

  /** What each side of URFDLB is called now, and what that is from the usual hold. */
  private get hold(): { names: string; turn: Move } {
    if (!this.isLive) return { names: [...FACES].map((side) => FACES[[...FACES].findIndex((_, i) => this.typed.state[i * 9 + 4] === side)]).join(''), turn: '' };
    // Without a clear answer of the sensor it's held like the scramble was.
    const { colors, seenHold } = this.out.cube;
    const sides = sideColors(colors.top, colors.front);
    const front = seenHold?.top === colors.top ? frontOf([...FACES].find((f) => sides[f as Face] === seenHold.front)!) : 0;
    return { names: inHands([...FACES], front).join(''), turn: TURN_TO[front] };
  }

  /** "Solve from here". */
  async solveFromHere(): Promise<void> {
    if (this.busy || !this.turns) return;
    this.busy = 'looking';
    this.problem = null;
    const round = ++this.round;
    this.publish();
    const now = () => (this.isLive ? this.out.cube.position! : this.typed.state);
    try {
      for (;;) {
        const from = now();
        const { names, turn } = this.hold;
        const solution = await this.out.solveHere(toPieces(turnBack(from)), this.slots, names);
        if (round !== this.round) return;
        // Turned in the meantime. Then it has to be worked out again.
        if (from !== now()) continue;
        this.busy = null;
        if (!solution || !this.turns) break;
        const usual = solution.moves.map((m) => FACES[names.indexOf(m[0])] + m.slice(1));
        const own = this.isLive ? tidy(this.real ?? []) : this.typed.turns;
        const start = turn ? applyMove(from, turn) : from;
        this.set({ stage: 'solution', tab: 'solutions', here: { solution, usual, turn }, own, way: [], from: start, bar: 'closed' });
        if (this.isLive) this.player.attach(start, this.path, from);
        else this.player.load(start, this.path);
        break;
      }
    } catch (error) {
      if (round !== this.round) return;
      this.busy = null;
      this.problem = error instanceof Error ? error.message : String(error);
    }
    this.publish();
  }
}

/** Whether a real cube is somewhere on these moves. */
function isOn(start: CubeState, moves: readonly Move[], position: CubeState): boolean {
  return [...moves.keys(), moves.length].some((n) => turnBack(applyMoves(start, moves.slice(0, n))) === position);
}
