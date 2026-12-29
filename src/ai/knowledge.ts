import {
  type Card,
  type PlayerView,
  type Seat,
  type Suit,
  JOKER,
  buildDeck,
  jokerCallCard,
  leadSuit,
  mightyCard,
  suitOf,
} from '../engine';

/** What a seat can deduce from public play: cards gone, and suits each seat has shown void in. */
export interface Knowledge {
  played: Set<Card>;
  /** voids[seat] = suits that seat failed to follow. */
  voids: Set<Suit>[];
  /** Cards not in my hand and not yet played (held by others, or in the kitty/discards). */
  unseen: Card[];
}

export function analyse(v: PlayerView): Knowledge {
  const played = new Set<Card>();
  const voids = Array.from({ length: v.seats }, () => new Set<Suit>());
  const mighty = mightyCard(v.rules, v.contract.suit);
  for (const t of v.tricks) {
    const lead = leadSuit(t);
    for (const p of t.plays) {
      played.add(p.card);
      if (p === t.plays[0] || lead === 0) continue;
      // Mighty and the Joker may be played at any time, so only other cards prove a void.
      if (p.card !== JOKER && p.card !== mighty && suitOf(p.card) !== lead) voids[p.seat].add(lead);
    }
  }
  const mine = new Set([...v.hand, ...v.discards]);
  const unseen = buildDeck(v.rules).filter((c) => !played.has(c) && !mine.has(c));
  return { played, voids, unseen };
}

/** true = same team, false = opposing, null = unknown (friend not yet revealed). */
export function teammate(v: PlayerView, seat: Seat): boolean | null {
  if (seat === v.me) return true;
  const ruling = (s: Seat) => s === v.declarer || (v.friendKnown && s === v.friend);
  const noFriend = v.friendCall.kind === 'none' || (v.friendKnown && v.friend === null);
  const iRule = ruling(v.me);
  if (iRule) {
    if (seat === v.declarer) return true;
    if (v.friendKnown || noFriend) return seat === v.friend;
    return null;
  }
  // Not ruling: the declarer is an opponent; other seats are unknown until the friend shows.
  if (seat === v.declarer) return false;
  if (v.friendKnown || noFriend) return !ruling(seat);
  return null;
}

export function iAmRuling(v: PlayerView): boolean {
  return v.me === v.declarer || (v.friendKnown && v.friend === v.me);
}

export const special = (v: PlayerView) => ({
  mighty: mightyCard(v.rules, v.contract.suit),
  jokerCall: jokerCallCard(v.rules, v.contract.suit),
});
