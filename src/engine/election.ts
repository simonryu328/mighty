import { type Card, JOKER, countPoints, rankOf, suitOf } from './cards';
import type { RuleConfig } from './rules';
import type { Bid, FriendCall, HandState, Seat } from './state';
import { mightyCard } from './trick';

// Election (선거), deal-miss and friend checks, ported from 0x431940 / 0x431b80 / 0x431ac0.

export const maxBid = (r: RuleConfig): number => (r.over20 ? 25 : 20);
export const minBid = (r: RuleConfig, suit: number): number => r.minScore - (r.ntMinus1 && suit === 0 ? 1 : 0);

/** Why a bid is refused during the election, or null when it is allowed. */
export function electionBidError(s: HandState, bid: Bid): string | null {
  const r = s.rules;
  if (bid.count < minBid(r, bid.suit)) return `The minimum bid is ${minBid(r, bid.suit)}.`;
  if (bid.count > maxBid(r)) return `The maximum bid is ${maxBid(r)}.`;
  if (s.high && bid.count <= s.high.bid.count) return 'You must bid a higher number.';
  return null;
}

export function canPass(s: HandState, seat: Seat): boolean {
  return !(s.high === null && seat === s.dealer && !s.rules.dealerPass);
}

/** Smallest count a new contract needs after the declarer has seen the kitty (spec §7.4). */
export function changeRequirement(r: RuleConfig, from: Bid, toSuit: number): number {
  if (toSuit === from.suit) return from.count;
  const raise = r.ntChange1 && (from.suit === 0 || toSuit === 0) ? 1 : r.changeTrump2 ? 2 : 1;
  return Math.min(from.count + raise, maxBid(r));
}

export function contractChangeError(r: RuleConfig, from: Bid, to: Bid): string | null {
  if (to.count > maxBid(r)) return `The maximum bid is ${maxBid(r)}.`;
  const need = changeRequirement(r, from, to.suit);
  if (Math.min(to.count, maxBid(r)) < need) {
    return to.suit === from.suit ? 'A contract can only go up.' : `Changing trump needs a bid of at least ${need}.`;
  }
  return null;
}

/** Deal-miss test (딜 미스) on a freshly dealt hand. */
export function isDealMiss(r: RuleConfig, hand: readonly Card[]): boolean {
  const mighty = mightyCard(r, 0);
  const hasMighty = hand.includes(mighty);
  const hasJoker = hand.includes(JOKER);
  let n = countPoints(hand);
  if (r.dmJokerCancels && hasJoker) n -= 1;
  if (r.dmOnlyMighty && hasMighty && n === 1) return true;
  if (r.dmOnlyTen && n === 1 && hand.some((c) => rankOf(c) === 10)) return true;
  if (r.dmOnlyEyeJack && n === 1 && hand.some((c) => rankOf(c) === 11 && (suitOf(c) === 1 || suitOf(c) === 3))) {
    return true;
  }
  if (hasJoker && r.dmJokerIsPoint) n += 1;
  if (hasMighty && !r.dmMightyIsPoint) n -= 1;
  if (r.dmNoPoint && n <= 0) return true;
  if (r.dmAllPoint && n >= hand.length) return true;
  return false;
}

export function friendCallError(s: HandState, call: FriendCall): string | null {
  const r = s.rules;
  if (!r.friendSys) return call.kind === 'none' ? null : 'These rules have no friend.';
  switch (call.kind) {
    case 'none':
    case 'firstTrick':
      return null;
    case 'player':
      if (call.seat === s.declarer) return 'You cannot call yourself.';
      if (call.seat < 0 || call.seat >= s.seats || !s.active[call.seat]) return 'That player is not in this hand.';
      return null;
    case 'card':
      if (call.card === JOKER && !r.jokerFriend) return 'The Joker cannot be called as friend under these rules.';
      if (call.card < 1 || call.card > JOKER) return 'Pick a card.';
      if (s.hands[s.declarer].includes(call.card) || s.discards.includes(call.card)) {
        return 'You already hold or discarded that card.';
      }
      return null;
  }
}

/** Seat that holds the friend card, resolved when the call is made (first-trick resolves later). */
export function resolveFriend(s: HandState, call: FriendCall): Seat | null {
  if (call.kind === 'player') return call.seat;
  if (call.kind === 'card') {
    const seat = s.hands.findIndex((h, i) => i !== s.declarer && h.includes(call.card));
    return seat >= 0 ? seat : null;
  }
  return null;
}
