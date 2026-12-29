import { useEffect, useState } from 'preact/hooks';
import {
  type Card,
  type FriendCall,
  type PlayerView,
  type Suit,
  JOKER,
  SUITS,
  SUIT_SYMBOL,
  canPass,
  changeRequirement,
  contractChangeError,
  electionBidError,
  friendCallError,
  isDealMiss,
  makeCard,
  maxBid,
  minBid,
  mightyCard,
} from '../../engine';
import { HUMAN, act, match, ui } from '../store';
import { SEAT_NAMES, bidText, cardName, suitText } from '../terms';
import { MiniCard } from './Cards';

const SUIT_ORDER: Suit[] = [1, 2, 3, 4, 0];

function SuitButtons({
  value,
  onChange,
  note,
  noTrump = true,
}: {
  value: Suit;
  onChange: (s: Suit) => void;
  note?: (s: Suit) => string;
  noTrump?: boolean;
}) {
  return (
    <div class="suit-row" role="radiogroup" aria-label="Suit">
      {SUIT_ORDER.filter((s) => noTrump || s !== 0).map((s) => (
        <button
          type="button"
          key={s}
          role="radio"
          aria-checked={value === s}
          class={`suit-btn suit-${s} ${value === s ? 'suit-btn--on' : ''}`}
          onClick={() => onChange(s)}
        >
          <span>{s === 0 ? 'NT' : SUIT_SYMBOL[s]}</span>
          {note ? <small>{note(s)}</small> : null}
        </button>
      ))}
    </div>
  );
}

function Stepper({ value, min, max, onChange }: { value: number; min: number; max: number; onChange: (n: number) => void }) {
  return (
    <div class="stepper">
      <button type="button" class="btn btn--icon" disabled={value <= min} onClick={() => onChange(value - 1)} aria-label="Lower">
        −
      </button>
      <span class="stepper__n">{value}</span>
      <button type="button" class="btn btn--icon" disabled={value >= max} onClick={() => onChange(value + 1)} aria-label="Raise">
        +
      </button>
    </div>
  );
}

export function ActionPanel({ v, discards, clearDiscards }: { v: PlayerView; discards: Card[]; clearDiscards: () => void }) {
  const u = ui.value;
  if (u.result || u.dealing) return null;
  if (u.kittyHeld || u.kittyFx) {
    return <div class="status-line">{u.kittyFx?.mode === 'bury' ? 'Burying the discards…' : `${SEAT_NAMES[v.declarer]} takes the kitty…`}</div>;
  }
  const mine = v.turn === HUMAN;
  if (!mine || u.heldTrick) {
    if (v.phase === 'over') return null;
    const who = SEAT_NAMES[v.turn];
    const what =
      v.phase === 'election' ? 'is campaigning…' : v.phase === 'kitty' ? 'is reorganising the party…' : v.phase === 'friend' ? 'is choosing a friend…' : v.phase === 'eliminate' ? 'is choosing who to eliminate…' : 'is thinking…';
    return <div class="status-line">{u.heldTrick ? 'Trick complete' : `${who} ${what}`}</div>;
  }
  switch (v.phase) {
    case 'election':
      return <BidPanel v={v} />;
    case 'eliminate':
      return <EliminatePanel v={v} />;
    case 'kitty':
      return <KittyPanel v={v} discards={discards} clear={clearDiscards} />;
    case 'friend':
      return <FriendPanel v={v} />;
    case 'play': {
      const t = v.tricks[v.tricks.length - 1];
      return <div class="status-line status-line--you">{t.plays.length === 0 ? 'Your lead. Pick a card.' : 'Your turn. Pick a card.'}</div>;
    }
    default:
      return null;
  }
}

