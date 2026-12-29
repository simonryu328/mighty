import { useEffect, useState } from 'preact/hooks';
import type { HandResult } from '../../engine';
import { sfx } from '../audio';
import { HUMAN, match, nextHand, screen, settings } from '../store';
import { SEAT_NAMES, bidText } from '../terms';

/** Counts up to `to`, ticking a sound per step. */
function useTicker(to: number, start: boolean, stepMs: number) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!start) return;
    if (settings.value.reducedMotion) {
      setN(to);
      return;
    }
    let cur = 0;
    const dir = to >= 0 ? 1 : -1;
    const id = setInterval(() => {
      if (cur === to) return clearInterval(id);
      cur += dir;
      setN(cur);
      sfx.chip(Math.abs(cur));
    }, stepMs);
    return () => clearInterval(id);
  }, [to, start]);
  return n;
}

export function ResultOverlay({ result: r }: { result: HandResult }) {
  const [stage, setStage] = useState(0);
  const fast = settings.value.reducedMotion;
  useEffect(() => {
    const delays = fast ? [0, 0, 0, 0] : [250, 900, 600, 500];
    let i = 0;
    let t: ReturnType<typeof setTimeout>;
    const step = () => {
      i++;
      setStage(i);
      if (i === 3) sfx.mult();
      if (i < 4 + r.multipliers.length) t = setTimeout(step, i >= 3 ? 450 : delays[i] ?? 450);
    };
    t = setTimeout(step, delays[0]);
    return () => clearTimeout(t);
  }, [r]);

  const pts = useTicker(r.rulingPoints, stage >= 1, 45);
  const shownMult = Math.max(0, Math.min(r.multipliers.length, stage - 3));
  const runningValue = r.multipliers.slice(0, shownMult).reduce((v, m) => (m.factor === 1 ? 20 : v * m.factor), Math.abs(r.base));
  const mine = r.delta[HUMAN] ?? 0;
  const myTeamWon = (r.declarer === HUMAN || r.friend === HUMAN) === r.won;
  const done = stage >= 4 + r.multipliers.length - 1;
  const m = match.value;

  return (
    <div class="modal modal--result" role="dialog" aria-label="Hand result">
      <div class={`result ${r.won ? 'result--won' : 'result--lost'}`}>
        <div class="result__head">
          <div class="result__title">{r.won ? 'The ruling party governs!' : 'The opposition topples the government!'}</div>
          <div class="result__sub">
            {SEAT_NAMES[r.declarer]} promised {bidText(r.contract)}
            {r.friend !== null ? ` with ${SEAT_NAMES[r.friend]} as friend` : ' with no friend'}
            {r.run ? ' · RUN!' : ''}
            {r.backRun ? ' · Back-run!' : ''}
          </div>
        </div>

        <div class="score-row">
          <div class="chip chip--blue chip--big">
            <span class="chip__n">{pts}</span>
            <span class="chip__l">points won</span>
          </div>
          <span class="score-row__vs">vs</span>
          <div class="chip chip--red chip--big">
            <span class="chip__n">{Math.min(20, r.contract.count)}</span>
            <span class="chip__l">promised</span>
          </div>
        </div>

        <div class={`score-row score-row--calc ${stage >= 2 ? 'is-in' : ''}`}>
          <div class="calc">
            <span class="calc__l">Base</span>
            <span class="calc__n">{Math.abs(r.base)}</span>
          </div>
          {r.multipliers.slice(0, shownMult).map((mu) => (
            <div class="calc calc--mult" key={mu.label}>
              <span class="calc__l">{mu.label}</span>
              <span class="calc__n">{mu.factor === 1 ? '=20' : `×${mu.factor}`}</span>
            </div>
          ))}
          <div class={`calc calc--total ${stage >= 3 ? 'is-in' : ''}`}>
            <span class="calc__l">Per seat</span>
            <span class="calc__n">{stage >= 3 ? runningValue : '…'}</span>
          </div>
        </div>

        <div class={`payouts ${done ? 'is-in' : ''}`}>
          {r.delta.map((d, s) =>
            m && (m.hand.active[s] || d !== 0) ? (
              <div class={`payout ${s === HUMAN ? 'payout--me' : ''}`} key={s}>
                <span>{SEAT_NAMES[s]}</span>
                <span class="payout__role">{s === r.declarer ? 'President' : s === r.friend ? 'Friend' : m.hand.active[s] ? 'Opposition' : 'Out'}</span>
                <b class={d > 0 ? 'pos' : d < 0 ? 'neg' : ''}>{d > 0 ? `+${d}` : d}</b>
              </div>
            ) : null,
          )}
        </div>

        <div class={`result__you ${done ? 'is-in' : ''}`}>
          {myTeamWon ? 'Your side won' : 'Your side lost'} · {mine > 0 ? `+${mine}` : mine} to your slush fund
        </div>

        <div class="result__actions">
          <button type="button" class="btn btn--blue btn--big" onClick={() => nextHand()} autoFocus>
            Next election
          </button>
          <button type="button" class="btn btn--small" onClick={() => (screen.value = 'stats')}>
            Stats
          </button>
        </div>
      </div>
    </div>
  );
}
