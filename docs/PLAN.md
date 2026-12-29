# Mighty — Browser Game Plan

## Status (2026-10-26)

| Milestone | State | Notes |
|---|---|---|
| Phase 0: RE gaps | Done | Results in spec §7. 6마 redistribution and next-dealer are documented design choices |
| M1: Engine core | Done | 27 unit tests; all 12 preset codes round-trip byte for byte |
| M2: All modes and options | Done | Property test: 300 random hands per preset |
| M3: AI | Done | Easy < Normal < Hard in every pairing (`npm run sim`); Hard ~7 ms/decision at a 40 ms budget |
| M4: Playable UI | Done | Full hands played end to end in 5마 and 6마 |
| M5: Balatro presentation | First pass | Shader, pixel sprites, springs, shake, chips, CRT, synth SFX. Needs a polish pass with eyes on real motion |
| M6: Flavor, help, stats | Done | Tooltips, illegal-card reasons, how-to page, stats + chart, boss key |
| M7: Ship | Partly | README and static build done; deploy target not chosen |

Deviation from the plan: one Vite package with `src/engine`, `src/ai` and `src/web` folders instead of separate packages. A DOM-free tsconfig enforces the engine boundary.

## Brief (from the interview, 2026-10-25)

| Area | Decision |
|---|---|
| Mode | Solo vs AI. Engine kept server-ready for online play later |
| Rules | Full original system: 3/4/5/6 players, all options, 12 presets, import/export of the original 14-char rule strings |
| Default rules | 표준 5마 |
| Presentation | Balatro feel: pixel/CRT look, swirling shader background, springy cards, chunky ticking scores, screen shake |
| Future | Roguelike mode later. Design the seams now, build none of it |
| AI | Fair (never reads hidden hands), Easy / Normal / Hard |
| Stack | Vite + TypeScript, pure engine + separate UI, Vitest |
| Flavor | Election theme, card tooltips & help, stats & history, boss key |
| Assets | All new (pixel cards, synth SFX). Original files are reference only |
| Devices | Desktop first; phone landscape must work |
| Language | English UI that keeps Korean terms of art (주공, 기루다, 프랜드, 마이티) |
| Help | Tooltips, illegal-card reasons, rules page |

Reference: [mighty-spec.md](mighty-spec.md), which holds every reverse-engineered fact, tagged obs / inf / gap.

---

## Architecture

```
mighty/
  packages/engine/   pure TS, no DOM. Deterministic given a seed
    cards.ts         card ids (original encoding), deck builders per player count
    rules.ts         RuleConfig type, 12 presets, encode/decode of original rule strings
    state.ts         GameState, Phase union, PlayerView (what one seat may see)
    actions.ts       Action union: Bid, Pass, DealMiss, Eliminate, Discard, ChangeTrump,
                     CallFriend, Play{card, jokerSuit?, jokerCall?}
    legal.ts         legalActions(state, seat) + whyIllegal(state, seat, action)
    trick.ts         trick winner, effective-card resolution (first/last trick rules)
    scoring.ts       the five base methods + multipliers + pot split
    reducer.ts       apply(state, action) -> { state, events[] }
    rng.ts           seeded PRNG (replays, tests, a daily-seed hook for roguelike)
  packages/ai/       consumes PlayerView only, so it is fair by construction
    infer.ts         card-location constraints (voids, played cards, revealed friend)
    bid.ts, kitty.ts, friend.ts, play.ts
    levels.ts        Easy = heuristic + noise; Normal = heuristic + inference;
                     Hard = determinized Monte Carlo (sample hidden hands, play out)
  apps/web/
    ui/              Preact + signals for menus, panels, settings, stats
    table/           card layer: DOM sprites + a spring physics animator
    fx/              WebGL background shader, CRT post-filter (toggleable), screen shake
    audio/           Web Audio synth SFX (no sample files)
    store/           localStorage: settings, stats, history (all wrapped in try/catch)
```

Principles:
- **The engine is the single source of truth.** The UI only renders `events[]` and `PlayerView`. Later, online play runs the same reducer on a server.
- **Fair AI by type.** AI functions take a `PlayerView`, never a `GameState`.
- **Roguelike seams.** Rules are data (`RuleConfig`). Add a `modifiers[]` hook in `legal.ts`, `trick.ts` and `scoring.ts` so future perks/jokers can bend rules without forking the engine. A run would be a sequence of hands with a seed.

---

## Phase 0: close the reverse-engineering gaps (before engine code)

