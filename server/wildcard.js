// Wildcard (Core rules) — server-authoritative engine. See WILDCARD_CORE.md.
//
// Unlike the other card games, nothing here is simulated on the clients: the Stash is
// hidden information (and so is each hand), so the server holds the whole game and sends
// each player a view with only what they're allowed to see (wcView). Clients just send
// actions (wcAction). Internally the two seats are 'P' (Planner) and 'W' (Wildcard).
//
// Hooks the caller supplies:
//   onChange()                 — state changed; push fresh views to everyone
//   onRemote(targetWho, level) — drive the target's vibe (0 = off) during a Remote spend

export const WC = {
  ESCAPE_TARGET: 6,
  STASH_SIZE: 3,
  STASH_PAYOUT: 2,
  ALARM_ESCAPE: 4,   // Planner's alarm: Escape track at or above this
  ALARM_HAND: 2,     // Wildcard's alarm: Planner at or below this many cards
  WILDS: 4,          // wilds in the Wildcard's deck (was 8 — they made plain UNO a win for him)
  BREAK_DRAW: 1,     // cards the Wildcard draws when he breaks the rules (a break isn't a free discard)
  STASH_DRAW: 1,     // …and when he stashes: the Stash is an Escape engine, not a way to empty his hand
  GETAWAY_MIN: 2,    // Escape he needs before going out counts; below it, going out = draw GETAWAY_DRAW
  GETAWAY_DRAW: 2,
  RAID_HONEST_DRAW: 1, // cards the Planner draws for raiding an honest Stash
  RAID_CHEAT_ESCAPE: 2, // Escape the Wildcard loses when a Raid catches a cheat
  MIN_SPEND: 5,
  REMOTE: {
    BREAK: 30,          // Planner earns when the Wildcard breaks the rules
    CHEAT: 20,          // Planner earns per cheat caught in a Raid
    DON_TAILS: 20,      // Planner earns when a Double or Nothing comes up tails
    FORCED_DRAW: 10,     // Wildcard earns when the Planner has to draw
    HONEST_RAID: 30,    // Wildcard earns when the Planner raids an honest Stash
    SCRAMBLE: 20,       // Wildcard earns from a Scramble
  },
};

const COLORS = ['red', 'yellow', 'green', 'blue'];
const CHAOS = ['slip', 'scramble', 'pin', 'dare'];
const CHAOS_NAME = { slip: 'Slip', scramble: 'Scramble', pin: 'Pin', dare: 'Dare' };
const NAME = { P: 'The Planner', W: 'The Wildcard' };
const other = (who) => (who === 'P' ? 'W' : 'P');

// ── Decks ────────────────────────────────────────────────────────────────────

function buildPlannerDeck() {
  const d = [];
  let i = 0;
  for (const color of COLORS) {
    for (let n = 1; n <= 9; n++) for (let k = 0; k < 2; k++) d.push({ id: `P${i++}`, owner: 'P', kind: 'num', color, value: n });
    for (let k = 0; k < 2; k++) d.push({ id: `P${i++}`, owner: 'P', kind: 'skip', color, value: 'skip' });
    for (let k = 0; k < 2; k++) d.push({ id: `P${i++}`, owner: 'P', kind: 'draw2', color, value: 'draw2' });
  }
  return d;
}

function buildWildcardDeck() {
  const d = [];
  let i = 0;
  for (const color of COLORS) for (let n = 1; n <= 9; n++) d.push({ id: `W${i++}`, owner: 'W', kind: 'num', color, value: n });
  for (let k = 0; k < WC.WILDS; k++) d.push({ id: `W${i++}`, owner: 'W', kind: 'wild', color: null, value: null });
  for (const c of CHAOS) for (let k = 0; k < 2; k++) d.push({ id: `W${i++}`, owner: 'W', kind: 'chaos', color: null, value: c });
  return d;
}

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function cardName(c) {
  if (!c) return '?';
  if (c.kind === 'num') return `${c.color} ${c.value}`;
  if (c.kind === 'skip') return `${c.color} Skip`;
  if (c.kind === 'draw2') return `${c.color} +2`;
  if (c.kind === 'wild') return 'Wild';
  return CHAOS_NAME[c.value] || 'Chaos';
}

// ── Setup ────────────────────────────────────────────────────────────────────

