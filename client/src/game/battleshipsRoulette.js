import { makeRng, rngInt } from './seededRng.js';
import { ROULETTE_MASTER_CARDS } from './forfeitLists.js';

// Battleships "Forfeit Roulette": one end-of-game forfeit is always showing. Whatever is
// showing when the last ship sinks is what gets paid — by the loser, or (rare "twist"
// cards) by the winner. Each sink before that lets the sinker keep it or swap to one offer.
//
// Cards come from a seeded dealer, so both clients agree on the opening card, every swap
// offer and every dice roll with no extra messages. Level 3 cards drift towards the end of
// the game; a card is never dealt twice.
//
// Every line names who does what — "the loser" / "the winner" — so it reads the same on
// both screens before anyone knows how the game will end.

// Level 2: medium, done straight after the game. The loser pays.
export const LEVEL2 = [
  'The loser does {d6} edges — the winner controls the vibe.',
  'The loser edges once for every ship the winner still has afloat.',
  'The loser spanks their balls {d6} times for every ship the winner still has afloat.',
  'The loser edges twice while the winner controls the vibe.',
  'The loser takes a {d10}-minute vibe session, hands off — the winner controls it.',
  'The loser wears pegs for 10 minutes.',
  'The loser edges {d3} times with no hands — vibe only, the winner controls it.',
  'The loser narrates {d3} edges out loud to the winner.',
  'The loser takes 20 ball smacks.',
  'The loser edges on the winner’s countdown from 30.',
  'The loser does {d20} push-ups, then edges.',
  'The loser strokes until the winner says stop (up to 5 minutes) — no cumming.',
  'The loser is denied for the rest of today.',
  'The loser takes 60 seconds of the vibe at full power — no stopping, no hands.',
  'The loser puts pegs on and edges {d3} times.',
  'The loser kneels and edges {d3} times on the winner’s count.',
  'The loser keeps their hands behind their back for a {d6}-minute vibe session the winner controls.',
  'The loser edges once, then takes {d6} ball smacks — repeated {d3} times.',
  'The winner chooses: the loser does {d3} edges now, or takes a {d10}-minute vibe session the winner controls.',
  'The loser edges {d3} times, with the winner picking the vibe pattern each time.',
];

// Level 3: heavy, after-game stakes. The loser pays.
export const LEVEL3 = [
  'The loser gets 1 day of game-based denial.',
  'The winner sets the rules for the next game.',
  'In the next game together, the loser strokes continuously whenever they are behind.',
  'The winner controls the loser’s vibe for a total of {3-20} min, at times of the winner’s choosing.',
  'The loser gets one orgasm of game denial.',
  'The loser cums, if they haven’t already.',
  'The loser is denied until the winner has played {d3} cum games.',
  'The next {d3} times the loser beats the winner, the loser also has to cum.',
  'The next time the loser vibes the winner to cum, the loser wears the vibe mirroring the same pattern and duration.',
  'The next {d3} times the winner cums, the loser has to edge at the same time.',
  'The next time the winner cums, the loser must cum within 10 minutes — or be denied for a day.',
  'The loser is denied until they lose another game to the winner.',
  'The loser is denied until they win {d3} games against the winner.',
  'The loser’s next cum is ruined, at a moment the winner picks.',
  'The loser’s next cum is vibed post-cum for as long as the winner chooses.',
  'In the next game together, the winner gives the loser one forfeit from this list before the first move.',
  'In the next game, the winner chooses the loser’s vibe pattern and tempo for the whole game.',
  'For the next {d3} games together, the loser has to cum — the winner doesn’t.',
  'For the next {d7} days the loser may only cum during a game with the winner.',
  'The next {d3} times the loser wants to cum outside a game, they ask the winner first — the winner can say no.',
  'The loser owes the winner {d6} edges, called in any time this week.',
  'The loser owes the winner a 10-minute vibe session under the winner’s control, claimed within a week.',
  'In the next game together, the loser wears pegs for the first 10 minutes.',
  'Next game, if the winner loses, the loser takes the winner’s losing forfeit as well.',
  'The next time the loser draws a non-vibe forfeit in any game, they do it twice.',
  'The next {d3} non-vibe forfeits the winner draws in any game, the winner can pass to the loser.',
  'The loser edges every morning for {d3} days, reporting each one to the winner.',
  'In the next game together, the loser edges once every time they suffer a setback — a lost ship, a snake, a lost round.',
  'The loser cums now — and any further cum today earns them a day of denial each.',
  'The next time the loser cums, the winner chooses how and when.',
  'The loser’s next win against the winner doesn’t count — they must win twice in a row.',
  'The next time the winner is denied by a game, the loser shares the denial.',
  'The next time the winner cums in a game, the loser owes one too — to be cashed in whenever the winner says.',
  'If the loser cums before the winner in the next game, the loser is denied for {d3} days.',
  'The winner can vibe the loser once at night within the next {d7} days.',
  'The winner chooses the next game the two of them play and all its settings.',
  'The agreed losing forfeit for the next game together is doubled for the loser only.',
  'The loser is denied until they have made the winner cum in {d3} games.',
  'The next time the winner beats the loser, the winner also chooses a second losing forfeit for them.',
  'The next {d3} times the loser has to edge in any game, they edge twice instead.',
  'Each time the loser cums in the next {d7} days, they owe the winner {d3} edges.',
  'In the next game, the loser may not use power-ups at all.',
  'The next time the loser vibes the winner in any game, the winner vibes the loser back for the same time straight after.',
  'The loser is denied until the winner has cum {d3} times with the loser watching.',
  'For the next {d3} games together, the loser must edge {d3} times before each one starts.',
];

