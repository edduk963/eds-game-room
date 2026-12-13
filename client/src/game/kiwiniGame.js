// Kiwini — the Dice game's strip + forfeit mode.
//
// Each player starts with CLOTHES_START items. Losing a round removes one; once a player is
// naked, every loss draws a forfeit card from kiwiniForfeits.txt instead. Some categories
// (dildo, multicum, cumeat) are only ever dealt to the player who isn't named Ed.
//
// Both clients build the dealer from the shared seed and draw for the same losers in the same
// order every round, so they always show the same card without anything crossing the network.
import raw from './kiwiniForfeits.txt?raw';
import { makeRng, rngInt } from './seededRng.js';

export const CLOTHES_START = 3;

// Categories only dealt to the player who isn't named Ed.
const RESTRICTED = new Set(['dildo', 'multicum', 'cumeat', 'control']);
// Categories only dealt when Ed won the round: the loser isn't Ed and Ed didn't lose too.
const ED_WON_ONLY = new Set(['swap']);
// Categories only dealt to Ed, when a player who isn't Ed won the round.
const ED_LOST_ONLY = new Set(['ridebet']);
// Round forfeits come up from a player's first draw. Every other category is an end-game
// forfeit, mixed in once that player has done END_GAME_AFTER forfeits.
const ROUND_CATS = new Set(['edge', 'toy', 'handcontrol', 'dildo', 'ridebet', 'vibe']);
export const END_GAME_AFTER = 2;

// How often each category comes up, relative to the others. A category with no cards for a
// player (e.g. dildo, for Ed) is simply skipped for them.
const WEIGHTS = {
  edge: 4, toy: 2, handcontrol: 2, dildo: 3, ridebet: 3, vibe: 3, longvibe: 1, cum: 2, multicum: 1, cumeat: 1, control: 1,
  swap: 1, denial: 1, multiday: 1,
};

export const CATEGORY_LABELS = {
  edge: 'Edging', toy: 'Toy play', handcontrol: 'Hand control', dildo: 'Dildo', ridebet: 'Dildo bet', vibe: 'Vibe', longvibe: 'Long vibe', cum: 'Cum',
  multicum: 'Multi cum', cumeat: 'Cum eating', control: 'Control', swap: 'Swap',
  denial: 'Denial', multiday: 'Multi-day',
};

function parseCards(text) {
  const cards = [];
  for (const line of text.split('\n')) {
    const m = line.trim().match(/^\[([a-z]+)(?:\s+(\d+))?(?:\s+(loser|other|both))?(?:\s+by-(loser|other))?\]\s*(.+)$/);
    if (!m || !(m[1] in WEIGHTS)) continue;
    cards.push({ category: m[1], vibeSecs: m[2] ? +m[2] : 0, vibeTarget: m[3] || 'loser', vibeBy: m[4] || null, text: m[5].trim() });
  }
  return cards;
}

const CARDS = parseCards(raw);

// Every card with its index, for matching the test-mode round order to cards.
export const KIWINI_CARDS = CARDS.map((c, i) => ({ i, category: c.category, text: c.text }));

export function isEd(name) {
  return String(name || '').trim().toLowerCase() === 'ed';
}

function shuffle(arr, rng) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = rngInt(rng, 0, i);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function rollPlaceholders(text, rng) {
  return text
    .replace(/\{d(\d+)\}/g, (_, n) => String(rngInt(rng, 1, Math.max(1, +n))))
    .replace(/\b1 (game|time|minute|day|edge|peg|cum|second)s\b/g, '1 $1');
}

// One dealer per game. Until a player has drawn END_GAME_AFTER forfeits they only get round
// forfeits. draw(name, { edWon, otherWon }) returns { category, label, text, vibeSecs,
// vibeTarget } for a player; edWon says Ed won this round (unlocks swap), otherWon says a player
// who isn't Ed won it (unlocks ridebet for Ed).
// Each player has their own shuffled pile per category, reshuffled when it runs out, so a card
// doesn't come round again until the rest of its category has been seen.
export function createKiwiniDealer(seed) {
  const rng = makeRng(((seed >>> 0) ^ 0x4b1d1e5) >>> 0);
  const piles = new Map();   // `${who}:${category}` → remaining cards
  const draws = new Map();   // player name → forfeits drawn so far
  const keyOf = name => String(name || '').trim().toLowerCase();

  function pileFor(who, category) {
    const key = `${who}:${category}`;
    let pile = piles.get(key);
    if (!pile || pile.length === 0) {
      pile = shuffle(CARDS.filter(c => c.category === category), rng);
      piles.set(key, pile);
    }
    return pile;
  }

  return {
    // force: a category to deal regardless of weights and rules (scripted test game only).
    // forceCard: the index of one exact card to deal (test mode; overrides force).
    draw(name, { edWon = false, otherWon = false, force = null, forceCard = null } = {}) {
      const ed = isEd(name);
      const who = ed ? 'ed' : 'other';
      const done = draws.get(keyOf(name)) || 0;
      draws.set(keyOf(name), done + 1);
      const cats = Object.keys(WEIGHTS)
        .filter(c => done >= END_GAME_AFTER || ROUND_CATS.has(c))
        .filter(c => !(ed && RESTRICTED.has(c)))
        .filter(c => !(ED_WON_ONLY.has(c) && (ed || !edWon)))
        .filter(c => !(ED_LOST_ONLY.has(c) && (!ed || !otherWon)))
        .filter(c => CARDS.some(card => card.category === c));
      const total = cats.reduce((s, c) => s + WEIGHTS[c], 0);
      let r = rng() * total;
      let category = cats[cats.length - 1];
      for (const c of cats) { r -= WEIGHTS[c]; if (r < 0) { category = c; break; } }
      if (force && CARDS.some(card => card.category === force)) category = force;
      const exact = Number.isInteger(forceCard) && CARDS[forceCard] ? CARDS[forceCard] : null;
      if (exact) category = exact.category;
      const card = exact || pileFor(who, category).pop();
      return {
        category,
        label: CATEGORY_LABELS[category],
        text: rollPlaceholders(card.text, rng),
        vibeSecs: card.vibeSecs,
        vibeTarget: card.vibeTarget,
        vibeBy: card.vibeBy,
      };
    },
    // How many forfeits a player has drawn so far.
    drawsFor(name) { return draws.get(keyOf(name)) || 0; },
  };
}