export function createWildcardGame({ plannerRole, wildcardRole, rng = Math.random, hooks = {} }) {
  const g = {
    roles: { P: plannerRole, W: wildcardRole },
    rng,
    hooks,
    decks: { P: shuffle(buildPlannerDeck(), rng), W: shuffle(buildWildcardDeck(), rng) },
    hands: { P: [], W: [] },
    discard: [],
    color: null,
    value: null,
    turn: 'P',
    turnNo: 0,
    escape: 0,
    stash: [],           // { card, tag, honest }
    outOfGame: [],       // cards removed by a Stash cash-in
    audited: new Set(),  // stash card ids the Planner has Audited
    orders: { lock: true, recapture: true, audit: true },
    orderUsedThisTurn: false,
    lockTurns: 0,
    opening: null,       // { color, value } the Planner may still match after a break
    plannerDrawn: null,  // id of a just-drawn card the Planner may still play this turn
    bank: { P: 0, W: 0 },
    spend: { P: null, W: null }, // { endsAt, timer }
    forfeits: [],        // { id, group, who, kind: 'edge'|'stroke'|'vibe', count, text, until, secs, level, endsAt, status, hidesForesight }
    nextForfeitId: 1,
    ffTimers: new Map(), // forfeit id → timeout for timed forfeits
    log: [],
    lastRaid: null,
    over: null,
    prevEscape: 0,
    prevPlannerHand: 7,
    disposed: false,
  };
  for (let i = 0; i < 7; i++) { g.hands.P.push(g.decks.P.pop()); g.hands.W.push(g.decks.W.pop()); }
  // First discard comes from the Planner's deck; skip past action cards to a number.
  let idx = g.decks.P.length - 1;
  while (idx > 0 && g.decks.P[idx].kind !== 'num') idx--;
  const first = g.decks.P.splice(idx, 1)[0];
  g.discard.push(first);
  g.color = first.color;
  g.value = first.value;
  log(g, `Game on. First card: ${cardName(first)}.`);
  startTurn(g, 'P');
  return g;
}

export function wcDispose(g) {
  if (!g || g.disposed) return;
  g.disposed = true;
  for (const who of ['P', 'W']) {
    if (g.spend[who]) { clearTimeout(g.spend[who].timer); g.spend[who] = null; }
  }
  for (const t of g.ffTimers.values()) clearTimeout(t);
  g.ffTimers.clear();
}

// ── Small helpers ────────────────────────────────────────────────────────────

const now = () => Date.now();

function log(g, text) {
  g.log.push({ t: now(), text });
  if (g.log.length > 40) g.log.shift();
}

function changed(g) { g.hooks.onChange?.(); }

function matches(g, card) {
  if (card.kind === 'wild' || card.kind === 'chaos') return true;
  if (card.color === g.color || (g.value != null && card.value === g.value)) return true;
  // Opening: after a break, the Planner may still match what was in play before it.
  const o = card.owner === 'P' && g.opening;
  return !!o && (card.color === o.color || (o.value != null && card.value === o.value));
}

// Cards the player could legally play right now (the Planner can't play wilds/chaos — he
// has none; the Wildcard's wilds and Chaos are always playable).
function playableIds(g, who) {
  if (g.over || g.turn !== who) return [];
  if (who === 'P' && g.plannerDrawn) return [g.plannerDrawn];
  return g.hands[who].filter(c => matches(g, c)).map(c => c.id);
}

function recycle(g, who) {
  // Reshuffle that player's own cards from under the discard pile back into their deck.
  const top = g.discard[g.discard.length - 1];
  const mine = g.discard.filter(c => c !== top && c.owner === who);
  if (!mine.length) return;
  g.discard = g.discard.filter(c => c === top || c.owner !== who);
  g.decks[who].push(...shuffle(mine, g.rng));
  log(g, `${NAME[who]}'s discards were reshuffled into his deck.`);
}

function draw(g, who, n) {
  const got = [];
  for (let i = 0; i < n; i++) {
    if (!g.decks[who].length) recycle(g, who);
    if (!g.decks[who].length) break;
    const c = g.decks[who].pop();
    g.hands[who].push(c);
    got.push(c);
  }
  return got;
}

function hasUntil(g, who) {
  return g.forfeits.some(f => f.who === who && f.until);
}

// Vibe strengths for vibe forfeits (the client drives the toy at this level).
const VIBE = { low: 0.2, medium: 0.45, high: 0.75 };

function fmtSecs(secs) {
  return secs >= 60 && secs % 60 === 0 ? `${secs / 60} min` : secs > 60 ? `${Math.floor(secs / 60)}m ${secs % 60}s` : `${secs}s`;
}
// Text for a timed part, rebuilt whenever its length changes (Double or Nothing).
function timedText(f) {
  const what = f.kind === 'stroke' ? 'Stroke' : `Vibe on ${Object.keys(VIBE).find(k => VIBE[k] === f.level) || 'low'}`;
  return `${what} for ${fmtSecs(f.secs)}${f.hidesForesight ? ' (Foresight hidden until it ends)' : ''}`;
}

