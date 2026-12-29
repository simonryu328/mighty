import { useState } from 'preact/hooks';
import { AI_LEVELS, type AiLevel } from '../../ai';
import {
  type BaseScoring,
  type RuleConfig,
  type RunReward,
  PRESETS,
  cardLabel,
  decodeRules,
  encodeRules,
  validateRules,
} from '../../engine';
import { unlockAudio } from '../audio';
import { DEFAULT_SETTINGS, EMPTY_STATS, type Speed, saveStats } from '../persist';
import { match, screen, settings, startGame, stats, updateSettings } from '../store';
import { SEAT_NAMES } from '../terms';
import { MiniCard } from './Cards';

function Back({ to = 'title' as 'title' | 'game' }) {
  const target = match.value ? 'game' : to;
  return (
    <button type="button" class="btn btn--small btn--orange" onClick={() => (screen.value = target)}>
      ← {target === 'game' ? 'Back to the table' : 'Back'}
    </button>
  );
}

export function Title() {
  const s = settings.value;
  const preset = PRESETS.find((p) => p.id === s.presetId);
  return (
    <div class="title-screen">
      <div class="title-card">
        <div class="title-cards" aria-hidden="true">
          <MiniCard card={1} scale={2.2} />
          <MiniCard card={53} scale={2.4} />
          <MiniCard card={42} scale={2.2} />
        </div>
        <h1 class="title-logo">
          {'MIGHTY'.split('').map((ch, i) => (
            <span key={i} style={{ animationDelay: `${i * 0.12}s` }}>
              {ch}
            </span>
          ))}
        </h1>
        <p class="title-tag">마이티 · The Korean card game of alliances, promises and betrayal</p>
        <div class="title-buttons">
          <button
            type="button"
            class="btn btn--blue btn--big"
            onClick={() => {
              unlockAudio();
              startGame();
            }}
          >
            Play
          </button>
          <button type="button" class="btn btn--red" onClick={() => (screen.value = 'rules')}>
            Table &amp; rules
          </button>
          <button type="button" class="btn" onClick={() => (screen.value = 'howto')}>
            How to play
          </button>
          <button type="button" class="btn" onClick={() => (screen.value = 'stats')}>
            Stats
          </button>
        </div>
        <p class="title-rules">
          Rules: <b>{preset ? `${preset.name} · ${preset.region}` : 'Custom'}</b>
        </p>
        <Options />
        <p class="title-credit">Rules reverse-engineered from Mighty Network 3.2 (장문성, 1999). New art and code.</p>
      </div>
    </div>
  );
}

function Options() {
  const s = settings.value;
  return (
    <div class="options">
      <label class="opt">
        <span>Speed</span>
        <select id="opt-speed" value={s.speed} onChange={(e) => updateSettings({ speed: (e.target as HTMLSelectElement).value as Speed })}>
          <option value="slow">Slow</option>
          <option value="normal">Normal</option>
          <option value="fast">Fast</option>
        </select>
      </label>
      <label class="opt">
        <input id="opt-crt" type="checkbox" checked={s.crt} onChange={(e) => updateSettings({ crt: (e.target as HTMLInputElement).checked })} />
        <span>CRT effect</span>
      </label>
      <label class="opt">
        <input id="opt-sound" type="checkbox" checked={s.sound} onChange={(e) => updateSettings({ sound: (e.target as HTMLInputElement).checked })} />
        <span>Sound</span>
      </label>
      <label class="opt">
        <input id="opt-motion" type="checkbox" checked={s.reducedMotion} onChange={(e) => updateSettings({ reducedMotion: (e.target as HTMLInputElement).checked })} />
        <span>Reduce motion</span>
      </label>
      <label class="opt">
        <input id="opt-tips" type="checkbox" checked={s.tooltips} onChange={(e) => updateSettings({ tooltips: (e.target as HTMLInputElement).checked })} />
        <span>Card tooltips</span>
      </label>
    </div>
  );
}

// ---- rules ----------------------------------------------------------------

type Toggle = { key: keyof RuleConfig; label: string; help: string };

