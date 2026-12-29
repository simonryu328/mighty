import { type Card, type Suit, JOKER, powerOf, suitOf } from './cards';
import type { RuleConfig } from './rules';
import type { Trick } from './state';

// Card-play rules, ported from the legality routine (0x40c160) and the comparator (0x40bea0).
// See docs/mighty-spec.md §7.1–7.3.

const valid = (c: Card) => c >= 1 && c < JOKER;

/** Mighty for this trump: the alternate (빨마) when the Mighty's suit is trump. */
export function mightyCard(r: RuleConfig, trump: Suit): Card {
  const m = trump !== 0 && suitOf(r.mighty) === trump ? r.altMighty : r.mighty;
  return valid(m) ? m : JOKER; // out of range → no Mighty (getter returns 53)
}

/** Joker-call card for this trump; null when the rules leave none. */
export function jokerCallCard(r: RuleConfig, trump: Suit): Card | null {
  const j = trump !== 0 && suitOf(r.jokerCall) === trump ? r.altJokerCall : r.jokerCall;
  return valid(j) ? j : null;
}

export interface PlayContext {
  rules: RuleConfig;
  trump: Suit;
  /** 0-based trick index; the last trick is 9. */
  trickIndex: number;
}

const LAST = 9;

export function leadSuit(trick: Trick): Suit {
  const first = trick.plays[0];
  if (!first) return 0;
  return first.card === JOKER ? trick.jokerSuit : suitOf(first.card);
}

/** True when the trick was led by the Joker-call card with the call announced and in force. */
export function jokerCallActive(ctx: PlayContext, trick: Trick): boolean {
  const first = trick.plays[0];
  if (!first || !trick.jokerCall) return false;
  if (first.card !== jokerCallCard(ctx.rules, ctx.trump)) return false;
  return ctx.trickIndex !== 0 || ctx.rules.jcFirstEff;
}

export type IllegalReason =
  | 'notInHand'
  | 'mustFollow'
  | 'mightyFirst'
  | 'mightyLast'
  | 'jokerFirst'
  | 'jokerLast'
  | 'trumpFirst'
  | 'leadTrumpFirst'
  | 'jokerCalled'
  | 'mustDump';

export const REASON_TEXT: Record<IllegalReason, string> = {
  notInHand: 'That card is not in your hand.',
  mustFollow: 'You must follow the led suit.',
  mightyFirst: 'Mighty cannot be played on the first trick under these rules.',
  mightyLast: 'Mighty cannot be played on the last trick under these rules.',
  jokerFirst: 'The Joker cannot be played on the first trick under these rules.',
  jokerLast: 'The Joker cannot be played on the last trick under these rules.',
  trumpFirst: 'Trump cannot be played on the first trick under these rules.',
  leadTrumpFirst: 'The leader cannot lead trump on the first trick.',
  jokerCalled: 'Joker-call! You must play the Joker.',
  mustDump: 'Mighty/Joker cannot be held to the last trick, so you must play it now.',
};

