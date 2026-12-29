import type * as preact from 'preact';
import { useMemo, useState } from 'preact/hooks';
import {
  type Card,
  type PlayerView,
  type Seat,
  type Suit,
  JOKER,
  SUIT_SYMBOL,
  countPoints,
  dealShape,
  isPoint,
  jokerCallCard,
  legalPlays,
  mightyCard,
  REASON_TEXT,
  sortHand,
  suitOf,
} from '../../engine';
import { sfx } from '../audio';
import { HAND_SCALE, TABLE_CX, TABLE_CY, TRICK_SCALE, handSlot, pilePos, pileSlot, seatPos, trickSlot } from '../layout';
import { HUMAN, type UiState, act, humanView, match, quitToTitle, screen, settings, ui } from '../store';
import { SEAT_NAMES, bidText, cardName, cardsAbove, electionTitle, friendText, suitText } from '../terms';
import { CardSprite, type Placement } from './Cards';
import { ActionPanel, JokerPrompt, type JokerPromptState } from './Panels';
import { ResultOverlay } from './Result';

export function Game() {
  const v = humanView();
  const m = match.value;
  const [hover, setHover] = useState<Card | null>(null);
  const [discards, setDiscards] = useState<Card[]>([]);
  const [prompt, setPrompt] = useState<JokerPromptState | null>(null);
  if (!v || !m) return null;
  const u = ui.value;

  return (
    <div class={`game ${u.shake ? 'game--shake' : ''}`} style={{ '--shake': `${u.shake}px` }}>
      <Sidebar v={v} />
      <div class="table">
        {Array.from({ length: v.seats }, (_, s) => s)
          .filter((s) => s !== HUMAN)
          .map((s) => (
            <SeatBadge key={s} v={v} seat={s} />
          ))}
        <HumanBadge v={v} />
        <TrickCenter v={v} />
        <CardLayer
          v={v}
          hover={hover}
          setHover={setHover}
          discards={discards}
          setDiscards={setDiscards}
          openPrompt={setPrompt}
        />
        <ActionPanel v={v} discards={discards} clearDiscards={() => setDiscards([])} />
        {hover !== null && settings.value.tooltips ? <Tooltip v={v} card={hover} /> : null}
        {prompt ? <JokerPrompt state={prompt} close={() => setPrompt(null)} /> : null}
      </div>
      {u.banner ? (
        <div class={`banner banner--${u.banner.tone}`} key={u.banner.id} role="status">
          <div class="banner__title">{u.banner.title}</div>
          {u.banner.sub ? <div class="banner__sub">{u.banner.sub}</div> : null}
        </div>
      ) : null}
      {u.toast ? (
        <div class="toast" role="alert">
          {u.toast}
        </div>
      ) : null}
      {u.result ? <ResultOverlay result={u.result} /> : null}
    </div>
  );
}

// ---- sidebar --------------------------------------------------------------