const GROUPS: { title: string; items: Toggle[] }[] = [
  {
    title: 'General',
    items: [
      { key: 'clockwise', label: 'Play clockwise', help: 'Turn order runs clockwise (the opposite of go-stop).' },
      { key: 'friendReveal', label: 'Friend reveals on scoring', help: 'The friend reveals themself as soon as they win points.' },
      { key: 'hideScored', label: 'Scored cards face down', help: 'Nobody can review the cards a seat has won.' },
    ],
  },
  {
    title: 'Election (선거)',
    items: [
      { key: 'dealerPass', label: 'Dealer may withdraw at once', help: 'Otherwise the dealer must open with a promise.' },
      { key: 'over20', label: 'Promises above 20', help: 'Up to 25; the ruling party must then take all 20.' },
      { key: 'ntMinus1', label: 'No-trump may promise one less', help: 'A no-trump promise may be one below the minimum.' },
      { key: 'changeTrump2', label: 'Changing trump costs +2', help: 'After the kitty, a new trump raises the promise by 2 (else 1).' },
      { key: 'ntChange1', label: 'Switching to/from no-trump costs +1', help: 'Overrides the +2 for no-trump changes.' },
      { key: 'friendSys', label: 'Friend system', help: 'The president calls a secret friend. Off is standard for 3 players.' },
      { key: 'jokerFriend', label: 'Joker may be the friend card', help: '' },
      { key: 'prevFriendDeals', label: 'Last friend deals next', help: 'Otherwise the last president deals.' },
      { key: 'discardToDefense', label: 'Discards score for the opposition', help: 'Otherwise discarded points count for the president.' },
    ],
  },
  {
    title: 'Restrictions (제약 조건)',
    items: [
      { key: 'mightyFirst', label: 'Mighty on the first trick', help: '' },
      { key: 'mightyFirstEff', label: '… and it keeps its power', help: 'Otherwise it plays as a plain card.' },
      { key: 'mightyLast', label: 'Mighty on the last trick', help: '' },
      { key: 'mightyLastEff', label: '… and it keeps its power', help: '' },
      { key: 'mightyOnJokerCall', label: 'Mighty may answer a Joker-call', help: 'If you hold both, play Mighty instead of the Joker.' },
      { key: 'jokerFirst', label: 'Joker on the first trick', help: '' },
      { key: 'jokerFirstEff', label: '… and it keeps its power', help: 'Otherwise it is the lowest card.' },
      { key: 'jokerLast', label: 'Joker on the last trick', help: '' },
      { key: 'jokerLastEff', label: '… and it keeps its power', help: '' },
      { key: 'nonLeadTrumpFirst', label: 'Followers may trump trick 1', help: '' },
      { key: 'leadTrumpFirst', label: 'Leader may lead trump on trick 1', help: '' },
      { key: 'jcFirstEff', label: 'Joker-call works on trick 1', help: '' },
      { key: 'calledJokerEff', label: 'A called Joker keeps its power', help: '' },
    ],
  },
  {
    title: 'Deal miss (딜 미스)',
    items: [
      { key: 'dmNoPoint', label: 'No point cards', help: '' },
      { key: 'dmAllPoint', label: 'All point cards', help: '' },
      { key: 'dmMightyIsPoint', label: 'Count Mighty as a point card', help: 'For the two rules above.' },
      { key: 'dmJokerIsPoint', label: 'Count the Joker as a point card', help: 'For the two rules above.' },
      { key: 'dmJokerCancels', label: 'Joker cancels one point card', help: '' },
      { key: 'dmOnlyTen', label: 'Only point card is a 10', help: '' },
      { key: 'dmOnlyEyeJack', label: 'Only point card is a one-eyed jack', help: '♠J or ♥J.' },
      { key: 'dmOnlyMighty', label: 'Only point card is Mighty', help: '' },
    ],
  },
  {
    title: 'Scoring bonuses',
    items: [
      { key: 'backRunX2', label: 'Back-run pays double', help: 'The opposition reached the promise themselves.' },
      { key: 'noTrumpX2', label: 'No-trump win pays double', help: '' },
      { key: 'noFriendX2', label: 'No-friend win pays double', help: '' },
    ],
  },
];

const SCORING: { id: BaseScoring; label: string; formula: string }[] = [
  { id: 'risk', label: 'Risk reward (2.0)', formula: 'win (promise−min)×2+(got−promise) · lose promise−got' },
  { id: 'eye', label: 'Eye for an eye', formula: 'win got−promise · lose promise−got' },
  { id: 'eyeVar', label: 'Eye for an eye +1', formula: 'win got−promise+1 · lose promise−got' },
  { id: 'base10', label: 'Base 10', formula: 'win got−10 · lose promise−got' },
  { id: 'base13', label: 'Base 13', formula: 'win got−min · lose promise−got' },
];