/** Legal cards with a reason for each illegal one. Mirrors the original's order of checks. */
export function legalPlays(ctx: PlayContext, hand: readonly Card[], trick: Trick): Map<Card, IllegalReason | null> {
  const { rules: r, trump, trickIndex: t } = ctx;
  const mighty = mightyCard(r, trump);
  const lead = leadSuit(trick);
  const leading = trick.plays.length === 0;
  // Like the original's hasSuit (0x40b800), Mighty counts toward its natural suit here.
  const mustFollow = !leading && lead !== 0 && hand.some((c) => c !== JOKER && suitOf(c) === lead);

  const reason = new Map<Card, IllegalReason | null>();
  let forced: Card[] | null = null;
  const hasMighty = hand.includes(mighty);
  const hasJoker = hand.includes(JOKER);

  for (const c of hand) {
    if (c === mighty) {
      reason.set(c, t === 0 && !r.mightyFirst ? 'mightyFirst' : t === LAST && !r.mightyLast ? 'mightyLast' : null);
    } else if (c === JOKER) {
      if (jokerCallActive(ctx, trick)) {
        forced = [JOKER];
        if (r.mightyOnJokerCall && hasMighty) forced.push(mighty);
      }
      reason.set(c, t === 0 && !r.jokerFirst ? 'jokerFirst' : t === LAST && !r.jokerLast ? 'jokerLast' : null);
    } else if (mustFollow) {
      reason.set(c, suitOf(c) === lead ? null : 'mustFollow');
    } else if (trump !== 0 && suitOf(c) === trump && t === 0) {
      if (!r.nonLeadTrumpFirst) reason.set(c, 'trumpFirst');
      else if (leading && !r.leadTrumpFirst) reason.set(c, 'leadTrumpFirst');
      else reason.set(c, null);
    } else {
      reason.set(c, null);
    }
  }

  if (forced) {
    for (const c of hand) reason.set(c, forced.includes(c) ? null : 'jokerCalled');
  } else if (t === LAST - 2 && hasMighty && hasJoker && !r.mightyLast && !r.jokerLast) {
    for (const c of hand) reason.set(c, c === mighty || c === JOKER ? null : 'mustDump');
  } else if (t === LAST - 1 && ((hasMighty && !r.mightyLast) || (hasJoker && !r.jokerLast))) {
    const only = hasMighty && !r.mightyLast ? mighty : JOKER;
    for (const c of hand) reason.set(c, c === only ? null : 'mustDump');
  }

  if (![...reason.values()].some((v) => v === null)) {
    for (const c of hand) reason.set(c, null); // nothing legal → anything goes
  }
  return reason;
}

export const legalCards = (ctx: PlayContext, hand: readonly Card[], trick: Trick): Card[] =>
  [...legalPlays(ctx, hand, trick)].filter(([, why]) => why === null).map(([c]) => c);

export function mightyEffective(ctx: PlayContext): boolean {
  const { rules: r, trickIndex: t } = ctx;
  return t === 0 ? r.mightyFirstEff : t === LAST ? r.mightyLastEff : true;
}

export function jokerEffective(ctx: PlayContext, trick: Trick): boolean {
  const { rules: r, trickIndex: t } = ctx;
  if (t === 0 && !r.jokerFirstEff) return false;
  if (t === LAST && !r.jokerLastEff) return false;
  if (jokerCallActive(ctx, trick) && !r.calledJokerEff) return false;
  return true;
}

/** >0 when a beats b in this trick (a played after b on ties → b wins). */
export function compareCards(ctx: PlayContext, trick: Trick, a: Card, b: Card): number {
  const mighty = mightyCard(ctx.rules, ctx.trump);
  if (mightyEffective(ctx)) {
    if (a === mighty) return 1;
    if (b === mighty) return -1;
  }
  if (jokerEffective(ctx, trick)) {
    if (a === JOKER) return 1;
    if (b === JOKER) return -1;
  } else {
    if (a === JOKER) return -1;
    if (b === JOKER) return 1;
  }
  const trump = ctx.trump;
  const aT = trump !== 0 && suitOf(a) === trump;
  const bT = trump !== 0 && suitOf(b) === trump;
  if (aT !== bT) return aT ? 1 : -1;
  if (!aT) {
    const lead = leadSuit(trick);
    const aL = suitOf(a) === lead;
    const bL = suitOf(b) === lead;
    if (aL !== bL) return aL ? 1 : -1;
    if (!aL) return 0;
  }
  return powerOf(a) - powerOf(b);
}

export function trickWinner(ctx: PlayContext, trick: Trick): number {
  let best = trick.plays[0];
  for (const p of trick.plays.slice(1)) {
    if (compareCards(ctx, trick, p.card, best.card) > 0) best = p;
  }
  return best.seat;
}