// Twist: the WINNER pays. Rare — a small flat chance on every deal.
export const WINNER_PAYS = [
  'Twist — the winner does {d3} edges, and the loser controls the vibe.',
  'Twist — the winner takes a {d6}-minute vibe session controlled by the loser.',
  'Twist — the winner spanks their balls {d6} times for every ship they lost.',
  'Twist — the winner edges once for every ship they lost (at least once).',
  'Twist — the winner edges once on the loser’s countdown from 30.',
  'Twist — the loser picks a level 2 forfeit from any game for the winner.',
];
export const WINNER_CHANCE = 0.05;

function rollDice(rng, text) {
  // {dN} rolls 1–N; {A-B} rolls A–B
  const out = text
    .replace(/\{d(\d+)\}/g, (_, n) => String(rngInt(rng, 1, +n)))
    .replace(/\{(\d+)-(\d+)\}/g, (_, a, b) => String(rngInt(rng, +a, +b)));
  // A roll of 1 shouldn't read "next 1 games" / "1 edges"
  return out
    .replace(/\b1 (cum |non-vibe |ball )?(game|time|edge|day|minute|forfeit|push-up|smack)s\b/g, '1 $1$2')
    .replace(/\bnext 1 /g, 'next ')
    .replace(/\b1 time\b/g, 'once');
}

function shuffle(rng, arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Chance a loser card is level 3, by game progress (0 = start, 1 = the leader is one ship
// from winning): ~10% at the start → ~90% at the end.
export function level3Chance(progress) {
  const p = Math.min(1, Math.max(0, progress));
  return 0.1 + 0.8 * p * p;
}

// draw(progress) → { level: 2|3, payer: 'loser'|'winner', id, text }. Both clients call it
// at the same moments (game start, then once per non-final sink) with the same progress.
export function createRouletteDealer(seed) {
  const rng = makeRng(((seed >>> 0) ^ 0x7a3c51e9) >>> 0);
  // Shared master-list cards are written from the payer's side ("you", "the other player"),
  // so they're shown as "The loser: …" — the other player is then the winner.
  const master = ROULETTE_MASTER_CARDS.map((c, i) => ({ id: `m-${i}`, tier: c.tier, text: `The loser: ${c.text}` }));
  const l2 = shuffle(rng, [...LEVEL2.map((text, i) => ({ id: `l2-${i}`, text })), ...master.filter(c => c.tier < 3)]);
  const l3 = shuffle(rng, [...LEVEL3.map((text, i) => ({ id: `l3-${i}`, text })), ...master.filter(c => c.tier >= 3)]);
  const win = shuffle(rng, WINNER_PAYS.map((text, i) => ({ id: `w-${i}`, text })));
  return {
    draw(progress) {
      // Fixed number of rng calls per draw keeps both clients' streams in step.
      const twistRoll = rng(), levelRoll = rng();
      if (twistRoll < WINNER_CHANCE && win.length) {
        const c = win.shift();
        return { level: 2, payer: 'winner', id: c.id, text: rollDice(rng, c.text) };
      }
      const want3 = levelRoll < level3Chance(progress);
      const pile = (want3 && l3.length) || !l2.length ? l3 : l2;
      const c = pile.shift();
      if (!c) return null;
      return { level: pile === l3 ? 3 : 2, payer: 'loser', id: c.id, text: rollDice(rng, c.text) };
    },
  };
}
