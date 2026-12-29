/// <reference lib="webworker" />
import { type DecideOptions, decide } from '../ai';
import type { PlayerView } from '../engine';

// Runs AI decisions off the main thread so Hard's simulations never stall animations.
self.onmessage = (e: MessageEvent<{ id: number; view: PlayerView; opts: DecideOptions }>) => {
  const { id, view, opts } = e.data;
  try {
    (self as unknown as Worker).postMessage({ id, action: decide(view, opts) });
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, error: String(err) });
  }
};