// Gives one forfeit, or a combo of several parts that land (and are gambled) together.
// Each part: { kind, count?, text?, until?, secs?, level?, hidesForesight? }. A part with
// `secs` is timed: it runs for that long once active, then clears itself.
function giveForfeit(g, who, partOrParts) {
  const parts = Array.isArray(partOrParts) ? partOrParts : [partOrParts];
  const group = g.nextForfeitId;
  const made = [];
  for (const part of parts) {
    let { kind, count = 1, text, until = null, secs = 0, level = null, hidesForesight = false } = part;
    if (kind === 'vibe' && level == null) level = VIBE.low;
    if (until && hasUntil(g, who)) {
      // A player carries at most one "until" forfeit; a second becomes a single edge.
      kind = 'edge'; count = 1; until = null; level = null;
      text = `Edge once (was "${text}", but you're already on an "until" forfeit)`;
    }
    const ff = {
      id: g.nextForfeitId++, group, who, kind, count, text, until, secs, level, endsAt: 0, hidesForesight,
      // The Wildcard may gamble every forfeit with Double or Nothing.
      status: who === 'W' ? 'offer' : 'active',
    };
    if (secs) ff.text = timedText(ff);
    g.forfeits.push(ff);
    made.push(ff);
    if (ff.status === 'active') activateForfeit(g, ff);
  }
  const desc = made.map(f => `${f.text}${f.kind === 'edge' && f.count > 1 ? ` (×${f.count})` : ''}`).join(' + ');
  log(g, `Forfeit for ${NAME[who]}: ${desc}.`);
  return made;
}

function activateForfeit(g, f) {
  f.status = 'active';
  if (!f.secs || f.endsAt) return;
  f.endsAt = now() + f.secs * 1000;
  g.ffTimers.set(f.id, setTimeout(() => {
    g.ffTimers.delete(f.id);
    if (g.disposed || !g.forfeits.includes(f)) return;
    g.forfeits = g.forfeits.filter(x => x !== f);
    log(g, `${NAME[f.who]} is done: ${f.text}.`);
    changed(g);
  }, f.secs * 1000));
}

function dropForfeit(g, f) {
  const t = g.ffTimers.get(f.id);
  if (t) { clearTimeout(t); g.ffTimers.delete(f.id); }
}

// ── Forfeit pools ── each trigger draws one entry at random. Entries in a pool are meant
// to cost about the same; some are combos. Shapes are mirrored between the two roles.
const pick = (g, arr) => arr[Math.floor(g.rng() * arr.length)];
const POOL = {
  // Planner raids an honest Stash. Foresight stays hidden while any part runs.
  honestRaid: (g) => pick(g, [
    [{ kind: 'edge', text: 'Edge once (Foresight hidden until you finish)', hidesForesight: true }],
    [{ kind: 'stroke', secs: 30 * roll(g, 3), hidesForesight: true }],
    [{ kind: 'vibe', secs: 45, level: VIBE.medium, hidesForesight: true }],
    [{ kind: 'stroke', secs: 30, hidesForesight: true }, { kind: 'vibe', secs: 30, level: VIBE.low, hidesForesight: true }],
  ]),
  // Wildcard caught with `n` cheats — the same shapes, scaled per cheat.
  cheatCaught: (g, n) => pick(g, [
    [{ kind: 'edge', count: n, text: 'Edge once per cheat caught' }],
    [{ kind: 'stroke', secs: 60 * n }],
    [{ kind: 'vibe', secs: 45 * n, level: VIBE.medium }],
    [{ kind: 'stroke', secs: 30 * n }, { kind: 'vibe', secs: 30 * n, level: VIBE.low }],
  ]),
  // Lost a Dare (either player; they also draw 3).
  dare: (g) => pick(g, [
    [{ kind: 'edge', text: 'Edge once (lost the Dare)' }],
    [{ kind: 'vibe', secs: 20, level: VIBE.high }],
    [{ kind: 'stroke', secs: 60 }, { kind: 'vibe', secs: 60, level: VIBE.low }],
    [{ kind: 'edge', text: 'Edge once (lost the Dare)' }, { kind: 'vibe', secs: 15, level: VIBE.medium }],
  ]),
  // An "until" forfeit: stroke, vibe on low, or stroke plus a short medium burst.
  until: (g, key, untilText) => pick(g, [
    [{ kind: 'stroke', text: `Stroke until ${untilText}`, until: key }],
    [{ kind: 'vibe', text: `Vibe on low until ${untilText}`, until: key, level: VIBE.low }],
    [{ kind: 'stroke', text: `Stroke until ${untilText}`, until: key }, { kind: 'vibe', secs: 20, level: VIBE.medium }],
  ]),
  // The alarms are always a vibe-on-low "until"; sometimes with a stroke on top.
  alarm: (g, key, untilText) => pick(g, [
    [{ kind: 'vibe', text: `Vibe on low until ${untilText}`, until: key, level: VIBE.low }],
    [{ kind: 'vibe', text: `Vibe on low until ${untilText}`, until: key, level: VIBE.low }, { kind: 'stroke', secs: 30 }],
  ]),
};

function endUntil(g, who, key) {
  const before = g.forfeits.length;
  g.forfeits.filter(f => f.who === who && f.until === key).forEach(f => dropForfeit(g, f));
  g.forfeits = g.forfeits.filter(f => !(f.who === who && f.until === key));
  if (g.forfeits.length !== before) log(g, `${NAME[who]}'s "until" forfeit is over.`);
}

