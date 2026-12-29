import { describe, expect, it } from 'vitest';
import { type AiLevel, decide } from '../src/ai';
import { IllegalAction, PRESETS, advanceMatch, apply, decodeRules, newMatch, viewFor } from '../src/engine';

function playHands(code: string, levels: AiLevel[], hands: number) {
  const rules = decodeRules(code);
  let m = newMatch(rules, 4242);
  let played = 0;
  for (let i = 0; i < hands; i++) {
    const exclude: number[] = [];
    for (let g = 0; g < 400 && m.hand.phase !== 'over'; g++) {
      const seat = m.hand.turn;
      const a = decide(viewFor(m.hand, seat), {
        level: levels[seat % levels.length],
        seed: i * 977 + g,
        excludeEliminate: exclude,
        budgetMs: 5,
      });
      try {
        m = { ...m, hand: apply(m.hand, a).state };
      } catch (e) {
        // Only 6마 elimination may legitimately miss (the card was in the kitty).
        if (e instanceof IllegalAction && a.type === 'eliminate') exclude.push(a.card);
        else throw e;
      }
    }
    expect(m.hand.phase).toBe('over');
    if (m.hand.result?.kind === 'played') played++;
    m = advanceMatch(m);
  }
  return { played, money: m.money };
}

describe('AI plays only legal moves', () => {
  for (const p of PRESETS) {
    it(`${p.id}: easy + normal`, () => {
      const { played, money } = playHands(p.code, ['easy', 'normal'], 40);
      expect(played).toBeGreaterThan(10);
      expect(money.reduce((a, b) => a + b, 0)).toBe(0);
    });
  }
  it('std5: hard', () => {
    const { played } = playHands(PRESETS[0].code, ['hard'], 8);
    expect(played).toBeGreaterThan(2);
  });
});
