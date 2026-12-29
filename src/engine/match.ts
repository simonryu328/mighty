import { nextDealer, newHand } from './game';
import { nextRandom } from './rng';
import type { RuleConfig } from './rules';
import type { HandResult, HandState } from './state';

/** A sequence of hands with running money (비자금). Redeals keep the same dealer. */
export interface MatchState {
  rules: RuleConfig;
  seed: number;
  handNo: number;
  /** Elections held so far ("초대 선거", "제 N 대 대선"). */
  elections: number;
  money: number[];
  history: HandResult[];
  hand: HandState;
}

export function newMatch(rules: RuleConfig, seed: number, firstDealer = 0): MatchState {
  return {
    rules,
    seed,
    handNo: 1,
    elections: 1,
    money: Array(rules.players).fill(0),
    history: [],
    hand: newHand(rules, firstDealer, seed),
  };
}

/** Records a finished hand and deals the next one. */
export function advanceMatch(m: MatchState): MatchState {
  const h = m.hand;
  if (h.phase !== 'over' || !h.result) throw new Error('The hand is not over yet.');
  const [, seed] = nextRandom(m.seed + m.handNo * 7919);
  const money = [...m.money];
  const history = [...m.history];
  if (h.result.kind === 'played') {
    h.result.delta.forEach((d, i) => (money[i] += d));
    history.push(h.result);
  }
  return {
    ...m,
    seed,
    handNo: m.handNo + 1,
    elections: m.elections + (h.result.kind === 'played' ? 1 : 0),
    money,
    history,
    hand: newHand(m.rules, nextDealer(h), seed),
  };
}