function Sidebar({ v }: { v: PlayerView }) {
  const m = match.value!;
  const [quitting, setQuitting] = useState(false);
  const declared = v.declarer >= 0 && v.phase !== 'election';
  const trickNo = v.phase === 'play' || v.phase === 'over' ? Math.min(10, v.tricks.length) : 0;
  return (
    <aside class="sidebar">
      <div class="panel panel--title">
        <div class="logo">MIGHTY</div>
        <div class="round">{electionTitle(m.elections)}</div>
        <div class="round-sub">{m.elections === 1 ? '초대 선거' : `제 ${m.elections} 대 대선`}</div>
      </div>

      <div class="panel">
        <div class="label">Promise (공약)</div>
        {declared ? (
          <div class="contract">
            <span class={`contract__suit suit-${v.contract.suit}`}>{suitText(v.contract.suit)}</span>
            <span class="contract__count">{v.contract.count}</span>
          </div>
        ) : v.high ? (
          <div class="contract contract--pending">
            <span class={`contract__suit suit-${v.high.bid.suit}`}>{suitText(v.high.bid.suit)}</span>
            <span class="contract__count">{v.high.bid.count}</span>
          </div>
        ) : (
          <div class="contract contract--empty">—</div>
        )}
        <div class="meta">
          <span>President (주공)</span>
          <b>{declared ? SEAT_NAMES[v.declarer] : v.high ? `${SEAT_NAMES[v.high.seat]}?` : 'Undecided'}</b>
        </div>
        <div class="meta">
          <span>Friend (프랜드)</span>
          <b>
            {v.phase === 'election' || v.phase === 'kitty' || v.phase === 'eliminate'
              ? '—'
              : v.friendKnown
                ? v.friend === null
                  ? 'None'
                  : SEAT_NAMES[v.friend]
                : friendText(v.friendCall, SEAT_NAMES)}
          </b>
        </div>
      </div>

      <RaceMeter v={v} trickNo={trickNo} />

      <div class="panel panel--money">
        <div class="label">Slush fund (비자금)</div>
        {m.money.map((amt, s) => (
          <div class={`money ${s === HUMAN ? 'money--me' : ''}`} key={s}>
            <span>{SEAT_NAMES[s]}</span>
            <b class={amt > 0 ? 'pos' : amt < 0 ? 'neg' : ''}>{amt > 0 ? `+${amt}` : amt}</b>
          </div>
        ))}
      </div>

      <div class="side-buttons">
        {quitting ? (
          <>
            <button type="button" class="btn btn--small btn--red" onClick={() => quitToTitle()}>
              Quit game
            </button>
            <button type="button" class="btn btn--small" onClick={() => setQuitting(false)}>
              Keep playing
            </button>
          </>
        ) : (
          <>
            <button type="button" class="btn btn--small btn--blue" onClick={() => (screen.value = 'howto')}>
              How to play
            </button>
            <button type="button" class="btn btn--small btn--orange" onClick={() => setQuitting(true)}>
              Menu
            </button>
          </>
        )}
      </div>
    </aside>
  );
}

type Side = 'ruling' | 'opp' | 'unknown';

/** Which side a seat is on, as far as you can tell right now. */
function sideOf(v: PlayerView, seat: Seat): Side {
  if (seat === v.declarer) return 'ruling';
  if (v.friendKnown) return seat === v.friend ? 'ruling' : 'opp';
  if (v.friendCall.kind === 'none') return 'opp';
  // You always know your own side: holding the friend card makes you the friend.
  if (seat === HUMAN && v.friendCall.kind === 'card') return v.hand.includes(v.friendCall.card) ? 'ruling' : 'opp';
  return 'unknown';
}

interface Race {
  goal: number;
  ruling: number;
  opp: number;
  unknown: number;
  left: number;
  rulingNeeds: number;
  oppNeeds: number;
  verdict: 'ruling' | 'opp' | null;
  leader: 'ruling' | 'opp' | null;
}

function raceOf(v: PlayerView): Race {
  const goal = Math.min(20, v.contract.count);
  let ruling = 0;
  let opp = 0;
  let unknown = 0;
  for (const t of v.tricks) {
    if (t.winner === null) continue;
    const pts = countPoints(t.plays.map((p) => p.card));
    const side = sideOf(v, t.winner);
    if (side === 'ruling') ruling += pts;
    else if (side === 'opp') opp += pts;
    else unknown += pts;
  }
  // Only the President can see what was buried; those points settle at the end.
  if (v.discards.length) {
    const buried = countPoints(v.discards);
    if (v.rules.discardToDefense) opp += buried;
    else ruling += buried;
  }
  // The opposition topples the government by taking more than 20 − promise.
  const oppGoal = 21 - goal;
  const verdict = ruling >= goal ? 'ruling' : opp >= oppGoal ? 'opp' : null;
  const rp = ruling / goal;
  const op = opp / oppGoal;
  return {
    goal,
    ruling,
    opp,
    unknown,
    left: 20 - ruling - opp - unknown,
    rulingNeeds: Math.max(0, goal - ruling),
    oppNeeds: Math.max(0, oppGoal - opp),
    verdict,
    leader: verdict ?? (rp === op ? null : rp > op ? 'ruling' : 'opp'),
  };
}

