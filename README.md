# Mighty (마이티)

The Korean trick-taking card game of alliances and betrayal, for the browser. You play against AI opponents, with a Balatro-style presentation.

The rules engine is a faithful port of **Mighty Network 3.2** (장문성, 1999). It was reverse-engineered from the original Win32 binary: rule strings, presets, card legality, trick resolution, bid validation, deal-miss checks and scoring. All art, sound and code here are new. See [docs/mighty-spec.md](docs/mighty-spec.md) for the full spec, with each fact tagged by its evidence.

## Run it

```bash
npm install
```

```bash
npm run dev
```

Then open http://localhost:5173.

| Command | What it does |
|---|---|
| `npm run dev` | Dev server with hot reload |
| `npm test` | Engine, property and AI tests (Vitest) |
| `npm run build` | Typecheck, including the DOM-free engine check, then build `dist/` as a static site |
| `npm run sim -- 400 std5` | Headless AI tournament: money per hand and contract success, by level |
| `npx vite-node scripts/calibrate.ts std5` | Re-fits the AI's hand-strength estimate against simulated results |

## Features

- **Every rule the original supports.** That covers 3, 4, 5 and 6 players (in 6마 one player is eliminated) and ~45 rule options. All 12 regional presets are included (표준, 신촌, 관악, 경기, 부산, 대구, 대전, 광주, 제주), along with import and export of the original's 14-character rule codes.
- **Fair AI** at three levels, Easy, Normal and Hard. AI code only ever receives a `PlayerView`, so it cannot see hidden cards. Hard samples possible deals from what it has seen (voids, the friend card) and plays each one out. It runs in a Web Worker.
- **Election theme.** It carries over from the original: campaign promises (공약), the President (주공), the ruling party and the opposition (여당/야당), and the slush fund (비자금).
- **Presentation.** Pixel-art cards drawn procedurally, a shader paint-swirl background, springy card motion, screen shake on Mighty, Joker and Joker-call, ticking score chips, a CRT filter and synth sound effects.
- **Help.** Card tooltips show what beats a card, illegal cards explain why, and there is a rules page.
- **Extras.** Stats by role with a money chart, and a boss key (`Pause` or `B`).

## Layout

```
src/engine/   pure rules engine (no DOM; enforced by tsconfig.engine.json)
src/ai/       AI: knowledge tracking, heuristics, Monte Carlo (consumes PlayerView only)
src/web/      Preact UI, sprites, shader, audio, AI worker
test/         unit, property and AI tests
scripts/      simulation and calibration
docs/         reverse-engineering spec and build plan
```

The engine is a pure reducer, `apply(state, action) → { state, events }`. Hands replay from a seed plus their actions. The UI animates the returned events, so online play can later run the same reducer on a server.
