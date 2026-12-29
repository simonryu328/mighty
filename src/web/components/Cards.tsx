import type { JSX } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Card } from '../../engine';
import { CARD_H, CARD_W, type Pt } from '../layout';
import { cardImage } from '../sprites';

export interface Placement extends Pt {
  rot?: number;
  scale: number;
  z?: number;
  opacity?: number;
}

const transformOf = (p: Placement, lift = 0) =>
  `translate(${p.x - (CARD_W * p.scale) / 2}px, ${p.y - (CARD_H * p.scale) / 2 + lift}px) rotate(${p.rot ?? 0}deg)`;

interface SpriteProps {
  card: Card | 'back';
  at: Placement;
  /** Where the card appears from on first render (e.g. the seat that played it). */
  from?: Placement;
  badge?: string | null;
  className?: string;
  lift?: number;
  onClick?: () => void;
  onHover?: (on: boolean) => void;
  title?: string;
  label?: string;
  disabled?: boolean;
  /** Marks the card that led the trick. */
  lead?: boolean;
  /** Turn the card face down (animated as a flip when this changes to true). */
  faceDown?: boolean;
}

const FLIP_HALF_MS = 170;

/** One card on the stage. Moves between placements with a springy CSS transition. */
export function CardSprite(p: SpriteProps) {
  const ref = useRef<HTMLButtonElement>(null);
  const [mounted, setMounted] = useState(!p.from);
  useLayoutEffect(() => {
    if (mounted) return;
    // Force a style flush at the start position, then move; a timer (not rAF) keeps this
    // working in background tabs where animation frames are paused.
    void ref.current?.offsetWidth;
    const id = setTimeout(() => setMounted(true), 16);
    return () => clearTimeout(id);
  }, []);
  // Flip: squash to nothing, swap to the back, open back up.
  const [down, setDown] = useState(!!p.faceDown);
  const [flip, setFlip] = useState<'' | 'out' | 'in'>('');
  useEffect(() => {
    if (!!p.faceDown === down) return;
    setFlip('out');
    const a = setTimeout(() => {
      setDown(!!p.faceDown);
      setFlip('in');
    }, FLIP_HALF_MS);
    const b = setTimeout(() => setFlip(''), FLIP_HALF_MS * 2);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [p.faceDown]);
  const place = mounted || !p.from ? p.at : p.from;
  const style: JSX.CSSProperties = {
    transform: transformOf(place, p.lift ?? 0),
    width: `${CARD_W * place.scale}px`,
    height: `${CARD_H * place.scale}px`,
    zIndex: String(place.z ?? 1),
    opacity: String(place.opacity ?? 1),
  };
  const interactive = !!p.onClick;
  return (
    <button
      ref={ref}
      type="button"
      class={`card ${p.className ?? ''} ${interactive ? 'card--live' : ''} ${p.disabled ? 'card--dim' : ''} ${p.lead ? 'card--lead' : ''} ${flip ? `card--flip-${flip}` : ''}`}
      style={style}
      tabIndex={interactive ? 0 : -1}
      aria-label={p.label}
      title={p.title}
      onClick={p.onClick}
      onMouseEnter={() => p.onHover?.(true)}
      onMouseLeave={() => p.onHover?.(false)}
      onFocus={() => p.onHover?.(true)}
      onBlur={() => p.onHover?.(false)}
    >
      <span class="card__wobble">
        <img src={cardImage(down ? 'back' : p.card)} alt="" draggable={false} />
        {p.badge && !down ? <span class="card__badge">{p.badge}</span> : null}
      </span>
    </button>
  );
}

/** Small static card for pickers and summaries. */
export function MiniCard({ card, scale = 1, dim }: { card: Card | 'back'; scale?: number; dim?: boolean }) {
  return (
    <img
      class={`mini-card ${dim ? 'mini-card--dim' : ''}`}
      src={cardImage(card)}
      width={CARD_W * scale}
      height={CARD_H * scale}
      alt=""
      draggable={false}
    />
  );
}
