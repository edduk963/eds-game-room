import { rngInt } from './seededRng.js';

// ── Island layout (8 islands in a circle) ─────────────────────────────────
export const ISLANDS = [
  { name: 'Sandy Beach',   pos: [0.48, 0.06] },  // 0 — top
  { name: 'Volcano Peak',  pos: [0.79, 0.20] },  // 1 — upper-right
  { name: 'Rocky Desert',  pos: [0.84, 0.52] },  // 2 — right
  { name: 'Dark Earth',    pos: [0.74, 0.82] },  // 3 — lower-right
  { name: 'Green Forest',  pos: [0.48, 0.90] },  // 4 — bottom
  { name: 'Dark Swamp',    pos: [0.18, 0.78] },  // 5 — lower-left
  { name: 'Flower Forest', pos: [0.12, 0.48] },  // 6 — left
  { name: 'Gray Peaks',    pos: [0.24, 0.16] },  // 7 — upper-left
];
export const WIZARD_POS = [0.50, 0.50];

// ── Card data (from the physical .pcio game) ───────────────────────────────

export const ATTACK_CARDS = [
  { type: 'attack', value: 3, label: '+3 Attack', description: '' },
  { type: 'attack', value: 4, label: '+4 Attack', description: '' },
  { type: 'attack', value: 5, label: '+5 Attack (Bloodlust)', description: 'Edge once to increase your attack by 1 for this battle.' },
  { type: 'attack', value: 5, label: '+5 Attack', description: 'Sacrifice Armour to double this attack for one battle.' },
  { type: 'attack', value: 5, label: '+5 Attack', description: '' },
  { type: 'attack', value: 6, label: '+6 Attack', description: '' },
  { type: 'attack', value: 8, label: '+8 Attack', description: 'Edge every time you take a hit during this battle.' },
  { type: 'attack', value: 8, label: '+8 Attack (Broken Sword)', description: 'Return this card to the deck after one battle.' },
  { type: 'attack', value: 8, label: '+8 Attack', description: 'Any hits you take during your attack = 120 seconds of vibe for you.' },
  { type: 'attack', value: 1, label: 'Rapier (+1)', description: 'Each consecutive successful hit is worth +1 extra (stacks).' },
  { type: 'attack', value: 8, label: '8 Attack', description: 'If you run out of armour you must stroke continuously until you collect new armour.' },
];

export const DEFENCE_CARDS = [
  { type: 'defence', value: 3, label: '+3 Defence', description: '' },
  { type: 'defence', value: 3, label: '+3 Defence per Armour', description: '+3 × the amount of Armour you have.', perArmour: true },
  { type: 'defence', value: 4, label: '+4 Defence', description: '' },
  { type: 'defence', value: 5, label: '+5 Defence', description: '' },
  { type: 'defence', value: 6, label: '+6 Defence', description: 'On a hit, make opponent spank based on the number they rolled.' },
  { type: 'defence', value: 8, label: '+8 Defence', description: 'All your armour breaks on the first hit.' },
  { type: 'defence', value: 8, label: '+8 Defence (Mirror)', description: 'Mirror: You also do any forfeit the other player must do.' },
  { type: 'defence', value: 4, label: '+4 Defence (Adaptive)', description: 'No armour: takes 2 extra inventory slots, gives +10 defence & +10 attack instead.' },
];

export const STAMINA_CARDS = [
  { type: 'stamina', value: 1, label: '+1 Stamina', description: '' },
  { type: 'stamina', value: 2, label: '+2 Stamina', description: '' },
  { type: 'stamina', value: 3, label: '+3 Stamina', description: '' },
  { type: 'stamina', value: 1, label: '+1 Stamina', description: 'Do 20 press-ups for a bonus +1 stamina.' },
  { type: 'stamina', value: 3, label: '+3 Stamina', description: 'Wear the vibe for 3 min per fight, opponent controls.', vibeDurationMs: 180000, vibeController: 'other' },
  { type: 'stamina', value: 1, label: '+1 Stamina (Testosterone)', description: 'Edge during battle to regain 1 stamina (once per battle).' },
];

export const ARMOUR_CARDS = [
  { type: 'armour', value: 1, label: 'Underwear', description: '+1 Armour' },
  { type: 'armour', value: 1, label: 'Pants', description: '+1 Armour' },
  { type: 'armour', value: 1, label: 'Shirt', description: '+1 Armour' },
  { type: 'armour', value: 1, label: 'Hat', description: '+1 Armour' },
  { type: 'armour', value: 1, label: 'Pants +3 Def', description: '+1 Armour, +3 Defence bonus.', defenceBonus: 3 },
  { type: 'armour', value: 0, label: 'Ghost Armour', description: 'Looks like a shirt but counts as nothing.' },
  { type: 'armour', value: 1, label: 'Thorny Armour', description: 'Attacker takes 1 damage every time you are hit.' },
  { type: 'armour', value: 1, label: 'Underwear +5 Def', description: '+1 Armour, +5 Defence bonus.', defenceBonus: 5 },
  { type: 'armour', value: 1, label: 'Shirt +2 Def', description: '+1 Armour, +2 Defence bonus.', defenceBonus: 2 },
  { type: 'armour', value: 1, label: 'Shirt +2 Def +1 Stam', description: '+1 Armour, +2 Defence bonus, +1 Stamina bonus.', defenceBonus: 2, staminaBonus: 1 },
];

