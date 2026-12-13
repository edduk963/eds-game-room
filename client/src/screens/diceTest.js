import { state } from '../state.js';
import { navigate } from '../main.js';

// Scripted Kiwini test: a one-person Dice game against a simulated opponent, with the rolls
// (and some card categories) fixed so every Kiwini feature comes up in order. Nothing goes
// over the network. Once the script runs out, play carries on with random rolls.
//
// Each step: loser 'ed' | 'other' | 'tie', an optional forced card category, and a note
// shown above the dice saying what the step is testing.
export const KIWINI_SCRIPT = [
  { loser: 'other', note: 'Strip — the other player takes off an item (2 left).' },
  { loser: 'ed',    note: 'Strip — Ed takes off an item (2 left).' },
  { loser: 'other', note: 'Strip — the other player is down to 1 item.' },
  { loser: 'ed',    note: 'Strip — Ed is down to 1 item.' },
  { loser: 'tie',   note: 'Tie — both strip their last item and are now naked.' },
  { loser: 'ed',    force: 'ridebet', note: 'Ed loses to the other player — Dildo bet card (only Ed gets these).' },
  { loser: 'other', force: 'vibe',    note: 'Short vibe on the other player — only Ed can move the slider.' },
  { loser: 'ed',    force: 'vibe',    note: 'Short vibe on Ed — only the other player can move the slider.' },
  { loser: 'other', force: 'dildo',   note: 'Dildo card — only the player who isn\'t Ed gets these.' },
  { loser: 'other', force: 'longvibe', note: 'The other player\'s 3rd forfeit — end-game cards unlocked. A 20-minute card is banked for after the game.' },
  { loser: 'other', force: 'swap',    note: 'Ed wins — Swap card (only when Ed wins), banked for after the game.' },
  { loser: 'ed',    force: 'multiday', note: 'Ed\'s 3rd forfeit — end-game unlocked for Ed too. Multi-day card.' },
  { loser: 'other', force: 'multicum', note: 'Multi cum card — not Ed.' },
  { loser: 'other', force: 'cumeat',  note: 'Cum eating card — not Ed.' },
  { loser: 'other', force: 'control', note: 'The Handover — not Ed, banked for after the game. Press Finish game when done to claim.' },
  { loser: 'ed',    force: 'cum',     note: 'Instant cum card.' },
  { loser: 'tie',   note: 'Tie — both draw a random card.' },
];

export function renderDiceTest(root) {
  root.innerHTML = `
    <div class="card">
      <h1>Kiwini test game</h1>
      <p style="font-size:13px;color:var(--muted);line-height:1.55;margin-bottom:14px;">
        A scripted Dice game in Kiwini mode against a simulated opponent — no second player or
        session needed. The rolls are fixed for ${KIWINI_SCRIPT.length} rounds so you see stripping,
        round forfeits, the end-game unlock, banked 20-minute cards and the Ed-only rules, then it
        carries on with random rolls. Vibe cards only buzz your own toy. You can skip vibe timers.
      </p>
      <label>Play as</label>
      <div class="mm-rounds-btns" id="dt-side" style="margin:6px 0 14px;">
        <button class="mm-rounds-btn mm-rounds-selected" data-side="ed">Ed</button>
        <button class="mm-rounds-btn ghost" data-side="other">The other player</button>
      </div>
      <label for="dt-other">The other player's name</label>
      <input id="dt-other" type="text" maxlength="24" value="Kiwini" />
      <div class="actions" style="margin-top:12px;">
        <button class="ghost" id="dt-back">Back</button>
        <button id="dt-start">Start test</button>
      </div>
    </div>
  `;

  let side = 'ed';
  const sideBtns = root.querySelector('#dt-side');
  sideBtns.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-side]');
    if (!btn) return;
    side = btn.dataset.side;
    sideBtns.querySelectorAll('[data-side]').forEach(b => {
      b.classList.toggle('mm-rounds-selected', b.dataset.side === side);
      b.classList.toggle('ghost', b.dataset.side !== side);
    });
  });

  root.querySelector('#dt-back').addEventListener('click', () => navigate('#/'));
  root.querySelector('#dt-start').addEventListener('click', () => {
    const other = root.querySelector('#dt-other').value.trim() || 'Kiwini';
    const otherName = other.toLowerCase() === 'ed' ? 'Kiwini' : other;
    state.sessionId = null;
    state.role = 'host';
    state.playerCount = 2;
    state.hostName = side === 'ed' ? 'Ed' : otherName;
    state.guestName = side === 'ed' ? otherName : 'Ed';
    state.guest2Name = null;
    state.seed = (Math.random() * 0xffffffff) >>> 0;
    state.diceKiwini = true;
    state.diceVibeRule = 'lowest';
    state.edgeMode = false;
    state.diceScript = KIWINI_SCRIPT;
    navigate('#/dice');
  });
}