function RaceMeter({ v, trickNo }: { v: PlayerView; trickNo: number }) {
  const declared = v.declarer >= 0 && v.phase !== 'election' && v.phase !== 'eliminate';
  if (!declared) {
    return (
      <div class="panel race race--idle">
        <div class="label">The race · 20 point cards</div>
        <div class="race__idle">Starts once a President is elected.</div>
      </div>
    );
  }
  const r = raceOf(v);
  const cells = Array.from({ length: 20 }, (_, i) => {
    if (i < r.ruling) return 'gov';
    if (i >= 20 - r.opp) return 'opp';
    if (i >= 20 - r.opp - r.unknown) return 'unk';
    return 'empty';
  });
  const status =
    r.verdict === 'ruling'
      ? `Promise kept: the ruling party has ${r.ruling}.`
      : r.verdict === 'opp'
        ? `Toppled: the opposition has ${r.opp}.`
        : `${r.left} point${r.left === 1 ? '' : 's'} still in play${r.unknown ? ' · striped: side not known yet' : ''}`;
  return (
    <div class={`panel race ${r.verdict ? `race--won-${r.verdict}` : ''}`}>
      <div class="race__head">
        <span class="label">The race · 20 point cards</span>
        <span class="race__trick">{trickNo ? `Trick ${trickNo}/10` : 'Before play'}</span>
      </div>
      <div class="race__sides">
        <div class={`race__side race__side--gov ${r.leader === 'ruling' ? 'is-leading' : ''}`}>
          <span class="race__who">Ruling 여당</span>
          <b class="race__n">{r.ruling}</b>
          <span class="race__need">{r.rulingNeeds ? `needs ${r.rulingNeeds} more` : 'made it'}</span>
        </div>
        <div class={`race__side race__side--opp ${r.leader === 'opp' ? 'is-leading' : ''}`}>
          <span class="race__who">Opposition 야당</span>
          <b class="race__n">{r.opp}</b>
          <span class="race__need">{r.oppNeeds ? `needs ${r.oppNeeds} more` : 'toppled it'}</span>
        </div>
      </div>
      <div class="race__bar" role="img" aria-label={`Ruling ${r.ruling}, opposition ${r.opp}, promise ${r.goal} of 20`}>
        {cells.map((c, i) => (
          <i key={i} class={`race__cell race__cell--${c}`} />
        ))}
        <span class="race__goal" style={{ left: `${(r.goal / 20) * 100}%` }}>
          <em>{r.goal}</em>
        </span>
      </div>
      <div class="race__status">{status}</div>
    </div>
  );
}

// ---- seats ----------------------------------------------------------------

function roleOf(v: PlayerView, s: Seat): { tag: string; cls: string } | null {
  if (!v.active[s]) return { tag: 'Out', cls: 'role--out' };
  if (v.phase === 'election') return null;
  if (s === v.declarer) return { tag: 'President', cls: 'role--gov' };
  // Before the friend is called, nobody's side is settled yet.
  if (v.phase !== 'play' && v.phase !== 'over') return null;
  if (v.friendKnown && s === v.friend) return { tag: 'Friend', cls: 'role--gov' };
  if (v.friendKnown) return { tag: 'Opposition', cls: 'role--opp' };
  return null;
}

/** Who led the trick on the table (the held trick while it is being shown). */
function leaderOf(v: PlayerView): Seat | null {
  if (v.phase !== 'play') return null;
  const t = ui.value.heldTrick ?? v.tricks[v.tricks.length - 1];
  return t && t.plays.length ? t.leader : null;
}

function SeatBadge({ v, seat }: { v: PlayerView; seat: Seat }) {
  const p = seatPos(seat, v.seats, HUMAN);
  const u = ui.value;
  const bubble = u.bubbles[seat];
  const role = roleOf(v, seat);
  const turn = v.turn === seat && v.phase !== 'over';
  const bid = v.bids[seat];
  const held = u.kittyHeld?.seat === seat ? u.kittyHeld.count : 0;
  const backs = Math.min(v.handSizes[seat] - held, 13);
  return (
    <div class={`seat ${turn ? 'seat--turn' : ''} ${!v.active[seat] ? 'seat--out' : ''}`} style={{ left: `${p.x}px`, top: `${p.y}px` }}>
      <div class="seat__backs" aria-hidden="true">
        {Array.from({ length: backs }, (_, i) => (
          <span class="seat__back" key={i} style={{ transform: `translateX(${(i - (backs - 1) / 2) * 7}px) rotate(${(i - (backs - 1) / 2) * 3}deg)` }} />
        ))}
      </div>
      <div class="seat__plate">
        <div class="seat__name">
          {leaderOf(v) === seat ? <span class="lead-dot" title="Played first this trick" /> : null}
          {SEAT_NAMES[seat]}
          {seat === v.dealer ? <span class="dealer-chip" title="Dealer (first to campaign)">D</span> : null}
        </div>
        <div class="seat__row">
          {role ? <span class={`role ${role.cls}`}>{role.tag}</span> : null}
          {v.phase === 'election' && bid ? (
            <span class={`role ${bid === 'pass' ? 'role--out' : 'role--bid'}`}>{bid === 'pass' ? 'Out' : bidText(bid)}</span>
          ) : null}
        </div>
        {u.thinking === seat ? <div class="thinking" aria-label="thinking"><i /><i /><i /></div> : null}
      </div>
      {bubble ? (
        <div class={`bubble bubble--${bubble.tone}`} key={bubble.id}>
          {bubble.text}
        </div>
      ) : null}
    </div>
  );
}