function checkAlarms(g) {
  const e = g.escape;
  if (e >= WC.ALARM_ESCAPE && g.prevEscape < WC.ALARM_ESCAPE) {
    giveForfeit(g, 'P', POOL.alarm(g, 'alarmP', `the Escape track drops below ${WC.ALARM_ESCAPE}`));
  } else if (e < WC.ALARM_ESCAPE) {
    endUntil(g, 'P', 'alarmP');
  }
  g.prevEscape = e;

  const h = g.hands.P.length;
  if (h <= WC.ALARM_HAND && g.prevPlannerHand > WC.ALARM_HAND) {
    giveForfeit(g, 'W', POOL.alarm(g, 'alarmW', `the Planner is back above ${WC.ALARM_HAND} cards`));
  } else if (h > WC.ALARM_HAND) {
    endUntil(g, 'W', 'alarmW');
  }
  g.prevPlannerHand = h;
}

function addEscape(g, n, why) {
  const before = g.escape;
  g.escape = Math.max(0, Math.min(WC.ESCAPE_TARGET, g.escape + n));
  if (g.escape !== before) log(g, `Escape ${n > 0 ? '+' : ''}${g.escape - before} (${why}) → ${g.escape}/${WC.ESCAPE_TARGET}.`);
}

function addBank(g, who, secs, why) {
  g.bank[who] += secs;
  log(g, `${NAME[who]} gets ${secs}s of Remote time (${why}).`);
}

// ── Turns ────────────────────────────────────────────────────────────────────

function startTurn(g, who) {
  if (g.over) return;
  g.turn = who;
  g.turnNo++;
  g.orderUsedThisTurn = false;
  g.plannerDrawn = null;
  if (who === 'W') g.opening = null;
  if (who === 'W' && g.stash.length >= WC.STASH_SIZE) cashIn(g);
}

function endTurn(g) {
  if (g.over) return;
  if (g.turn === 'W' && g.lockTurns > 0) {
    g.lockTurns--;
    if (g.lockTurns === 0) {
      log(g, 'The Lock ends.');
      endUntil(g, 'W', 'lock');
    }
  }
  startTurn(g, other(g.turn));
}

function cashIn(g) {
  const n = g.stash.length;
  g.outOfGame.push(...g.stash.map(s => s.card));
  g.stash = [];
  g.audited.clear();
  log(g, `The Stash cashes in (${n} cards leave the game).`);
  addEscape(g, WC.STASH_PAYOUT, 'Stash cashed in');
  giveForfeit(g, 'P', POOL.until(g, 'cashin', 'your next successful Raid'));
  checkAlarms(g);
  if (g.escape >= WC.ESCAPE_TARGET) finish(g, 'W', 'escape');
}

function placeOnDiscard(g, card) {
  g.discard.push(card);
  if (card.kind !== 'chaos') {
    if (card.kind !== 'wild') g.color = card.color;
    g.value = card.kind === 'wild' ? null : card.value;
  }
}

function takeFromHand(g, who, id) {
  const i = g.hands[who].findIndex(c => c.id === id);
  if (i < 0) return null;
  return g.hands[who].splice(i, 1)[0];
}

// After any play: escape win, going out, alarms. Returns true if the game ended.
function afterPlay(g, who) {
  // Getaway: the Wildcard can only go out once he's broken out a little. Short of that,
  // emptying his hand just deals him fresh cards.
  if (who === 'W' && g.hands.W.length === 0 && g.escape < WC.GETAWAY_MIN) {
    const got = draw(g, 'W', WC.GETAWAY_DRAW);
    if (got.length) log(g, `No getaway yet (Escape below ${WC.GETAWAY_MIN}) — the Wildcard draws ${got.length}.`);
  }
  checkAlarms(g);
  if (g.hands[who].length === 0) { finish(g, who, 'out'); return true; }
  if (g.escape >= WC.ESCAPE_TARGET) { finish(g, 'W', 'escape'); return true; }
  return false;
}

// ── Planner actions ──────────────────────────────────────────────────────────

function plannerPlay(g, cardId) {
  if (g.plannerDrawn && cardId !== g.plannerDrawn) return 'You can only play the card you just drew.';
  const card = g.hands.P.find(c => c.id === cardId);
  if (!card) return 'Card not in hand.';
  if (!matches(g, card)) return "That card doesn't match.";
  takeFromHand(g, 'P', cardId);
  const byColour = card.color === g.color;
  placeOnDiscard(g, card);
  g.opening = null;
  log(g, `The Planner plays ${cardName(card)}.`);
  if (byColour) endUntil(g, 'P', 'pin');
  if (card.kind === 'draw2') {
    const got = draw(g, 'W', 2);
    log(g, `The Wildcard draws ${got.length} and loses his turn.`);
  } else if (card.kind === 'skip') {
    log(g, 'The Wildcard is skipped.');
  }
  if (afterPlay(g, 'P')) return null;
  if (card.kind === 'draw2' || card.kind === 'skip') startTurn(g, 'P');
  else endTurn(g);
  return null;
}

