import { type Card, type Suit, JOKER, makeCard, rankOf, suitOf } from './cards';

// Field names follow the original's rule struct (docs/mighty-spec.md §2). Comments give
// the struct offset so the string codec below can be checked against the disassembly.

export type BaseScoring = 'risk' | 'eye' | 'eyeVar' | 'base10' | 'base13';
export type RunReward = 'none' | 'x2' | 'declaredX2' | 'fixed20';

export interface RuleConfig {
  players: 3 | 4 | 5 | 6; // +0x00
  minScore: number; // +0x08
  mighty: Card; // +0x38
  altMighty: Card; // +0x3c
  jokerCall: Card; // +0x40
  altJokerCall: Card; // +0x44

  clockwise: boolean; // +0x04
  ntMinus1: boolean; // +0x0c
  over20: boolean; // +0x0d
  prevFriendDeals: boolean; // +0x0e
  dealerPass: boolean; // +0x0f
  changeTrump2: boolean; // +0x10
  ntChange1: boolean; // +0x11
  unknown12: boolean; // +0x12 (no reader found; round-tripped only)
  friendSys: boolean; // +0x13
  jokerFriend: boolean; // +0x14
  discardToDefense: boolean; // +0x15
  mightyFirst: boolean; // +0x16
  mightyFirstEff: boolean; // +0x17
  mightyLast: boolean; // +0x18
  mightyLastEff: boolean; // +0x19
  mightyOnJokerCall: boolean; // +0x1a
  jokerFirst: boolean; // +0x1b
  jokerFirstEff: boolean; // +0x1c
  jokerLast: boolean; // +0x1d
  jokerLastEff: boolean; // +0x1e
  nonLeadTrumpFirst: boolean; // +0x1f
  leadTrumpFirst: boolean; // +0x20
  jcFirstEff: boolean; // +0x21
  calledJokerEff: boolean; // +0x22
  dmNoPoint: boolean; // +0x23
  dmAllPoint: boolean; // +0x24
  dmMightyIsPoint: boolean; // +0x25
  dmJokerIsPoint: boolean; // +0x26
  dmJokerCancels: boolean; // +0x27
  dmOnlyTen: boolean; // +0x28
  dmOnlyEyeJack: boolean; // +0x29
  dmOnlyMighty: boolean; // +0x2a
  scoring: BaseScoring; // one-hot +0x2b..+0x2f
  run: RunReward; // +0x30 x2, +0x31 declaredX2, +0x35 fixed20
  backRunX2: boolean; // +0x32
  noTrumpX2: boolean; // +0x33
  noFriendX2: boolean; // +0x34
  friendReveal: boolean; // +0x36
  hideScored: boolean; // +0x37
}

type BoolKey = { [K in keyof RuleConfig]: RuleConfig[K] extends boolean ? K : never }[keyof RuleConfig];

// The encoder packs these 45 flag slots, 6 per char, in this exact order (encoder at 0x4306a0).
// Slots named `S:`/`R:` are the one-hot scoring and run-reward bits.
const FLAG_ORDER: readonly (BoolKey | `S:${BaseScoring}` | `R:${Exclude<RunReward, 'none'>}`)[] = [
  'ntMinus1', 'over20', 'clockwise', 'prevFriendDeals', 'dealerPass', 'changeTrump2',
  'ntChange1', 'unknown12', 'friendSys', 'jokerFriend', 'discardToDefense', 'mightyFirst',
  'mightyFirstEff', 'mightyLast', 'mightyLastEff', 'mightyOnJokerCall', 'jokerFirst', 'jokerFirstEff',
  'jokerLast', 'jokerLastEff', 'nonLeadTrumpFirst', 'leadTrumpFirst', 'jcFirstEff', 'calledJokerEff',
  'dmNoPoint', 'dmAllPoint', 'dmMightyIsPoint', 'dmJokerIsPoint', 'dmJokerCancels', 'dmOnlyTen',
  'dmOnlyEyeJack', 'dmOnlyMighty', 'S:risk', 'S:eye', 'S:eyeVar', 'S:base10',
  'S:base13', 'R:x2', 'R:declaredX2', 'backRunX2', 'noTrumpX2', 'noFriendX2',
  'R:fixed20', 'friendReveal', 'hideScored',
];

const OFFSET = 0x23;

export function decodeRules(str: string): RuleConfig {
  if (str.length !== 14) throw new Error('A rule string has exactly 14 characters.');
  const v = [...str].map((ch) => {
    const n = ch.charCodeAt(0) - OFFSET;
    if (n < 0 || n > 63) throw new Error(`Invalid character "${ch}" in rule string.`);
    return n;
  });
  const players = v[0];
  if (players < 3 || players > 6) throw new Error('Rule string names an unsupported player count.');
  const r: Partial<RuleConfig> & Record<string, unknown> = {
    players: players as RuleConfig['players'],
    minScore: v[1],
    mighty: v[2],
    altMighty: v[3],
    jokerCall: v[4],
    altJokerCall: v[5],
    scoring: 'risk',
    run: 'none',
  };
  FLAG_ORDER.forEach((slot, i) => {
    const on = ((v[6 + Math.floor(i / 6)] >> i % 6) & 1) === 1;
    if (slot.startsWith('S:')) {
      if (on) r.scoring = slot.slice(2) as BaseScoring;
    } else if (slot.startsWith('R:')) {
      if (on) r.run = slot.slice(2) as RunReward;
    } else {
      r[slot] = on;
    }
  });
  return r as RuleConfig;
}