Use REA/objdump on Mighty.exe to settle the open items:
1. **Bid comparison:** does no-trump beat a suit at the same count? Is a raise of +1 required, or can a player switch NT at the same count?
2. **6마:** how cards are dealt and redistributed after elimination. Who can be eliminated?
3. **Joker lead:** with no effect (first/last trick), may the leader still name a suit? What counts as "led suit"?
4. **Joker-call:** what happens when the Joker is in the kitty, in the declarer's discards, or already played? Can the caller decline?
5. **Field `+0x12`:** find its readers. It is probably dead.
6. **4마 removed 3s:** confirm which two 3s are removed (likely depends on the current Joker-call cards).
7. **Friend options:** exact legality for calling by player, and whether a held/discarded card is refused (strings say yes).
8. **First leader and turn order** for the next hand without prevFriendDeals.
9. **Starting money and the 지지율 formula** (for the stats screen).
10. Skim **Xiao.dll** for its bidding thresholds as a sanity reference for AI tuning (optional).

**Done when:** each gap in the spec is marked obs, or explicitly decided as our own design choice.

---

## Milestones

### M1: Engine core (5마 standard)
Deck, deal, deal-miss, election, kitty/discard/trump change, friend call (card / 초구 / player / none), 10 tricks with full Mighty/Joker/Joker-call semantics, and scoring.
**Done when:**
- Unit tests pass for the trick winner, legality and every scoring formula, using the spec's worked cases.
- A rule-string round-trip reproduces all 12 preset strings byte for byte.
- 10,000 seeded random-legal-move games finish with no exceptions, and the point totals always equal 20.

### M2: All modes and options
3마 / 4마 deck reductions, 6마 election + elimination, every option toggle, all 12 presets, and the rule-string import/export.
**Done when:** each option has a targeted test, and a property test runs random games under random RuleConfigs.

### M3: AI
Easy / Normal / Hard bidding, discards, friend choice and card play, plus the card inference model.
**Done when:**
- Hard beats Easy significantly over 2,000 simulated hands.
- No AI ever plays an illegal move.
- An AI decision takes under 150 ms on Hard on a mid laptop.

### M4: Playable UI (functional, unpolished)
Title menu, table for 3–6 seats (you at the bottom), bidding panel, kitty/discard/friend panels, trick area, scoreboard, result screen, and rules settings with presets.
**Done when:** a full 5마 game against 4 AIs plays end to end with mouse and keyboard.

### M5: Balatro presentation
- **Visuals:** pixel-art card face/back set in the CRT/pixel style, a WebGL swirl background (the palette shifts by phase: election, play, result), a CRT filter toggle.
- **Card motion:** spring motion with hover tilt, deal/shuffle animation, and a "slam" with screen shake for Mighty / Joker / Joker-call.
- **Scoring sequence:** chunky score counters that tick up, with the multiplier pops (×2 run, ×2 NT, ×2 NF, ×2 back-run).
- **Sound:** synth SFX.
- **Speed and accessibility:** speed sliders (from the original's card speed / wait times), and `prefers-reduced-motion` respected.

**Done when:** the look holds at 1280×720 and on a phone in landscape, and holds 60 fps on a mid laptop.

### M6: Flavor, help, stats
- **Election theme copy:** 초대 선거 / 제 N 대 대선, 출마, 공약, 당선, 여당/야당 colors, 비자금 money, 지지율.
- **Help:** card tooltips (name + cards above it), illegal-card dimming with the reason shown, and a rules/how-to-play page.
- **Stats:** W-L by role, score history and approval charts.
- **Boss key:** a fake "boring screen" on `Pause` (Esc on keyboards without one).

**Done when:** the stats survive a reload, and every illegal click explains itself.

### M7: Ship
Static build, a deploy target of your choice (GitHub Pages / Netlify / a published page), and a README.

---

## Testing strategy
- **Engine:** Vitest unit tests plus seeded property tests. Replays are `seed + actions[]`, so any bug report becomes a test.
- **Golden data:** the decoded preset table in the spec is a fixture.
- **AI:** a headless tournament script (`npm run sim`) that reports win rates and average score per level.
- **UI:** a Playwright smoke test that plays one hand at fast speed.

## Risks
- **Rule ambiguity:** Phase 0 shrinks this. Anything still unknown becomes a documented default plus an option.
- **Hard AI cost:** Monte Carlo depth is capped by a time budget. Fall back to Normal when the budget runs out.
- **Visual effects on phones:** the effects are toggleable with a "lite" mode, and the shader drops resolution automatically.

## Proposed order of work
Phase 0 → M1 → M2 → M3 run as engine-only work with tests. M4 starts once M1 is done, using the Easy AI. M5 and M6 follow, then M7.
