import { rngInt } from './seededRng.js';

// Every client runs this whole game from the same seed. Anything here that changes
// shared state must be called at the same moment, in the same order, on every client,
// and may only use the shared rng (never Math.random) so the dice stay in step.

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

// ── Tuning ─────────────────────────────────────────────────────────────────
export const MOVE_RANGE = 2;         // islands you can travel round the ring in one turn
export const CARD_LIFETIME = 3;      // turns an uncollected card stays before it's swept away
export const MAX_BOARD_SPELLS = 3;   // most spell cards face-up on the board at once
export const GRACE_TURNS = 3;        // the wizard doesn't ambush anyone in turns 1–3
export const DAWN_TURN = 40;         // at the end of this turn the wizard escapes
export const KILL_MARKS = 3;         // Wizard Marks for the killing blow (each hit is 1)
export const REFUGE_ISLAND = 5;      // "Island 6" in the card text
export const ASSISTANT_TURNS = 10;
export const MAX_HAND = 8, MIN_HAND = 2;

// ── Card data (from the physical .pcio game) ───────────────────────────────
// `special` names a card rule the engine enforces. `extra` cards (the plain ones) get a
// second copy in the deck, so stat cards aren't buried under spells.

export const ATTACK_CARDS = [
  { type: 'attack', value: 3, label: '+3 Attack', description: '' },
  { type: 'attack', value: 4, label: '+4 Attack', description: '' },
  { type: 'attack', value: 5, label: '+5 Attack (Bloodlust)', description: 'Once per battle: edge to get +1 Attack for that battle.', special: 'bloodlust' },
  { type: 'attack', value: 5, label: '+5 Attack', description: 'Once per battle: sacrifice a piece of armour to double this card (+5 more) for that battle.', special: 'sacrifice' },
  { type: 'attack', value: 5, label: '+5 Attack', description: '' },
  { type: 'attack', value: 6, label: '+6 Attack', description: '' },
  { type: 'attack', value: 8, label: '+8 Attack', description: 'Edge every time you take a hit.', special: 'edgeOnHit' },
  { type: 'attack', value: 8, label: '+8 Attack (Broken Sword)', description: 'Returns to the deck after one battle.', special: 'broken' },
  { type: 'attack', value: 8, label: '+8 Attack', description: 'Any hit you take while you are the attacker = 120 seconds of vibe for you.', special: 'vibeOnHit' },
  { type: 'attack', value: 1, label: 'Rapier (+1)', description: 'Each hit in a row in the same battle adds +1 Attack (stacks).', special: 'rapier' },
  { type: 'attack', value: 8, label: '8 Attack', description: 'If you run out of armour you must stroke continuously until you collect new armour.', special: 'strokeNaked' },
];

export const DEFENCE_CARDS = [
  { type: 'defence', value: 3, label: '+3 Defence', description: '' },
  { type: 'defence', value: 3, label: '+3 Defence per Armour', description: '+3 × the amount of Armour you have.', perArmour: true },
  { type: 'defence', value: 4, label: '+4 Defence', description: '' },
  { type: 'defence', value: 5, label: '+5 Defence', description: '' },
  { type: 'defence', value: 6, label: '+6 Defence', description: 'When a player hits you, they spank themselves as many times as they rolled.', special: 'spankOnHit' },
  { type: 'defence', value: 8, label: '+8 Defence', description: 'All your armour breaks on the first hit.', special: 'shatter' },
  { type: 'defence', value: 8, label: '+8 Defence (Mirror)', description: 'Mirror: You also do any forfeit the other player must do.', special: 'mirror' },
  { type: 'defence', value: 4, label: '+4 Defence (Adaptive)', description: 'With no armour it takes 3 hand slots and gives +10 Defence and +10 Attack instead.', special: 'adaptive' },
];

export const STAMINA_CARDS = [
  { type: 'stamina', value: 1, label: '+1 Stamina', description: '', extra: true },
  { type: 'stamina', value: 2, label: '+2 Stamina', description: '', extra: true },
  { type: 'stamina', value: 3, label: '+3 Stamina', description: '', extra: true },
  { type: 'stamina', value: 1, label: '+1 Stamina', description: 'Do 20 press-ups for a bonus +1 stamina (once).', special: 'pressups' },
  { type: 'stamina', value: 3, label: '+3 Stamina', description: 'Wear the vibe for 3 min per fight, opponent controls.', vibeDurationMs: 180000, vibeController: 'other' },
  { type: 'stamina', value: 1, label: '+1 Stamina (Testosterone)', description: 'Once per battle: edge to regain 1 stamina.', special: 'testosterone' },
];

export const ARMOUR_CARDS = [
  { type: 'armour', value: 1, label: 'Underwear', description: '+1 Armour', extra: true },
  { type: 'armour', value: 1, label: 'Pants', description: '+1 Armour', extra: true },
  { type: 'armour', value: 1, label: 'Shirt', description: '+1 Armour', extra: true },
  { type: 'armour', value: 1, label: 'Hat', description: '+1 Armour', extra: true },
  { type: 'armour', value: 1, label: 'Pants +3 Def', description: '+1 Armour, +3 Defence bonus.', defenceBonus: 3 },
  { type: 'armour', value: 0, label: 'Ghost Armour', description: 'Looks like a shirt but counts as nothing.' },
  { type: 'armour', value: 1, label: 'Thorny Armour', description: 'Whoever hits you takes 1 damage back (the wizard loses 1 armour).', special: 'thorny' },
  { type: 'armour', value: 1, label: 'Underwear +5 Def', description: '+1 Armour, +5 Defence bonus.', defenceBonus: 5 },
  { type: 'armour', value: 1, label: 'Shirt +2 Def', description: '+1 Armour, +2 Defence bonus.', defenceBonus: 2 },
  { type: 'armour', value: 1, label: 'Shirt +2 Def +1 Stam', description: '+1 Armour, +2 Defence bonus, +1 Stamina bonus.', defenceBonus: 2, staminaBonus: 1 },
];

