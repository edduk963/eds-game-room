# Hi-Lo v2: Push Your Luck

The second version of Hi-Lo. Players still take turns guessing whether the next card is higher or
lower, and the other player still suffers when the guesser is right. v2 reworks the parts of v1
that didn't hold up. Every rule below was tested in Monte Carlo simulations (see
[Simulation results](#simulation-results)).

Target: **about 10 minutes for a 2-player game with 5 lives**, forfeits included.

## What changed from v1, and why

| Problem in v1 | Change in v2 |
|---|---|
| The guess is never a real choice: below 7 say Higher, above 7 say Lower | **Bank or Push.** After every correct guess you choose whether to stop |
| A miss costs the guesser nothing. The opponent's vibe just stops | A miss past the **danger line** costs a life, and the pot **backfires** on you |
| The best play was to stall: wait for the timer to run out before guessing (8.7 min rounds instead of 2) | Pots are delivered only when banked, so there's no timer to milk |
| 82% of vibe time was thrown away when a miss wiped the timer | A banked pot is always delivered in full |
| Lives were only for paying to escape, and the player with the **most** lives took the forfeit, so holding on was punished | **Lives are how you lose.** Out at 0, last player standing wins |
| The player being vibed had nothing to do | **Liar's Dealer:** they see the next card and make a claim the guesser has to read |
| Even with Bank or Push, every strategy won 47–51%, so the decisions didn't change who won | Liar's Dealer adds hidden information, and win rates now range from 9% to 88% depending on how you play |
| 12 overlapping power-ups. Surge gave up to 130s, Peek guaranteed a correct guess | **Mirror** and **Double Down** only |
| A round was the whole deck (52 to 312 cards) with no rising stakes | Short games with **Heat**, and **Last Orders** at 9 minutes |
| Forfeits were a coin flip between edge and vibe after each round | Every forfeit follows from a choice someone made. See [Forfeits](#forfeits) |
| Tapping out ended the game with no winner | Tapping out is a loss |

## Turn structure

1. **The dealer looks.** The non-guesser (the dealer) secretly sees the next card.
2. **The dealer claims.** They announce "Higher" or "Lower", truthfully or not.
3. **The guesser calls.** **Trust** goes with the claim. **Call it** goes against it.
4. **Reveal.**
   - **Correct:** the card's seconds go into the **pot**. The guesser then chooses **Bank** or **Push**.
   - **Wrong:** the guesser **misses**. See [Misses and backfire](#misses-and-backfire).
   - **Caught lie:** if the guesser went against the claim, the claim was a lie, and the guesser was
     right, the dealer is caught and takes **25s at 100%** straight away. The guesser's turn goes on
     as a correct guess.
5. **Bank:** the dealer takes the whole pot as one vibe and the turn passes to them. They make
   their guesses **while the vibe is still running**.
6. **Push:** go back to step 1 with the next card.

A tie (equal values) is a **Snap**. See [Snap](#snap-ties).

### Pot value

Each correct guess adds `2 + 10 × (1 − p) / p` seconds, × the Heat multiplier. `p` is the chance
that the guesser's call was right, from the cards still in the deck. Show the odds on screen next to
the card.

| Card (fresh deck) | Odds of the obvious call | Seconds added |
|---|---|---|
| A / K | 94% | 2.6s |
| 3 / J | 78% | 4.8s |
| 5 / 9 | 63% | 7.9s |
| 7 | 47% | 13.3s |

The sim showed that scaling by odds doesn't change who wins: a flat 6s per card gave the same win
rates. Keep the scaling because it makes risky guesses more exciting, not for balance.

### Intensity

Intensity starts at 30% and rises 7% per card in the streak and 5% per Heat level, up to 100%.

### Banking rules

- **Minimum streak:** you need **2 correct guesses** before you can bank, plus 1 more for every 3
  Heat levels. Without this, banking after a single card wins 67% of the time.
- **Knockout:** a banked pot of **50s or more** also costs the dealer a life, as well as the vibe.

### Misses and backfire

- The **danger line** is **15s × the Heat multiplier**, and it's drawn on the pot meter.
- **Miss below the line:** the turn passes. The guesser takes half the pot as a vibe but loses no
  life. This makes the first card or two of a turn free to try.
- **Miss past the line:** the guesser **loses a life**, then takes half the pot.
- **Miss after a Double Down:** the guesser takes the **whole** pot.

Without the danger line, every miss costs a life, and banking as early as possible becomes the
dominant strategy (wins 58–67%).

### Escaping (Space)

Pressing Space during any vibe stops it, costs **1 life**, and makes you pay the **escape price**:
a forfeit card shown face up for as long as the vibe runs. See [Forfeits](#forfeits). On your last
life, escaping means you lose, so hold on.

## Mirror

You **earn** a Mirror by holding on through a banked pot that was at least half your comfort level,
without escaping. In practice: a pot of 25s or more, banked at 50% intensity or higher. You can hold
**one at a time**.

**Using it:** when a pot is banked on you, play Mirror and the **banker takes the same vibe at the
same moment**, on the same countdown. The first player to press Space loses a life, stops it for
both, and also pays the other player's escape price. If nobody presses, both just take it.

In 3-player, Mirror pulls **every** player into the same vibe, and the first to break loses.

From the sim: about 0.75 Mirrors are played per game and they decide 13% of all lives lost. They
give the tougher player about 3 percentage points of extra win rate. They're rare and dramatic, so
keep them as they are.

## Double Down

Once per turn, after the guesser chooses Push and before the next claim, the dealer can **double the
pot**. If the guesser then banks, the dealer takes the doubled pot. If the guesser misses, they take
the whole doubled pot instead of half.

In the sim, with the dealer doubling whenever the next card's odds were below 75%, it happened about
5 times per game, which is too often. **Limit it to once per player per Heat level.**

## Snap (ties)

When the next card ties the current one, both players take the current pot at once, at the current
intensity, and the turn passes. There's no life cost unless someone escapes. Ties come up on about 6%
of draws, or 1–2 times a game.

## Heat

Heat goes up by 1 every 2 turns, which is once per full round.

| Heat | Pot multiplier | Intensity bonus | Forfeit tier |
|---|---|---|---|
| 0–1 (turns 1–3) | ×1.0–1.2 | +0–5% | Tier 1 |
| 2–4 (turns 4–9) | ×1.4–1.8 | +10–20% | Tier 2 |
| 5+ (turns 10+) | ×2.0+ | +25%+ | Tier 3 |

A 5-life game ends at about Heat 6, so the end is always tier 3.

**Last Orders:** at **9 minutes**, Heat jumps to maximum and the danger line drops to 0, so the
next miss costs a life. The game ends within a turn or two. The sim can't model slow players, so
this is the safeguard for the 10-minute target.

## Winning

- **Last player with lives left wins.** In 3-player, the order players are knocked out sets the
  places.
- **Tapping out** counts as losing with 0 lives.
- **Lives:** default **5**. The lobby can offer 3 (about 6 min) and 7 (about 13 min).

## Forfeits

### Principles

These come from what has worked in Vipers & Vines, Beat the Dealer and Wildcard:

1. **Every forfeit follows from a choice:** a push, a bluff, a call or an escape. No coin flips, and
   nothing based on who has the most lives.
2. **The price is visible before the decision.** The escape price is face up while you decide.
3. **Three speeds, so play doesn't stop:**
   - **Instant:** 15 seconds or less.
   - **Lingering:** runs during play and ends on a Hi-Lo event (a bank, a miss, a 7, a Snap, or a
     number of cards).
   - **Tab:** edges and claim-later items, settled at the end.
4. **Heat sets the tier.**
5. **The other player picks from 2 drawn cards.** Vipers & Vines' redraw vote also applies.

### Events and their forfeits

Expected counts are per 5-life game, from the sim.

| Event | Per game | Forfeit | Speed |
|---|---|---|---|
| Caught lie | 3.7 | No card. The dealer takes 25s at 100% | Vibe |
| Escape | 3.5 | Pay the **escape price** shown on screen | Instant or lingering |
| Miss past the danger line | 1.5 | The opponent draws 2 and picks one for you | Lingering |
| Knockout | 1.4 | The banker draws 2 and picks one for the victim | Tab |
| Mirror duel lost | 0.7 | Pay the winner's escape price as well as your own | Instant |
| Game end | 1 | See [End of game](#end-of-game) | Tab |

**The escape price** is drawn at the current tier from the instant and lingering cards, and it's
shown on the vibe overlay as soon as a vibe starts. Space now means choosing between the vibe
you're in and the card you can see.

### Limits that keep the game moving

- **One lingering forfeit per player at a time.** If a second one comes up, it goes on the tab.
- **The game tracks forfeits, not the players.** An "Active forfeits" strip under the scorebar
  shows each lingering forfeit with its end condition. It clears itself when the event happens.
- Lingering vibe forfeits change how the game delivers vibes (for example "your next pot is on the
  head"). They don't start a separate vibe. Any separate timer goes through `hardStop.js`, so it
  can't run past its end.

### End of game

- **The loser** pays their whole tab, plus a **tier-3 claim-later forfeit** worth **2 minutes of
  vibe for each life the winner has left**.
- **The winner** pays their own tab too, but can first **move one item from their tab to the
  loser's**.

### Time budget (5 lives)

| Part | Time |
|---|---|
| Card play, about 28 cards at 8s each including the claim | ~4 min |
| Instant forfeits, about 5 at about 20s each | ~2 min |
| Lingering forfeits | run during play |
| Settling the tabs | 2–4 min |
| **Total** | **~10 min** |

### Optional: Loaded Pots (Heat 3+)

Every 3rd correct guess slips a face-down forfeit card into the pot, at most 2 cards. Banking hands
them to the dealer, and a miss past the line hands them to the guesser. This adds about 2–3
forfeits per game, so **set lives to 4** when it's on.

### Forfeit list format

Same as Beat the Dealer and Vipers & Vines: one forfeit per line, `[1]`/`[2]`/`[3]` for the tier,
and dice tokens like `{d6}`. The host's custom lines and the AI list plug in directly. Hi-Lo adds
a speed tag after the tier:

- `[1i]` instant
- `[1l]` lingering
- `[1t]` tab

A line with no speed tag counts as instant. Lingering lines name their end event in words the game
recognizes: `until you bank`, `until you miss`, `until a 7 shows`, `until the next Snap`,
`for the next N cards`, `for the rest of the game`.

### Starter Hi-Lo list

```
# ── Tier 1: instant ──
[1i] 10 star jumps.
[1i] 10 push-ups.
[1i] 10 ball smacks.
[1i] Spank your balls {d6} times.
[1i] Ball smacks equal to the current card's value (picture cards count 10).
[1i] Edge once, right now.
[1i] Edge on the other player's countdown from 10.
[1i] Hold a plank for 20 seconds.
[1i] Say out loud how many lives you have left and what you'll do to the other player when you win.
[1i] The other player names a card value. Ball smacks equal to it.

# ── Tier 1: lingering ──
[1l] Hands behind your back until you bank.
[1l] Stroke until you next bank.
[1l] Kneel for the next 3 cards.
[1l] Edge before your next guess.
[1l] Your next claim as dealer must be the truth.
[1l] Stroke whenever you are the dealer, until you miss.

# ── Tier 2: instant ──
[2i] Edge twice in a row.
[2i] Edge, then 10 push-ups while still on the edge.
[2i] 2d6 ball smacks.
[2i] Hold an edge for 30 seconds.
[2i] 2 pegs, on and off again, for 30 seconds.

# ── Tier 2: lingering ──
[2l] Your next pot is taken on the head.
[2l] Every 7 that shows for the rest of the game: edge.
[2l] 2 pegs until you bank.
[2l] Stroke continuously until you miss.
[2l] You can't Trust a claim for the next 3 cards — you must Call it.
[2l] Every time you push past the danger line until you miss, {d6} ball smacks.
[2l] The other player sets your vibe intensity for your next pot.
[2l] Edge every time a picture card shows, for the next 6 cards.
[2l] You can't escape (Space) until the next Snap.

# ── Tier 2: tab ──
[2t] Owe {d6} edges.
[2t] Owe one edge for every life you have lost this game.
[2t] Owe 60 seconds of stroking at the other player's chosen pace.

# ── Tier 3: instant ──
[3i] Edge three times in a row.
[3i] Hold an edge for 60 seconds.
[3i] Edge with the vibe at 100% on the head.

# ── Tier 3: lingering ──
[3l] The next Snap: you take the whole pot alone, whoever caused it.
[3l] Your banked pots count double against you for the rest of the game.
[3l] Stroke continuously for the rest of the game.
[3l] Every miss for the rest of the game costs an edge, past the line or not.
[3l] Your escape price is doubled for the rest of the game.

# ── Tier 3: tab ──
[3t] Owe 2d6 edges.
[3t] After the game the other player can vibe you for 2 minutes × the value of the card you lost on. Claim at a time of their choosing.
[3t] After the game the other player can make you edge the value of the card you lost on.
[3t] Owe {d6} minutes of vibe under the other player's control, claimed at a time of their choosing.
[3t] +1 day denial.
```

## Simulation results

The scripts were Monte Carlo sims in Node.js with 1,500–20,000 games per configuration, using the
game's `seededRng.js`. Players were modeled with a tolerance (how much seconds × intensity they can
take before escaping) plus random variation from one vibe to the next. The sims can't model reading
a real person or how long real forfeits take, so treat the numbers as directions, not exact values.

### v1 rules (2 players, 1 deck)

| Measured | Result |
|---|---|
| Round length | 51 guesses, about 2.1 min when guessing quickly |
| Vibe time thrown away by misses | 82% |
| Same, if the guesser stalls until each timer nearly runs out | 1% thrown away, but rounds take 8.7 min |
| Average intensity while vibing | 32%, with 77% of vibe time below 50% |
| Forfeit for having the most lives | Taken by the player who held on 100% of the time |

### Getting the rules to balance

Average win rate of each strategy against all the others, where 50% means balanced:

| Rule set | Timid | Mid | Bold | Greedy | Odds only | Gap |
|---|---|---|---|---|---|---|
| Lives lost only by escaping | — | — | — | — | — | **100% stalemate** |
| Every miss costs a life | 58% | 52% | 45% | 39% | 55% | 19 pts |
| Miss costs a life only past a 15s line | 48% | 52% | 51% | 46% | 51% | 7 pts |
| + 50s knockout | 38% | 48% | 56% | 54% | 46% | 19 pts |
| + 50s knockout + minimum streak of 2 | 47% | 49% | 50% | 49% | 49% | 4 pts |

The final row is balanced, but it's balanced because **nothing matters**. A smarter strategy that
adapted to lives and pot size also scored 47–50%. Higher/lower odds are fair whatever you do, so
Bank or Push adds tension without adding skill. Who wins came down to luck and toughness: a player
with 33% more tolerance won 61%.

### Liar's Dealer

Win % of the row player against the column player:

| | Honest, trusting | Bluffer, trusting | Honest, odds | Bluffer, odds | Mixed, reader | Bluffer, reader |
|---|---|---|---|---|---|---|
| **Honest, trusting** | 50% | 20% | 57% | 33% | 33% | 20% |
| **Bluffer, trusting** | 77% | 50% | 28% | 9% | 18% | 11% |
| **Honest, odds** | 42% | 68% | 47% | 71% | 54% | 67% |
| **Bluffer, odds** | 66% | 88% | 22% | 46% | 36% | 48% |
| **Mixed, reader** | 66% | 77% | 42% | 56% | 47% | 57% |
| **Bluffer, reader** | 78% | 88% | 29% | 46% | 37% | 48% |

- "Honest" dealers lie 10% of the time and "bluffers" 50%.
- "Trusting" guessers always follow the claim, and "odds" guessers ignore it.
- A "reader" tracks how often this opponent has lied and weighs that against the card odds.

Results range from 9% to 88%, and the strategies counter each other in a loop. **Trusting** works
against honest dealers. **Playing the odds** beats bluffers. **Bluffing** beats trusting guessers.
**Reading** your opponent stays competitive against all of them. No single strategy wins, so reading
the other player is what decides games.

### Other findings

- **Card counting** made no difference (59% vs 60%). Drop the deck-size setting.
- **Going first** made no difference (47–52%).
- **Comebacks:** with 3 lives, the player who lost the first life won 33% of games. With 5 lives it
  was 40%.

## Implementation notes

- **Hidden information.** Every client builds the same seeded deck, so the guesser's client already
  knows the next card. Liar's Dealer, like v1's Peek, relies on players not reading it. If that
  isn't good enough, have the server deal each card and send the next one only to the dealer, as
  Conquest does with its private `cq_secret_status`. That would be the first Hi-Lo change that
  needs server-side state.
- **New messages:** `HILO_CLAIM` (dealer's claim), `HILO_CALL` (Trust or Call it, replacing
  `HILO_GUESS`), `HILO_BANK`, `HILO_DOUBLE` and `HILO_MIRROR`. Remove the old power-up types. Each
  message needs a relay case in `server/index.js`, because the server relays message types one by
  one.
- **Lobby:** replace the mode, cycles, deck-size, ramp and vibe-target settings with lives
  (3/5/7), Loaded Pots, Last Orders on/off, forfeit lists (built-in, AI, custom lines) and the
  redraw vote.
- **3-player:** the dealer is the player after the guesser in turn order. A banked pot goes to
  both other players, and either can play Mirror.
- **1-player mode:** keep Bank or Push. Banked correct guesses score points, and a miss turns the
  unbanked pot into vibe time on you. There's no dealer, so there's no Liar's Dealer.