function BidPanel({ v }: { v: PlayerView }) {
  const r = v.rules;
  const [suit, setSuit] = useState<Suit>(1);
  const floor = Math.max(minBid(r, suit), (v.high?.bid.count ?? 0) + 1);
  const [count, setCount] = useState(floor);
  useEffect(() => setCount((c) => Math.max(c, floor)), [floor]);
  const stateLike = { rules: r, high: v.high, dealer: v.dealer } as Parameters<typeof electionBidError>[0];
  const err = electionBidError(stateLike, { count, suit });
  const passOk = canPass(stateLike, HUMAN);
  const miss = isDealMiss(r, v.hand);
  return (
    <div class="action-panel">
      <div class="action-panel__title">Your campaign promise (공약)</div>
      <div class="action-panel__row">
        <SuitButtons value={suit} onChange={setSuit} />
        <Stepper value={count} min={minBid(r, suit)} max={maxBid(r)} onChange={setCount} />
      </div>
      <div class="action-panel__row">
        <button type="button" class="btn btn--blue" disabled={!!err} title={err ?? ''} onClick={() => act({ type: 'bid', seat: HUMAN, bid: { count, suit } })}>
          Run on {bidText({ count, suit })}
        </button>
        <button type="button" class="btn btn--red" disabled={!passOk} title={passOk ? '' : 'The dealer must open under these rules'} onClick={() => act({ type: 'pass', seat: HUMAN })}>
          Withdraw
        </button>
        {miss ? (
          <button type="button" class="btn btn--orange" onClick={() => act({ type: 'dealMiss', seat: HUMAN })}>
            Deal miss!
          </button>
        ) : null}
      </div>
      <div class="hint">
        {v.high ? `Current: ${SEAT_NAMES[v.high.seat]} on ${bidText(v.high.bid)}. Bid a higher number to take over.` : `Minimum ${minBid(r, 1)}${r.ntMinus1 ? ` (no-trump ${minBid(r, 0)})` : ''}.`}
      </div>
    </div>
  );
}

function EliminatePanel({ v }: { v: PlayerView }) {
  const mine = new Set(v.hand);
  const [err, setErr] = useState<string | null>(null);
  const options: Card[] = [JOKER];
  for (let c = 1; c <= 52; c++) options.push(c);
  return (
    <div class="action-panel action-panel--wide">
      <div class="action-panel__title">Name a card: whoever holds it is eliminated (탈락)</div>
      <div class="picker">
        {options.map((c) => (
          <button
            type="button"
            key={c}
            class="picker__card"
            disabled={mine.has(c)}
            aria-label={cardName(v.rules, v.contract.suit, c)}
            onClick={async () => setErr(await act({ type: 'eliminate', seat: HUMAN, card: c }))}
          >
            <MiniCard card={c} scale={0.9} dim={mine.has(c)} />
          </button>
        ))}
      </div>
      {err ? <div class="hint hint--warn">{err}</div> : <div class="hint">If nobody holds it (it is in the kitty), pick again.</div>}
    </div>
  );
}

function KittyPanel({ v, discards, clear }: { v: PlayerView; discards: Card[]; clear: () => void }) {
  const r = v.rules;
  const [suit, setSuit] = useState<Suit>(v.contract.suit);
  const need = changeRequirement(r, v.contract, suit);
  const [count, setCount] = useState(v.contract.count);
  useEffect(() => setCount((c) => Math.max(c, need)), [need]);
  const contract = { count: Math.max(count, need), suit };
  const err = discards.length !== 3 ? `Select ${3 - discards.length} more card${discards.length === 2 ? '' : 's'} to discard.` : contractChangeError(r, v.contract, contract);
  return (
    <div class="action-panel">
      <div class="action-panel__title">Reorganise the party: discard 3 ({discards.length}/3)</div>
      <div class="action-panel__row">
        <SuitButtons
          value={suit}
          onChange={setSuit}
          note={(s) => (s === v.contract.suit ? 'keep' : `≥${changeRequirement(r, v.contract, s)}`)}
        />
        <Stepper value={contract.count} min={need} max={maxBid(r)} onChange={setCount} />
      </div>
      <div class="action-panel__row">
        <button
          type="button"
          class="btn btn--blue"
          disabled={!!err}
          title={err ?? ''}
          onClick={async () => {
            if (!(await act({ type: 'kitty', seat: HUMAN, discard: discards, contract }))) clear();
          }}
        >
          Confirm {bidText(contract)}
        </button>
      </div>
      <div class="hint">{err ?? `Discarded points count for ${r.discardToDefense ? 'the opposition' : 'you'}.`}</div>
    </div>
  );
}

