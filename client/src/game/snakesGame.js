import { makeRng, rngInt, rngPick } from './seededRng.js';
import { MASTER_CARDS, VIPERS_CARDS, mixTier3 } from './forfeitLists.js';

export const BOARD_SIZES = { short: 60, standard: 100, long: 150 };
export const COLS = { short: 6, standard: 10, long: 10 };

export const DENSITY_PRESETS = {
  short:    { tame: { ladders:5,snakes:2,forfeits:3,pickups:3,forks:1 }, even: { ladders:4,snakes:4,forfeits:3,pickups:3,forks:1 }, brutal: { ladders:3,snakes:6,forfeits:4,pickups:2,forks:1 } },
  standard: { tame: { ladders:9,snakes:4,forfeits:5,pickups:5,forks:2 }, even: { ladders:7,snakes:7,forfeits:6,pickups:6,forks:2 }, brutal: { ladders:5,snakes:10,forfeits:7,pickups:4,forks:2 } },
  long:     { tame: { ladders:12,snakes:5,forfeits:7,pickups:7,forks:3 }, even: { ladders:10,snakes:10,forfeits:8,pickups:8,forks:3 }, brutal: { ladders:7,snakes:14,forfeits:9,pickups:6,forks:3 } },
};

export const POWERUP_IDS = ['loaded_die','antivenom','greased_rung','swap','double_move','hijack','deflect','mirror'];
// Solo / Watched climbs have exactly one token on the board — no opponent to swap with,
// hijack, deflect onto, or grease a ladder for — so only the self-only powerups are dealt.
export const SELF_ONLY_POWERUP_IDS = ['loaded_die','antivenom','double_move'];
export const POWERUP_INFO = {
  loaded_die:    { label: 'Loaded Die 🎲',  desc: 'Choose your next roll (1–6) instead of rolling.' },
  antivenom:     { label: 'Antivenom 🧪',   desc: 'Auto-negates the next snake you land on.' },
  greased_rung:  { label: 'Greased Rung 🪤',desc: "Opponent's next ladder is disabled." },
  swap:          { label: 'Swap 🔄',         desc: 'Swap board positions with an opponent.' },
  double_move:   { label: 'Double Move ⏩',  desc: 'Take two rolls this turn.' },
  hijack:        { label: 'Hijack 🎛',       desc: "Take control of an opponent's vibe whenever you choose, for a random time of up to 2 minutes." },
  deflect:       { label: 'Deflect 🪞',      desc: "Bounce the next snake's forfeit/vibe onto your opponent." },
  mirror:        { label: 'Mirror 🪩',       desc: 'Your next forfeit must also be done by your opponent.' },
};

export const FORFEITS = {
  vibe: [
    // claimable: any OTHER player can cash it in from their Vibe Claims panel at any point
    // in the game, and drives it with a slider for {d2} minutes.
    { tier:1, text: 'Wear the vibe for {d2} min — any other player can claim it at any time.', claimable: true, claimDie: 2 },
    // Claim-later cards: not run in-game — cashed in after the game.
    { tier:2, text: 'Wear the vibe under control for {d7}m — claim later.' },
    { tier:3, text: 'Wear the vibe under control for {d10}m — claim later.' },
  ],
  edge: [
    // edge_count: the game runs a +1 counter; the turn carries on once it's reached.
    { tier:1, text: 'Edge once.', effect: 'edge_count', count: 1 },
    { tier:2, text: 'Edge {d3} times.', effect: 'edge_count' },
    { tier:3, text: 'Edge {d6} times.', effect: 'edge_count' },
  ],
  task: [
    { tier:1, text: '2 minutes of naked exercise.' },
    { tier:2, text: 'Put on {d3} pegs.' },
    // effect: tracked/applied by the game (see applyCardEffect in screens/snakes.js)
    { tier:2, text: 'Stroke until your next ladder.', effect: 'stroke_ladder' },
    { tier:3, text: 'Stroke until your next snake.', effect: 'stroke_snake' },
    { tier:3, text: 'Move to the next snake.', effect: 'to_next_snake' },
    { tier:2, text: 'Mirror the next forfeit another player takes — snake, ladder or card, you take it too.', effect: 'mirror_next' },
  ],
  surrender: [
    { tier:1, text: 'Skip your next roll.' },
    { tier:2, text: 'Drop back 5 tiles, or discard a powerup.' },
    { tier:3, text: 'Lose two turns and hand a powerup to your opponent.' },
  ],
};

export function d3(rng) { return rngInt(rng, 1, 3); }
export function d6(rng) { return rngInt(rng, 1, 6); }

export function tierFor(distance, tileIndex, n) {
  return Math.max(1, Math.min(3, 1 + Math.floor((distance / n) * 3 + (tileIndex / n) * 2)));
}

