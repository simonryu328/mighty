import { type Card, JOKER, rankOf, suitOf } from '../engine';

// Procedural pixel-art cards. Each face is drawn once on a tiny canvas (W×H logical
// pixels) and shown scaled up with `image-rendering: pixelated`. All art is original.

export const W = 40;
export const H = 56;

const PAL = {
  paper: '#f4ecdc',
  paperShade: '#e2d6bf',
  ink: '#2a2230',
  red: '#d8433b',
  redDark: '#9c2b2a',
  black: '#2a2230',
  gold: '#f0b443',
  goldDark: '#b5772a',
  back: '#2f5bd3',
  backDark: '#1d3a91',
  backLight: '#6b8ff0',
};

// 6×9 bold rank glyphs (2-pixel strokes so 2/3/5/6/8 stay distinct at small sizes).
const GLYPH: Record<string, string[]> = {
  A: ['..##..', '.####.', '##..##', '##..##', '##..##', '######', '##..##', '##..##', '##..##'],
  '2': ['.####.', '##..##', '....##', '...##.', '..##..', '.##...', '##....', '##....', '######'],
  '3': ['.####.', '##..##', '....##', '..###.', '....##', '....##', '....##', '##..##', '.####.'],
  '4': ['...##.', '..###.', '.####.', '##.##.', '##.##.', '######', '...##.', '...##.', '...##.'],
  '5': ['######', '##....', '##....', '#####.', '....##', '....##', '....##', '##..##', '.####.'],
  '6': ['.####.', '##....', '##....', '#####.', '##..##', '##..##', '##..##', '##..##', '.####.'],
  '7': ['######', '....##', '....##', '...##.', '...##.', '..##..', '..##..', '..##..', '..##..'],
  '8': ['.####.', '##..##', '##..##', '.####.', '##..##', '##..##', '##..##', '##..##', '.####.'],
  '9': ['.####.', '##..##', '##..##', '##..##', '.#####', '....##', '....##', '....##', '.####.'],
  '1': ['.##', '###', '.##', '.##', '.##', '.##', '.##', '.##', '###'],
  '0': ['.####.', '##..##', '##..##', '##..##', '##..##', '##..##', '##..##', '##..##', '.####.'],
  J: ['..####', '....##', '....##', '....##', '....##', '....##', '##..##', '##..##', '.####.'],
  Q: ['.####.', '##..##', '##..##', '##..##', '##..##', '##..##', '##.###', '.####.', '....##'],
  K: ['##..##', '##..##', '##.##.', '####..', '###...', '####..', '##.##.', '##..##', '##..##'],
};
const GLYPH_H = 9;

// 7×7 suit pips.
const PIP: Record<number, string[]> = {
  1: ['...#...', '..###..', '.#####.', '#######', '#######', '.#.#.#.', '...#...'],
  2: ['...#...', '..###..', '.#####.', '#######', '.#####.', '..###..', '...#...'],
  3: ['.##.##.', '#######', '#######', '#######', '.#####.', '..###..', '...#...'],
  4: ['..###..', '..###..', '##.#.##', '#######', '##.#.##', '...#...', '..###..'],
};

// 16×16 jester for the Joker.
const JESTER = [
  '..##........##..',
  '.#gg#......#gg#.',
  '.#ggg#.##.#ggg#.',
  '..#ggg#rr#ggg#..',
  '...#gg#rr#gg#...',
  '....########....',
  '...#pppppppp#...',
  '..#pp#pppp#pp#..',
  '..#pppppppppp#..',
  '..#pp#pppp#pp#..',
  '..#ppp####ppp#..',
  '...#pppppppp#...',
  '....########....',
  '...#rr#gg#rr#...',
  '..#rrr#gg#rrr#..',
  '..############..',
];

function bitmap(g: CanvasRenderingContext2D, rows: string[], x: number, y: number, color: string, scale = 1, map?: Record<string, string>) {
  rows.forEach((row, j) =>
    [...row].forEach((ch, i) => {
      if (ch === '.') return;
      const col = ch === '#' ? color : (map?.[ch] ?? color);
      g.fillStyle = col;
      g.fillRect(x + i * scale, y + j * scale, scale, scale);
    }),
  );
}