function plannerRun(g, cardIds) {
  if (g.plannerDrawn) return 'You already drew — play that card or keep it.';
  if (!Array.isArray(cardIds) || cardIds.length < 3) return 'A run needs at least 3 cards.';
  if (new Set(cardIds).size !== cardIds.length) return 'Duplicate card in run.';
  const cards = cardIds.map(id => g.hands.P.find(c => c.id === id));
  if (cards.some(c => !c || c.kind !== 'num')) return 'Runs are number cards only.';
  if (cards.some(c => c.color !== cards[0].color)) return 'A run must be one colour.';
  const step = cards[1].value - cards[0].value;
  if (step !== 1 && step !== -1) return 'Run cards must be in a row.';
  for (let i = 1; i < cards.length; i++) if (cards[i].value - cards[i - 1].value !== step) return 'Run cards must be in a row.';
  if (!matches(g, cards[0])) return "The first card of the run doesn't match.";
  const byColour = cards[0].color === g.color;
  for (const c of cards) { takeFromHand(g, 'P', c.id); placeOnDiscard(g, c); }
  g.opening = null;
  log(g, `The Planner plays a run: ${cards.map(c => c.value).join('-')} ${cards[0].color}.`);
  if (byColour) endUntil(g, 'P', 'pin');
  if (cards.length >= 4) {
    giveForfeit(g, 'W', POOL.until(g, 'run4', 'you next play a matching card'));
  }
  if (afterPlay(g, 'P')) return null;
  endTurn(g);
  return null;
}

function plannerRaid(g) {
  if (g.plannerDrawn) return 'You already drew this turn.';
  if (!g.stash.length) return 'The Stash is empty.';
  const revealed = g.stash.map(s => ({ card: s.card, tag: s.tag, honest: s.honest }));
  const cheats = revealed.filter(s => !s.honest).length;
  g.lastRaid = { at: now(), entries: revealed, cheats };
  g.stash = [];
  g.audited.clear();
  if (cheats > 0) {
    log(g, `RAID! ${cheats} cheat${cheats > 1 ? 's' : ''} found.`);
    g.hands.W.push(...revealed.map(s => s.card));
    addEscape(g, -WC.RAID_CHEAT_ESCAPE, 'caught cheating');
    giveForfeit(g, 'W', POOL.cheatCaught(g, cheats));
    addBank(g, 'P', WC.REMOTE.CHEAT * cheats, 'caught a cheat');
    endUntil(g, 'P', 'cashin');
  } else {
    log(g, 'RAID! The Stash was honest.');
    g.discard.unshift(...revealed.map(s => s.card));
    const got = draw(g, 'P', WC.RAID_HONEST_DRAW);
    log(g, `The Planner draws ${got.length}.`);
    giveForfeit(g, 'P', POOL.honestRaid(g));
    addBank(g, 'W', WC.REMOTE.HONEST_RAID, 'honest Stash raided');
  }
  checkAlarms(g);
  endTurn(g);
  return null;
}

function plannerDraw(g) {
  if (g.plannerDrawn) return 'You already drew this turn.';
  const hadPlayable = g.hands.P.some(c => matches(g, c));
  if (!hadPlayable) addBank(g, 'W', WC.REMOTE.FORCED_DRAW, 'the Planner had to draw');
  const [c] = draw(g, 'P', 1);
  checkAlarms(g);
  if (c && matches(g, c)) {
    g.plannerDrawn = c.id;
    log(g, 'The Planner draws a card — and can play it.');
    return null;
  }
  log(g, c ? 'The Planner draws a card.' : 'The Planner has no cards left to draw.');
  endTurn(g);
  return null;
}

function plannerKeep(g) {
  if (!g.plannerDrawn) return 'Nothing to keep.';
  log(g, 'The Planner keeps the card.');
  endTurn(g);
  return null;
}

function plannerOrder(g, order, index) {
  if (g.orderUsedThisTurn) return 'One Order per turn.';
  if (!g.orders[order]) return 'That Order is used up.';
  if (order === 'lock') {
    g.lockTurns = 2;
    log(g, 'ORDER: Lock — the Wildcard must play by the rules for his next 2 turns.');
    giveForfeit(g, 'W', POOL.until(g, 'lock', 'the Lock ends'));
  } else if (order === 'recapture') {
    log(g, 'ORDER: Recapture.');
    addEscape(g, -2, 'Recapture');
  } else if (order === 'audit') {
    if (!Number.isInteger(index) || index < 0 || index >= g.stash.length) return 'Pick a Stash card to Audit.';
    g.audited.add(g.stash[index].card.id);
    log(g, `ORDER: Audit — the Planner looks at Stash card ${index + 1}.`);
  } else {
    return 'Unknown Order.';
  }
  g.orders[order] = false;
  g.orderUsedThisTurn = true;
  checkAlarms(g);
  return null;
}

// ── Wildcard actions ─────────────────────────────────────────────────────────