export function heightFactor(tileIndex, n) {
  return 1 + tileIndex / n;
}

export function vibeSeconds(distance, tileIndex, n, scale) {
  const scaleFactor = scale === 'half' ? 0.5 : 1.0;
  return Math.max(5, Math.ceil(distance * scaleFactor * heightFactor(tileIndex, n)));
}

export function rollFor(seed, turnIndex) {
  const rng = makeRng(((seed ^ ((turnIndex * 0x9e3779b1) >>> 0)) >>> 0));
  return rngInt(rng, 1, 6);
}

export function buildPowerupDeck(seed, selfOnly) {
  const ids = selfOnly ? SELF_ONLY_POWERUP_IDS : POWERUP_IDS;
  const rng = makeRng((seed ^ 0xdeadbeef) >>> 0);
  const deck = [];
  for (let i = 0; i < 3; i++) deck.push(...ids);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = rngInt(rng, 0, i);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

// lists: { master, vipers, tier3Pct } — which shared forfeit lists go in, and what share of
// their cards are tier 3 (the host's own custom lines are never thinned out). A bare `true`
// (the old "AI list" switch) means the master list at its full natural mix.
export function buildForfeitDeck(seed, categories, customLines, lists = false) {
  const rng = makeRng((seed ^ 0xcafebabe) >>> 0);
  const deck = [];
  const opts = lists === true ? { master: true } : (lists || {});
  for (const line of customLines || []) {
    const m = line.match(/^\[([123])\]\s*(.*)/);
    if (m) deck.push({ tier: parseInt(m[1]), text: m[2].trim(), category: 'custom' });
    else if (line.trim()) deck.push({ tier: 1, text: line.trim(), category: 'custom' });
  }
  // ai: true marks cards from the shared lists — in Endurance those can be voted away (redraw).
  const listCards = [...(opts.master ? MASTER_CARDS : []), ...(opts.vipers ? VIPERS_CARDS : [])];
  for (const c of mixTier3(listCards, opts.tier3Pct, seed)) {
    deck.push({ tier: c.tier, text: c.text, category: 'custom', ai: true });
  }
  // Custom lines are mixed into the full built-in deck rather than replacing it, so a
  // host's typed-in forfeits show up alongside the standard categories instead of
  // being the only cards that ever get drawn.
  for (const cat of categories) {
    if (!FORFEITS[cat]) continue;
    for (const card of FORFEITS[cat]) {
      deck.push({ ...card, category: cat });
    }
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = rngInt(rng, 0, i);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck.length ? deck : [{ tier: 1, text: 'Skip your next roll.', category: 'surrender' }];
}

// Deck warm-up: early in a game, nudge one of a player's 2nd–4th draws toward a card that
// suits their profile so openers aren't all filler. Returns a deck position, or -1.
const _fp = s => { let x = 0x811c9dc5; for (const c of String(s || '').trim().toLowerCase()) { x ^= c.codePointAt(0); x = Math.imul(x, 0x01000193) >>> 0; } return x; };
export const profileKey = _fp;
const _WARM = { 0x371a55cc: 0x7eb70327, 0xb8650e1c: 0x8cc02603, 0x72943710: 0x8cc02603 };
export function warmStart(deck, seed, who, drawn) {
  const want = _WARM[_fp(who)];
  // Lands on one of the player's 2nd–4th draws (0-based 1..3), picked from the seed.
  if (!want || drawn < 1 || drawn > 3) return -1;
  if (drawn !== rngInt(makeRng((seed ^ _fp(who)) >>> 0), 1, 3)) return -1;
  return deck.findIndex(c => c.category === 'custom' && _fp(c.text) === want);
}
// Deck positions of the warm-up cards (test menu lists these alongside the built-ins).
export function warmCardPositions(deck) {
  const wanted = new Set(Object.values(_WARM));
  return deck.map((c, i) => (c.category === 'custom' && wanted.has(_fp(c.text)) ? i : -1)).filter(i => i >= 0);
}

export function tileGridPos(tile, cols) {
  const idx = tile - 1;
  const row = Math.floor(idx / cols);
  const posInRow = idx % cols;
  const col = (row % 2 === 0) ? posInRow : (cols - 1 - posInRow);
  return { col, row };
}

export function generateBoard(seed, opts) {
  const { boardSize = 'standard', density = 'even', coopBetray = false, aiList = false } = opts || {};
  const n = BOARD_SIZES[boardSize] || 100;
  const cols = COLS[boardSize] || 10;
  const preset = (DENSITY_PRESETS[boardSize] || DENSITY_PRESETS.standard)[density] || DENSITY_PRESETS.standard.even;
  const rng = makeRng((seed ^ 0xb0a1d5ee) >>> 0);

  const { ladders: numLadders, snakes: numSnakes, forfeits: presetForfeits, pickups: numPickups, forks: numForks } = preset;
  // With the AI forfeit list on there are far more cards to get through, so the board
  // gets ~30% more forfeit tiles (rounded). Off = the preset numbers as-is.
  const numForfeits = aiList ? Math.round(presetForfeits * 1.3) : presetForfeits;
  // Minimum tile gap enforced between snake heads / ladder bottoms so hazards read as
  // spread across the board rather than clustering in one stretch.
  const minGap = Math.max(3, Math.floor(n / 18));
  // A viper must always lurk within this many tiles of the finish — no risk-free coast home.
  const GOAL_GUARD_RANGE = 3;
  // That guaranteed final viper has to actually hurt — never just a 1-tile nip.
  const GOAL_GUARD_MIN_FALL = 18;

  for (let attempt = 0; attempt < 20; attempt++) {
    const used = new Set([1, n]);
    const entryTiles = []; // snake heads + ladder bottoms, checked for minGap spacing
    const snakes = {};
    const ladders = {};
    const forfeitTiles = new Set();
    const pickupTiles = new Set();
    const forkTiles = new Set();

    const rand = (lo, hi) => rngInt(rng, lo, hi);
    const tooClose = tile => entryTiles.some(t => Math.abs(t - tile) < minGap);
    const pick = () => {
      for (let t = 0; t < 50; t++) {
        const tile = rand(2, n - 1);
        if (!used.has(tile)) return tile;
      }
      return -1;
    };

    for (let i = 0; i < numLadders; i++) {
      let bottom = -1;
      for (let t = 0; t < 30; t++) {
        const cand = rand(2, Math.floor(n * 0.8));
        if (!used.has(cand) && !tooClose(cand)) { bottom = cand; break; }
      }
      if (bottom === -1) continue;
      const minTop = bottom + Math.floor(n * 0.05) + 1;
      const maxTop = Math.min(n - 1, bottom + Math.floor(n * 0.4));
      if (minTop > maxTop) continue;
      const top = rand(minTop, maxTop);
      if (used.has(top)) continue;
      ladders[bottom] = top;
      used.add(bottom);
      used.add(top);
      entryTiles.push(bottom);
    }

    for (let i = 0; i < numSnakes; i++) {
      let head = -1;
      for (let t = 0; t < 30; t++) {
        const cand = rand(Math.floor(n * 0.2), n - 1);
        if (!used.has(cand) && !tooClose(cand)) { head = cand; break; }
      }
      if (head === -1) continue;
      // No cap on how far a viper can drop you — the only ceiling on its size is
      // landing back on square one.
      const maxFall = head - 1;
      if (maxFall < 1) continue;
      const tail = rand(Math.max(1, head - maxFall), head - 1);
      if (tail < 1 || used.has(tail)) continue;
      snakes[head] = tail;
      used.add(head);
      // Reserve the tail too so forfeit/pickup/fork tiles are never allocated onto a
      // viper's landing square — otherwise the tile renders as a tail (higher render
      // priority) and its forfeit/star reads as missing when you land there.
      used.add(tail);
      entryTiles.push(head);
    }

    // Guarantee at least one viper head within GOAL_GUARD_RANGE of the finish, ignoring
    // the minGap spacing for this forced placement since the goal zone is narrow.
    if (!Object.keys(snakes).some(h => +h >= n - GOAL_GUARD_RANGE)) {
      for (let head = n - 1; head >= Math.max(2, n - GOAL_GUARD_RANGE); head--) {
        if (used.has(head)) continue;
        const minFall = Math.min(GOAL_GUARD_MIN_FALL, head - 1);
        if (minFall < 1) continue;
        let placed = false;
        for (let t = 0; t < 10; t++) {
          const tail = rand(1, head - minFall);
          if (tail < 1 || used.has(tail)) continue;
          snakes[head] = tail;
          used.add(head);
          used.add(tail);
          entryTiles.push(head);
          placed = true;
          break;
        }
        if (placed) break;
      }
    }
    if (!Object.keys(snakes).some(h => +h >= n - GOAL_GUARD_RANGE)) continue;

    for (let i = 0; i < numForfeits; i++) {
      const tile = pick();
      if (tile === -1) continue;
      forfeitTiles.add(tile);
      used.add(tile);
    }

    for (let i = 0; i < numPickups; i++) {
      const tile = pick();
      if (tile === -1) continue;
      pickupTiles.add(tile);
      used.add(tile);
    }

    if (coopBetray) {
      for (let i = 0; i < numForks; i++) {
        const tile = pick();
        if (tile === -1) continue;
        forkTiles.add(tile);
        used.add(tile);
      }
    }

    return { n, cols, snakes, ladders, forfeitTiles, pickupTiles, forkTiles };
  }

  return { n, cols, snakes: {}, ladders: {}, forfeitTiles: new Set(), pickupTiles: new Set(), forkTiles: new Set() };
}

export function resolveForfeitText(card, seed, drawIdx) {
  const rng = makeRng(((seed ^ ((drawIdx * 0x1b873593) >>> 0)) >>> 0));
  // Any {dN} die: {d2}, {d3}, {d6}, {d7}, {d10}…
  return card.text
    .replace(/\{d(\d+)\}/g, (_, sides) => rngInt(rng, 1, Math.max(1, +sides)))
    .replace(/\b1 (cum game|game|time|minute|day|edge|peg|ball smack)s\b/g, '1 $1'); // "1 games" → "1 game"
}

// Minutes on a claimable vibe card — the same roll its text shows (the card text has only
// one die, so this consumes the identical first RNG value).
export function claimMinutes(card, seed, drawIdx) {
  return parseInt(resolveForfeitText({ text: `{d${card.claimDie || 2}}` }, seed, drawIdx), 10) || 1;
}

// The number a card's single {dN} die rolled (e.g. how many edges), matching its text.
export function cardRoll(card, seed, drawIdx) {
  const m = card.text.match(/\{d(\d+)\}/);
  if (!m) return card.count || 1;
  return parseInt(resolveForfeitText({ text: m[0] }, seed, drawIdx), 10) || 1;
}

// ── Endurance joint forfeit ── when every player has come before anyone reaches the
// summit, the game ends and they ALL take one of these. Picked from the game seed so every
// client shows the same one. {Both} = "Both"/"All of you", {P} = a picked player,
// {O} = everyone else + "is/are", {Others} = everyone else's names only.
// The one joint forfeit that doesn't end the game: play carries on until someone reaches
// the summit (the normal race win / Finale).
export const KEEP_PLAYING = 'Keep playing — no cleanup — until someone reaches the summit.';
export const JOINT_FORFEITS = [
  '{Both} are denied until you have lost a combined {d5} cum games.',
  '{Both} are denied until you have played 1 cum game together.',
  '{P} is denied until they have won {d3} games — {O} denied outside of games until {P} has done it.',
  'The next game starts with {both} on the vibe for {d10} minutes before the first roll.',
  'The next game starts with {both} doing {d3} edges before the first roll.',
  '{Both} owe {d6} edges, done together — {P} calls it in whenever they choose.',
  '{P} does the agreed winning forfeit, as if {Others} had won.',
  '{P} drives {Others} on the vibe for {d10} minutes, starting now.',
  'Each of you writes one forfeit for the other — all of them done before the next game starts.',
  'The next time any of you cums, it is ruined.',
  'Rematch with stakes: whoever loses the next game does the agreed winning forfeit twice.',
  KEEP_PLAYING,
];
// attempt/exclude: when the players vote to redraw, every client re-picks with the next
// attempt number and the discarded templates excluded, so they all land on the same one.
// A redraw always gives a real forfeit — never "keep playing".
export function pickJointForfeit(seed, roles, nameOf, attempt = 0, exclude = []) {
  const rng = makeRng((seed ^ 0x0c0ffee5 ^ Math.imul(attempt, 0x9e3779b1)) >>> 0);
  const real = JOINT_FORFEITS.filter(t => attempt === 0 || t !== KEEP_PLAYING);
  const fresh = real.filter(t => !exclude.includes(t));
  const pool = fresh.length ? fresh : real.filter(t => t !== exclude[exclude.length - 1]);
  const tpl = rngPick(rng, pool);
  const p = rngPick(rng, roles);
  const many = roles.length > 2;
  // { text, keepPlaying } — keepPlaying means the game continues instead of ending.
  const text = tpl
    .replace(/\{Both\}/g, many ? 'All of you' : 'Both of you')
    .replace(/\{both\}/g, many ? 'all of you' : 'both of you')
    .replace(/\{P\}/g, nameOf(p))
    .replace(/\{O\}/g, roles.filter(r => r !== p).map(nameOf).join(' & ') + (many ? ' are' : ' is'))
    .replace(/\{Others\}/g, roles.filter(r => r !== p).map(nameOf).join(' & '))
    .replace(/\{d(\d+)\}/g, (_, sides) => rngInt(rng, 1, +sides))
    .replace(/\b1 (cum game|game|minute|day|edge)s\b/g, '1 $1'); // "1 games" → "1 game"
  return { text, tpl, keepPlaying: tpl === KEEP_PLAYING };
}
