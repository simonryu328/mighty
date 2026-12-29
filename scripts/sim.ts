// Headless AI tournament: `npm run sim -- [hands] [preset]`.
// Seats alternate levels so each level sits in every position; reports money per hand by level.
import { type AiLevel, decide } from '../src/ai';
import { IllegalAction, advanceMatch, apply, newMatch, presetRules, viewFor } from '../src/engine';

const hands = Number(process.argv[2] ?? 400);
const preset = process.argv[3] ?? 'std5';
const rules = presetRules(preset);
const lineups: AiLevel[][] = [
  ['hard', 'normal', 'hard', 'normal', 'normal', 'hard'],
  ['easy', 'normal', 'easy', 'normal', 'normal', 'easy'],
  ['hard', 'easy', 'hard', 'easy', 'easy', 'hard'],
];

for (const lineup of lineups) {
  const seats = lineup.slice(0, rules.players);
  const money: Record<string, number> = {};
  const declared: Record<string, [number, number]> = {};
  let m = newMatch(rules, 12345);
  let played = 0;
  let ms = 0;
  let decisions = 0;
  for (let i = 0; i < hands; i++) {
    const exclude: number[] = [];
    for (let g = 0; g < 400 && m.hand.phase !== 'over'; g++) {
      const seat = m.hand.turn;
      const t0 = Date.now();
      const a = decide(viewFor(m.hand, seat), { level: seats[seat], seed: (i * 1000 + g) >>> 0, excludeEliminate: exclude, budgetMs: 40 });
      ms += Date.now() - t0;
      decisions++;
      try {
        m = { ...m, hand: apply(m.hand, a).state };
      } catch (e) {
        if (e instanceof IllegalAction && a.type === 'eliminate') exclude.push(a.card);
        else throw e;
      }
    }
    const res = m.hand.result;
    if (res?.kind === 'played') {
      played++;
      res.delta.forEach((d, s) => (money[seats[s]] = (money[seats[s]] ?? 0) + d));
      const lv = seats[res.declarer];
      declared[lv] = declared[lv] ?? [0, 0];
      declared[lv][0]++;
      if (res.won) declared[lv][1]++;
    }
    m = advanceMatch(m);
  }
  const per = Object.fromEntries(
    Object.entries(money).map(([lv, v]) => [lv, (v / played / seats.filter((x) => x === lv).length).toFixed(2)]),
  );
  const decl = Object.fromEntries(Object.entries(declared).map(([lv, [n, w]]) => [lv, `${w}/${n}`]));
  console.log(`${preset} ${seats.join(',')}  played=${played}  money/hand/seat=${JSON.stringify(per)}  declarer wins=${JSON.stringify(decl)}  avg decide=${(ms / decisions).toFixed(1)}ms`);
}