// `target`: what the player picks when the spell takes effect —
//   'other' another player (picked only with 3 players), 'island', 'mode',
//   'otherOrWizard', 'naked' (another player with no armour), 'cards' (up to 3 of your own).
// `local`: only changes what the caster sees, so it takes effect at once.
export const SPELL_CARDS = [
  // Immediate spells (take effect when picked up)
  { type: 'spell', timing: 'immediate', name: 'Edge Order', target: 'other', description: 'Immediately make the other player edge d3 times.' },
  { type: 'spell', timing: 'immediate', name: 'Exercise', target: 'other', description: 'Immediately make the other player complete 2 minutes of naked exercise.' },
  { type: 'spell', timing: 'immediate', name: 'Pegs', target: 'other', description: 'Immediately make the other player put on d3 pegs.' },
  { type: 'spell', timing: 'immediate', name: 'Expose Hand', description: 'Immediately show all your cards to the other players.' },
  { type: 'spell', timing: 'immediate', name: 'Clothing Transfer', target: 'other', description: 'Immediately give one item of clothing you are wearing to the other player. Your first armour card goes to their hand.' },
  { type: 'spell', timing: 'immediate', name: 'Vibe 5 Minutes', target: 'other', description: 'Make the other player wear the vibe for 5 minutes while you control.', vibeDurationMs: 300000, vibeController: 'other' },
  { type: 'spell', timing: 'immediate', name: 'Nothing', description: 'Nothing happens.' },
  { type: 'spell', timing: 'immediate', name: 'Return Cards', target: 'cards', description: 'Immediately return up to 3 cards of your choice to the deck.' },
  { type: 'spell', timing: 'immediate', name: 'Card Steal', description: '2 random cards from your hand are returned to the deck.' },
  { type: 'spell', timing: 'immediate', name: 'Naked Edge', description: 'Any player who is naked must edge. If no one is naked, all edge once.' },
  { type: 'spell', timing: 'immediate', name: 'Island Lockout', target: 'island', description: 'Immediately pick one island that will be cut off for the rest of the game.' },
  { type: 'spell', timing: 'immediate', name: 'Wizard Rush', description: 'Everyone immediately moves to the dark wizard and battles him for as long as stamina lasts (no stamina: he strikes once).' },
  { type: 'spell', timing: 'immediate', name: 'Summon Wizard (Me)', description: 'The dark wizard is drawn to your island at the end of this turn.' },
  { type: 'spell', timing: 'immediate', name: 'Summon Wizard (Enemy)', target: 'other', description: 'The dark wizard is drawn to the other player\'s island at the end of this turn.' },
  { type: 'spell', timing: 'immediate', name: 'No Surrender', description: 'For the rest of the game all battles last until all stamina on both sides is gone.' },
  { type: 'spell', timing: 'immediate', name: 'Bloodlust Quest', description: 'Engage in 3 battles in the next 4 rounds or lose all your cards.' },
  { type: 'spell', timing: 'immediate', name: 'Vibe Edge', target: 'other', description: 'Vibe-edge the other player for 5 minutes. Gain 1 stamina per edge. If they orgasm you lose all your cards.', vibeDurationMs: 300000, vibeController: 'other' },
  { type: 'spell', timing: 'immediate', name: 'Endless Battle', description: 'For the rest of the game all battles last as long as there is stamina for either player.' },
  { type: 'spell', timing: 'immediate', name: 'Halving (Islands 1–4)', description: 'For 5 turns players and the dark wizard can only move to islands 1–4.' },
  { type: 'spell', timing: 'immediate', name: 'Inventory Boost', description: 'Every player gains one hand slot.' },
  { type: 'spell', timing: 'immediate', name: 'Inventory Reduce', description: 'Every player loses one hand slot (drop down before your next move).' },
  { type: 'spell', timing: 'immediate', name: 'Naked Hit Edge', description: 'For the rest of the game a hit against a naked player will make them edge.' },
  { type: 'spell', timing: 'immediate', name: 'Hard Order', description: 'You must remain hard for 10 minutes. If the other player finds you soft, you lose armour.' },
  { type: 'spell', timing: 'immediate', name: 'Head Vibe Permanent', description: 'For the rest of the game all vibe forfeits will be on the head.' },
  { type: 'spell', timing: 'immediate', name: 'Armour Burns', description: 'For the rest of the game lost armour will be burnt.' },
  { type: 'spell', timing: 'immediate', name: 'Wizard Power Up', description: 'Increase all the wizard\'s stats by 1.' },
  { type: 'spell', timing: 'immediate', name: 'Cooperation Spell', description: 'The next time players meet at the wizard, everyone must cooperate.' },
  { type: 'spell', timing: 'immediate', name: 'Vibe Pulse', target: 'other', description: 'Immediately trigger a 5-second vibe pulse on the other player\'s device.' },
  { type: 'spell', timing: 'immediate', name: 'Double Mode', target: 'mode', description: 'Pick a new game mode. If it does not contradict the current mode, play both.' },
  // Held spells (kept in hand; played while choosing a move, and take effect when moves are revealed)
  { type: 'spell', timing: 'held', name: 'Vibe Control', target: 'other', description: 'Make the other player wear the vibe for d6 × 30 seconds. If held at game end, you wear it for d6 × 5 min.' },
  { type: 'spell', timing: 'held', name: 'Follow Orders', target: 'other', description: 'Make the other player follow your instructions on how to play for 3 turns.' },
  { type: 'spell', timing: 'held', name: 'Major Edge', target: 'other', description: 'Make the other player edge d6 times.' },
  { type: 'spell', timing: 'held', name: 'Double Clothing', description: 'Pick an item of clothing — you may wear two of that item.' },
  { type: 'spell', timing: 'held', name: 'Full Battle', description: 'Until your next attack on the dark wizard, ALL your battles last until all stamina is used.' },
  { type: 'spell', timing: 'held', name: 'Preview Island', local: true, description: 'For this turn you see every island\'s exact card.' },
  { type: 'spell', timing: 'held', name: 'Clairvoyance', local: true, description: 'Look at every card on the board and in every player\'s hand.' },
  { type: 'spell', timing: 'held', name: 'Summon Wizard (Them)', target: 'other', description: 'Draw the dark wizard to the other player\'s island at the end of this turn.' },
  { type: 'spell', timing: 'held', name: 'Locator Spell', target: 'other', description: 'For 3 rounds, you see where the other player is moving as soon as they choose.' },
  { type: 'spell', timing: 'held', name: 'Halving Spell', description: 'For 3 turns, all players and the dark wizard can only go to islands 1–4.' },
  { type: 'spell', timing: 'held', name: 'Collector', target: 'other', description: 'For 3 turns the other player may only collect spell cards (other cards stay on the island).' },
  { type: 'spell', timing: 'held', name: 'Armour Burn Held', description: 'Every player burns all their armour. If held at game end, draw 1 dark wizard spell per armour item.' },
  { type: 'spell', timing: 'held', name: 'Wizard Reset', description: 'Return the dark wizard to his original strength. If held at game end, draw one dark wizard spell.' },
  { type: 'spell', timing: 'held', name: 'Stat Merge', target: 'otherOrWizard', description: 'Add your attack and defence to another player or the dark wizard for this turn.' },
  { type: 'spell', timing: 'held', name: 'Wizard Armour Boost', description: 'Every armour card on the board goes to the dark wizard (+1 armour each). If held at game end, draw a dark wizard spell.' },
  { type: 'spell', timing: 'held', name: 'Disarm Attack', target: 'naked', description: 'Play against a player with no armour: remove all their attack cards.' },
  { type: 'spell', timing: 'held', name: 'Disarm Defence', target: 'naked', description: 'Play against a player with no armour: remove all their defence cards.' },
  { type: 'spell', timing: 'held', name: 'Full Disarm', target: 'naked', description: 'Play against a player with no armour: remove all their attack and defence cards.' },
  { type: 'spell', timing: 'held', name: 'Strip Cards', target: 'naked', description: 'Play against a player with no armour: remove all their cards and held spells.' },
  { type: 'spell', timing: 'held', name: 'Nothing Stings', description: 'For the rest of the game, anyone who picks up a Nothing card must edge.' },
  { type: 'spell', timing: 'held', name: 'Head Vibe', target: 'other', description: 'Make the other player\'s next vibe task placed on the head.' },
  { type: 'spell', timing: 'held', name: 'Premonition', local: true, description: 'See where the wizard is headed before the other player, lasts 3 turns.' },
  { type: 'spell', timing: 'held', name: 'Hard Check', target: 'other', description: 'The other player must remain hard for 10 minutes. If you find them soft, they lose armour.' },
  { type: 'spell', timing: 'held', name: 'Mode Change', target: 'mode', description: 'Pick a new game mode to replace the current one.' },
  { type: 'spell', timing: 'held', name: 'Armour Burns Held', description: 'For the rest of the game lost armour will be burnt.' },
  { type: 'spell', timing: 'held', name: 'Spell Lock', target: 'other', description: 'For 4 turns the other player can only collect spell cards.' },
  { type: 'spell', timing: 'held', name: 'Mirror Spell', target: 'other', description: 'The next forfeit you must do, the other player must do too.' },
  { type: 'spell', timing: 'held', name: 'Deflect', target: 'other', description: 'The next forfeit you must do goes to the other player instead.' },
  { type: 'spell', timing: 'held', name: 'Wizard Rage', description: 'Put the wizard into a rage (+20 attack/defence/armour). After 3 battles the rage kills him: whoever fought the third battle lands the killing blow.' },
  { type: 'spell', timing: 'held', name: 'Delayed Punishment', target: 'other', description: 'The other player wears the vibe for 10 minutes at an intensity of your choice.', vibeDurationMs: 600000, vibeController: 'other' },
  { type: 'spell', timing: 'held', name: 'Double Mode Held', target: 'mode', description: 'Pick another game mode — if it doesn\'t conflict, play both.' },
  { type: 'spell', timing: 'held', name: 'Island 6 Refuge', description: 'Move to island 6 for d6 turns. The wizard can\'t land there, and you may collect cards.' },
  { type: 'spell', timing: 'held', name: 'Wizard Summons Held', description: 'This turn every player with stamina is drawn to the dark wizard and must battle him.' },
];

export const MODIFIER_CARDS = [
  { name: 'Normal', description: 'Play until the dark wizard is defeated or escapes at dawn.' },
  { name: 'Edge Game', description: 'Any orgasm not directly caused by a wizard spell will result in all players\' cards being burnt.' },
  { name: 'Cum Game', description: 'All vibe time ×3. If you make a player orgasm, the dark wizard is drawn to that space.' },
  { name: 'Timed Islands', description: 'The island is sinking — every 10 turns a random island closes.' },
  { name: 'Cum to Victory', description: 'If you make the other player orgasm while controlling the vibe, you get +10 attack. If required to edge you choose to cum, gain 10 defence permanently.' },
  { name: 'Forfeit Limit', description: 'The game ends once 5 dark wizard forfeits have been drawn. Most Wizard Marks wins.' },
  { name: 'Stronger Wizard', description: 'Dark wizard is stronger: +6 attack and +6 defence.' },
  { name: 'Armour Burn Mode', description: 'All armour will be burnt (removed from game) when lost.' },
  { name: 'Less Inventory', description: 'Every player has one hand slot fewer (4 instead of 5).' },
  { name: 'Wizard\'s Assistant', description: 'A random player serves the wizard for 10 turns: each hit they take also knocks a card from their hand, or makes them edge if they have none.' },
  { name: 'Countdown', description: 'Every 15 turns, everyone is drawn to the dark wizard.' },
  { name: 'Locked Islands', description: 'If the dark wizard lands on the same island twice, that island is locked to all players.' },
];
const MODE_CONFLICTS = [['Edge Game', 'Cum Game'], ['Edge Game', 'Cum to Victory']];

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
const d = (rng, n) => rngInt(rng, 1, n);

