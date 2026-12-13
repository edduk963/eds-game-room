// Hi-Lo v2 "Push Your Luck" — server-authoritative engine (2 players). See HILO_V2.md.
//
// With bluffing on, the dealer has to see the next card before the guesser does (Liar's
// Dealer); with it off (the default) the guesser just calls Higher or Lower. Either way the
// deck can't live on the clients: the server deals, and each player gets a view with only
// what they're allowed to see (hiloView). Clients send actions (hiloAction).
//
// Hooks the caller supplies:
//   onChange() — state changed; push fresh views to everyone

export const HL = {
  CARD_BASE: 2,           // seconds a correct guess adds before odds scaling
  CARD_ODDS: 10,          // …plus CARD_ODDS × (1 − p) / p
  CARD_CAP: 30,           // cap on one card's seconds (before Heat), so a near-impossible call can't add minutes
  INTENSITY_BASE: 0.30,
  INTENSITY_STREAK: 0.07,
  INTENSITY_HEAT: 0.05,
  HEAT_MULT_STEP: 0.2,
  MAX_HEAT: 6,            // Heat stops rising here (×2.2 pots, +30% intensity)
  LAST_ORDERS_HEAT: 8,    // …and Last Orders pushes it past that
  VIBE_CAP: 120,          // no single vibe runs longer than this many seconds
  MIN_STREAK: 2,          // + 1 per 3 Heat levels
  DANGER: 15,             // × Heat multiplier
  CAUGHT_SECS: 25,
  CAUGHT_LEVEL: 1.0,
  SNAP_MIN: 5,            // a Snap on an empty pot still buzzes both of you
  MIRROR_EARN_SECS: 25,
  MIRROR_EARN_LEVEL: 0.5,
  LAST_ORDERS_MS: 9 * 60 * 1000,
  LOADED_EVERY: 3,
  LOADED_MAX: 2,
  LOADED_HEAT: 3,
  CLAIM_MIN_PER_LIFE: 2,  // end-of-game claim-later: minutes of vibe per life the winner has left
};

const SUITS = ['♠', '♥', '♦', '♣'];
const NAMES = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const opposite = (dir) => (dir === 'higher' ? 'lower' : 'higher');
const now = () => Date.now();
const round1 = (n) => Math.round(n * 10) / 10;

