// The planned round order for Dice test mode (Ctrl+Alt+T in a Kiwini game, on two screens).
// Each round: who loses ('ed', 'other' or 'tie') and, once that player is naked, the card they
// draw — matched against kiwiniForfeits.txt by its exact text, or failing that by how it starts.
// Rounds with no card are strips (each player has 3 items before forfeits start).
import { KIWINI_CARDS } from './kiwiniGame.js';

const ROUNDS = [
  { loser: 'ed' },                                                                  // strip
  { loser: 'other' },                                                               // strip
  { loser: 'ed' },                                                                  // strip
  { loser: 'ed' },                                                                  // strip — Ed naked
  { loser: 'other' },                                                               // strip
  { loser: 'ed',    card: '30 seconds of vibe — the other player controls the intensity.' },
  { loser: 'other' },                                                               // strip — other naked
  { loser: 'other', card: 'Edge {d3} times in a row.' },
  { loser: 'ed',    card: 'Edge with your eyes closed' },
  { loser: 'other', card: 'The Down Payment:' },
  { loser: 'other', card: 'The Long Saddle:' },
  { loser: 'ed',    card: '15 seconds of vibe — the other player controls the intensity.' },
  { loser: 'ed',    card: 'Edge {d3} times in a row.' },
  { loser: 'other', card: 'Owed after the game: 30 minutes of vibe with you in control' },
  { loser: 'other', card: 'The Down Payment:' },
  { loser: 'ed',    card: 'The Down Payment:' },
  { loser: 'ed',    card: 'The Echo:' },
  { loser: 'other', card: 'The other player controls your hands for {d3} minutes.' },
  { loser: 'ed',    card: 'Suck your dildo or your fingers for 20 seconds.' },
  { loser: 'other', card: 'The Relay: You cum, but collect your cum. Then the other player cums, then you cum again — each of you controls the other\'s vibe while they finish. If you fail to cum a second time, you must eat what you collected.' },
];

function findCard(text) {
  const exact = KIWINI_CARDS.find(c => c.text === text);
  return exact || KIWINI_CARDS.find(c => c.text.startsWith(text)) || null;
}

// [{ loser, card: index into KIWINI_CARDS or null, label }] — a card that can't be found is
// left as a random draw (and logged), so a reworded card never breaks the script.
export const TEST_SCRIPT = ROUNDS.map((r, n) => {
  const card = r.card ? findCard(r.card) : null;
  if (r.card && !card) console.warn(`Kiwini test script round ${n + 1}: no card matches "${r.card}"`);
  const short = card ? (card.text.length > 48 ? card.text.slice(0, 45) + '…' : card.text) : null;
  return {
    loser: r.loser,
    card: card ? card.i : null,
    label: r.card ? (short || `${r.card} (not found — random)`) : 'strip',
  };
});
