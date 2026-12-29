# Mighty Network 3.2 — Reverse-Engineering Spec

Source: `mighty32/Mighty.exe` (PE32 x86, MFC 4.2, SHA-256 `baa63713…3bdf9a`), plus `Xiao.dll` and `Ghost.dll` (AI plug-ins, not yet analyzed).
Author of the original: 장문성, 1999. Freeware. We use none of its files, only the rules it implements.

Each fact is tagged by how it was established:
- **[obs]** Read directly from the binary (resources, data tables or disassembly). Addresses are VAs.
- **[inf]** Inferred from strings or UI text, or from consistency across presets. Not confirmed in code.
- **[gap]** Still unknown. To be resolved in Phase 0 of the plan.

---

## 1. Cards

| Item | Value | Tag |
|---|---|---|
| Deck | 52 cards + 1 Joker = 53 | obs |
| Card id | `0` = none, `1..52` = `(suit-1)*13 + rank`, `53` = Joker | obs (0x40ad14, 0x40ae64) |
| Suit index | 1 ♠ Spade, 2 ◆ Diamond, 3 ♥ Heart, 4 ♣ Club. 0 = no-trump in suit contexts | obs (suit table 0x441128) |
| Rank | 1 = A, 2–10, 11 = J, 12 = Q, 13 = K. A is high in play | obs |
| Point cards | 10, J, Q, K, A, one point each, 20 in total. Joker = 0 | obs (0x441210–0x441220) / inf |
| Slang | ♠ 삽, ◆ 다리, ♥ 트, ♣ 끌, no-trump 노기루다. Joker = 조커, Joker-call = 조커콜 (쪼콜), Mighty = 마이티. "기아" = trump A, "기카" = trump K | obs (string tables) |

Special cards (defaults from every preset):

| Card | Default | Alternate (when its suit is trump) | Tag |
|---|---|---|---|
| Mighty | ♠A (id 1) | ◆A (id 14), called 빨마 | obs |
| Joker-call | ♣3 (id 42) | ♠3 (id 3) in most presets, ♥3 (id 29) in 관악/경기 | obs |

Note: help string 1144 says the alternate Joker-call defaults to ♥3, but 10 of the 12 presets encode ♠3. Use the preset data.

## 2. Rule config: the original's struct and string format

### 2.1 Compact rule string (obs: encoder 0x4306a0, decoder 0x430a10)

The string is 14 printable chars. Each char is `value + 0x23`.

- **chars 0–5 are integers:** players `+0x00`, minScore `+0x08`, mighty `+0x38`, altMighty `+0x3c`, jokerCall `+0x40`, altJokerCall `+0x44`.
- **chars 6–13 are 6-bit flag packs:** bit *b* of char *c* is a bool. They follow this field order:

```
c6 : nt_minus1(0x0c) over20(0x0d) clockwise(0x04) prevFriendDeals(0x0e) dealerPass(0x0f) changeTrump2(0x10)
c7 : ntChange1(0x11) unknown12(0x12) friendSys(0x13) jokerFriend(0x14) discardToDefense(0x15) mightyFirst(0x16)
c8 : mightyFirstEff(0x17) mightyLast(0x18) mightyLastEff(0x19) mightyOnJokerCall(0x1a) jokerFirst(0x1b) jokerFirstEff(0x1c)
c9 : jokerLast(0x1d) jokerLastEff(0x1e) nonLeadTrumpFirst(0x1f) leadTrumpFirst(0x20) jcFirstEff(0x21) calledJokerEff(0x22)
c10: dmNoPt(0x23) dmAllPt(0x24) dmMightyPt(0x25) dmJokerPt(0x26) dmJokerCancel(0x27) dm10(0x28)
c11: dmEyeJack(0x29) dmMighty(0x2a) S_risk(0x2b) S_eye(0x2c) S_eyeVar(0x2d) S_10(0x2e)
c12: S_13(0x2f) R_x2(0x30) R_declx2(0x31) backrunX2(0x32) ntX2(0x33) nfX2(0x34)
c13: R_fixed(0x35) friendReveal(0x36) hideScored(0x37)
```

The offset-to-checkbox mapping comes from the DDX/OnOK code of property pages 816–820 (0x42f940, 0x42fca0, 0x42ff40, 0x4301e0, 0x430490). `S_*` is a one-hot base scoring method. `R_*` is the run reward: none, ×2, ×2 if a 20 was declared, or a fixed 20.

### 2.2 Option meanings (from string table 1090–1145, obs)

