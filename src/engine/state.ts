import type { Card, Suit } from './cards';
import type { RuleConfig } from './rules';

export type Seat = number;

/** A contract (공약): how many point cards the ruling party promises, and the trump suit (0 = no-trump). */
export interface Bid {
  count: number;
  suit: Suit;
}

/** Friend call (spec §7.6). */
export type FriendCall =
  | { kind: 'none' }
  | { kind: 'firstTrick' } // 초구 프랜드
  | { kind: 'player'; seat: Seat }
  | { kind: 'card'; card: Card };

export interface Play {
  seat: Seat;
  card: Card;
}

export interface Trick {
  leader: Seat;
  plays: Play[];
  /** Suit named by the leader when the Joker leads ("기루다컴 !", "삽컴 !" …). */
  jokerSuit: Suit;
  /** Leader announced "조커 콜 !" when leading the Joker-call card. */
  jokerCall: boolean;
  winner: Seat | null;
}

export type Phase = 'election' | 'eliminate' | 'kitty' | 'friend' | 'play' | 'over';

export interface HandResult {
  kind: 'played';
  declarer: Seat;
  friend: Seat | null;
  contract: Bid;
  rulingPoints: number;
  defensePoints: number;
  won: boolean;
  run: boolean;
  backRun: boolean;
  base: number;
  /** Multipliers applied, in order, for the result screen ("x2 run", "x2 NT", …). */
  multipliers: { label: string; factor: number }[];
  value: number;
  /** Money change per seat (eliminated seats get 0). */
  delta: number[];
}

export type Redeal = { kind: 'dealMiss'; seat: Seat } | { kind: 'allPassed' };

export interface HandState {
  rules: RuleConfig;
  seats: number;
  /** false for the player eliminated in 6마. */
  active: boolean[];
  dealer: Seat;
  seed: number;
  phase: Phase;
  /** Whose decision it is. */
  turn: Seat;

  hands: Card[][];
  kitty: Card[];
  discards: Card[];

  // Election (선거)
  bids: (Bid | 'pass' | null)[];
  passed: boolean[];
  high: { seat: Seat; bid: Bid } | null;

  declarer: Seat;
  contract: Bid;
  eliminated: Seat | null;

  friendCall: FriendCall;
  /** Engine-only truth. Views expose it only once revealed, or to the friend themself. */
  friend: Seat | null;
  friendRevealed: boolean;

  tricks: Trick[];
  /** Cards won per seat (point cards and others). */
  taken: Card[][];

  result: HandResult | Redeal | null;
}

export type Action =
  | { type: 'bid'; seat: Seat; bid: Bid }
  | { type: 'pass'; seat: Seat }
  | { type: 'dealMiss'; seat: Seat }
  | { type: 'eliminate'; seat: Seat; card: Card }
  | { type: 'kitty'; seat: Seat; discard: Card[]; contract: Bid }
  | { type: 'friend'; seat: Seat; call: FriendCall }
  | { type: 'play'; seat: Seat; card: Card; jokerSuit?: Suit; jokerCall?: boolean };

export type GameEvent =
  | { type: 'dealt' }
  | { type: 'bid'; seat: Seat; bid: Bid }
  | { type: 'pass'; seat: Seat }
  | { type: 'elected'; seat: Seat; bid: Bid }
  | { type: 'redeal'; reason: Redeal }
  | { type: 'eliminated'; seat: Seat; card: Card }
  | { type: 'kittyTaken'; seat: Seat; count: number }
  | { type: 'discarded'; seat: Seat; count: number }
  | { type: 'contractChanged'; from: Bid; to: Bid }
  | { type: 'friendCalled'; call: FriendCall }
  | { type: 'played'; seat: Seat; card: Card; jokerSuit?: Suit; jokerCall?: boolean }
  | { type: 'trickWon'; seat: Seat; trick: number; points: number }
  | { type: 'friendRevealed'; seat: Seat | null }
  | { type: 'handOver'; result: HandResult };

export class IllegalAction extends Error {}
