import {
  type Card,
  type PlayContext,
  type PlayerView,
  type RuleConfig,
  type Seat,
  type Suit,
  type Trick,
  JOKER,
  countPoints,
  isPoint,
  nextRandom,
  nextSeat,
  suitOf,
  trickWinner,
} from '../engine';
import type { Knowledge } from './knowledge';
import { type PlayChoice, type PlayInfo, heuristicPlay } from './play';

// Hard AI: determinized Monte Carlo. Sample hidden hands consistent with what this seat
// has seen (voids, the friend card's holder), play each sample out with the heuristic
// policy for every seat, and pick the card with the best average result for our side.

interface World {
  hands: Card[][];
  friend: Seat | null;
}

type Rand = () => number;

function makeRand(seed: number): Rand {
  let s = seed;
  return () => {
    const [v, n] = nextRandom(s);
    s = n;
    return v;
  };
}

function sampleWorld(v: PlayerView, k: Knowledge, rand: Rand): World | null {
  const hands = v.handSizes.map(() => [] as Card[]);
  hands[v.me] = [...v.hand];
  const need = v.handSizes.map((n, s) => (s === v.me || !v.active[s] ? 0 : n));
  const pool = [...k.unseen];
  // Shuffle the pool.
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  let friend: Seat | null = v.friendKnown ? v.friend : null;
  const fc = v.friendCall;
  const canHold = (seat: Seat, c: Card) =>
    need[seat] > 0 && (c === JOKER || !k.voids[seat].has(suitOf(c)));

  // Place the friend card first: it sits with a non-declarer seat.
  if (!v.friendKnown && fc.kind === 'card' && pool.includes(fc.card)) {
    const options = v.active.map((on, s) => (on && s !== v.declarer && s !== v.me && canHold(s, fc.card) ? s : -1)).filter((s) => s >= 0);
    if (options.length === 0) return null;
    friend = options[Math.floor(rand() * options.length)];
    hands[friend].push(fc.card);
    need[friend]--;
    pool.splice(pool.indexOf(fc.card), 1);
  } else if (!v.friendKnown && fc.kind === 'card' && v.hand.includes(fc.card)) {
    friend = v.me;
  }

  // Most-constrained seats first, then fill greedily; leftovers are the hidden kitty/discards.
  const order = need.map((n, s) => s).filter((s) => need[s] > 0).sort((a, b) => k.voids[b].size - k.voids[a].size);
  for (const seat of order) {
    for (let i = 0; i < pool.length && need[seat] > 0; ) {
      if (canHold(seat, pool[i])) {
        hands[seat].push(pool[i]);
        pool.splice(i, 1);
        need[seat]--;
      } else i++;
    }
    if (need[seat] > 0) return null;
  }
  return { hands, friend };
}

function playout(v: PlayerView, w: World, first: PlayChoice): { ruling: number } {
  const rules: RuleConfig = v.rules;
  const trump: Suit = v.contract.suit;
  const hands = w.hands.map((h) => [...h]);
  const tricks: Trick[] = v.tricks.map((t) => ({ ...t, plays: t.plays.map((p) => ({ ...p })) }));
  const played = new Set<Card>(tricks.flatMap((t) => t.plays.map((p) => p.card)));
  const voids = v.handSizes.map(() => new Set<Suit>());
  let friend = w.friend;
  const seatsInfo = { rules, active: v.active, seats: v.seats };
  const ruling = (s: Seat) => s === v.declarer || s === friend;

  // Completed tricks and their winners are public even when scored cards are hidden.
  let ptsRuling = 0;
  for (const t of tricks) {
    if (t.winner !== null && ruling(t.winner)) ptsRuling += countPoints(t.plays.map((p) => p.card));
  }
  if (!rules.discardToDefense) {
    // Points discarded by the declarer go to the ruling side; unknown to others, so estimate 0.
    ptsRuling += v.discards.filter(isPoint).length;
  }

  let firstMove: PlayChoice | null = first;
  let turn = v.turn;
  for (let guard = 0; guard < 80; guard++) {
    const trick = tricks[tricks.length - 1];
    const tIndex = tricks.length - 1;
    const ctx: PlayContext = { rules, trump, trickIndex: tIndex };
    const after: Seat[] = [];
    {
      let n = nextSeat(seatsInfo, turn);
      const total = v.active.filter(Boolean).length;
      for (let i = trick.plays.length + 1; i < total; i++) {
        after.push(n);
        n = nextSeat(seatsInfo, n);
      }
    }
    const me = turn;
    const info: PlayInfo = {
      rules,
      trump,
      trickIndex: tIndex,
      trick,
      hand: hands[me],
      me,
      after,
      mate: (s) => ruling(s) === ruling(me),
      played,
      ruling: ruling(me),
      voids,
    };
    const choice = firstMove ?? heuristicPlay(info);
    firstMove = null;
    if (trick.plays.length === 0) {
      if (choice.card === JOKER) trick.jokerSuit = choice.jokerSuit ?? (trump || 1);
      trick.jokerCall = !!choice.jokerCall;
    }
    trick.plays.push({ seat: me, card: choice.card });
    hands[me] = hands[me].filter((c) => c !== choice.card);
    played.add(choice.card);

    if (trick.plays.length < v.active.filter(Boolean).length) {
      turn = nextSeat(seatsInfo, me);
      continue;
    }
    const winner = trickWinner(ctx, trick);
    if (v.friendCall.kind === 'firstTrick' && tIndex === 0 && !v.friendKnown) friend = winner === v.declarer ? null : winner;
    if (ruling(winner)) ptsRuling += countPoints(trick.plays.map((p) => p.card));
    if (tricks.length === 10) break;
    tricks.push({ leader: winner, plays: [], jokerSuit: 0, jokerCall: false, winner: null });
    turn = winner;
  }
  return { ruling: ptsRuling };
}

export function monteCarloPlay(
  v: PlayerView,
  k: Knowledge,
  candidates: PlayChoice[],
  seed: number,
  budgetMs = 120,
): PlayChoice {
  if (candidates.length === 1) return candidates[0];
  const rand = makeRand(seed);
  const totals = candidates.map(() => 0);
  const bid = v.contract.count;
  let samples = 0;
  const start = Date.now();
  while (samples < 60 && (samples < 8 || Date.now() - start < budgetMs)) {
    const w = sampleWorld(v, k, rand);
    if (!w) {
      samples++;
      continue;
    }
    const iRule = v.me === v.declarer || w.friend === v.me;
    candidates.forEach((c, i) => {
      const { ruling } = playout(v, w, c);
      const made = ruling >= Math.min(bid, 20) ? 6 : 0;
      const utility = ruling + made;
      totals[i] += iRule ? utility : -utility;
    });
    samples++;
  }
  let best = 0;
  totals.forEach((t, i) => {
    if (t > totals[best]) best = i;
  });
  return candidates[best];
}