| Field | Meaning |
|---|---|
| players | 3, 4, 5, or 6 (6 = six bid, the declarer eliminates one, then it plays as 5) |
| minScore | Minimum bid (number of point cards the ruling party promises) |
| nt_minus1 | A no-trump bid may be minScore−1 |
| over20 | Bids above 20 allowed (max 25). The ruling party must then take all 20 |
| clockwise | Play order is clockwise |
| prevFriendDeals | The last hand's friend bids first next hand (declarer if there was no friend). Otherwise the last leader deals |
| dealerPass | The dealer may pass without bidding. Otherwise the dealer must bid |
| changeTrump2 | Changing trump after taking the kitty raises the bid by 2 (otherwise by 1) |
| ntChange1 | Changing to no-trump raises the bid by only 1 |
| friendSys | A friend exists (standard off for 3마) |
| jokerFriend | The Joker may be called as the friend card |
| discardToDefense | The declarer's 3 discards count for the defense (otherwise for the declarer) |
| mightyFirst / mightyFirstEff | Mighty may be played on trick 1 / and keeps its power there (otherwise it is a plain ♠A) |
| mightyLast / mightyLastEff | Same, for the last trick |
| mightyOnJokerCall | When Joker-called while holding Joker and Mighty, Mighty may be played instead |
| jokerFirst / jokerFirstEff | Joker may be played on trick 1 / and keeps power (otherwise it has no effect) |
| jokerLast / jokerLastEff | Same, for the last trick |
| nonLeadTrumpFirst | Non-leaders may play trump on trick 1 |
| leadTrumpFirst | The leader may also lead trump on trick 1 (needs nonLeadTrumpFirst) |
| jcFirstEff | A Joker-call on trick 1 works (overrides jokerFirst=false) |
| calledJokerEff | A Joker forced out by Joker-call still has Joker power |
| dmNoPt | Deal-miss if the hand holds 0 point cards |
| dmAllPt | Deal-miss if all cards are point cards |
| dmMightyPt / dmJokerPt | When checking the two rules above, count Mighty / Joker as a point card |
| dmJokerCancel | The Joker cancels one point card |
| dm10 / dmEyeJack / dmMighty | Deal-miss if the only point card is a 10 / a one-eyed jack (♥J or ♠J) / Mighty |
| backrunX2 | Back-run (the defense reaches the bid while the ruling party loses) pays double |
| ntX2 | No-trump win pays double |
| nfX2 | No-friend game pays double |
| friendReveal | When the friend scores, they reveal themselves immediately |
| hideScored | Scored cards are kept face down |

Deck reductions (string 1090/1091, inf):
- **3마:** remove all 2s, 4s, 5s, 6s and 7s (20 cards), leaving 33.
- **4마:** remove all 2s and 4s, plus the two 3s that are neither Joker-call card, leaving 43.

In every mode each player gets 10 cards and the kitty is 3.

### 2.3 Decoded presets (obs: table 0x442e5c, 12 × {ruleString, name})