export function playerKeys(gs) {
  return gs.players.C ? ['A', 'B', 'C'] : ['A', 'B'];
}
export function otherKeysOf(gs, key) { return playerKeys(gs).filter(k => k !== key); }
// The "other player" a spell means: the chosen one, or the only other player.
function otherOf(gs, key, arg) {
  return (typeof arg === 'string' && arg !== key && gs.players[arg]) ? arg : otherKeysOf(gs, key)[0];
}
function hasSpecial(p, s) { return p.inventory.some(c => c.special === s); }
export function hasMode(gs, name) { return gs.modes.some(m => m.name === name); }
function nameOf(gs, k) { return gs.players[k]?.name ?? '?'; }

// A card leaving play: lost armour is burnt (gone for good) in armour-burn mode.
function loseCard(gs, c) {
  if (!(gs.armourBurnsMode && c.type === 'armour')) gs.discard.push(c);
}

// ── Stat getters ───────────────────────────────────────────────────────────
// Everyone starts at 0 in every stat. Each stat is the TOTAL of the matching cards
// in the hand (two +4 attack cards = 8 Attack), plus bonuses printed on armour and any
// effect lasting this turn (Stat Merge).
export function getArmourCount(player) {
  return player.inventory.filter(c => c.type === 'armour' && c.value > 0).length;
}
export function getAttack(player) {
  const naked = getArmourCount(player) === 0;
  return player.inventory.reduce((s, c) => {
    if (c.type === 'attack') return s + c.value;
    if (c.special === 'adaptive' && naked) return s + 10;
    return s;
  }, 0) + (player.fx?.tempAtk || 0);
}
export function getDefence(player) {
  const armour = getArmourCount(player);
  return player.inventory.reduce((s, c) => {
    if (c.type === 'defence') {
      if (c.special === 'adaptive' && armour === 0) s += 10;
      else s += c.perArmour ? c.value * armour : c.value;
    }
    return s + (c.defenceBonus || 0);
  }, 0) + (player.fx?.tempDef || 0);
}
export function getMaxStamina(player) {
  return player.inventory.reduce((s, c) => s + (c.type === 'stamina' ? c.value + (c.bonusStamina || 0) : 0) + (c.staminaBonus || 0), 0);
}
// Slots the hand takes: the Adaptive card takes 3 while you have no armour.
export function handSize(player) {
  const naked = getArmourCount(player) === 0;
  return player.inventory.reduce((n, c) => n + (c.special === 'adaptive' && naked ? 3 : 1), 0);
}
export function handOverflow(player) { return Math.max(0, handSize(player) - player.maxInventory); }

export function wizAttack(gs) { return Math.max(1, gs.wizard.attack + (gs.wizard.tempAtk || 0)); }
export function wizDefence(gs) { return Math.max(1, gs.wizard.defence + (gs.wizard.tempDef || 0)); }

// ── Game state factory ─────────────────────────────────────────────────────
// nameC is optional — pass it (3-player sessions carry state.guest2Name) to add a
// third player (key 'C').
export function createGameState(seed, rng, nameA, nameB, nameC) {
  const base = [...ATTACK_CARDS, ...DEFENCE_CARDS, ...STAMINA_CARDS, ...ARMOUR_CARDS, ...SPELL_CARDS];
  const allCards = [...base, ...base.filter(c => c.extra)].map((card, i) => ({ ...card, _id: i }));
  const deck = shuffle(allCards, rng);

  const modIdx = rngInt(rng, 0, MODIFIER_CARDS.length - 1);
  const wizardSpellOrder = shuffle(WIZARD_SPELL_POOL.map((_, i) => i), rng);
  const wizStartIsland = rngInt(rng, 0, 7);

  const gs = {
    phase: 'choosing',
    turn: 0,
    nameA, nameB, nameC: nameC ?? null,
    players: {
      A: makePlayer(nameA),
      B: makePlayer(nameB),
      ...(nameC ? { C: makePlayer(nameC) } : {}),
    },
    wizard: {
      island: wizStartIsland,
      nextIsland: null,   // where he's heading at the end of this turn (see planWizardMove)
      attack: 8, defence: 9, armour: 9,
      baseAttack: 8, baseDefence: 9, baseArmour: 9,
      tempAtk: 0, tempDef: 0,
      defeated: false, defeatedBy: null,
      armourZero: false,
    },
    islands: Array.from({ length: 8 }, () => ({ card: null, locked: false, age: 0 })),
    deck,
    cardsById: Object.fromEntries(allCards.map(c => [c._id, c])),
    discard: [],
    // Cards a player discarded by choice. They join the discard pile when the next turn
    // is revealed (resolveDestinations), the same moment on every client.
    pendingDiscard: [],
    battleState: null,
    battleSeq: 0,
    wizardSpellOrder,
    wizardSpellIdx: 0,
    modes: [],
    modifier: MODIFIER_CARDS[modIdx],
    armourBurnsMode: false,
    activeRules: [],   // rule-changing spells in effect, shown to every player
    marks: { A: 0, B: 0, ...(nameC ? { C: 0 } : {}) },
    halved: 0,          // turns left of "islands 1–4 only"
    summonTarget: null, // a spell drew the wizard to this player for the end of the turn
    forceCoop: false,
    rage: null,
    assistant: null, assistantUntil: 0,
    wizardVisits: Array(8).fill(0),
  };
  addMode(gs, modIdx, rng);

  dealIslands(gs, rng);
  planWizardMove(gs, rng);
  return gs;
}

function makePlayer(name) {
  return {
    name,
    island: null,       // null = wizard tower / start; 0-7 = island index
    prevIsland: 0,      // last island visited (for retreat)
    inventory: [],      // attack/defence/stamina/armour cards, up to maxInventory slots
    maxInventory: 5,
    spells: [],         // held spell cards (unlimited)
    forfeitLog: [],
    choiceSubmitted: false,
    fx: {
      spellLock: 0, collector: 0, refuge: 0,   // turns left
      locatedBy: null, located: 0,
      fullBattle: false, deflect: null, mirror: null, quest: null,
      tempAtk: 0, tempDef: 0,
    },
  };
}

// ── Game modes ─────────────────────────────────────────────────────────────
// A game starts with one mode; Double Mode adds a second and Mode Change swaps one.
function modeEffect(gs, name, sign) {
  const w = gs.wizard;
  if (name === 'Stronger Wizard') {
    w.attack = Math.max(1, w.attack + 6 * sign); w.defence = Math.max(1, w.defence + 6 * sign);
    w.baseAttack = Math.max(1, w.baseAttack + 6 * sign); w.baseDefence = Math.max(1, w.baseDefence + 6 * sign);
  }
  if (name === 'Less Inventory') playerKeys(gs).forEach(k => { const p = gs.players[k]; p.maxInventory = clampHand(p.maxInventory - sign); });
}
function clampHand(n) { return Math.max(MIN_HAND, Math.min(MAX_HAND, n)); }
function refreshBurnMode(gs) {
  gs.armourBurnsMode = hasMode(gs, 'Armour Burn Mode') || gs.activeRules.some(r => r.name === 'Armour Burns' || r.name === 'Armour Burns Held');
}
// Returns a note describing what changed, or null if nothing did.
export function addMode(gs, idx, rng) {
  const mode = MODIFIER_CARDS[idx];
  if (!mode || hasMode(gs, mode.name)) return null;
  const clash = gs.modes.find(m => MODE_CONFLICTS.some(([a, b]) => (a === m.name && b === mode.name) || (b === m.name && a === mode.name)));
  if (clash) removeMode(gs, clash.name);
  gs.modes.push(mode);
  modeEffect(gs, mode.name, 1);
  if (mode.name === 'Wizard\'s Assistant') {
    const keys = playerKeys(gs);
    gs.assistant = keys[rngInt(rng, 0, keys.length - 1)];
    gs.assistantUntil = gs.turn + ASSISTANT_TURNS;
  }
  refreshBurnMode(gs);
  gs.modifier = gs.modes[0];
  return clash ? `${mode.name} replaces ${clash.name}` : `${mode.name} is now in play`;
}
function removeMode(gs, name) {
  const i = gs.modes.findIndex(m => m.name === name);
  if (i < 0) return;
  gs.modes.splice(i, 1);
  modeEffect(gs, name, -1);
  if (name === 'Wizard\'s Assistant') gs.assistant = null;
  refreshBurnMode(gs);
}
export function replaceMode(gs, idx, rng) {
  const mode = MODIFIER_CARDS[idx];
  if (!mode || hasMode(gs, mode.name)) return null;
  const old = gs.modes[0];
  if (old) removeMode(gs, old.name);
  addMode(gs, idx, rng);
  gs.modes.unshift(gs.modes.pop());   // the new mode takes the old one's place
  gs.modifier = gs.modes[0];
  return `${mode.name} replaces ${old?.name ?? 'the mode'}`;
}