export function encodeRules(r: RuleConfig): string {
  const v = [r.players, r.minScore, r.mighty, r.altMighty, r.jokerCall, r.altJokerCall, 0, 0, 0, 0, 0, 0, 0, 0];
  FLAG_ORDER.forEach((slot, i) => {
    let on: boolean;
    if (slot.startsWith('S:')) on = r.scoring === slot.slice(2);
    else if (slot.startsWith('R:')) on = r.run === slot.slice(2);
    else on = r[slot as BoolKey];
    if (on) v[6 + Math.floor(i / 6)] |= 1 << i % 6;
  });
  return v.map((n) => String.fromCharCode(n + OFFSET)).join('');
}

/** The twelve presets shipped in the original (table at 0x442e5c), in its menu order. */
export const PRESETS: readonly { id: string; name: string; region: string; code: string }[] = [
  { id: 'std5', name: '표준 5마', region: 'Standard 5-player', code: "(0$1M&WO*7H'5#" },
  { id: 'std4', name: '표준 4마', region: 'Standard 4-player', code: "'1$1M&WG*7H'5#" },
  { id: 'std3', name: '표준 3마', region: 'Standard 3-player', code: "&/$1M&WC*7H'5#" },
  { id: 'std6', name: '표준 6마', region: 'Standard 6-player', code: ")0$1M&WO*7H'5#" },
  { id: 'gwanak6', name: '관악 6마', region: 'Gwanak 6-player', code: ')0$1M@PP27X.=#' },
  { id: 'sinchon5', name: '신촌 5마', region: 'Sinchon 5-player', code: "(1$1M&R`2'X*]'" },
  { id: 'gyeonggi5', name: '경기 5마', region: 'Gyeonggi 5-player', code: "(/$1M@7Obb(']%" },
  { id: 'busan4', name: '부산 4마', region: 'Busan 4-player', code: "'0$1M&PH27H*=#" },
  { id: 'daegu5', name: '대구 5마', region: 'Daegu 5-player', code: "(/$1M&RP17H'=#" },
  { id: 'daejeon6', name: '대전 6마', region: 'Daejeon 6-player', code: ')0$1M&P`27X*=#' },
  { id: 'gwangju5', name: '광주 5마', region: 'Gwangju 5-player', code: "(/$1M&XP9(H'='" },
  { id: 'jeju3', name: '제주 3마', region: 'Jeju 3-player', code: '&/$1M&7C27X*=#' },
];

export const presetRules = (id: string): RuleConfig => {
  const p = PRESETS.find((x) => x.id === id);
  if (!p) throw new Error(`Unknown preset ${id}`);
  return decodeRules(p.code);
};

export const DEFAULT_RULES: RuleConfig = presetRules('std5');

/** Cards in play for this player count (spec §2.2): 3마 drops 2–7 except 3s; 4마 drops 2s, 4s and two 3s. */
export function buildDeck(r: RuleConfig): Card[] {
  const all: Card[] = [];
  for (let c = 1; c <= JOKER; c++) all.push(c);
  if (r.players === 3) {
    return all.filter((c) => c === JOKER || ![2, 4, 5, 6, 7].includes(rankOf(c)));
  }
  if (r.players === 4) {
    const keep3 = new Set([r.jokerCall, r.altJokerCall]);
    const threes = [1, 2, 3, 4].map((s) => makeCard(s as Suit, 3)).filter((c) => !keep3.has(c));
    const drop3 = new Set(threes.slice(0, 2));
    return all.filter((c) => c === JOKER || !([2, 4].includes(rankOf(c)) || drop3.has(c)));
  }
  return all;
}

/** Hand size and kitty size. Every mode plays 10 tricks; 6마 deals 8 + a 5-card kitty (spec §7.7). */
export function dealShape(r: RuleConfig): { hand: number; kitty: number } {
  return r.players === 6 ? { hand: 8, kitty: 5 } : { hand: 10, kitty: 3 };
}

export function validateRules(r: RuleConfig): string[] {
  const errs: string[] = [];
  const isCard = (c: Card) => c >= 1 && c <= 52;
  if (!isCard(r.mighty) || !isCard(r.altMighty)) errs.push('Mighty cards must be normal cards.');
  if (!isCard(r.jokerCall)) errs.push('The Joker-call card must be a normal card.');
  if (suitOf(r.mighty) === suitOf(r.altMighty)) errs.push('The alternate Mighty must be a different suit.');
  if (r.minScore < 1 || r.minScore > 20) errs.push('Minimum bid must be between 1 and 20.');
  return errs;
}
