import { makeRng, rngInt } from './seededRng.js';

// Battleships mines: firing on an enemy mine sets off a random effect on the shooter.
// The effect is rolled from the game seed + shooter role + how many mines that shooter has
// set off so far, so both clients roll the identical effect with no extra messages.

export const MINE_FORFEITS = [
  '10 pushups.',
  '10 star jumps.',
  '10 ball smacks.',
  'Spank your balls {d6} times.',
  'Hold a plank for 30 seconds.',
  'Hands behind your back until your next turn.',
  'Hands on your head until your next turn.',
  'One ball smack for every ship you have lost (at least one).',
  'Count your next payout out loud, second by second.',
  '20 seconds of stroking, as fast as you can.',
];

// "Stroke until…" conditions. Both clients see every shot result, so each detects the
// condition being met and clears it automatically.
export const STROKE_UNTIL = {
  hit:     'until you land a hit',
  shipHit: 'until one of your ships is hit',
  turnEnd: 'until the end of your next turn',
  sink:    'until you sink a ship',
};

const POOL = [
  { kind: 'forfeit',  weight: 3 },
  { kind: 'edge',     weight: 2 },   // edgeWeight overrides (Forfeit Roulette raises it)
  { kind: 'stroke',   weight: 3 },
  { kind: 'bank',     weight: 2, needsBank: true },
  { kind: 'detonate', weight: 1, needsBank: true },
];

function roleHash(role) {
  let x = 0x811c9dc5;
  for (const ch of String(role)) { x ^= ch.codePointAt(0); x = Math.imul(x, 0x01000193) >>> 0; }
  return x;
}

// shooterBank: the shooter's current bank (a detonation with nothing banked becomes an edge).
// bankOn: false when the lobby's bank rate is Off — bank effects are left out of the pool.
// edgeWeight: optional weight for the edge effect (default 2).
export function rollMineEffect({ seed, shooterRole, index, shooterBank, bankOn, mult, edgeWeight }) {
  const rng = makeRng(((seed >>> 0) ^ roleHash(shooterRole) ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0);
  const pool = POOL.filter(p => bankOn || !p.needsBank)
    .map(p => p.kind === 'edge' && edgeWeight != null ? { ...p, weight: edgeWeight } : p);
  const total = pool.reduce((t, p) => t + p.weight, 0);
  let roll = rng() * total;
  let kind = pool[pool.length - 1].kind;
  for (const p of pool) { if ((roll -= p.weight) < 0) { kind = p.kind; break; } }

  if (kind === 'detonate' && shooterBank <= 0) kind = 'edge';

  switch (kind) {
    case 'forfeit': {
      const line = MINE_FORFEITS[rngInt(rng, 0, MINE_FORFEITS.length - 1)];
      return { kind, text: line.replace('{d6}', String(rngInt(rng, 1, 6))) };
    }
    case 'stroke': {
      const keys = Object.keys(STROKE_UNTIL);
      const until = keys[rngInt(rng, 0, keys.length - 1)];
      return { kind, until, text: `Stroke ${STROKE_UNTIL[until]}.` };
    }
    case 'bank': {
      const secs = Math.round(10 * mult);
      return { kind, secs, text: `+${secs}s on your bank.` };
    }
    case 'detonate':
      return { kind, text: 'Your whole bank pays out now.' };
    default:
      return { kind: 'edge', text: 'Edge now. The mine-layer controls the vibe until you’re done.' };
  }
}
