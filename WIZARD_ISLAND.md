# Wizard Island

A 2–3 player card game. Explore 8 islands, collect cards, and defeat the Dark Wizard,
a computer-controlled enemy who roams the islands.

---

## Setup

- 8 islands sit in a circle around the Dark Wizard's tower.
- A **game mode** card is drawn at the start and may change the rules (e.g. Stronger Wizard, Less Inventory). Mode spells can add or replace modes during play; the rules panel lists every mode in force.
- Everyone starts with **0 Attack, 0 Defence, 0 Stamina and no armour**.
- The Dark Wizard starts on a random island with **⚔ 8 Attack · 🛡 9 Defence · 🧥 9 Armour** (Stronger Wizard: +6 Attack and +6 Defence). He has no stamina.

## Winning

- Every hit on the wizard earns a **★ Wizard Mark**. The killing blow earns **3**.
- When he dies, **most marks wins**. A tie goes to the player who killed him. Killing him isn't enough on its own: a player who chipped away all game can out-score the killer.
- **Dawn:** if he's still alive at the end of **turn 40**, he escapes. Everyone except the mark leader draws one last Dark Wizard forfeit.
- *Forfeit Limit* mode: the game ends once 5 Dark Wizard forfeits have been drawn; most marks wins.
- Keep spells still in your hand at the end carry a small penalty, shown on the end screen.

---

## Each Turn

1. **Deal.** Empty islands get a face-down card. Only the card's *type* shows (⚔ 🛡 ❤ 🧥 🔮). At most **3 spell cards** sit on the board at once.
2. **Choose** (45 seconds). Everyone secretly picks an island **within 2 steps round the ring** of where they stand, or the wizard to attack him (needs at least 1 stamina). Islands out of reach are dimmed. This is also when you play Keep spells and drop cards. When the timer runs out, extra cards are dropped and you stay where you are.
3. **Resolve.**
   - Alone on an island → take its card.
   - Two players on one island → island battle; the first hit wins the card. (Three players → free-for-all.)
   - One player attacks the wizard → wizard battle.
   - Two or more attack the wizard → cooperate or betray (below).
4. **The wizard acts** (see *The Dark Wizard*). If he lands on a player, he attacks them.
5. **Cards age.** A card nobody takes stays for **3 turns**, then is swept away (⌛ marks its last turn). Strong cards can be planned for.

---

## Your Hand

- Hold up to **5 cards** of attack, defence, stamina and armour, **in any mix** (some modes and cards change this, between 2 and 8).
- Each stat is the **total** of its cards: two attack cards of +4 and +5 give 9 Attack.
- Some armour adds a bonus (e.g. *Pants +3 Def*), and one defence card gives +3 per piece of armour you wear.
- Hand full? Drop a card to make room, or leave the new one.
- You can discard a card from your hand while choosing where to move (before you confirm your move).
- **Spells** don't take a slot. *Immediate* spells take effect when picked up and are discarded. *Keep* spells stay in your hand until you play them, **while choosing a move**. They take effect when the moves are revealed, in player order. Spells that need a target (a player, an island, a mode) open a chooser.
- Many cards have a **special** printed on them (Bloodlust, Sacrifice, Rapier, Mirror, Thorny…). They work as written; card actions show as buttons during a battle.

| Stat | Start | Set by |
|---|---|---|
| ⚔ Attack | 0 | Sum of attack cards |
| 🛡 Defence | 0 | Sum of defence cards + armour bonuses |
| ❤ Stamina | 0 | Sum of stamina cards (+ bonuses) — swings per fight |
| 🧥 Armour | 0 | Number of armour cards |

---

## Fighting

**A swing:** the attacker rolls 1 to their Attack, the defender rolls 1 to their Defence. The attack must be **higher** to hit. A stat of 0 rolls 0: with 0 Attack you can't hit, and with 0 Defence every swing hits you.

**An exchange** (one press of Roll): the attacker swings, then the defender swings back. Each swing costs the swinger **1 stamina**. With no stamina you can't swing, but you still defend.

**A hit** takes one piece of armour. If you're hit **by the wizard** with no armour left, you draw a **Dark Wizard forfeit**. A hit from another player with no armour left knocks a card out of your hand (and *Naked Hit Edge* adds an edge).

Turns have timers so nobody stalls: a Roll fires itself after 20 seconds, and other choices default after 30.

### Island battle (player vs player)
- Higher Attack swings first (ties: Defence, then Stamina).
- The first hit wins the island card. The fight continues until both are out of stamina.
- If nobody lands a hit (or neither has stamina), a **scramble** (a coin flip) decides who gets the card.

### Attacking the wizard
- You swing, he strikes back, until you run out of stamina or retreat.
- When you hit him, earn a ★ mark and lower one of his stats by 1: Attack, Defence or Armour.
- Once his armour is **0**, the next hit **kills him and wins the game**.

