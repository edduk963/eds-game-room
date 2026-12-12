import { socket } from '../net/socket.js';
import { state } from '../state.js';
import { navigate } from '../main.js';
import { MSG } from '../shared/messages.js';
import * as haptics from '../haptics.js';
import { initVibeModeBar, TEMPO_OPTIONS } from '../vibeModeBar.js';
import { VIBE_MODES, vibeModeLabel } from '../vibeModes.js';
import { rollMineEffect } from '../game/battleshipsMines.js';
import { createRouletteDealer } from '../game/battleshipsRoulette.js';

const SHIPS_STANDARD = [
  { id: 'carrier',     name: 'Carrier',       size: 5 },
  { id: 'battleship',  name: 'Battleship',    size: 4 },
  { id: 'cruiser',     name: 'Cruiser',       size: 3 },
  { id: 'submarine',   name: 'Submarine',     size: 3 },
  { id: 'destroyer',   name: 'Destroyer',     size: 2 },
];
const SHIPS_LARGE = [
  { id: 'dreadnought', name: 'Dreadnought',   size: 6 },
  { id: 'carrier',     name: 'Carrier',       size: 5 },
  { id: 'battleship',  name: 'Battleship',    size: 4 },
  { id: 'battleship2', name: 'Battleship II', size: 4 },
  { id: 'cruiser',     name: 'Cruiser',       size: 3 },
  { id: 'cruiser2',    name: 'Cruiser II',    size: 3 },
  { id: 'submarine',   name: 'Submarine',     size: 3 },
  { id: 'destroyer',   name: 'Destroyer',     size: 2 },
  { id: 'patrol',      name: 'Patrol Boat',   size: 2 },
];
const COLS_ALL = 'ABCDEFGHIJKLMN';
const ROULETTE_EDGE_WEIGHT = 5;   // tuned by simulation: ~1 mine edge per game (standard grid)
const POWERUPS_DEF = [
  { id: 'torpedo', name: 'Torpedo',      icon: '🚀', desc: '3-in-a-line shot' },
  { id: 'depth',   name: 'Depth Charge', icon: '💣', desc: '+ cross pattern'  },
  { id: 'sonar',   name: 'Sonar',        icon: '📡', desc: '3×3 scan (free)'  },
];

