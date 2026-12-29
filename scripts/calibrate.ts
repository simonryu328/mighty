// Fits estimated strength (at election, with the declarer's final hand) to points actually taken.
import { decide } from '../src/ai';
import { bestTrump, handStrength } from '../src/ai/evaluate';
import { IllegalAction, advanceMatch, apply, newMatch, presetRules, viewFor } from '../src/engine';

const rules = presetRules(process.argv[2] ?? 'std5');
let m = newMatch(rules, 999);
const pts: [number, number, number][] = [];
for (let i = 0; i < 1500; i++) {
  const start = m.hand.hands.map((h) => [...h]);
  const ex: number[] = [];
  for (let g = 0; g < 400 && m.hand.phase !== 'over'; g++) {
    const a = decide(viewFor(m.hand, m.hand.turn), { level: 'normal', seed: i * 1000 + g });
    try { m = { ...m, hand: apply(m.hand, a).state }; } catch (e) { if (e instanceof IllegalAction && a.type === 'eliminate') ex.push(a.card); else throw e; }
  }
  const r = m.hand.result;
  if (r?.kind === 'played') {
    const est = bestTrump(rules, start[r.declarer]).strength;
    const final = handStrength(rules, m.hand.tricks.flatMap((t) => t.plays.filter((p) => p.seat === r.declarer).map((p) => p.card)), r.contract.suit);
    pts.push([est, r.rulingPoints, final]);
  }
  m = advanceMatch(m);
}
const n = pts.length;
const mx = pts.reduce((s, p) => s + p[0], 0) / n, my = pts.reduce((s, p) => s + p[1], 0) / n;
const b = pts.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / pts.reduce((s, p) => s + (p[0] - mx) ** 2, 0);
const resid = Math.sqrt(pts.reduce((s, p) => s + (p[1] - (my + b * (p[0] - mx))) ** 2, 0) / n);
console.log({ n, meanEst: mx.toFixed(2), meanGot: my.toFixed(2), slope: b.toFixed(3), intercept: (my - b * mx).toFixed(2), residSD: resid.toFixed(2) });
for (const lo of [12, 13, 14, 15, 16, 17, 18]) {
  const sel = pts.filter((p) => p[0] >= lo && p[0] < lo + 1);
  if (sel.length) console.log(`est ${lo}-${lo + 1}: n=${sel.length} meanGot=${(sel.reduce((s, p) => s + p[1], 0) / sel.length).toFixed(2)}`);
}
