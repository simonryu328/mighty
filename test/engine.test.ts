import { describe, expect, it } from 'vitest';
import {
  type HandState,
  type RuleConfig,
  type Trick,
  DEFAULT_RULES,
  JOKER,
  PRESETS,
  buildDeck,
  cards,
  changeRequirement,
  compareCards,
  decodeRules,
  electionBidError,
  encodeRules,
  isDealMiss,
  jokerCallCard,
  legalCards,
  mightyCard,
  newHand,
  parseCard,
  presetRules,
  scoreHand,
  trickWinner,
} from '../src/engine';

const c = parseCard;
const trick = (leader: number, labels: string, extra: Partial<Trick> = {}): Trick => ({
  leader,
  plays: cards(labels).map((card, i) => ({ seat: (leader + i) % 5, card })),
  jokerSuit: 0,
  jokerCall: false,
  winner: null,
  ...extra,
});
const ctx = (trickIndex: number, trump: 0 | 1 | 2 | 3 | 4 = 3, rules: RuleConfig = DEFAULT_RULES) => ({
  rules,
  trump,
  trickIndex,
});

describe('card encoding (matches the original)', () => {
  it('maps cards to the original ids', () => {
    expect(c('A♠')).toBe(1);
    expect(c('A♦')).toBe(14);
    expect(c('3♣')).toBe(42);
    expect(c('3♠')).toBe(3);
    expect(c('3♥')).toBe(29);
  });
  it('builds the right deck for each player count', () => {
    expect(buildDeck(presetRules('std5'))).toHaveLength(53);
    expect(buildDeck(presetRules('std6'))).toHaveLength(53);
    expect(buildDeck(presetRules('std4'))).toHaveLength(43);
    expect(buildDeck(presetRules('std3'))).toHaveLength(33);
    for (const id of ['std3', 'std4', 'std5']) {
      expect(buildDeck(presetRules(id)).filter((x) => [1, 10, 11, 12, 13].includes(((x - 1) % 13) + 1) && x !== JOKER)).toHaveLength(20);
    }
  });
});

describe('rule strings', () => {
  it('round-trips all twelve presets byte for byte', () => {
    for (const p of PRESETS) expect(encodeRules(decodeRules(p.code))).toBe(p.code);
  });
  it('decodes 표준 5마 as documented', () => {
    const r = presetRules('std5');
    expect(r).toMatchObject({
      players: 5,
      minScore: 13,
      mighty: 1,
      altMighty: 14,
      jokerCall: 42,
      altJokerCall: 3,
      dealerPass: true,
      friendSys: true,
      jokerFriend: true,
      jokerFirst: false,
      scoring: 'risk',
      run: 'x2',
      noTrumpX2: true,
      backRunX2: false,
    });
  });
  it('decodes regional differences', () => {
    expect(presetRules('gwanak6').scoring).toBe('eye');
    expect(presetRules('gwanak6').altJokerCall).toBe(29);
    expect(presetRules('sinchon5')).toMatchObject({ minScore: 14, over20: true, discardToDefense: true, hideScored: true });
    expect(presetRules('jeju3').friendSys).toBe(false);
  });
  it('rejects malformed strings', () => {
    expect(() => decodeRules('short')).toThrow();
  });
});

describe('special cards', () => {
  it('switches Mighty to ♦A when spades are trump', () => {
    expect(mightyCard(DEFAULT_RULES, 3)).toBe(c('A♠'));
    expect(mightyCard(DEFAULT_RULES, 1)).toBe(c('A♦'));
  });
  it('switches Joker-call to ♠3 when clubs are trump', () => {
    expect(jokerCallCard(DEFAULT_RULES, 3)).toBe(c('3♣'));
    expect(jokerCallCard(DEFAULT_RULES, 4)).toBe(c('3♠'));
  });
});