// ── Rules panel ────────────────────────────────────────────────────────────
// A spell changes the rules of the game if it takes effect "for the rest of the game".
export function isRuleSpell(card) {
  return !!card && card.type === 'spell' && /rest of the game/i.test(card.description || '');
}
export function addRule(gs, name, description, by) {
  if (gs.activeRules.some(r => r.name === name)) return;
  gs.activeRules.push({ name, description, by: by || null });
  refreshBurnMode(gs);
}
export function hasRule(gs, name) { return gs.activeRules.some(r => r.name === name); }

// ── Islands and movement ───────────────────────────────────────────────────
export function ringDistance(a, b) { const x = Math.abs(a - b) % 8; return Math.min(x, 8 - x); }
export function refugeActive(gs) { return playerKeys(gs).some(k => gs.players[k].fx.refuge > 0); }
// Open to players and the wizard: not locked, and not cut off by Halving.
export function islandOpen(gs, i) {
  return !gs.islands[i].locked && !(gs.halved > 0 && i >= 4);
}
function openIslands(gs) { return gs.islands.map((_, i) => i).filter(i => islandOpen(gs, i)); }
export function lockIsland(gs, i) {
  const isl = gs.islands[i];
  if (!isl || isl.locked) return false;
  if (isl.card) { gs.discard.push(isl.card); isl.card = null; }
  isl.locked = true;
  return true;
}
// Where a player may move this turn: up to MOVE_RANGE islands round the ring (the first
// move, from the tower, can go anywhere). If nothing in range is open, anywhere open.
export function legalDestinations(gs, key) {
  const p = gs.players[key];
  const open = openIslands(gs);
  if (p.fx.refuge > 0 && !gs.islands[REFUGE_ISLAND].locked) return [REFUGE_ISLAND];
  if (typeof p.island !== 'number') return open;
  const near = open.filter(i => ringDistance(i, p.island) <= MOVE_RANGE);
  return near.length ? near : open;
}
export function canAttackWizard(gs, key) {
  const p = gs.players[key];
  return !gs.wizard.defeated && getMaxStamina(p) > 0 && !(p.fx.refuge > 0);
}
// Spell Lock / Collector: only spell cards may be collected.
export function canCollect(gs, key, card) {
  const fx = gs.players[key].fx;
  return !card || card.type === 'spell' || !(fx.spellLock > 0 || fx.collector > 0);
}

// ── Dealing ────────────────────────────────────────────────────────────────
function reshuffle(gs, rng) {
  const pile = [...gs.discard].sort((a, b) => a._id - b._id);
  gs.discard = [];
  gs.deck = rng ? shuffle(pile, rng) : pile;
}
function drawCard(gs, rng, noSpell) {
  if (!gs.deck.length) reshuffle(gs, rng);
  if (!noSpell) return gs.deck.shift() ?? null;
  let idx = gs.deck.findIndex(c => c.type !== 'spell');
  if (idx < 0 && gs.discard.some(c => c.type !== 'spell')) {
    // Only spells left in the deck: shuffle the discards in behind them.
    const rest = gs.deck;
    reshuffle(gs, rng);
    gs.deck = [...rest, ...gs.deck];
    idx = gs.deck.findIndex(c => c.type !== 'spell');
  }
  return idx >= 0 ? gs.deck.splice(idx, 1)[0] : null;
}
// Deal a card to every empty island that isn't locked. At most MAX_BOARD_SPELLS spells
// show at once; a spell that would go over waits in the deck.
export function dealIslands(gs, rng) {
  for (let i = 0; i < 8; i++) {
    const isl = gs.islands[i];
    if (isl.locked || isl.card) continue;
    const spells = gs.islands.filter(x => x.card?.type === 'spell').length;
    const card = drawCard(gs, rng, spells >= MAX_BOARD_SPELLS);
    if (card) { isl.card = card; isl.age = 0; }
  }
}
export function checkRedeal(gs, rng) {
  const hasCard = gs.islands.some(isl => !isl.locked && isl.card);
  if (!hasCard) { dealIslands(gs, rng); return true; }
  return false;
}
// Cards nobody took stay out for CARD_LIFETIME turns, then are swept away; empty
// islands get fresh cards.
export function redealIslands(gs, rng) {
  gs.islands.forEach(isl => {
    if (isl.locked || !isl.card) return;
    isl.age = (isl.age || 0) + 1;
    if (isl.age >= CARD_LIFETIME) { gs.discard.push(isl.card); isl.card = null; isl.age = 0; }
  });
  dealIslands(gs, rng);
  if (rng) planWizardMove(gs, rng);
}

// ── Dark Wizard movement ───────────────────────────────────────────────────
// The wizard never knows where the players are. He wanders the islands at random, with
// a mild lean towards strong cards: as soon as the islands are dealt he picks where
// he'll go at the end of the turn. The lean is deliberately gentle (an empty island
// still has about half the pull of the best card) so he can't be read like a map and
// doesn't end up shadowing the players who go after the same cards.
// Weights are whole numbers so every browser picks the same island.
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
// 0 = nothing there, 1 = faint, 2 = strong, 3 = overwhelming — drives the board's glow.
export function lureLevel(card) {
  const l = wizardLure(card);
  if (l <= 0) return 0;
  if (l < 4) return 1;
  if (l < 7) return 2;
  return 3;
}
export const LURE_BASE = 8;
export function lureWeight(card) { return LURE_BASE + Math.min(8, wizardLure(card)); }

// ── Wizard's Whisper ───────────────────────────────────────────────────────
// Instead of moving, the wizard sometimes casts a whisper over a few islands. Anyone
// standing there gets a random-pattern vibe and a private Mercy button. The first
// player to press Mercy draws the wizard to their island at the end of the next turn.
export const WHISPER_CHANCE = 25;       // percent, when allowed
export const WHISPER_COOLDOWN = 3;      // turns between casts
export function decideWizardAction(gs, rng) {
  const w = gs.wizard;
  if (w.defeated) return { type: 'move' };
  const allowed = gs.turn >= 3
    && gs.turn - (gs.lastWhisperTurn ?? -99) >= WHISPER_COOLDOWN
    // Only state every client updates at the same moment. pendingMercy arrives over the
    // network at a different time on each client, so it must never affect this.
    && gs.mercySummons == null && gs.summonTarget == null;
  if (!allowed) return { type: 'move' };
  if (rngInt(rng, 1, 100) > WHISPER_CHANCE) return { type: 'move' };
  const open = openIslands(gs);
  const count = Math.min(open.length, playerKeys(gs).length === 3 ? 3 : 2);
  const islands = [];
  const pool = [...open];
  for (let n = 0; n < count; n++) islands.push(pool.splice(rngInt(rng, 0, pool.length - 1), 1)[0]);
  const durationMs = rngInt(rng, 20, 75) * 1000;
  gs.lastWhisperTurn = gs.turn;
  gs.whisperId = gs.turn;
  return { type: 'whisper', islands, durationMs, id: gs.turn };
}

function wizardMayLand(gs, i) {
  return islandOpen(gs, i) && !(refugeActive(gs) && i === REFUGE_ISLAND);
}
// He always moves on (never stays put) and never goes to a closed island.
export function planWizardMove(gs, rng) {
  const w = gs.wizard;
  if (w.defeated) { w.nextIsland = null; return; }
  const open = gs.islands.map((_, i) => i).filter(i => wizardMayLand(gs, i) && i !== w.island);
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
// dest: 0-7 (island index) or 'wizard'. destC is only read when gs.players.C exists.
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

  const atWizard = keys.filter(k => dests[k] === 'wizard');
  if (atWizard.length >= 2) {
    events.push({ type: 'cooperate_or_betray', players: atWizard });
    atWizard.forEach(k => inBattle.add(k));
  } else if (atWizard.length === 1) {
    events.push({ type: 'wizard_battle', player: atWizard[0] });
    inBattle.add(atWizard[0]);
  }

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
    const card = gs.islands[dest]?.card;
    if (!card) return;
    if (canCollect(gs, key, card)) events.push({ type: 'island_card', player: key, island: dest });
    else events.push({ type: 'island_blocked', player: key, island: dest });
  });

  gs.phase = 'resolving';
  return events;
}

// Moves that are forced on players when the moves are revealed: Countdown mode, Wizard
// Summons and Island 6 Refuge. Returns a note for each.
export function forceDestinations(gs, dests, { summonAll = false, refuge = [] } = {}) {
  const notes = [];
  const keys = playerKeys(gs);
  const nextTurn = gs.turn + 1;
  if (!gs.wizard.defeated && hasMode(gs, 'Countdown') && nextTurn % 15 === 0) {
    keys.forEach(k => { dests[k] = 'wizard'; });
    notes.push('⏳ Countdown: everyone is drawn to the Dark Wizard!');
  } else if (!gs.wizard.defeated && summonAll) {
    keys.forEach(k => { if (getMaxStamina(gs.players[k]) > 0 && !(gs.players[k].fx.refuge > 0)) dests[k] = 'wizard'; });
    notes.push('🧙 Wizard Summons: everyone with stamina is drawn to the Dark Wizard!');
  }
  refuge.forEach(k => { if (!gs.islands[REFUGE_ISLAND].locked) dests[k] = REFUGE_ISLAND; });
  return notes;
}