| | 표준5 | 표준4 | 표준3 | 표준6 | 관악6 | 신촌5 | 경기5 | 부산4 | 대구5 | 대전6 | 광주5 | 제주3 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| string | `(0$1M&WO*7H'5#` | `'1$1M&WG*7H'5#` | `&/$1M&WC*7H'5#` | `)0$1M&WO*7H'5#` | `)0$1M@PP27X.=#` | ``(1$1M&R`2'X*]'`` | `(/$1M@7Obb(']%` | `'0$1M&PH27H*=#` | `(/$1M&RP17H'=#` | ``)0$1M&P`27X*=#`` | `(/$1M&XP9(H'='` | `&/$1M&7C27X*=#` |
| players | 5 | 4 | 3 | 6 | 6 | 5 | 5 | 4 | 5 | 6 | 5 | 3 |
| minScore | 13 | 14 | 12 | 13 | 13 | 14 | 12 | 13 | 12 | 13 | 12 | 12 |
| altJokerCall | ♠3 | ♠3 | ♠3 | ♠3 | ♥3 | ♠3 | ♥3 | ♠3 | ♠3 | ♠3 | ♠3 | ♠3 |
| nt_minus1 | 0 | 0 | 0 | 0 | 1 | 1 | 0 | 1 | 1 | 1 | 1 | 0 |
| over20 | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 0 | 1 | 0 | 0 | 0 |
| clockwise | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 |
| prevFriendDeals | 0 | 0 | 0 | 0 | 1 | 1 | 0 | 1 | 1 | 1 | 0 | 0 |
| dealerPass | 1 | 1 | 1 | 1 | 0 | 0 | 1 | 0 | 0 | 0 | 1 | 1 |
| changeTrump2 | 1 | 1 | 1 | 1 | 1 | 1 | 0 | 1 | 1 | 1 | 1 | 0 |
| ntChange1 | 0 | 0 | 0 | 0 | 1 | 1 | 0 | 1 | 1 | 1 | 1 | 0 |
| friendSys | 1 | 1 | 0 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 0 |
| jokerFriend | 1 | 0 | 0 | 1 | 1 | 1 | 1 | 0 | 1 | 1 | 1 | 0 |
| discardToDefense | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 1 | 0 | 0 |
| mightyFirst / Eff | 1/1 | 1/1 | 1/1 | 1/1 | 1/1 | 1/1 | 1/1 | 1/1 | 1/0 | 1/1 | 1/0 | 1/1 |
| mightyLast / Eff | 1/1 | 1/1 | 1/1 | 1/1 | 1/1 | 1/1 | 1/1 | 1/1 | 1/1 | 1/1 | 1/1 | 1/1 |
| mightyOnJokerCall | 0 | 0 | 0 | 0 | 1 | 1 | 1 | 1 | 1 | 1 | 0 | 1 |
| jokerFirst / Eff | 0/0 | 0/0 | 0/0 | 0/0 | 0/0 | 0/0 | 1/1 | 0/0 | 0/0 | 0/0 | 1/0 | 0/0 |
| jokerLast / Eff | 0/0 | 0/0 | 0/0 | 0/0 | 0/0 | 0/0 | 1/1 | 0/0 | 0/0 | 0/0 | 1/0 | 0/0 |
| nonLead / leadTrumpFirst | 1/0 | 1/0 | 1/0 | 1/0 | 1/0 | 1/0 | 1/1 | 1/0 | 1/0 | 1/0 | 1/0 | 1/0 |
| jcFirstEff | 1 | 1 | 1 | 1 | 1 | 0 | 1 | 1 | 1 | 1 | 0 | 1 |
| calledJokerEff | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 |
| dm NoPt/AllPt/MightyPt/JokerPt | 1/0/1/0 | 1/0/1/0 | 1/0/1/0 | 1/0/1/0 | 1/0/1/0 | 1/0/1/0 | 1/0/1/0 | 1/0/1/0 | 1/0/1/0 | 1/0/1/0 | 1/0/1/0 | 1/0/1/0 |
| dm JokerCancel/10/EyeJack/Mighty | 0/1/0/0 | 0/1/0/0 | 0/1/0/0 | 0/1/0/0 | 1/1/1/1 | 1/1/1/1 | 0/0/0/0 | 0/1/1/1 | 0/1/0/0 | 1/1/1/1 | 0/1/0/0 | 1/1/1/1 |
| base scoring | risk | risk | risk | risk | eye | risk | risk | risk | risk | risk | risk | risk |
| run reward | ×2 | ×2 | ×2 | ×2 | ×2 | ×2 | ×2 | ×2 | ×2 | ×2 | ×2 | ×2 |
| backrun / NT / NF ×2 | 0/1/0 | 0/1/0 | 0/1/0 | 0/1/0 | 1/1/0 | 1/1/1 | 1/1/1 | 1/1/0 | 1/1/0 | 1/1/0 | 1/1/0 | 1/1/0 |
| friendReveal / hideScored | 0/0 | 0/0 | 0/0 | 0/0 | 0/0 | 0/1 | 1/0 | 0/0 | 0/0 | 0/0 | 0/1 | 0/0 |

`unknown12` (0x12) is 0 in every preset and has no UI checkbox. **[gap]**

## 3. Scoring (obs: 0x4213a3–0x421900)

Let `bid` = the final bid, `min` = minScore, and `got` = ruling-party point cards. `got` includes the discards unless discardToDefense is set.

- **Win test:** `got >= min(bid, 20)`
- **Base value `s`:**

| Method | Win | Loss |
|---|---|---|
| risk (위험 보상, 2.0 compatible) | `(bid−min)*2 + (got−bid)` | `bid − got` |
| eye (눈에는 눈) | `got − bid` | `bid − got` |
| eyeVar | `got − bid + 1` | `bid − got` |
| 10 base | `got − 10` | `bid − got` |
| 13 base | `got − min` (code uses minScore) | `bid − got` |

- **Run** (win and `got ≥ 20`): R_fixed sets `s = 20`. R_declx2 doubles `s` if `bid ≥ 20`. R_x2 doubles `s`.
- **Back-run** (loss, defense points ≥ bid, backrunX2): `s ×= 2`.
- **No-trump win:** `s ×= 2` (ntX2). **No-friend win** (friendSys on, friend = none): `s ×= 2` (nfX2).
- **Settlement:** each defender pays `s` on a win (or receives `s` on a loss). The ruling party's pot is the sum. With a friend and ≥4 players, the declarer takes 2/3 and the friend 1/3 (4 players: 1/2 each). With no friend, the declarer takes the whole pot.
- Starting money ("비자금" slush fund) is `players × 100` **[inf]**. The money is shown as "지지율" (approval rating) and history charts.

## 4. Game flow (inf, from UI strings, unless noted)

1. **Shuffle & deal**: 10 cards each, 3 to the kitty. 6마: 8 each + 5 kitty **[gap: confirm]**.
2. **Deal-miss check**: a player whose hand meets a dm-rule may declare "딜 미스 !", which triggers a redeal.
3. **Election (선거)**: in turn order from the dealer, each player bids `count + suit|no-trump` (공약) or withdraws (출마 포기). The first bidder must bid unless dealerPass. Bids must exceed the current high bid **[gap: NT vs suit at equal count]**. The last remaining bidder is the declarer (주공), "당선". Titles: "초대 선거", "제 N 대 대선".
4. **6마 only**: the declarer eliminates one player ("한 후보를 탈락 시킵니다") **[gap: card redistribution]**.
5. **Kitty**: the declarer takes 3 cards, discards 3 ("버리고 싶은 카드 세 장"), and may change trump. That raises the bid by +2 or +1 per the rules, and the bid can never go down.
6. **Friend call (프랜드)**: by card ("기아 프랜드", "기카 프랜드", any card not held or discarded), "초구 프랜드" (the first-trick winner), by player ("플레이어:"), or "노 프랜드". If the declarer wins trick 1 under 초구, it becomes no-friend.
7. **Play**: 10 tricks. The declarer leads trick 1. Follow suit if able. Mighty and Joker may be played at any time, subject to the first/last-trick rules.
   - **Joker lead:** the leader names the suit to follow ("기루다컴 !", "삽컴 !", "끌컴 !", …).
   - **Joker-call lead:** the leader announces "조커 콜 !" or declines ("조커 콜 아님"). If announced, the Joker holder must play it.
   - **Trick winner, highest first:** effective Mighty > effective Joker > highest trump > highest card of the led suit.
8. **Friend reveal**: when the friend card is played ("프랜드가 밝혀 졌습니다"), or earlier under friendReveal.
9. **Score** (section 3) and stats (주공/프랜드/야당 W-L, 통산 records, 점수변화, 지지율변화 charts).

## 5. AI in the original (inf, from README and string 0x4421b8)
- **BSW** (built-in, "검은 양떼 벽" V2.17): greedy penalty-table search that **reads every hand**.
- **Xiao.dll**: infers hidden hands probabilistically. The author reports it wins more often than BSW.
- **Ghost.dll**: not analyzed.
- Plug-in DLL interface: not analyzed. We will not reproduce it.

## 6. UI features worth echoing
Card zoom, card names on special cards, card tooltip (name + "cards above it in that suit"), shuffle/deal animation, card-speed and frame sliders, translucent "음영 상자" panels, party name colors (여당/야당), background image, a boss key on `Pause` that shows a fake file-manager error, and a chat window (network play only).

---

## 7. Phase 0 results (2026-10-26)

These supersede the matching [gap]/[inf] notes above.

### 7.1 Special-card resolution (obs: 0x40aa80 Mighty, 0x40ab10 Joker-call)
- **Joker-call card** = `jokerCall`, unless its suit is the current trump, in which case it is `altJokerCall`. If that value is out of range (≥53 or <0), there is no Joker-call (the getter returns 53). Mighty works the same way with `altMighty`.

### 7.2 Legal cards (obs: 0x40c160)
Inputs: hand, current trick, trick index `t` (0..9), the declared Joker suit (when the Joker led), and the "Joker-call announced" flag.
1. **Lead suit** = suit of the first card in the trick. If the Joker led, the lead suit is the suit its leader named. `mustFollow` = the trick is non-empty and the hand holds the lead suit.
2. For each card in the hand:
   - **Mighty:** legal on t=0 only if mightyFirst, on t=9 only if mightyLast, otherwise always. Mighty ignores follow-suit.
   - **Joker:** if the lead card is the Joker-call, the call was announced, and (t≠0 or jcFirstEff), then **forced**: the legal set becomes {Joker}, plus Mighty if mightyOnJokerCall and it is held. Otherwise the Joker is legal on t=0 only if jokerFirst, on t=9 only if jokerLast, otherwise always. The Joker ignores follow-suit.
   - **Other card:** if mustFollow, legal iff its suit is the lead suit. Otherwise a trump card on t=0 is illegal unless nonLeadTrumpFirst, and when leading t=0 it is also illegal unless leadTrumpFirst. Anything else is legal.
3. **Forced dump** (new): on t=7, if the hand holds Mighty and the Joker, and neither may be played on the last trick, the legal set is {Mighty, Joker}. On t=8, if it holds Mighty and !mightyLast, the legal set is {Mighty}; else if it holds the Joker and !jokerLast, the legal set is {Joker}.
4. If the legal set is empty, every card in the hand is legal.

### 7.3 Card comparison (obs: 0x40bea0)
- **mightyEff** = (t=0 ? mightyFirstEff : t=9 ? mightyLastEff : true).
- **callActive** = Joker-call announced and (t≠0 or jcFirstEff).
- **jokerEff** = false if (t=0 and !jokerFirstEff) or (t=9 and !jokerLastEff) or (callActive and !calledJokerEff). Otherwise true.
- **Order:** an effective Mighty beats everything. An effective Joker beats everything else. An *ineffective* Joker loses to everything. An ineffective Mighty is just ♠A (or ◆A).
- Then trump beats non-trump. Then the lead suit beats other suits. Off-suit vs off-suit ties, and the earlier card wins.
- **Rank order:** A > K > Q > … > 2, computed as `(rank+11)%13+1`.

### 7.4 Bids (obs: 0x431940)
- **Election:**
  - `count = -1` is a deal-miss claim. It is valid only if the hand qualifies.
  - `count = 0` is a pass. A pass is refused only when no bid exists yet, the bidder is the dealer, and !dealerPass.
  - Otherwise: `min = minScore − (nt_minus1 && NT ? 1 : 0)` and `max = over20 ? 25 : 20`. The bid needs `min ≤ count ≤ max` and **`count > currentHigh`**. Equal counts never win, whatever the suit.
- **After the kitty (trump change):**
  - Same suit: `count ≥ current`.
  - Different suit: `raise = 1` if ntChange1 and the old or new suit is NT; else `2` if changeTrump2 (and the kitty has been taken); else `1`. The bid needs `min(count,max) ≥ min(current+raise, max)`.

### 7.5 Deal-miss (obs: 0x431b80)
- **Point count:** n = point cards in the hand. If the Joker is held and dmJokerPt, n+1. If Mighty is held and !dmMightyPt, n−1. If dmJokerCancel, n−1 (the binary does not check that the Joker is held; we require the Joker, as the option text describes).
- **It is a miss if any of these hold:**
  - dmMighty, Mighty held and n=1
  - dm10, n=1 and a 10 held
  - dmEyeJack, n=1 and ♠J or ♥J held
  - n ≤ 0
  - n ≥ hand size
- The dmNoPt/dmAllPt flags are not checked here. We gate the last two rules on them, per the option text.

### 7.6 Friend (obs: 0x431ac0)
- **Encoding:** `0` = no friend, `100` = 초구 (first-trick winner), `-(seat+1)` = by player (not the declarer), `1..52` = card, `53` = Joker (needs jokerFriend).
- A card the declarer holds or discarded is refused. If friendSys is off, the friend is always none.

### 7.7 6마 (inf)
- The declarer's "has taken the kitty" check is hand size ≥ 13 (0x411965). That matches 10+3 in 5마 and **8 + 5 kitty in 6마**.
- **Elimination:** the declarer names a card, and the player holding it is eliminated ("다음의 카드를 가진 플레이어를 탈락시킵니다"). If no player holds it, the declarer picks again.
- **Design choice** (redistribution not traced): the eliminated player's 8 cards go 2 each to the 4 remaining non-declarers, shuffled. The declarer takes the 5-card kitty and discards 3. Everyone then has 10.

### 7.8 Remaining design choices (not traced in the binary)
- Starting money is 0. The stats screen charts money per hand in place of the original's approval-rating graph.
- The next dealer is the previous declarer, unless prevFriendDeals (option text 1101: "otherwise the last hand's leader (선) deals"; the declarer leads trick 1). After a redeal the dealer is unchanged.
- Field `+0x12`: no reader found in the engine paths. It is ignored and round-tripped in rule strings.

### 7.9 Also confirmed during the port
- `hasSuit` (0x40b800) counts Mighty toward its natural suit, so holding only the Mighty in the led suit still obliges you to follow (Mighty/Joker or nothing).
- Deal-miss: the binary decrements for `dmJokerCancels` without checking that the Joker is held; the port requires the Joker (matching the option text).
