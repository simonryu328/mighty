import type { RuleConfig } from './rules';
import type { Bid, HandResult, Seat } from './state';

// Scoring, ported from 0x4213a3–0x421900 (docs/mighty-spec.md §3).

export interface ScoreInput {
  rules: RuleConfig;
  contract: Bid;
  declarer: Seat;
  friend: Seat | null;
  active: boolean[];
  rulingPoints: number;
  defensePoints: number;
}

export function baseValue(r: RuleConfig, bid: number, got: number, won: boolean): number {
  if (!won) return bid - got;
  switch (r.scoring) {
    case 'risk':
      return (bid - r.minScore) * 2 + (got - bid);
    case 'eye':
      return got - bid;
    case 'eyeVar':
      return got - bid + 1;
    case 'base10':
      return got - 10;
    case 'base13':
      return got - r.minScore; // the binary uses minScore here, which is 13 in standard 5마
  }
}

export function scoreHand(i: ScoreInput): HandResult {
  const r = i.rules;
  const bid = i.contract.count;
  const got = i.rulingPoints;
  const won = got >= Math.min(bid, 20);
  const run = won && got >= 20;
  const backRun = !won && i.defensePoints >= bid;
  const multipliers: HandResult['multipliers'] = [];
  const base = baseValue(r, bid, got, won);
  let s = base;

  if (run) {
    if (r.run === 'fixed20') {
      s = 20;
      multipliers.push({ label: 'Run (fixed 20)', factor: 1 });
    } else if (r.run === 'x2' || (r.run === 'declaredX2' && bid >= 20)) {
      s *= 2;
      multipliers.push({ label: 'Run', factor: 2 });
    }
  }
  if (backRun && r.backRunX2) {
    s *= 2;
    multipliers.push({ label: 'Back-run', factor: 2 });
  }
  if (won && i.contract.suit === 0 && r.noTrumpX2) {
    s *= 2;
    multipliers.push({ label: 'No-trump', factor: 2 });
  }
  if (won && r.friendSys && i.friend === null && r.noFriendX2) {
    s *= 2;
    multipliers.push({ label: 'No friend', factor: 2 });
  }

  const delta = i.active.map(() => 0);
  let pot = 0;
  i.active.forEach((on, seat) => {
    if (!on || seat === i.declarer || seat === i.friend) return;
    delta[seat] = won ? -s : s;
    pot += won ? s : -s;
  });
  const playing = i.active.filter(Boolean).length;
  if (i.friend !== null && playing - 2 >= 2) {
    const share = Math.trunc((pot * (playing - 3)) / (playing - 2));
    delta[i.declarer] = share;
    delta[i.friend] = pot - share;
  } else {
    delta[i.declarer] = pot;
  }

  return {
    kind: 'played',
    declarer: i.declarer,
    friend: i.friend,
    contract: i.contract,
    rulingPoints: got,
    defensePoints: i.defensePoints,
    won,
    run,
    backRun,
    base,
    multipliers,
    value: s,
    delta,
  };
}