function FriendPanel({ v }: { v: PlayerView }) {
  const r = v.rules;
  const trump = v.contract.suit;
  const m = match.value!;
  const stateLike = m.hand;
  const quick: { label: string; call: FriendCall }[] = [
    { label: `Mighty (${cardName(r, trump, mightyCard(r, trump)).split(' · ')[1] ?? ''})`, call: { kind: 'card', card: mightyCard(r, trump) } },
    { label: 'Joker', call: { kind: 'card', card: JOKER } },
  ];
  if (trump !== 0) {
    quick.push({ label: `Trump ace (기아)`, call: { kind: 'card', card: makeCard(trump, 1) } });
    quick.push({ label: `Trump king (기카)`, call: { kind: 'card', card: makeCard(trump, 13) } });
  }
  quick.push({ label: 'First trick (초구)', call: { kind: 'firstTrick' } }, { label: 'No friend', call: { kind: 'none' } });
  const [pickSuit, setPickSuit] = useState<Suit>(trump || 1);
  return (
    <div class="action-panel action-panel--wide">
      <div class="action-panel__title">Call your friend (프랜드)</div>
      <div class="action-panel__row action-panel__row--wrap">
        {quick.map((q) => {
          const err = friendCallError(stateLike, q.call);
          return (
            <button type="button" key={q.label} class="btn btn--small btn--blue" disabled={!!err} title={err ?? ''} onClick={() => act({ type: 'friend', seat: HUMAN, call: q.call })}>
              {q.label}
            </button>
          );
        })}
      </div>
      <div class="action-panel__row action-panel__row--wrap">
        <span class="hint">Any card:</span>
        <SuitButtons value={pickSuit} onChange={setPickSuit} noTrump={false} />
        {[1, 13, 12, 11, 10].map((rank) => {
          const call: FriendCall = { kind: 'card', card: makeCard(pickSuit, rank) };
          const err = friendCallError(stateLike, call);
          return (
            <button type="button" key={rank} class="btn btn--small" disabled={!!err} title={err ?? ''} onClick={() => act({ type: 'friend', seat: HUMAN, call })}>
              {['', 'A', '', '', '', '', '', '', '', '', '10', 'J', 'Q', 'K'][rank]}
              {SUIT_SYMBOL[pickSuit]}
            </button>
          );
        })}
      </div>
      <div class="action-panel__row action-panel__row--wrap">
        <span class="hint">Or a player:</span>
        {v.active.map((on, s) =>
          on && s !== HUMAN ? (
            <button type="button" key={s} class="btn btn--small" onClick={() => act({ type: 'friend', seat: HUMAN, call: { kind: 'player', seat: s } })}>
              {SEAT_NAMES[s]}
            </button>
          ) : null,
        )}
      </div>
    </div>
  );
}

export type JokerPromptState = { kind: 'jokerSuit' | 'jokerCall'; card: Card; trump: Suit };

export function JokerPrompt({ state, close }: { state: JokerPromptState; close: () => void }) {
  const play = (extra: { jokerSuit?: Suit; jokerCall?: boolean }) => {
    close();
    void act({ type: 'play', seat: HUMAN, card: state.card, ...extra });
  };
  return (
    <div class="modal" role="dialog" aria-label={state.kind === 'jokerSuit' ? 'Name the suit' : 'Joker-call'}>
      <div class="modal__box">
        {state.kind === 'jokerSuit' ? (
          <>
            <div class="action-panel__title">The Joker leads. Which suit must follow?</div>
            <div class="action-panel__row">
              {SUITS.map((s) => (
                <button type="button" key={s} class={`suit-btn suit-${s}`} onClick={() => play({ jokerSuit: s })}>
                  <span>{SUIT_SYMBOL[s]}</span>
                  <small>{s === state.trump ? 'trump' : ''}</small>
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <div class="action-panel__title">Lead {cardName(match.value!.hand.rules, state.trump, state.card)}</div>
            <div class="action-panel__row">
              <button type="button" class="btn btn--red" onClick={() => play({ jokerCall: true })}>
                Joker-call! (조커 콜)
              </button>
              <button type="button" class="btn" onClick={() => play({ jokerCall: false })}>
                No call
              </button>
            </div>
            <div class="hint">A Joker-call forces whoever holds the Joker to play it, usually without its power.</div>
          </>
        )}
        <button type="button" class="btn btn--small modal__cancel" onClick={close}>
          Cancel
        </button>
      </div>
    </div>
  );
}