export const SPELL_CARDS = [
  // Immediate spells
  { type: 'spell', timing: 'immediate', name: 'Edge Order', description: 'Immediately make the other player edge d3 times.' },
  { type: 'spell', timing: 'immediate', name: 'Exercise', description: 'Immediately make the other player complete 2 minutes of naked exercise.' },
  { type: 'spell', timing: 'immediate', name: 'Pegs', description: 'Immediately make the other player put on d3 pegs.' },
  { type: 'spell', timing: 'immediate', name: 'Expose Hand', description: 'Immediately show all your cards to the other player — they can swap any cards they wish.' },
  { type: 'spell', timing: 'immediate', name: 'Clothing Transfer', description: 'Immediately give one item of clothing you are wearing to the other player.' },
  { type: 'spell', timing: 'immediate', name: 'Vibe 5 Minutes', description: 'Make the other player wear the vibe for 5 minutes while you control.', vibeDurationMs: 300000, vibeController: 'other' },
  { type: 'spell', timing: 'immediate', name: 'Nothing', description: 'Nothing happens.' },
  { type: 'spell', timing: 'immediate', name: 'Return Cards', description: 'Immediately return 3 cards of your choice to the deck.' },
  { type: 'spell', timing: 'immediate', name: 'Card Steal', description: 'The other player randomly picks 2 of your cards to return to the deck.' },
  { type: 'spell', timing: 'immediate', name: 'Naked Edge', description: 'Any player who is naked must edge. If no one is naked, all edge once.' },
  { type: 'spell', timing: 'immediate', name: 'Island Lockout', description: 'Immediately pick one island that will be cut off for the rest of the game.' },
  { type: 'spell', timing: 'immediate', name: 'Wizard Rush', description: 'Both players immediately move to the dark wizard and battle for as long as stamina lasts.' },
  { type: 'spell', timing: 'immediate', name: 'Summon Wizard (Me)', description: 'The dark wizard is immediately drawn to your location.' },
  { type: 'spell', timing: 'immediate', name: 'Summon Wizard (Enemy)', description: 'The dark wizard is immediately drawn to the other player\'s position.' },
  { type: 'spell', timing: 'immediate', name: 'No Surrender', description: 'For the rest of the game all battles last until all stamina on both sides is gone.' },
  { type: 'spell', timing: 'immediate', name: 'Bloodlust Quest', description: 'Engage in 3 battles in the next 4 rounds or lose all your cards, activating any spells.' },
  { type: 'spell', timing: 'immediate', name: 'Vibe Edge', description: 'Vibe-edge the other player for 5 minutes. Gain 1 stamina per edge. If they orgasm you lose all your cards.', vibeDurationMs: 300000, vibeController: 'other' },
  { type: 'spell', timing: 'immediate', name: 'Endless Battle', description: 'For the rest of the game all battles last as long as there is stamina for either player.' },
  { type: 'spell', timing: 'immediate', name: 'Halving (Islands 1–4)', description: 'For 5 turns players and the dark wizard can only move to islands 1–4.' },
  { type: 'spell', timing: 'immediate', name: 'Inventory Boost', description: 'Both players gain one inventory slot.' },
  { type: 'spell', timing: 'immediate', name: 'Inventory Reduce', description: 'Both players lose one inventory slot.' },
  { type: 'spell', timing: 'immediate', name: 'Naked Hit Edge', description: 'For the rest of the game a hit against a naked player will make them edge.' },
  { type: 'spell', timing: 'immediate', name: 'Hard Order', description: 'You must remain hard for 10 minutes. If the other player finds you soft, you lose armour.' },
  { type: 'spell', timing: 'immediate', name: 'Head Vibe Permanent', description: 'For the rest of the game all vibe forfeits will be on the head.' },
  { type: 'spell', timing: 'immediate', name: 'Armour Burns', description: 'For the rest of the game lost armour will be burnt.' },
  { type: 'spell', timing: 'immediate', name: 'Wizard Power Up', description: 'Increase all the wizard\'s stats by 1.' },
  { type: 'spell', timing: 'immediate', name: 'Cooperation Spell', description: 'Both players cooperate — see Cooperation rules.' },
  { type: 'spell', timing: 'immediate', name: 'Vibe Pulse', description: 'Immediately trigger a 5-second vibe pulse on the other player\'s device.' },
  { type: 'spell', timing: 'immediate', name: 'Double Mode', description: 'Pick a new game mode. If it does not contradict the current mode, play both.' },
  // Held spells
  { type: 'spell', timing: 'held', name: 'Vibe Control', description: 'Make the other player wear the vibe for d6 × 30 seconds. If held at game end, you wear it for d6 × 5 min.' },
  { type: 'spell', timing: 'held', name: 'Follow Orders', description: 'Make the other player follow your instructions on how to play for 3 turns.' },
  { type: 'spell', timing: 'held', name: 'Major Edge', description: 'Make the other player edge d6 times.' },
  { type: 'spell', timing: 'held', name: 'Double Clothing', description: 'Pick an item of clothing — while holding this you may wear two of that item.' },
  { type: 'spell', timing: 'held', name: 'Full Battle', description: 'Until your next attack on the dark wizard, ALL your battles last until all stamina is used.' },
  { type: 'spell', timing: 'held', name: 'Preview Island', description: 'For one round you can preview a card before moving, then return it to the deck.' },
  { type: 'spell', timing: 'held', name: 'Clairvoyance', description: 'Play at any time to examine any card currently in play or in a player\'s hand.' },
  { type: 'spell', timing: 'held', name: 'Summon Wizard (Them)', description: 'At any time, draw the dark wizard to the other player\'s location.' },
  { type: 'spell', timing: 'held', name: 'Locator Spell', description: 'When played, the other player must tell you which space they are moving to for 3 rounds.' },
  { type: 'spell', timing: 'held', name: 'Halving Spell', description: 'When played, all players and the dark wizard can only go to islands 1–4 for 3 turns.' },
  { type: 'spell', timing: 'held', name: 'Collector', description: 'For 3 turns you may only collect spell cards or battle the wizard.' },
  { type: 'spell', timing: 'held', name: 'Armour Burn Held', description: 'Both players burn their armour. If held at game end, draw 1 dark wizard spell per armour item.' },
  { type: 'spell', timing: 'held', name: 'Wizard Reset', description: 'Return the dark wizard to original strength. If held at game end, draw one dark wizard spell.' },
  { type: 'spell', timing: 'held', name: 'Stat Merge', description: 'Add your stats to another player or the dark wizard for the duration of your stamina.' },
  { type: 'spell', timing: 'held', name: 'Wizard Armour Boost', description: 'Give all armour cards on the board to the dark wizard. If held at game end, draw a dark wizard spell.' },
  { type: 'spell', timing: 'held', name: 'Disarm Attack', description: 'Play against a defeated player to remove all their attack cards.' },
  { type: 'spell', timing: 'held', name: 'Disarm Defence', description: 'Play against a defeated player to remove all their defence cards.' },
  { type: 'spell', timing: 'held', name: 'Full Disarm', description: 'Play against a defeated player to remove all their attack and defence cards.' },
  { type: 'spell', timing: 'held', name: 'Strip Cards', description: 'Remove all of a defeated player\'s cards, activating any play-later spells.' },
  { type: 'spell', timing: 'held', name: 'Nothing Stings', description: 'For the rest of the game, anyone who picks up a Nothing card must edge.' },
  { type: 'spell', timing: 'held', name: 'Head Vibe', description: 'Make the other player\'s next vibe task placed on the head.' },
  { type: 'spell', timing: 'held', name: 'Premonition', description: 'See where the wizard is headed before the other player, lasts 3 turns.' },
  { type: 'spell', timing: 'held', name: 'Hard Check', description: 'The other player must remain hard for 10 minutes. If you find them soft, they lose armour.' },
  { type: 'spell', timing: 'held', name: 'Mode Change', description: 'Pick a new game mode and replace an existing one.' },
  { type: 'spell', timing: 'held', name: 'Armour Burns Held', description: 'For the rest of the game lost armour will be burnt.' },
  { type: 'spell', timing: 'held', name: 'Spell Lock', description: 'The other player can only draw spell cards for 4 turns.' },
  { type: 'spell', timing: 'held', name: 'Mirror Spell', description: 'Make the other player repeat a spell or forfeit you must do.' },
  { type: 'spell', timing: 'held', name: 'Deflect', description: 'Deflect any forfeit or spell to the other player.' },
  { type: 'spell', timing: 'held', name: 'Wizard Rage', description: 'Put the wizard into rage (+20 attack/defence/armour). Rage ends — killing the wizard — after 3 battles.' },
  { type: 'spell', timing: 'held', name: 'Delayed Punishment', description: 'The other player wears the vibe for 10 minutes at an intensity of your choice.', vibeDurationMs: 600000, vibeController: 'other' },
  { type: 'spell', timing: 'held', name: 'Double Mode Held', description: 'Pick another game mode — if it doesn\'t conflict, play both.' },
  { type: 'spell', timing: 'held', name: 'Island 6 Refuge', description: 'Move to island 6 for d6 turns. You may collect cards.' },
  { type: 'spell', timing: 'held', name: 'Wizard Summons Held', description: 'Both players move to the dark wizard and battle him for at least two fights.' },
];