### When the wizard lands on you (ambush)
- He strikes first, then you get one swing back if you have stamina. Then he moves on.
- If *No Surrender* or *Endless Battle* is in play, it lasts until your stamina runs out.

### Cooperate or betray (two or more at the wizard)
Everyone at the wizard secretly chooses.

| | Cooperate | Betray |
|---|---|---|
| **Cooperate** | One fights with the other's Attack *or* Defence added (the fighter chooses) | The betrayer's stats are added to the wizard |
| **Betray** | — | Each fights him alone, after drawing a forfeit |

With three players, the majority decides (see `planTowerFight` in `wizardIslandGame.js`).

---

## The Dark Wizard

The wizard is a computer player. **He never knows where the players are.**

**He wanders, leaning towards power.** As soon as the islands are dealt, he picks where he'll go at the end of the turn. Every island has a baseline chance, nudged up by the card on it: an island's weight is `8 + min(8, lure)`, so the strongest card at most doubles an island's odds. He isn't following anyone.

| Card | Lure |
|---|---|
| Attack / Defence | its value |
| Stamina | value × 2 |
| Armour | 4 (+ half its defence bonus); Ghost Armour 1 |
| Spell | 3 (keep) / 2 (immediate) |
| Empty island | 0 |

He always moves to a new island and never to a locked one. The board shows each island's pull as a purple glow with 0–3 orbiting sparks. In simulation he picks the top-value island about a quarter of the time (it was about half under the old `2 + lure²` weighting), and lands on a player in about 1 move in 5.

- **Grace:** for the first 3 turns he's still waking up and won't attack anyone he lands on.
- **Summons** (Summon Wizard spells, Mercy) override his choice.
- **Rage** (the *Wizard Rage* spell): +20 to all his stats, but the rage kills him after 3 more battles. Whoever fights the third battle lands the killing blow (shown on the tower).

**Premonition** (spell) marks his next island for you alone, for 3 turns.

### Wizard's Whisper
Sometimes he casts a whisper **instead of moving**:
- Never before turn 3, never twice within 3 turns, and only a 1-in-4 chance when allowed.
- He picks 2 random islands (3 with three players). Anyone standing on one gets a vibe in a **random pattern for 20–75 seconds**, plus a private **🙏 Mercy** button. Nobody else is told.
- Pressing Mercy stops your vibe. The **first** press (the server decides who was first) draws the wizard to that player's island at the end of the next turn, where he ambushes as normal.
- He doesn't move or ambush on a turn he casts, and won't cast again while a Mercy summons is waiting.

---

## Dark Wizard Forfeits

Drawn when you're hit by the wizard with no armour, or when you betray at the tower. Everyone sees the forfeit; the victim taps *I'll do it*, the others *Seen*, and play continues once everyone has tapped.

---

## Board

| Element | Meaning |
|---|---|
| Card art on an island | Card type available (only the type is shown) |
| Purple glow + sparks | How strongly the island pulls the wizard |
| Dashed outline | Island is empty |
| ✕ over a card | Island is locked |
| 🧙 figure above an island | The Dark Wizard |
| Red ring around the tower | Tap to attack the wizard |
| 👁 dashed circle | Premonition: where he's heading |
| Glowing token | You |
| Faded token | Your choice, waiting for the others |

---

## Multiplayer Notes (for developers)

Every client simulates the whole game from the shared seed. Only choices travel over the network:
- `wi_dest_ready / wi_dest_go`: island choices.
- `wi_battle_roll_ready / wi_battle_roll_go`: roll gating.
- `wi_wizard_stat`: the stat lowered on a hit.
- `wi_cooperate_choice / wi_cooperate_reveal`: tower choices.
- `wi_coop_combine`: the fighter's attack/defence pick.
- `wi_inv_sync`: keeps every copy of a player's hand identical, so stats and dice match on every screen. `card`: the whole hand after a pickup (what was dropped when full). `manual`: only what left the hand: cards discarded (`drop`) and spells played (`played`). A whole-hand snapshot sent mid-battle could undo armour the others had already knocked off. Each player's syncs are applied in the order they were sent.
- Cards discarded by choice wait in `pendingDiscard` and join the discard pile at the next turn reveal on every client, so a client that is a step behind can't reshuffle a different deck.
- `wi_mercy / wi_mercy_go`: the server relays only the first Mercy for each whisper.
- `wi_spell_play` carries an `arg` (target player, island, mode or card list). Every client queues it and applies it at the next `wi_dest_go`, sorted by player key then play order, so it doesn't matter which message arrived first.
- `wi_inv_sync` `card` carries the collector's `choice` for an immediate spell that needs a target. Every client applies the effect after the sync.
- `wi_action`: press-ups (queued for the reveal), the Locator's tracking, and in-battle card actions (`sacrifice`, `bloodlust`, `testosterone`). Battle actions carry the battle's `seq` and are buffered until that battle is open on the receiving client.

Anything that changes shared state must be decided from state every client updates at the same moment. Never base it on when a message happened to arrive.
