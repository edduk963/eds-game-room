// Shared forfeit lists, used by Vipers & Vines, Beat the Dealer and Battleships.
//
// masterForfeits.txt — generic cards that work in any game (tiers 1–3).
// vipersForfeits.txt — cards tied to the Vipers & Vines board (vipers, vines, rolls, turns).
//
// One card per line: "[tier] text". Lines without a [1]–[3] prefix are ignored here, so the
// files can't accidentally gain a tier-1 card from a stray line. Placeholders like {d6} are
// rolled by each game when the card is shown (or when the deck is built).
import masterRaw from './masterForfeits.txt?raw';
import vipersRaw from './vipersForfeits.txt?raw';
import { makeRng, rngInt } from './seededRng.js';

function parseLines(raw) {
  return raw.split('\n')
    .map(l => l.trim())
    .map(l => l.match(/^\[([123])\]\s*(.+)$/))
    .filter(Boolean)
    .map(m => ({ tier: +m[1], text: m[2].trim() }));
}

export const MASTER_CARDS = parseLines(masterRaw);
export const VIPERS_CARDS = parseLines(vipersRaw);

// Default share of tier-3 cards in a deck built from these lists, as a percentage.
export const DEFAULT_TIER3_PCT = 25;

function shuffled(arr, rng) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = rngInt(rng, 0, i);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Pick cards so tier 3 makes up `pct` percent of the result, choosing at random (seeded, so
// every client gets the same cards). Every tier 1–2 card is always kept; tier-3 cards are
// sampled. If the lists don't hold enough tier-3 cards for the share, all of them go in and
// the share simply ends up lower (see maxTier3Pct). pct of null/undefined keeps every card.
export function mixTier3(cards, pct, seed) {
  if (pct === null || pct === undefined || Number.isNaN(+pct)) return cards.slice();
  const p = Math.min(100, Math.max(0, Math.round(+pct))) / 100;
  const rng = makeRng(((seed >>> 0) ^ 0x3c6ef372) >>> 0);
  const low = cards.filter(c => c.tier < 3);
  const high = shuffled(cards.filter(c => c.tier >= 3), rng);
  if (p >= 1 || !low.length) return [...low, ...high];
  const need3 = Math.round((p * low.length) / (1 - p));
  return [...low, ...high.slice(0, need3)];
}

// Highest tier-3 share (%) these cards can reach — every card in.
export function maxTier3Pct(cards) {
  return cards.length ? Math.round((100 * cards.filter(c => c.tier >= 3).length) / cards.length) : 0;
}

// Cards suitable for Battleships' end-of-game Forfeit Roulette: anything that only makes
// sense during play ("for the rest of this game", "until your next forfeit") is left out.
const IN_GAME_ONLY = /this game|rest of the game|next forfeit|keep playing|carry on playing|next 3 forfeits|overtakes you|take the lead/i;
export const ROULETTE_MASTER_CARDS = MASTER_CARDS.filter(c => !IN_GAME_ONLY.test(c.text));