function HumanBadge({ v }: { v: PlayerView }) {
  const u = ui.value;
  const bubble = u.bubbles[HUMAN];
  const role = roleOf(v, HUMAN);
  return (
    <div class={`me-badge ${v.turn === HUMAN && v.phase !== 'over' ? 'me-badge--turn' : ''}`}>
      {leaderOf(v) === HUMAN ? <span class="lead-dot" title="You played first this trick" /> : null}
      <span class="me-badge__name">You</span>
      {HUMAN === v.dealer ? <span class="dealer-chip">D</span> : null}
      {role ? <span class={`role ${role.cls}`}>{role.tag}</span> : null}
      {v.friendCall.kind === 'card' && v.hand.includes(v.friendCall.card) && !v.friendKnown ? (
        <span class="role role--secret" title="You hold the friend card; only you know">Secret friend</span>
      ) : null}
      {bubble ? (
        <div class={`bubble bubble--${bubble.tone} bubble--me`} key={bubble.id}>
          {bubble.text}
        </div>
      ) : null}
    </div>
  );
}

function TrickCenter({ v }: { v: PlayerView }) {
  const trick = ui.value.heldTrick ?? v.tricks[v.tricks.length - 1];
  const lead = trick?.plays[0];
  if (v.phase !== 'play' || !lead) {
    return <div class="felt" style={{ left: `${TABLE_CX}px`, top: `${TABLE_CY}px` }} />;
  }
  let note = '';
  if (lead.card === JOKER && trick.jokerSuit) note = `Joker calls ${SUIT_SYMBOL[trick.jokerSuit as Suit]}`;
  if (trick.jokerCall) note = 'Joker-call in force';
  return (
    <div class="felt" style={{ left: `${TABLE_CX}px`, top: `${TABLE_CY}px` }}>
      {note ? <div class="felt__note">{note}</div> : null}
    </div>
  );
}

// ---- cards ----------------------------------------------------------------

interface LayerProps {
  v: PlayerView;
  hover: Card | null;
  setHover: (c: Card | null) => void;
  discards: Card[];
  setDiscards: (c: Card[]) => void;
  openPrompt: (p: JokerPromptState) => void;
}

