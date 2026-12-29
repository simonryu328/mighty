import {
  type Action,
  type Card,
  type PlayerView,
  type Seat,
  type Suit,
  JOKER,
  SUITS,
  canPass,
  changeRequirement,
  isDealMiss,
  jokerCallCard,
  legalCards,
  makeCard,
  maxBid,
  minBid,
  mightyCard,
  nextRandom,
  nextSeat,
} from '../engine';
import { bestTrump, chooseDiscards, chooseFriend, handStrength } from './evaluate';
import { analyse, iAmRuling, teammate } from './knowledge';
import { monteCarloPlay } from './mc';
import { type PlayChoice, type PlayInfo, heuristicPlay } from './play';

export type AiLevel = 'easy' | 'normal' | 'hard';

export const AI_LEVELS: { id: AiLevel; label: string; blurb: string }[] = [
  { id: 'easy', label: 'Easy', blurb: 'Cautious bidder, makes the odd loose play.' },
  { id: 'normal', label: 'Normal', blurb: 'Solid heuristics; tracks voids and played cards.' },
  { id: 'hard', label: 'Hard', blurb: 'Simulates possible deals before each card. Never peeks.' },
];

export interface DecideOptions {
  level: AiLevel;
  seed: number;
  /** Cards already rejected for 6마 elimination (no one held them). */
  excludeEliminate?: Card[];
  budgetMs?: number;
}

// How far below its estimate a level bids. The estimate's error is about ±2.7 points.
const BID_MARGIN: Record<AiLevel, number> = { easy: 0.8, normal: 0.2, hard: 0.0 };

export function decide(v: PlayerView, o: DecideOptions): Action {
  const seat = v.me;
  const r = v.rules;
  switch (v.phase) {
    case 'election': {
      if (isDealMiss(r, v.hand)) return { type: 'dealMiss', seat };
      const { suit, strength: raw } = bestTrump(r, v.hand);
      // 6마 bids on 8 cards but plays 10 (the 5-card kitty, minus 3 discards).
      const strength = raw + Math.max(0, 10 - v.hand.length) * 0.6;
      const need = Math.max(minBid(r, suit), (v.high?.bid.count ?? 0) + 1);
      if (need <= maxBid(r) && strength - BID_MARGIN[o.level] >= need) return { type: 'bid', seat, bid: { count: need, suit } };
      if (canPass(view2state(v), seat)) return { type: 'pass', seat };
      return { type: 'bid', seat, bid: { count: minBid(r, suit), suit } };
    }

    case 'eliminate': {
      const mine = new Set(v.hand);
      const skip = new Set(o.excludeEliminate ?? []);
      const want: Card[] = [JOKER, mightyCard(r, v.contract.suit), ...SUITS.map((s) => makeCard(s, 1)), ...SUITS.map((s) => makeCard(s, 13))];
      for (let c = 1; c <= 52; c++) want.push(c);
      const card = want.find((c) => !mine.has(c) && !skip.has(c))!;
      return { type: 'eliminate', seat, card };
    }

    case 'kitty': {
      const cur = v.contract;
      let best = { suit: cur.suit, discard: chooseDiscards(r, v.hand, cur.suit), score: -Infinity, count: cur.count };
      for (const su of [cur.suit, ...([1, 2, 3, 4, 0] as Suit[]).filter((s) => s !== cur.suit)]) {
        const discard = chooseDiscards(r, v.hand, su);
        const kept = v.hand.filter((c) => !discard.includes(c));
        const count = changeRequirement(r, cur, su);
        const st = handStrength(r, kept, su);
        // A change has to pay for its raise.
        const score = st - (count - cur.count) * 1.1 - (su === cur.suit ? 0 : 0.5);
        if (score > best.score) best = { suit: su, discard, score, count };
      }
      return { type: 'kitty', seat, discard: best.discard, contract: { count: best.count, suit: best.suit } };
    }

    case 'friend':
      return { type: 'friend', seat, call: chooseFriend(r, v.hand, v.discards, v.contract.suit) };

    case 'play': {
      const choice = decidePlay(v, o);
      return { type: 'play', seat, ...choice };
    }

    default:
      throw new Error(`AI asked to act in phase ${v.phase}`);
  }
}

/** Minimal shim so election helpers that read HandState fields work on a view. */
function view2state(v: PlayerView) {
  return { high: v.high, dealer: v.dealer, rules: v.rules } as Parameters<typeof canPass>[0];
}

export function playInfoFromView(v: PlayerView): PlayInfo {
  const k = analyse(v);
  const trick = v.tricks[v.tricks.length - 1];
  const total = v.active.filter(Boolean).length;
  const after: Seat[] = [];
  let n = nextSeat(v, v.me);
  for (let i = trick.plays.length + 1; i < total; i++) {
    after.push(n);
    n = nextSeat(v, n);
  }
  return {
    rules: v.rules,
    trump: v.contract.suit,
    trickIndex: v.tricks.length - 1,
    trick,
    hand: v.hand,
    me: v.me,
    after,
    mate: (s) => teammate(v, s),
    played: k.played,
    ruling: iAmRuling(v),
    voids: k.voids,
  };
}

function decidePlay(v: PlayerView, o: DecideOptions): PlayChoice {
  const info = playInfoFromView(v);
  const ctx = { rules: v.rules, trump: v.contract.suit, trickIndex: info.trickIndex };
  const legal = legalCards(ctx, v.hand, info.trick);
  const [roll] = nextRandom(o.seed);

  if (o.level === 'easy' && roll < 0.3) {
    const card = legal[Math.floor(roll * 10 * legal.length) % legal.length];
    const leading = info.trick.plays.length === 0;
    return {
      card,
      jokerSuit: leading && card === JOKER ? ((v.contract.suit || 1) as Suit) : undefined,
      jokerCall: leading && card === jokerCallCard(v.rules, v.contract.suit) ? roll < 0.15 : undefined,
    };
  }
  const h = heuristicPlay(info);
  if (o.level !== 'hard') return h;

  // Candidate moves: every legal card (Joker leads with each sensible suit; Joker-call both ways).
  const leading = info.trick.plays.length === 0;
  const jc = jokerCallCard(v.rules, v.contract.suit);
  const candidates: PlayChoice[] = [];
  for (const card of legal) {
    if (leading && card === JOKER) {
      for (const s of SUITS) candidates.push({ card, jokerSuit: s });
    } else if (leading && card === jc) {
      candidates.push({ card, jokerCall: true }, { card, jokerCall: false });
    } else candidates.push({ card });
  }
  // Put the heuristic's choice first so ties keep it.
  candidates.sort((a, b) => Number(isSame(b, h)) - Number(isSame(a, h)));
  return monteCarloPlay(v, analyse(v), candidates, o.seed, o.budgetMs);
}

const isSame = (a: PlayChoice, b: PlayChoice) =>
  a.card === b.card && (a.jokerSuit ?? 0) === (b.jokerSuit ?? 0) && !!a.jokerCall === !!b.jokerCall;