export const MODIFIER_CARDS = [
  { name: 'Normal', description: 'Play until the dark wizard is defeated. The winner chooses one of his remaining spells for the other player.' },
  { name: 'Edge Game', description: 'Any orgasm not directly caused by a wizard spell will result in all players\' cards being burnt.' },
  { name: 'Cum Game', description: 'All vibe time ×3. If you make a player orgasm, the dark wizard is immediately drawn to that space.' },
  { name: 'Timed Islands', description: 'The island is sinking — every 10 turns a random island will be closed.' },
  { name: 'Cum to Victory', description: 'If you make the other player orgasm while controlling the vibe, you get +10 attack. If required to edge you choose to cum, gain 10 defence permanently.' },
  { name: 'Forfeit Limit', description: 'Play until 5 dark wizard spells have been drawn. Forfeits can be owed.' },
  { name: 'Stronger Wizard', description: 'Dark wizard starts stronger: 13 attack, 13 defence, 7 armour.' },
  { name: 'Armour Burn Mode', description: 'All armour will be burnt (removed from game) when lost.' },
  { name: 'Less Inventory', description: 'Reduce inventory card limit by 1 (max 4 cards each).' },
  { name: 'Wizard\'s Assistant', description: 'A random player takes on the role of dark wizard\'s assistant for 10 turns. Each hit loses cards; edge when no cards.' },
  { name: 'Countdown', description: 'Every 15 turns both players will move to the dark wizard.' },
  { name: 'Locked Islands', description: 'If the dark wizard lands on the same island twice, that island is locked to all players.' },
];

// Each entry is drawn as a forfeit against the player who lost the armour exchange
// (see drawWizardSpell). vibeDurationMs/vibeController tag the entries that state an
// actual timed vibe-wear session — see SPELL_CARDS above for the same convention.
export const WIZARD_SPELL_POOL = [
  { text: 'Edge once every time you lose all your armour for the rest of the game. Game continues.' },
  { text: 'Spank your balls d6 times each time you take a hit for the rest of the game. Game continues.' },
  { text: 'Edge once for each item of armour the other player currently has. They decide if game continues.' },
  { text: 'Wear the vibe for 5 minutes — other player can only make you edge. Game continues.', vibeDurationMs: 300000, vibeController: null },
  { text: 'You are denied outside games until you\'ve made d3 people cum in a game. Game over.' },
  { text: 'After the game the other player can vibe you for 30 minutes at times of their choice. Game continues.' },
  { text: 'Wear the vibe under control for 10 min. If you do NOT cum then the game continues.', vibeDurationMs: 600000, vibeController: 'other' },
  { text: 'Wear the vibe under control for 10 min. If you cum then the game continues.', vibeDurationMs: 600000, vibeController: 'other' },
  { text: 'Return to the last space you were on and wait there until you collect an armour card. Game continues.' },
  { text: 'The winner can make you edge at any time (including nights) up to 3 times. Game continues.' },
  { text: 'The other player will immediately use the vibe to make you cum and post-cum. Game over.' },
  { text: 'The other player receives an extra life/chance in the next game you play together. Game continues.' },
  { text: 'The other player can design a game for you to play immediately, including rules and forfeits. Game over.' },
  { text: 'Keep this card — if you defeat the wizard, you can assign any dark wizard forfeit to another player. Game continues.' },
  { text: 'The other player will use the vibe to make you cum. Game over. OR play on with no forfeit — if you don\'t defeat the wizard, double the forfeit.' },
  { text: 'You will go on public cam and share a link to the vibe for the audience to control until cum. Game over.' },
  { text: 'The other player can design d3 games for you to play over an agreed period. Game over.' },
  { text: 'The other player can control you to cum at any time (including nights) up to d3 times. Game continues.' },
];

// ── Helpers ────────────────────────────────────────────────────────────────
function shuffle(arr, rng) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rngInt(rng, 0, i);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ── Stat getters ───────────────────────────────────────────────────────────
// Everyone starts at 0 in every stat. Each stat is the TOTAL of the matching cards
// in the hand (two +4 attack cards = 8 Attack), plus any bonuses printed on armour.
export function getArmourCount(player) {
  return player.inventory.filter(c => c.type === 'armour' && c.value > 0).length;
}
export function getAttack(player) {
  return player.inventory.reduce((s, c) => s + (c.type === 'attack' ? c.value : 0), 0);
}
export function getDefence(player) {
  const armour = getArmourCount(player);
  return player.inventory.reduce((s, c) => {
    if (c.type === 'defence') s += c.perArmour ? c.value * armour : c.value;
    return s + (c.defenceBonus || 0);
  }, 0);
}
export function getMaxStamina(player) {
  return player.inventory.reduce((s, c) => s + (c.type === 'stamina' ? c.value : 0) + (c.staminaBonus || 0), 0);
}

