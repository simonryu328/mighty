# Card skin: why it looks rough, and how to improve it

Research only. No card art has changed. Written 2026-10-26.

## What we have now

The cards are drawn in code, 40×56 art pixels each (`src/web/sprites.ts`), and shown with `image-rendering: pixelated`.

- **Hand size:** in the hand they are scaled ×2 (80×112).
- **Stage scaling:** the whole 1280×720 stage is then scaled to fit the window, ×0.8 on a 1024-wide window.

## Why it looks rough (in order of impact)

1. **Uneven pixels.** This is the biggest and cheapest problem.
   - At ×2 card scale times ×0.8 stage scale, each art pixel is 1.6 screen pixels wide. The browser can't draw 1.6 pixels, so some art pixels come out 1px wide and others 2px. Strokes, pips and the card border wobble in thickness, which reads as "cheap" even when the art is fine.
   - MDN notes the same effect whenever the device pixel ratio isn't a whole number, and Chrome and Firefox change that ratio when you zoom.
2. **Too few pixels.**
   - At 40×56 there's no room for traditional pip layouts, face-card portraits, or corner indexes that aren't cramped.
   - Balatro's cards are reportedly 71×95 at 1× (community-reported, not official). By coincidence, the original Mighty Network bitmaps in the exe are 71×96, the classic Windows card size.
3. **Flat material.** The faces are one flat cream with a 1px outline. There's no paper texture, no edge highlight, no inner shadow, and only one hard drop shadow.
4. **Placeholder court cards and Joker.** J, Q and K are a letter in a box, and the Joker is a small jester sprite. These are the cards players look at most in Mighty, because the Joker, Mighty and the trump honours decide hands.
5. **No light on special cards.** Balatro sells its cards with motion and light: tilt toward the cursor, a sheen, and foil or holographic shaders. Ours only wobble.

## Options

### A. Fix the pixel grid (any art direction needs this)

Pick one approach:
- **Pre-scale, then let the browser smooth the rest.** Render each sprite at an integer multiple (e.g. ×4) with nearest-neighbour, then display it with normal smoothing. Every art pixel stays the same size, with slight softness at the edges. This is the workaround suggested in the image-rendering discussions below.
- **Snap the stage scale.** Choose stage scales where card scale × stage scale × device pixel ratio is a whole number (e.g. 0.75, 1.0, 1.5) and letterbox the difference. The result is perfectly crisp, but the table is a little smaller on some window sizes.

Cost: small. This is also the fix for "numbers are hard to read", beyond the bolder font we just shipped.

### B. Upgrade our own procedural art

Keep drawing in code, but at about 64×88, and add:
- traditional pip positions for 2–10
- a two-row corner index (rank over suit)
- a paper-noise texture, a 1px highlight on the top edge, a soft inner shadow and rounded pixel corners

Plus a **four-colour deck option** (♠ black, ♥ red, ♦ blue or orange, ♣ green). Poker sites and Balatro's high-contrast mode use this. It makes "two reds side by side" a non-issue.

- Pros: no asset licensing, a tiny bundle, and badges and enhancements (for the roguelike) can be drawn into the art.
- Cons: portraits by code are hard to make beautiful.

### C. Start from a CC0 pixel deck

Pick one, then layer our badges and effects on top. Checked on 2026-10-26:

| Pack | Size | Contents | License |
|---|---|---|---|
| [kerenel · Pixelart Cards](https://kerenel.itch.io/pixelart-cards) | 56×80 | 52 cards, unique face cards, 2 jokers, 2 backs, blank card, shadow; high-contrast ♦/♣ variant; AAP-64 palette | CC0 (marked "in development") |
| [Jfredd · Pixel Cards](https://jfredd.itch.io/pixel-cards) | 50×75 | 52 cards + 1 joker | CC0 |
| [Miwka · Free cards pixel art](https://miwka.itch.io/free-cards-pixel-art) | n/a | 52 cards + jokers | CC0 |

Avoid packs without a license or with NC terms: emptysevenone (no license) and Nikoichu (CC BY-NC-SA).

- Pros: real face-card art right away.
- Cons: someone else's look, and Mighty-specific cards (the Mighty, the Joker-call, our election theme) still need custom art.

### D. Draw a bespoke deck in Aseprite

This gives the best result and a unique identity, such as election-poster court cards, a ballot-box card back, or a dancheong-pattern border. Lessons from a pixel-deck devlog ([luddyfish](https://luddyfish.itch.io/blackjacks/devlog/1120090/deck-of-cards-art)):
- Mirror the top half of each face card.
- Draw the Joker as a top-half portrait.
- Tint red and black suits to slightly different tones.
- Use marker dots to align pips.

Cost: an artist, or several days of pixel work.

### E. Light and motion (pairs with B, C or D)

- **Tilt:** 3D tilt toward the cursor (`perspective` with `rotateX/rotateY` from the pointer position), in CSS.
- **Sheen:** a diagonal sweep on hover, made with a gradient overlay and a blend mode.
- **Foil or holographic shader** on Mighty and the Joker. A CC0 port of Balatro's foil effect exists for Godot ([godotshaders](https://godotshaders.com/shader/balatro-foil-card-effect/)). It's a small time-and-UV colour-shift function that would translate to a WebGL overlay. Special cards are exactly where Balatro spends its shine.
- This also lays groundwork for roguelike card enhancements (gold, glass, foil).

## Recommendation

1. **Do A now.** It's quick and it fixes the wobble that makes everything look worse.
2. **Then choose between B and C.** Either upgrade our procedural cards to ~64×88 with traditional pips, a two-row index, paper texture and a four-colour option, or prototype kerenel's CC0 deck with our badges on top. Comparing both on the same table would settle it in an afternoon.
3. **Add E for Mighty and the Joker only**, so the special cards feel special.
4. **Keep D in mind** if the roguelike mode gets made. A bespoke deck is what would give it an identity.

## Sources

- [Balatro card size (Steam community discussion)](https://steamcommunity.com/app/2379780/discussions/0/7410182519538778964)
- [Balatro foil card effect shader (CC0)](https://godotshaders.com/shader/balatro-foil-card-effect/)
- [MDN: Crisp pixel art look with image-rendering](https://developer.mozilla.org/en-US/docs/Games/Techniques/Crisp_pixel_art_look)
- [Pixel art and the image-rendering paradox (DEV)](https://dev.to/auroratide/pixelart-and-the-image-rendering-paradox-2p8k)
- [A problem with image-rendering: pixelated? (32-Bit Cafe)](https://discourse.32bit.cafe/t/a-problem-with-image-rendering-pixelated/475)
- [luddyfish: Deck of cards art devlog](https://luddyfish.itch.io/blackjacks/devlog/1120090/deck-of-cards-art)
- [kerenel · Pixelart Cards](https://kerenel.itch.io/pixelart-cards) · [Jfredd · Pixel Cards](https://jfredd.itch.io/pixel-cards) · [Miwka · Free cards pixel art](https://miwka.itch.io/free-cards-pixel-art)