describe('legal plays', () => {
  it('must follow suit, but Mighty and Joker are always allowed mid-hand', () => {
    const hand = cards('A♠ Joker 5♥ 7♦ 9♦');
    expect(legalCards(ctx(3), hand, trick(0, 'K♦')).sort()).toEqual(cards('A♠ Joker 7♦ 9♦').sort());
  });
  it('counts Mighty toward its suit when deciding follow-suit', () => {
    // ♠ led, only spade is the Mighty: the other cards are not playable.
    expect(legalCards(ctx(3), cards('A♠ 5♥ 7♦'), trick(0, 'K♠')).sort()).toEqual([c('A♠')]);
  });
  it('forbids the Joker on the first trick in 표준 5마', () => {
    expect(legalCards(ctx(0), cards('Joker 5♣ 7♦'), trick(0, '9♣'))).toEqual([c('5♣')]);
  });
  it('forbids leading trump on the first trick, but lets non-leaders trump in', () => {
    expect(legalCards(ctx(0, 3), cards('5♥ 7♦'), trick(0, ''))).toEqual([c('7♦')]);
    expect(legalCards(ctx(0, 3), cards('5♥ 7♦'), trick(0, '9♣')).sort()).toEqual(cards('5♥ 7♦').sort());
  });
  it('forces the Joker after an announced Joker-call', () => {
    const t = trick(0, '3♣', { jokerCall: true });
    expect(legalCards(ctx(4), cards('Joker 5♣ A♠'), t)).toEqual([JOKER]);
    const noCall = trick(0, '3♣');
    expect(legalCards(ctx(4), cards('Joker 5♣ A♠'), noCall).sort()).toEqual(cards('Joker 5♣ A♠').sort());
  });
  it('lets Mighty answer a Joker-call when the rules allow', () => {
    const r = presetRules('busan4');
    const t = trick(0, '3♣', { jokerCall: true });
    expect(legalCards(ctx(4, 3, r), cards('Joker 5♣ A♠'), t).sort()).toEqual(cards('Joker A♠').sort());
  });
  it('forces the Joker out before the last trick when it cannot be played there', () => {
    expect(legalCards(ctx(8), cards('Joker 5♣'), trick(0, ''))).toEqual([JOKER]);
  });
});

describe('trick winner', () => {
  it('ranks Mighty > Joker > trump > lead suit', () => {
    expect(trickWinner(ctx(4), trick(0, 'K♦ 2♥ Joker A♠ A♦'))).toBe(3);
    expect(trickWinner(ctx(4), trick(0, 'K♦ 2♥ Joker 4♦ A♦'))).toBe(2);
    expect(trickWinner(ctx(4), trick(0, 'K♦ 2♥ 3♥ 4♦ A♦'))).toBe(2);
    expect(trickWinner(ctx(4), trick(0, 'K♦ 2♣ 3♣ 4♦ A♦'))).toBe(4);
  });
  it('makes an ineffective Joker the lowest card (first trick, 표준 5마)', () => {
    expect(compareCards(ctx(0), trick(0, '2♣'), JOKER, c('2♣'))).toBeLessThan(0);
  });
  it('strips a Joker-called Joker of its power', () => {
    const t = trick(0, '3♣ Joker 5♣', { jokerCall: true });
    expect(trickWinner(ctx(4), t)).toBe(2);
  });
  it('uses the named suit when the Joker leads', () => {
    const t = trick(0, 'Joker 5♦ K♣', { jokerSuit: 2 });
    expect(trickWinner(ctx(4), t)).toBe(0);
  });
});