// ── Game state factory ─────────────────────────────────────────────────────
// nameC is optional — pass it (3-player sessions carry state.guest2Name) to add a
// third player (key 'C'). Omitting it reproduces the 2-player game exactly.
export function createGameState(seed, rng, nameA, nameB, nameC) {
  // Build and shuffle unified deck
  const allCards = [
    ...ATTACK_CARDS, ...DEFENCE_CARDS, ...STAMINA_CARDS,
    ...ARMOUR_CARDS, ...SPELL_CARDS,
  ].map((card, i) => ({ ...card, _id: i }));
  const deck = shuffle(allCards, rng);

  // Draw game modifier
  const modIdx = rngInt(rng, 0, MODIFIER_CARDS.length - 1);
  const modifier = MODIFIER_CARDS[modIdx];

  // Shuffle wizard spell order
  const wizardSpellOrder = shuffle(WIZARD_SPELL_POOL.map((_, i) => i), rng);

  // Wizard starts at a random island
  const wizStartIsland = rngInt(rng, 0, 7);

  let wizAtk = 7, wizDef = 7, wizArm = 7, maxInventory = 5;
  if (modifier.name === 'Stronger Wizard') { wizAtk = 13; wizDef = 13; wizArm = 7; }
  if (modifier.name === 'Less Inventory') { maxInventory = 4; }

  const gs = {
    phase: 'choosing',
    turn: 0,
    nameA, nameB, nameC: nameC ?? null,
    players: {
      A: makePlayer(nameA, maxInventory),
      B: makePlayer(nameB, maxInventory),
      ...(nameC ? { C: makePlayer(nameC, maxInventory) } : {}),
    },
    wizard: {
      island: wizStartIsland,
      nextIsland: null,   // where he's heading at the end of this turn (see planWizardMove)
      attack: wizAtk, defence: wizDef, armour: wizArm,
      baseAttack: wizAtk, baseDefence: wizDef, baseArmour: wizArm,
      defeated: false, defeatedBy: null,
      armourZero: false,
    },
    islands: Array.from({ length: 8 }, () => ({ card: null, locked: false })),
    deck,
    cardsById: Object.fromEntries(allCards.map(c => [c._id, c])),
    discard: [],
    // Cards a player discarded by choice. They join the discard pile when the next turn
    // is revealed (resolveDestinations), the same moment on every client, however late
    // another client received the discard.
    pendingDiscard: [],
    battleState: null,
    wizardSpellOrder,
    wizardSpellIdx: 0,
    modifier,
    armourBurnsMode: modifier.name === 'Armour Burn Mode',
    activeRules: [],   // rule-changing spells in effect, shown to both/all players
  };

  dealIslands(gs);
  planWizardMove(gs, rng);
  return gs;
}

// ── Player keys present in this game (['A','B'] or ['A','B','C']) ─────────
export function playerKeys(gs) {
  return gs.players.C ? ['A', 'B', 'C'] : ['A', 'B'];
}

function makePlayer(name, maxInventory) {
  return {
    name,
    island: null,       // null = wizard tower / start; 0-7 = island index
    prevIsland: 0,      // last island visited (for retreat)
    inventory: [],      // max maxInventory (attack/defence/stamina/armour cards)
    maxInventory,
    spells: [],         // held spell cards (unlimited)
    forfeitLog: [],
    choiceSubmitted: false,
  };
}

// ── Deal cards to empty island slots ──────────────────────────────────────
export function dealIslands(gs) {
  for (let i = 0; i < 8; i++) {
    if (gs.islands[i].locked || gs.islands[i].card) continue;
    if (gs.deck.length === 0) {
      // Deterministic reshuffle: sort discards by original _id
      gs.deck = [...gs.discard].sort((a, b) => a._id - b._id);
      gs.discard = [];
    }
    if (gs.deck.length > 0) gs.islands[i].card = gs.deck.shift();
  }
}

export function checkRedeal(gs) {
  const hasCard = gs.islands.some(isl => !isl.locked && isl.card);
  if (!hasCard) { dealIslands(gs); return true; }
  return false;
}

// ── End of every round: collect leftover island cards back into the deck,
//    then deal a fresh card to each (unlocked) island.
//    Deterministic (no RNG) so both clients stay in lockstep: leftovers go to
//    the discard pile and fresh cards come off the (seed-shuffled) deck, which
//    reshuffles from the discard when it runs out.
export function redealIslands(gs, rng) {
  for (let i = 0; i < 8; i++) {
    if (gs.islands[i].locked) continue;
    if (gs.islands[i].card) {
      gs.discard.push(gs.islands[i].card);
      gs.islands[i].card = null;
    }
  }
  dealIslands(gs);
  if (rng) planWizardMove(gs, rng);
}

// ── Dark Wizard movement ───────────────────────────────────────────────────
// The wizard never knows where the players are. Instead he is drawn to power: as
// soon as the islands are dealt he picks where he'll go at the end of the turn,
// weighted towards islands holding strong cards. So a juicy card is also the place
// he's most likely to turn up, and players can read that risk from the board.
//
// Weights are whole numbers on purpose: both clients must pick the same island, and
// integer maths is identical in every browser (floating-point Math.pow is not).
export function wizardLure(card) {
  if (!card) return 0;
  switch (card.type) {
    case 'attack':
    case 'defence': return card.value;
    case 'stamina': return card.value * 2;
    case 'armour':  return card.value > 0 ? 4 + Math.floor((card.defenceBonus || 0) / 2) : 1;
    case 'spell':   return card.timing === 'held' ? 3 : 2;
    default:        return 1;
  }
}

// 0 = nothing there, 1 = faint, 2 = strong, 3 = overwhelming — drives the board's
// "dark magic" glow so players can see roughly how strongly each island pulls him.
export function lureLevel(card) {
  const l = wizardLure(card);
  if (l <= 0) return 0;
  if (l < 4) return 1;
  if (l < 7) return 2;
  return 3;
}

function lureWeight(card) {
  const l = wizardLure(card);
  return 2 + l * l;
}

