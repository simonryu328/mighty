// Synth sound effects with Web Audio: no sample files. Audio starts after the first click.

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let enabled = true;

export function setSoundEnabled(on: boolean) {
  enabled = on;
}

export function unlockAudio() {
  if (ctx) {
    void ctx.resume();
    return;
  }
  try {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0.25;
    master.connect(ctx.destination);
  } catch {
    ctx = null;
  }
}

function tone(freq: number, dur: number, type: OscillatorType = 'square', at = 0, vol = 1, slide = 0) {
  if (!enabled || !ctx || !master) return;
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(dur: number, at = 0, vol = 0.6, hp = 1800) {
  if (!enabled || !ctx || !master) return;
  const t = ctx.currentTime + at;
  const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = 'highpass';
  f.frequency.value = hp;
  const g = ctx.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(master);
  src.start(t);
}

export const sfx = {
  hover: () => tone(1400 + Math.random() * 200, 0.03, 'square', 0, 0.15),
  select: () => tone(900, 0.06, 'square', 0, 0.35, 300),
  card: () => {
    noise(0.07, 0, 0.5);
    tone(220, 0.08, 'triangle', 0, 0.4, -80);
  },
  deal: (i = 0) => noise(0.04, i * 0.035, 0.25, 3000),
  bid: () => {
    tone(523, 0.08, 'square', 0, 0.3);
    tone(784, 0.1, 'square', 0.07, 0.3);
  },
  pass: () => tone(330, 0.12, 'triangle', 0, 0.3, -120),
  elected: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.18, 'square', i * 0.09, 0.3)),
  mighty: () => {
    noise(0.25, 0, 0.6, 400);
    [196, 262, 392, 523].forEach((f, i) => tone(f, 0.35, 'sawtooth', i * 0.05, 0.25));
  },
  joker: () => [880, 740, 988, 1175].forEach((f, i) => tone(f, 0.1, 'square', i * 0.06, 0.25)),
  trick: () => tone(660, 0.07, 'square', 0, 0.25, 220),
  chip: (i = 0) => tone(1200 + i * 40, 0.04, 'square', 0, 0.2),
  mult: () => {
    tone(392, 0.12, 'sawtooth', 0, 0.3, 400);
    noise(0.1, 0, 0.3, 900);
  },
  win: () => [523, 659, 784, 659, 1047].forEach((f, i) => tone(f, 0.16, 'square', i * 0.1, 0.3)),
  lose: () => [392, 349, 311, 262].forEach((f, i) => tone(f, 0.22, 'triangle', i * 0.13, 0.35)),
  error: () => tone(150, 0.15, 'square', 0, 0.3, -40),
};
