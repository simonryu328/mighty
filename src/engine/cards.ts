// Card encoding is taken verbatim from Mighty Network 3.2 (see docs/mighty-spec.md §1):
//   0 = none, 1..52 = (suit-1)*13 + rank, 53 = Joker.
//   suit 1 ♠, 2 ◆, 3 ♥, 4 ♣ (0 = none / no-trump); rank 1 = A, 2..10, 11 J, 12 Q, 13 K.

export type Card = number;
export type Suit = 0 | 1 | 2 | 3 | 4;

export const JOKER: Card = 53;
export const NO_TRUMP: Suit = 0;
export const SUITS: readonly Suit[] = [1, 2, 3, 4];

export const isJoker = (c: Card): boolean => c === JOKER;

export function suitOf(c: Card): Suit {
  if (c <= 0 || c >= JOKER) return 0;
  return (Math.floor((c - 1) / 13) + 1) as Suit;
}

export function rankOf(c: Card): number {
  if (c <= 0 || c >= JOKER) return 0;
  return ((c - 1) % 13) + 1;
}

export const makeCard = (suit: Suit, rank: number): Card => (suit - 1) * 13 + rank;

/** Trick-taking power within a suit: 2 → 1 … K → 12, A → 13 (binary: (rank+11)%13+1). */
export const powerOf = (c: Card): number => ((rankOf(c) + 11) % 13) + 1;

/** Point cards are 10, J, Q, K, A: twenty in every deck variant. */
export function isPoint(c: Card): boolean {
  const r = rankOf(c);
  return r === 1 || r >= 10;
}

export const countPoints = (cards: readonly Card[]): number => cards.filter(isPoint).length;

export const SUIT_SYMBOL: Record<Suit, string> = { 0: 'NT', 1: '♠', 2: '♦', 3: '♥', 4: '♣' };
export const SUIT_NAME: Record<Suit, string> = { 0: 'No-trump', 1: 'Spades', 2: 'Diamonds', 3: 'Hearts', 4: 'Clubs' };
export const RANK_LABEL = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

export function cardLabel(c: Card): string {
  if (c === JOKER) return 'Joker';
  if (c <= 0) return '?';
  return `${RANK_LABEL[rankOf(c)]}${SUIT_SYMBOL[suitOf(c)]}`;
}

/** Parses labels like "A♠", "10♥", "Joker" (handy in tests). */
export function parseCard(label: string): Card {
  if (/^joker$/i.test(label)) return JOKER;
  const m = /^(A|K|Q|J|10|[2-9])([♠♦♥♣SDHC])$/i.exec(label.trim());
  if (!m) throw new Error(`Bad card label: ${label}`);
  const rank = RANK_LABEL.indexOf(m[1].toUpperCase());
  const suit = ({ '♠': 1, S: 1, '♦': 2, D: 2, '♥': 3, H: 3, '♣': 4, C: 4 } as Record<string, Suit>)[m[2].toUpperCase()];
  return makeCard(suit, rank);
}

export const cards = (labels: string): Card[] => labels.split(/\s+/).filter(Boolean).map(parseCard);

export const isRedSuit = (s: Suit): boolean => s === 2 || s === 3;

/**
 * Display order of suits: trump first, then the rest alternating black/red so two
 * red (or two black) suits never sit side by side. With no trump: ♠ ♥ ♣ ♦.
 */
export function suitDisplayOrder(trump: Suit = 0): Suit[] {
  const blacks: Suit[] = [1, 4].filter((s) => s !== trump) as Suit[];
  const reds: Suit[] = [3, 2].filter((s) => s !== trump) as Suit[];
  const order: Suit[] = trump ? [trump] : [];
  let red = trump ? !isRedSuit(trump) : false;
  while (blacks.length || reds.length) {
    const from = red ? (reds.length ? reds : blacks) : blacks.length ? blacks : reds;
    order.push(from.shift()!);
    red = !isRedSuit(order[order.length - 1]);
  }
  return order;
}

function permutations<T>(xs: T[]): T[][] {
  if (xs.length <= 1) return [xs];
  return xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p]));
}

/**
 * Suit order for the suits actually present: trump first, then the arrangement with the
 * fewest same-colour neighbours (ties keep the default ♠ ♥ ♣ ♦ feel).
 */
export function handSuitOrder(hand: readonly Card[], trump: Suit = 0): Suit[] {
  const present = new Set<Suit>(hand.map(suitOf).filter((s) => s !== 0));
  const base = suitDisplayOrder(trump);
  const lead: Suit[] = trump && present.has(trump) ? [trump] : [];
  const rest = base.filter((s) => present.has(s) && !lead.includes(s));
  const clashes = (o: Suit[]) => o.slice(1).filter((s, i) => isRedSuit(s) === isRedSuit(o[i])).length;
  let best = [...lead, ...rest];
  for (const p of permutations(rest)) {
    const cand = [...lead, ...p];
    if (clashes(cand) < clashes(best)) best = cand;
  }
  return best;
}

/** Sort for display: Joker first, then suits in hand order, each high to low. */
export function sortHand(hand: readonly Card[], trump: Suit = 0): Card[] {
  const order = handSuitOrder(hand, trump);
  const key = (s: Suit) => order.indexOf(s);
  return [...hand].sort((a, b) => {
    if (a === JOKER) return -1;
    if (b === JOKER) return 1;
    const ds = key(suitOf(a)) - key(suitOf(b));
    return ds !== 0 ? ds : powerOf(b) - powerOf(a);
  });
}