// ── Wizard's Whisper ───────────────────────────────────────────────────────
// Instead of moving, the wizard sometimes casts a whisper over a few islands. Anyone
// standing there gets a random-pattern vibe for a random time and a private Mercy
// button (nobody else is told). The first player to press Mercy draws the wizard to
// their island at the end of the next turn.
// Kept in check: he never casts in the first 2 turns, never twice within 3 turns,
// only a 1-in-4 chance when allowed, he doesn't move (so no ambush) on a turn he
// casts, and he won't cast while a Mercy summons is still waiting.
export const WHISPER_CHANCE = 25;       // percent, when allowed
export const WHISPER_COOLDOWN = 3;      // turns between casts
export function decideWizardAction(gs, rng) {
  const w = gs.wizard;
  if (w.defeated) return { type: 'move' };
  const allowed = gs.turn >= 3
    && gs.turn - (gs.lastWhisperTurn ?? -99) >= WHISPER_COOLDOWN
    // Only state every client updates at the same moment (mercySummons is set when the
    // turn's moves are revealed). pendingMercy arrives over the network at a different
    // time on each client, so it must never affect this decision.
    && gs.mercySummons == null;
  if (!allowed) return { type: 'move' };
  if (rngInt(rng, 1, 100) > WHISPER_CHANCE) return { type: 'move' };
  const open = gs.islands.map((_, i) => i).filter(i => !gs.islands[i].locked);
  const count = Math.min(open.length, playerKeys(gs).length === 3 ? 3 : 2);
  const islands = [];
  const pool = [...open];
  for (let n = 0; n < count; n++) islands.push(pool.splice(rngInt(rng, 0, pool.length - 1), 1)[0]);
  const durationMs = rngInt(rng, 20, 75) * 1000;
  gs.lastWhisperTurn = gs.turn;
  gs.whisperId = gs.turn;
  return { type: 'whisper', islands, durationMs, id: gs.turn };
}

// He always moves on (never stays put) and never goes to a locked island.
export function planWizardMove(gs, rng) {
  const w = gs.wizard;
  if (w.defeated) { w.nextIsland = null; return; }
  const open = gs.islands.map((_, i) => i).filter(i => !gs.islands[i].locked && i !== w.island);
  const pool = open.length ? open : [w.island];
  const weights = pool.map(i => lureWeight(gs.islands[i].card));
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rngInt(rng, 0, total - 1);
  let pick = pool[pool.length - 1];
  for (let j = 0; j < pool.length; j++) {
    if (r < weights[j]) { pick = pool[j]; break; }
    r -= weights[j];
  }
  w.nextIsland = pick;
}

// ── Round resolution: takes each player's destination choice ──────────────
// dest: 0-7 (island index) or 'wizard'. destC is only read when gs.players.C exists —
// passing it for a 2-player game is a no-op, so 2-player callers are unaffected.
export function resolveDestinations(gs, destA, destB, destC) {
  const keys = playerKeys(gs);
  if (gs.pendingDiscard?.length) { gs.discard.push(...gs.pendingDiscard); gs.pendingDiscard = []; }
  const dests = { A: destA, B: destB, C: destC };

  keys.forEach(key => {
    const dest = dests[key];
    if (typeof dest === 'number') {
      gs.players[key].prevIsland = dest;
      gs.players[key].island = dest;
    } else {
      // Attacking the wizard: walk to the island he's standing on. prevIsland is left
      // alone so a retreat goes back to where you came from.
      gs.players[key].island = gs.wizard.island;
    }
    gs.players[key].choiceSubmitted = false;
  });
  gs.turn++;

  const events = [];
  const inBattle = new Set();

  // Wizard tower: 2+ players landing there together triggers cooperate/betray —
  // exactly today's 2-player rule when it's 2, majority rules when it's 3 (see
  // planTowerFight). Exactly one player alone just gets a normal solo attack.
  const atWizard = keys.filter(k => dests[k] === 'wizard');
  if (atWizard.length >= 2) {
    events.push({ type: 'cooperate_or_betray', players: atWizard });
    atWizard.forEach(k => inBattle.add(k));
  } else if (atWizard.length === 1) {
    events.push({ type: 'wizard_battle', player: atWizard[0] });
    inBattle.add(atWizard[0]);
  }

  // Islands: group everyone (not already at the wizard) by destination island.
  // 2+ sharing an island battle for the card — a free-for-all when all 3 land there,
  // otherwise identical to today's 2-player pvp rule for that pair.
  const islandGroups = {};
  keys.forEach(k => {
    if (atWizard.includes(k)) return;
    const dest = dests[k];
    if (typeof dest !== 'number') return;
    (islandGroups[dest] ??= []).push(k);
  });
  Object.entries(islandGroups).forEach(([islandIdx, group]) => {
    if (group.length >= 2) {
      events.push({ type: 'pvp_battle', island: Number(islandIdx), players: group });
      group.forEach(k => inBattle.add(k));
    }
  });

  keys.forEach(key => {
    if (inBattle.has(key)) return;
    const dest = dests[key];
    if (typeof dest !== 'number') return;
    if (gs.islands[dest]?.card) events.push({ type: 'island_card', player: key, island: dest });
  });

  gs.phase = 'resolving';
  return events;
}

// ── Tower majority rules (see WIZARD_ISLAND.md) ────────────────────────────
// choices: { [playerKey]: 'cooperate' | 'betray' } for everyone currently at the
// wizard tower (exactly the 2 or 3 keys from a 'cooperate_or_betray' event).
// Returns a plan describing how the fight(s) against the wizard proceed:
//   coop_duo / coop_group        — cooperators merge stats and fight together
//   betray_all                   — everyone fights solo, each drawing a spell first
//   one_betrays                  — (2p only) betrayer sides with the wizard vs the cooperator
//   coop_duo_plus_betrayer       — 2 cooperate (merged) vs a wizard boosted by the betrayer
//   betray_duo_plus_cooperator   — 2 betray (solo + spell each), 1 cooperates solo, unboosted
export function planTowerFight(choices) {
  const keys = Object.keys(choices);
  if (keys.length <= 2) {
    const [k1, k2] = keys;
    if (choices[k1] === 'cooperate' && choices[k2] === 'cooperate') return { type: 'coop_duo', cooperators: [k1, k2] };
    if (choices[k1] === 'betray' && choices[k2] === 'betray') return { type: 'betray_all', betrayers: [k1, k2] };
    const betrayer = choices[k1] === 'betray' ? k1 : k2;
    const cooperator = betrayer === k1 ? k2 : k1;
    return { type: 'one_betrays', betrayer, cooperator };
  }
  const cooperators = keys.filter(k => choices[k] === 'cooperate');
  const betrayers = keys.filter(k => choices[k] === 'betray');
  if (cooperators.length === 3) return { type: 'coop_group', cooperators };
  if (betrayers.length === 3) return { type: 'betray_all', betrayers };
  if (cooperators.length === 2) return { type: 'coop_duo_plus_betrayer', cooperators, betrayer: betrayers[0] };
  return { type: 'betray_duo_plus_cooperator', betrayers, cooperator: cooperators[0] };
}

