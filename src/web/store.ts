import { signal } from '@preact/signals';
import { type DecideOptions, decide } from '../ai';
import {
  type Action,
  type Card,
  type GameEvent,
  type HandResult,
  type MatchState,
  type PlayerView,
  type Seat,
  type Trick,
  IllegalAction,
  JOKER,
  actionError,
  advanceMatch,
  apply,
  decodeRules,
  jokerCallCard,
  mightyCard,
  newMatch,
  randomSeed,
  viewFor,
} from '../engine';
import { setSoundEnabled, sfx } from './audio';
import { type Settings, type Stats, loadSettings, loadStats, saveSettings, saveStats } from './persist';
import { JOKER_SUIT_CALL, SEAT_NAMES, bidText } from './terms';

export const HUMAN: Seat = 0;

export type Screen = 'title' | 'game' | 'rules' | 'howto' | 'stats';

export interface Bubble {
  text: string;
  tone: 'bid' | 'pass' | 'call' | 'info';
  id: number;
}

export interface Banner {
  title: string;
  sub?: string;
  tone: 'gold' | 'red' | 'blue';
  id: number;
}

export interface UiState {
  bubbles: Record<number, Bubble | undefined>;
  banner: Banner | null;
  /** A finished trick held on the table for a moment before it is collected. */
  heldTrick: Trick | null;
  collectTo: Seat | null;
  shake: number;
  toast: string | null;
  thinking: Seat | null;
  result: HandResult | null;
  /** Cards that just arrived from the kitty (highlighted for the declarer). */
  fresh: Card[];
  /** The kitty stays on the table (and out of the President's hand) until its fly-in starts. */
  kittyHeld: { seat: Seat; count: number; cards: Card[] } | null;
  /** Kitty movement: taken from the table to a seat, or discards sinking back into it. */
  kittyFx: { mode: 'take' | 'bury'; seat: Seat; count: number; id: number } | null;
  dealing: number;
}

export const screen = signal<Screen>('title');
export const settings = signal<Settings>(loadSettings());
export const stats = signal<Stats>(loadStats());
export const match = signal<MatchState | null>(null);
export const ui = signal<UiState>(emptyUi());
export const bossKey = signal(false);

setSoundEnabled(settings.value.sound);

function emptyUi(): UiState {
  return {
    bubbles: {},
    banner: null,
    heldTrick: null,
    collectTo: null,
    shake: 0,
    toast: null,
    thinking: null,
    result: null,
    fresh: [],
    kittyHeld: null,
    kittyFx: null,
    dealing: 0,
  };
}

const patchUi = (p: Partial<UiState>) => (ui.value = { ...ui.value, ...p });

export function updateSettings(p: Partial<Settings>) {
  settings.value = { ...settings.value, ...p };
  saveSettings(settings.value);
  setSoundEnabled(settings.value.sound);
}

export const humanView = (): PlayerView | null => (match.value ? viewFor(match.value.hand, HUMAN) : null);

// ---- pacing ---------------------------------------------------------------

const SPEED = {
  slow: { think: 900, trick: 1500, banner: 1800 },
  normal: { think: 520, trick: 1000, banner: 1300 },
  fast: { think: 220, trick: 550, banner: 800 },
};
const pace = () => SPEED[settings.value.speed];
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// ---- AI worker ------------------------------------------------------------

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, (a: Action | Error) => void>();

function getWorker(): Worker | null {
  if (worker) return worker;
  try {
    worker = new Worker(new URL('./aiWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ id: number; action?: Action; error?: string }>) => {
      const done = pending.get(e.data.id);
      pending.delete(e.data.id);
      done?.(e.data.action ?? new Error(e.data.error));
    };
  } catch {
    worker = null;
  }
  return worker;
}

function aiDecide(view: PlayerView, opts: DecideOptions): Promise<Action> {
  const w = getWorker();
  if (!w) return Promise.resolve(decide(view, opts));
  return new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, (a) => (a instanceof Error ? reject(a) : resolve(a)));
    w.postMessage({ id, view, opts });
  });
}

// ---- game flow ------------------------------------------------------------

let session = 0; // bumps when a game is abandoned so stale loops stop

export function startGame() {
  const rules = decodeRules(settings.value.rulesCode);
  session++;
  const first = Math.floor(Math.random() * rules.players);
  match.value = newMatch(rules, randomSeed(), first);
  ui.value = emptyUi();
  stats.value = { ...stats.value, timeline: [] };
  screen.value = 'game';
  void dealIn().then(() => pump());
}