function resolveChaos(g, card) {
  const v = card.value;
  if (v === 'slip') {
    addEscape(g, 1, 'Slip');
  } else if (v === 'scramble') {
    shuffle(g.decks.P, g.rng);
    log(g, "The Planner's Foresight is shuffled back into his deck.");
    addBank(g, 'W', WC.REMOTE.SCRAMBLE, 'Scramble');
  } else if (v === 'pin') {
    giveForfeit(g, 'P', POOL.until(g, 'pin', `you play a ${g.color} card`));
  } else if (v === 'dare') {
    const loser = g.rng() < 0.5 ? 'P' : 'W';
    log(g, `Dare! The coin says ${NAME[loser]} loses.`);
    const got = draw(g, loser, 3);
    log(g, `${NAME[loser]} draws ${got.length}.`);
    giveForfeit(g, loser, POOL.dare(g));
  }
}

function wildcardPlay(g, cardId, color) {
  const card = g.hands.W.find(c => c.id === cardId);
  if (!card) return 'Card not in hand.';
  if (!matches(g, card)) return "That card doesn't match — break the rules instead?";
  if (card.kind === 'wild' && !COLORS.includes(color)) return 'Choose a colour.';
  takeFromHand(g, 'W', cardId);
  placeOnDiscard(g, card);
  if (card.kind === 'wild') g.color = color;
  if (card.kind === 'chaos') {
    log(g, `The Wildcard plays ${cardName(card)}.`);
    resolveChaos(g, card);
  } else {
    log(g, `The Wildcard plays ${cardName(card)}${card.kind === 'wild' ? ` and calls ${color}` : ''}.`);
    endUntil(g, 'W', 'run4');
  }
  if (afterPlay(g, 'W')) return null;
  endTurn(g);
  return null;
}

function wildcardBreak(g, cardId, color) {
  if (g.lockTurns > 0) return "You're Locked — play by the rules.";
  const card = g.hands.W.find(c => c.id === cardId);
  if (!card) return 'Card not in hand.';
  if (card.kind === 'chaos' || card.kind === 'wild') return "That card is playable — no need to break the rules.";
  if (matches(g, card)) return "That card is playable — no need to break the rules.";
  takeFromHand(g, 'W', cardId);
  const before = { color: g.color, value: g.value };
  placeOnDiscard(g, card);
  log(g, `The Wildcard BREAKS THE RULES with ${cardName(card)}.`);
  addEscape(g, 1, 'broke the rules');
  addBank(g, 'P', WC.REMOTE.BREAK, 'the Wildcard broke the rules');
  // Caught red-handed: a break is Escape progress, not a free discard.
  const got = draw(g, 'W', WC.BREAK_DRAW);
  if (got.length) log(g, `The Wildcard draws ${got.length} for breaking the rules.`);
  // Opening: the Planner's next play may match the broken card or what it covered.
  g.opening = before;
  if (afterPlay(g, 'W')) return null;
  endTurn(g);
  return null;
}

function wildcardStash(g, cardId) {
  if (g.lockTurns > 0) return "You're Locked — no stashing.";
  if (g.stash.length >= WC.STASH_SIZE) return 'The Stash is full.';
  const card = g.hands.W.find(c => c.id === cardId);
  if (!card) return 'Card not in hand.';
  if (card.kind === 'chaos') return "Chaos cards can't be stashed.";
  if (g.hands.W.length <= 1) return "You can't stash your last card.";
  takeFromHand(g, 'W', cardId);
  const tag = g.color;
  const honest = card.kind === 'wild' || card.color === tag;
  g.stash.push({ card, tag, honest });
  log(g, `The Wildcard stashes a card face down (tag: ${tag}). Stash ${g.stash.length}/${WC.STASH_SIZE}.`);
  const got = draw(g, 'W', WC.STASH_DRAW);
  if (got.length) log(g, `The Wildcard draws ${got.length}.`);
  if (g.stash.length >= WC.STASH_SIZE) log(g, 'The Stash is full — it cashes in at the start of his next turn.');
  endTurn(g);
  return null;
}

function wildcardDraw(g) {
  const [c] = draw(g, 'W', 1);
  log(g, c ? 'The Wildcard draws a card.' : 'The Wildcard has no cards left to draw.');
  endTurn(g);
  return null;
}

// ── Forfeits, Double or Nothing ──────────────────────────────────────────────

function forfeitDone(g, who, id) {
  const f = g.forfeits.find(x => x.id === id && x.who === who);
  if (!f) return 'No such forfeit.';
  if (f.kind !== 'edge' || f.status !== 'active') return "That forfeit can't be marked done.";
  g.forfeits = g.forfeits.filter(x => x !== f);
  log(g, `${NAME[who]} finished: ${f.text}${f.count > 1 ? ` (×${f.count})` : ''}.`);
  return null;
}

// Double or Nothing covers a whole combo: every part offered in the same group.
function offeredGroup(g, who, id) {
  const f = g.forfeits.find(x => x.id === id && x.who === who && x.status === 'offer');
  return f ? g.forfeits.filter(x => x.who === who && x.status === 'offer' && x.group === f.group) : [];
}

function donTake(g, who, id) {
  const parts = offeredGroup(g, who, id);
  if (!parts.length) return 'No forfeit to take.';
  for (const f of parts) activateForfeit(g, f);
  log(g, `The Wildcard takes it: ${parts.map(f => f.text).join(' + ')}.`);
  return null;
}