// ── Wizard moves to his planned island after the turn ─────────────────────
// attacksPlayer: first player found on the wizard's new island. attacksPlayers: everyone
// found there (more than one is only possible with a 3rd player on the board).
export function moveWizardAfterTurn(gs, rng) {
  const from = gs.wizard.island;
  if (gs.wizard.defeated) return { from, island: from, attacksPlayer: null, attacksPlayers: [] };
  let target = gs.wizard.nextIsland;
  let summoned = null;
  // A player who begged for Mercy draws him straight to their island.
  if (gs.mercySummons != null && gs.players[gs.mercySummons]) {
    summoned = gs.mercySummons;
    const isl = gs.players[summoned].island;
    if (typeof isl === 'number') target = isl;
    gs.mercySummons = null;
  }
  // The plan was made when the islands were dealt; re-plan if that island has since
  // been locked (or no plan exists).
  if (target === null || target === undefined || gs.islands[target]?.locked) {
    planWizardMove(gs, rng);
    target = gs.wizard.nextIsland;
  }
  const newIsland = target ?? from;
  gs.wizard.island = newIsland;
  gs.wizard.nextIsland = null;
  const attacksPlayers = playerKeys(gs).filter(k => gs.players[k].island === newIsland);
  return { from, island: newIsland, summoned, attacksPlayer: attacksPlayers[0] ?? null, attacksPlayers };
}

// ── Collect island card ────────────────────────────────────────────────────
export function collectIslandCard(gs, islandIdx) {
  const isl = gs.islands[islandIdx];
  if (!isl?.card) return null;
  const card = isl.card;
  isl.card = null;
  return card;
}

// ── Add card to player (returns action descriptor) ─────────────────────────
// action: 'spell_added' (held spell kept in hand) | 'spell_immediate' (takes effect now,
// never kept) | 'added' | 'full' (hand already holds maxInventory cards — the owner
// chooses what to drop, then broadcasts the result with applyInventorySync).
// Armour, attack, defence and stamina all share the one hand of maxInventory cards, in
// any mix; spells don't count towards it.
export function addCardToPlayer(player, card) {
  if (card.type === 'spell') {
    if (card.timing === 'held') {
      if (!player.spells.some(c => c._id === card._id)) player.spells.push(card);
      return { action: 'spell_added' };
    }
    return { action: 'spell_immediate' };
  }
  // Already applied by an earlier inventory sync from this card's owner.
  if (player.inventory.some(c => c._id === card._id)) return { action: 'added' };
  if (player.inventory.length >= player.maxInventory) return { action: 'full', newCard: card };
  player.inventory.push(card);
  return { action: 'added' };
}

// Make another player's hand match what their own client says it is after picking up
// a card (they chose what to drop when full). Anything that left the hand goes to the
// discard pile, following the same rules as the owner's own client: lost armour is
// burnt in armour-burn mode, while a skipped new card (pendingCard) is always just
// discarded.
export function applyInventorySync(gs, key, invIds, spellIds, pendingCard) {
  const p = gs.players[key];
  if (!p) return;
  const before = [...p.inventory, ...(pendingCard && !p.inventory.includes(pendingCard) ? [pendingCard] : [])];
  const keep = new Set(invIds);
  p.inventory = invIds.map(id => gs.cardsById[id]).filter(Boolean);
  before.forEach(c => {
    if (keep.has(c._id)) return;
    if (c !== pendingCard && gs.armourBurnsMode && c.type === 'armour') return;
    gs.discard.push(c);
  });
  if (Array.isArray(spellIds)) p.spells = spellIds.map(id => gs.cardsById[id]).filter(Boolean);
}

// Another player discarded cards by choice (dropIds) and/or played held spells
// (playedIds). Discards wait in pendingDiscard, exactly as on the owner's client
// (discardFromInventory with deferred); played spells leave the game.
export function applyHandRemoval(gs, key, dropIds, playedIds) {
  const p = gs.players[key];
  if (!p) return;
  dropIds.forEach(id => {
    const idx = p.inventory.findIndex(c => c._id === id);
    if (idx >= 0) discardFromInventory(gs, key, idx, true);
  });
  playedIds.forEach(id => {
    const idx = p.spells.findIndex(c => c._id === id);
    if (idx >= 0) p.spells.splice(idx, 1);
  });
}

// deferred: a discard by choice, held in pendingDiscard until the next turn reveal.
export function discardFromInventory(gs, playerKey, cardIdx, deferred = false) {
  const player = gs.players[playerKey];
  if (cardIdx < 0 || cardIdx >= player.inventory.length) return null;
  const [removed] = player.inventory.splice(cardIdx, 1);
  if (!gs.armourBurnsMode || removed.type !== 'armour') (deferred ? (gs.pendingDiscard ??= []) : gs.discard).push(removed);
  return removed;
}