// ── Tower majority rules (see WIZARD_ISLAND.md) ────────────────────────────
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
// A summons (spell, then Mercy) draws him to that player's island instead. He doesn't
// ambush anyone during the first GRACE_TURNS turns (`spared` lists who he ignored).
export function moveWizardAfterTurn(gs, rng) {
  const w = gs.wizard;
  const from = w.island;
  if (w.defeated) return { from, island: from, attacksPlayer: null, attacksPlayers: [], spared: [] };
  let target = w.nextIsland;
  let summoned = null;
  const summonKey = gs.summonTarget ?? gs.mercySummons;
  gs.summonTarget = null;
  gs.mercySummons = null;
  if (summonKey != null && gs.players[summonKey]) {
    const isl = gs.players[summonKey].island;
    if (typeof isl === 'number' && !gs.islands[isl].locked && !(refugeActive(gs) && isl === REFUGE_ISLAND)) {
      target = isl;
      summoned = summonKey;
    }
  }
  if (!summoned && (target == null || target === from || !wizardMayLand(gs, target))) {
    planWizardMove(gs, rng);
    target = w.nextIsland;
  }
  const newIsland = target ?? from;
  w.island = newIsland;
  w.nextIsland = null;
  const present = playerKeys(gs).filter(k => gs.players[k].island === newIsland);
  const grace = gs.turn <= GRACE_TURNS;
  const attacksPlayers = grace ? [] : present;
  let locked = null;
  if (hasMode(gs, 'Locked Islands')) {
    gs.wizardVisits[newIsland]++;
    if (gs.wizardVisits[newIsland] >= 2 && openIslands(gs).length > 3 && lockIsland(gs, newIsland)) locked = newIsland;
  }
  return { from, island: newIsland, summoned, attacksPlayer: attacksPlayers[0] ?? null, attacksPlayers, spared: grace ? present : [], locked };
}

// ── Collect island card ────────────────────────────────────────────────────
export function collectIslandCard(gs, islandIdx) {
  const isl = gs.islands[islandIdx];
  if (!isl?.card) return null;
  const card = isl.card;
  isl.card = null;
  isl.age = 0;
  return card;
}

// ── Add card to player (returns action descriptor) ─────────────────────────
// action: 'spell_added' | 'spell_immediate' | 'added' | 'full' (the owner chooses what
// to drop, then broadcasts the result with applyInventorySync).
export function addCardToPlayer(player, card) {
  if (card.type === 'spell') {
    if (card.timing === 'held') {
      if (!player.spells.some(c => c._id === card._id)) player.spells.push(card);
      return { action: 'spell_added' };
    }
    return { action: 'spell_immediate' };
  }
  if (player.inventory.some(c => c._id === card._id)) return { action: 'added' };
  if (handSize(player) >= player.maxInventory) return { action: 'full', newCard: card };
  player.inventory.push(card);
  return { action: 'added' };
}

// Make another player's hand match what their own client says it is after picking up
// a card. Anything that left the hand goes to the discard pile.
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

// The press-ups card's bonus (+1 stamina, once). Applied at the turn reveal.
export function applyPressups(gs, key, cardId) {
  const c = gs.players[key]?.inventory.find(x => x._id === cardId && x.special === 'pressups');
  if (!c || c.bonusStamina) return false;
  c.bonusStamina = 1;
  return true;
}

// ── Battle: setup ──────────────────────────────────────────────────────────
// type: 'pvp' | 'wizard'
// opts.ambush: the wizard landed on this player — he swings first, and the fight is a
//   single exchange unless battles are endless.
// opts.noRetreat: the player can't retreat (Wizard Rush).
function battleBase(gs) {
  return {
    seq: ++gs.battleSeq,
    round: 0, cardWinner: null, log: [],
    ended: false, winner: null, retreated: false, pendingWizardHit: false,
    bonusAtk: {}, streak: {}, used: {},
  };
}
export function startBattle(gs, type, playerKey, islandIdx, combatants, opts = {}) {
  if (type === 'pvp') {
    const keys = combatants || ['A', 'B'];

    if (keys.length >= 3) {
      const order = [...keys].sort((k1, k2) => {
        const p1 = gs.players[k1], p2 = gs.players[k2];
        if (getAttack(p2) !== getAttack(p1)) return getAttack(p2) - getAttack(p1);
        if (getDefence(p2) !== getDefence(p1)) return getDefence(p2) - getDefence(p1);
        return getMaxStamina(p2) - getMaxStamina(p1);
      });
      gs.battleState = {
        ...battleBase(gs), type, mode: 'ffa', combatants: keys, islandIdx: islandIdx ?? null,
        order, attackerKey: order[0], targetKey: null, staminaLeft: null,
      };
      gs.phase = 'battle';
      if (order.every(k => getAttack(gs.players[k]) <= 0)) scramble(gs, rngFor(opts));
      return;
    }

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
      ...battleBase(gs), type, combatants: keys, islandIdx: islandIdx ?? null,
      attackerKey: firstAttacker,
      staminaLeft: { [k1]: getMaxStamina(p1), [k2]: getMaxStamina(p2) },
      staminaMax: { [k1]: getMaxStamina(p1), [k2]: getMaxStamina(p2) },
    };
    gs.phase = 'battle';
    // Nobody can swing at all: settle the card with a scramble straight away.
    if (getMaxStamina(p1) <= 0 && getMaxStamina(p2) <= 0) scramble(gs, rngFor(opts));
    return;
  }

  // Wizard battle, one player.
  const p = gs.players[playerKey];
  const stam = getMaxStamina(p);
  const endless = !!opts.endless || battlesAreEndless(gs) || !!p.fx.fullBattle;
  gs.battleState = {
    ...battleBase(gs), type, playerKey, islandIdx: islandIdx ?? null,
    attackerKey: opts.ambush ? 'wizard' : playerKey,
    ambush: !!opts.ambush, endless, noRetreat: !!opts.noRetreat || endless,
    coopPartner: opts.coopPartner ?? null,
    staminaLeft: { [playerKey]: stam },
    staminaMax: { [playerKey]: stam },
  };
  gs.phase = 'battle';
}
// startBattle needs the rng only for a scramble; callers pass it as opts.rng.
function rngFor(opts) { return opts.rng; }

// Nobody landed a hit on an island: the card goes to a random contestant.
function scramble(gs, rng) {
  const bs = gs.battleState;
  const keys = bs.combatants;
  const pick = rng ? keys[rngInt(rng, 0, keys.length - 1)] : keys[0];
  bs.ended = true;
  bs.cardWinner = pick;
  bs.winner = pick;
  bs.scramble = true;
}

export function startGroupWizardBattle(gs, groupKeys) {
  const totalStamina = groupKeys.reduce((sum, k) => sum + getMaxStamina(gs.players[k]), 0);
  gs.battleState = {
    ...battleBase(gs), type: 'wizard', groupKeys, playerKey: null, islandIdx: null,
    attackerKey: groupKeys[0], ambush: false, endless: battlesAreEndless(gs), noRetreat: true,
    staminaLeft: { GROUP: totalStamina },
    staminaMax: { GROUP: totalStamina },
  };
  gs.phase = 'battle';
}

// True when a rule in play says every battle lasts until stamina runs out.
export function battlesAreEndless(gs) {
  return (gs.activeRules || []).some(r => r.name === 'No Surrender' || r.name === 'Endless Battle');
}

// ── Battle bonuses from cards ──────────────────────────────────────────────
function battleAttack(gs, bs, key) {
  const p = gs.players[key];
  let a = getAttack(p) + (bs.bonusAtk[key] || 0);
  if (hasSpecial(p, 'rapier')) a += bs.streak[key] || 0;
  return a;
}
function battleKeys(bs) {
  return bs.combatants || bs.groupKeys || (bs.playerKey ? [bs.playerKey] : []);
}
// The once-per-battle card actions a player can take right now.
export function battleActionsFor(gs, key) {
  const bs = gs.battleState;
  if (!bs || bs.ended || bs.mode === 'ffa' || !battleKeys(bs).includes(key)) return [];
  const p = gs.players[key];
  const used = bs.used[key] || {};
  const side = bs.groupKeys ? 'GROUP' : key;
  const out = [];
  if (hasSpecial(p, 'sacrifice') && !used.sacrifice && getArmourCount(p) > 0) out.push({ kind: 'sacrifice', label: '🗡 Sacrifice armour: +5 Attack' });
  if (hasSpecial(p, 'bloodlust') && !used.bloodlust) out.push({ kind: 'bloodlust', label: '🩸 I edged: +1 Attack' });
  if (hasSpecial(p, 'testosterone') && !used.testosterone && bs.staminaLeft && side in bs.staminaLeft) out.push({ kind: 'testosterone', label: '💪 I edged: +1 stamina' });
  return out;
}
export function applyBattleAction(gs, key, kind) {
  const bs = gs.battleState;
  if (!battleActionsFor(gs, key).some(a => a.kind === kind)) return null;
  const p = gs.players[key];
  (bs.used[key] ??= {})[kind] = true;
  if (kind === 'sacrifice') {
    const i = p.inventory.findIndex(c => c.type === 'armour' && c.value > 0);
    const [c] = p.inventory.splice(i, 1);
    loseCard(gs, c);
    bs.bonusAtk[key] = (bs.bonusAtk[key] || 0) + 5;
    return `${p.name} sacrifices ${c.label} — +5 Attack for this battle.`;
  }
  if (kind === 'bloodlust') {
    bs.bonusAtk[key] = (bs.bonusAtk[key] || 0) + 1;
    return `${p.name} edges — +1 Attack for this battle.`;
  }
  if (kind === 'testosterone') {
    const side = bs.groupKeys ? 'GROUP' : key;
    bs.staminaLeft[side]++;
    if (bs.ended && bs.winner === 'wizard') { bs.ended = false; bs.winner = null; }
    return `${p.name} edges — +1 stamina.`;
  }
  return null;
}

