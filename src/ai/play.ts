import {
  type Card,
  type PlayContext,
  type RuleConfig,
  type Seat,
  type Suit,
  type Trick,
  JOKER,
  SUITS,
  buildDeck,
  compareCards,
  countPoints,
  isPoint,
  jokerCallCard,
  jokerEffective,
  legalCards,
  mightyCard,
  mightyEffective,
  powerOf,
  suitOf,
} from '../engine';

/** Everything the card-play policy needs. Built from a PlayerView, or from a sampled world. */
export interface PlayInfo {
  rules: RuleConfig;
  trump: Suit;
  trickIndex: number;
  trick: Trick;
  hand: Card[];
  me: Seat;
  /** Seats that still play after me in this trick. */
  after: Seat[];
  /** true teammate / false opponent / null unknown. */
  mate: (seat: Seat) => boolean | null;
  /** Cards played in earlier tricks and in this one. */
  played: Set<Card>;
  ruling: boolean;
  /** Likely-void suits per seat (from failures to follow). */
  voids: Set<Suit>[];
}

export interface PlayChoice {
  card: Card;
  jokerSuit?: Suit;
  jokerCall?: boolean;
}

const ctxOf = (p: PlayInfo): PlayContext => ({ rules: p.rules, trump: p.trump, trickIndex: p.trickIndex });

function withCard(p: PlayInfo, card: Card, jokerSuit: Suit = 0): Trick {
  const t: Trick = { ...p.trick, plays: [...p.trick.plays, { seat: p.me, card }] };
  if (p.trick.plays.length === 0 && card === JOKER) t.jokerSuit = jokerSuit;
  return t;
}

function bestPlay(ctx: PlayContext, trick: Trick) {
  let best = trick.plays[0];
  for (const q of trick.plays.slice(1)) if (compareCards(ctx, trick, q.card, best.card) > 0) best = q;
  return best;
}

/** Cards that could still be played against us (not mine, not yet played). */
function outstanding(p: PlayInfo): Card[] {
  const mine = new Set(p.hand);
  return buildDeck(p.rules).filter((c) => !p.played.has(c) && !mine.has(c));
}

/** True when no outstanding card can beat `card` in this trick (ignores who holds what). */
function isBoss(p: PlayInfo, card: Card, trick: Trick, out: Card[]): boolean {
  const ctx = ctxOf(p);
  return out.every((o) => compareCards(ctx, { ...trick, plays: [...trick.plays, { seat: -1, card: o }] }, card, o) > 0);
}

/** Highest outstanding card of its own suit (Mighty and the Joker aside). */
function topOfSuit(p: PlayInfo, card: Card, out: Card[]): boolean {
  const mighty = mightyCard(p.rules, p.trump);
  const su = suitOf(card);
  return !out.some((o) => o !== mighty && o !== JOKER && suitOf(o) === su && powerOf(o) > powerOf(card));
}

/** Rough "how much I'd rather keep this card" for spending decisions. */
function keepValue(p: PlayInfo, c: Card): number {
  const ctx = ctxOf(p);
  if (c === mightyCard(p.rules, p.trump) && mightyEffective(ctx)) return 100;
  if (c === JOKER) return 90;
  const trumpBonus = p.trump !== 0 && suitOf(c) === p.trump ? 30 : 0;
  return trumpBonus + powerOf(c) + (isPoint(c) ? 3 : 0);
}

export function heuristicPlay(p: PlayInfo): PlayChoice {
  const ctx = ctxOf(p);
  const legal = legalCards(ctx, p.hand, p.trick);
  if (legal.length === 1) return finish(p, legal[0]);
  return p.trick.plays.length === 0 ? lead(p, legal) : follow(p, legal);
}

function finish(p: PlayInfo, card: Card): PlayChoice {
  if (p.trick.plays.length !== 0) return { card };
  if (card === JOKER) return { card, jokerSuit: jokerLeadSuit(p) };
  if (card === jokerCallCard(p.rules, p.trump)) return { card, jokerCall: shouldCallJoker(p) };
  return { card };
}

function jokerLeadSuit(p: PlayInfo): Suit {
  // Ruling side pulls trump ("기루다컴"); otherwise ask for our longest suit.
  if (p.ruling && p.trump !== 0) return p.trump;
  let best: Suit = p.trump || 1;
  let len = -1;
  for (const s of SUITS) {
    const n = p.hand.filter((c) => suitOf(c) === s).length;
    if (n > len) [best, len] = [s, n];
  }
  return best;
}

function shouldCallJoker(p: PlayInfo): boolean {
  if (p.played.has(JOKER) || p.hand.includes(JOKER)) return false;
  if (p.trickIndex === 0 && !p.rules.jcFirstEff) return false;
  if (p.rules.calledJokerEff) return false; // a called Joker still wins: calling only hands it a trick
  return true;
}