export function quitToTitle() {
  session++;
  match.value = null;
  ui.value = emptyUi();
  screen.value = 'title';
}

async function dealIn() {
  const n = match.value!.hand.hands[HUMAN].length;
  for (let i = 1; i <= n; i++) {
    patchUi({ dealing: i });
    sfx.deal(0);
    await sleep(settings.value.reducedMotion ? 0 : 45);
  }
  patchUi({ dealing: 0 });
}

function bubble(seat: Seat, text: string, tone: Bubble['tone']) {
  const id = Math.random();
  patchUi({ bubbles: { ...ui.value.bubbles, [seat]: { text, tone, id } } });
  setTimeout(() => {
    if (ui.value.bubbles[seat]?.id === id) patchUi({ bubbles: { ...ui.value.bubbles, [seat]: undefined } });
  }, pace().banner + 600);
}

async function banner(title: string, sub: string | undefined, tone: Banner['tone']) {
  const id = Math.random();
  patchUi({ banner: { title, sub, tone, id } });
  await sleep(pace().banner);
  if (ui.value.banner?.id === id) patchUi({ banner: null });
}

function shake(strength: number) {
  if (!settings.value.reducedMotion) patchUi({ shake: strength });
  setTimeout(() => patchUi({ shake: 0 }), 260);
}

const nameOf = (s: Seat | null) => (s === null ? 'Nobody' : SEAT_NAMES[s]);

/** Applies an action and turns its events into presentation. Returns the trick-hold promise. */
async function dispatch(a: Action): Promise<void> {
  const m = match.value!;
  const before = m.hand;
  const { state, events } = apply(before, a);
  const take = events.find((e) => e.type === 'kittyTaken');
  if (take && take.type === 'kittyTaken') {
    patchUi({ kittyHeld: { seat: take.seat, count: take.count, cards: take.seat === HUMAN ? [...before.kitty] : [] } });
  }
  match.value = { ...m, hand: state };
  await present(events, before);
}

let presenting = false;

async function present(events: GameEvent[], before: MatchState['hand']) {
  presenting = true;
  try {
    await presentEvents(events, before);
  } finally {
    presenting = false;
  }
}

async function presentEvents(events: GameEvent[], before: MatchState['hand']) {
  const after = match.value!.hand;
  for (const e of events) {
    switch (e.type) {
      case 'bid':
        sfx.bid();
        bubble(e.seat, `Promise ${bidText(e.bid)}`, 'bid');
        break;
      case 'pass':
        sfx.pass();
        bubble(e.seat, 'Withdraws (출마 포기)', 'pass');
        break;
      case 'elected':
        sfx.elected();
        await banner(`${nameOf(e.seat)} elected!`, `당선 · promise ${bidText(e.bid)}`, 'gold');
        break;
      case 'redeal':
        await banner(e.reason.kind === 'dealMiss' ? 'Deal miss! (딜 미스)' : 'Everyone withdrew', 'Redealing…', 'red');
        break;
      case 'eliminated':
        await banner(`${nameOf(e.seat)} is out`, 'Eliminated from this hand (탈락)', 'red');
        break;
      case 'kittyTaken': {
        const motion = !settings.value.reducedMotion;
        bubble(e.seat, `Takes the kitty (${e.count})`, 'info');
        patchUi({
          kittyFx: { mode: 'take', seat: e.seat, count: e.count, id: Math.random() },
          fresh: e.seat === HUMAN ? before.kitty : [],
          kittyHeld: null,
        });
        sfx.deal(0);
        sfx.deal(1);
        sfx.deal(2);
        await sleep(motion ? 900 : 0);
        patchUi({ kittyFx: null });
        break;
      }
      case 'discarded': {
        patchUi({ kittyFx: { mode: 'bury', seat: e.seat, count: e.count, id: Math.random() } });
        sfx.deal(0);
        sfx.deal(1);
        sfx.deal(2);
        await sleep(settings.value.reducedMotion ? 0 : 700);
        patchUi({ kittyFx: null });
        break;
      }
      case 'contractChanged':
        bubble(after.declarer, `New promise ${bidText(e.to)}`, 'bid');
        break;
      case 'friendCalled':
        patchUi({ fresh: [] });
        break;
      case 'played': {
        sfx.card();
        const trump = after.contract.suit;
        if (e.card === mightyCard(after.rules, trump)) {
          sfx.mighty();
          shake(10);
          bubble(e.seat, 'MIGHTY!', 'call');
        } else if (e.card === JOKER) {
          sfx.joker();
          shake(6);
          bubble(e.seat, e.jokerSuit ? JOKER_SUIT_CALL[e.jokerSuit] : 'Joker!', 'call');
        } else if (e.jokerCall && e.card === jokerCallCard(after.rules, trump)) {
          sfx.joker();
          shake(5);
          bubble(e.seat, 'Joker-call! (조커 콜)', 'call');
        }
        break;
      }
      case 'trickWon': {
        const done = after.tricks[e.trick];
        patchUi({ heldTrick: done });
        await sleep(pace().trick);
        sfx.trick();
        // Point cards fly to the winner's pile and turn face down; the rest fade away.
        patchUi({ collectTo: e.seat });
        await sleep(settings.value.reducedMotion ? 0 : 700);
        patchUi({ heldTrick: null, collectTo: null });
        break;
      }
      case 'friendRevealed':
        if (after.friendCall.kind !== 'none' && after.friendCall.kind !== 'player') {
          await banner(e.seat === null ? 'No friend after all' : `${nameOf(e.seat)} is the friend!`, '프랜드가 밝혀졌습니다', 'blue');
        }
        break;
      case 'handOver':
        recordStats(e.result);
        patchUi({ result: e.result });
        if ((e.result.delta[HUMAN] ?? 0) >= 0) sfx.win();
        else sfx.lose();
        break;
    }
  }
}