const RUNS: { id: RunReward; label: string }[] = [
  { id: 'none', label: 'No bonus' },
  { id: 'x2', label: 'Double' },
  { id: 'declaredX2', label: 'Double if 20 was promised' },
  { id: 'fixed20', label: 'Fixed 20' },
];

export function RulesScreen() {
  const s = settings.value;
  const [rules, setRules] = useState<RuleConfig>(() => decodeRules(s.rulesCode));
  const [code, setCode] = useState(s.rulesCode);
  const [msg, setMsg] = useState<string | null>(null);
  const errs = validateRules(rules);

  const commit = (r: RuleConfig, presetId: string | null = null) => {
    setRules(r);
    const c = encodeRules(r);
    setCode(c);
    const match = PRESETS.find((p) => p.code === c);
    updateSettings({ rulesCode: c, presetId: presetId ?? match?.id ?? null });
  };
  const set = <K extends keyof RuleConfig>(k: K, v: RuleConfig[K]) => commit({ ...rules, [k]: v });

  return (
    <div class="page">
      <div class="page__head">
        <h2>Table &amp; rules</h2>
        <Back />
      </div>
      <p class="page__note">Changes apply to the next game you start.{match.value ? ' The current game keeps its rules.' : ''}</p>

      <section class="page__section">
        <h3>Regional presets</h3>
        <div class="preset-grid">
          {PRESETS.map((p) => (
            <button type="button" key={p.id} class={`preset ${s.presetId === p.id ? 'preset--on' : ''}`} onClick={() => commit(decodeRules(p.code), p.id)}>
              <b>{p.name}</b>
              <span>{p.region}</span>
            </button>
          ))}
        </div>
        <div class="code-row">
          <label for="rule-code">Rule code (compatible with Mighty Network 3.2)</label>
          <div class="code-row__inner">
            <input id="rule-code" value={code} spellcheck={false} maxLength={14} onInput={(e) => setCode((e.target as HTMLInputElement).value)} />
            <button
              type="button"
              class="btn btn--small btn--blue"
              onClick={() => {
                try {
                  commit(decodeRules(code));
                  setMsg('Rules loaded from code.');
                } catch (e) {
                  setMsg((e as Error).message);
                }
              }}
            >
              Load
            </button>
            <button
              type="button"
              class="btn btn--small"
              onClick={() => {
                navigator.clipboard?.writeText(code).then(
                  () => setMsg('Copied.'),
                  () => setMsg('Copy failed. Select the code and copy it manually.'),
                );
              }}
            >
              Copy
            </button>
          </div>
          {msg ? <div class="hint">{msg}</div> : null}
        </div>
      </section>

      <section class="page__section">
        <h3>Players &amp; opponents</h3>
        <div class="row-wrap">
          {[3, 4, 5, 6].map((n) => (
            <button type="button" key={n} class={`btn btn--small ${rules.players === n ? 'btn--blue' : ''}`} onClick={() => set('players', n as RuleConfig['players'])}>
              {n} players{n === 6 ? ' (one eliminated)' : ''}
            </button>
          ))}
        </div>
        <div class="ai-grid">
          {Array.from({ length: rules.players - 1 }, (_, i) => i + 1).map((seat) => (
            <label class="opt" key={seat}>
              <span>{SEAT_NAMES[seat]}</span>
              <select
                id={`ai-${seat}`}
                value={s.aiLevels[seat]}
                onChange={(e) => {
                  const levels = [...s.aiLevels];
                  levels[seat] = (e.target as HTMLSelectElement).value as AiLevel;
                  updateSettings({ aiLevels: levels });
                }}
              >
                {AI_LEVELS.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <p class="hint">{AI_LEVELS.map((l) => `${l.label}: ${l.blurb}`).join(' ')}</p>
      </section>

      <section class="page__section">
        <h3>Promise &amp; special cards</h3>
        <div class="row-wrap">
          <label class="opt">
            <span>Minimum promise</span>
            <input id="min-score" type="number" min={1} max={20} value={rules.minScore} onInput={(e) => set('minScore', Number((e.target as HTMLInputElement).value))} />
          </label>
          <CardSelect id="mighty" label="Mighty" value={rules.mighty} onChange={(c) => set('mighty', c)} />
          <CardSelect id="alt-mighty" label="Alt. Mighty (빨마)" value={rules.altMighty} onChange={(c) => set('altMighty', c)} />
          <CardSelect id="jc" label="Joker-call" value={rules.jokerCall} onChange={(c) => set('jokerCall', c)} />
          <CardSelect id="alt-jc" label="Alt. Joker-call" value={rules.altJokerCall} onChange={(c) => set('altJokerCall', c)} />
        </div>
        {errs.length ? <div class="hint hint--warn">{errs.join(' ')}</div> : null}
      </section>

      <section class="page__section">
        <h3>Scoring (점수 계산법)</h3>
        <div class="radio-list">
          {SCORING.map((o) => (
            <label key={o.id} class="opt opt--radio">
              <input type="radio" name="scoring" id={`sc-${o.id}`} checked={rules.scoring === o.id} onChange={() => set('scoring', o.id)} />
              <span>
                <b>{o.label}</b> <small>{o.formula}</small>
              </span>
            </label>
          ))}
        </div>
        <div class="radio-list">
          <span class="label">Run (taking all 20)</span>
          {RUNS.map((o) => (
            <label key={o.id} class="opt opt--radio">
              <input type="radio" name="run" id={`run-${o.id}`} checked={rules.run === o.id} onChange={() => set('run', o.id)} />
              <span>{o.label}</span>
            </label>
          ))}
        </div>
      </section>

      {GROUPS.map((g) => (
        <section class="page__section" key={g.title}>
          <h3>{g.title}</h3>
          <div class="toggle-grid">
            {g.items.map((t) => (
              <label class="opt" key={t.key} title={t.help}>
                <input id={`r-${t.key}`} type="checkbox" checked={rules[t.key] as boolean} onChange={(e) => set(t.key, (e.target as HTMLInputElement).checked as never)} />
                <span>
                  {t.label}
                  {t.help ? <small>{t.help}</small> : null}
                </span>
              </label>
            ))}
          </div>
        </section>
      ))}

      <div class="page__foot">
        <button type="button" class="btn btn--small" onClick={() => commit(decodeRules(DEFAULT_SETTINGS.rulesCode), 'std5')}>
          Reset to 표준 5마
        </button>
        <button
          type="button"
          class="btn btn--blue"
          disabled={errs.length > 0}
          onClick={() => {
            unlockAudio();
            startGame();
          }}
        >
          Start a new game with these rules
        </button>
      </div>
    </div>
  );
}

function CardSelect({ id, label, value, onChange }: { id: string; label: string; value: number; onChange: (c: number) => void }) {
  return (
    <label class="opt">
      <span>{label}</span>
      <select id={id} value={value} onChange={(e) => onChange(Number((e.target as HTMLSelectElement).value))}>
        {Array.from({ length: 52 }, (_, i) => i + 1).map((c) => (
          <option key={c} value={c}>
            {cardLabel(c)}
          </option>
        ))}
      </select>
    </label>
  );
}

// ---- how to play -----------------------------------------------------------

export function HowTo() {
  return (
    <div class="page page--prose">
      <div class="page__head">
        <h2>How to play Mighty</h2>
        <Back />
      </div>
      <section class="page__section">
        <h3>The goal</h3>
        <p>
          Five players, ten tricks, and twenty point cards: every <b>10, J, Q, K and A</b> is worth one point. One player becomes the
          <b> President (주공)</b> by promising to take a number of point cards. With a secret <b>Friend</b> they form the
          <b> ruling party (여당)</b>. Everyone else is the <b>opposition (야당)</b>, trying to stop them.
        </p>
      </section>
      <section class="page__section">
        <h3>1 · The election (선거)</h3>
        <p>
          Starting with the dealer, players make a <b>promise (공약)</b>: a number and a trump suit, or no-trump. Each new promise must
          be a higher number. Players who withdraw (출마 포기) are out of the race. The last one standing is elected.
        </p>
        <p>A hopeless hand (for example, no point cards at all) may call a <b>deal miss</b> for a redeal.</p>
      </section>
      <section class="page__section">
        <h3>2 · Reorganising the party</h3>
        <p>
          The President takes the three-card kitty, discards three, and may change trump. A change raises the promise (usually by 2).
          Then they call a <b>Friend</b>, usually by naming a card. Whoever holds it is the friend, but stays secret until that card is
          played.
        </p>
      </section>
      <section class="page__section">
        <h3>3 · Playing tricks</h3>
        <p>Follow the led suit if you can. Trump beats other suits. The President leads the first trick; each winner leads the next.</p>
        <div class="special-row">
          <div class="special">
            <MiniCard card={1} scale={1.6} />
            <p>
              <b>Mighty (♠A)</b> beats everything and can be played at any time. When spades are trump, the Mighty is ♦A instead.
            </p>
          </div>
          <div class="special">
            <MiniCard card={53} scale={1.6} />
            <p>
              <b>The Joker</b> beats everything but Mighty. Leading it, you name the suit others must follow. It is usually powerless on the
              first and last tricks.
            </p>
          </div>
          <div class="special">
            <MiniCard card={42} scale={1.6} />
            <p>
              <b>Joker-call (♣3)</b>: lead it and shout "Joker-call!" to force the Joker out, usually without its power. When clubs are
              trump, it is ♠3.
            </p>
          </div>
        </div>
      </section>
      <section class="page__section">
        <h3>4 · Scoring</h3>
        <p>
          If the ruling party reaches its promise, each opposition player pays the President's side. The President keeps two thirds and
          the Friend one third. If they fall short, the President's side pays instead. Taking all twenty (a run) or winning at no-trump
          doubles the payment under the standard rules.
        </p>
      </section>
      <section class="page__section">
        <h3>Keys</h3>
        <p>
          Hover a card to see what beats it. Press <kbd>Pause</kbd> or <kbd>B</kbd> to hide the game behind a dull spreadsheet (the boss key).
        </p>
      </section>
    </div>
  );
}

// ---- stats ----------------------------------------------------------------

export function StatsScreen() {
  const st = stats.value;
  const [confirming, setConfirming] = useState(false);
  const rate = (r: { w: number; l: number }) => (r.w + r.l ? `${Math.round((100 * r.w) / (r.w + r.l))}%` : '—');
  const t = st.timeline;
  const w = 560;
  const h = 160;
  const lo = Math.min(0, ...t);
  const hi = Math.max(1, ...t);
  const x = (i: number) => (t.length < 2 ? w / 2 : (i * w) / (t.length - 1));
  const y = (v: number) => h - 8 - ((v - lo) / (hi - lo || 1)) * (h - 16);
  const path = t.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return (
    <div class="page">
      <div class="page__head">
        <h2>Stats</h2>
        <Back />
      </div>
      <section class="page__section">
        <div class="stat-tiles">
          <div class="stat">
            <span class="label">Hands played</span>
            <b>{st.hands}</b>
          </div>
          <div class="stat">
            <span class="label">Lifetime slush fund</span>
            <b class={st.money > 0 ? 'pos' : st.money < 0 ? 'neg' : ''}>{st.money > 0 ? `+${st.money}` : st.money}</b>
          </div>
          <div class="stat">
            <span class="label">Best in a game</span>
            <b>{st.best}</b>
          </div>
        </div>
        <table class="stat-table">
          <thead>
            <tr>
              <th>Role</th>
              <th>Won</th>
              <th>Lost</th>
              <th>Win rate</th>
            </tr>
          </thead>
          <tbody>
            {(
              [
                ['President (주공)', st.declarer],
                ['Friend (프랜드)', st.friend],
                ['Opposition (야당)', st.defense],
              ] as const
            ).map(([label, r]) => (
              <tr key={label}>
                <td>{label}</td>
                <td>{r.w}</td>
                <td>{r.l}</td>
                <td>{rate(r)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section class="page__section">
        <h3>Slush fund this game</h3>
        {t.length ? (
          <div class="chart-wrap">
            <svg viewBox={`0 0 ${w} ${h}`} class="chart" role="img" aria-label="Money after each hand">
              <line x1="0" x2={w} y1={y(0)} y2={y(0)} class="chart__zero" />
              <path d={path} class="chart__line" />
              <circle cx={x(t.length - 1)} cy={y(t[t.length - 1])} r="4" class="chart__dot" />
            </svg>
          </div>
        ) : (
          <p class="hint">Play a hand to start the chart.</p>
        )}
      </section>
      <div class="page__foot">
        {confirming ? (
          <>
            <span class="hint">Delete every record so far?</span>
            <button
              type="button"
              class="btn btn--small btn--red"
              onClick={() => {
                stats.value = EMPTY_STATS;
                saveStats(EMPTY_STATS);
                setConfirming(false);
              }}
            >
              Yes, clear
            </button>
            <button type="button" class="btn btn--small" onClick={() => setConfirming(false)}>
              Keep them
            </button>
          </>
        ) : (
          <button type="button" class="btn btn--small btn--red" onClick={() => setConfirming(true)}>
            Clear stats
          </button>
        )}
      </div>
    </div>
  );
}
