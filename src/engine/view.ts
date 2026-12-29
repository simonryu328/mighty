import type { Card } from './cards';
import type { RuleConfig } from './rules';
import type { Bid, FriendCall, HandResult, Phase, Redeal, Seat, Trick } from './state';
import type { HandState } from './state';

/**
 * Everything one seat is allowed to know. AI code takes only this type, so it cannot
 * read hidden hands (the original's BSW AI could; we deliberately don't allow it).
 */
export interface PlayerView {
  me: Seat;
  rules: RuleConfig;
  seats: number;
  active: boolean[];
  dealer: Seat;
  phase: Phase;
  turn: Seat;
  hand: Card[];
  handSizes: number[];
  /** Visible only to the declarer, and only while choosing discards. */
  kitty: Card[];
  /** Visible only to the declarer. */
  discards: Card[];
  bids: (Bid | 'pass' | null)[];
  high: { seat: Seat; bid: Bid } | null;
  declarer: Seat;
  contract: Bid;
  eliminated: Seat | null;
  friendCall: FriendCall;
  /** Known friend: when revealed, or when I am the friend. */
  friend: Seat | null;
  friendKnown: boolean;
  tricks: Trick[];
  /** Point cards won per seat (all cards when hideScored is off). */
  taken: Card[][];
  takenCount: number[];
  result: HandResult | Redeal | null;
}

export function viewFor(s: HandState, me: Seat): PlayerView {
  const iAmFriend = s.friend === me && s.friendCall.kind !== 'firstTrick';
  const friendKnown = s.friendRevealed || iAmFriend;
  const declarerSees = me === s.declarer;
  return {
    me,
    rules: s.rules,
    seats: s.seats,
    active: [...s.active],
    dealer: s.dealer,
    phase: s.phase,
    turn: s.turn,
    hand: [...s.hands[me]],
    handSizes: s.hands.map((h) => h.length),
    kitty: declarerSees && s.phase === 'kitty' ? [...s.kitty] : [],
    discards: declarerSees ? [...s.discards] : [],
    bids: s.bids.map((b) => (b && b !== 'pass' ? { ...b } : b)),
    high: s.high ? { seat: s.high.seat, bid: { ...s.high.bid } } : null,
    declarer: s.declarer,
    contract: { ...s.contract },
    eliminated: s.eliminated,
    friendCall: s.friendCall,
    friend: friendKnown ? s.friend : null,
    friendKnown,
    tricks: s.tricks.map((t) => ({ ...t, plays: t.plays.map((p) => ({ ...p })) })),
    taken: s.rules.hideScored && s.phase !== 'over' ? s.taken.map(() => []) : s.taken.map((t) => [...t]),
    takenCount: s.taken.map((t) => t.length),
    result: s.result,
  };
}