// ── Battle: dice ───────────────────────────────────────────────────────────
// One swing: the attacker rolls 1..Attack, the defender rolls 1..Defence, and the
// attack must be strictly higher to hit. A stat of 0 rolls 0.
export function rollSwing(rng, atkStat, defStat) {
  const a = rngInt(rng, 1, Math.max(1, atkStat));
  const dd = rngInt(rng, 1, Math.max(1, defStat));
  const atkRoll = atkStat > 0 ? a : 0;
  const defRoll = defStat > 0 ? dd : 0;
  return { atkRoll, defRoll, atkStat, defStat, hit: atkRoll > defRoll };
}

// A landed hit takes one armour. With no armour left: a hit from the Dark Wizard means
// drawing a Dark Wizard forfeit; a hit from another player knocks a random card out of
// your hand. Card specials on the victim fire afterwards. `by` is 'wizard' or a key.
function hitPlayer(gs, key, by, events, rng, ctx = {}) {
  const p = gs.players[key];
  const byWizard = by === 'wizard';
  const hadThorns = hasSpecial(p, 'thorny');
  const armourIdx = p.inventory.findIndex(c => c.type === 'armour' && c.value > 0);
  if (armourIdx >= 0) {
    if (hasSpecial(p, 'shatter')) {
      const lost = p.inventory.filter(c => c.type === 'armour' && c.value > 0);
      p.inventory = p.inventory.filter(c => !(c.type === 'armour' && c.value > 0));
      lost.forEach(c => loseCard(gs, c));
      events.push({ type: 'armour_shattered', player: key, count: lost.length });
    } else {
      const [removed] = p.inventory.splice(armourIdx, 1);
      loseCard(gs, removed);
      events.push({ type: 'armour_lost', player: key, card: removed });
    }
    if (getArmourCount(p) === 0 && hasSpecial(p, 'strokeNaked')) {
      events.push({ type: 'forfeit', player: key, text: 'Out of armour while holding the 8 Attack card: stroke continuously until you collect new armour.' });
    }
  } else if (byWizard) {
    events.push({ type: 'wizard_spell_draw', player: key, winner: 'wizard' });
  } else {
    if (p.inventory.length) {
      const [c] = p.inventory.splice(rngInt(rng, 0, p.inventory.length - 1), 1);
      gs.discard.push(c);
      events.push({ type: 'card_knocked', player: key, by, card: c });
    }
    events.push({ type: 'naked_hit', player: key, by });
  }

  if (hasSpecial(p, 'edgeOnHit')) events.push({ type: 'forfeit', player: key, text: 'Edge once — your +8 Attack card makes you edge every time you take a hit.' });
  if (hasSpecial(p, 'vibeOnHit') && !ctx.ambush) events.push({ type: 'vibe', player: key, ms: 120000, label: '+8 Attack: hit taken' });
  if (!byWizard && hasSpecial(p, 'spankOnHit')) events.push({ type: 'forfeit', player: by, text: `Spank yourself ${ctx.atkRoll || 1} times — you hit ${p.name}'s +6 Defence card.` });
  if (gs.assistant === key && gs.turn <= gs.assistantUntil) {
    if (p.inventory.length) {
      const [c] = p.inventory.splice(rngInt(rng, 0, p.inventory.length - 1), 1);
      gs.discard.push(c);
      events.push({ type: 'card_knocked', player: key, by: 'assistant', card: c });
    } else {
      events.push({ type: 'forfeit', player: key, text: 'Edge once — you are the Wizard\'s Assistant and have no cards left to lose.' });
    }
  }
  if (hadThorns && !ctx.noThorns) {
    if (byWizard) {
      if (gs.wizard.armour > 0) { gs.wizard.armour--; gs.wizard.armourZero = gs.wizard.armour === 0; }
      events.push({ type: 'thorns', player: key, vs: 'wizard' });
    } else {
      events.push({ type: 'thorns', player: key, vs: by });
      hitPlayer(gs, by, key, events, rng, { noThorns: true });
    }
  }
}

// ── Battle: one exchange ───────────────────────────────────────────────────
export function doBattleRound(gs, rng) {
  const bs = gs.battleState;
  if (!bs || bs.ended) return null;
  if (bs.type === 'pvp' && bs.mode === 'ffa') return doBattleRoundFFA(gs, rng);
  if (bs.type === 'pvp') return doPvpExchange(gs, rng);
  return doWizardExchange(gs, rng);
}

// Island duel. The first player to land a hit wins the island card; the fight carries
// on until both are out of stamina. Nobody hit at all: a scramble decides.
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
    const sw = rollSwing(rng, battleAttack(gs, bs, s), getDefence(gs.players[t]));
    swings.push({ by: s, vs: t, ...sw });
    if (sw.hit) {
      bs.streak[s] = (bs.streak[s] || 0) + 1;
      if (!bs.cardWinner) bs.cardWinner = s;
      hitPlayer(gs, t, s, events, rng, { atkRoll: sw.atkRoll });
    } else bs.streak[s] = 0;
  }

  const logEntry = { round: bs.round, type: 'exchange', swings, staminaLeft: { ...bs.staminaLeft } };
  bs.log.push(logEntry);
  if (bs.staminaLeft[k1] <= 0 && bs.staminaLeft[k2] <= 0) {
    if (bs.cardWinner) { bs.ended = true; bs.winner = bs.cardWinner; }
    else scramble(gs, rng);
  }
  return { logEntry, events };
}

