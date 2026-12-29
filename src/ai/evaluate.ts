import {
  type Card,
  type FriendCall,
  type RuleConfig,
  type Suit,
  JOKER,
  SUITS,
  isPoint,
  makeCard,
  mightyCard,
  powerOf,
  rankOf,
  suitOf,
} from '../engine';

/**
 * Hand strength for a trump choice, in "expected point cards the ruling party takes".
 * A hand-tuned heuristic (calibrated by scripts/calibrate.ts), not something from the original.
 */
export function handStrength(r: RuleConfig, hand: readonly Card[], trump: Suit): number {
  const mighty = mightyCard(r, trump);
  let s = 0;
  if (hand.includes(mighty)) s += 2.2;
  if (hand.includes(JOKER)) s += 2.0;
  const bySuit = new Map<Suit, Card[]>();
  for (const c of hand) {
    if (c === JOKER || c === mighty) continue;
    const su = suitOf(c);
    bySuit.set(su, [...(bySuit.get(su) ?? []), c]);
  }
  for (const su of SUITS) {
    const cs = (bySuit.get(su) ?? []).sort((a, b) => powerOf(b) - powerOf(a));
    if (trump !== 0 && su === trump) {
      s += cs.length * 0.9;
      for (const c of cs) {
        const rk = rankOf(c);
        s += rk === 1 ? 1.1 : rk === 13 ? 0.7 : rk === 12 ? 0.4 : rk === 11 ? 0.2 : 0;
      }
      continue;
    }
    // Side suits: aces and protected kings win; voids let trumps ruff.
    if (cs.length === 0 && trump !== 0) s += 0.6;
    if (cs.length > 0 && rankOf(cs[0]) === 1) s += trump === 0 ? 1.3 : 1.0;
    if (cs.length > 1 && rankOf(cs[0]) === 1 && rankOf(cs[1]) === 13) s += 0.6;
    if (trump === 0 && cs.length >= 4) s += 0.4 * (cs.length - 3);
  }
  // Points already in hand are likely kept; a friend and the kitty add on average.
  s += hand.filter(isPoint).length * 0.15;
  // Linear fit of points actually taken by Normal-AI declarers (scripts/calibrate.ts, 1,400 hands).
  return 7.0 + s * 0.85;
}

export function bestTrump(r: RuleConfig, hand: readonly Card[]): { suit: Suit; strength: number } {
  let best = { suit: 1 as Suit, strength: -Infinity };
  for (const su of [1, 2, 3, 4, 0] as Suit[]) {
    const st = handStrength(r, hand, su) - (su === 0 ? 0.8 : 0);
    if (st > best.strength) best = { suit: su, strength: st };
  }
  return best;
}

/** Discard three: never Mighty/Joker/trump; shed short side suits, keeping aces. */
export function chooseDiscards(r: RuleConfig, hand: readonly Card[], trump: Suit): Card[] {
  const mighty = mightyCard(r, trump);
  const keepPointsHome = !r.discardToDefense;
  const suitLen = (su: Suit) => hand.filter((c) => suitOf(c) === su && c !== mighty && c !== JOKER).length;
  const cost = (c: Card): number => {
    if (c === JOKER || c === mighty) return 1000;
    if (trump !== 0 && suitOf(c) === trump) return 500 + powerOf(c);
    let v = powerOf(c) * 2 + suitLen(suitOf(c)) * 3;
    if (rankOf(c) === 1) v += 60;
    if (isPoint(c)) v += keepPointsHome ? -2 : 8;
    return v;
  };
  return [...hand].sort((a, b) => cost(a) - cost(b)).slice(0, 3);
}

/** Friend choice: the strongest card we don't hold. */
export function chooseFriend(r: RuleConfig, hand: readonly Card[], discards: readonly Card[], trump: Suit): FriendCall {
  if (!r.friendSys) return { kind: 'none' };
  const have = new Set([...hand, ...discards]);
  const candidates: Card[] = [mightyCard(r, trump)];
  if (r.jokerFriend) candidates.push(JOKER);
  if (trump !== 0) candidates.push(makeCard(trump, 1), makeCard(trump, 13), makeCard(trump, 12));
  for (const su of SUITS) if (su !== trump) candidates.push(makeCard(su, 1));
  const pick = candidates.find((c) => !have.has(c));
  return pick ? { kind: 'card', card: pick } : { kind: 'firstTrick' };
}
