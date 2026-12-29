import type { Seat } from '../engine';

// Fixed 1280×720 design stage, scaled to fit the window (letterboxed), like a console game.
export const STAGE_W = 1280;
export const STAGE_H = 720;
export const SIDEBAR_W = 300;

export const TABLE_CX = SIDEBAR_W + (STAGE_W - SIDEBAR_W) / 2;
export const TABLE_CY = 290;

/** Card sprite is 40×56 logical pixels. */
export const CARD_W = 40;
export const CARD_H = 56;
export const HAND_SCALE = 2;
export const TRICK_SCALE = 1.6;

export interface Pt {
  x: number;
  y: number;
}

/** Position of a seat around the table; you (seat 0) sit at the bottom. */
export function seatPos(seat: Seat, seats: number, me: Seat = 0): Pt {
  const r = (seat - me + seats) % seats;
  if (r === 0) return { x: TABLE_CX, y: 640 };
  const theta = ((90 + (r * 360) / seats) * Math.PI) / 180;
  const x = TABLE_CX + 410 * Math.cos(theta);
  const y = TABLE_CY + 230 * Math.sin(theta);
  return { x: Math.min(STAGE_W - 95, Math.max(SIDEBAR_W + 95, x)), y: Math.max(80, Math.min(430, y)) };
}

/** Where a seat's card lands in the trick. */
export function trickSlot(seat: Seat, seats: number, me: Seat = 0): Pt {
  const r = (seat - me + seats) % seats;
  if (r === 0) return { x: TABLE_CX, y: TABLE_CY + 95 };
  const p = seatPos(seat, seats, me);
  return { x: TABLE_CX + (p.x - TABLE_CX) * 0.34, y: TABLE_CY + (p.y - TABLE_CY) * 0.42 };
}

/** Where a seat's won point cards pile up, face down: beside the seat, toward the table. */
export function pilePos(seat: Seat, seats: number, me: Seat = 0): Pt {
  if ((seat - me + seats) % seats === 0) return { x: SIDEBAR_W + 62, y: 512 };
  const p = seatPos(seat, seats, me);
  const side = p.x <= TABLE_CX ? 1 : -1;
  return { x: p.x + side * 112, y: p.y + 14 };
}

/** Placement of the k-th card in a pile: a slightly messy stack that grows upward. */
export function pileSlot(seat: Seat, seats: number, k: number, card: number, me: Seat = 0): Pt & { rot: number } {
  const base = pilePos(seat, seats, me);
  return { x: base.x + ((card * 7) % 5) - 2, y: base.y - Math.min(k, 14) * 1.5, rot: ((card * 53) % 13) - 6 };
}

/** Extra space between suit groups in your hand, so neighbouring suits read apart. */
export const SUIT_GAP = 14;

/** Fan positions for your hand. `group`/`groups` add a small gap between suits. */
export function handSlot(i: number, n: number, group = 0, groups = 1): Pt & { rot: number } {
  const spacing = Math.min(66, (760 - (groups - 1) * SUIT_GAP) / Math.max(1, n));
  const mid = (n - 1) / 2;
  const off = i - mid;
  return {
    x: TABLE_CX + off * spacing + (group - (groups - 1) / 2) * SUIT_GAP,
    y: 648 + Math.abs(off) * Math.abs(off) * 1.4,
    rot: off * 1.6,
  };
}
