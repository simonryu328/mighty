import { type Card, JOKER, type Suit, countPoints, isPoint } from './cards';
import {
  canPass,
  contractChangeError,
  electionBidError,
  friendCallError,
  isDealMiss,
  resolveFriend,
} from './election';
import { shuffle } from './rng';
import { type RuleConfig, buildDeck, dealShape } from './rules';
import { scoreHand } from './scoring';
import {
  type Action,
  type Bid,
  type GameEvent,
  type HandState,
  IllegalAction,
  type Seat,
  type Trick,
} from './state';
import { type PlayContext, jokerCallCard, legalPlays, REASON_TEXT, trickWinner } from './trick';

export const TRICKS = 10;

export function nextSeat(s: Pick<HandState, 'rules' | 'active' | 'seats'>, seat: Seat): Seat {
  const step = s.rules.clockwise ? 1 : -1;
  let n = seat;
  do n = (n + step + s.seats) % s.seats;
  while (!s.active[n]);
  return n;
}

export function newHand(rules: RuleConfig, dealer: Seat, seed: number): HandState {
  const seats = rules.players;
  const { hand: handSize } = dealShape(rules);
  const { out: deck, seed: nextSeed } = shuffle(buildDeck(rules), seed);
  const hands = Array.from({ length: seats }, (_, i) => deck.slice(i * handSize, (i + 1) * handSize));
  const kitty = deck.slice(seats * handSize);
  return {
    rules,
    seats,
    active: Array(seats).fill(true),
    dealer,
    seed: nextSeed,
    phase: 'election',
    turn: dealer,
    hands,
    kitty,
    discards: [],
    bids: Array(seats).fill(null),
    passed: Array(seats).fill(false),
    high: null,
    declarer: -1,
    contract: { count: 0, suit: 0 },
    eliminated: null,
    friendCall: { kind: 'none' },
    friend: null,
    friendRevealed: false,
    tricks: [],
    taken: Array.from({ length: seats }, () => []),
    result: null,
  };
}

export const currentTrick = (s: HandState): Trick | undefined => s.tricks[s.tricks.length - 1];

export const playContext = (s: HandState): PlayContext => ({
  rules: s.rules,
  trump: s.contract.suit,
  trickIndex: Math.max(0, s.tricks.length - 1),
});

const playingCount = (s: HandState) => s.active.filter(Boolean).length;

function fail(msg: string): never {
  throw new IllegalAction(msg);
}

/** Returns the error text when an action is not allowed, or null. Never throws. */
export function actionError(s: HandState, a: Action): string | null {
  try {
    apply(s, a);
    return null;
  } catch (e) {
    if (e instanceof IllegalAction) return e.message;
    throw e;
  }
}

