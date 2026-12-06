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
//   canTimeout(who)            — false while that player is disconnected (clock waits)
//   alive()                    — false once the session is gone; the game disposes itself

export const WC = {
  ESCAPE_TARGET: 6,
  STASH_SIZE: 3,
  STASH_PAYOUT: 2,
  ALARM_ESCAPE: 4,   // Planner's alarm: Escape track at or above this
  ALARM_HAND: 2,     // Wildcard's alarm: Planner at or below this many cards
  TURN_MS: 30_000,
  MIN_SPEND: 5,
  REMOTE: {
    BREAK: 15,          // Planner earns when the Wildcard breaks the rules
    CHEAT: 10,          // Planner earns per cheat caught in a Raid
    DON_TAILS: 10,      // Planner earns when a Double or Nothing comes up tails
    FORCED_DRAW: 5,     // Wildcard earns when the Planner has to draw
    HONEST_RAID: 15,    // Wildcard earns when the Planner raids an honest Stash
    SCRAMBLE: 10,       // Wildcard earns from a Scramble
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
  for (let k = 0; k < 8; k++) d.push({ id: `W${i++}`, owner: 'W', kind: 'wild', color: null, value: null });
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
    turnEndsAt: 0,
    turnTimer: null,
    escape: 0,
    stash: [],           // { card, tag, honest }
    outOfGame: [],       // cards removed by a Stash cash-in
    audited: new Set(),  // stash card ids the Planner has Audited
    orders: { lock: true, recapture: true, audit: true },
    orderUsedThisTurn: false,
    lockTurns: 0,
    plannerDrawn: null,  // id of a just-drawn card the Planner may still play this turn
    bank: { P: 0, W: 0 },
    spend: { P: null, W: null }, // { endsAt, timer }
    forfeits: [],        // { id, who, kind: 'edge'|'stroke'|'vibe', count, text, until, status, hidesForesight }
    nextForfeitId: 1,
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
  clearTimeout(g.turnTimer); g.turnTimer = null;
  for (const who of ['P', 'W']) {
    if (g.spend[who]) { clearTimeout(g.spend[who].timer); g.spend[who] = null; }
  }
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
  return card.color === g.color || (g.value != null && card.value === g.value);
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

function giveForfeit(g, who, f) {
  let { kind, count = 1, text, until = null, hidesForesight = false } = f;
  if (until && hasUntil(g, who)) {
    // A player carries at most one "until" forfeit; a second becomes a single edge.
    kind = 'edge'; count = 1; until = null;
    text = `Edge once (was "${text}", but you're already on an "until" forfeit)`;
  }
  const ff = {
    id: g.nextForfeitId++, who, kind, count, text, until, hidesForesight,
    // The Wildcard may gamble every forfeit with Double or Nothing.
    status: who === 'W' ? 'offer' : 'active',
  };
  g.forfeits.push(ff);
  log(g, `Forfeit for ${NAME[who]}: ${text}${kind === 'edge' && count > 1 ? ` (×${count})` : ''}.`);
  return ff;
}

function endUntil(g, who, key) {
  const before = g.forfeits.length;
  g.forfeits = g.forfeits.filter(f => !(f.who === who && f.until === key));
  if (g.forfeits.length !== before) log(g, `${NAME[who]}'s "until" forfeit is over.`);
}

function checkAlarms(g) {
  const e = g.escape;
  if (e >= WC.ALARM_ESCAPE && g.prevEscape < WC.ALARM_ESCAPE) {
    giveForfeit(g, 'P', { kind: 'vibe', text: `Vibe on low until the Escape track drops below ${WC.ALARM_ESCAPE}`, until: 'alarmP' });
  } else if (e < WC.ALARM_ESCAPE) {
    endUntil(g, 'P', 'alarmP');
  }
  g.prevEscape = e;

  const h = g.hands.P.length;
  if (h <= WC.ALARM_HAND && g.prevPlannerHand > WC.ALARM_HAND) {
    giveForfeit(g, 'W', { kind: 'vibe', text: `Vibe on low until the Planner is back above ${WC.ALARM_HAND} cards`, until: 'alarmW' });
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

function armTurnTimer(g, ms) {
  clearTimeout(g.turnTimer);
  g.turnEndsAt = now() + ms;
  g.turnTimer = setTimeout(() => onTurnTimeout(g), ms);
}

function startTurn(g, who) {
  if (g.over) return;
  g.turn = who;
  g.turnNo++;
  g.orderUsedThisTurn = false;
  g.plannerDrawn = null;
  armTurnTimer(g, WC.TURN_MS);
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

function onTurnTimeout(g) {
  g.turnTimer = null;
  if (g.disposed || g.over) return;
  if (g.hooks.alive && !g.hooks.alive()) { wcDispose(g); return; }
  const who = g.turn;
  // Don't burn the turn of someone who has dropped off — wait for them.
  if (g.hooks.canTimeout && !g.hooks.canTimeout(who)) { armTurnTimer(g, WC.TURN_MS); changed(g); return; }
  log(g, `${NAME[who]} ran out of time.`);
  if (who === 'P' && g.plannerDrawn) {
    endTurn(g);
  } else {
    if (who === 'P' && !g.hands.P.some(c => matches(g, c))) addBank(g, 'W', WC.REMOTE.FORCED_DRAW, 'the Planner had to draw');
    draw(g, who, 1);
    checkAlarms(g);
    endTurn(g);
  }
  changed(g);
}

function cashIn(g) {
  const n = g.stash.length;
  g.outOfGame.push(...g.stash.map(s => s.card));
  g.stash = [];
  g.audited.clear();
  log(g, `The Stash cashes in (${n} cards leave the game).`);
  addEscape(g, WC.STASH_PAYOUT, 'Stash cashed in');
  giveForfeit(g, 'P', { kind: 'stroke', text: 'Stroke until your next successful Raid', until: 'cashin' });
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
  log(g, `The Planner plays a run: ${cards.map(c => c.value).join('-')} ${cards[0].color}.`);
  if (byColour) endUntil(g, 'P', 'pin');
  if (cards.length >= 4) {
    giveForfeit(g, 'W', { kind: 'stroke', text: 'Stroke until you next play a matching card', until: 'run4' });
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
    addEscape(g, -1, 'caught cheating');
    giveForfeit(g, 'W', { kind: 'edge', count: cheats, text: `Edge once per cheat caught` });
    addBank(g, 'P', WC.REMOTE.CHEAT * cheats, 'caught a cheat');
    endUntil(g, 'P', 'cashin');
  } else {
    log(g, 'RAID! The Stash was honest.');
    g.discard.unshift(...revealed.map(s => s.card));
    const got = draw(g, 'P', revealed.length);
    log(g, `The Planner draws ${got.length}.`);
    giveForfeit(g, 'P', { kind: 'edge', text: 'Edge once (Foresight hidden until you finish)', hidesForesight: true });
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
    giveForfeit(g, 'W', { kind: 'stroke', text: 'Stroke until the Lock ends', until: 'lock' });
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
    giveForfeit(g, 'P', { kind: 'stroke', text: `Stroke until you play a ${g.color} card`, until: 'pin' });
  } else if (v === 'dare') {
    const loser = g.rng() < 0.5 ? 'P' : 'W';
    log(g, `Dare! The coin says ${NAME[loser]} loses.`);
    const got = draw(g, loser, 3);
    log(g, `${NAME[loser]} draws ${got.length}.`);
    giveForfeit(g, loser, { kind: 'edge', text: 'Edge once (lost the Dare)' });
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
  placeOnDiscard(g, card);
  log(g, `The Wildcard BREAKS THE RULES with ${cardName(card)}.`);
  addEscape(g, 1, 'broke the rules');
  addBank(g, 'P', WC.REMOTE.BREAK, 'the Wildcard broke the rules');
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

function donTake(g, who, id) {
  const f = g.forfeits.find(x => x.id === id && x.who === who && x.status === 'offer');
  if (!f) return 'No forfeit to take.';
  f.status = 'active';
  log(g, `The Wildcard takes it: ${f.text}.`);
  return null;
}

function donFlip(g, who, id) {
  const f = g.forfeits.find(x => x.id === id && x.who === who && x.status === 'offer');
  if (!f) return 'No forfeit to flip for.';
  if (g.rng() < 0.5) {
    g.forfeits = g.forfeits.filter(x => x !== f);
    log(g, `Double or Nothing: HEADS — the Wildcard skips "${f.text}".`);
  } else {
    f.status = 'active';
    if (f.kind === 'edge') {
      f.count *= 2;
      log(g, `Double or Nothing: TAILS — "${f.text}" doubled to ×${f.count}.`);
    } else {
      // An "until" forfeit can't literally run twice, so the second helping is an edge.
      g.forfeits.push({ id: g.nextForfeitId++, who: 'W', kind: 'edge', count: 1, text: 'Edge once (Double or Nothing: tails)', until: null, status: 'active', hidesForesight: false });
      log(g, `Double or Nothing: TAILS — "${f.text}" stands, plus an edge.`);
    }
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
  clearTimeout(g.turnTimer); g.turnTimer = null;
  g.turnEndsAt = 0;
  g.plannerDrawn = null;
  // "Until" forfeits end with the game; edges still owed carry over to the end screen.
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
    turnEndsInMs: g.over ? 0 : Math.max(0, g.turnEndsAt - t),
    color: g.color,
    value: g.value,
    top: g.discard[g.discard.length - 1],
    escape: g.escape,
    rules: { escapeTarget: WC.ESCAPE_TARGET, stashSize: WC.STASH_SIZE, alarmEscape: WC.ALARM_ESCAPE, alarmHand: WC.ALARM_HAND, minSpend: WC.MIN_SPEND, turnMs: WC.TURN_MS },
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
    plannerDrawn: who === 'P' ? g.plannerDrawn : (g.plannerDrawn ? true : null),
    bank: g.bank,
    spend: { P: spendView(g.spend.P), W: spendView(g.spend.W) },
    forfeits: g.forfeits.map(f => ({ id: f.id, who: f.who, kind: f.kind, count: f.count, text: f.text, until: f.until, status: f.status, hidesForesight: f.hidesForesight })),
    log: g.log.slice(-14).map(l => l.text),
    lastRaid: g.lastRaid,
    over: g.over,
  };
}