function CardLayer({ v, hover, setHover, discards, setDiscards, openPrompt }: LayerProps) {
  const u = ui.value;
  const trick = u.heldTrick ?? (v.phase === 'play' ? v.tricks[v.tricks.length - 1] : undefined);
  const trump = v.contract.suit;
  const hand = useMemo(() => sortHand(v.hand, v.phase === 'election' ? 0 : trump), [v.hand.join(','), trump, v.phase]);
  const myTurn = v.turn === HUMAN && !u.heldTrick && !u.result;
  const ctx = { rules: v.rules, trump, trickIndex: Math.max(0, v.tricks.length - 1) };
  const legal = v.phase === 'play' && myTurn && trick ? legalPlays(ctx, v.hand, trick) : null;
  const mighty = v.phase === 'election' ? mightyCard(v.rules, 0) : mightyCard(v.rules, trump);
  const jc = jokerCallCard(v.rules, v.phase === 'election' ? 0 : trump);
  const kittyMode = v.phase === 'kitty' && myTurn;
  const heldOut = u.kittyHeld?.cards ?? [];
  const inHand = heldOut.length ? hand.filter((c) => !heldOut.includes(c)) : hand;
  const shown = u.dealing ? inHand.slice(0, u.dealing) : inHand;
  const flyIn = u.kittyFx?.mode === 'take';

  const badgeFor = (c: Card) => (c === mighty ? 'MIGHTY' : c === jc ? 'J-CALL' : c === JOKER ? null : null);

  const onCard = (c: Card) => {
    if (kittyMode) {
      sfx.select();
      if (discards.includes(c)) setDiscards(discards.filter((x) => x !== c));
      else if (discards.length < 3) setDiscards([...discards, c]);
      return;
    }
    if (!legal) return;
    const why = legal.get(c);
    if (why) {
      sfx.error();
      return;
    }
    const leading = trick!.plays.length === 0;
    if (leading && c === JOKER) return openPrompt({ kind: 'jokerSuit', card: c, trump });
    if (leading && c === jc) return openPrompt({ kind: 'jokerCall', card: c, trump });
    void act({ type: 'play', seat: HUMAN, card: c });
  };

  const sprites: preact.JSX.Element[] = [];
  const groupOf: number[] = [];
  shown.forEach((c, i) => {
    const prev = shown[i - 1];
    groupOf.push(i === 0 ? 0 : groupOf[i - 1] + (suitOf(c) !== suitOf(prev) ? 1 : 0));
  });
  const groups = (groupOf[groupOf.length - 1] ?? 0) + 1;
  shown.forEach((c, i) => {
    const slot = handSlot(i, shown.length, groupOf[i], groups);
    const selected = discards.includes(c);
    const at: Placement = { ...slot, scale: HAND_SCALE, z: 100 + i };
    const why = legal?.get(c);
    sprites.push(
      <CardSprite
        key={c}
        card={c}
        at={at}
        from={u.dealing || (flyIn && u.fresh.includes(c)) ? { ...KITTY_POS, scale: 1.2, rot: 0 } : undefined}
        lift={selected ? -38 : hover === c ? -18 : 0}
        className={`${selected ? 'card--selected' : ''} ${u.fresh.includes(c) ? 'card--fresh' : ''} ${flyIn && u.fresh.includes(c) ? 'card--flip' : ''} ${why === null ? 'card--legal' : ''}`}
        badge={badgeFor(c)}
        disabled={!!why}
        label={`${cardName(v.rules, trump, c)}${why ? ` (${REASON_TEXT[why]})` : ''}`}
        onClick={kittyMode || legal ? () => onCard(c) : undefined}
        onHover={(on) => {
          if (on) sfx.hover();
          setHover(on ? c : hover === c ? null : hover);
        }}
      />,
    );
  });

  const piles = pilesOf(v);
  if (trick) {
    const collecting = u.collectTo !== null && u.heldTrick ? u.collectTo : null;
    let k = collecting !== null ? piles[collecting].length : 0;
    trick.plays.forEach((p, i) => {
      const slot = trickSlot(p.seat, v.seats, HUMAN);
      let at: Placement = { ...slot, scale: TRICK_SCALE, rot: ((p.card * 37) % 11) - 5, z: 50 + i };
      let down = false;
      if (collecting !== null) {
        if (isPoint(p.card)) {
          at = { ...pileSlot(collecting, v.seats, k, p.card, HUMAN), scale: PILE_SCALE, z: 30 + k };
          k++;
          down = true;
        } else {
          at = { ...seatPos(collecting, v.seats, HUMAN), scale: 0.5, rot: 0, z: 50 + i, opacity: 0 };
        }
      }
      const from = p.seat === HUMAN ? undefined : { ...seatPos(p.seat, v.seats, HUMAN), scale: 0.8, rot: 0 };
      sprites.push(
        <CardSprite
          key={p.card}
          card={p.card}
          at={at}
          from={from}
          faceDown={down}
          className={collecting !== null ? 'card--collect' : 'card--played'}
          lead={i === 0 && collecting === null}
          badge={badgeFor(p.card)}
          label={`${SEAT_NAMES[p.seat]} played ${cardName(v.rules, trump, p.card)}`}
          onHover={(on) => setHover(on ? p.card : null)}
        />,
      );
    });
  }
  // Each seat's won point cards, face down: the pile is the score counter.
  piles.forEach((cards, seat) =>
    cards.forEach((c, k) => {
      sprites.push(
        <CardSprite
          key={c}
          card={c}
          faceDown
          at={{ ...pileSlot(seat, v.seats, k, c, HUMAN), scale: PILE_SCALE, z: 30 + k }}
          className="card--pile"
          label={k === 0 ? `${SEAT_NAMES[seat]} has won ${cards.length} point card${cards.length === 1 ? '' : 's'}` : undefined}
        />,
      );
    }),
  );
  sprites.push(...kittySprites(v));
  return (
    <div class="card-layer">
      {sprites}
      {piles.map((cards, seat) => (cards.length ? <PileCount key={`count-${seat}`} v={v} seat={seat} n={cards.length} /> : null))}
    </div>
  );
}