/** Pure reducer: returns a new state plus the events the UI should animate. */
export function apply(prev: HandState, a: Action): { state: HandState; events: GameEvent[] } {
  if (prev.phase === 'over') fail('The hand is over.');
  if (a.seat !== prev.turn) fail('It is not your turn.');
  const s: HandState = structuredClone(prev);
  const events: GameEvent[] = [];

  switch (a.type) {
    case 'bid':
    case 'pass':
    case 'dealMiss': {
      if (s.phase !== 'election') fail('The election is over.');
      if (a.type === 'dealMiss') {
        if (!isDealMiss(s.rules, s.hands[a.seat])) fail('Your hand does not qualify for a deal-miss.');
        s.phase = 'over';
        s.result = { kind: 'dealMiss', seat: a.seat };
        events.push({ type: 'redeal', reason: s.result });
        break;
      }
      if (a.type === 'pass') {
        if (!canPass(s, a.seat)) fail('The dealer must open the election under these rules.');
        s.passed[a.seat] = true;
        s.bids[a.seat] = 'pass';
        events.push({ type: 'pass', seat: a.seat });
      } else {
        const err = electionBidError(s, a.bid);
        if (err) fail(err);
        s.high = { seat: a.seat, bid: { ...a.bid } };
        s.bids[a.seat] = { ...a.bid };
        events.push({ type: 'bid', seat: a.seat, bid: a.bid });
      }
      const remaining = s.active.map((on, i) => on && !s.passed[i]);
      const left = remaining.filter(Boolean).length;
      if (left === 0 || (left === 1 && s.high && remaining[s.high.seat])) {
        if (!s.high) {
          s.phase = 'over';
          s.result = { kind: 'allPassed' };
          events.push({ type: 'redeal', reason: s.result });
          break;
        }
        elect(s, events);
        break;
      }
      let n = nextSeat(s, a.seat);
      while (s.passed[n]) n = nextSeat(s, n);
      s.turn = n;
      break;
    }

    case 'eliminate': {
      if (s.phase !== 'eliminate') fail('Nobody is being eliminated now.');
      const holder = s.hands.findIndex((h, i) => s.active[i] && h.includes(a.card));
      if (holder < 0) fail('Nobody holds that card. Pick another.');
      if (holder === s.declarer) fail('You hold that card yourself. Pick another.');
      s.active[holder] = false;
      s.eliminated = holder;
      const { out } = shuffle(s.hands[holder], s.seed ^ 0x9e3779b9);
      s.hands[holder] = [];
      const others = s.active.map((on, i) => (on && i !== s.declarer ? i : -1)).filter((i) => i >= 0);
      out.forEach((c, k) => s.hands[others[k % others.length]].push(c));
      events.push({ type: 'eliminated', seat: holder, card: a.card });
      takeKitty(s, events);
      break;
    }

    case 'kitty': {
      if (s.phase !== 'kitty') fail('You cannot discard now.');
      const hand = s.hands[a.seat];
      if (a.discard.length !== 3 || new Set(a.discard).size !== 3) fail('Choose exactly three cards to discard.');
      if (!a.discard.every((c) => hand.includes(c))) fail('You can only discard cards from your hand.');
      const err = contractChangeError(s.rules, s.contract, a.contract);
      if (err) fail(err);
      s.hands[a.seat] = hand.filter((c) => !a.discard.includes(c));
      s.discards = [...a.discard];
      events.push({ type: 'discarded', seat: a.seat, count: a.discard.length });
      if (a.contract.count !== s.contract.count || a.contract.suit !== s.contract.suit) {
        events.push({ type: 'contractChanged', from: s.contract, to: { ...a.contract } });
        s.contract = { ...a.contract };
      }
      if (s.rules.friendSys) {
        s.phase = 'friend';
      } else {
        s.friendCall = { kind: 'none' };
        s.friendRevealed = true;
        startPlay(s);
      }
      break;
    }

    case 'friend': {
      if (s.phase !== 'friend') fail('The friend has already been called.');
      const err = friendCallError(s, a.call);
      if (err) fail(err);
      s.friendCall = a.call;
      s.friend = resolveFriend(s, a.call);
      s.friendRevealed = a.call.kind === 'none' || a.call.kind === 'player';
      events.push({ type: 'friendCalled', call: a.call });
      startPlay(s);
      break;
    }

    case 'play': {
      if (s.phase !== 'play') fail('Cards are not being played now.');
      const trick = currentTrick(s)!;
      const ctx = playContext(s);
      const why = legalPlays(ctx, s.hands[a.seat], trick).get(a.card);
      if (why === undefined) fail(REASON_TEXT.notInHand);
      if (why !== null) fail(REASON_TEXT[why]);
      const leading = trick.plays.length === 0;
      if (leading && a.card === JOKER) {
        const js = a.jokerSuit ?? 0;
        if (js < 1 || js > 4) fail('Name the suit the Joker calls for.');
        trick.jokerSuit = js as Suit;
      }
      if (leading && a.card === jokerCallCard(s.rules, s.contract.suit)) trick.jokerCall = !!a.jokerCall;
      trick.plays.push({ seat: a.seat, card: a.card });
      s.hands[a.seat] = s.hands[a.seat].filter((c) => c !== a.card);
      events.push({
        type: 'played',
        seat: a.seat,
        card: a.card,
        jokerSuit: leading && a.card === JOKER ? trick.jokerSuit : undefined,
        jokerCall: leading && trick.jokerCall ? true : undefined,
      });
      if (!s.friendRevealed && s.friendCall.kind === 'card' && a.card === s.friendCall.card) {
        s.friendRevealed = true;
        events.push({ type: 'friendRevealed', seat: s.friend });
      }
      if (trick.plays.length < playingCount(s)) {
        s.turn = nextSeat(s, a.seat);
        break;
      }
      finishTrick(s, trick, ctx, events);
      break;
    }
  }
  return { state: s, events };
}