// `decks` standard 52-card decks shuffled together. The game ends when they run out.
function newDeck(rng, decks = 1) {
  const d = [];
  for (let k = 0; k < decks; k++) for (const suit of SUITS) for (let v = 1; v <= 13; v++) d.push({ value: v, suit, name: NAMES[v] });
  for (let i = d.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}

// ── Forfeits ─────────────────────────────────────────────────────────────────
//
// Line format: "[<tier><speed>] text", tier 1–3, speed i (instant) / l (lingering) /
// t (tab). No speed tag = instant. {dN} dice are rolled when the card is drawn.
// Built-in cards may carry an `effect` the engine enforces; custom lines are honour-system
// except for their end condition, which is read from the wording.

export const STARTER_FORFEITS = [
  // Tier 1: instant
  '[1i] 10 star jumps.',
  '[1i] 10 push-ups.',
  '[1i] 10 ball smacks.',
  '[1i] Spank your balls {d6} times.',
  "[1i] Ball smacks equal to the current card's value (picture cards count 10).",
  '[1i] Edge once, right now.',
  "[1i] Edge on the other player's countdown from 10.",
  '[1i] Hold a plank for 20 seconds.',
  "[1i] Say out loud how many lives you have left and what you'll do to the other player when you win.",
  '[1i] The other player names a card value. Ball smacks equal to it.',
  // Tier 1: lingering
  '[1l] Hands behind your back until you bank.',
  '[1l] Stroke until you next bank.',
  '[1l] Kneel for the next 3 cards.',
  '[1l] Edge before your next guess.',
  '[1l] Your next claim as dealer must be the truth.',
  '[1l] Stroke whenever you are the dealer, until you miss.',
  // Tier 2: instant
  '[2i] Edge twice in a row.',
  '[2i] Edge, then 10 push-ups while still on the edge.',
  '[2i] {d6}+{d6} ball smacks.',
  '[2i] Hold an edge for 30 seconds.',
  '[2i] 2 pegs, on and off again, for 30 seconds.',
  // Tier 2: lingering
  '[2l] Your next pot is taken on the head.',
  '[2l] Every 7 that shows for the rest of the game: edge.',
  '[2l] 2 pegs until you bank.',
  '[2l] Stroke continuously until you miss.',
  "[2l] You can't Trust a claim for the next 3 cards — you must Call it.",
  '[2l] Every time you push past the danger line until you miss, {d6} ball smacks.',
  '[2l] Your next pot runs at 100%.',
  '[2l] Edge every time a picture card shows, for the next 6 cards.',
  "[2l] You can't escape (Space) until the next Snap.",
  // Tier 2: tab
  '[2t] Owe {d6} edges.',
  '[2t] Owe one edge for every life you have lost this game.',
  "[2t] Owe 60 seconds of stroking at the other player's chosen pace.",
  // Tier 3: instant
  '[3i] Edge three times in a row.',
  '[3i] Hold an edge for 60 seconds.',
  '[3i] Edge with the vibe at 100% on the head.',
  // Tier 3: lingering
  '[3l] The next Snap: you take the whole pot alone, whoever caused it.',
  '[3l] Your banked pots count double against you for the rest of the game.',
  '[3l] Stroke continuously for the rest of the game.',
  '[3l] Every miss for the rest of the game costs an edge, past the line or not.',
  '[3l] Your escape price is doubled for the rest of the game.',
  // Tier 3: tab
  '[3t] Owe {d6}+{d6} edges.',
  '[3t] After the game the other player can vibe you for 2 minutes × the value of the card you lost on. Claim at a time of their choosing.',
  '[3t] After the game the other player can make you edge the value of the card you lost on.',
  "[3t] Owe {d6} minutes of vibe under the other player's control, claimed at a time of their choosing.",
  '[3t] +1 day denial.',
];

export function parseForfeitLine(raw) {
  const line = String(raw || '').trim();
  if (!line || line.startsWith('#')) return null;
  const m = line.match(/^\[(\d)\s*([ilt])?\]\s*(.+)$/i);
  const tier = m ? Math.max(1, Math.min(3, parseInt(m[1], 10))) : 1;
  const speed = m && m[2] ? m[2].toLowerCase() : 'i';
  const text = (m ? m[3] : line).trim().slice(0, 240);
  if (!text) return null;
  return { tier, speed, text };
}

// When a lingering forfeit ends, read from its wording. 'manual' = its owner marks it done.
function untilOf(text) {
  const t = text.toLowerCase();
  let m;
  if (/for the rest of the game/.test(t)) return { until: 'game' };
  if ((m = t.match(/for the next (\d+) cards?/))) return { until: 'cards', n: parseInt(m[1], 10) };
  if (/until you (next )?bank/.test(t)) return { until: 'bank' };
  if (/until you miss/.test(t)) return { until: 'miss' };
  if (/until a 7 shows/.test(t)) return { until: 'seven' };
  if (/until the next snap|^the next snap/.test(t)) return { until: 'snap' };
  if (/before your next guess/.test(t)) return { until: 'guess' };
  if (/your next claim/.test(t)) return { until: 'claim' };
  if (/your next pot/.test(t)) return { until: 'pot' };
  return { until: 'manual' };
}

// Mechanics the engine enforces for lingering cards (recognised by wording, so a custom
// line that says the same thing gets the same rule).
function effectOf(text) {
  const t = text.toLowerCase();
  if (/can't trust|cannot trust|must call it/.test(t)) return 'mustCall';
  if (/can't escape|cannot escape/.test(t)) return 'noEscape';
  if (/next claim as dealer must be the truth/.test(t)) return 'truthClaim';
  if (/banked pots count double/.test(t)) return 'potsDouble';
  if (/escape price is doubled/.test(t)) return 'escapeDouble';
  if (/next pot runs at 100%/.test(t)) return 'potMax';
  if (/take the whole pot alone/.test(t)) return 'snapAlone';
  return null;
}

// Reminders: lingering cards that ask for something each time an event happens.
function triggerOf(text) {
  const t = text.toLowerCase();
  if (/every 7/.test(t)) return 'seven';
  if (/picture card/.test(t)) return 'picture';
  if (/every time you push past the danger line/.test(t)) return 'pushPast';
  if (/every miss/.test(t)) return 'miss';
  return null;
}

function rollDice(text, rng) {
  return text.replace(/\{d(\d+)\}/gi, (_, n) => String(1 + Math.floor(rng() * Math.max(2, parseInt(n, 10)))))
    // "3+5 ball smacks" reads better as "8 ball smacks"
    .replace(/\b(\d+)\+(\d+)\b/g, (_, a, b) => String(parseInt(a, 10) + parseInt(b, 10)));
}

// ── Setup ────────────────────────────────────────────────────────────────────

export function createHiloGame({ roles, names = {}, lives = 5, loadedPots = false, lastOrders = true,
  bluff = false, decks = 0, forfeitLines = [], rng = Math.random, hooks = {} }) {
  // Deck size 1–6, or 0 for a random 2–8 decks.
  const deckCount = Number.isInteger(decks) && decks >= 1 && decks <= 6 ? decks : 2 + Math.floor(rng() * 7);
  // Without bluffing there are no claims, so forfeits about claims (truth / must Call) are left out.
  const pool = [...STARTER_FORFEITS, ...forfeitLines].map(parseForfeitLine).filter(Boolean)
    .filter(c => bluff || !['truthClaim', 'mustCall'].includes(effectOf(c.text)));
  const g = {
    roles: [...roles],               // ['host', 'guest']
    names: { ...names },
    rng,
    hooks,
    opts: { lives, loadedPots, lastOrders, bluff, decks: deckCount },
    pool,
    deck: newDeck(rng, deckCount),
    current: null,
    lives: Object.fromEntries(roles.map(r => [r, lives])),
    lost: Object.fromEntries(roles.map(r => [r, 0])),        // lives lost, for "one edge per life lost"
    vibeTaken: Object.fromEntries(roles.map(r => [r, 0])),   // seconds of vibe each player sat through (deck-out tie-break)
    mirrors: Object.fromEntries(roles.map(r => [r, 0])),
    ddUsedHeat: Object.fromEntries(roles.map(r => [r, -1])), // Heat level each player last doubled at
    guesser: null,
    turnNo: 0,
    heat: 0,
    lastOrdersOn: false,
    startedAt: now(),
    phase: 'claim',                  // claim | call | decide | pick | deckout | settle | over
    claim: null,                     // 'higher' | 'lower'
    truthful: null,
    pot: 0,
    streak: 0,
    intensity: HL.INTENSITY_BASE,
    doubled: false,
    potCards: [],                    // Loaded Pots: face-down forfeits riding on the pot
    reveal: null,                    // last revealed card and what it meant
    vibes: [],                       // { id, kind, level, secs, startAt, endAt, from, shared, seed, mirror, targets: { role: { state, price } } }
    nextId: 1,
    vibeTimers: new Map(),
    lingering: [],                   // { id, who, text, tier, until, n, effect, trigger }
    tabs: Object.fromEntries(roles.map(r => [r, []])),       // { id, text, tier }
    instants: [],                    // { id, who, text, tier, why }
    pick: null,                      // { picker, victim, options: [card], dest: 'linger'|'tab', why, then }
    over: null,                      // { winner, loser, reason, moved }
    log: [],
    lastOrdersTimer: null,
    disposed: false,
  };
  g.current = drawCard(g);
  g.guesser = roles[Math.floor(rng() * roles.length)];
  log(g, `${deckCount} deck${deckCount === 1 ? '' : 's'} (${g.deck.length + 1} cards). ${nm(g, g.guesser)} guesses first. First card: ${cardName(g.current)}.`);
  if (lastOrders) {
    g.lastOrdersTimer = setTimeout(() => { triggerLastOrders(g); changed(g); }, HL.LAST_ORDERS_MS);
  }
  startTurn(g, g.guesser, true);
  return g;
}

export function hiloDispose(g) {
  if (!g || g.disposed) return;
  g.disposed = true;
  clearTimeout(g.lastOrdersTimer);
  for (const t of g.vibeTimers.values()) clearTimeout(t);
  g.vibeTimers.clear();
}

// ── Small helpers ────────────────────────────────────────────────────────────

function cardName(c) { return c ? `${c.name}${c.suit}` : '?'; }
function nm(g, role) { return g.names[role] || role; }
function other(g, role) { return g.roles.find(r => r !== role); }
function dealer(g) { return other(g, g.guesser); }
function changed(g) { if (!g.disposed) g.hooks.onChange?.(); }
function log(g, text, who = null) {
  g.log.push({ t: now(), text, who });
  if (g.log.length > 300) g.log.shift();
}

function heatMult(g) { return 1 + HL.HEAT_MULT_STEP * g.heat; }
function tier(g) { return g.heat >= 5 ? 3 : g.heat >= 2 ? 2 : 1; }
function dangerLine(g) { return g.lastOrdersOn ? 0 : round1(HL.DANGER * heatMult(g)); }
// Last Orders: you can bank after any correct guess, and every vibe runs at 100% — the only
// thing left to play for is how long.
function minStreak(g) { return g.lastOrdersOn ? 1 : HL.MIN_STREAK + Math.floor(g.heat / 3); }
function currentIntensity(g) {
  if (g.lastOrdersOn) return 1;
  return Math.min(1, HL.INTENSITY_BASE + HL.INTENSITY_STREAK * g.streak + HL.INTENSITY_HEAT * g.heat);
}
function hasEffect(g, who, effect) { return g.lingering.some(f => f.who === who && f.effect === effect); }

// Chance that a call in `dir` is right, from what's left in the deck (ties count as wrong).
function odds(g, dir) {
  const left = g.deck.length ? g.deck : null;
  if (!left) return 0.5;
  const v = g.current.value;
  const hits = left.filter(c => (dir === 'higher' ? c.value > v : c.value < v)).length;
  return hits / left.length;
}

// No reshuffle: once the last card is turned over, no new turn starts and the game ends.
function drawCard(g) {
  return g.deck.pop();
}

function ddAvailable(g) {
  const d = dealer(g);
  return g.phase === 'claim' && g.streak > 0 && g.pot > 0 && !g.doubled && g.ddUsedHeat[d] !== g.heat;
}

// ── Turns ────────────────────────────────────────────────────────────────────

function triggerLastOrders(g) {
  if (g.over || g.lastOrdersOn) return;
  g.lastOrdersOn = true;
  g.heat = HL.LAST_ORDERS_HEAT;
  g.intensity = currentIntensity(g);
  log(g, '🔔 Last Orders! Every vibe runs at 100% now, and you can bank after any correct guess. Every miss costs a life and every bank is a knockout.');
}

function startTurn(g, guesser, first = false) {
  if (!g.deck.length) { deckOut(g); return; }
  g.guesser = guesser;
  g.turnNo++;
  if (!g.lastOrdersOn) g.heat = Math.min(HL.MAX_HEAT, Math.floor((g.turnNo - 1) / 2));
  g.pot = 0;
  g.streak = 0;
  g.intensity = currentIntensity(g);
  g.doubled = false;
  g.potCards = [];
  g.claim = null;
  g.truthful = null;
  g.phase = 'claim';
  if (!first) log(g, `${nm(g, guesser)}'s turn to guess. ${nm(g, dealer(g))} deals. Heat ${g.heat}.`);
}

// The deck has run out: no more turns. Any vibes still running play out (and can still be
// escaped), and forfeits still showing get done; then the player with more lives wins — on
// equal lives, whoever sat through less vibe time.
function deckOut(g) {
  if (g.over) return;
  if (g.phase !== 'deckout') {
    g.phase = 'deckout';
    g.pot = 0;
    g.potCards = [];
    log(g, '🂠 The deck has run out — no more cards. Last vibes play out, then the game ends.');
  }
  if (g.vibes.length || g.instants.length) return;
  const [a, b] = g.roles;
  let winner;
  if (g.lives[a] !== g.lives[b]) winner = g.lives[a] > g.lives[b] ? a : b;
  else if (round1(g.vibeTaken[a]) !== round1(g.vibeTaken[b])) winner = g.vibeTaken[a] < g.vibeTaken[b] ? a : b;
  else winner = g.roles[Math.floor(g.rng() * 2)];
  const why = g.lives[a] !== g.lives[b] ? 'more lives left'
    : `equal lives, and ${fmtSecs(g.vibeTaken[winner])} of vibe taken against ${fmtSecs(g.vibeTaken[other(g, winner)])}`;
  finish(g, winner, `the deck ran out — ${why}`);
}
function fmtSecs(n) { return `${Math.round(n)}s`; }

function loseLife(g, who, why) {
  g.lives[who] = Math.max(0, g.lives[who] - 1);
  g.lost[who]++;
  log(g, `💔 ${nm(g, who)} loses a life (${why}). ${g.lives[who]} left.`, who);
  if (g.lives[who] <= 0) finish(g, other(g, who), `${nm(g, who)} ran out of lives`);
}

// ── Forfeit dealing ──────────────────────────────────────────────────────────

function drawFrom(g, speeds, t, n = 1) {
  // Prefer the exact tier; fall back to lower tiers, then anything with the right speed.
  let cands = g.pool.filter(c => speeds.includes(c.speed) && c.tier === t);
  for (let tt = t - 1; !cands.length && tt >= 1; tt--) cands = g.pool.filter(c => speeds.includes(c.speed) && c.tier === tt);
  if (!cands.length) cands = g.pool.filter(c => speeds.includes(c.speed));
  if (!cands.length) cands = g.pool;
  const out = [];
  const bag = [...cands];
  for (let i = 0; i < n && bag.length; i++) {
    const c = bag.splice(Math.floor(g.rng() * bag.length), 1)[0];
    out.push({ ...c, text: rollDice(c.text, g.rng) });
  }
  return out;
}

function escapePrice(g, who) {
  const n = hasEffect(g, who, 'escapeDouble') ? 2 : 1;
  // Already carrying a lingering forfeit: the price has to be one they can actually pay now.
  const speeds = g.lingering.some(f => f.who === who) ? ['i'] : ['i', 'l'];
  return drawFrom(g, speeds, tier(g), n);
}

// Hand a forfeit card to a player: instants wait for them to tick Done, lingering cards go
// in the Active strip (one at a time — a second one goes on the tab), tab cards are owed.
function giveForfeit(g, who, card, why) {
  const id = g.nextId++;
  if (card.speed === 'l' && g.lingering.some(f => f.who === who)) {
    // One lingering forfeit at a time. A lingering card makes no sense as a debt
    // ("…for the rest of the game" owed after the game), so swap it for a tab card.
    const swap = drawFrom(g, ['t'], card.tier)[0];
    if (swap) {
      g.tabs[who].push({ id, text: swap.text, tier: swap.tier, why });
      log(g, `📝 ${nm(g, who)} already has a lingering forfeit — a tab card instead: ${swap.text}`, who);
      return;
    }
  }
  if (card.speed === 'l') {
    const u = untilOf(card.text);
    g.lingering.push({ id, who, text: card.text, tier: card.tier, until: u.until, n: u.n ?? null,
      effect: effectOf(card.text), trigger: triggerOf(card.text), why });
    log(g, `⏳ ${nm(g, who)}: ${card.text}`, who);
  } else if (card.speed === 't') {
    g.tabs[who].push({ id, text: card.text, tier: card.tier, why });
    log(g, `📝 On ${nm(g, who)}'s tab: ${card.text}`, who);
  } else {
    g.instants.push({ id, who, text: card.text, tier: card.tier, why });
    log(g, `⚡ ${nm(g, who)}: ${card.text}`, who);
  }
}

function clearLingering(g, pred, why) {
  const done = g.lingering.filter(pred);
  if (!done.length) return;
  g.lingering = g.lingering.filter(f => !done.includes(f));
  for (const f of done) log(g, `✓ ${nm(g, f.who)} is free of: ${f.text}${why ? ` (${why})` : ''}`, f.who);
}

function remind(g, kind, extra = {}) {
  for (const f of g.lingering) {
    if (f.trigger !== kind) continue;
    if (kind === 'pushPast' && f.who !== extra.who) continue;
    if (kind === 'miss' && f.who !== extra.who) continue;
    log(g, `🔔 ${nm(g, f.who)}: ${f.text}`, f.who);
  }
}

// A card was turned over: tick down "next N cards", end "until a 7 shows".
function onCardShown(g, card) {
  for (const f of g.lingering) if (f.until === 'cards' && f.n > 0) f.n--;
  clearLingering(g, f => f.until === 'cards' && f.n <= 0, 'cards done');
  if (card.value === 7) {
    remind(g, 'seven');
    clearLingering(g, f => f.until === 'seven', 'a 7 showed');
  }
  if (card.value >= 11) remind(g, 'picture');
}

function startPick(g, picker, victim, speeds, dest, why, then) {
  if (speeds.includes('l') && g.lingering.some(f => f.who === victim)) speeds = ['t'];
  const options = drawFrom(g, speeds, tier(g), 2);
  g.pick = { picker, victim, options, dest, why, then };
  g.phase = 'pick';
}

// ── Vibes ────────────────────────────────────────────────────────────────────

function startVibe(g, { kind, targets, secs, level, from = null, shared = false }) {
  secs = round1(Math.max(1, Math.min(HL.VIBE_CAP, secs)));
  const id = g.nextId++;
  const t = now();
  const v = {
    id, kind, level: Math.max(0.05, Math.min(1, level)), secs, startAt: t, endAt: t + secs * 1000,
    from, shared, seed: (g.rng() * 0xffffffff) >>> 0, mirror: false, targets: {},
  };
  for (const r of targets) v.targets[r] = { state: 'on', price: escapePrice(g, r) };
  g.vibes.push(v);
  g.vibeTimers.set(id, setTimeout(() => { endVibe(g, v); changed(g); }, secs * 1000 + 50));
  return v;
}

function endVibe(g, v) {
  if (!g.vibes.includes(v)) return;
  clearTimeout(g.vibeTimers.get(v.id));
  g.vibeTimers.delete(v.id);
  g.vibes = g.vibes.filter(x => x !== v);
  if (g.over) return;
  // Held on through a big banked pot without escaping: earn a Mirror.
  if (v.kind === 'pot' && !v.mirror && v.secs >= HL.MIRROR_EARN_SECS && v.level >= HL.MIRROR_EARN_LEVEL) {
    for (const [r, t] of Object.entries(v.targets)) {
      if (t.state === 'on' && g.mirrors[r] < 1 && r !== v.from) {
        g.mirrors[r] = 1;
        log(g, `🪞 ${nm(g, r)} held on through it — Mirror earned.`, r);
      }
    }
  }
  if (v.mirror && Object.values(v.targets).every(t => t.state === 'on')) {
    log(g, '🪞 Nobody broke — both of you held on through the Mirror.');
  }
  for (const [r, t] of Object.entries(v.targets)) {
    if (t.state !== 'on') continue;
    t.state = 'done';
    g.vibeTaken[r] += v.secs;
  }
  if (g.phase === 'deckout') deckOut(g);
}

function activeVibe(g, id) {
  const v = g.vibes.find(x => x.id === id);
  return v && now() < v.endAt ? v : null;
}

// ── Actions ──────────────────────────────────────────────────────────────────

function blocked(g) {
  if (g.instants.length) return 'Waiting for a forfeit to be done.';
  return null;
}

function doDouble(g, who) {
  if (who !== dealer(g)) return 'Only the dealer can Double Down.';
  if (!ddAvailable(g)) return "You can't Double Down right now.";
  g.pot = round1(g.pot * 2);
  g.doubled = true;
  g.ddUsedHeat[who] = g.heat;
  log(g, `✖2 ${nm(g, who)} doubles the pot to ${g.pot}s. If ${nm(g, g.guesser)} misses now, they take all of it.`);
  return null;
}

function doClaim(g, who, dir) {
  if (!g.opts.bluff) return 'The dealer makes no claims in this game.';
  if (g.phase !== 'claim') return 'Not the time to claim.';
  if (who !== dealer(g)) return 'Only the dealer claims.';
  if (dir !== 'higher' && dir !== 'lower') return 'Claim Higher or Lower.';
  const next = g.deck[g.deck.length - 1] || null;
  const truth = !next ? null : next.value > g.current.value ? 'higher' : next.value < g.current.value ? 'lower' : null;
  if (hasEffect(g, who, 'truthClaim') && truth && dir !== truth) return 'Your forfeit says this claim must be the truth.';
  g.claim = dir;
  g.truthful = truth === null ? null : truth === dir;
  g.phase = 'call';
  clearLingering(g, f => f.who === who && f.until === 'claim', 'claim made');
  return null;
}

// No bluffing: the guesser calls Higher or Lower straight away — played as trusting a claim
// of that direction, so it can never count as catching a lie.
function doGuess(g, who, dir) {
  if (g.opts.bluff) return 'Wait for the dealer to claim.';
  if (g.phase !== 'claim') return 'Not the time to guess.';
  if (who !== g.guesser) return "It's not your guess.";
  if (dir !== 'higher' && dir !== 'lower') return 'Guess Higher or Lower.';
  g.claim = dir;
  g.truthful = null;
  g.phase = 'call';
  return doCall(g, who, true);
}

function doCall(g, who, trust) {
  if (g.phase !== 'call') return 'Not the time to call.';
  if (who !== g.guesser) return "It's not your guess.";
  if (trust && hasEffect(g, who, 'mustCall')) return 'Your forfeit says you have to Call it.';
  const d = dealer(g);
  const guess = trust ? g.claim : opposite(g.claim);
  const p = odds(g, guess);
  const prev = g.current;
  const card = drawCard(g);
  g.current = card;
  clearLingering(g, f => f.who === who && f.until === 'guess', 'guess made');
  onCardShown(g, card);
  const claimWas = g.claim;
  g.claim = null;

  if (card.value === prev.value) {
    g.reveal = { prev, card, guess, trust, claim: claimWas, result: 'snap' };
    log(g, `🃏 ${cardName(card)} — Snap! Same value as ${cardName(prev)}.`);
    snap(g);
    return null;
  }
  const correct = guess === 'higher' ? card.value > prev.value : card.value < prev.value;
  if (correct) {
    const add = round1(Math.min(HL.CARD_CAP, HL.CARD_BASE + HL.CARD_ODDS * (1 - p) / Math.max(p, 0.01)) * heatMult(g));
    g.pot = round1(g.pot + add);
    g.streak++;
    g.intensity = currentIntensity(g);
    const caught = g.opts.bluff && !trust; // calling against the claim and being right means the claim was a lie
    g.reveal = { prev, card, guess, trust, claim: claimWas, result: 'correct', add, p, caught };
    log(g, `✓ ${cardName(card)} — ${nm(g, who)} was right (${Math.round(p * 100)}% call). +${add}s, pot ${g.pot}s.`);
    if (caught) {
      log(g, `🤥 ${nm(g, d)} was caught lying! ${HL.CAUGHT_SECS}s at 100%.`);
      startVibe(g, { kind: 'caught', targets: [d], secs: HL.CAUGHT_SECS, level: HL.CAUGHT_LEVEL, from: who });
    }
    if (g.opts.loadedPots && g.heat >= HL.LOADED_HEAT && g.streak % HL.LOADED_EVERY === 0 && g.potCards.length < HL.LOADED_MAX) {
      g.potCards.push(drawFrom(g, ['i', 'l', 't'], tier(g))[0]);
      log(g, '🎴 A face-down forfeit slips into the pot.');
    }
    g.phase = 'decide';
    return null;
  }
  g.reveal = { prev, card, guess, trust, claim: claimWas, result: 'miss', p };
  log(g, `✗ ${cardName(card)} — ${nm(g, who)} missed.`);
  miss(g);
  return null;
}

function snap(g) {
  const secs = Math.max(HL.SNAP_MIN, g.pot);
  const alone = g.roles.filter(r => hasEffect(g, r, 'snapAlone'));
  const targets = alone.length ? alone : [...g.roles];
  startVibe(g, { kind: 'snap', targets, secs, level: g.intensity, shared: targets.length > 1 });
  log(g, alone.length
    ? `💥 ${targets.map(r => nm(g, r)).join(' & ')} take the whole ${round1(secs)}s Snap alone.`
    : `💥 Both of you take ${round1(secs)}s at ${Math.round(g.intensity * 100)}%.`);
  clearLingering(g, f => f.until === 'snap', 'Snap');
  if (g.potCards.length) log(g, `🎴 The pot's ${g.potCards.length === 1 ? 'forfeit card is' : 'forfeit cards are'} discarded.`);
  const next = dealer(g);
  startTurn(g, next);
}

function miss(g) {
  const who = g.guesser;
  const d = dealer(g);
  const line = dangerLine(g);
  const past = g.lastOrdersOn || g.pot > line;
  const secs = g.doubled ? g.pot : round1(g.pot / 2);
  remind(g, 'miss', { who });
  clearLingering(g, f => f.who === who && f.until === 'miss', 'missed');
  if (secs > 0) {
    startVibe(g, { kind: 'backfire', targets: [who], secs, level: g.intensity, from: d });
    log(g, `↩ The pot backfires: ${nm(g, who)} takes ${secs}s${g.doubled ? ' (doubled — all of it)' : ''}.`, who);
  }
  if (!past) {
    log(g, `Below the danger line (${line}s) — no forfeit.`);
    startTurn(g, d);
    return;
  }
  const cards = g.potCards;
  g.potCards = [];
  for (const c of cards) giveForfeit(g, who, c, 'Loaded pot');
  startPick(g, d, who, ['l'], 'card', `${nm(g, who)} missed past the line`, { turn: d });
}

function doBank(g, who) {
  if (g.phase !== 'decide') return 'Not the time to bank.';
  if (who !== g.guesser) return "It's not your turn.";
  if (g.deck.length && g.streak < minStreak(g)) return `You need ${minStreak(g)} correct guesses before you can bank.`;
  const d = dealer(g);
  let secs = g.pot;
  if (hasEffect(g, d, 'potsDouble')) secs = round1(secs * 2);
  const level = hasEffect(g, d, 'potMax') ? 1 : g.intensity;
  const pv = startVibe(g, { kind: 'pot', targets: [d], secs, level, from: who });
  log(g, `💰 ${nm(g, who)} banks ${secs}s${pv.secs < secs ? ` (capped to ${pv.secs}s)` : ''} at ${Math.round(level * 100)}% on ${nm(g, d)}.`);
  clearLingering(g, f => f.who === who && f.until === 'bank', 'banked');
  clearLingering(g, f => f.who === d && f.until === 'pot', 'pot taken');
  const cards = g.potCards;
  g.potCards = [];
  for (const c of cards) giveForfeit(g, d, c, 'Loaded pot');
  startTurn(g, d);
  return null;
}

function doPush(g, who) {
  if (g.phase !== 'decide') return 'Not the time to push.';
  if (who !== g.guesser) return "It's not your turn.";
  if (!g.deck.length) return 'That was the last card — bank the pot.';
  if (g.pot > dangerLine(g)) remind(g, 'pushPast', { who });
  log(g, `➡ ${nm(g, who)} pushes on with ${g.pot}s in the pot.`);
  g.phase = 'claim';
  return null;
}

function doPick(g, who, index) {
  if (g.phase !== 'pick' || !g.pick) return 'Nothing to pick.';
  if (who !== g.pick.picker) return "It's not your pick.";
  const card = g.pick.options[index | 0];
  if (!card) return 'Pick one of the two cards.';
  const { victim, why, then } = g.pick;
  g.pick = null;
  log(g, `🎯 ${nm(g, who)} picks for ${nm(g, victim)}.`);
  giveForfeit(g, victim, card, why);
  startTurn(g, then.turn);
  return null;
}

function doEscape(g, who, vibeId) {
  const v = activeVibe(g, vibeId);
  if (!v || !v.targets[who] || v.targets[who].state !== 'on') return 'No vibe to escape.';
  if (hasEffect(g, who, 'noEscape')) return "Your forfeit says you can't escape until the next Snap.";
  const t = v.targets[who];
  t.state = 'escaped';
  g.vibeTaken[who] += Math.max(0, (now() - v.startAt) / 1000);
  log(g, `🏃 ${nm(g, who)} escapes!`, who);
  if (g.lives[who] <= 1) {
    loseLife(g, who, 'escaped on their last life');
    return null;
  }
  loseLife(g, who, 'escaped');
  for (const c of t.price) giveForfeit(g, who, c, 'Escape price');
  if (v.mirror) {
    // Mirror duel: first to break stops it for both and pays the other's price too.
    for (const [r, ot] of Object.entries(v.targets)) {
      if (r === who) continue;
      if (ot.state === 'on') { ot.state = 'done'; g.vibeTaken[r] += Math.max(0, (now() - v.startAt) / 1000); }
      for (const c of ot.price) giveForfeit(g, who, c, `${nm(g, r)}'s escape price (Mirror)`);
    }
    log(g, `🪞 ${nm(g, who)} broke first — the Mirror duel is over.`);
    endVibe(g, v);
    return null;
  }
  if (Object.values(v.targets).every(x => x.state !== 'on')) endVibe(g, v);
  if (g.phase === 'deckout') deckOut(g);
  return null;
}

function doMirror(g, who, vibeId) {
  const v = activeVibe(g, vibeId);
  if (!v || v.kind !== 'pot' || v.mirror) return 'Mirror only works on a pot banked on you.';
  if (!v.targets[who] || v.targets[who].state !== 'on') return "That pot isn't on you.";
  if (g.mirrors[who] < 1) return "You don't have a Mirror.";
  const banker = v.from;
  if (!banker || v.targets[banker]) return 'Nobody to mirror.';
  g.mirrors[who] = 0;
  v.mirror = true;
  v.shared = true;
  v.targets[banker] = { state: 'on', price: escapePrice(g, banker) };
  log(g, `🪞 Mirror! ${nm(g, banker)} takes the same vibe. First to press Space loses a life and pays both prices.`);
  return null;
}

function doInstantDone(g, who, id) {
  const f = g.instants.find(x => x.id === id);
  if (!f) return 'Nothing to tick off.';
  if (f.who !== who) return "That isn't your forfeit.";
  g.instants = g.instants.filter(x => x !== f);
  log(g, `✓ ${nm(g, who)} did it: ${f.text}`, who);
  if (g.phase === 'deckout') deckOut(g);
  return null;
}

function doLingerDone(g, who, id) {
  const f = g.lingering.find(x => x.id === id);
  if (!f) return 'Not found.';
  if (f.who !== who && f.until !== 'manual') return "That isn't yours to clear.";
  if (f.until !== 'manual') return 'This one clears itself when its condition is met.';
  clearLingering(g, x => x === f, 'done');
  return null;
}

// ── End of game ──────────────────────────────────────────────────────────────

function finish(g, winner, reason) {
  if (g.over) return;
  const loser = other(g, winner);
  g.over = { winner, loser, reason, moved: null, settled: false };
  for (const tm of g.vibeTimers.values()) clearTimeout(tm);
  g.vibeTimers.clear();
  g.vibes = [];
  clearTimeout(g.lastOrdersTimer);
  g.instants = [];
  g.pick = null;
  // Lingering forfeits end with the game. Tab items that refer to the game get their numbers now.
  g.lingering = [];
  const lastCard = g.reveal?.card || g.current;
  const cardVal = Math.min(10, lastCard.value);
  for (const r of g.roles) {
    g.tabs[r] = g.tabs[r].map(x => ({ ...x, text: x.text
      .replace(/one edge for every life you have lost this game/i, `${Math.max(1, g.lost[r])} edge${g.lost[r] === 1 ? '' : 's'} (one per life lost)`)
      .replace(/2 minutes × the value of the card you lost on/i, `${2 * cardVal} minutes (2 × the last card, ${cardName(lastCard)})`)
      .replace(/edge the value of the card you lost on/i, `edge ${cardVal} times (the last card, ${cardName(lastCard)})`) }));
  }
  const mins = HL.CLAIM_MIN_PER_LIFE * Math.max(1, g.lives[winner]);
  g.tabs[loser].push({
    id: g.nextId++, tier: 3, final: true,
    text: `Claim later: ${mins} minutes of vibe under ${nm(g, winner)}'s control, at a time of their choosing.`,
  });
  g.over.settled = !g.tabs[winner].length;
  g.phase = g.over.settled ? 'over' : 'settle';
  log(g, `🏁 ${nm(g, winner)} wins — ${reason}.`);
}

function doMove(g, who, id) {
  if (g.phase !== 'settle' || !g.over) return 'Nothing to settle.';
  if (who !== g.over.winner) return 'Only the winner can move a tab item.';
  if (id != null) {
    const item = g.tabs[who].find(x => x.id === id);
    if (!item) return 'Pick one of your tab items.';
    g.tabs[who] = g.tabs[who].filter(x => x !== item);
    g.tabs[g.over.loser].push({ ...item, movedFrom: who });
    g.over.moved = item.text;
    log(g, `↪ ${nm(g, who)} moves "${item.text}" onto ${nm(g, g.over.loser)}'s tab.`);
  }
  g.over.settled = true;
  g.phase = 'over';
  return null;
}

// ── Entry points ─────────────────────────────────────────────────────────────

export function hiloAction(g, who, msg) {
  if (!g || g.disposed) return 'No game.';
  if (!g.roles.includes(who)) return 'You are not playing.';
  const a = msg?.action;
  let err = null;
  if (g.over && !['move', 'skip_move'].includes(a)) return 'The game is over.';
  switch (a) {
    case 'double':      err = blocked(g) || doDouble(g, who); break;
    case 'claim':       err = blocked(g) || doClaim(g, who, msg.dir); break;
    case 'guess':       err = blocked(g) || doGuess(g, who, msg.dir); break;
    case 'call':        err = blocked(g) || doCall(g, who, !!msg.trust); break;
    case 'bank':        err = blocked(g) || doBank(g, who); break;
    case 'push':        err = blocked(g) || doPush(g, who); break;
    case 'pick':        err = doPick(g, who, msg.index); break;
    case 'escape':      err = doEscape(g, who, msg.vibeId | 0); break;
    case 'mirror':      err = doMirror(g, who, msg.vibeId | 0); break;
    case 'instant_done': err = doInstantDone(g, who, msg.id | 0); break;
    case 'linger_done': err = doLingerDone(g, who, msg.id | 0); break;
    case 'tap_out':     finish(g, other(g, who), `${nm(g, who)} tapped out`); break;
    case 'move':        err = doMove(g, who, msg.id == null ? null : msg.id | 0); break;
    case 'skip_move':   err = doMove(g, who, null); break;
    default:            err = 'Unknown action.';
  }
  if (!err) changed(g);
  return err;
}

const pubCard = (c) => (c ? { value: c.value, suit: c.suit, name: c.name } : null);

export function hiloView(g, who) {
  const t = now();
  const d = dealer(g);
  const isDealer = who === d;
  const inHand = g.phase === 'claim' || g.phase === 'call';
  return {
    you: g.roles.includes(who) ? who : null,
    roles: g.roles,
    lives: g.lives,
    startLives: g.opts.lives,
    mirrors: g.mirrors,
    guesser: g.guesser,
    dealer: d,
    phase: g.phase,
    turnNo: g.turnNo,
    heat: g.heat,
    heatMult: round1(heatMult(g)),
    tier: tier(g),
    lastOrders: g.lastOrdersOn,
    lastOrdersInMs: g.opts.lastOrders && !g.lastOrdersOn ? Math.max(0, g.startedAt + HL.LAST_ORDERS_MS - t) : null,
    dangerLine: dangerLine(g),
    decks: g.opts.decks,
    vibeTaken: Object.fromEntries(g.roles.map(r => [r, Math.round(g.vibeTaken[r])])),
    minStreak: minStreak(g),
    current: pubCard(g.current),
    // Liar's Dealer: only the dealer sees the next card, and only while it's being claimed/called.
    bluff: g.opts.bluff,
    next: g.opts.bluff && isDealer && inHand ? pubCard(g.deck[g.deck.length - 1]) : null,
    claim: g.phase === 'call' ? g.claim : null,
    truthful: isDealer && g.phase === 'call' ? g.truthful : null,
    odds: { higher: round1(odds(g, 'higher') * 100), lower: round1(odds(g, 'lower') * 100) },
    deckLeft: g.deck.length,
    pot: g.pot,
    streak: g.streak,
    intensity: g.intensity,
    doubled: g.doubled,
    ddAvailable: ddAvailable(g),
    potCards: g.potCards.length,
    reveal: g.reveal ? { ...g.reveal, prev: pubCard(g.reveal.prev), card: pubCard(g.reveal.card) } : null,
    vibes: g.vibes.map(v => ({
      id: v.id, kind: v.kind, level: v.level, secs: v.secs, from: v.from, shared: v.shared, seed: v.seed,
      mirror: v.mirror, endsInMs: Math.max(0, v.endAt - t),
      targets: Object.fromEntries(Object.entries(v.targets).map(([r, x]) => [r, { state: x.state, price: x.price.map(c => c.text) }])),
    })),
    lingering: g.lingering.map(f => ({ id: f.id, who: f.who, text: f.text, tier: f.tier, until: f.until, n: f.n, effect: f.effect })),
    tabs: g.tabs,
    instants: g.instants,
    pick: g.pick ? {
      picker: g.pick.picker, victim: g.pick.victim, why: g.pick.why,
      options: g.pick.picker === who ? g.pick.options.map(c => ({ text: c.text, tier: c.tier, speed: c.speed })) : null,
    } : null,
    effects: Object.fromEntries(g.roles.map(r => [r, g.lingering.filter(f => f.who === r && f.effect).map(f => f.effect)])),
    over: g.over,
    log: g.log.slice(-25),
  };
}