// ── Battle: setup ──────────────────────────────────────────────────────────
// type: 'pvp' | 'wizard'
// playerKey: who fights the wizard (solo wizard battles)
// islandIdx: island card at stake (pvp)
// combatants: for pvp, the 2 keys (or 3 for a free-for-all) contesting the island.
// opts.ambush: the wizard landed on this player — he swings first, and the fight is a
//   single exchange unless opts.endless (a "battles last until stamina runs out" rule).
export function startBattle(gs, type, playerKey, islandIdx, combatants, opts = {}) {
  if (type === 'pvp') {
    const keys = combatants || ['A', 'B'];

    if (keys.length >= 3) {
      // Free-for-all: turn order by Attack, tie-break Defence then Stamina (desc).
      const order = [...keys].sort((k1, k2) => {
        const p1 = gs.players[k1], p2 = gs.players[k2];
        if (getAttack(p2) !== getAttack(p1)) return getAttack(p2) - getAttack(p1);
        if (getDefence(p2) !== getDefence(p1)) return getDefence(p2) - getDefence(p1);
        return getMaxStamina(p2) - getMaxStamina(p1);
      });
      gs.battleState = {
        type, mode: 'ffa', combatants: keys, islandIdx: islandIdx ?? null,
        order, attackerKey: order[0], targetKey: null,
        round: 0, cardWinner: null, log: [],
        ended: false, winner: null, retreated: false, pendingWizardHit: false,
        staminaLeft: null,
      };
      gs.phase = 'battle';
      return;
    }

    // Two players: the higher Attack goes first (tie-break Defence, then Stamina).
    const [k1, k2] = keys;
    const p1 = gs.players[k1], p2 = gs.players[k2];
    let firstAttacker;
    const a1 = getAttack(p1), a2 = getAttack(p2);
    if (a1 !== a2) firstAttacker = a1 > a2 ? k1 : k2;
    else {
      const d1 = getDefence(p1), d2 = getDefence(p2);
      if (d1 !== d2) firstAttacker = d1 > d2 ? k1 : k2;
      else firstAttacker = getMaxStamina(p1) >= getMaxStamina(p2) ? k1 : k2;
    }
    gs.battleState = {
      type, combatants: keys, islandIdx: islandIdx ?? null,
      attackerKey: firstAttacker,
      round: 0, cardWinner: null, log: [],
      ended: false, winner: null, retreated: false, pendingWizardHit: false,
      staminaLeft: { [k1]: getMaxStamina(p1), [k2]: getMaxStamina(p2) },
      staminaMax: { [k1]: getMaxStamina(p1), [k2]: getMaxStamina(p2) },
    };
    gs.phase = 'battle';
    return;
  }

  // Wizard battle, one player (A, B or C).
  const stam = getMaxStamina(gs.players[playerKey]);
  gs.battleState = {
    type, playerKey, islandIdx: islandIdx ?? null,
    attackerKey: opts.ambush ? 'wizard' : playerKey,
    ambush: !!opts.ambush, endless: !!opts.endless,
    round: 0, cardWinner: null, log: [],
    ended: false, winner: null, retreated: false, pendingWizardHit: false,
    staminaLeft: { [playerKey]: stam },
    staminaMax: { [playerKey]: stam },
  };
  gs.phase = 'battle';
}

// ── Tower: merged-force wizard battle for 2 or 3 cooperators (3-player games) ──
export function startGroupWizardBattle(gs, groupKeys) {
  const totalStamina = groupKeys.reduce((sum, k) => sum + getMaxStamina(gs.players[k]), 0);
  gs.battleState = {
    type: 'wizard', groupKeys, playerKey: null, islandIdx: null,
    attackerKey: groupKeys[0], ambush: false, endless: false,
    round: 0, cardWinner: null, log: [],
    ended: false, winner: null, retreated: false, pendingWizardHit: false,
    staminaLeft: { GROUP: totalStamina },
    staminaMax: { GROUP: totalStamina },
  };
  gs.phase = 'battle';
}

// True when a rule in play says every battle lasts until stamina runs out.
export function battlesAreEndless(gs) {
  return (gs.activeRules || []).some(r => r.name === 'No Surrender' || r.name === 'Endless Battle');
}

// ── Battle: dice ───────────────────────────────────────────────────────────
// One swing: the attacker rolls 1..Attack, the defender rolls 1..Defence, and the
// attack must be strictly higher to hit. A stat of 0 rolls 0, so 0 Attack can never
// hit and 0 Defence is always hit. Always uses exactly two rng values, which keeps
// every client's dice in step.
export function rollSwing(rng, atkStat, defStat) {
  const a = rngInt(rng, 1, Math.max(1, atkStat));
  const d = rngInt(rng, 1, Math.max(1, defStat));
  const atkRoll = atkStat > 0 ? a : 0;
  const defRoll = defStat > 0 ? d : 0;
  return { atkRoll, defRoll, atkStat, defStat, hit: atkRoll > defRoll };
}

// A landed hit takes one armour. With no armour left: a hit from the Dark Wizard
// means drawing a Dark Wizard forfeit; a hit from another player just lands (and
// the "Naked Hit Edge" rule, if in play, is shown by the screen).
function hitPlayer(gs, key, byWizard, events, attackerKey) {
  const p = gs.players[key];
  const idx = p.inventory.findIndex(c => c.type === 'armour' && c.value > 0);
  if (idx >= 0) {
    const removed = p.inventory.splice(idx, 1)[0];
    if (!gs.armourBurnsMode) gs.discard.push(removed);
    events.push({ type: 'armour_lost', player: key, card: removed });
  } else if (byWizard) {
    events.push({ type: 'wizard_spell_draw', player: key, winner: 'wizard' });
  } else {
    events.push({ type: 'naked_hit', player: key, by: attackerKey });
  }
}

// ── Battle: one exchange ───────────────────────────────────────────────────
// Every Roll is one exchange: the attacker swings, then the defender retaliates.
// Each swing costs the swinger 1 stamina, and with no stamina left you can't swing
// (you still defend). Returns { logEntry, events[] }; logEntry.swings lists each swing.
export function doBattleRound(gs, rng) {
  const bs = gs.battleState;
  if (!bs || bs.ended) return null;
  if (bs.type === 'pvp' && bs.mode === 'ffa') return doBattleRoundFFA(gs, rng);
  if (bs.type === 'pvp') return doPvpExchange(gs, rng);
  return doWizardExchange(gs, rng);
}

// Island duel. The first player to land a hit wins the island card; the fight carries
// on until both are out of stamina.
function doPvpExchange(gs, rng) {
  const bs = gs.battleState;
  bs.round++;
  const [k1, k2] = bs.combatants;
  const first = bs.attackerKey;
  const second = first === k1 ? k2 : k1;
  const swings = [];
  const events = [];

  for (const [s, t] of [[first, second], [second, first]]) {
    if (bs.staminaLeft[s] <= 0) { swings.push({ by: s, vs: t, skipped: true }); continue; }
    bs.staminaLeft[s]--;
    const sw = rollSwing(rng, getAttack(gs.players[s]), getDefence(gs.players[t]));
    swings.push({ by: s, vs: t, ...sw });
    if (sw.hit) {
      if (!bs.cardWinner) bs.cardWinner = s;
      hitPlayer(gs, t, false, events, s);
    }
  }

  const logEntry = { round: bs.round, type: 'exchange', swings, staminaLeft: { ...bs.staminaLeft } };
  if (bs.staminaLeft[k1] <= 0 && bs.staminaLeft[k2] <= 0) {
    bs.ended = true; bs.winner = bs.cardWinner;
  }
  bs.log.push(logEntry);
  return { logEntry, events };
}