function elect(s: HandState, events: GameEvent[]) {
  const { seat, bid } = s.high!;
  s.declarer = seat;
  s.contract = { ...bid };
  s.turn = seat;
  events.push({ type: 'elected', seat, bid });
  if (s.seats === 6) {
    s.phase = 'eliminate';
  } else {
    takeKitty(s, events);
  }
}

function takeKitty(s: HandState, events: GameEvent[]) {
  const count = s.kitty.length;
  s.hands[s.declarer] = [...s.hands[s.declarer], ...s.kitty];
  s.kitty = [];
  s.phase = 'kitty';
  s.turn = s.declarer;
  events.push({ type: 'kittyTaken', seat: s.declarer, count });
}

function startPlay(s: HandState) {
  s.phase = 'play';
  s.turn = s.declarer;
  s.tricks.push({ leader: s.declarer, plays: [], jokerSuit: 0, jokerCall: false, winner: null });
}

function finishTrick(s: HandState, trick: Trick, ctx: PlayContext, events: GameEvent[]) {
  const winner = trickWinner(ctx, trick);
  trick.winner = winner;
  const won = trick.plays.map((p) => p.card);
  s.taken[winner].push(...won);
  const points = countPoints(won);
  events.push({ type: 'trickWon', seat: winner, trick: s.tricks.length - 1, points });

  if (s.friendCall.kind === 'firstTrick' && s.tricks.length === 1) {
    s.friend = winner === s.declarer ? null : winner;
    s.friendRevealed = true;
    events.push({ type: 'friendRevealed', seat: s.friend });
  } else if (!s.friendRevealed && s.rules.friendReveal && winner === s.friend && points > 0) {
    s.friendRevealed = true;
    events.push({ type: 'friendRevealed', seat: s.friend });
  }

  if (s.tricks.length === TRICKS) {
    finishHand(s, events);
    return;
  }
  s.turn = winner;
  s.tricks.push({ leader: winner, plays: [], jokerSuit: 0, jokerCall: false, winner: null });
}

export function rulingPoints(s: HandState): { ruling: number; defense: number } {
  let ruling = 0;
  let defense = 0;
  s.taken.forEach((cards, seat) => {
    const p = countPoints(cards);
    if (seat === s.declarer || seat === s.friend) ruling += p;
    else defense += p;
  });
  const d = s.discards.filter(isPoint).length;
  if (s.rules.discardToDefense) defense += d;
  else ruling += d;
  return { ruling, defense };
}

function finishHand(s: HandState, events: GameEvent[]) {
  const { ruling, defense } = rulingPoints(s);
  const result = scoreHand({
    rules: s.rules,
    contract: s.contract,
    declarer: s.declarer,
    friend: s.friend,
    active: s.active,
    rulingPoints: ruling,
    defensePoints: defense,
  });
  if (!s.friendRevealed) {
    s.friendRevealed = true;
    events.push({ type: 'friendRevealed', seat: s.friend });
  }
  s.phase = 'over';
  s.result = result;
  events.push({ type: 'handOver', result });
}

/** Dealer of the next hand: unchanged after a redeal, else the friend (option) or the declarer (선). */
export function nextDealer(s: HandState): Seat {
  if (!s.result || s.result.kind !== 'played') return s.dealer;
  if (s.rules.prevFriendDeals) return s.result.friend ?? s.result.declarer;
  return s.result.declarer;
}

export type { Card, Bid };