function donFlip(g, who, id) {
  const parts = offeredGroup(g, who, id);
  if (!parts.length) return 'No forfeit to flip for.';
  const desc = parts.map(f => f.text).join(' + ');
  if (g.rng() < 0.5) {
    g.forfeits = g.forfeits.filter(x => !parts.includes(x));
    log(g, `Double or Nothing: HEADS — the Wildcard skips "${desc}".`);
  } else {
    // Tails: edges double, timed parts run twice as long. An "until" can't literally run
    // twice, so if nothing in the combo could be doubled, the second helping is an edge.
    let doubled = false;
    for (const f of parts) {
      if (f.kind === 'edge') { f.count *= 2; doubled = true; }
      else if (f.secs) { f.secs *= 2; f.text = timedText(f); doubled = true; }
      activateForfeit(g, f);
    }
    if (!doubled) {
      const extra = { id: g.nextForfeitId++, group: parts[0].group, who: 'W', kind: 'edge', count: 1, text: 'Edge once (Double or Nothing: tails)', until: null, secs: 0, level: null, endsAt: 0, status: 'active', hidesForesight: false };
      g.forfeits.push(extra);
    }
    log(g, `Double or Nothing: TAILS — "${desc}" ${doubled ? 'doubled' : 'stands, plus an edge'}.`);
    if (!g.over) addBank(g, 'P', WC.REMOTE.DON_TAILS, 'Double or Nothing tails');
  }
  return null;
}

// ── Remote time ──────────────────────────────────────────────────────────────

function startSpend(g, who, seconds) {
  const ms = seconds * 1000;
  g.spend[who] = { endsAt: now() + ms, timer: setTimeout(() => { endSpend(g, who, false); changed(g); }, ms) };
  g.hooks.onRemote?.(other(who), 0);
  log(g, `${NAME[who]} takes control of ${NAME[other(who)].toLowerCase()}'s vibe for ${seconds}s.`);
}

function endSpend(g, who, refund) {
  const s = g.spend[who];
  if (!s) return;
  clearTimeout(s.timer);
  g.spend[who] = null;
  if (refund) {
    const left = Math.floor((s.endsAt - now()) / 1000);
    if (left > 0) g.bank[who] += left;
  }
  g.hooks.onRemote?.(other(who), 0);
}

function remoteStart(g, who, seconds) {
  if (g.over) return 'The game is over.';
  if (g.spend[who]) return 'You already have a spend running.';
  seconds = Math.floor(Number(seconds));
  if (!Number.isFinite(seconds) || seconds < WC.MIN_SPEND) return `Minimum spend is ${WC.MIN_SPEND}s.`;
  if (seconds > g.bank[who]) return 'Not enough Remote time.';
  g.bank[who] -= seconds;
  startSpend(g, who, seconds);
  return null;
}

// ── Game end ─────────────────────────────────────────────────────────────────

const roll = (g, sides) => 1 + Math.floor(g.rng() * sides);

function finish(g, winner, how) {
  if (g.over) return;
  g.plannerDrawn = null;
  // "Until" forfeits end with the game; edges still owed carry over to the end screen, and
  // timed ones run out on their own (an undecided offer starts when he decides).
  g.forfeits = g.forfeits.filter(f => !f.until);
  const lines = [];
  g.over = { winner, how, lines };

  if (winner === 'P') {
    const left = g.hands.W.length + g.stash.length;
    const edges = Math.floor(left / 2);
    lines.push(`The Planner goes out. The Wildcard holds ${left} card${left === 1 ? '' : 's'} (hand + Stash).`);
    if (edges > 0) giveForfeit(g, 'W', { kind: 'edge', count: edges, text: 'End of game: edge once for every 2 cards left' });
    if (g.escape <= 1) {
      const d = roll(g, 10);
      lines.push(`The Wildcard only reached ${g.escape} Escape — tier 3: he owes ${d} minute${d === 1 ? '' : 's'} of vibe under the Planner's control, to be claimed later (d10 = ${d}).`);
    }
  } else if (how === 'escape') {
    const d = roll(g, 10);
    lines.push(`The Wildcard escapes! The Planner owes ${d} minute${d === 1 ? '' : 's'} of vibe under the Wildcard's control, to be claimed later (d10 = ${d}).`);
  } else {
    const d = roll(g, 6);
    lines.push(`The Wildcard goes out. The Planner edges ${d} time${d === 1 ? '' : 's'} (d6 = ${d}).`);
    giveForfeit(g, 'P', { kind: 'edge', count: d, text: 'End of game: edge (d6)' });
  }

  // Remote time left over is lost — except a Wildcard escape, where his is spent at once.
  for (const who of ['P', 'W']) if (!(how === 'escape' && who === 'W')) endSpend(g, who, false);
  g.bank.P = 0;
  if (how === 'escape') {
    const left = g.bank.W;
    g.bank.W = 0;
    if (left > 0) {
      if (g.spend.W) {
        clearTimeout(g.spend.W.timer);
        const remaining = Math.max(0, g.spend.W.endsAt - now()) + left * 1000;
        g.spend.W.endsAt = now() + remaining;
        g.spend.W.timer = setTimeout(() => { endSpend(g, 'W', false); changed(g); }, remaining);
      } else {
        startSpend(g, 'W', left);
      }
      lines.push(`The Wildcard's leftover ${left}s of Remote time is spent right now.`);
    }
  } else {
    g.bank.W = 0;
  }
  log(g, winner === 'P' ? 'The Planner wins!' : how === 'escape' ? 'The Wildcard escapes!' : 'The Wildcard wins!');
}