// Player (or a cooperating group) vs the Dark Wizard. The wizard has no stamina:
// - The player attacked him: player swings, wizard retaliates, until the player is out
//   of stamina or retreats.
// - He landed on the player (ambush): he swings, the player retaliates once if they
//   have stamina, and he moves on — unless battles are endless, in which case it goes
//   on until the player's stamina runs out.
// A hit on him sets pendingWizardHit; the hitter then picks a stat to lower
// (reduceWizardStat). A hit when his armour is already 0 kills him.
function doWizardExchange(gs, rng) {
  const bs = gs.battleState;
  bs.round++;
  const keys = bs.groupKeys || [bs.playerKey];
  const side = bs.groupKeys ? 'GROUP' : bs.playerKey;
  const order = bs.ambush ? ['wizard', 'player'] : ['player', 'wizard'];
  const swings = [];
  const events = [];

  for (const who of order) {
    if (bs.ended) break;
    const atk = keys.reduce((s, k) => s + getAttack(gs.players[k]), 0) + (bs._coopAtkBoost ?? 0);
    const def = keys.reduce((s, k) => s + getDefence(gs.players[k]), 0) + (bs._coopDefBoost ?? 0);
    if (who === 'player') {
      if (bs.staminaLeft[side] <= 0) { swings.push({ by: side, vs: 'wizard', skipped: true }); continue; }
      bs.staminaLeft[side]--;
      const sw = rollSwing(rng, atk, gs.wizard.defence);
      swings.push({ by: side, vs: 'wizard', ...sw });
      if (sw.hit) {
        if (gs.wizard.armour === 0) {
          killWizard(gs, bs.groupKeys ? keys.slice() : bs.playerKey);
          events.push({ type: 'wizard_killed', player: keys[0], ...(bs.groupKeys ? { group: keys } : {}) });
        } else {
          bs.pendingWizardHit = true;
          events.push({ type: 'player_hits_wizard', player: keys[0], ...(bs.groupKeys ? { group: keys } : {}) });
        }
      }
    } else {
      const sw = rollSwing(rng, gs.wizard.attack, def);
      swings.push({ by: 'wizard', vs: side, ...sw });
      if (sw.hit) keys.forEach(k => hitPlayer(gs, k, true, events));
    }
  }

  const logEntry = { round: bs.round, type: 'exchange', swings, staminaLeft: { ...bs.staminaLeft } };
  if (!bs.ended) {
    if (bs.ambush && !bs.endless) { bs.ended = true; bs.winner = null; }
    else if (bs.staminaLeft[side] <= 0) { bs.ended = true; bs.winner = 'wizard'; }
  }
  bs.log.push(logEntry);
  return { logEntry, events };
}

// Island free-for-all between all 3 players: turn order rotates through bs.order; the
// current attacker picks a target (bs.targetKey) before rolling. The first landed hit
// wins the card and ends the battle; a miss passes the attack to the next player.
function doBattleRoundFFA(gs, rng) {
  const bs = gs.battleState;
  bs.round++;
  const atk = bs.attackerKey;
  const def = bs.targetKey;
  const sw = rollSwing(rng, getAttack(gs.players[atk]), getDefence(gs.players[def]));
  const logEntry = { round: bs.round, type: 'exchange', swings: [{ by: atk, vs: def, ...sw }] };
  const events = [];

  if (sw.hit) {
    bs.cardWinner = atk;
    bs.ended = true;
    bs.winner = atk;
    events.push({ type: 'ffa_hit', attacker: atk, defender: def });
  } else {
    const order = bs.order;
    const idx = order.indexOf(atk);
    bs.attackerKey = order[(idx + 1) % order.length];
    bs.targetKey = null;
    // Nobody can ever hit (everyone has 0 Attack): stop after a full lap.
    if (bs.round >= order.length && order.every(k => getAttack(gs.players[k]) <= 0)) {
      bs.ended = true; bs.winner = null;
    }
  }

  bs.log.push(logEntry);
  return { logEntry, events };
}

// ── Wizard stat reduction (after player_hits_wizard event) ─────────────────
export function reduceWizardStat(gs, stat) {
  const w = gs.wizard;
  if (stat === 'armour') w.armour = Math.max(0, w.armour - 1);
  else if (stat === 'attack') w.attack = Math.max(1, w.attack - 1);
  else if (stat === 'defence') w.defence = Math.max(1, w.defence - 1);
  w.armourZero = w.armour === 0;
  if (gs.battleState) gs.battleState.pendingWizardHit = false;
  return { stat, newValue: w[stat], armourZero: w.armourZero };
}

export function killWizard(gs, playerKey) {
  gs.wizard.defeated = true;
  gs.wizard.defeatedBy = playerKey;
  if (gs.battleState) { gs.battleState.ended = true; gs.battleState.winner = playerKey; }
}

export function retreatFromBattle(gs) {
  if (!gs.battleState) return;
  gs.battleState.ended = true;
  gs.battleState.retreated = true;
  gs.battleState.winner = gs.battleState.cardWinner;
}

// ── Dark wizard spell draw ─────────────────────────────────────────────────
// Returns the full pool entry (not just its text) so callers can see vibeDurationMs /
// vibeController and automate "wear the vibe" forfeits instead of leaving them as text.
export function drawWizardSpell(gs, victimKey) {
  const idx = gs.wizardSpellOrder[gs.wizardSpellIdx % gs.wizardSpellOrder.length];
  gs.wizardSpellIdx++;
  const spell = WIZARD_SPELL_POOL[idx];
  gs.players[victimKey].forfeitLog.push({ text: spell.text, turn: gs.turn });
  return spell;
}

// ── Win condition ──────────────────────────────────────────────────────────
export function checkWinCondition(gs) {
  if (gs.wizard.defeated) return { winner: gs.wizard.defeatedBy, reason: 'The Dark Wizard is defeated!' };
  return null;
}