const PILE_SCALE = 0.7;

/** Point cards each seat has won so far, excluding a trick still being shown on the table. */
function pilesOf(v: PlayerView): Card[][] {
  const held = ui.value.heldTrick;
  const piles: Card[][] = Array.from({ length: v.seats }, () => []);
  if (v.phase !== 'play' && v.phase !== 'over') return piles;
  for (const t of v.tricks) {
    if (t.winner === null) continue;
    if (held && t.plays.length && t.plays[0].card === held.plays[0]?.card) continue;
    for (const p of t.plays) if (isPoint(p.card)) piles[t.winner].push(p.card);
  }
  return piles;
}

function PileCount({ v, seat, n }: { v: PlayerView; seat: Seat; n: number }) {
  const at = pilePos(seat, v.seats, HUMAN);
  const side = sideOf(v, seat);
  return (
    <div
      class={`pile-count pile-count--${side}`}
      style={{ left: `${at.x + 14}px`, top: `${at.y - 34 - Math.min(n, 14) * 1.5}px` }}
      key={`${seat}-${n}`}
      aria-hidden="true"
    >
      {n}
    </div>
  );
}

const KITTY_POS = { x: TABLE_CX, y: TABLE_CY };

/** The face-down kitty on the table, its flight to the President, and the discards sinking away. */
function kittySprites(v: PlayerView): preact.JSX.Element[] {
  const u = ui.value;
  const out: preact.JSX.Element[] = [];
  const size = dealShape(v.rules).kitty;
  const fx = u.kittyFx;
  const onTable = v.phase === 'election' || v.phase === 'eliminate' || !!u.kittyHeld;
  const seatAt = (seat: Seat) => (seat === HUMAN ? { x: TABLE_CX, y: 640 } : seatPos(seat, v.seats, HUMAN));
  if (onTable || fx?.mode === 'take') {
    for (let i = 0; i < size; i++) {
      const pile = { x: KITTY_POS.x + (i - (size - 1) / 2) * 10, y: KITTY_POS.y - i * 2, scale: 1.1, rot: (i - 1) * 6, z: 20 + i };
      const at = fx?.mode === 'take' ? { ...seatAt(fx.seat), scale: 0.6, rot: 0, z: 400 + i, opacity: 0 } : pile;
      out.push(
        <CardSprite key={`kitty-${i}`} card="back" at={at} className="card--kitty" label={i === 0 ? `Kitty: ${size} cards face down` : undefined} />,
      );
    }
  }
  if (fx?.mode === 'bury') {
    for (let i = 0; i < fx.count; i++) {
      out.push(
        <CardSprite
          key={`bury-${i}`}
          card="back"
          at={{ x: KITTY_POS.x + (i - 1) * 8, y: KITTY_POS.y, scale: 0.5, rot: (i - 1) * 8, z: 15 + i, opacity: 0 }}
          from={{ ...seatAt(fx.seat), scale: 1, rot: 0 }}
          className="card--kitty"
        />,
      );
    }
  }
  return out;
}

function Tooltip({ v, card }: { v: PlayerView; card: Card }) {
  const trump = v.phase === 'election' ? 0 : v.contract.suit;
  const trick = v.tricks[v.tricks.length - 1];
  const legal =
    v.phase === 'play' && v.turn === HUMAN && trick && v.hand.includes(card)
      ? legalPlays({ rules: v.rules, trump, trickIndex: Math.max(0, v.tricks.length - 1) }, v.hand, trick).get(card)
      : undefined;
  return (
    <div class="tooltip" role="tooltip">
      <div class="tooltip__name">{cardName(v.rules, trump as Suit, card)}</div>
      <div class="tooltip__line">{cardsAbove(v.rules, trump as Suit, card)}</div>
      {legal ? <div class="tooltip__warn">{REASON_TEXT[legal]}</div> : null}
    </div>
  );
}