function recordStats(r: HandResult) {
  const s = { ...stats.value };
  const role = r.declarer === HUMAN ? 'declarer' : r.friend === HUMAN ? 'friend' : 'defense';
  const teamWon = role === 'defense' ? !r.won : r.won;
  s[role] = { w: s[role].w + (teamWon ? 1 : 0), l: s[role].l + (teamWon ? 0 : 1) };
  s.hands += 1;
  s.money += r.delta[HUMAN];
  const current = (s.timeline[s.timeline.length - 1] ?? 0) + r.delta[HUMAN];
  s.timeline = [...s.timeline, current];
  s.best = Math.max(s.best, current);
  stats.value = s;
  saveStats(s);
}

/** Runs AI turns until it is the human's move or the hand ends. */
async function pump() {
  const my = session;
  for (;;) {
    if (my !== session || !match.value) return;
    const h = match.value.hand;
    if (h.phase === 'over') {
      if (h.result && h.result.kind !== 'played') {
        await sleep(300);
        if (my !== session) return;
        nextHand();
      }
      return; // a played hand waits on the result screen
    }
    if (h.turn === HUMAN) return;
    patchUi({ thinking: h.turn });
    const exclude: Card[] = [];
    const started = Date.now();
    let action: Action | null = null;
    for (let tries = 0; tries < 60 && !action; tries++) {
      const level = settings.value.aiLevels[h.turn] ?? 'normal';
      const a = await aiDecide(viewFor(h, h.turn), { level, seed: randomSeed(), excludeEliminate: exclude, budgetMs: 150 });
      if (my !== session) return;
      const err = actionError(h, a);
      if (!err) action = a;
      else if (a.type === 'eliminate') exclude.push(a.card);
      else throw new Error(`AI produced an illegal action: ${err}`);
    }
    const wait = pace().think - (Date.now() - started);
    if (wait > 0) await sleep(wait);
    if (my !== session) return;
    patchUi({ thinking: null });
    await dispatch(action!);
  }
}

/** Human input. Returns an error message for the UI, or null. */
export async function act(a: Action): Promise<string | null> {
  const m = match.value;
  if (!m || m.hand.turn !== HUMAN || ui.value.heldTrick || presenting) return 'Wait for your turn.';
  const err = actionError(m.hand, a);
  if (err) {
    sfx.error();
    toast(err);
    return err;
  }
  try {
    await dispatch(a);
  } catch (e) {
    if (e instanceof IllegalAction) return e.message;
    throw e;
  }
  void pump();
  return null;
}

export function toast(text: string) {
  patchUi({ toast: text });
  setTimeout(() => {
    if (ui.value.toast === text) patchUi({ toast: null });
  }, 2600);
}

export function nextHand() {
  const m = match.value;
  if (!m) return;
  match.value = advanceMatch(m);
  patchUi({ result: null, fresh: [], bubbles: {}, heldTrick: null, kittyFx: null, kittyHeld: null });
  void dealIn().then(() => pump());
}