// ── Public entry points ──────────────────────────────────────────────────────

export function wcAction(g, who, msg) {
  if (!g || g.disposed || !who || !msg) return 'No game.';
  const a = msg.action;
  let err;
  if (a === 'remote_level') {
    // Hot path from the slider: relay only, no state broadcast.
    const s = g.spend[who];
    if (!s || s.endsAt <= now()) return null;
    const level = Math.max(0, Math.min(1, Number(msg.level) || 0));
    g.hooks.onRemote?.(other(who), level);
    return null;
  }
  if (a === 'remote_start') err = remoteStart(g, who, msg.seconds);
  else if (a === 'remote_stop') { if (g.spend[who]) { endSpend(g, who, !g.over); log(g, `${NAME[who]} lets go of the remote.`); } }
  else if (a === 'forfeit_done') err = forfeitDone(g, who, msg.id);
  else if (a === 'don_take') err = donTake(g, who, msg.id);
  else if (a === 'don_flip') err = donFlip(g, who, msg.id);
  else if (g.over) err = 'The game is over.';
  else if (g.turn !== who) err = "It's not your turn.";
  else if (who === 'P') {
    if (a === 'play') err = plannerPlay(g, msg.cardId);
    else if (a === 'run') err = plannerRun(g, msg.cardIds);
    else if (a === 'raid') err = plannerRaid(g);
    else if (a === 'draw') err = plannerDraw(g);
    else if (a === 'keep') err = plannerKeep(g);
    else if (a === 'order') err = plannerOrder(g, msg.order, msg.index);
    else err = 'Unknown action.';
  } else {
    if (a === 'play') err = wildcardPlay(g, msg.cardId, msg.color);
    else if (a === 'break') err = wildcardBreak(g, msg.cardId, msg.color);
    else if (a === 'stash') err = wildcardStash(g, msg.cardId);
    else if (a === 'draw') err = wildcardDraw(g);
    else err = 'Unknown action.';
  }
  if (!err) changed(g);
  return err || null;
}

// What `who` ('P', 'W', or null for a spectator) is allowed to see.
export function wcView(g, who) {
  const t = now();
  const foresightHidden = g.forfeits.some(f => f.who === 'P' && f.hidesForesight);
  const spendView = (s) => (s && s.endsAt > t ? { endsInMs: s.endsAt - t } : null);
  return {
    you: who,
    roles: g.roles,
    turn: g.over ? null : g.turn,
    turnNo: g.turnNo,
    color: g.color,
    value: g.value,
    top: g.discard[g.discard.length - 1],
    escape: g.escape,
    rules: { escapeTarget: WC.ESCAPE_TARGET, stashSize: WC.STASH_SIZE, getawayMin: WC.GETAWAY_MIN, alarmEscape: WC.ALARM_ESCAPE, alarmHand: WC.ALARM_HAND, minSpend: WC.MIN_SPEND },
    handCounts: { P: g.hands.P.length, W: g.hands.W.length },
    deckCounts: { P: g.decks.P.length, W: g.decks.W.length },
    myHand: who ? g.hands[who] : [],
    playable: who ? playableIds(g, who) : [],
    foresight: who === 'P' && !foresightHidden ? g.decks.P.slice(-3).reverse() : null,
    foresightHidden,
    stash: g.stash.map(s => ({
      tag: s.tag,
      card: who === 'W' || (who === 'P' && g.audited.has(s.card.id)) ? s.card : null,
      honest: who === 'W' ? s.honest : undefined,
      audited: g.audited.has(s.card.id),
    })),
    orders: g.orders,
    orderUsedThisTurn: g.orderUsedThisTurn,
    lockTurns: g.lockTurns,
    opening: g.opening,
    plannerDrawn: who === 'P' ? g.plannerDrawn : (g.plannerDrawn ? true : null),
    bank: g.bank,
    spend: { P: spendView(g.spend.P), W: spendView(g.spend.W) },
    forfeits: g.forfeits.map(f => ({ id: f.id, group: f.group, who: f.who, kind: f.kind, count: f.count, text: f.text, until: f.until, secs: f.secs, level: f.level, endsInMs: f.endsAt ? Math.max(0, f.endsAt - t) : null, status: f.status, hidesForesight: f.hidesForesight })),
    log: g.log.slice(-14).map(l => l.text),
    lastRaid: g.lastRaid,
    over: g.over,
  };
}
