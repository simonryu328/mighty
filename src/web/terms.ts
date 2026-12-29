import {
  type Bid,
  type Card,
  type FriendCall,
  type RuleConfig,
  type Suit,
  JOKER,
  SUIT_SYMBOL,
  cardLabel,
  jokerCallCard,
  mightyCard,
  powerOf,
  rankOf,
  suitOf,
} from '../engine';

// The original frames Mighty as a presidential election: the declarer (주공) is elected on a
// campaign promise (공약), governs with a friend as the ruling party (여당) against the
// opposition (야당), and money is a slush fund (비자금). We keep that, in English.

export const SEAT_NAMES = ['You', 'Xiao', 'Ghost', 'BSW', 'Mina', 'Jun'];

export function electionTitle(n: number): string {
  if (n <= 1) return 'Inaugural Election';
  const suffix = n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th';
  return `${n}${suffix} Election`;
}

export const suitText = (s: Suit): string => (s === 0 ? 'No-trump' : SUIT_SYMBOL[s]);
export const bidText = (b: Bid): string => `${suitText(b.suit)} ${b.count}`;

/** Card name with its Mighty role for the current trump (used by tooltips and banners). */
export function cardName(r: RuleConfig, trump: Suit, c: Card): string {
  if (c === JOKER) return 'Joker (조커)';
  if (c === mightyCard(r, trump)) return `Mighty (마이티) · ${cardLabel(c)}`;
  if (c === jokerCallCard(r, trump)) return `Joker-call (조커콜) · ${cardLabel(c)}`;
  if (trump !== 0 && suitOf(c) === trump) {
    if (rankOf(c) === 1) return `Trump ace (기아) · ${cardLabel(c)}`;
    if (rankOf(c) === 13) return `Trump king (기카) · ${cardLabel(c)}`;
  }
  return cardLabel(c);
}

/** "Cards above it" line from the original's card tooltip. */
export function cardsAbove(r: RuleConfig, trump: Suit, c: Card): string {
  if (c === mightyCard(r, trump)) return 'Beats everything (subject to first/last-trick rules).';
  if (c === JOKER) return 'Beats everything but Mighty. Loses its power to a Joker-call.';
  const higher: string[] = [];
  for (let x = 1; x <= 52; x++) {
    if (suitOf(x) === suitOf(c) && powerOf(x) > powerOf(c) && x !== mightyCard(r, trump)) higher.push(cardLabel(x));
  }
  const extra = ['Mighty', 'Joker'];
  if (trump !== 0 && suitOf(c) !== trump) extra.push(`any ${SUIT_SYMBOL[trump]} trump`);
  return higher.length ? `Beaten by ${higher.join(' ')} · ${extra.join(', ')}` : `Top of its suit · beaten by ${extra.join(', ')}`;
}

export function friendText(call: FriendCall, names: string[]): string {
  switch (call.kind) {
    case 'none':
      return 'No friend (노 프랜드)';
    case 'firstTrick':
      return 'First-trick friend (초구)';
    case 'player':
      return `${names[call.seat]} (player)`;
    case 'card':
      return `${cardLabel(call.card)} friend`;
  }
}

export const JOKER_SUIT_CALL: Record<Suit, string> = {
  0: 'Joker!',
  1: 'Spades come! (삽컴)',
  2: 'Diamonds come! (다리컴)',
  3: 'Hearts come! (트컴)',
  4: 'Clubs come! (끌컴)',
};
