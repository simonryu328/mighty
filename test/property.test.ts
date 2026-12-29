import { describe, expect, it } from 'vitest';
import {
  type Action,
  type HandState,
  JOKER,
  PRESETS,
  SUITS,
  apply,
  changeRequirement,
  currentTrick,
  decodeRules,
  electionBidError,
  friendCallError,
  isDealMiss,
  legalCards,
  newHand,
  playContext,
} from '../src/engine';
import { nextRandom } from '../src/engine/rng';

/** Plays a whole hand with uniformly random legal choices. */
function randomHand(rulesCode: string, seed: number): HandState {
  const rules = decodeRules(rulesCode);
  let s = newHand(rules, seed % rules.players, seed);
  let rng = seed;
  const rand = (n: number) => {
    const [v, next] = nextRandom(rng);
    rng = next;
    return Math.floor(v * n);
  };
  for (let guard = 0; guard < 500 && s.phase !== 'over'; guard++) {
    const seat = s.turn;
    let a: Action;
    switch (s.phase) {
      case 'election': {
        if (isDealMiss(rules, s.hands[seat]) && rand(4) === 0) a = { type: 'dealMiss', seat };
        else {
          const bid = { count: (s.high?.bid.count ?? rules.minScore - 1) + 1, suit: rand(5) as 0 | 1 | 2 | 3 | 4 };
          a = rand(3) === 0 && !electionBidError(s, bid) ? { type: 'bid', seat, bid } : { type: 'pass', seat };
          if (a.type === 'pass' && s.high === null && seat === s.dealer && !rules.dealerPass) a = { type: 'bid', seat, bid };
        }
        break;
      }
      case 'eliminate': {
        const others = s.hands.flatMap((h, i) => (i !== s.declarer && s.active[i] ? h : []));
        a = { type: 'eliminate', seat, card: others[rand(others.length)] };
        break;
      }
      case 'kitty': {
        const hand = [...s.hands[seat]];
        const discard = [0, 0, 0].map(() => hand.splice(rand(hand.length), 1)[0]);
        const suit = rand(2) === 0 ? s.contract.suit : SUITS[rand(4)];
        const contract = { suit, count: changeRequirement(rules, s.contract, suit) };
        a = { type: 'kitty', seat, discard, contract };
        break;
      }
      case 'friend': {
        const options = [
          { kind: 'none' as const },
          { kind: 'firstTrick' as const },
          { kind: 'card' as const, card: 1 + rand(53) },
          { kind: 'player' as const, seat: rand(s.seats) },
        ].filter((call) => !friendCallError(s, call));
        a = { type: 'friend', seat, call: options[rand(options.length)] };
        break;
      }
      default: {
        const legal = legalCards(playContext(s), s.hands[seat], currentTrick(s)!);
        const card = legal[rand(legal.length)];
        a = { type: 'play', seat, card, jokerSuit: card === JOKER ? SUITS[rand(4)] : undefined, jokerCall: rand(2) === 0 };
      }
    }
    s = apply(s, a).state;
  }
  return s;
}

describe('random games under every preset', () => {
  for (const preset of PRESETS) {
    it(`${preset.id}: 300 hands finish consistently`, () => {
      for (let seed = 1; seed <= 300; seed++) {
        const s = randomHand(preset.code, seed * 7919 + preset.code.charCodeAt(1));
        expect(s.phase).toBe('over');
        if (s.result?.kind !== 'played') continue;
        expect(s.tricks).toHaveLength(10);
        expect(s.hands.every((h) => h.length === 0)).toBe(true);
        expect(s.result.rulingPoints + s.result.defensePoints).toBe(20);
        expect(s.result.delta.reduce((x, y) => x + y, 0)).toBe(0);
        const cardsSeen = s.taken.flat().length + s.discards.length;
        expect(cardsSeen).toBe(s.rules.players === 3 ? 33 : s.rules.players === 4 ? 43 : 53);
      }
    });
  }
});