function frame(g: CanvasRenderingContext2D, fill: string, shade: string) {
  // Rounded pixel rectangle with a 1px ink outline and a bottom shade band.
  g.fillStyle = PAL.ink;
  g.fillRect(2, 0, W - 4, H);
  g.fillRect(0, 2, W, H - 4);
  g.fillRect(1, 1, W - 2, H - 2);
  g.fillStyle = fill;
  g.fillRect(2, 1, W - 4, H - 2);
  g.fillRect(1, 2, W - 2, H - 4);
  g.fillStyle = shade;
  g.fillRect(2, H - 4, W - 4, 2);
  g.fillRect(1, H - 5, 1, 2);
  g.fillRect(W - 2, H - 5, 1, 2);
}

function rankText(r: number): string {
  return ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'][r];
}

function drawRank(g: CanvasRenderingContext2D, label: string, x: number, y: number, color: string) {
  let cx = x;
  for (const ch of label) {
    bitmap(g, GLYPH[ch], cx, y, color);
    cx += GLYPH[ch][0].length + 1;
  }
}

function drawFace(g: CanvasRenderingContext2D, card: Card) {
  if (card === JOKER) {
    frame(g, PAL.paper, PAL.paperShade);
    bitmap(g, JESTER, 4, 14, PAL.ink, 2, { g: '#3fbf6a', r: PAL.red, p: PAL.gold });
    // Corner stars instead of a rank.
    bitmap(g, ['..#..', '.###.', '#####', '.###.', '..#..'], 3, 3, PAL.red);
    bitmap(g, ['..#..', '.###.', '#####', '.###.', '..#..'], W - 8, H - 10, PAL.red);
    return;
  }
  const s = suitOf(card);
  const r = rankOf(card);
  const red = s === 2 || s === 3;
  const col = red ? PAL.red : PAL.black;
  frame(g, PAL.paper, PAL.paperShade);
  const label = rankText(r);
  drawRank(g, label, 3, 3, col);
  bitmap(g, PIP[s], 3, 4 + GLYPH_H, col);
  // Mirrored corner.
  g.save();
  g.translate(W, H);
  g.rotate(Math.PI);
  drawRank(g, label, 3, 3, col);
  bitmap(g, PIP[s], 3, 4 + GLYPH_H, col);
  g.restore();

  if (r >= 11) {
    // Court cards: framed panel with a big letter and a pip "crown".
    g.fillStyle = red ? '#f6d3c6' : '#d9d3e6';
    g.fillRect(11, 14, 18, 28);
    g.fillStyle = col;
    g.fillRect(11, 14, 18, 1);
    g.fillRect(11, 41, 18, 1);
    g.fillRect(11, 14, 1, 28);
    g.fillRect(28, 14, 1, 28);
    bitmap(g, GLYPH[label], 14, 23, col, 2);
    bitmap(g, PIP[s], 17, 15, PAL.gold);
  } else if (r === 1) {
    bitmap(g, PIP[s], 9, 17, col, 3);
  } else {
    // Number cards: one or two pip columns, each spread over its own count.
    const counts = r <= 3 ? [r] : [Math.ceil(r / 2), Math.floor(r / 2)];
    const xs = counts.length === 1 ? [20] : [15, 25];
    counts.forEach((n, ci) => {
      for (let i = 0; i < n; i++) {
        const y = n === 1 ? 24 : 14 + Math.round((i * 22) / (n - 1));
        bitmap(g, PIP[s], xs[ci] - 3, y, col);
      }
    });
  }
}

function drawBack(g: CanvasRenderingContext2D) {
  frame(g, PAL.back, PAL.backDark);
  g.fillStyle = PAL.backDark;
  for (let y = 4; y < H - 4; y += 4) for (let x = 4 + ((y / 4) % 2) * 2; x < W - 4; x += 4) g.fillRect(x, y, 2, 2);
  g.fillStyle = PAL.backLight;
  g.fillRect(4, 3, W - 8, 1);
  g.fillRect(4, H - 5, W - 8, 1);
  // Centre medallion: a gold "M" for Mighty.
  g.fillStyle = PAL.ink;
  g.fillRect(12, 20, 16, 16);
  g.fillStyle = PAL.gold;
  g.fillRect(13, 21, 14, 14);
  bitmap(g, ['#...#', '##.##', '#.#.#', '#...#', '#...#', '#...#', '#...#'], 15, 22, PAL.ink, 2);
}

const cache = new Map<string, string>();

export function cardImage(card: Card | 'back'): string {
  const key = String(card);
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  if (card === 'back') drawBack(g);
  else drawFace(g, card);
  const url = c.toDataURL();
  cache.set(key, url);
  return url;
}

export function preloadSprites() {
  cardImage('back');
  for (let c = 1; c <= JOKER; c++) cardImage(c);
}