// Player (or a cooperating group) vs the Dark Wizard. A hit on him earns a Wizard Mark
// and sets pendingWizardHit (the hitter picks a stat to lower). A hit when his armour is
// already 0 kills him.
function doWizardExchange(gs, rng) {
  const bs = gs.battleState;
  bs.round++;
  const keys = bs.groupKeys || [bs.playerKey];
  const side = bs.groupKeys ? 'GROUP' : bs.playerKey;
  const markKeys = bs.coopPartner ? [...keys, bs.coopPartner] : keys;
  const order = bs.ambush ? ['wizard', 'player'] : ['player', 'wizard'];
  const swings = [];
  const events = [];

  for (const who of order) {
    if (bs.ended) break;
    const atk = keys.reduce((s, k) => s + battleAttack(gs, bs, k), 0) + (bs._coopAtkBoost ?? 0);
    const def = keys.reduce((s, k) => s + getDefence(gs.players[k]), 0) + (bs._coopDefBoost ?? 0);
    if (who === 'player') {
      if (bs.staminaLeft[side] <= 0) { swings.push({ by: side, vs: 'wizard', skipped: true }); continue; }
      bs.staminaLeft[side]--;
      const sw = rollSwing(rng, atk, wizDefence(gs));
      swings.push({ by: side, vs: 'wizard', ...sw });
      if (sw.hit) {
        keys.forEach(k => { bs.streak[k] = (bs.streak[k] || 0) + 1; });
        if (gs.wizard.armour === 0) {
          killWizard(gs, bs.groupKeys ? keys.slice() : bs.playerKey);
          events.push({ type: 'wizard_killed', player: keys[0], ...(bs.groupKeys ? { group: keys } : {}) });
        } else {
          markKeys.forEach(k => { gs.marks[k] = (gs.marks[k] || 0) + 1; });
          bs.pendingWizardHit = true;
          events.push({ type: 'player_hits_wizard', player: keys[0], ...(bs.groupKeys ? { group: keys } : {}) });
        }
      } else keys.forEach(k => { bs.streak[k] = 0; });
    } else {
      const sw = rollSwing(rng, wizAttack(gs), def);
      swings.push({ by: 'wizard', vs: side, ...sw });
      if (sw.hit) keys.forEach(k => hitPlayer(gs, k, 'wizard', events, rng, { ambush: bs.ambush }));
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

// Island free-for-all between all 3 players. The first landed hit wins the card.
function doBattleRoundFFA(gs, rng) {
  const bs = gs.battleState;
  bs.round++;
  const atk = bs.attackerKey;
  const def = bs.targetKey;
  const sw = rollSwing(rng, battleAttack(gs, bs, atk), getDefence(gs.players[def]));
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
    // Nobody lands a hit in three full laps: scramble for the card.
    if (bs.round >= order.length * 3) scramble(gs, rng);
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

export function killWizard(gs, killer) {
  gs.wizard.defeated = true;
  gs.wizard.defeatedBy = killer;
  [].concat(killer).forEach(k => { gs.marks[k] = (gs.marks[k] || 0) + KILL_MARKS; });
  if (gs.battleState) { gs.battleState.ended = true; gs.battleState.winner = killer; }
}

export function retreatFromBattle(gs) {
  if (!gs.battleState) return;
  gs.battleState.ended = true;
  gs.battleState.retreated = true;
  gs.battleState.winner = gs.battleState.cardWinner;
}

// Bookkeeping when a battle closes, run on every client. Returns events for the screen.
export function closeBattle(gs) {
  const bs = gs.battleState;
  const events = [];
  if (!bs) return events;
  const keys = [...battleKeys(bs), ...(bs.coopPartner ? [bs.coopPartner] : [])];
  keys.forEach(k => {
    const p = gs.players[k];
    const i = p.inventory.findIndex(c => c.special === 'broken');
    if (i >= 0) {
      const [c] = p.inventory.splice(i, 1);
      gs.discard.push(c);
      events.push({ type: 'broken_sword', player: k, card: c });
    }
    if (p.fx.quest) p.fx.quest.battles++;
    if (bs.type === 'wizard' && !bs.ambush) p.fx.fullBattle = false;
  });
  if (bs.type === 'wizard' && gs.rage && !gs.wizard.defeated) {
    gs.rage.battles--;
    if (gs.rage.battles <= 0) {
      const killer = bs.groupKeys ? bs.groupKeys.slice() : bs.playerKey;
      gs.rage = null;
      killWizard(gs, killer);
      events.push({ type: 'rage_kill', player: killer });
    }
  }
  return events;
}

// ── Forfeits ───────────────────────────────────────────────────────────────
// Returns the full pool entry so callers can see vibeDurationMs / vibeController.
export function drawWizardSpell(gs) {
  const idx = gs.wizardSpellOrder[gs.wizardSpellIdx % gs.wizardSpellOrder.length];
  gs.wizardSpellIdx++;
  return WIZARD_SPELL_POOL[idx];
}
// Who actually does a forfeit: Deflect sends it on, Mirror (spell or card) copies it.
// Every result is logged against its victim.
export function routeForfeit(gs, victim, text) {
  const p = gs.players[victim];
  const out = [];
  if (p.fx.deflect && gs.players[p.fx.deflect]) {
    out.push({ victim: p.fx.deflect, text, note: `Deflected by ${p.name}` });
    p.fx.deflect = null;
  } else {
    out.push({ victim, text });
    if (p.fx.mirror && gs.players[p.fx.mirror]) {
      out.push({ victim: p.fx.mirror, text, note: `Mirrored from ${p.name}` });
      p.fx.mirror = null;
    }
  }
  playerKeys(gs).forEach(k => {
    if (!out.some(o => o.victim === k) && hasSpecial(gs.players[k], 'mirror')) out.push({ victim: k, text, note: 'Mirror card' });
  });
  out.forEach(o => gs.players[o.victim].forfeitLog.push({ text: o.text, turn: gs.turn }));
  return out;
}

// ── Spells ─────────────────────────────────────────────────────────────────
// Applies a spell's effect to the shared state. Called on every client at the same
// moment: an immediate spell right after it's picked up, a held spell when the moves
// are revealed. `arg` is the caster's pick (see SPELL_CARDS `target`).
// Returns what the screen must show or start:
//   forfeits [{victim, text}], vibes [{card, target, controller}], notes [text],
//   rush (Wizard Rush), summonAll, refuge (key), pulse (key), expose (key).
export function applySpell(gs, spell, caster, arg, rng) {
  const out = { forfeits: [], vibes: [], notes: [] };
  const c = gs.players[caster];
  const cn = c.name;
  const t = otherOf(gs, caster, arg);
  const tp = gs.players[t];
  const keys = playerKeys(gs);
  const forfeit = (victim, text) => out.forfeits.push({ victim, text });
  const note = (text) => out.notes.push(text);
  const w = gs.wizard;

  if (isRuleSpell(spell)) addRule(gs, spell.name, spell.description, cn);

  switch (spell.name) {
    case 'Edge Order': forfeit(t, `Edge ${d(rng, 3)} times (Edge Order from ${cn}).`); break;
    case 'Exercise': forfeit(t, `Complete 2 minutes of naked exercise (Exercise from ${cn}).`); break;
    case 'Pegs': forfeit(t, `Put on ${d(rng, 3)} pegs (Pegs from ${cn}).`); break;
    case 'Expose Hand': out.expose = caster; break;
    case 'Clothing Transfer': {
      forfeit(caster, `Give one item of clothing you are wearing to ${tp.name}.`);
      const i = c.inventory.findIndex(x => x.type === 'armour' && x.value > 0);
      if (i >= 0) {
        const [card] = c.inventory.splice(i, 1);
        if (handSize(tp) < tp.maxInventory) { tp.inventory.push(card); note(`${card.label} moves from ${cn} to ${tp.name}.`); }
        else { gs.discard.push(card); note(`${tp.name}'s hand is full: ${cn}'s ${card.label} is discarded.`); }
      }
      break;
    }
    case 'Vibe 5 Minutes':
    case 'Vibe Edge':
    case 'Delayed Punishment':
      out.vibes.push({ card: spell, target: t, controller: caster }); break;
    case 'Vibe Control':
      out.vibes.push({ card: { name: 'Vibe Control', vibeDurationMs: d(rng, 6) * 30000, vibeController: 'other' }, target: t, controller: caster }); break;
    case 'Nothing':
      if (hasRule(gs, 'Nothing Stings')) forfeit(caster, 'Edge once — Nothing Stings is in play.');
      else note('Nothing happens.');
      break;
    case 'Return Cards': {
      const ids = Array.isArray(arg) ? arg.slice(0, 3) : [];
      ids.forEach(id => { const i = c.inventory.findIndex(x => x._id === id); if (i >= 0) loseCard(gs, c.inventory.splice(i, 1)[0]); });
      if (ids.length) note(`${cn} returns ${ids.length} card${ids.length > 1 ? 's' : ''} to the deck.`);
      break;
    }
    case 'Card Steal': {
      const lost = [];
      for (let n = 0; n < 2 && c.inventory.length; n++) lost.push(c.inventory.splice(rngInt(rng, 0, c.inventory.length - 1), 1)[0]);
      lost.forEach(x => loseCard(gs, x));
      note(lost.length ? `${cn} loses ${lost.map(x => x.label).join(' and ')}.` : `${cn} has no cards to lose.`);
      break;
    }
    case 'Naked Edge': {
      const naked = keys.filter(k => getArmourCount(gs.players[k]) === 0);
      (naked.length ? naked : keys).forEach(k => forfeit(k, naked.length ? 'Edge once — you are naked (Naked Edge).' : 'Edge once — nobody is naked, so everyone edges (Naked Edge).'));
      break;
    }
    case 'Island Lockout': {
      const i = Number.isInteger(arg) ? arg : -1;
      if (i >= 0 && i < 8 && openIslands(gs).length > 2 && lockIsland(gs, i)) note(`Island ${i + 1} is cut off for the rest of the game.`);
      break;
    }
    case 'Wizard Rush': if (!w.defeated) out.rush = true; break;
    case 'Summon Wizard (Me)': gs.summonTarget = caster; note(`The Dark Wizard will come for ${cn} at the end of the turn.`); break;
    case 'Summon Wizard (Enemy)':
    case 'Summon Wizard (Them)': gs.summonTarget = t; note(`The Dark Wizard will come for ${tp.name} at the end of the turn.`); break;
    case 'Bloodlust Quest': c.fx.quest = { battles: 0, deadline: gs.turn + 4 }; note(`${cn} must fight 3 battles by the end of turn ${gs.turn + 4}.`); break;
    case 'Halving (Islands 1–4)': gs.halved = Math.max(gs.halved, 6); break;
    case 'Halving Spell': gs.halved = Math.max(gs.halved, 4); break;
    case 'Inventory Boost': keys.forEach(k => { gs.players[k].maxInventory = clampHand(gs.players[k].maxInventory + 1); }); break;
    case 'Inventory Reduce': keys.forEach(k => { gs.players[k].maxInventory = clampHand(gs.players[k].maxInventory - 1); }); break;
    case 'Hard Order': forfeit(caster, 'Stay hard for 10 minutes. If you are found soft, lose a piece of armour.'); break;
    case 'Hard Check': forfeit(t, `Stay hard for 10 minutes. If ${cn} finds you soft, lose a piece of armour.`); break;
    case 'Follow Orders': forfeit(t, `Follow ${cn}'s instructions on how to play for the next 3 turns.`); break;
    case 'Major Edge': forfeit(t, `Edge ${d(rng, 6)} times (Major Edge from ${cn}).`); break;
    case 'Head Vibe': forfeit(t, 'Your next vibe task is placed on the head.'); break;
    case 'Double Clothing': note(`${cn} may wear two of one item of clothing.`); break;
    case 'Wizard Power Up': w.attack++; w.defence++; w.armour++; w.armourZero = false; note('The Dark Wizard grows stronger: +1 to every stat.'); break;
    case 'Cooperation Spell': gs.forceCoop = true; note('The next meeting at the wizard is forced cooperation.'); break;
    case 'Vibe Pulse': out.pulse = t; break;
    case 'Double Mode':
    case 'Double Mode Held': { const n = Number.isInteger(arg) ? addMode(gs, arg, rng) : null; if (n) note(n); break; }
    case 'Mode Change': { const n = Number.isInteger(arg) ? replaceMode(gs, arg, rng) : null; if (n) note(n); break; }
    case 'Full Battle': c.fx.fullBattle = true; break;
    case 'Locator Spell': tp.fx.locatedBy = caster; tp.fx.located = 4; break;
    case 'Collector': tp.fx.collector = Math.max(tp.fx.collector, 3); break;
    case 'Spell Lock': tp.fx.spellLock = Math.max(tp.fx.spellLock, 4); break;
    case 'Armour Burn Held': {
      keys.forEach(k => { const p = gs.players[k]; p.inventory = p.inventory.filter(x => !(x.type === 'armour' && x.value > 0)); });
      note('Every player\'s armour burns away.');
      break;
    }
    case 'Wizard Reset': w.attack = w.baseAttack; w.defence = w.baseDefence; w.armour = w.baseArmour; w.armourZero = false; note('The Dark Wizard is restored to full strength.'); break;
    case 'Stat Merge': {
      const atk = getAttack(c) - (c.fx.tempAtk || 0), def = getDefence(c) - (c.fx.tempDef || 0);
      if (arg === 'wizard') { w.tempAtk += atk; w.tempDef += def; note(`${cn} lends the Dark Wizard +${atk} Attack and +${def} Defence this turn.`); }
      else { tp.fx.tempAtk += atk; tp.fx.tempDef += def; note(`${cn} lends ${tp.name} +${atk} Attack and +${def} Defence this turn.`); }
      break;
    }
    case 'Wizard Armour Boost': {
      let n = 0;
      gs.islands.forEach(isl => { if (isl.card?.type === 'armour' && isl.card.value > 0) { gs.discard.push(isl.card); isl.card = null; n++; } });
      w.armour += n; if (n) w.armourZero = false;
      note(n ? `The Dark Wizard takes ${n} armour card${n > 1 ? 's' : ''} from the board.` : 'There was no armour on the board.');
      break;
    }
    case 'Disarm Attack':
    case 'Disarm Defence':
    case 'Full Disarm':
    case 'Strip Cards': {
      if (getArmourCount(tp) > 0) { note(`${spell.name} fizzles: ${tp.name} is wearing armour.`); break; }
      const strip = spell.name === 'Strip Cards';
      const hit = x => strip || (x.type === 'attack' && spell.name !== 'Disarm Defence') || (x.type === 'defence' && spell.name !== 'Disarm Attack');
      const lost = tp.inventory.filter(hit);
      tp.inventory = tp.inventory.filter(x => !hit(x));
      lost.forEach(x => gs.discard.push(x));
      if (strip) { tp.spells.forEach(x => gs.discard.push(x)); tp.spells = []; }
      note(`${tp.name} loses ${lost.length} card${lost.length === 1 ? '' : 's'}${strip ? ' and every held spell' : ''}.`);
      break;
    }
    case 'Mirror Spell': c.fx.mirror = t; break;
    case 'Deflect': c.fx.deflect = t; break;
    case 'Wizard Rage':
      if (!w.defeated) { gs.rage = { battles: 3 }; w.attack += 20; w.defence += 20; w.armour += 20; w.armourZero = false; note('The Dark Wizard flies into a rage! The third battle against him will kill him.'); }
      break;
    case 'Island 6 Refuge': c.fx.refuge = d(rng, 6); out.refuge = caster; note(`${cn} takes refuge on Island 6 for ${c.fx.refuge} turn${c.fx.refuge > 1 ? 's' : ''}.`); break;
    case 'Wizard Summons Held': out.summonAll = true; break;
    default: break;
  }
  return out;
}

// Wizard Rush: everyone moves to the wizard's island. Returns the fight order.
export function prepareRush(gs) {
  const keys = playerKeys(gs);
  keys.forEach(k => { gs.players[k].island = gs.wizard.island; });
  return keys.map(k => ({ key: k, ambush: getMaxStamina(gs.players[k]) <= 0 }));
}

// What happens to a player's held spells if the game ends with them still in hand.
export function heldAtEndPenalties(gs, key) {
  const p = gs.players[key];
  const out = [];
  const armour = getArmourCount(p);
  p.spells.forEach(s => {
    if (s.name === 'Vibe Control') out.push('Vibe Control still held: wear the vibe for d6 × 5 minutes.');
    if (s.name === 'Armour Burn Held' && armour) out.push(`Armour Burn still held: draw ${armour} Dark Wizard spell${armour > 1 ? 's' : ''}.`);
    if (s.name === 'Wizard Reset') out.push('Wizard Reset still held: draw a Dark Wizard spell.');
    if (s.name === 'Wizard Armour Boost') out.push('Wizard Armour Boost still held: draw a Dark Wizard spell.');
  });
  return out;
}

// ── End of turn ────────────────────────────────────────────────────────────
// Runs on every client after the wizard has acted. Ticks down timed effects, settles
// quests, sinks islands (Timed Islands), ages the cards and deals.
export function endTurn(gs, rng) {
  const events = [];
  const keys = playerKeys(gs);
  gs.wizard.tempAtk = 0; gs.wizard.tempDef = 0;
  if (gs.halved > 0) gs.halved--;
  keys.forEach(k => {
    const p = gs.players[k];
    const fx = p.fx;
    fx.tempAtk = 0; fx.tempDef = 0;
    ['spellLock', 'collector', 'refuge', 'located'].forEach(f => { if (fx[f] > 0) fx[f]--; });
    if (!fx.located) fx.locatedBy = null;
    const q = fx.quest;
    if (q) {
      if (q.battles >= 3) { fx.quest = null; events.push({ type: 'quest_done', player: k }); }
      else if (gs.turn >= q.deadline) {
        fx.quest = null;
        const lost = p.inventory.length + p.spells.length;
        p.inventory.forEach(c => loseCard(gs, c));
        p.spells.forEach(c => gs.discard.push(c));
        p.inventory = []; p.spells = [];
        events.push({ type: 'quest_failed', player: k, lost });
      }
    }
  });
  if (hasMode(gs, 'Timed Islands') && gs.turn > 0 && gs.turn % 10 === 0) {
    const open = openIslands(gs).filter(i => i !== gs.wizard.island);
    if (open.length > 3) {
      const i = open[rngInt(rng, 0, open.length - 1)];
      lockIsland(gs, i);
      events.push({ type: 'island_sunk', island: i });
    }
  }
  redealIslands(gs, rng);
  return events;
}

// ── Winning ────────────────────────────────────────────────────────────────
// The game is won on Wizard Marks: 1 per hit on the wizard, KILL_MARKS for the kill.
// Ties go to whoever landed the killing blow.
export function leaders(gs, tieBreak) {
  const keys = playerKeys(gs);
  const top = Math.max(...keys.map(k => gs.marks[k] || 0));
  let lead = keys.filter(k => (gs.marks[k] || 0) === top);
  if (lead.length > 1 && tieBreak != null) {
    const tb = [].concat(tieBreak).filter(k => lead.includes(k));
    if (tb.length) lead = tb;
  }
  return lead;
}
export function checkWinCondition(gs) {
  if (!gs.wizard.defeated) return null;
  const killer = gs.wizard.defeatedBy;
  const killerNames = [].concat(killer).map(k => nameOf(gs, k)).join(' & ');
  return { winner: leaders(gs, killer), reason: `${killerNames} landed the killing blow. Most Wizard Marks wins.`, killed: true };
}
// Checked at the end of every turn: the wizard's death, Forfeit Limit, or dawn.
export function checkGameOver(gs) {
  const win = checkWinCondition(gs);
  if (win) return win;
  if (hasMode(gs, 'Forfeit Limit') && gs.wizardSpellIdx >= 5) {
    return { winner: leaders(gs), reason: 'Five Dark Wizard forfeits have been drawn. Most Wizard Marks wins.', limit: true };
  }
  if (gs.turn >= DAWN_TURN) {
    const lead = leaders(gs);
    const any = lead.some(k => (gs.marks[k] || 0) > 0);
    return { winner: any ? lead : [], reason: 'Dawn breaks and the Dark Wizard escapes.', escaped: true };
  }
  return null;
}