describe('election', () => {
  const hand = (): HandState => newHand(DEFAULT_RULES, 0, 1);
  it('requires strictly higher bids, even for no-trump', () => {
    const s = hand();
    s.high = { seat: 0, bid: { count: 14, suit: 1 } };
    expect(electionBidError(s, { count: 14, suit: 0 })).not.toBeNull();
    expect(electionBidError(s, { count: 15, suit: 2 })).toBeNull();
  });
  it('enforces the minimum and the 20 cap', () => {
    const s = hand();
    expect(electionBidError(s, { count: 12, suit: 1 })).not.toBeNull();
    expect(electionBidError(s, { count: 21, suit: 1 })).not.toBeNull();
  });
  it('requires +2 to change trump after the kitty in 표준 5마', () => {
    expect(changeRequirement(DEFAULT_RULES, { count: 14, suit: 3 }, 1)).toBe(16);
    expect(changeRequirement(DEFAULT_RULES, { count: 14, suit: 3 }, 3)).toBe(14);
    expect(changeRequirement(presetRules('busan4'), { count: 14, suit: 3 }, 0)).toBe(15);
  });
  it('detects deal-miss hands', () => {
    expect(isDealMiss(DEFAULT_RULES, cards('2♠ 3♠ 4♠ 5♠ 6♠ 7♠ 8♠ 9♠ 2♦ 3♦'))).toBe(true);
    expect(isDealMiss(DEFAULT_RULES, cards('A♠ 3♠ 4♠ 5♠ 6♠ 7♠ 8♠ 9♠ 2♦ 3♦'))).toBe(false);
    expect(isDealMiss(DEFAULT_RULES, cards('10♥ 3♠ 4♠ 5♠ 6♠ 7♠ 8♠ 9♠ 2♦ 3♦'))).toBe(true);
    expect(isDealMiss(DEFAULT_RULES, cards('K♥ 3♠ 4♠ 5♠ 6♠ 7♠ 8♠ 9♠ 2♦ 3♦'))).toBe(false);
  });
});

describe('scoring', () => {
  const base = {
    rules: DEFAULT_RULES,
    declarer: 0,
    friend: 1 as number | null,
    active: [true, true, true, true, true],
  };
  it('pays risk-reward on a win and splits 2:1 with the friend', () => {
    const r = scoreHand({ ...base, contract: { count: 15, suit: 3 }, rulingPoints: 16, defensePoints: 4 });
    expect(r.won).toBe(true);
    expect(r.value).toBe((15 - 13) * 2 + 1);
    expect(r.delta).toEqual([10, 5, -5, -5, -5]);
  });
  it('charges bid − got on a loss', () => {
    const r = scoreHand({ ...base, contract: { count: 15, suit: 3 }, rulingPoints: 12, defensePoints: 8 });
    expect(r.won).toBe(false);
    expect(r.delta).toEqual([-6, -3, 3, 3, 3]);
  });
  it('doubles for a run and for no-trump', () => {
    const r = scoreHand({ ...base, contract: { count: 14, suit: 0 }, rulingPoints: 20, defensePoints: 0 });
    expect(r.value).toBe(((14 - 13) * 2 + 6) * 4);
  });
  it('gives the declarer the whole pot with no friend', () => {
    const r = scoreHand({ ...base, friend: null, contract: { count: 13, suit: 3 }, rulingPoints: 15, defensePoints: 5 });
    expect(r.delta).toEqual([8, -2, -2, -2, -2]);
  });
});

describe('hand display order', () => {
  it('never puts two suits of the same colour next to each other', async () => {
    const { suitDisplayOrder, isRedSuit } = await import('../src/engine');
    for (const trump of [0, 1, 2, 3, 4] as const) {
      const order = suitDisplayOrder(trump);
      expect(order).toHaveLength(4);
      if (trump) expect(order[0]).toBe(trump);
      for (let i = 1; i < order.length; i++) expect(isRedSuit(order[i])).not.toBe(isRedSuit(order[i - 1]));
    }
  });
});

describe('hand sorting with missing suits', () => {
  it('avoids same-colour neighbours when the hand allows it', async () => {
    const { sortHand, suitOf, isRedSuit } = await import('../src/engine');
    const order = (labels: string, trump: 0 | 1 | 2 | 3 | 4) =>
      [...new Set(sortHand(cards(labels), trump).map(suitOf))];
    // No trump, spades/hearts/diamonds: a black suit has to sit between the reds.
    const o = order('A♠ 2♥ 3♦ 4♠ 5♥', 0);
    for (let i = 1; i < o.length; i++) expect(isRedSuit(o[i])).not.toBe(isRedSuit(o[i - 1]));
    // Hearts trump with clubs and diamonds: ♥ ♣ ♦.
    expect(order('A♥ 2♣ 3♦', 3)).toEqual([3, 4, 2]);
  });
});