function lead(p: PlayInfo, legal: Card[]): PlayChoice {
  const out = outstanding(p);
  const ctx = ctxOf(p);
  const jc = jokerCallCard(p.rules, p.trump);
  const mighty = mightyCard(p.rules, p.trump);

  // 1. Joker-call to flush the Joker while it is still out there.
  if (jc && legal.includes(jc) && shouldCallJoker(p) && p.trickIndex <= 7) return { card: jc, jokerCall: true };

  const trumps = legal.filter((c) => p.trump !== 0 && suitOf(c) === p.trump && c !== mighty);
  const enemyTrumps = out.filter((c) => p.trump !== 0 && suitOf(c) === p.trump && c !== mighty).length;
  const probe = (c: Card) => withCard(p, c, c === JOKER ? jokerLeadSuit(p) : 0);

  // 2. Ruling side with trump length draws trump while opponents still hold some.
  if (p.ruling && trumps.length >= 3 && enemyTrumps > 0) {
    const top = [...trumps].sort((a, b) => powerOf(b) - powerOf(a));
    const boss = top.find((c) => isBoss(p, c, probe(c), out));
    return finish(p, boss ?? top[top.length - 1]);
  }

  // 3. Cash a top side card (aces, or kings once the ace is gone) while ruffs are unlikely.
  const sideTop = legal
    .filter((c) => c !== JOKER && c !== mighty && !(p.trump !== 0 && suitOf(c) === p.trump))
    .filter((c) => topOfSuit(p, c, out))
    .sort((a, b) => powerOf(b) - powerOf(a));
  if (sideTop.length && (enemyTrumps === 0 || p.trickIndex < 5)) return finish(p, sideTop[0]);

  // 4. An effective Joker leads well mid-hand.
  if (legal.includes(JOKER) && jokerEffective(ctx, probe(JOKER)) && p.trickIndex >= 1 && p.trickIndex <= 8 && p.ruling) {
    return finish(p, JOKER);
  }

  // 5. Otherwise lead low from the shortest side suit, avoiding point cards.
  const cheap = legal
    .filter((c) => c !== JOKER && c !== mighty)
    .sort((a, b) => {
      const pa = (isPoint(a) ? 20 : 0) + (p.trump && suitOf(a) === p.trump ? 40 : 0) + powerOf(a);
      const pb = (isPoint(b) ? 20 : 0) + (p.trump && suitOf(b) === p.trump ? 40 : 0) + powerOf(b);
      return pa - pb;
    });
  return finish(p, cheap[0] ?? legal[0]);
}

function follow(p: PlayInfo, legal: Card[]): PlayChoice {
  const ctx = ctxOf(p);
  const out = outstanding(p);
  const best = bestPlay(ctx, p.trick);
  const winnerMate = p.mate(best.seat) === true;
  const enemiesAfter = p.after.filter((s) => p.mate(s) !== true);
  const trickPts = countPoints(p.trick.plays.map((x) => x.card));
  const remainingTricks = 9 - p.trickIndex;

  const wins = (c: Card) => {
    const t = withCard(p, c);
    return bestPlay(ctx, t).seat === p.me;
  };
  const safeWin = (c: Card) => wins(c) && (enemiesAfter.length === 0 || isBoss(p, c, withCard(p, c), out));

  const byKeep = (a: Card, b: Card) => keepValue(p, a) - keepValue(p, b);
  const dumps = [...legal].sort((a, b) => {
    // Cheapest throw-away: non-point, low, not trump/Mighty/Joker.
    const va = keepValue(p, a) + (isPoint(a) ? 25 : 0);
    const vb = keepValue(p, b) + (isPoint(b) ? 25 : 0);
    return va - vb;
  });

  if (winnerMate) {
    const secure = enemiesAfter.length === 0 || isBoss(p, best.card, p.trick, out);
    if (secure) {
      // Feed points to a partner who has the trick.
      const pts = legal.filter((c) => isPoint(c) && keepValue(p, c) < 60).sort(byKeep);
      if (pts.length) return { card: pts[pts.length - 1] };
    }
    return { card: dumps[0] };
  }

  const winners = legal.filter(wins).sort(byKeep);
  if (winners.length) {
    const sure = winners.filter(safeWin);
    const valuable = trickPts >= 1 || remainingTricks <= 2;
    const pick = sure[0] ?? (enemiesAfter.length === 0 ? winners[0] : undefined);
    if (pick !== undefined) {
      const precious = keepValue(p, pick) >= 90;
      if (!precious || trickPts >= 2 || remainingTricks <= 2 || (valuable && p.trickIndex >= 6)) return { card: pick };
    }
    // Opponents follow and we can't be sure: still contest a rich trick with a strong card.
    if (trickPts >= 2 && winners.length && keepValue(p, winners[winners.length - 1]) >= 30) {
      return { card: winners[winners.length - 1] };
    }
  }
  return { card: dumps[0] };
}