export function renderBattleships(root) {
  const myRole   = state.role;
  const oppRole  = myRole === 'host' ? 'guest' : 'host';
  const G        = state.bsGridSize === 'large' ? 14 : 10;
  const COLS     = COLS_ALL.slice(0, G);
  const SHIPS    = state.bsGridSize === 'large' ? SHIPS_LARGE : SHIPS_STANDARD;
  const MULT     = state.bsVibeMultiplier ?? 1.5;
  const isLarge  = G === 14;
  const SALVO    = state.bsTurns === 'salvo';          // shots per turn = your ships afloat
  const ROULETTE = !!state.bsRoulette;
  // Forfeit Roulette: one extra mine per board and edges more likely — ~1 mine edge a game.
  const MINE_COUNT = state.bsMines ? (isLarge ? 3 : 2) + (ROULETTE ? 1 : 0) : 0;
  const MINE_EDGE_WEIGHT = ROULETTE ? ROULETTE_EDGE_WEIGHT : undefined;
  const SEED     = (state.seed ?? 1) >>> 0;

  function nameFor(r) {
    return r === 'host' ? (state.hostName || 'Host') : (state.guestName || 'Guest');
  }

  // ── State ─────────────────────────────────────────────────────────────────
  const myGrid   = Array.from({length: G}, () => Array(G).fill(null));
  const myDamage = Array.from({length: G}, () => Array(G).fill(null)); // 'hit'|'miss'|'mine'|null
  const oppShots = Array.from({length: G}, () => Array(G).fill(null)); // 'hit'|'miss'|'mine'|'pending'|null
  const sonarMap = Array.from({length: G}, () => Array(G).fill(null)); // 'ship'|'clear'|'mine'|null (sonar reveals)
  const myMines  = Array.from({length: G}, () => Array(G).fill(false));
  const placed   = {};
  const shipHp   = {};  // mine
  const oppHp    = {};  // opp
  SHIPS.forEach(s => { shipHp[s.id] = s.size; oppHp[s.id] = s.size; });

  let selectedId   = null;
  let orient       = 'h';
  let previewCells = [];
  let myReadySent  = false;
  let oppReady     = false;
  let isMyTurn     = myRole === 'host';
  let gameOver     = false;
  let iWon         = false;
  let phase        = 'placement';

  // Power-up state
  const myPu     = { torpedo: 1, depth: 1, sonar: 1 };
  let activePu   = null;  // 'torpedo'|'depth'|'sonar'|null
  let puOrient   = 'h';

  // Bank: each of your misses and each hit you take adds to your own bank. When one of
  // your ships sinks, the whole bank pays out as one vibe, scaled by the ship's size,
  // and the player who sank it controls intensity while it runs — and the pattern/tempo,
  // which are the shared per-player settings (state.vibeModes / MSG.VIBE_MODE_SET), the
  // same patterns every other game uses. Both clients
  // see every shot result, so each tracks both banks identically — no extra messages.
  // Salvo means many more shots per turn, so misses bank half as much there.
  const MISS_DEP = (SALVO ? 1 : 2) * MULT;   // Classic: Low 3s · Medium 4s · High 6s
  const HIT_DEP  = 6 * MULT;   // Low 9s · Medium 12s · High 18s
  let myBank = 0, oppBank = 0;
  // Running payouts end at a wall-clock time, matching how haptics.js times the toy. A
  // per-second "--" countdown drifted in a background tab / on a locked phone (timers get
  // throttled), so the screen disagreed with the toy and a mine edge ending mid-payout
  // restarted the vibe for stale seconds.
  let myPayoutEnd = 0, oppPayoutEnd = 0;
  const myPayLeft  = () => Math.max(0, (myPayoutEnd  - Date.now()) / 1000);
  const oppPayLeft = () => Math.max(0, (oppPayoutEnd - Date.now()) / 1000);
  let myPayoutIntensity = 0.8;   // set on me by the opponent
  let ctrlIntensity = 0.8;       // what I'm setting on them
  let vibeInterval = null;
  let statusSeq    = 0;

  // Salvo: shots left in the current turn (whoever's turn it is)
  let myShotsLeft = 0, oppShotsLeft = 0;

  // Mines
  let myMinesBlown = 0, oppMinesBlown = 0;  // mines each side has SET OFF (as shooter) — seeds the effect roll
  let pause = null;          // { shooter: 'me'|'opp', effect } while an edge/forfeit blocks the game
  let myEdging = false, oppEdging = false;
  const strokes = { me: null, opp: null };  // { until, text } — "stroke until…" in force

  // Forfeit Roulette: one end-of-game forfeit always showing (level 2/3 for the loser, or a
  // rare twist the winner pays). Each non-final sink lets the sinker keep it or swap to one
  // offer. Cards come from a seeded dealer, so both clients deal identically — only the
  // keep/swap choice crosses the network.
  const dealer      = ROULETTE ? createRouletteDealer(SEED) : null;
  let rCard         = dealer ? dealer.draw(0) : null;
  let rPick         = null;    // { chooser: 'me'|'opp', offer } — sinker deciding keep/swap
  const rNotes      = [];      // { html, until } — recent keep/swap notes

  // ── Root scaffold ──────────────────────────────────────────────────────────
  root.innerHTML = `
    <div class="bs-root" id="bs-root">
      <div class="bs-header">
        <button class="ghost" id="bs-leave" style="padding:6px 14px;font-size:13px;">← Leave</button>
        <div class="bs-title" id="bs-title">Battleships — Place Your Fleet</div>
        <button id="bs-vibe-btn" class="ghost" style="font-size:13px;padding:6px 12px;">${haptics.isConnected() ? '📳' : 'Connect Vibe'}</button>
      </div>
      <div id="bs-roulette" class="bs-roulette" style="display:none"></div>
      <div id="bs-content" class="bs-content"></div>
    </div>`;

  const titleEl   = root.querySelector('#bs-title');
  const contentEl = root.querySelector('#bs-content');

  let vibeModeBarInstance = initVibeModeBar(root.querySelector('.bs-header'), { prepend: false });

  // ── Grid HTML ─────────────────────────────────────────────────────────────
  function buildGridHTML(mode) {
    // mode: 'place' | 'my' | 'opp'
    let h = `<div class="bs-corner"></div>`;
    for (let c = 0; c < G; c++) h += `<div class="bs-ghdr">${COLS[c]}</div>`;
    for (let r = 0; r < G; r++) {
      h += `<div class="bs-ghdr">${r + 1}</div>`;
      for (let c = 0; c < G; c++) {
        let cls = 'bs-cell';
        if (mode === 'place') {
          const sid = myGrid[r][c];
          if (sid) cls += ` bs-ship-${sid}`;
          else if (myMines[r][c]) cls += ' bs-mine';
          if (previewCells.some(p => p.r === r && p.c === c)) cls += ' bs-preview';
        } else if (mode === 'my') {
          const sid = myGrid[r][c];
          const dmg = myDamage[r][c];
          if (dmg === 'hit')        cls += ' bs-hit';
          else if (dmg === 'miss')  cls += ' bs-miss-splash';
          else if (dmg === 'mine')  cls += ' bs-mine-blown';
          else if (sid)             cls += ` bs-ship-${sid}`;
          else if (myMines[r][c])   cls += ' bs-mine';
        } else { // opp
          const shot   = oppShots[r][c];
          const sonar  = sonarMap[r][c];
          if (shot === 'hit')           cls += ' bs-hit';
          else if (shot === 'miss')     cls += ' bs-miss';
          else if (shot === 'mine')     cls += ' bs-mine-blown';
          else if (shot === 'pending')  cls += ' bs-pending';
          else if (sonar === 'ship')    cls += ' bs-sonar-ship';
          else if (sonar === 'mine')    cls += ' bs-sonar-mine';
          else if (sonar === 'clear')   cls += ' bs-sonar-clear';
          else if (canFire() && activePu !== 'sonar') {
            const puCells = activePu ? getPuCells(activePu, r, c, puOrient) : null;
            if (puCells) cls += ' bs-pu-preview';
            else cls += ' bs-target';
          } else if (canFire() && activePu === 'sonar') {
            cls += ' bs-target';
          }
        }
        h += `<div class="${cls}" data-r="${r}" data-c="${c}"></div>`;
      }
    }
    return h;
  }

  function getPuCells(puType, centerR, centerC, ori) {
    const cells = [];
    if (puType === 'torpedo') {
      for (let i = 0; i < 3; i++) {
        const nr = centerR + (ori === 'v' ? i : 0);
        const nc = centerC + (ori === 'h' ? i : 0);
        if (nr >= 0 && nr < G && nc >= 0 && nc < G) cells.push({r: nr, c: nc});
      }
    } else if (puType === 'depth') {
      const cands = [{r:centerR,c:centerC},{r:centerR-1,c:centerC},{r:centerR+1,c:centerC},{r:centerR,c:centerC-1},{r:centerR,c:centerC+1}];
      cands.forEach(p => { if (p.r >= 0 && p.r < G && p.c >= 0 && p.c < G) cells.push(p); });
    } else if (puType === 'sonar') {
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const nr = centerR+dr, nc = centerC+dc;
        if (nr >= 0 && nr < G && nc >= 0 && nc < G) cells.push({r: nr, c: nc});
      }
    }
    return cells;
  }

  // ── PLACEMENT PHASE ───────────────────────────────────────────────────────
  function renderPlacement() {
    const allPlaced = fleetComplete();
    contentEl.innerHTML = `
      <div class="bs-placement">
        <div class="bs-ship-list">
          <div class="bs-list-title">Your Fleet</div>
          ${SHIPS.map(s => `
            <div class="bs-ship-item${s.id in placed ? ' bs-placed' : ''}${selectedId === s.id ? ' bs-selected' : ''}" data-ship="${s.id}">
              <div class="bs-ship-preview">${Array(s.size).fill(`<div class="bs-sp-cell bs-ship-${s.id}"></div>`).join('')}</div>
              <span class="bs-ship-name">${s.name} (${s.size})</span>
            </div>`).join('')}
          ${MINE_COUNT ? `
            <div class="bs-ship-item${countMines() === MINE_COUNT ? ' bs-placed' : ''}${selectedId === MINES_ID ? ' bs-selected' : ''}" data-ship="${MINES_ID}">
              <div class="bs-ship-preview"><div class="bs-sp-cell bs-mine"></div></div>
              <span class="bs-ship-name">Mines (${countMines()}/${MINE_COUNT}) — click open water</span>
            </div>` : ''}
          <div class="bs-orient-hint">
            <span class="bs-orient-key">R</span> / right-click to rotate
            — <span id="bs-orient-label">${orient === 'h' ? '→ Horizontal' : '↓ Vertical'}</span>
          </div>
        </div>
        <div class="bs-grid-wrap">
          <div class="bs-grid-label">Your Grid</div>
          <div class="bs-grid-outer${isLarge ? ' bs-large' : ''}" id="bs-place-grid">${buildGridHTML('place')}</div>
          <div class="bs-place-actions">
            <button id="bs-rotate-btn" class="ghost" ${myReadySent ? 'disabled' : ''}>⟳ Rotate</button>
            <button id="bs-random-btn" class="ghost" ${myReadySent ? 'disabled' : ''}>🎲 Random</button>
            <button id="bs-clear-btn" class="ghost" ${(!Object.keys(placed).length && !countMines()) || myReadySent ? 'disabled' : ''}>✕ Clear</button>
            <button id="bs-ready-btn" ${allPlaced && !myReadySent ? '' : 'disabled'} style="flex:1;">
              ${myReadySent ? 'Waiting for opponent…' : 'Ready!'}
            </button>
          </div>
        </div>
      </div>`;
    attachPlacementEvents();
  }

  const MINES_ID = '__mines';
  function countMines() { let n = 0; myMines.forEach(row => row.forEach(m => { if (m) n++; })); return n; }
  function clearMines() { myMines.forEach(row => row.fill(false)); }
  function fleetComplete() { return SHIPS.every(s => s.id in placed) && countMines() === MINE_COUNT; }

  function randomPlacement() {
    // Retry the whole fleet if a ship couldn't fit — otherwise Ready stays disabled silently.
    clearMines();
    for (let tries = 0; tries < 50; tries++) {
      tryRandomPlacement();
      if (SHIPS.every(s => s.id in placed)) break;
    }
    // Mines on random open water
    const open = [];
    for (let r = 0; r < G; r++) for (let c = 0; c < G; c++) if (myGrid[r][c] === null) open.push({r, c});
    for (let i = 0; i < MINE_COUNT && open.length; i++) {
      const [p] = open.splice(Math.floor(Math.random() * open.length), 1);
      myMines[p.r][p.c] = true;
    }
  }

  function tryRandomPlacement() {
    SHIPS.forEach(s => {
      if (placed[s.id]) {
        placed[s.id].cells.forEach(({r, c}) => { myGrid[r][c] = null; });
        delete placed[s.id];
      }
    });
    for (const ship of SHIPS) {
      let attempts = 0;
      while (attempts < 200) {
        attempts++;
        const ori = Math.random() < 0.5 ? 'h' : 'v';
        const maxR = ori === 'v' ? G - ship.size : G - 1;
        const maxC = ori === 'h' ? G - ship.size : G - 1;
        const r = Math.floor(Math.random() * (maxR + 1));
        const c = Math.floor(Math.random() * (maxC + 1));
        const cells = getPlacementCells(r, c, ship.id, ori);
        if (!cells) continue;
        if (cells.some(({r, c}) => myGrid[r][c] !== null)) continue;
        cells.forEach(({r, c}) => { myGrid[r][c] = ship.id; });
        placed[ship.id] = {cells};
        break;
      }
    }
  }

  function getPlacementCells(r, c, sid, ori) {
    const ship = SHIPS.find(s => s.id === sid);
    if (!ship) return null;
    const cells = [];
    for (let i = 0; i < ship.size; i++) {
      const nr = r + (ori === 'v' ? i : 0);
      const nc = c + (ori === 'h' ? i : 0);
      if (nr >= G || nc >= G) return null;
      cells.push({r: nr, c: nc});
    }
    return cells;
  }

  function attachPlacementEvents() {
    const gridEl   = contentEl.querySelector('#bs-place-grid');
    const shipList = contentEl.querySelector('.bs-ship-list');
    const readyBtn = contentEl.querySelector('#bs-ready-btn');
    const randomBtn = contentEl.querySelector('#bs-random-btn');
    const clearBtn  = contentEl.querySelector('#bs-clear-btn');
    const rotateBtn = contentEl.querySelector('#bs-rotate-btn');

    // Touch devices have no R key or right-click
    rotateBtn?.addEventListener('click', () => {
      if (myReadySent) return;
      toggleOrient();
      previewCells = [];
      refreshPreview(gridEl);
    });

    randomBtn?.addEventListener('click', () => {
      if (myReadySent) return;
      selectedId = null;
      previewCells = [];
      randomPlacement();
      renderPlacement();
    });

    clearBtn?.addEventListener('click', () => {
      if (myReadySent) return;
      clearMines();
      SHIPS.forEach(s => {
        if (placed[s.id]) {
          placed[s.id].cells.forEach(({r, c}) => { myGrid[r][c] = null; });
          delete placed[s.id];
        }
      });
      selectedId = null;
      previewCells = [];
      renderPlacement();
    });

    shipList.addEventListener('click', (e) => {
      const item = e.target.closest('[data-ship]');
      if (!item || myReadySent) return;
      const id = item.dataset.ship;
      if (id === MINES_ID) {
        selectedId = selectedId === MINES_ID ? null : MINES_ID;
        renderPlacement();
        return;
      }
      if (id in placed) {
        placed[id].cells.forEach(({r, c}) => { myGrid[r][c] = null; });
        delete placed[id];
      }
      selectedId = selectedId === id ? null : id;
      renderPlacement();
    });

    gridEl.addEventListener('mouseover', (e) => {
      const cell = e.target.closest('[data-r]');
      if (!cell || !selectedId) return;
      previewCells = getPlacementCells(+cell.dataset.r, +cell.dataset.c, selectedId, orient) || [];
      refreshPreview(gridEl);
    });
    gridEl.addEventListener('mouseleave', () => {
      previewCells = [];
      refreshPreview(gridEl);
    });

    gridEl.addEventListener('click', (e) => {
      if (myReadySent || !selectedId) return;
      const cell = e.target.closest('[data-r]');
      if (!cell) return;
      const r = +cell.dataset.r, c = +cell.dataset.c;
      if (selectedId === MINES_ID) {
        if (myMines[r][c]) myMines[r][c] = false;
        else if (myGrid[r][c] === null && countMines() < MINE_COUNT) myMines[r][c] = true;
        if (countMines() === MINE_COUNT) selectedId = null;
        renderPlacement();
        return;
      }
      const cells = getPlacementCells(r, c, selectedId, orient);
      if (!cells) return;
      if (cells.some(p => myMines[p.r][p.c])) return;
      if (placed[selectedId]) {
        placed[selectedId].cells.forEach(({r, c}) => { myGrid[r][c] = null; });
        delete placed[selectedId];
      }
      if (cells.some(({r, c}) => myGrid[r][c] !== null)) return;
      cells.forEach(({r, c}) => { myGrid[r][c] = selectedId; });
      placed[selectedId] = {cells};
      selectedId = null;
      previewCells = [];
      renderPlacement();
    });

    gridEl.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      toggleOrient();
    });

    if (readyBtn && !myReadySent) {
      readyBtn.addEventListener('click', () => {
        if (!fleetComplete()) return;
        myReadySent = true;
        socket.send({ type: MSG.BS_READY });
        readyBtn.disabled = true;
        readyBtn.textContent = 'Waiting for opponent…';
        if (oppReady) startBattle();
      });
    }
  }

  function refreshPreview(gridEl) {
    gridEl.querySelectorAll('[data-r]').forEach(el => {
      const r = +el.dataset.r, c = +el.dataset.c;
      el.classList.toggle('bs-preview', previewCells.some(p => p.r === r && p.c === c));
    });
  }

  function toggleOrient() {
    orient = orient === 'h' ? 'v' : 'h';
    const lbl = contentEl.querySelector('#bs-orient-label');
    if (lbl) lbl.textContent = orient === 'h' ? '→ Horizontal' : '↓ Vertical';
  }

  // ── BATTLE PHASE ──────────────────────────────────────────────────────────
  function renderBattle() {
    phase = 'battle';
    titleEl.textContent = `Battleships — vs ${nameFor(oppRole)}${SALVO ? ' · Salvo' : ''}${ROULETTE ? ' · Forfeit Roulette' : ''}`;
    const oppName = escHtml(nameFor(oppRole));

    contentEl.innerHTML = `
      <div class="bs-battle">
        <div class="bs-status-bar">
          <span id="bs-status">${isMyTurn ? myTurnStatus() : `⏳ ${oppName}'s turn…`}</span>
          <span class="bs-sink-count" id="bs-sinks">${sinkText()}</span>
        </div>
        <div class="bs-bank-row">
          <span class="bs-bank" title="Your misses and hits you take add here. Pays out to you when one of your ships sinks.">🏦 Your bank <b id="bs-my-bank">0s</b></span>
          <span class="bs-bank bs-bank-opp" title="Pays out to ${oppName} when you sink one of their ships — you control it.">${oppName}'s bank <b id="bs-opp-bank">0s</b></span>
        </div>
        <div class="bs-mine-box" id="bs-mine-box" style="display:none"></div>
        <div class="bs-strokes" id="bs-strokes" style="display:none"></div>
        <div class="bs-payout-me" id="bs-payout-me" style="display:none">
          <span id="bs-payout-me-text"></span>
          <button class="ghost bs-skip-btn" id="bs-skip-mine" title="End this payout now">Skip ⏭</button>
        </div>
        <div class="bs-vibe-ctrl-panel bs-payout-ctrl" id="bs-payout-ctrl" style="display:none">
          <div class="bs-vibe-ctrl-head">
            <div class="bs-vibe-ctrl-title" id="bs-ctrl-title"></div>
            <button class="ghost bs-skip-btn" id="bs-skip-opp" title="End this payout now">Skip ⏭</button>
          </div>
          <div class="forfeit-slider-row" style="margin:10px 0 8px;">
            <span>Intensity</span>
            <input type="range" id="bs-pay-intensity" min="0" max="100" value="80" style="flex:1;margin:0 12px;">
            <span id="bs-pay-pct">80%</span>
          </div>
          <div class="bs-pattern-row">
            <span>Pattern:</span>
            ${patternControlsHTML()}
          </div>
        </div>
        <div class="bs-grids">
          <div class="bs-grid-section">
            <div class="bs-grid-meta">
              <span class="bs-grid-label">Your Waters</span>
              <span class="bs-vibe-badge" id="bs-my-vibe" style="display:none">📳 <span id="bs-my-vibe-sec">0</span>s</span>
            </div>
            <div class="bs-grid-outer${isLarge ? ' bs-large' : ''}" id="bs-my-grid">${buildGridHTML('my')}</div>
          </div>
          <div class="bs-grid-section">
            <div class="bs-grid-meta">
              <span class="bs-grid-label">${oppName}'s Waters</span>
              <span class="bs-vibe-badge bs-vibe-badge-opp" id="bs-opp-vibe" style="display:none">📳 <span id="bs-opp-vibe-sec">0</span>s</span>
            </div>
            <div class="bs-grid-outer${isLarge ? ' bs-large' : ''}" id="bs-opp-grid">${buildGridHTML('opp')}</div>
            <div class="bs-pu-bar" id="bs-pu-bar"></div>
          </div>
        </div>
      </div>`;

    renderPuBar();
    attachBattleEvents();   // once — the grid element persists, only its cells are redrawn
    attachPayoutEvents();
    updateBankUI();
    renderRoulette();
    startVibeInterval();
  }

  function startVibeInterval() {
    if (vibeInterval) clearInterval(vibeInterval);
    vibeInterval = setInterval(() => {
      if (mineNotice && Date.now() > mineNotice.until) { mineNotice = null; renderMineBox(); }
      if (rNotes.length && rNotes[0].until < Date.now()) renderRoulette();
      updateBankUI();
    }, 1000);
  }

  function fmtSec(s) {
    s = Math.max(0, Math.round(s));
    return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}s`;
  }

  // ── Turns ─────────────────────────────────────────────────────────────────
  function canFire() { return isMyTurn && !gameOver && !pause && !rPick; }
  function afloat(hp) { return SHIPS.filter(s => hp[s.id] > 0).length; }
  function shotsWord(n) { return `${n} shot${n === 1 ? '' : 's'} left`; }
  function myTurnStatus() { return `🎯 Your turn — ${SALVO ? shotsWord(myShotsLeft) : 'click to fire'}`; }

  function beginMyTurn() {
    isMyTurn = true;
    myShotsLeft = SALVO ? afloat(shipHp) : 0;
    strokeEvent('opp', 'turnEnd');
  }
  function beginOppTurn() {
    isMyTurn = false;
    oppShotsLeft = SALVO ? afloat(oppHp) : 0;
    strokeEvent('me', 'turnEnd');
  }

  // After my shot/volley resolves. Returns true if I keep firing.
  //   Classic: a hit lets you fire again.  Salvo: one shot per ship afloat, hit or miss.
  //   A mine always ends the turn.
  function afterMyVolley(anyHit, mineHit) {
    let keep;
    if (mineHit) keep = false;
    else if (SALVO) keep = --myShotsLeft > 0;
    else keep = anyHit;
    if (keep) isMyTurn = true; else beginOppTurn();
    return keep;
  }
  // After their shot/volley at me resolves. Returns true if they keep firing.
  function afterOppVolley(anyHit, mineHit) {
    let keep;
    if (mineHit) keep = false;
    else if (SALVO) keep = --oppShotsLeft > 0;
    else keep = anyHit;
    if (!keep) beginMyTurn();
    return keep;
  }
  function oppKeepsFiring() {
    return SALVO ? `${nameFor(oppRole)} has ${shotsWord(oppShotsLeft)}…` : `${nameFor(oppRole)} fires again…`;
  }

  // ── Stroke-until ──────────────────────────────────────────────────────────
  function strokeEvent(who, ev) {
    if (strokes[who]?.until === ev) { strokes[who] = null; updateBankUI(); }
  }

  // ── Mines ─────────────────────────────────────────────────────────────────
  let mineNotice = null;  // { html, until } — short-lived note for non-blocking effects

  // shooter: 'me' | 'opp' — whoever fired into the mine
  function triggerMine(shooter) {
    const fx = rollMineEffect({
      seed: SEED,
      shooterRole: shooter === 'me' ? myRole : oppRole,
      index: shooter === 'me' ? myMinesBlown++ : oppMinesBlown++,
      shooterBank: shooter === 'me' ? myBank : oppBank,
      bankOn: MULT > 0,
      mult: MULT,
      edgeWeight: MINE_EDGE_WEIGHT,
    });
    const opp = escHtml(nameFor(oppRole));
    const who = shooter === 'me' ? 'You' : opp;

    switch (fx.kind) {
      case 'bank':
        if (shooter === 'me') myBank += fx.secs; else oppBank += fx.secs;
        break;
      case 'detonate': {
        if (shooter === 'me') { const sec = myBank; myBank = 0; startMyPayout(sec); }
        else                  { const sec = oppBank; oppBank = 0; startOppPayout(sec); }
        break;
      }
      case 'stroke':
        strokes[shooter] = { until: fx.until, text: fx.text };
        break;
      case 'edge':
      case 'forfeit':
        pause = { shooter, fx };
        if (fx.kind === 'edge') { if (shooter === 'me') startMyEdge(); else startOppEdge(); }
        break;
    }

    if (!pause) {
      const line = fx.kind === 'stroke'
        ? (shooter === 'me' ? escHtml(fx.text) : `${opp} must ${escHtml(fx.text.charAt(0).toLowerCase() + fx.text.slice(1))}`)
        : fx.kind === 'bank'
          ? (shooter === 'me' ? escHtml(fx.text) : `+${fx.secs}s on ${opp}'s bank.`)
          : (shooter === 'me' ? 'Your whole bank pays out now!' : `${opp}'s bank pays out now — you're in control.`);
      mineNotice = { html: `<b>💥 ${who} hit a mine!</b> ${line}`, until: Date.now() + 8000 };
    }
    renderMineBox();
    updateBankUI();
    refreshBattleGrid('opp');
    if (shooter === 'me') haptics.pulse(1, 400);
  }

  function renderMineBox() {
    const el = contentEl.querySelector('#bs-mine-box');
    if (!el) return;
    const opp = escHtml(nameFor(oppRole));
    if (pause) {
      const { shooter, fx } = pause;
      const edge = fx.kind === 'edge';
      if (shooter === 'me') {
        el.innerHTML = `
          <div class="bs-mine-title">💥 You hit a mine!</div>
          <div class="bs-mine-text">${edge ? `Edge now — ${opp} controls the vibe until you're done.` : escHtml(fx.text)}</div>
          <button id="bs-mine-done">${edge ? 'Edged ✓' : 'Done ✓'}</button>`;
        el.querySelector('#bs-mine-done').addEventListener('click', () => {
          socket.send({ type: MSG.BS_MINE_DONE });
          resolvePause();
        }, { once: true });
      } else {
        el.innerHTML = `
          <div class="bs-mine-title">💥 ${opp} hit your mine!</div>
          <div class="bs-mine-text">${edge ? `They're edging — you control their vibe below.` : `Forfeit: ${escHtml(fx.text)}`}</div>
          <div class="bs-mine-wait">Waiting for ${opp} to finish…</div>`;
      }
      el.style.display = '';
    } else if (mineNotice) {
      el.innerHTML = `<div class="bs-mine-text">${mineNotice.html}</div>`;
      el.style.display = '';
    } else {
      el.style.display = 'none';
    }
  }

  function resolvePause() {
    if (!pause) return;
    if (pause.fx.kind === 'edge') {
      if (pause.shooter === 'me') endMyEdge(); else oppEdging = false;
    }
    pause = null;
    renderMineBox();
    updateBankUI();
    refreshBattleGrid('opp');
    if (isMyTurn && !gameOver) setStatus(myTurnStatus());
  }

  // Edge vibe runs on the same channel as payouts, so the controller's panel drives both.
  function startMyEdge() {
    myEdging = true;
    if (haptics.getForfeitSeconds() > 0) {
      haptics.addForfeitSeconds(3600);
    } else {
      myPayoutIntensity = 0.6;
      haptics.setWaveVibeMode(true);    // plays my current pattern (state.vibeModes)
      haptics.setForfeitIntensity(0.6);
      haptics.startForfeitVibe(3600);
    }
  }
  function endMyEdge() {
    myEdging = false;
    if (myPayLeft() > 0) haptics.startForfeitVibe(myPayLeft()); // back to the payout's own end
    else haptics.stopAll();
  }
  function startOppEdge() {
    if (oppPayLeft() <= 0) { ctrlIntensity = 0.6; syncPayoutCtrl(); }
    oppEdging = true;
    resendCtrl();
  }

  // Each side decides on its own whether a new payout/edge starts "fresh" (80% steady) or
  // joins one already running, and near a payout's end the two can disagree — leaving the
  // toy steady while my panel shows Wave/Pulse. Re-sending my settings whenever their vibe
  // starts keeps the toy matching the panel. It goes out after this volley's result
  // message, so it lands after their client has started the vibe. Skipped once the game is
  // over (the handler sets gameOver later in the same call) — the result screen takes over.
  function resendCtrl() {
    queueMicrotask(() => {
      if (!gameOver && oppVibeLive()) socket.send({ type: MSG.BS_VIBE_CTRL, intensity: ctrlIntensity });
    });
  }

  // ── Forfeit Roulette ──────────────────────────────────────────────────────
  function whoName(who) { return who === 'me' ? 'You' : escHtml(nameFor(oppRole)); }

  // 0 at the start → 1 when the leader is one ship from winning. Weights level 3 to the end.
  function rProgress() {
    const iSank    = SHIPS.filter(s => oppHp[s.id] === 0).length;
    const theySank = SHIPS.filter(s => shipHp[s.id] === 0).length;
    return Math.max(iSank, theySank) / Math.max(1, SHIPS.length - 1);
  }

  function rNote(html) {
    rNotes.push({ html, until: Date.now() + 10000 });
    while (rNotes.length > 3) rNotes.shift();
  }

  // One shot or volley has resolved. Both clients call this with the same numbers.
  //   shooter: 'me' | 'opp' · sunk: ships sunk · allGone: game over
  // The winning sink never offers a swap: whatever is showing then is what gets paid.
  function rShot(shooter, { sunk = 0, allGone = false }) {
    if (!ROULETTE) return;
    if (sunk && !allGone && dealer) {
      const offer = dealer.draw(rProgress());
      if (offer) rPick = { chooser: shooter, offer };
    }
    renderRoulette();
    if (rPick) refreshBattleGrid('opp');
  }

  function rApplyChoice(swap) {
    if (!rPick) return;
    const { chooser, offer } = rPick;
    rPick = null;
    if (swap) rCard = offer;
    rNote(`🎰 ${whoName(chooser)} ${swap ? 'swapped' : 'kept'} the forfeit.`);
    renderRoulette();
    refreshBattleGrid('opp');
    if (isMyTurn && !gameOver && !pause) setStatus(myTurnStatus());
  }

  function rTag(card) {
    if (card.payer === 'winner') return '<span class="bs-rl-lvl bs-rl-twist">Twist · winner pays</span>';
    return card.level === 3
      ? '<span class="bs-rl-lvl bs-rl-stake">Level 3 · loser pays</span>'
      : '<span class="bs-rl-lvl bs-rl-l2">Level 2 · loser pays</span>';
  }

  function renderRoulette() {
    const el = root.querySelector('#bs-roulette');
    if (!el) return;
    if (!ROULETTE || !rCard || phase === 'result') { el.style.display = 'none'; return; }
    const now = Date.now();
    while (rNotes.length && rNotes[0].until < now) rNotes.shift();
    const opp = escHtml(nameFor(oppRole));

    const sub = rCard.payer === 'winner'
      ? 'Twist — the <b>winner</b> does this when the game ends.'
      : 'The <b>loser</b> does this when the game ends.';

    let pick = '';
    if (rPick) {
      const offer = `<div class="bs-rl-offer">${rTag(rPick.offer)} ${escHtml(rPick.offer.text)}</div>`;
      pick = rPick.chooser === 'me'
        ? `<div class="bs-rl-pick">
             <div class="bs-rl-pick-title">🎰 You sank a ship — keep the current forfeit, or swap to:</div>
             ${offer}
             <div class="bs-rl-pick-btns">
               <button id="bs-rl-keep" class="ghost">Keep current</button>
               <button id="bs-rl-swap">Swap</button>
             </div>
           </div>`
        : `<div class="bs-rl-pick">
             <div class="bs-rl-pick-title">🎰 ${opp} sank a ship and is choosing — keep the current forfeit, or swap to:</div>
             ${offer}
           </div>`;
    }

    el.innerHTML = `
      <div class="bs-rl-head">🎰 Forfeit Roulette ${rTag(rCard)}</div>
      <div class="bs-rl-text">${escHtml(rCard.text)}</div>
      <div class="bs-rl-sub">${sub}</div>
      ${pick}
      ${rNotes.length ? `<div class="bs-rl-notes">${rNotes.map(n => `<div>${n.html}</div>`).join('')}</div>` : ''}
      <div class="bs-rl-rule">Each sink lets the sinker keep it or swap it — except the winning sink.</div>`;
    el.style.display = '';

    const choose = (swap) => {
      if (rPick?.chooser !== 'me') return;
      socket.send({ type: MSG.BS_ROULETTE, swap });
      rApplyChoice(swap);
    };
    el.querySelector('#bs-rl-keep')?.addEventListener('click', () => choose(false), { once: true });
    el.querySelector('#bs-rl-swap')?.addEventListener('click', () => choose(true), { once: true });
  }

  // Result screen: the forfeit showing at the final sink, and who pays it.
  function rResultHTML() {
    if (!ROULETTE || !rCard) return '';
    const iPay = (rCard.payer === 'winner') === iWon;
    const payer = iPay ? 'You' : escHtml(nameFor(oppRole));
    return `
      <div class="bs-roulette bs-rl-final">
        <div class="bs-rl-head">🎰 Forfeit Roulette ${rTag(rCard)}</div>
        <div class="bs-rl-payer">${payer} ${iPay ? 'pay' : 'pays'}:</div>
        <div class="bs-rl-text">${escHtml(rCard.text)}</div>
      </div>`;
  }

  // ── Bank / payout UI ──────────────────────────────────────────────────────
  function updateBankUI() {
    const q = (sel) => contentEl.querySelector(sel);
    const myBankEl = q('#bs-my-bank');
    if (!myBankEl) return; // not in battle
    const opp = nameFor(oppRole);
    myBankEl.textContent = fmtSec(myBank);
    q('#bs-opp-bank').textContent = fmtSec(oppBank);

    q('#bs-my-vibe').style.display = myPayLeft() > 0 ? '' : 'none';
    q('#bs-my-vibe-sec').textContent = Math.round(myPayLeft());
    q('#bs-opp-vibe').style.display = oppPayLeft() > 0 ? '' : 'none';
    q('#bs-opp-vibe-sec').textContent = Math.round(oppPayLeft());

    const strokesEl = q('#bs-strokes');
    const lines = [];
    if (strokes.me)  lines.push(`✋ ${strokes.me.text}`);
    if (strokes.opp) lines.push(`✋ ${opp}: ${strokes.opp.text}`);
    strokesEl.style.display = lines.length && !gameOver ? '' : 'none';
    strokesEl.textContent = lines.join('   ·   ');

    const meEl = q('#bs-payout-me');
    const level = `${Math.round(myPayoutIntensity * 100)}% · ${patternText(myRole)}`;
    const meText = q('#bs-payout-me-text');
    if (myEdging && !gameOver) {
      meEl.style.display = '';
      meText.textContent = `📳 Edging — ${opp} controls the vibe · ${level}`;
    } else if (myPayLeft() > 0 && !gameOver) {
      meEl.style.display = '';
      meText.textContent = `📳 Paying out ${fmtSec(myPayLeft())} — ${opp} is in control · ${level}`;
    } else {
      meEl.style.display = 'none';
    }
    // Skip ends a payout only — a mine edge still ends with "Edged ✓"
    q('#bs-skip-mine').style.display = myPayLeft() > 0 && !gameOver ? '' : 'none';
    q('#bs-skip-opp').style.display  = oppPayLeft() > 0 && !gameOver ? '' : 'none';

    const ctrlEl = q('#bs-payout-ctrl');
    if ((oppPayLeft() > 0 || oppEdging) && !gameOver) {
      ctrlEl.style.display = '';
      q('#bs-ctrl-title').textContent = oppEdging
        ? `💣 ${opp} is edging — you control their vibe`
        : `💥 Payout — you control ${opp}'s vibe · ${fmtSec(oppPayLeft())} left`;
    } else {
      ctrlEl.style.display = 'none';
    }
  }

  function oppVibeLive() { return oppPayLeft() > 0 || oppEdging; }

  function syncPayoutCtrl() {
    const slider = contentEl.querySelector('#bs-pay-intensity');
    if (!slider) return;
    slider.value = Math.round(ctrlIntensity * 100);
    contentEl.querySelector('#bs-pay-pct').textContent = `${slider.value}%`;
    syncPatternControls();
  }

  // Pattern + tempo for the opponent's toy: the shared per-player settings (the same list
  // and messages as the header bar and every other game). The change reaches their client
  // via MSG.VIBE_MODE_SET / VIBE_TEMPO_SET, and their running vibe picks it up live.
  function patternControlsHTML() {
    return `
      <select class="vmb-select bs-pat-mode">
        ${VIBE_MODES.map(m => `<option value="${m.id}">${escHtml(m.label)}</option>`).join('')}
      </select>
      <select class="vmb-select vmb-tempo-select bs-pat-tempo">
        ${TEMPO_OPTIONS.map(t => `<option value="${t}">${t}x</option>`).join('')}
      </select>`;
  }
  function syncPatternControls() {
    contentEl.querySelectorAll('.bs-pat-mode').forEach(sel => { sel.value = state.vibeModes[oppRole] || 'random'; });
    contentEl.querySelectorAll('.bs-pat-tempo').forEach(sel => { sel.value = String(state.vibeTempo[oppRole] || 1); });
  }
  function bindPatternControls() {
    contentEl.querySelectorAll('.bs-pat-mode').forEach(sel => sel.addEventListener('change', () => {
      state.vibeModes[oppRole] = sel.value;
      socket.send({ type: MSG.VIBE_MODE_SET, target: oppRole, mode: sel.value });
      syncPatternControls();
    }));
    contentEl.querySelectorAll('.bs-pat-tempo').forEach(sel => sel.addEventListener('change', () => {
      const tempo = Number(sel.value);
      state.vibeTempo[oppRole] = tempo;
      socket.send({ type: MSG.VIBE_TEMPO_SET, target: oppRole, tempo });
      syncPatternControls();
    }));
    syncPatternControls();
  }
  function patternText(role) {
    return `${vibeModeLabel(state.vibeModes[role] || 'random')} ${state.vibeTempo[role] || 1}x`;
  }

  function attachPayoutEvents() {
    const slider = contentEl.querySelector('#bs-pay-intensity');
    syncPayoutCtrl();
    bindPatternControls();
    // Either player can skip a running payout to move the game along. Both clients end it.
    contentEl.querySelector('#bs-skip-mine').addEventListener('click', () => {
      if (myPayLeft() <= 0) return;
      socket.send({ type: MSG.BS_SKIP_PAYOUT, target: myRole });
      endPayout(myRole);
    });
    contentEl.querySelector('#bs-skip-opp').addEventListener('click', () => {
      if (oppPayLeft() <= 0) return;
      socket.send({ type: MSG.BS_SKIP_PAYOUT, target: oppRole });
      endPayout(oppRole);
    });
    slider.addEventListener('input', () => {
      ctrlIntensity = slider.value / 100;
      contentEl.querySelector('#bs-pay-pct').textContent = `${slider.value}%`;
      if (oppVibeLive()) socket.send({ type: MSG.BS_VIBE_CTRL, intensity: ctrlIntensity });
    });
  }

  // Bigger ships pay out more: Patrol/Destroyer ×1.0 … Dreadnought ×1.5
  function payoutFor(bank, sunkIds) {
    const size = Math.max(...sunkIds.map(id => SHIPS.find(s => s.id === id)?.size || 2));
    return Math.round(bank * (1 + (size - 2) * 0.125));
  }

  // A small taste each time your bank grows — skipped while a payout or edge is running.
  function depositPulse(level, ms) {
    if (MULT > 0 && myPayLeft() <= 0 && !myEdging && !gameOver) haptics.pulse(level, ms);
  }

  function startMyPayout(sec) {
    if (sec <= 0) return;
    if (myPayLeft() <= 0 && !myEdging) {
      // Fresh payout starts at the same 80% the controller's panel resets to, in my
      // current pattern (state.vibeModes — the controller can change it live)
      myPayoutIntensity = 0.8;
      haptics.setWaveVibeMode(true);
      haptics.setForfeitIntensity(0.8);
      haptics.startForfeitVibe(sec);
    } else {
      haptics.addForfeitSeconds(sec);
    }
    myPayoutEnd = Math.max(myPayoutEnd, Date.now()) + sec * 1000;
  }

  function startOppPayout(sec) {
    if (sec <= 0) return;
    if (!oppVibeLive()) { ctrlIntensity = 0.8; syncPayoutCtrl(); }
    oppPayoutEnd = Math.max(oppPayoutEnd, Date.now()) + sec * 1000;
    resendCtrl();
  }

  // A payout was skipped. role = whose payout. A mine edge running alongside carries on;
  // ending it then stops the toy, as there's no payout left to go back to.
  function endPayout(role) {
    if (role === myRole) {
      if (myPayLeft() <= 0) return;
      myPayoutEnd = 0;
      if (!myEdging) haptics.pauseForfeitVibe();
    } else {
      oppPayoutEnd = 0;
    }
    updateBankUI();
  }

  // One or more of MY ships just sank: my whole bank pays out to me.
  function payOutMine(sunkIds) {
    const sec = payoutFor(myBank, sunkIds);
    myBank = 0;
    startMyPayout(sec);
    updateBankUI();
    return sec;
  }

  // I just sank one or more of THEIR ships: their bank pays out, I'm in control.
  function payOutTheirs(sunkIds) {
    const sec = payoutFor(oppBank, sunkIds);
    oppBank = 0;
    startOppPayout(sec);
    updateBankUI();
    return sec;
  }

  // Opponent adjusting my running payout / mine edge
  // (pattern/tempo arrive separately as the shared VIBE_MODE_SET / VIBE_TEMPO_SET)
  function applyPayoutCtrl(intensity) {
    if (myPayLeft() <= 0 && !myEdging) return;
    myPayoutIntensity = intensity;
    haptics.setForfeitIntensity(intensity);
    updateBankUI();
  }

  function sinkText() {
    return `You sunk ${SHIPS.filter(s => oppHp[s.id] === 0).length}/${SHIPS.length} · They sunk ${SHIPS.filter(s => shipHp[s.id] === 0).length}/${SHIPS.length}`;
  }

  function renderPuBar() {
    const bar = contentEl.querySelector('#bs-pu-bar');
    if (!bar) return;
    bar.innerHTML = POWERUPS_DEF.map(p => `
      <button class="bs-pu-btn${activePu === p.id ? ' bs-pu-active' : ''}" data-pu="${p.id}"
        ${myPu[p.id] === 0 ? 'disabled' : ''} title="${p.desc}${SALVO && p.id !== 'sonar' ? ' — uses 1 shot' : ''}">
        ${p.icon} ${p.name} <span class="bs-pu-count">${myPu[p.id]}</span>
        ${p.id === 'torpedo' ? `<span class="bs-pu-orient" id="bs-pu-orient">[${puOrient === 'h' ? '→' : '↓'}]</span>` : ''}
      </button>`).join('')
      + (activePu === 'torpedo' ? `<button class="bs-pu-btn" id="bs-pu-rotate">⟳ Rotate</button>` : '');

    bar.querySelector('#bs-pu-rotate')?.addEventListener('click', rotateTorpedo);

    bar.querySelectorAll('[data-pu]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.pu;
        if (myPu[id] === 0) return;
        activePu = activePu === id ? null : id;
        renderPuBar();
        refreshBattleGrid('opp');
        if (activePu) {
          setStatus(activePu === 'sonar'
            ? '📡 Sonar: click target area (free action)'
            : activePu === 'torpedo'
              ? `🚀 Torpedo [${puOrient === 'h' ? '→' : '↓'}]: click target (R to rotate)`
              : '💣 Depth Charge: click center target');
        } else {
          setStatus(isMyTurn ? myTurnStatus() : `⏳ ${nameFor(oppRole)}'s turn…`);
        }
      });
    });
  }

  function attachBattleEvents() {
    const oppGridEl = contentEl.querySelector('#bs-opp-grid');
    if (!oppGridEl) return;

    oppGridEl.addEventListener('click', (e) => {
      if (!canFire()) return;
      const cell = e.target.closest('[data-r]');
      if (!cell) return;
      const r = +cell.dataset.r, c = +cell.dataset.c;

      if (activePu) {
        handlePowerupFire(r, c);
      } else {
        if (oppShots[r][c] !== null) return;
        isMyTurn = false;   // one shot in flight at a time; the result hands the turn back
        oppShots[r][c] = 'pending';
        socket.send({ type: MSG.BS_SHOT, r, c });
        setStatus(`Fired at ${COLS[c]}${r + 1}…`);
        refreshBattleGrid('opp');
      }
    });

    oppGridEl.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (activePu === 'torpedo') rotateTorpedo();
    });
  }

  function rotateTorpedo() {
    puOrient = puOrient === 'h' ? 'v' : 'h';
    renderPuBar();
    setStatus(`🚀 Torpedo [${puOrient === 'h' ? '→' : '↓'}]: click target`);
  }

  function handlePowerupFire(r, c) {
    const pu = activePu;
    if (pu === 'sonar') {
      myPu.sonar = 0;
      activePu = null;
      isMyTurn = false;  // until the reply lands (sonar itself doesn't use the turn)
      socket.send({ type: MSG.BS_POWERUP_USE, puType: 'sonar', r, c, orient: 'h' });
      setStatus('📡 Sonar ping sent…');
      renderPuBar();
      return;
    }

    const cells = getPuCells(pu, r, c, puOrient);
    if (!cells.length) return;
    // Mark all cells pending
    let anyNew = false;
    cells.forEach(p => { if (oppShots[p.r][p.c] === null) { oppShots[p.r][p.c] = 'pending'; anyNew = true; } });
    if (!anyNew) return;

    myPu[pu] = 0;
    activePu = null;
    isMyTurn = false;
    socket.send({ type: MSG.BS_POWERUP_USE, puType: pu, r, c, orient: puOrient });
    setStatus(pu === 'torpedo' ? '🚀 Torpedoes away…' : '💣 Depth charge dropped…');
    renderPuBar();
    refreshBattleGrid('opp');
  }

  function refreshBattleGrid(which) {
    const el = contentEl.querySelector(which === 'opp' ? '#bs-opp-grid' : '#bs-my-grid');
    if (!el) return;
    el.innerHTML = buildGridHTML(which);
    updateSinkCount();
  }

  function setStatus(text) {
    statusSeq++;
    const el = contentEl.querySelector('#bs-status');
    if (el) el.textContent = text;
  }

  // Show "their turn" after a beat — unless something else has updated the status since
  // (e.g. they already fired and missed, making it my turn again).
  function deferTheirTurnStatus() {
    const seq = statusSeq;
    setTimeout(() => {
      if (seq === statusSeq && !isMyTurn && !gameOver) setStatus(`⏳ ${nameFor(oppRole)}'s turn…`);
    }, 1200);
  }

  function updateSinkCount() {
    const el = contentEl.querySelector('#bs-sinks');
    if (el) el.textContent = sinkText();
  }

  // ── RESULT PHASE ──────────────────────────────────────────────────────────
  function renderResult() {
    phase = 'result';
    gameOver = true;
    // The winner's in-game vibes end here. The loser's keep running until the winner's
    // control message lands (it tops the time up), so nothing gaps or races the stop.
    if (iWon) haptics.stopAll();
    renderRoulette();   // hides the in-game panel
    const oppName = nameFor(oppRole);

    if (iWon) {
      contentEl.innerHTML = `
        <div class="bs-result">
          <div class="bs-result-icon">🏆</div>
          <div class="bs-result-title">Victory!</div>
          <div class="bs-result-sub">You sank all of ${escHtml(oppName)}'s ships!</div>
          ${rResultHTML()}
          <div class="bs-vibe-ctrl-panel">
            <div class="bs-vibe-ctrl-title">Control ${escHtml(oppName)}'s Vibe</div>
            <div class="forfeit-slider-row" style="margin:14px 0 8px;">
              <span>Intensity</span>
              <input type="range" id="bs-intensity" min="0" max="100" value="80" style="flex:1;margin:0 12px;">
              <span id="bs-intensity-pct">80%</span>
            </div>
            <div class="bs-pattern-row">
              <span>Pattern:</span>
              ${patternControlsHTML()}
            </div>
          </div>
          <button id="bs-end-btn" style="margin-top:20px;background:var(--warn);color:#fff;">End Game → Lobby</button>
        </div>`;

      const slider   = contentEl.querySelector('#bs-intensity');
      const pctEl    = contentEl.querySelector('#bs-intensity-pct');
      bindPatternControls();

      socket.send({ type: MSG.BS_VIBE_CTRL, intensity: 0.8 });

      slider.addEventListener('input', () => {
        const level = slider.value / 100;
        if (pctEl) pctEl.textContent = `${slider.value}%`;
        socket.send({ type: MSG.BS_VIBE_CTRL, intensity: level });
      });

      onResultPanic = () => {
        slider.value = 0;
        if (pctEl) pctEl.textContent = '0%';
        socket.send({ type: MSG.BS_VIBE_CTRL, intensity: 0 });
      };

      contentEl.querySelector('#bs-end-btn').addEventListener('click', () => {
        socket.send({ type: MSG.BS_VIBE_CTRL, intensity: 0 });
        socket.send({ type: MSG.BS_END });
        goLobby();
      });

    } else {
      contentEl.innerHTML = `
        <div class="bs-result bs-result-defeat">
          <div class="bs-result-icon">💔</div>
          <div class="bs-result-title">Defeated</div>
          <div class="bs-result-sub">${escHtml(nameFor(oppRole))} sank all your ships!</div>
          ${rResultHTML()}
          <div class="bs-vibe-status">
            <div class="bs-vibe-status-icon">📳</div>
            <div id="bs-vibe-label">Waiting for ${escHtml(nameFor(oppRole))} to take control…</div>
          </div>
          <div class="bs-waiting-hint">Waiting for ${escHtml(nameFor(oppRole))} to end the game…</div>
        </div>`;
    }
  }

  function goLobby() {
    if (vibeInterval) { clearInterval(vibeInterval); vibeInterval = null; }
    haptics.stopAll();
    state.myFinal = null;
    state.oppFinal = null;
    state.seed = null;
    navigate(`#/session/${state.sessionId}`);
  }

  function startBattle() {
    // Host fires first. Both clients run this, so Salvo shot counts start in step.
    if (myRole === 'host') beginMyTurn(); else beginOppTurn();
    renderBattle();
  }

  // ── Socket handlers ───────────────────────────────────────────────────────
  const onBsReady = () => {
    oppReady = true;
    if (myReadySent) startBattle();
  };

  function shipName(id) { return SHIPS.find(s => s.id === id)?.name || id; }

  // Opponent fired a single shot at me
  const onBsShot = (ev) => {
    const { r, c } = ev.detail;
    if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || r >= G || c < 0 || c >= G) return;
    if (myDamage[r][c]) return; // already resolved — ignore a replayed/duplicate shot
    const sid = myGrid[r][c];

    // Mine: no damage, no bank deposit — their turn ends and the effect goes off on them
    if (sid === null && myMines[r][c]) {
      myDamage[r][c] = 'mine';
      socket.send({ type: MSG.BS_RESULT, r, c, hit: false, sunk: false, sunkId: null, mine: true, gameOver: false });
      afterOppVolley(false, true);
      if (phase === 'battle') {
        refreshBattleGrid('my');
        setStatus(myTurnStatus());
      }
      triggerMine('opp');
      return;
    }

    if (sid !== null) {
      myDamage[r][c] = 'hit';
      shipHp[sid]--;
      const sunk    = shipHp[sid] === 0;
      const allGone = SHIPS.every(s => shipHp[s.id] === 0);

      myBank += HIT_DEP;
      strokeEvent('opp', 'hit');
      strokeEvent('me', 'shipHit');
      let paid = 0;
      if (sunk) { paid = payOutMine([sid]); strokeEvent('opp', 'sink'); }
      else { depositPulse(0.6, 300); updateBankUI(); }

      socket.send({ type: MSG.BS_RESULT, r, c, hit: true, sunk, sunkId: sunk ? sid : null, gameOver: allGone });
      rShot('opp', { sunk: sunk ? 1 : 0, allGone });

      if (allGone) {
        iWon = false; gameOver = true;
        if (phase === 'battle') refreshBattleGrid('my');
        setTimeout(() => renderResult(), 600);
        return;
      }
      const keep = afterOppVolley(true, false);
      if (phase === 'battle') {
        refreshBattleGrid('my');
        refreshBattleGrid('opp');
        const what = sunk
          ? `💥 Your ${shipName(sid)} was sunk!${paid ? ` Paying out ${fmtSec(paid)}.` : ''}`
          : `💥 Hit on your ${shipName(sid)}!`;
        setStatus(keep ? `${what} ${oppKeepsFiring()}` : `${what} ${myTurnStatus()}`);
      }
      return;
    }

    myDamage[r][c] = 'miss';
    oppBank += MISS_DEP;
    updateBankUI();
    socket.send({ type: MSG.BS_RESULT, r, c, hit: false, sunk: false, sunkId: null, gameOver: false });

    const keep = afterOppVolley(false, false);
    if (phase === 'battle') {
      refreshBattleGrid('my');
      refreshBattleGrid('opp');
      setStatus(keep ? `🌊 They missed. ${oppKeepsFiring()}` : myTurnStatus());
    }
  };

  // Result of my single shot
  const onBsResult = (ev) => {
    const { r, c, hit, sunk, sunkId, mine, gameOver: allGone } = ev.detail;
    if (oppShots[r]?.[c] !== 'pending') return; // not a shot I'm waiting on

    if (mine) {
      oppShots[r][c] = 'mine';
      afterMyVolley(false, true);
      if (phase === 'battle') { refreshBattleGrid('opp'); setStatus('💥 Mine! Your turn is over.'); }
      triggerMine('me');
      deferTheirTurnStatus();
      return;
    }

    oppShots[r][c] = hit ? 'hit' : 'miss';
    let paid = 0;
    if (hit) {
      oppBank += HIT_DEP;
      strokeEvent('me', 'hit');
      strokeEvent('opp', 'shipHit');
      if (sunk && sunkId) { oppHp[sunkId] = 0; paid = payOutTheirs([sunkId]); strokeEvent('me', 'sink'); }
    } else {
      myBank += MISS_DEP;
      depositPulse(0.3, 150);
    }
    updateBankUI();
    rShot('me', { sunk: sunk && sunkId ? 1 : 0, allGone });

    if (allGone) {
      iWon = true; gameOver = true;
      if (phase === 'battle') refreshBattleGrid('opp');
      setTimeout(() => renderResult(), 600);
      return;
    }

    const keep = afterMyVolley(hit, false);
    if (phase !== 'battle') return;
    refreshBattleGrid('opp');
    const what = hit
      ? (sunk && sunkId
          ? `💥 Sank their ${shipName(sunkId)}!${paid ? ` ${fmtSec(paid)} payout — you're in control.` : ''}`
          : '💥 Hit!')
      : `🌊 Miss!${MISS_DEP ? ` +${fmtSec(MISS_DEP)} to your bank.` : ''}`;
    if (keep) setStatus(`${what} ${SALVO ? shotsWord(myShotsLeft) : 'Fire again!'}`);
    else { setStatus(SALVO && hit ? `${what} Out of shots.` : what); deferTheirTurnStatus(); }
  };

  // Power-up received: opponent fired a power-up at me
  const onBsPowerupUse = (ev) => {
    const { puType, r, c, orient: ori } = ev.detail;
    const cells = getPuCells(puType, r, c, ori);

    if (puType === 'sonar') {
      // Sonar: reply with ship/mine/clear data, no damage, no turn change
      const resultCells = cells.map(p => ({
        r: p.r, c: p.c,
        hasShip: myGrid[p.r][p.c] !== null,
        mine: myGrid[p.r][p.c] === null && myMines[p.r][p.c] && !myDamage[p.r][p.c],
      }));
      socket.send({ type: MSG.BS_POWERUP_RESULT, puType: 'sonar', cells: resultCells, gameOver: false });
      return;
    }

    // Attack power-ups: only cells not already shot count. The attacker only waits on
    // those (it marked them 'pending'), so both sides bank the same cells.
    let allGone = false;
    let anyHit = false;
    let mineHit = false;
    const sunkIds = [];
    const resultCells = [];
    cells.forEach(p => {
      if (myDamage[p.r][p.c]) {
        resultCells.push({ r: p.r, c: p.c, hit: false, sunk: false, sunkId: null });
        return;
      }
      const sid = myGrid[p.r][p.c];
      if (sid !== null) {
        myDamage[p.r][p.c] = 'hit';
        shipHp[sid]--;
        anyHit = true;
        myBank += HIT_DEP;
        const sunk = shipHp[sid] === 0;
        if (sunk) { sunkIds.push(sid); allGone = SHIPS.every(s => shipHp[s.id] === 0); }
        resultCells.push({ r: p.r, c: p.c, hit: true, sunk, sunkId: sunk ? sid : null });
      } else if (myMines[p.r][p.c]) {
        myDamage[p.r][p.c] = 'mine';
        mineHit = true;
        resultCells.push({ r: p.r, c: p.c, hit: false, sunk: false, sunkId: null, mine: true });
      } else {
        myDamage[p.r][p.c] = 'miss';
        oppBank += MISS_DEP;
        resultCells.push({ r: p.r, c: p.c, hit: false, sunk: false, sunkId: null });
      }
    });

    let paid = 0;
    if (anyHit) { strokeEvent('opp', 'hit'); strokeEvent('me', 'shipHit'); }
    if (sunkIds.length) { paid = payOutMine(sunkIds); strokeEvent('opp', 'sink'); }
    else if (anyHit) depositPulse(0.6, 300);
    updateBankUI();

    socket.send({ type: MSG.BS_POWERUP_RESULT, puType, cells: resultCells, gameOver: allGone });
    rShot('opp', { sunk: sunkIds.length, allGone });

    if (allGone) {
      iWon = false; gameOver = true;
      if (phase === 'battle') refreshBattleGrid('my');
      setTimeout(() => renderResult(), 600);
      return;
    }

    const keep = afterOppVolley(anyHit, mineHit);
    if (phase === 'battle') {
      refreshBattleGrid('my');
      refreshBattleGrid('opp');
      const what = sunkIds.length
        ? `💥 Lost: ${sunkIds.map(shipName).join(', ')}!${paid ? ` Paying out ${fmtSec(paid)}.` : ''}`
        : anyHit ? '💥 Their volley hit you!' : '🌊 Their volley missed.';
      setStatus(keep ? `${what} ${oppKeepsFiring()}` : `${what} ${myTurnStatus()}`);
    }
    if (mineHit) triggerMine('opp');
  };

  // Power-up result returned: result of my power-up firing
  const onBsPowerupResult = (ev) => {
    const { puType, cells, gameOver: allGone } = ev.detail;

    if (puType === 'sonar') {
      cells.forEach(p => {
        if (sonarMap[p.r]?.[p.c] === undefined) return;
        sonarMap[p.r][p.c] = p.hasShip ? 'ship' : p.mine ? 'mine' : 'clear';
      });
      // Sonar is a free action: turn stays with me
      isMyTurn = true;
      refreshBattleGrid('opp');
      setStatus(`📡 Sonar results shown — ${myTurnStatus().replace('🎯 ', '').toLowerCase()}`);
      return;
    }

    // Attack result — only cells I marked pending count. Cells that were already hit or
    // missed keep their old state (a re-covered hit used to be overwritten as a miss).
    let hitCount = 0;
    let missCount = 0;
    let mineHit = false;
    const sunkIds = [];
    cells.forEach(p => {
      if (oppShots[p.r]?.[p.c] !== 'pending') return;
      if (p.mine) { oppShots[p.r][p.c] = 'mine'; mineHit = true; return; }
      oppShots[p.r][p.c] = p.hit ? 'hit' : 'miss';
      if (p.hit) {
        hitCount++;
        oppBank += HIT_DEP;
        if (p.sunk && p.sunkId) { oppHp[p.sunkId] = 0; sunkIds.push(p.sunkId); }
      } else {
        missCount++;
        myBank += MISS_DEP;
      }
    });
    // Anything still pending (shouldn't happen) is cleared so the cell can be fired on again
    cells.forEach(p => { if (oppShots[p.r]?.[p.c] === 'pending') oppShots[p.r][p.c] = null; });

    let paid = 0;
    if (hitCount) { strokeEvent('me', 'hit'); strokeEvent('opp', 'shipHit'); }
    if (sunkIds.length) { paid = payOutTheirs(sunkIds); strokeEvent('me', 'sink'); }
    if (hitCount === 0 && missCount > 0) depositPulse(0.3, 150);
    updateBankUI();
    rShot('me', { sunk: sunkIds.length, allGone });

    if (allGone) {
      iWon = true; gameOver = true;
      if (phase === 'battle') refreshBattleGrid('opp');
      setTimeout(() => renderResult(), 600);
      return;
    }

    const keep = afterMyVolley(hitCount > 0, mineHit);
    if (phase === 'battle') {
      refreshBattleGrid('opp');
      const sunkNames = sunkIds.map(shipName);
      const what = hitCount
        ? `💥 ${hitCount} hit${hitCount > 1 ? 's' : ''}!${sunkNames.length ? ` Sank: ${sunkNames.join(', ')}!` : ''}${paid ? ` ${fmtSec(paid)} payout — you're in control.` : ''}`
        : missCount
          ? `🌊 All missed!${MISS_DEP ? ` +${fmtSec(missCount * MISS_DEP)} to your bank.` : ''}`
          : '';
      if (mineHit) setStatus(`${what} 💥 Mine! Your turn is over.`.trim());
      else if (keep) setStatus(`${what} ${SALVO ? shotsWord(myShotsLeft) : 'Fire again!'}`);
      else setStatus(what || '🌊 Nothing new hit.');
      if (!keep) deferTheirTurnStatus();
    }
    if (mineHit) triggerMine('me');
  };

  const onBsSkipPayout = (ev) => {
    const { target } = ev.detail;
    if (target === myRole || target === oppRole) endPayout(target);
  };

  // Opponent sank one of my ships and chose keep/swap
  const onBsRoulette = (ev) => {
    if (rPick?.chooser === 'opp') rApplyChoice(!!ev.detail.swap);
  };

  // Shooter finished the edge/forfeit their mine set off
  const onBsMineDone = () => {
    if (pause?.shooter === 'opp') resolvePause();
  };

  const onBsVibeCtrl = (ev) => {
    const { intensity } = ev.detail;
    // Mid-game: the opponent is steering a payout they earned by sinking my ship.
    if (!gameOver) { applyPayoutCtrl(intensity); return; }
    if (iWon) return;
    if (intensity === 0) {
      haptics.stopAll();
      const lbl = contentEl.querySelector('#bs-vibe-label');
      if (lbl) lbl.textContent = 'Vibe stopped';
      return;
    }
    // My current pattern plays (state.vibeModes — the winner changes it live). A stop
    // clears pattern mode, so re-arm it — but only then: re-arming restarts the pattern
    // from its first beat, which on every slider move would pin it there.
    if (!haptics.isWaveVibeMode()) haptics.setWaveVibeMode(true);
    haptics.setForfeitIntensity(intensity);
    // Winner's control lasts up to 10 min. Leftover hit-vibe seconds used to satisfy the
    // "already running" check, so control died as soon as those few seconds ran out.
    const left = haptics.getForfeitSeconds();
    if (left <= 0) haptics.startForfeitVibe(600);
    else if (left < 600) haptics.addForfeitSeconds(600 - left);
    resultLabelIntensity = intensity;
    refreshResultLabel();
  };

  let resultLabelIntensity = 0;
  function refreshResultLabel() {
    const lbl = contentEl.querySelector('#bs-vibe-label');
    if (lbl && resultLabelIntensity > 0) lbl.textContent = `${Math.round(resultLabelIntensity * 100)}% intensity · ${patternText(myRole)}`;
  }
  // Pattern/tempo changed (by the opponent's panel or the header bar): refresh my readouts
  const onVibeModesUpdated = () => { syncPatternControls(); updateBankUI(); refreshResultLabel(); };
  window.addEventListener('vibe-modes-updated', onVibeModesUpdated);

  const onBsEnd = () => { haptics.stopAll(); goLobby(); };

  let onResultPanic = null;
  // Hard Stop reaches both clients (MSG.VIBE_PANIC), so both drop any running payout.
  const onPanic = () => {
    if (onResultPanic) onResultPanic();
    myPayoutEnd = 0;
    oppPayoutEnd = 0;
    // Hard Stop also ends a mine edge/forfeit on both sides (both clients get the panic)
    myEdging = false;
    oppEdging = false;
    if (pause) { pause = null; renderMineBox(); refreshBattleGrid('opp'); }
    updateBankUI();
  };
  window.addEventListener('vibe-panic', onPanic);

  const onDisconnect = () => {
    if (document.getElementById('bs-reconn-overlay')) return;
    const overlay = document.createElement('div');
    overlay.id = 'bs-reconn-overlay';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.75);display:flex;align-items:center;justify-content:center;z-index:999;';
    overlay.innerHTML = '<div style="color:#fff;font-size:18px;text-align:center;line-height:1.6">⚡ Connection lost<br><span style="font-size:14px;opacity:0.65">Reconnecting…</span></div>';
    document.body.appendChild(overlay);
  };

  const onRejoined = () => {
    document.getElementById('bs-reconn-overlay')?.remove();
  };

  const onPeerReconnected = () => {
    document.getElementById('bs-reconn-overlay')?.remove();
    const toast = document.createElement('div');
    toast.style.cssText = 'position:fixed;top:20px;left:50%;transform:translateX(-50%);background:#2a7a4f;color:#fff;padding:8px 20px;border-radius:8px;z-index:999;font-size:14px;';
    toast.textContent = `${nameFor(oppRole)} reconnected`;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
  };

  const onPeerLeft = () => {
    haptics.stopAll();
    root.innerHTML = `
      <div class="card">
        <h2>A player left</h2>
        <div class="actions"><button id="bs-peer-home">Home</button></div>
      </div>`;
    root.querySelector('#bs-peer-home').addEventListener('click', () => { location.hash = '#/'; });
  };

  socket.addEventListener('disconnect',           onDisconnect);
  socket.addEventListener(MSG.JOINED,            onRejoined);
  socket.addEventListener(MSG.PEER_RECONNECTED,  onPeerReconnected);
  socket.addEventListener(MSG.BS_READY,          onBsReady);
  socket.addEventListener(MSG.BS_SHOT,           onBsShot);
  socket.addEventListener(MSG.BS_RESULT,         onBsResult);
  socket.addEventListener(MSG.BS_POWERUP_USE,    onBsPowerupUse);
  socket.addEventListener(MSG.BS_POWERUP_RESULT, onBsPowerupResult);
  socket.addEventListener(MSG.BS_VIBE_CTRL,      onBsVibeCtrl);
  socket.addEventListener(MSG.BS_END,            onBsEnd);
  socket.addEventListener(MSG.BS_MINE_DONE,      onBsMineDone);
  socket.addEventListener(MSG.BS_ROULETTE,       onBsRoulette);
  socket.addEventListener(MSG.BS_SKIP_PAYOUT,    onBsSkipPayout);
  socket.addEventListener(MSG.PEER_LEFT,         onPeerLeft);

  // ── Keyboard ──────────────────────────────────────────────────────────────
  const onKey = (e) => {
    if (e.key !== 'r' && e.key !== 'R') return;
    if (phase === 'placement') { toggleOrient(); return; }
    if (phase === 'battle' && activePu === 'torpedo') rotateTorpedo();
  };
  document.addEventListener('keydown', onKey);

  // ── Vibe button ───────────────────────────────────────────────────────────
  root.querySelector('#bs-vibe-btn').addEventListener('click', async () => {
    if (haptics.isConnected()) return;
    const btn = root.querySelector('#bs-vibe-btn');
    btn.textContent = 'Connecting…';
    btn.disabled = true;
    try {
      const dev = await haptics.connect();
      btn.textContent = dev ? `📳 ${dev.name}` : 'No device';
      btn.disabled = !!dev;
    } catch {
      btn.textContent = 'Connect Vibe';
      btn.disabled = false;
    }
  });

  root.querySelector('#bs-leave').addEventListener('click', goLobby);

  // ── Cleanup ───────────────────────────────────────────────────────────────
  window.addEventListener('hashchange', () => {
    if (vibeInterval) { clearInterval(vibeInterval); vibeInterval = null; }
    if (vibeModeBarInstance) { vibeModeBarInstance.destroy(); vibeModeBarInstance = null; }
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('vibe-panic', onPanic);
    window.removeEventListener('vibe-modes-updated', onVibeModesUpdated);
    socket.removeEventListener('disconnect',           onDisconnect);
    socket.removeEventListener(MSG.JOINED,            onRejoined);
    socket.removeEventListener(MSG.PEER_RECONNECTED,  onPeerReconnected);
    socket.removeEventListener(MSG.BS_READY,          onBsReady);
    socket.removeEventListener(MSG.BS_SHOT,           onBsShot);
    socket.removeEventListener(MSG.BS_RESULT,         onBsResult);
    socket.removeEventListener(MSG.BS_POWERUP_USE,    onBsPowerupUse);
    socket.removeEventListener(MSG.BS_POWERUP_RESULT, onBsPowerupResult);
    socket.removeEventListener(MSG.BS_VIBE_CTRL,      onBsVibeCtrl);
    socket.removeEventListener(MSG.BS_END,            onBsEnd);
    socket.removeEventListener(MSG.BS_MINE_DONE,      onBsMineDone);
    socket.removeEventListener(MSG.BS_ROULETTE,       onBsRoulette);
    socket.removeEventListener(MSG.BS_SKIP_PAYOUT,    onBsSkipPayout);
    socket.removeEventListener(MSG.PEER_LEFT,         onPeerLeft);
    document.getElementById('bs-reconn-overlay')?.remove();
    haptics.stopAll();
  }, { once: true });

  renderPlacement();
  renderRoulette();
}

function escHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
