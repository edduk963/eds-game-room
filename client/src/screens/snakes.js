import { socket } from '../net/socket.js';
import { state } from '../state.js';
import { navigate } from '../main.js';
import { MSG } from '../shared/messages.js';
import * as haptics from '../haptics.js';
import { initVibeModeBar } from '../vibeModeBar.js';
import {
  generateBoard, rollFor, buildForfeitDeck, buildPowerupDeck,
  tierFor, vibeSeconds as calcVibeSeconds, resolveForfeitText, claimMinutes, cardRoll, pickJointForfeit, tileGridPos,
  POWERUP_INFO, POWERUP_IDS, SELF_ONLY_POWERUP_IDS, warmStart, warmCardPositions, profileKey,
} from '../game/snakesGame.js';

let vibeModeBarInstance = null;

// ─────────────────────────────────────────────────────────────────────────────
// entry
// ─────────────────────────────────────────────────────────────────────────────
export function renderSnakes(root) {
  if (state.snlMode === 'watched' && state.role === 'guest') {
    renderController(root);
  } else {
    renderClimber(root);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// CONTROLLER (Watched mode – guest)
// ─────────────────────────────────────────────────────────────────────────────
function renderController(root) {
  const board = generateBoard(state.seed, {
    boardSize: state.snlBoardSize, density: state.snlDensity, coopBetray: false, aiList: !!(state.snlAiList || state.snlVipersList),
  });
  const forfeitDeck = buildForfeitDeck(state.seed, state.snlForfeitCards, state.snlForfeitLines, { master: !!state.snlAiList, vipers: !!state.snlVipersList, tier3Pct: state.snlTier3Pct });
  let forfeitIdx = 0;
  const positions = { host: 1 };

  root.innerHTML = `<div class="snl-root">
    <div class="snl-header">
      <span class="snl-title">🐍 Vipers &amp; Vines — Controller</span>
      <button class="ghost snl-leave" id="snl-leave">Leave</button>
    </div>
    <div class="snl-ctrl-body">
      <div id="snl-board-wrap"></div>
      <div class="snl-ctrl-panel">
        <div class="snl-ctrl-section">
          <div class="snl-ctrl-label">Ambient intensity</div>
          <input type="range" id="snl-amb" min="0" max="100" value="0" class="snl-slider">
          <span id="snl-amb-pct">0%</span>
        </div>
        <div class="snl-ctrl-section" id="snl-vibe-sec" style="display:none">
          <div class="snl-ctrl-label">Snake vibe — drive it!</div>
          <input type="range" id="snl-vibe-slider" min="0" max="100" value="50" class="snl-slider">
          <span id="snl-vibe-pct">50%</span>
          <div class="snl-ctrl-timer" id="snl-ctrl-timer">—</div>
          <div class="snl-ctrl-timer-bar"><div class="snl-ctrl-timer-fill" id="snl-ctrl-timer-fill"></div></div>
        </div>
        <div id="snl-ctrl-forfeit"></div>
        <div class="snl-status" id="snl-status">Watching the climb…</div>
        <div id="snl-ctrl-disconnect"></div>
        <div class="snl-forfeit-log" id="snl-forfeit-log">
          <div class="snl-forfeit-log-title">Forfeit Log</div>
          <div class="snl-forfeit-log-list" id="snl-forfeit-log-list"></div>
        </div>
      </div>
    </div>
  </div>`;

  injectStyles();
  vibeModeBarInstance = initVibeModeBar(root.querySelector('.snl-header'), { prepend: false });
  const bw = root.querySelector('#snl-board-wrap');
  renderBoard(bw, board, positions, state.snlVibeScale);

  const ambSlider   = root.querySelector('#snl-amb');
  const ambPct      = root.querySelector('#snl-amb-pct');
  const vibeSec     = root.querySelector('#snl-vibe-sec');
  const vibeSlider  = root.querySelector('#snl-vibe-slider');
  const vibePct     = root.querySelector('#snl-vibe-pct');
  const vibeTimer   = root.querySelector('#snl-ctrl-timer');
  const vibeFill    = root.querySelector('#snl-ctrl-timer-fill');
  const ctrlForfeit = root.querySelector('#snl-ctrl-forfeit');
  const statusEl    = root.querySelector('#snl-status');
  const logListEl   = root.querySelector('#snl-forfeit-log-list');

  ambSlider.addEventListener('input', () => {
    ambPct.textContent = `${ambSlider.value}%`;
    socket.send({ type: MSG.SNL_VIBE_CTRL, intensity: ambSlider.value / 100, target: 'host' });
  });
  vibeSlider.addEventListener('input', () => {
    vibePct.textContent = `${vibeSlider.value}%`;
    socket.send({ type: MSG.SNL_VIBE_CTRL, intensity: vibeSlider.value / 100, target: 'host' });
  });

  let timerInt = null;
  function startCtrlTimer(secs) {
    vibeSec.style.display = 'block';
    let rem = secs;
    const total = secs;
    vibeTimer.textContent = `${rem}s`;
    vibeFill.style.width = '100%';
    clearInterval(timerInt);
    timerInt = setInterval(() => {
      rem = Math.max(0, rem - 1);
      vibeTimer.textContent = rem > 0 ? `${rem}s` : '—';
      vibeFill.style.width = `${(rem / total) * 100}%`;
      if (rem <= 0) { clearInterval(timerInt); vibeSec.style.display = 'none'; }
    }, 1000);
  }

  const forfeitLog = [];
  function logForfeit(r, tier, category, text) {
    forfeitLog.unshift({ r, tier, category, text });
    paintForfeitLog();
  }
  function paintForfeitLog() {
    if (!logListEl) return;
    logListEl.innerHTML = forfeitLog.length
      ? forfeitLog.map(f => `<div class="snl-log-entry">
          <div class="snl-log-head"><span class="snl-log-name">${name(f.r)}</span><span class="snl-log-tier">T${f.tier}</span></div>
          <div class="snl-log-text">${f.text}</div>
        </div>`).join('')
      : '<div class="snl-log-empty">No forfeits yet</div>';
  }
  function name(r) { return r === 'host' ? state.hostName : r === 'guest' ? state.guestName : (state.guest2Name || 'P3'); }
  paintForfeitLog();

  const onMoveDone = ev => {
    const { tile } = ev.detail;
    if (tile) { positions.host = tile; renderBoard(bw, board, positions, state.snlVibeScale); }
  };

  const onForfeitDraw = ev => {
    const { cardIndex, secs } = ev.detail;
    if (typeof cardIndex !== 'number') return;
    forfeitIdx = Math.max(forfeitIdx, cardIndex + 1);
    const card = forfeitDeck[cardIndex];
    if (!card) return;
    if (secs > 0) startCtrlTimer(secs);
    const text = escapeHtml(resolveForfeitText(card, state.seed, cardIndex));
    logForfeit('host', card.tier, card.category, text);
    statusEl.textContent = 'Snake forfeit!';
    // The climber takes the forfeit themselves and acknowledges on their own screen —
    // this is just a read-only mirror for the Controller, so dismissing it is purely local.
    ctrlForfeit.innerHTML = `<div class="snl-forfeit-card">
      <div class="snl-forfeit-tier">Tier ${card.tier} — ${card.category}</div>
      <div class="snl-forfeit-text">${text}</div>
      <button id="snl-ctrl-ack" class="snl-btn-secondary">Got it</button>
    </div>`;
    ctrlForfeit.querySelector('#snl-ctrl-ack').addEventListener('click', () => {
      ctrlForfeit.innerHTML = '';
    });
  };

  let ctrlSkipTimeout = null;
  const onVibeStart = ev => {
    const secs = ev.detail.secs || 10;
    startCtrlTimer(secs);
    vibeSlider.value = 50; vibePct.textContent = '50%';
    socket.send({ type: MSG.SNL_VIBE_CTRL, intensity: 0.5, target: 'host' });
    statusEl.textContent = 'Snake vibe — you\'re driving!';
    // send stop after secs
    clearTimeout(ctrlSkipTimeout);
    ctrlSkipTimeout = setTimeout(() => {
      clearInterval(timerInt);
      vibeSec.style.display = 'none';
      socket.send({ type: MSG.SNL_VIBE_STOP });
    }, (secs + 1) * 1000);
  };

  const onVibeStop = () => { clearInterval(timerInt); vibeSec.style.display = 'none'; };

  // Hard stop: zero the ambient slider so the UI matches the stopped toy, and so the next
  // nudge starts from 0 instead of jumping straight back to wherever it was left.
  const onCtrlPanic = () => {
    ambSlider.value = 0; ambPct.textContent = '0%';
    clearInterval(timerInt); clearTimeout(ctrlSkipTimeout);
    vibeSec.style.display = 'none';
    statusEl.textContent = 'Hard stop — all vibes stopped.';
  };
  window.addEventListener('vibe-panic', onCtrlPanic);

  // The climber and controller are the only two connections in Watched mode — either one
  // leaving means the session can't continue, so offer a way back to the lobby to restart
  // instead of leaving the controller staring at a board that will never move again.
  const onPeerLeft = () => {
    statusEl.textContent = 'The climber disconnected.';
    const wrap = root.querySelector('#snl-ctrl-disconnect');
    if (!wrap) return;
    wrap.innerHTML = `
      <div class="snl-disconnect-row">
        <span>Climber disconnected.</span>
        <button id="snl-ctrl-return-lobby" class="ghost">Return to Lobby</button>
      </div>`;
    wrap.querySelector('#snl-ctrl-return-lobby').addEventListener('click', () => {
      state.seed = null;
      navigate(`#/session/${state.sessionId}`);
    });
  };

  socket.addEventListener(MSG.SNL_MOVE_DONE,    onMoveDone);
  socket.addEventListener(MSG.SNL_FORFEIT_DRAW, onForfeitDraw);
  socket.addEventListener(MSG.SNL_VIBE_START,   onVibeStart);
  socket.addEventListener(MSG.SNL_VIBE_STOP,    onVibeStop);
  socket.addEventListener('peer_left',          onPeerLeft);

  root.querySelector('#snl-leave').addEventListener('click', () => navigate('#/'));
  window.addEventListener('hashchange', () => {
    clearInterval(timerInt);
    clearTimeout(ctrlSkipTimeout);
    window.removeEventListener('vibe-panic', onCtrlPanic);
    bw.__snlResizeObs?.disconnect();
    socket.removeEventListener(MSG.SNL_MOVE_DONE,    onMoveDone);
    socket.removeEventListener(MSG.SNL_FORFEIT_DRAW, onForfeitDraw);
    socket.removeEventListener(MSG.SNL_VIBE_START,   onVibeStart);
    socket.removeEventListener(MSG.SNL_VIBE_STOP,    onVibeStop);
    socket.removeEventListener('peer_left',          onPeerLeft);
    if (vibeModeBarInstance) { vibeModeBarInstance.destroy(); vibeModeBarInstance = null; }
  }, { once: true });
}

// ─────────────────────────────────────────────────────────────────────────────
// CLIMBER (all other roles / modes)
// ─────────────────────────────────────────────────────────────────────────────
function renderClimber(root) {
  const { seed, snlMode, snlBoardSize, snlDensity, snlVibeScale,
          snlFinalRule, snlWinCondition, snlPowerups, snlCoopBetray,
          snlForfeitCards, snlForfeitLines, snlAmbient, snlTapOut,
          playerCount, role, forfeitDuration } = state;

  const board = generateBoard(seed, { boardSize: snlBoardSize, density: snlDensity, coopBetray: snlCoopBetray, aiList: !!(state.snlAiList || state.snlVipersList) });
  const { n, snakes, ladders, forfeitTiles, pickupTiles, forkTiles } = board;

  const isSolo    = snlMode === 'solo';
  const isWatched = snlMode === 'watched';

  const forfeitDeck = buildForfeitDeck(seed, snlForfeitCards, snlForfeitLines, { master: !!state.snlAiList, vipers: !!state.snlVipersList, tier3Pct: state.snlTier3Pct });
  const powerupDeck = buildPowerupDeck(seed, isSolo || isWatched);

  // In Watched mode only the host (climber) ever runs this view — the guest is a
  // controller, not a co-player, so they must never enter turn rotation or get a token.
  // Treating them as a second role here previously stalled the climber every other turn
  // waiting for a "guest" roll that would never come.
  const roles = (isSolo || isWatched) ? ['host']
    : playerCount === 3 ? ['host', 'guest', 'guest2']
    : ['host', 'guest'];

  const pos       = {};  // positions by role
  const hands     = {};  // powerup hands by role
  const pickCount = {};  // pickup counter per role
  const greased   = {};  // greased rung flag
  const hijackFor = {};  // who hijacked whom
  roles.forEach(r => { pos[r] = 1; hands[r] = []; pickCount[r] = 0; greased[r] = false; hijackFor[r] = null; });

  let turnIndex    = 0;      // server's turnIndex (for rollFor)
  let activeIdx    = 0;      // index into `roles`
  let forfeitIdx   = 0;
  let powerupIdx   = 0;
  let deflect      = false;
  let mirrorNext   = false;
  let mirrorVibeActive = false; // driver-side: true while I'm also feeling the vibe I'm driving
  let loadedDie    = null;
  let extraRoll    = false;  // double move
  let skipTurns    = 0;      // Surrender cards: my upcoming turns to pass automatically
  let strokeUntil  = null;   // 'snake' | 'ladder' — a "stroke until your next…" card is running
  let strokeDoneUntil = 0;   // briefly show "stop stroking" once it's satisfied
  const claims     = [];     // claimable vibe cards not yet cashed in: { id, victim, secs }
  const mirrorHolders = new Set(); // roles holding "mirror the next forfeit" (same on every client)
  let forcedDeckPos = null;  // test menu: my next landing draws this deck card
  let forcedLanding = null;  // test menu: my next roll lands on a 'snake' | 'ladder'
  let forcedAnyForfeit = false; // test menu: wherever my next roll lands, it's a forfeit (normal draw)
  let hijackSeq = 0;         // counts Hijacks played (same order on every client → same ids)
  let doubleMoveArmed = false; // the extra roll granted by Double Move is the next roll
  let gameOver     = false;
  let mercyTokens  = 0;
  let finaleWinner = null; // set on losers once someone reaches the summit
  const FORK_MUTUAL_BETRAY_VIBE_SECS = 180;

  // The Finale vibe (loser gets buzzed when the winner reaches the summit) has no
  // displayed countdown — players stop it themselves. This is just a runaway guard.
  const FINALE_VIBE_SAFETY_CAP_SECS = 3600;
  // ── Endurance ── a normal race to the summit (reaching it still wins → Finale), plus an
  // "I came" button for each player. If EVERY player has come before anyone reaches the
  // summit, the game ends there and they all take one joint forfeit (same on all clients).
  const isEndurance = snlWinCondition === 'endurance' && !isSolo && !isWatched;
  const cameRoles = new Set();
  // ── Redraw votes ── AI-list cards (when the AI list is on) and the Endurance joint forfeit
  // get a Redraw button; once EVERY player still in the game has voted for the same key,
  // each client discards it and a new one is drawn. Keys: `card:<drawIdx>` / `joint:<n>`.
  // A mirror (Mirror powerup or "mirror the next forfeit" card) carries over to the new card.
  const cardRedrawOn  = !!(state.snlAiList || state.snlVipersList) && !isSolo && !isWatched;
  const jointRedrawOn = isEndurance;
  const mirroredBy = new Map();       // drawIdx → mirror-card holders that card used up
  const redrawVotes = new Map();      // key → Set of roles that voted
  const redrawDone = new Set();       // keys already resolved (ignore late votes)
  const redrawHandlers = new Map();   // key → callback run once the vote passes
  const discardedPos = new Set();     // deck positions voted out — never drawn again
  const drawnPos     = new Set();     // deck positions already drawn this cycle — each card comes up once
  let jointAttempt = 0;
  const jointDiscarded = [];

  function activeRole()   { return roles[activeIdx % roles.length]; }
  function isMyTurn()     { return activeRole() === role; }
  function oppOf(r)       { return roles.find(rr => rr !== r) || 'guest'; }
  // 2P-only mechanics (Deflect, Mirror-assign, snake-vibe driver) need exactly one "other"
  // player automatically — oppOf can't do that with two candidates in a 3P game, so pick
  // whichever other player is currently trailing. Deterministic and identical on every
  // client since it only reads already-synced positions.
  function autoTarget(r) {
    if (roles.length <= 2) return oppOf(r);
    const others = roles.filter(rr => rr !== r);
    return others.reduce((a, b) => (pos[a] <= pos[b] ? a : b));
  }
  function name(r)        { return r === 'host' ? state.hostName : r === 'guest' ? state.guestName : (state.guest2Name || 'P3'); }

  root.innerHTML = `<div class="snl-root">
    <div class="snl-header">
      <span class="snl-title">🐍 Vipers &amp; Vines</span>
      <span class="snl-turn-ind" id="snl-turn-ind"></span>
      <button class="ghost snl-leave" id="snl-leave">Leave</button>
    </div>
    <div id="snl-vibe-banner" class="snl-vibe-banner" style="display:none">
      <div class="snl-vibe-banner-label" id="snl-vibe-banner-label"></div>
      <div class="snl-vibe-banner-time" id="snl-vibe-banner-time">0s</div>
      <div class="snl-vibe-banner-bar"><div class="snl-vibe-banner-fill" id="snl-vibe-banner-fill"></div></div>
      <button id="snl-vibe-skip" class="snl-vibe-skip-btn">Skip ⏭</button>
    </div>
    <div class="snl-body">
      <div id="snl-board-wrap"></div>
      <div class="snl-sidebar">
        <div id="snl-hand" class="snl-hand-wrap"></div>
        <div id="snl-claims" class="snl-hand-wrap"></div>
        ${snlPowerups ? '<div id="snl-active-pu" class="snl-active-pu" style="display:none"></div>' : ''}
        <div class="snl-roll-area">
          <div id="snl-die" class="snl-die">🎲</div>
          <button id="snl-roll-btn" class="snl-btn-primary" disabled>Roll</button>
        </div>
        <div id="snl-status" class="snl-status">—</div>
        <div id="snl-disconnect-wrap"></div>
        <div id="snl-vibe-row" class="snl-vibe-row" style="display:none">
          <label>Intensity <span id="snl-vibe-pct">50%</span></label>
          <input type="range" id="snl-vibe-slider" min="0" max="100" value="50" class="snl-slider">
          <div id="snl-vibe-timer" class="snl-vibe-timer">—</div>
        </div>
        ${isSolo && snlTapOut ? '<button id="snl-tapout" class="snl-btn-danger" style="margin-top:8px">Tap Out</button>' : ''}
        ${isEndurance ? '<button id="snl-came" class="snl-btn-danger" style="margin-top:8px">💦 I came</button>' : ''}
        ${isSolo && snlAmbient ? '<div class="snl-amb-row"><label>Ambient <span id="snl-amb-pct">0%</span></label><input type="range" id="snl-amb-slider" min="0" max="100" value="0" class="snl-slider"></div>' : ''}
        ${snlPowerups ? `<div class="snl-forfeit-log" id="snl-powerup-log">
          <div class="snl-forfeit-log-title">Powerup Log</div>
          <div class="snl-forfeit-log-list" id="snl-powerup-log-list"></div>
        </div>` : ''}
        <div class="snl-forfeit-log" id="snl-forfeit-log">
          <div class="snl-forfeit-log-title">Forfeit Log</div>
          <div class="snl-forfeit-log-list" id="snl-forfeit-log-list"></div>
        </div>
      </div>
    </div>
    <div id="snl-modal" class="snl-modal" style="display:none"></div>
  </div>`;

  injectStyles();
  vibeModeBarInstance = initVibeModeBar(root.querySelector('.snl-header'), { prepend: false });
  const bw          = root.querySelector('#snl-board-wrap');
  const rollBtn     = root.querySelector('#snl-roll-btn');
  const dieEl       = root.querySelector('#snl-die');
  const statusEl    = root.querySelector('#snl-status');
  const vibeRow     = root.querySelector('#snl-vibe-row');
  const vibeSlider  = root.querySelector('#snl-vibe-slider');
  const vibePctEl   = root.querySelector('#snl-vibe-pct');
  const vibeTimerEl = root.querySelector('#snl-vibe-timer');
  const turnIndEl   = root.querySelector('#snl-turn-ind');
  const modalEl     = root.querySelector('#snl-modal');
  const handEl      = root.querySelector('#snl-hand');
  const bannerEl    = root.querySelector('#snl-vibe-banner');
  const bannerLbl   = root.querySelector('#snl-vibe-banner-label');
  const bannerTime  = root.querySelector('#snl-vibe-banner-time');
  const bannerFill  = root.querySelector('#snl-vibe-banner-fill');
  const bannerSkip  = root.querySelector('#snl-vibe-skip');
  const logListEl   = root.querySelector('#snl-forfeit-log-list');
  const activePuEl  = root.querySelector('#snl-active-pu');
  const puLogListEl = root.querySelector('#snl-powerup-log-list');

  let vibeInt = null;
  let bannerInt = null;
  let vibeOnExpire = null;   // set by startSliderCountdown; skip fast-forwards to this
  let vibeSkipHandler = null; // set by waits that don't go through the slider countdown
  let drivePattern = 'wave';  // pattern field my slider's CTRLs carry for the current drive
  let vibeDriveTargets = null; // roles whose vibe MY slider currently drives (null = the
                               // lone active victim, for the snake-driver default)
  let forkFallbackTimer = null; // auto-resolves a fork-reveal wait if the partner vanishes

  // ── vibe window ── A driver's SNL_VIBE_CTRL only counts while a vibe is actually
  // running on this client. Without this check, a slider drag sent just as the timer ran
  // out could arrive after the stop and restart the vibe for the full safety cap, with no
  // banner or countdown (the "timer ended but it kept going" bug). Every stop path closes
  // the window; the expiry is a backstop. Infinity = untimed (Finale, Watched mode).
  let vibeWindowUntil = 0;
  let vibeEndsAt = 0; // when the timed vibe itself should end (window adds slack for lag)
  let persistentWindow = false; // untimed control (Finale/Watched) that outlives ordinary stops
  let victimFallbackTimer = null;
  function openVibeWindow(secs) {
    if (secs == null) persistentWindow = true;
    vibeWindowUntil = secs == null ? Infinity : performance.now() + (secs + 6) * 1000;
    vibeEndsAt = secs == null ? Infinity : performance.now() + secs * 1000;
  }
  // A plain close falls back to the untimed window if one is active, so the Finale
  // winner's Stop/Start and the Watched controller's ambient slider keep working.
  // force=true shuts it completely (the loser's own "Stop My Vibe").
  function closeVibeWindow(force = false) {
    clearTimeout(victimFallbackTimer);
    if (force) persistentWindow = false;
    vibeWindowUntil = persistentWindow ? Infinity : 0;
    vibeEndsAt = persistentWindow ? Infinity : 0;
  }
  const vibeWindowOpen = () => performance.now() < vibeWindowUntil;
  // Stops for a specific player (ladder/fork/Finale drivers address each victim) are
  // relayed to everyone — only the addressed player may act on them. Untargeted stops
  // (snake driver, faller's skip, Watched controller) are for everyone involved.
  const stopIsForMe = ev => !ev?.detail?.target || ev.detail.target === role;

  // Stop my device and clear every vibe UI element, whatever flow started it.
  function hardLocalVibeStop(force = false) {
    closeVibeWindow(force);
    haptics.stopAll();
    haptics.setWaveVibeMode(false); // don't leak wave patterns into the next/results vibe
    mirrorVibeActive = false;
    vibeDriveTargets = null;
    drivePattern = 'wave';
    clearInterval(vibeInt);
    vibeRow.style.display = 'none';
    stopVibeBanner();
  }
  const departedRoles = new Set(); // roles whose socket has disconnected mid-game

  // ── prominent vibe countdown, shown to whoever is being vibed or is driving ──
  function startVibeBanner(secs, label) {
    bannerLbl.textContent = label;
    bannerEl.style.display = 'flex';
    const endAt = performance.now() + secs * 1000;
    let rem = secs;
    const total = secs;
    bannerTime.textContent = `${rem}s`;
    bannerFill.style.width = '100%';
    clearInterval(bannerInt);
    bannerInt = setInterval(() => {
      rem = Math.max(0, Math.ceil((endAt - performance.now()) / 1000));
      bannerTime.textContent = rem > 0 ? `${rem}s` : '0s';
      bannerFill.style.width = `${(rem / total) * 100}%`;
      if (rem <= 0) { clearInterval(bannerInt); bannerEl.style.display = 'none'; }
    }, 1000);
  }
  function stopVibeBanner() {
    clearInterval(bannerInt);
    bannerEl.style.display = 'none';
  }

  // ── skip button on the vibe banner — fast-forwards whichever wait is currently
  // active, covering both the recipient's wait (vibeSkipHandler) and the driver's
  // slider countdown (vibeOnExpire), so testing doesn't require riding out real timers.
  function skipCurrentVibe() {
    if (vibeSkipHandler) { const fn = vibeSkipHandler; vibeSkipHandler = null; fn(); return; }
    if (vibeOnExpire) {
      clearInterval(vibeInt);
      vibeRow.style.display = 'none';
      const fn = vibeOnExpire; vibeOnExpire = null;
      fn();
    }
  }
  bannerSkip.addEventListener('click', skipCurrentVibe);

  // ── persistent forfeit log, visible to every player at the table ──
  const forfeitLog = [];
  function logForfeit(r, tier, category, text) {
    forfeitLog.unshift({ r, tier, category, text });
    paintForfeitLog();
  }
  function paintForfeitLog() {
    if (!logListEl) return;
    logListEl.innerHTML = forfeitLog.length
      ? forfeitLog.map(f => `<div class="snl-log-entry">
          <div class="snl-log-head"><span class="snl-log-name">${name(f.r)}</span><span class="snl-log-tier">T${f.tier}</span></div>
          <div class="snl-log-text">${f.text}</div>
        </div>`).join('')
      : '<div class="snl-log-empty">No forfeits yet</div>';
  }

  // ── win-screen recap of what everyone ELSE had to take during the match ──
  function buildForfeitRecap() {
    const others = forfeitLog.filter(f => f.r !== role);
    if (!others.length) return '';
    return `<div class="snl-finale-recap">
      <div class="snl-finale-recap-title">Forfeits they racked up (${others.length})</div>
      <div class="snl-finale-recap-list">${others.map(f => `<div class="snl-log-entry">
        <div class="snl-log-head"><span class="snl-log-name">${name(f.r)}</span><span class="snl-log-tier">T${f.tier}</span></div>
        <div class="snl-log-text">${f.text}</div>
      </div>`).join('')}</div>
    </div>`;
  }

  // ── powerup log ── every play (self or opponent's) lands here for everyone, so
  // nobody has to wonder what just got played against/around them.
  const powerupLog = [];
  function logPowerupPlay(byRole, id, targetRole) {
    if (!puLogListEl) return;
    const label = POWERUP_INFO[id]?.label || id;
    const targetsOther = ['greased_rung', 'swap', 'hijack'].includes(id);
    const t = targetsOther ? (targetRole || roles.find(rr => rr !== byRole) || byRole) : null;
    // Swap and Antivenom take effect the moment they're logged; the rest show "armed"
    // until markPuDone() is called where their effect actually happens.
    powerupLog.unshift({ r: byRole, id, text: t ? `${label} → ${name(t)}` : label, done: ['swap', 'antivenom'].includes(id) });
    paintPowerupLog();
  }
  // Marks the oldest still-armed `puId` played by `byRole` as done, here and (when
  // `share`) on every other client — so the log shows the same ticks for everyone.
  function markPuDone(byRole, puId, share = false) {
    for (let i = powerupLog.length - 1; i >= 0; i--) {
      const e = powerupLog[i];
      if (e.r === byRole && e.id === puId && !e.done) { e.done = true; break; }
    }
    paintPowerupLog();
    if (share) socket.send({ type: MSG.SNL_PU_DONE, byRole, puId });
  }
  function paintPowerupLog() {
    if (!puLogListEl) return;
    puLogListEl.innerHTML = powerupLog.length
      ? powerupLog.map(p => `<div class="snl-log-entry">
          <div class="snl-log-head"><span class="snl-log-name">${name(p.r)}</span></div>
          <div class="snl-log-text">${p.text} ${p.done
            ? '<span style="color:#16a34a;font-weight:700">✓ done</span>'
            : '<span style="color:#9ca3af">⏳ armed</span>'}</div>
        </div>`).join('')
      : '<div class="snl-log-empty">No powerups played yet</div>';
  }

  // ── active powerup effects ── shows what's currently armed for ME: lingering
  // powerups (deflect/mirror/loaded die/double move) are only ever tracked on the
  // arming player's own client, and greased/hijack are tracked on every client for
  // whoever they target — either way this always reflects MY OWN current state.
  function paintActivePowerups() {
    if (!activePuEl) return;
    const badges = [];
    if (deflect) badges.push('🪞 Deflect armed');
    if (mirrorNext) badges.push('🪩 Mirror armed');
    if (loadedDie !== null) badges.push(`🎲 Loaded Die: ${loadedDie}`);
    if (extraRoll) badges.push('⏩ Double Move pending');
    if (mirrorHolders.has(role)) badges.push('🪞 You mirror the next forfeit someone else takes');
    if (strokeUntil) badges.push(`✋ Stroke until your next ${strokeUntil}`);
    if (!strokeUntil && performance.now() < strokeDoneUntil) badges.push('✅ You can stop stroking');
    if (skipTurns) badges.push(`🏳 Skipping next ${skipTurns > 1 ? `${skipTurns} turns` : 'turn'}`);
    if (greased[role]) badges.push('🪤 Your next ladder is greased');
    activePuEl.style.display = badges.length ? 'flex' : 'none';
    activePuEl.innerHTML = badges.map(b => `<span class="snl-pu-badge">${b}</span>`).join('');
  }

  // ── solo ambient ──
  if (isSolo && snlAmbient) {
    const sl = root.querySelector('#snl-amb-slider');
    const pc = root.querySelector('#snl-amb-pct');
    sl?.addEventListener('input', () => { pc.textContent = `${sl.value}%`; haptics.pulse(sl.value / 100, 500); });
  }
  if (isEndurance) {
    root.querySelector('#snl-came')?.addEventListener('click', ev => {
      if (gameOver || cameRoles.has(role)) return;
      if (!window.confirm('Confirm you came? Everyone will see it.')) return;
      ev.currentTarget.disabled = true;
      ev.currentTarget.textContent = '💦 Came';
      socket.send({ type: MSG.SNL_ENDURANCE_OUT, role });
      setStatus('💦 You came — keep climbing.');
      markCame(role);
    });
  }
  if (isSolo && snlTapOut) {
    root.querySelector('#snl-tapout')?.addEventListener('click', () => {
      haptics.stopAll();
      showModal(`<div class="snl-forfeit-card"><div class="snl-forfeit-tier">Tapped Out</div><div class="snl-forfeit-text">You gave in.</div><button id="snl-back" class="snl-btn-primary">Back to Lobby</button></div>`);
      modalEl.querySelector('#snl-back')?.addEventListener('click', () => navigate('#/'));
    });
  }

  function setStatus(m) { statusEl.textContent = m; }
  function showModal(h)  { modalEl.innerHTML = h; modalEl.style.display = 'flex'; }
  // Lets the remaining player(s) restart instead of being stuck forever once someone leaves —
  // the session/socket stay alive, so returning to the lobby lets the host start a fresh game.
  function renderDisconnectBanner() {
    const wrap = root.querySelector('#snl-disconnect-wrap');
    if (!wrap) return;
    if (departedRoles.size === 0 || gameOver) { wrap.innerHTML = ''; return; }
    const names = [...departedRoles].map(r => name(r)).join(', ');
    wrap.innerHTML = `
      <div class="snl-disconnect-row">
        <span>${escapeHtml(names)} disconnected.</span>
        <button id="snl-return-lobby-btn" class="ghost">Return to Lobby</button>
      </div>`;
    wrap.querySelector('#snl-return-lobby-btn').addEventListener('click', () => {
      haptics.stopAll();
      state.seed = null;
      navigate(`#/session/${state.sessionId}`);
    });
  }
  function hideModal()   { modalEl.innerHTML = ''; modalEl.style.display = 'none'; }
  function repaintBoard(){ renderBoard(bw, board, pos, snlVibeScale); }

  function paintHand() {
    const h = hands[role] || [];
    handEl.innerHTML = h.length
      ? h.map((id, i) => `<button class="snl-powerup-btn" data-i="${i}" title="${POWERUP_INFO[id]?.desc||''}">${POWERUP_INFO[id]?.label||id}</button>`).join('')
      : '<div class="snl-hand-empty">No powerups</div>';
    handEl.querySelectorAll('.snl-powerup-btn').forEach(b => {
      b.addEventListener('click', () => {
        if (h[+b.dataset.i] === 'antivenom') { setStatus('Antivenom works by itself — it blocks the next snake you land on.'); return; }
        if (isMyTurn()) playPowerup(+b.dataset.i);
      });
    });
  }

  function paintTurnInd() {
    const ar = activeRole();
    turnIndEl.textContent = ar === role ? 'Your turn' : `${name(ar)}'s turn`;
    turnIndEl.className = 'snl-turn-ind' + (ar === role ? ' snl-my-turn' : '');
    rollBtn.disabled = !(isMyTurn() || extraRoll) || gameOver;
    paintActivePowerups();
  }

  // ── I-drive-opponent slider (for snake victim, I drive; for ladder, I drive) ──
  // The victim is always the active player whose turn triggered this vibe — using
  // activeRole() (rather than oppOf) keeps this correct in 3-player games too.
  vibeSlider.addEventListener('input', () => {
    vibePctEl.textContent = `${vibeSlider.value}%`;
    const intensity = vibeSlider.value / 100;
    // Snake driving leaves vibeDriveTargets null and drives the lone active victim;
    // ladder/fork driving sets it explicitly (possibly several victims). pattern:'wave'
    // makes every in-game vibe use randomly-cycling wave patterns on the victim's device.
    // A shared (mirrored) vibe keeps its one shared pattern on every device and the slider
    // only moves the intensity — see startSharedVibe.
    const targets = vibeDriveTargets || [activeRole()];
    const pattern = drivePattern;
    targets.forEach(t => socket.send({ type: MSG.SNL_VIBE_CTRL, intensity, pattern, target: t }));
    if (mirrorVibeActive) haptics.setForfeitIntensity(intensity);
  });

  // ── shared vibes ── Mirror (snake) and mutual betrayal put the same vibe on two
  // players with one control. Each device used to run its own randomly-cycling wave
  // pattern from whatever intensity it was last left at, so the two players felt
  // different things and the slider didn't match either of them until it was dragged.
  // Shared vibes now start everyone at the slider's 50% and run ONE pattern on every
  // device: the pattern owner's chosen mode + tempo, seeded from the game seed and the
  // synced turn number so even 'random' makes the same moves for both players.
  // SHARED_PATTERN (null) in a CTRL means "intensity only — keep the shared pattern";
  // the server turns it into no pattern field, so receivers leave their mode alone.
  const SHARED_PATTERN = null;
  const SHARED_START = 0.5;
  function startSharedVibe(secs, patternOwner) {
    openVibeWindow(secs);
    haptics.setForfeitIntensity(SHARED_START);
    haptics.startForfeitVibe(secs);
    const mode  = state.vibeModes?.[patternOwner] || 'random';
    const tempo = state.vibeTempo?.[patternOwner] || 1;
    haptics.setSharedPattern(mode, (seed ^ Math.imul(turnIndex + 1, 0x85ebca6b)) >>> 0, tempo);
  }

  function startSliderCountdown(secs, onExpire) {
    clearInterval(vibeInt);
    // Wall-clock deadline: a throttled background tab ticks slowly, and counting ticks
    // used to stretch the drive (and the victim's vibe) well past the advertised time.
    const endAt = performance.now() + secs * 1000;
    let rem = secs;
    vibeRow.style.display = 'block';
    vibeTimerEl.textContent = `${rem}s`;
    vibeOnExpire = onExpire;
    vibeInt = setInterval(() => {
      rem = Math.max(0, Math.ceil((endAt - performance.now()) / 1000));
      vibeTimerEl.textContent = rem > 0 ? `${rem}s` : '—';
      if (rem <= 0) {
        clearInterval(vibeInt);
        vibeRow.style.display = 'none';
        const cb = vibeOnExpire; vibeOnExpire = null;
        if (cb) cb();
      }
    }, 1000);
  }

  // ── forfeit modal ── shown on every client, but only the player actually taking the
  // forfeit needs to acknowledge; everyone else is just watching and can dismiss freely.
  // (Previously required BOTH players to click before play could continue — if the
  // witness never clicked, the recipient's turn stalled forever.)
  function showForfeitModal(card, cardIdx, roleLabel, onDone) {
    const text = escapeHtml(resolveForfeitText(card, seed, cardIdx));
    logForfeit(roleLabel, card.tier, card.category, text);
    const isRecipient = roleLabel === role;
    const voteKey = cardRedrawOn && card.ai ? `card:${cardIdx}` : null;
    showModal(`<div class="snl-forfeit-card"${voteKey ? ` data-vote="${voteKey}"` : ''}>
      <div class="snl-forfeit-cat">${card.category}</div>
      <div class="snl-forfeit-tier">Tier ${card.tier}</div>
      <div class="snl-forfeit-text">${text}</div>
      ${!isRecipient ? `<div style="font-size:.78em;color:#6b7280">${name(roleLabel)} takes this.</div>` : ''}
      <button id="snl-fack" class="snl-btn-${isRecipient ? 'primary' : 'secondary'}">${isRecipient ? "I'll do it ✓" : 'Got it'}</button>
      ${voteKey ? redrawButtonHtml(voteKey) : ''}
    </div>`);
    modalEl.querySelector('#snl-fack').addEventListener('click', () => {
      hideModal();
      if (isRecipient) onDone();
    });
    if (voteKey) {
      redrawHandlers.set(voteKey, () => {
        discardedPos.add(cardIdx % forfeitDeck.length);
        logForfeit(roleLabel, '–', 'redraw', `🔄 Everyone voted to redraw — discarded: <s>${text}</s>`);
        if (modalEl.querySelector(`[data-vote="${voteKey}"]`)) hideModal();
        // Mirror-card holders this card used up get their mirror back, so the replacement
        // is mirrored instead (every client does this, keeping mirrorHolders in sync).
        for (const h of mirroredBy.get(cardIdx) || []) mirrorHolders.add(h);
        mirroredBy.delete(cardIdx);
        paintActivePowerups();
        // The drawer draws the replacement; it reaches everyone else as a normal draw. If
        // their Mirror powerup sent this card on, it re-arms so the new card goes on too.
        if (isRecipient && !gameOver) doForfeitTile(null, mirrorAssigned.delete(cardIdx));
      });
      wireRedrawButton(voteKey);
    }
  }

  // ── redraw voting ──
  function redrawNeeded() { return roles.filter(r => !departedRoles.has(r)); }
  function redrawButtonHtml(key) {
    return `<button id="snl-redraw" class="snl-btn-secondary" data-key="${key}" style="margin-top:4px">🔄 Redraw</button>
      <div id="snl-redraw-status" style="font-size:.75em;color:#6b7280">${redrawStatusText(key)}</div>`;
  }
  function redrawStatusText(key) {
    const v = redrawVotes.get(key) || new Set();
    if (!v.size) return 'Discard &amp; draw another if everyone votes Redraw.';
    const waiting = redrawNeeded().filter(r => !v.has(r)).map(r => escapeHtml(name(r)));
    return `Redraw votes: ${v.size}/${redrawNeeded().length}${waiting.length ? ` — waiting for ${waiting.join(' &amp; ')}` : ''}`;
  }
  function wireRedrawButton(key) {
    const btn = modalEl.querySelector('#snl-redraw');
    if (!btn) return;
    if (redrawVotes.get(key)?.has(role)) { btn.disabled = true; btn.textContent = '🔄 Voted'; }
    btn.addEventListener('click', () => {
      btn.disabled = true; btn.textContent = '🔄 Voted';
      socket.send({ type: MSG.SNL_REDRAW_VOTE, key });
      addRedrawVote(key, role);
    });
  }
  function addRedrawVote(key, r) {
    if (redrawDone.has(key)) return;
    if (!redrawVotes.has(key)) redrawVotes.set(key, new Set());
    redrawVotes.get(key).add(r);
    const statusEl = modalEl.querySelector('#snl-redraw-status');
    if (statusEl && modalEl.querySelector('#snl-redraw')?.dataset.key === key) statusEl.innerHTML = redrawStatusText(key);
    if (r !== role) setStatus(`🔄 ${name(r)} voted to redraw.`);
    checkRedraw(key);
  }
  function checkRedraw(key) {
    const v = redrawVotes.get(key);
    if (!v || redrawDone.has(key) || !redrawNeeded().every(r => v.has(r))) return;
    const fn = redrawHandlers.get(key);
    if (!fn) return; // this client hasn't seen the card yet — runs once it registers
    redrawDone.add(key);
    redrawHandlers.delete(key);
    fn();
  }

  // ── draw forfeit ──
  // forcedPos (test menu): skip ahead to the next draw index that lands on that deck card,
  // so every client still resolves it the normal way from the shared index.
  let ownDraws = 0;
  // Every client records every draw (own via drawForfeit, others' via onForfeitDraw), so the
  // set — and the reset once every live card has come up — stays identical everywhere.
  function markDrawn(cardIndex) {
    const len = forfeitDeck.length;
    drawnPos.add(cardIndex % len);
    for (let p = 0; p < len; p++) if (!discardedPos.has(p) && !drawnPos.has(p)) return;
    drawnPos.clear(); // whole deck used — start a fresh pass (voted-out cards stay out)
  }
  function drawForfeit(forcedPos = null) {
    if (forcedPos === null) {
      const w = warmStart(forfeitDeck, seed, state.myName, ownDraws);
      if (w >= 0) forcedPos = w;
      ownDraws++; // a hand-picked test card doesn't use up one of the early draws
    }
    const len = forfeitDeck.length;
    const used = p => discardedPos.has(p) || drawnPos.has(p);
    // A forced card (warm-up or test menu) that's already come up is ignored: normal draw.
    if (forcedPos !== null && used(forcedPos)) forcedPos = null;
    let idx = forfeitIdx;
    if (forcedPos !== null && forcedPos < len) {
      while (idx % len !== forcedPos) idx++;
    } else if (discardedPos.size < len) {
      while (used(idx % len)) idx++;
    }
    forfeitIdx = idx + 1;
    markDrawn(idx);
    return { card: forfeitDeck[idx % len] || forfeitDeck[0], idx };
  }

  // ── pickup ── every star hands out a powerup (until the shared deck runs dry); the
  // old every-2nd/3rd-landing catch-up rule made stars feel broken ("sometimes you get
  // one, sometimes you don't").
  function tryPickup(r) {
    pickCount[r]++;
    if (powerupIdx >= powerupDeck.length) return null;
    return powerupDeck[powerupIdx++];
  }

  // ── powerup ──
  function playPowerup(idx, target = null) {
    const id = hands[role][idx];
    if (!id) return;
    // With 3 players, powerups aimed at "an opponent" ask which one (they used to always
    // hit whoever joined first).
    const others = roles.filter(r => r !== role && !departedRoles.has(r));
    if (!target && ['greased_rung', 'swap', 'hijack'].includes(id) && others.length > 1) {
      showModal(`<div class="snl-forfeit-card">
        <div class="snl-forfeit-tier">${POWERUP_INFO[id]?.label || id}</div>
        <div class="snl-forfeit-text">Who on?</div>
        <div style="display:flex;gap:8px;justify-content:center;margin-top:10px">
          ${others.map(r => `<button class="snl-btn-primary snl-pu-target" data-r="${r}">${escapeHtml(name(r))}</button>`).join('')}
          <button class="snl-btn-secondary" id="snl-pu-cancel">Cancel</button>
        </div></div>`);
      modalEl.querySelectorAll('.snl-pu-target').forEach(b => b.addEventListener('click', () => { hideModal(); playPowerup(idx, b.dataset.r); }));
      modalEl.querySelector('#snl-pu-cancel').addEventListener('click', hideModal);
      return;
    }
    if (!target && ['greased_rung', 'swap', 'hijack'].includes(id)) target = others[0] || null;
    hands[role].splice(idx, 1);
    socket.send({ type: MSG.SNL_POWERUP, puId: id, target });
    applyPowerup(id, role, target);
    logPowerupPlay(role, id, target);
    paintHand();
  }

  function applyPowerup(id, byRole, targetRole) {
    const t = targetRole || roles.find(rr => rr !== byRole) || byRole;
    switch (id) {
      case 'loaded_die':
        if (byRole === role) showDiePicker(v => { loadedDie = v; setStatus(`Loaded Die: will roll ${v}.`); paintActivePowerups(); });
        break;
      case 'greased_rung':
        greased[t] = byRole; // who greased it, so the right log entry gets ticked
        if (byRole === role) setStatus(`Greased rung on ${name(t)}!`);
        break;
      case 'swap':
        [pos[byRole], pos[t]] = [pos[t], pos[byRole]];
        repaintBoard();
        if (byRole === role) setStatus(`Swapped with ${name(t)}!`);
        break;
      case 'double_move':
        if (byRole === role) { extraRoll = true; setStatus('Double Move — take another roll!'); paintTurnInd(); }
        break;
      case 'hijack': {
        // A held claim: only the player who played it can take over t's vibe, whenever
        // they like, for a random time of up to 2 minutes (rolled when it's used).
        const id = 100000 + (hijackSeq++) * 3 + (ROLE_IDX[t] ?? 0);
        claims.push({ id, victim: t, holder: byRole, kind: 'hijack', secs: null });
        paintClaims();
        if (byRole === role) setStatus(`Hijack ready — take over ${name(t)}'s vibe whenever you like.`);
        break;
      }
      case 'deflect':
        if (byRole === role) { deflect = true; setStatus('Deflect armed — bounces your next snake.'); }
        break;
      case 'mirror':
        if (byRole === role) { mirrorNext = true; setStatus('Mirror active — your next forfeit hits both.'); }
        break;
    }
    paintActivePowerups();
  }

  function showDiePicker(cb) {
    showModal(`<div class="snl-forfeit-card"><div class="snl-forfeit-tier">Loaded Die 🎲</div>
      <div class="snl-forfeit-text">Choose your roll:</div>
      <div style="display:flex;gap:8px;justify-content:center;margin-top:10px">
        ${[1,2,3,4,5,6].map(v => `<button class="snl-btn-primary snl-die-pick" data-v="${v}" style="width:36px;padding:5px">${v}</button>`).join('')}
      </div></div>`);
    modalEl.querySelectorAll('.snl-die-pick').forEach(b => b.addEventListener('click', () => { hideModal(); cb(+b.dataset.v); }));
  }

  // ── claimable vibe cards ── Every client records the card when it's drawn (all clients
  // see every draw), so every OTHER player gets a Claim button they can press at any point
  // in the game. Claiming puts the claimer on a slider driving the victim's vibe; the
  // victim's own timer ends it, so no stop message can cut short some other wait.
  const ROLE_IDX = { host: 0, guest: 1, guest2: 2 };
  // Every client runs this for every card drawn/assigned, in the same order, so the
  // mirror-holder set and the claims list stay identical everywhere.
  function noteCardDrawn(card, idx, victim) {
    if (!card) return;
    // Anyone else holding a "mirror the next forfeit" card takes this card too.
    for (const h of [...mirrorHolders]) {
      if (h === victim) continue;
      mirrorHolders.delete(h);
      if (!mirroredBy.has(idx)) mirroredBy.set(idx, []);
      mirroredBy.get(idx).push(h);
      logForfeit(h, card.tier, 'mirror', `🪞 Mirrored: ${escapeHtml(resolveForfeitText(card, seed, idx))}`);
      registerCard(card, idx, h);
      if (h === role) queueMirroredCard(card, idx, victim);
    }
    registerCard(card, idx, victim);
    paintActivePowerups();
  }
  function registerCard(card, idx, victim) {
    if (card.effect === 'mirror_next' && roles.length > 1 && roles.includes(victim)) mirrorHolders.add(victim);
    registerClaim(card, idx, victim);
  }
  // My mirror card fired: take the same card once whatever modal is up has been closed.
  function queueMirroredCard(card, idx, fromRole) {
    const show = () => {
      if (gameOver || redrawDone.has(`card:${idx}`)) return; // voted away — the new card is mirrored instead
      if (modalEl.style.display !== 'none') { setTimeout(show, 400); return; }
      showModal(`<div class="snl-forfeit-card">
        <div class="snl-forfeit-cat">🪞 Mirror card</div>
        <div class="snl-forfeit-tier">You take ${escapeHtml(name(fromRole))}'s forfeit too</div>
        <div class="snl-forfeit-text">${escapeHtml(resolveForfeitText(card, seed, idx))}</div>
        <button id="snl-fmir-ok" class="snl-btn-primary">Accept ✓</button>
      </div>`);
      modalEl.querySelector('#snl-fmir-ok').addEventListener('click', () => { hideModal(); applyCardEffect(card, () => {}, false, idx); });
    };
    setTimeout(show, 0);
  }
  function registerClaim(card, idx, victim) {
    if (!card?.claimable || isSolo || isWatched || !roles.includes(victim)) return;
    const id = idx * 3 + (ROLE_IDX[victim] ?? 0);
    if (claims.some(cl => cl.id === id)) return;
    claims.push({ id, victim, secs: claimMinutes(card, seed, idx) * 60 });
    paintClaims();
  }
  function dropClaim(id) {
    const i = claims.findIndex(cl => cl.id === id);
    if (i >= 0) { claims.splice(i, 1); paintClaims(); }
  }
  function paintClaims() {
    const el = root.querySelector('#snl-claims');
    if (!el) return;
    const usable  = claims.filter(cl => cl.victim !== role && (!cl.holder || cl.holder === role) && !departedRoles.has(cl.victim));
    const against = claims.filter(cl => cl.victim === role).length;
    if (!usable.length && !against) { el.innerHTML = ''; return; }
    el.innerHTML = `<div class="snl-forfeit-log-title">Vibe claims</div>`
      + usable.map(cl => `<button class="snl-btn-secondary snl-claim-btn" data-id="${cl.id}" ${gameOver ? 'disabled' : ''}>${cl.kind === 'hijack'
          ? `🎛 Hijack ${escapeHtml(name(cl.victim))}'s vibe (up to 2 min)`
          : `⚡ Claim ${escapeHtml(name(cl.victim))}'s ${cl.secs / 60}-min vibe`}</button>`).join('')
      + (against ? `<div class="snl-hand-empty">${against} vibe claim${against > 1 ? 's' : ''} held against you</div>` : '');
    el.querySelectorAll('.snl-claim-btn').forEach(b => b.addEventListener('click', () => claimVibe(+b.dataset.id)));
  }
  function claimVibe(id) {
    const cl = claims.find(x => x.id === id);
    if (!cl) return;
    if (gameOver) { setStatus('The game is over — vibe claims have expired.'); return; }
    if (vibeOnExpire || vibeRow.style.display !== 'none') { setStatus('Finish the vibe you are driving first.'); return; }
    dropClaim(id);
    // Hijack: random 10s–2min, rolled now. Vibe card: the minutes its text showed.
    if (cl.kind === 'hijack') {
      cl.secs = 10 + Math.floor(Math.random() * 111);
      markPuDone(role, 'hijack', true);
    }
    const startedAt = performance.now();
    vibeDriveTargets = [cl.victim];
    drivePattern = 'wave';
    vibeSlider.value = 50; vibePctEl.textContent = '50%';
    socket.send({ type: MSG.SNL_VIBE_START, secs: cl.secs, target: cl.victim, victim: true, driver: role, claimId: id });
    socket.send({ type: MSG.SNL_VIBE_CTRL, intensity: 0.5, pattern: 'wave', target: cl.victim });
    startVibeBanner(cl.secs, cl.kind === 'hijack'
      ? `🎛 Hijack! You're driving ${name(cl.victim)}'s vibe`
      : `⚡ You claimed ${name(cl.victim)}'s vibe card — you're driving`);
    setStatus(`${cl.kind === 'hijack' ? 'Hijacked' : 'Claimed'} ${name(cl.victim)}'s vibe — ${cl.secs}s.`);
    startSliderCountdown(cl.secs, () => {
      // Cut short (Skip / hard stop): tell the victim. At the natural end their own timer stops it.
      if (performance.now() - startedAt < (cl.secs - 1) * 1000) socket.send({ type: MSG.SNL_VIBE_STOP, target: cl.victim });
      vibeDriveTargets = null;
      stopVibeBanner();
    });
  }

  // ── turn advance ──
  let turnNote = null; // a result to keep showing alongside the next "X's turn" status
  function advanceTurn() {
    activeIdx++;
    extraRoll = false;
    paintTurnInd();
    // Surrender skip: pass my turn straight on. Sending a normal final MOVE_DONE (same
    // tile) is what moves every other client's turn pointer, so no server change needed.
    if (isMyTurn() && skipTurns > 0 && !gameOver) {
      skipTurns--;
      if (roles.length > 1) {
        setStatus(`Surrender — you skip this turn${skipTurns ? ` (${skipTurns} more to skip)` : ''}.`);
        socket.send({ type: MSG.SNL_MOVE_DONE, tile: pos[role], final: true });
        advanceTurn();
        return;
      }
    }
    const turnMsg = isMyTurn() ? 'Your turn — roll!' : `${name(activeRole())}'s turn.`;
    // Keep what just happened on screen (e.g. "Antivenom blocked the snake!") — the turn
    // change used to overwrite it instantly, so the player never saw why.
    setStatus(turnNote ? `${turnNote} ${turnMsg}` : turnMsg);
    turnNote = null;
  }

  // ── surrender cards ── applied once the recipient accepts the card, then `done` runs
  // (the active player's afterResolution, or nothing for a Mirror-assigned card).
  //   T1 Skip your next roll · T2 Drop back 5 OR discard a powerup · T3 Lose two turns
  //   and hand a powerup to your opponent (the trailing player in 3P).
  function dropBack(tiles) {
    pos[role] = Math.max(1, pos[role] - tiles);
    repaintBoard();
    socket.send({ type: MSG.SNL_MOVE_DONE, tile: pos[role], final: false });
  }
  // "Stroke until your next snake/ladder" ends the moment I land on one.
  function clearStroke(kind) {
    if (strokeUntil !== kind) return;
    strokeUntil = null;
    strokeDoneUntil = performance.now() + 8000;
    paintActivePowerups();
    setTimeout(paintActivePowerups, 8100);
  }

  // Card effects the game applies once the recipient accepts the card. `isActive` is false
  // for a Mirror-assigned card taken during someone else's turn.
  function applyCardEffect(card, done, isActive, idx = 0) {
    if (card.effect === 'edge_count') {
      const total = card.count || cardRoll(card, seed, idx);
      let count = 0;
      const paint = () => {
        showModal(`<div class="snl-forfeit-card">
          <div class="snl-forfeit-cat">🌀 Edge</div>
          <div class="snl-forfeit-tier">${count} / ${total}</div>
          <div class="snl-forfeit-text">Tap after each edge — everyone sees your count.</div>
          <button id="snl-edge-plus" class="snl-btn-primary">+1 Edge</button>
        </div>`);
        modalEl.querySelector('#snl-edge-plus').addEventListener('click', () => {
          count++;
          socket.send({ type: MSG.SNL_EDGE_COUNT, count, total });
          if (count >= total) { hideModal(); setStatus(`🌀 Edged ${total}× — done.`); done(); }
          else paint();
        });
      };
      socket.send({ type: MSG.SNL_EDGE_COUNT, count: 0, total });
      paint();
      return;
    }
    if (card.effect === 'stroke_snake' || card.effect === 'stroke_ladder') {
      strokeUntil = card.effect === 'stroke_snake' ? 'snake' : 'ladder';
      paintActivePowerups();
      done();
      return;
    }
    if (card.effect === 'to_next_snake') {
      const head = Object.keys(snakes).map(Number).filter(h => h > pos[role]).sort((a, b) => a - b)[0];
      if (!head) { setStatus('No snake ahead of you — lucky.'); done(); return; }
      if (isActive) {
        // A real landing on that snake: antivenom/deflect apply, the snake vibe runs, and
        // the turn ends through the normal snake flow.
        setStatus(`Forfeit — off to the snake on ${head}!`);
        resolveLanding(head);
        return;
      }
      // Mirror-assigned on someone else's turn: slide down it, but no vibe — a snake vibe
      // needs its own turn to run without clashing with the active player's.
      clearStroke('snake');
      pos[role] = snakes[head];
      repaintBoard();
      socket.send({ type: MSG.SNL_MOVE_DONE, tile: pos[role], final: false });
      setStatus(`Forfeit — slid down the snake on ${head} to ${pos[role]}.`);
      done();
      return;
    }
    applySurrender(card, done);
  }

  function applySurrender(card, done) {
    if (card.category !== 'surrender') { done(); return; }
    const hand = hands[role] || [];
    const handButtons = cls => hand.map((id, i) =>
      `<button class="snl-btn-secondary ${cls}" data-i="${i}">${POWERUP_INFO[id]?.label || id}</button>`).join('');
    if (card.tier === 1) {
      skipTurns += 1;
      setStatus('Surrender — your next turn is skipped.');
      paintActivePowerups();
      done();
      return;
    }
    if (card.tier === 2) {
      if (!hand.length) { dropBack(5); setStatus('Surrender — dropped back 5 tiles.'); done(); return; }
      showModal(`<div class="snl-forfeit-card">
        <div class="snl-forfeit-tier">🏳 Surrender</div>
        <div class="snl-forfeit-text">Drop back 5 tiles, or discard a powerup:</div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin-top:8px">
          <button class="snl-btn-primary" id="snl-sur-drop">Drop back 5</button>
          ${handButtons('snl-sur-disc')}
        </div></div>`);
      modalEl.querySelector('#snl-sur-drop').addEventListener('click', () => {
        hideModal(); dropBack(5); setStatus('Surrender — dropped back 5 tiles.'); done();
      });
      modalEl.querySelectorAll('.snl-sur-disc').forEach(b => b.addEventListener('click', () => {
        const [id] = hand.splice(+b.dataset.i, 1);
        paintHand(); hideModal();
        setStatus(`Surrender — discarded ${POWERUP_INFO[id]?.label || id}.`);
        done();
      }));
      return;
    }
    // Tier 3
    skipTurns += 2;
    paintActivePowerups();
    const to = autoTarget(role);
    if (!hand.length || isSolo || isWatched || !roles.includes(to)) {
      setStatus('Surrender — you lose your next two turns.');
      done();
      return;
    }
    showModal(`<div class="snl-forfeit-card">
      <div class="snl-forfeit-tier">🏳 Surrender</div>
      <div class="snl-forfeit-text">You lose your next two turns. Pick a powerup to hand to ${name(to)}:</div>
      <div style="display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin-top:8px">${handButtons('snl-sur-give')}</div>
    </div>`);
    modalEl.querySelectorAll('.snl-sur-give').forEach(b => b.addEventListener('click', () => {
      const [id] = hand.splice(+b.dataset.i, 1);
      paintHand(); hideModal();
      socket.send({ type: MSG.SNL_POWERUP, puId: id, target: to, give: true });
      setStatus(`Surrender — gave ${POWERUP_INFO[id]?.label || id} to ${name(to)}; you lose two turns.`);
      done();
    }));
  }

  // ── after resolution ── only called on ACTIVE PLAYER's client ──
  function afterResolution() {
    if (gameOver) return;
    const r = role;
    paintActivePowerups();

    // Surrender "drop 5" pending

    // Check win
    if (pos[r] >= n) { triggerWin(); return; }

    // Broadcast final position — tag whether a Double Move is still pending so other
    // clients don't advance the turn pointer while the mover keeps rolling.
    socket.send({ type: MSG.SNL_MOVE_DONE, tile: pos[r], final: true, extra: extraRoll });

    // Extra roll (double move)?
    if (extraRoll) { extraRoll = false; doubleMoveArmed = true; rollBtn.disabled = false; setStatus('Double Move — roll again!'); return; }

    advanceTurn();
  }

  function triggerWin() {
    gameOver = true;
    rollBtn.disabled = true;
    haptics.winPattern();
    socket.send({ type: 'final', value: pos[role], vibeSeconds: 0 });
    showFinaleDriver();
  }

  // ── winner's Finale driver ── shows what the loser(s) racked up, then hands the
  // winner manual, timer-free control of their vibe (intensity + pattern, start/stop)
  // until the winner decides to end it for everyone via Finish.
  function showFinaleDriver() {
    let finIntensity = 0.5;
    let finPattern = 'steady';
    let finActive = false;
    const targets = roles.filter(r => r !== role);
    const sendCtrl = () => targets.forEach(t => socket.send({ type: MSG.SNL_VIBE_CTRL, intensity: finIntensity, pattern: finPattern, target: t }));
    const sendStop = () => targets.forEach(t => socket.send({ type: MSG.SNL_VIBE_STOP, target: t }));

    showModal(`<div class="snl-forfeit-card">
      <div class="snl-forfeit-tier">🏆 Summit reached — you win!</div>
      ${buildForfeitRecap()}
      <div class="snl-finale-driver">
        <label>Intensity <span id="snl-fin-pct">50%</span></label>
        <input type="range" id="snl-fin-slider" min="0" max="100" value="50" class="snl-slider">
        <div class="snl-finale-pattern-row">
          <button type="button" class="snl-fin-pattern selected" data-p="steady">Steady</button>
          <button type="button" class="snl-fin-pattern" data-p="pulse">Pulse</button>
          <button type="button" class="snl-fin-pattern" data-p="wave">Wave</button>
        </div>
        <div class="snl-finale-driver-btns">
          <button id="snl-fin-start" class="snl-btn-primary">Start</button>
          <button id="snl-fin-stop" class="snl-btn-secondary">Stop</button>
        </div>
      </div>
      <button id="snl-fin-finish" class="snl-btn-primary" style="margin-top:14px">Return to Lobby</button>
    </div>`);

    const slider = modalEl.querySelector('#snl-fin-slider');
    const pctEl  = modalEl.querySelector('#snl-fin-pct');
    slider.addEventListener('input', () => {
      finIntensity = slider.value / 100;
      pctEl.textContent = `${slider.value}%`;
      if (finActive) sendCtrl();
    });
    modalEl.querySelectorAll('.snl-fin-pattern').forEach(btn => {
      btn.addEventListener('click', () => {
        finPattern = btn.dataset.p;
        modalEl.querySelectorAll('.snl-fin-pattern').forEach(b => b.classList.toggle('selected', b === btn));
        if (finActive) sendCtrl();
      });
    });
    // A hard stop (from anyone) disarms the controls; otherwise the winner's next slider or
    // pattern tweak re-armed every loser's vibe for the full safety cap right after it.
    const onFinPanic = () => { finActive = false; };
    window.addEventListener('vibe-panic', onFinPanic);
    window.addEventListener('hashchange', () => window.removeEventListener('vibe-panic', onFinPanic), { once: true });
    modalEl.querySelector('#snl-fin-start').addEventListener('click', () => { finActive = true; sendCtrl(); });
    modalEl.querySelector('#snl-fin-stop').addEventListener('click', () => { finActive = false; sendStop(); });
    modalEl.querySelector('#snl-fin-finish').addEventListener('click', () => {
      finActive = false;
      sendStop();
      haptics.stopAll();
      socket.send({ type: MSG.SNL_FINALE_DONE });
      // Straight back to the lobby — the winner's live Finale panel already covered the
      // recap + vibe control, so the generic results screen's separate final-vibe slider
      // is redundant here and is skipped entirely.
      navigate(`#/session/${state.sessionId}`);
    });
  }

  function markCame(r) {
    if (!roles.includes(r) || cameRoles.has(r)) return;
    cameRoles.add(r);
    logForfeit(r, '–', 'endurance', '💦 Came');
    if (r !== role && !gameOver) setStatus(`💦 ${name(r)} came.`);
    checkAllCame();
  }
  function checkAllCame() {
    if (gameOver || !roles.every(r => cameRoles.has(r))) return;
    showJointForfeit();
  }
  function showJointForfeit() {
    const { text, tpl, keepPlaying } = pickJointForfeit(seed, roles, name, jointAttempt, jointDiscarded);
    const forfeit = escapeHtml(text);
    const voteKey = jointRedrawOn ? `joint:${jointAttempt}` : null;
    if (voteKey) {
      redrawHandlers.set(voteKey, () => {
        jointDiscarded.push(tpl);
        jointAttempt++;
        logForfeit(role, '–', 'redraw', `🔄 Joint forfeit redrawn — discarded: <s>${forfeit}</s>`);
        if (modalEl.querySelector(`[data-vote="${voteKey}"]`)) hideModal();
        showJointForfeit();
      });
    }
    const redrawHtml = voteKey ? redrawButtonHtml(voteKey) : '';
    const voteAttr = voteKey ? ` data-vote="${voteKey}"` : '';
    if (keepPlaying) {
      // Play carries on, so don't stomp whatever card/choice is on screen right now —
      // show this once it's been dealt with. The game ends the normal way (summit/Finale).
      setStatus('💦 Everyone came — no cleanup, keep climbing!');
      const show = () => {
        if (gameOver || (voteKey && redrawDone.has(voteKey))) return;
        if (modalEl.style.display !== 'none') { setTimeout(show, 400); return; }
        showModal(`<div class="snl-forfeit-card"${voteAttr}>
          <div class="snl-forfeit-tier">💦 ${roles.length > 2 ? 'Everyone' : 'Both of you'} came</div>
          <div class="snl-forfeit-text" style="font-weight:700">${forfeit}</div>
          <button id="snl-came-on" class="snl-btn-primary" style="margin-top:14px">Keep playing</button>
          ${redrawHtml}
        </div>`);
        modalEl.querySelector('#snl-came-on')?.addEventListener('click', hideModal);
        if (voteKey) wireRedrawButton(voteKey);
      };
      show();
      if (voteKey) checkRedraw(voteKey); // votes that arrived before this client got here
      return;
    }
    gameOver = true;
    rollBtn.disabled = true;
    hardLocalVibeStop(true);
    paintClaims();
    showModal(`<div class="snl-forfeit-card"${voteAttr}>
      <div class="snl-forfeit-tier">💦 ${roles.length > 2 ? 'Everyone' : 'Both of you'} came — game over</div>
      <div class="snl-forfeit-text">Nobody reached the summit. Joint forfeit:</div>
      <div class="snl-forfeit-text" style="font-weight:700">${forfeit}</div>
      ${buildForfeitRecap()}
      <button id="snl-came-lobby" class="snl-btn-primary" style="margin-top:14px">Back to Lobby</button>
      ${redrawHtml}
    </div>`);
    modalEl.querySelector('#snl-came-lobby')?.addEventListener('click', () => { haptics.stopAll(); navigate(`#/session/${state.sessionId}`); });
    if (voteKey) { wireRedrawButton(voteKey); checkRedraw(voteKey); }
  }

  function triggerFinale(winnerRole) {
    // called on opponents when they receive final from winner — the winner now drives
    // this vibe directly (intensity/pattern/start/stop, no fixed duration) via their
    // own Finale panel; this side just receives it and can only kill it locally as a
    // safety fallback. Navigation to results is triggered by the winner's Finish action.
    gameOver = true;
    rollBtn.disabled = true;
    finaleWinner = winnerRole || oppOf(role);
    haptics.losePattern();
    openVibeWindow(null); // untimed — the winner drives until they finish or I stop it
    socket.send({ type: 'final', value: pos[role], vibeSeconds: 0 });
    // oppOf(role) is only a fallback for a stale peer that hasn't sent its role yet —
    // with 2 non-winners in a 3P game it can name the wrong one, so prefer the real
    // sender role the server now attaches to opp_final.
    const winnerName = name(winnerRole || oppOf(role));
    showModal(`<div class="snl-forfeit-card">
      <div class="snl-forfeit-tier">🏆 ${winnerName} reached the summit!</div>
      <div class="snl-forfeit-text">They're driving your vibe now — no timer, they'll end it when you're both done.</div>
      <button id="snl-finale-selfstop" class="snl-btn-secondary" style="margin-top:10px">Stop My Vibe</button>
    </div>`);
    modalEl.querySelector('#snl-finale-selfstop')?.addEventListener('click', ev => {
      // Close the window as well, otherwise the winner's next slider move would just
      // start it again.
      hardLocalVibeStop(true);
      ev.currentTarget.disabled = true;
      ev.currentTarget.textContent = 'Stopped ✓';
    });
  }

  // ── resolve landing ── only active player calls this ──
  function resolveLanding(tile) {
    pos[role] = tile;
    repaintBoard();

    // Test menu: a forced forfeit replaces whatever this landing would have been.
    if (forcedDeckPos !== null || forcedAnyForfeit) {
      const p = forcedDeckPos; forcedDeckPos = null; forcedAnyForfeit = false;
      socket.send({ type: MSG.SNL_MOVE_DONE, tile: pos[role], final: false });
      doForfeitTile(p);
      return;
    }

    // Pickup
    if (pickupTiles.has(tile) && snlPowerups) {
      const puId = tryPickup(role);
      if (puId) {
        socket.send({ type: MSG.SNL_POWERUP, puId, draw: true });
        if (hands[role].length >= 3) {
          showModal(`<div class="snl-forfeit-card"><div class="snl-forfeit-tier">Powerup!</div>
            <div class="snl-forfeit-text"><b>${POWERUP_INFO[puId]?.label||puId}</b> drawn but hand full. Discard:</div>
            <div style="display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin-top:8px">
              ${hands[role].map((id, i) => `<button class="snl-btn-secondary snl-disc" data-i="${i}">${POWERUP_INFO[id]?.label||id}</button>`).join('')}
              <button class="snl-btn-secondary" id="snl-disc-new">Discard new</button>
            </div></div>`);
          modalEl.querySelectorAll('.snl-disc').forEach(b => b.addEventListener('click', () => { hands[role].splice(+b.dataset.i, 1, puId); paintHand(); hideModal(); }));
          modalEl.querySelector('#snl-disc-new')?.addEventListener('click', hideModal);
        } else {
          hands[role].push(puId); paintHand();
          setStatus(`Picked up: ${POWERUP_INFO[puId]?.label||puId}`);
        }
      }
    }

    // Fork — needs a real partner, so it's 2P/3P only. autoTarget() falls back to a
    // literal 'guest' role when roles has no other entry (solo's roles is just
    // ['host']), which used to be masked by the old proximity check finding nobody —
    // without this guard Fork would fire in solo against a partner that doesn't exist.
    if (forkTiles.has(tile) && snlCoopBetray && !isSolo && !isWatched) {
      doFork(tile);
      return;
    }

    // Forfeit tile — always draws a card, no vibe
    if (forfeitTiles.has(tile)) {
      doForfeitTile();
      return;
    }

    // Snake
    if (snakes[tile] !== undefined) {
      clearStroke('snake');
      const tail = snakes[tile];
      const tier = Math.min(3, tierFor(tile - tail, tile, n));

      if (deflect) {
        deflect = false;
        markPuDone(role, 'deflect', true);
        paintActivePowerups();
        const opp = autoTarget(role);
        pos[opp] = Math.max(1, pos[opp] - (tile - tail));
        repaintBoard();
        socket.send({ type: MSG.SNL_MOVE_DONE, tile: pos[opp], final: false, targetRole: opp });
        setStatus(`Deflect! ${name(opp)} takes the snake instead.`);
        doDeflectedSnake(opp, tile, tail);
        return;
      }
      if (hands[role].includes('antivenom')) {
        hands[role].splice(hands[role].indexOf('antivenom'), 1);
        paintHand();
        paintActivePowerups();
        socket.send({ type: MSG.SNL_POWERUP, puId: 'antivenom' });
        logPowerupPlay(role, 'antivenom', null); // others log it from the message above
        setStatus('Antivenom blocked the snake!');
        turnNote = '🧪 Antivenom blocked the snake!';
        afterResolution();
        return;
      }
      pos[role] = tail;
      repaintBoard();
      doSnake(tile, tail, tier);
      return;
    }

    // Ladder
    if (ladders[tile] !== undefined) {
      clearStroke('ladder');
      const top = ladders[tile];
      if (greased[role]) {
        markPuDone(greased[role], 'greased_rung', true);
        greased[role] = false;
        paintActivePowerups();
        setStatus('Greased Rung! Ladder disabled.');
        turnNote = '🪤 Greased Rung — ladder disabled.';
        afterResolution();
        return;
      }
      pos[role] = top;
      repaintBoard();
      // Broadcast the climb right away so opponents see the token move BEFORE the vibe
      // announcement lands (tokens move, then forfeits) — matching snake handling.
      socket.send({ type: MSG.SNL_MOVE_DONE, tile: pos[role], final: false });
      doLadder(tile, top, top - tile);
      return;
    }

    // Normal tile
    afterResolution();
  }

  // ── snake resolution ── vipers are always a vibe now; forfeit cards only come
  // from Forfeit tiles (🎴) — see doForfeitTile.
  function doSnake(head, tail, tier) {
    setStatus(`Snake! Fell from ${head} to ${tail}. Tier ${tier}.`);

    const secs = calcVibeSeconds(head - tail, head, n, snlVibeScale);

    if (isSolo) {
      haptics.setWaveVibeMode(true); // randomly-cycling pattern for the whole vibe
      haptics.setForfeitIntensity(0.5); // don't inherit the last vibe's level (could be 0)
      haptics.startForfeitVibe(secs);
      startVibeBanner(secs, '🐍 Snake vibe!');
      setStatus(`Snake vibe — ${secs}s!`);
      const finish = () => { vibeSkipHandler = null; closeVibeWindow(); stopVibeBanner(); haptics.stopAll(); afterResolution(); };
      const t = setTimeout(finish, secs * 1000);
      vibeSkipHandler = () => { clearTimeout(t); finish(); };
      return;
    }

    const driver = autoTarget(role);
    // Someone else holding a "mirror the next forfeit" card takes this snake too: the
    // driver feels it (like the Mirror powerup), anyone else is vibed alongside me on the
    // driver's one slider.
    const mirrorHolder = [...mirrorHolders].find(h => h !== role && !departedRoles.has(h)) || null;
    if (mirrorHolder) mirrorHolders.delete(mirrorHolder);
    const mirrored = mirrorNext || mirrorHolder === driver;
    const coVictim = mirrorHolder && mirrorHolder !== driver ? mirrorHolder : null;
    if (mirrorNext) { mirrorNext = false; markPuDone(role, 'mirror', true); }
    paintActivePowerups();
    if (mirrorHolder) logForfeit(mirrorHolder, tier, 'mirror', `🪞 Mirrored ${escapeHtml(name(role))}'s snake vibe`);
    const owner = mirrored ? driver : role; // whose pattern every shared device runs
    if (mirrored || coVictim) {
      startSharedVibe(secs, owner); // same level + pattern on every device that feels it
    } else {
      openVibeWindow(secs);
      haptics.setForfeitIntensity(0.5); // don't inherit the last vibe's level (could be 0)
      haptics.startForfeitVibe(secs);
      haptics.setWaveVibeMode(true); // randomly-cycling pattern for the whole vibe
    }
    startVibeBanner(secs, mirrored
      ? `🐍 ${name(driver)} is driving your vibe — Mirror! They'll feel it too`
      : `🐍 ${name(driver)} is driving your vibe`);
    setStatus(`Snake vibe — ${secs}s. ${name(driver)} drives.${mirrored ? ' (Mirrored)' : ''}`);
    // Tell the driver to show their slider via SNL_VIBE_START — targeted so that in a
    // 3-player game only the intended driver reacts, not every other player. `mirror`
    // tells the driver's client to also run its own local vibe at whatever intensity
    // it's dishing out, instead of just controlling mine.
    socket.send({ type: MSG.SNL_VIBE_START, secs, target: driver, mirror: mirrored, alsoTarget: coVictim, mirrorCard: mirrorHolder });
    if (coVictim) socket.send({ type: MSG.SNL_VIBE_START, secs, target: coVictim, victim: true, shared: true, owner, driver, mirrorCard: mirrorHolder });
    // Send immediate position update so opponent board reflects snake fall
    socket.send({ type: MSG.SNL_MOVE_DONE, tile: pos[role], final: false });
    // Advance turn when we receive SNL_VIBE_STOP
    const onStop = () => {
      vibeSkipHandler = null;
      closeVibeWindow();
      haptics.stopAll();
      stopVibeBanner();
      afterResolution();
    };
    const onRemoteStop = ev => {
      if (!stopIsForMe(ev)) return;
      socket.removeEventListener(MSG.SNL_VIBE_STOP, onRemoteStop);
      clearTimeout(fallback);
      onStop();
    };
    // fallback timeout in case the stop message is lost
    const fallback = setTimeout(() => {
      socket.removeEventListener(MSG.SNL_VIBE_STOP, onRemoteStop);
      onStop();
    }, (secs + 6) * 1000);
    socket.addEventListener(MSG.SNL_VIBE_STOP, onRemoteStop);
    vibeSkipHandler = () => {
      clearTimeout(fallback);
      socket.removeEventListener(MSG.SNL_VIBE_STOP, onRemoteStop);
      [driver, coVictim].filter(Boolean).forEach(t => socket.send({ type: MSG.SNL_VIBE_STOP, target: t }));
      onStop();
    };
  }

  // ── deflected snake ── Deflect bounces the fall (and its vibe) onto `target`; the
  // deflecting player stays safe and drives the punishment instead of receiving it.
  function doDeflectedSnake(target, head, tail) {
    const secs = calcVibeSeconds(head - tail, head, n, snlVibeScale);
    // Drive `target` (not the default active victim — that's me, the safe deflector).
    vibeDriveTargets = [target];
    drivePattern = 'wave';
    vibeSlider.value = 50; vibePctEl.textContent = '50%';
    socket.send({ type: MSG.SNL_VIBE_START, secs, target, victim: true });
    socket.send({ type: MSG.SNL_VIBE_CTRL, intensity: 0.5, pattern: 'wave', target });
    startVibeBanner(secs, `🐍 Deflected! You're driving ${name(target)}'s vibe`);
    startSliderCountdown(secs, () => {
      socket.send({ type: MSG.SNL_VIBE_STOP, target });
      vibeDriveTargets = null;
      stopVibeBanner();
      afterResolution();
    });
  }

  // ── forfeit tile resolution (🎴 — always a card, never vibe) ──
  const mirrorAssigned = new Set(); // draw indexes my Mirror powerup sent on (redraw re-arms it)
  function doForfeitTile(forcedPos = null, rearmMirror = false) {
    setStatus(rearmMirror ? 'Redrawn — new forfeit (mirrored)!' : 'Forfeit tile!');
    const { card, idx } = drawForfeit(forcedPos);
    if (!card) { afterResolution(); return; }
    socket.send({ type: MSG.SNL_FORFEIT_DRAW, cardIndex: idx, secs: 0 });
    // Same order as every other client sees it: the draw first, then any Mirror assign.
    noteCardDrawn(card, idx, role);
    if (mirrorNext || rearmMirror) {
      if (!rearmMirror) markPuDone(role, 'mirror', true); // already marked on the first card
      mirrorNext = false;
      if (cardRedrawOn && card.ai) mirrorAssigned.add(idx);
      paintActivePowerups();
      socket.send({ type: MSG.SNL_FORFEIT_ASSIGN, cardIndex: idx, target: autoTarget(role) });
      noteCardDrawn(card, idx, autoTarget(role)); // my own assign isn't echoed back to me
    }
    if (gameOver) return;
    showForfeitModal(card, idx, role, () => applyCardEffect(card, afterResolution, true, idx));
  }

  // ── ladder resolution ──
  function doLadder(bottom, top, dist) {
    if (isSolo) {
      haptics.stopAll(); mercyTokens++;
      setStatus(`Vine! ${bottom} → ${top}. Relief. Mercy tokens: ${mercyTokens}.`);
      afterResolution();
      return;
    }
    if (isWatched) {
      socket.send({ type: MSG.SNL_VIBE_CTRL, intensity: 0.1, target: 'guest' });
      setStatus(`Vine! ${bottom} → ${top}. Controller eases off…`);
      setTimeout(afterResolution, 1500);
      return;
    }
    const secs = calcVibeSeconds(dist, top, n, snlVibeScale);
    // Climbing a vine is a reward for the climber — every OTHER player gets vibed, and
    // the climber drives all of them from one slider. (Was: a single picked target.)
    const targets = roles.filter(rr => rr !== role);
    showLadderChoice(targets, secs, bottom, top);
  }

  function showLadderChoice(targets, secs, bottom, top) {
    const names = targets.map(name).join(' & ');
    showModal(`<div class="snl-forfeit-card">
      <div class="snl-forfeit-tier">Vine! ${bottom} → ${top} 🪜</div>
      <div class="snl-forfeit-text">You climbed — drive ${names}'s vibe for ${secs}s:</div>
      <button id="snl-lv" class="snl-btn-primary" style="margin-top:10px">Start Vibe ▶</button>
    </div>`);

    modalEl.querySelector('#snl-lv').addEventListener('click', () => {
      hideModal();
      // My "mirror the next forfeit" card: everyone else's ladder vibe is the forfeit, so
      // I feel it too — one shared pattern, my slider sets everyone's intensity.
      const mirrorSelf = mirrorHolders.delete(role);
      if (mirrorSelf) { paintActivePowerups(); logForfeit(role, '–', 'mirror', '🪞 Mirrored the ladder vibe'); }
      mirrorVibeActive = mirrorSelf;
      drivePattern = mirrorSelf ? SHARED_PATTERN : 'wave';
      if (mirrorSelf) startSharedVibe(secs, role);
      vibeDriveTargets = targets.slice();
      vibeSlider.value = 50; vibePctEl.textContent = '50%';
      targets.forEach(t => {
        // START first: it opens the victim's vibe window, and a CTRL arriving before it
        // was dropped — so victims sat silent until the climber touched the slider.
        // Tell each victim WHY they're buzzing + for how long (they don't run this code).
        socket.send({ type: MSG.SNL_VIBE_START, secs, target: t, victim: true, bottom, top, driver: role,
          shared: mirrorSelf, owner: role, mirrorCard: mirrorSelf ? role : null });
        socket.send({ type: MSG.SNL_VIBE_CTRL, intensity: 0.5, pattern: drivePattern, target: t });
      });
      startVibeBanner(secs, `🪜 You climbed ${bottom}→${top} — driving ${names}'s vibe`);
      startSliderCountdown(secs, () => {
        targets.forEach(t => socket.send({ type: MSG.SNL_VIBE_STOP, target: t }));
        vibeDriveTargets = null;
        if (mirrorSelf) { closeVibeWindow(); haptics.stopAll(); haptics.setWaveVibeMode(false); mirrorVibeActive = false; }
        drivePattern = 'wave';
        stopVibeBanner();
        afterResolution();
      });
    });
  }

  // ── fork tile ──
  let _forkDone = null;
  function doFork(tile) {
    // No proximity requirement — the fork partner is whoever autoTarget picks
    // (the other player in 2P, or the trailing player in 3P), wherever they are.
    const near = autoTarget(role);
    if (!near) { afterResolution(); return; }
    // The partner's client otherwise never learns the lander landed on the fork tile
    // (resolveLanding only updates local state) — without this, the coop-reveal math
    // below runs from a stale base position on the partner's screen and the two
    // clients end up disagreeing about where the lander actually is.
    socket.send({ type: MSG.SNL_MOVE_DONE, tile: pos[role], final: false });
    showModal(`<div class="snl-forfeit-card">
      <div class="snl-forfeit-tier">Fork 🔱</div>
      <div class="snl-forfeit-text">Cooperate or Betray ${name(near)}?</div>
      <div style="display:flex;gap:12px;justify-content:center;margin:14px 0">
        <button id="snl-fcoop" class="snl-btn-primary">Cooperate</button>
        <button id="snl-fbetr" class="snl-btn-secondary">Betray</button>
      </div></div>`);
    _forkDone = afterResolution;
    const go = c => {
      hideModal();
      socket.send({ type: MSG.SNL_COOP_CHOICE, choice: c, target: near });
      setStatus('Waiting for response…');
      // If the fork partner vanishes their reveal can never arrive — fall back to a
      // neutral "cooperate" outcome after a generous wait so the turn doesn't hang forever.
      clearTimeout(forkFallbackTimer);
      forkFallbackTimer = setTimeout(() => {
        if (!_forkDone) return; // already resolved by a real reveal
        const fn = _forkDone; _forkDone = null;
        setStatus(`${name(near)} didn't respond — treating it as cooperate.`);
        pos[role] = Math.min(n - 1, pos[role] + 5);
        repaintBoard();
        fn();
      }, 30_000);
    };
    modalEl.querySelector('#snl-fcoop').addEventListener('click', () => go('cooperate'));
    modalEl.querySelector('#snl-fbetr').addEventListener('click', () => go('betray'));
  }

  // ── roll ──
  function doRoll(ti) {
    let die = (loadedDie !== null) ? loadedDie : rollFor(seed, ti);
    // Test menu: land on a snake head / ladder foot — only one a real die could reach
    // (1–6 ahead), and the die shows that number. If none is in reach this roll, it
    // stays armed for the next one.
    if (forcedLanding && loadedDie === null) {
      const spots = Object.keys(forcedLanding === 'snake' ? snakes : ladders).map(Number)
        .filter(t => t - pos[role] >= 1 && t - pos[role] <= 6).sort((a, b) => a - b);
      if (spots.length) { die = spots[0] - pos[role]; forcedLanding = null; }
    }
    if (loadedDie !== null) markPuDone(role, 'loaded_die', true);
    if (doubleMoveArmed) { doubleMoveArmed = false; markPuDone(role, 'double_move', true); }
    loadedDie = null;
    paintActivePowerups(); // a spent Loaded Die must drop off the armed-effects strip
    dieEl.textContent = ['', '⚀','⚁','⚂','⚃','⚄','⚅'][die] || String(die);
    setStatus(`Rolled ${die}`);
    const rawPos = pos[role] + die;
    let newPos;
    if (snlFinalRule === 'exact' && rawPos > n) {
      newPos = Math.max(1, n - (rawPos - n)); // bounce back from finish
    } else {
      newPos = Math.min(n, rawPos);
    }
    resolveLanding(newPos);
  }

  rollBtn.addEventListener('click', () => {
    if ((!isMyTurn() && !extraRoll) || gameOver) return;
    rollBtn.disabled = true;
    socket.send({ type: MSG.SNL_ROLL_READY });
  });

  // ─── socket listeners ──────────────────────────────────────────────────────

  const onRollGo = ev => {
    const ti = ev.detail.turnIndex;
    turnIndex = ti;
    if (isMyTurn() || isSolo) {
      doRoll(ti);
    }
  };

  // Position sync from active player's afterResolution
  const onMoveDone = ev => {
    const { role: r, tile, final: isFinal, extra } = ev.detail;
    if (!r || !tile) return;
    pos[r] = tile;
    repaintBoard();
    if (isFinal && !extra && r === activeRole() && r !== role) {
      advanceTurn();
    }
  };

  const onPowerup = ev => {
    const { role: r, puId, draw, target, give } = ev.detail;
    if (!puId) return;
    if (give) { // Surrender T3 hand-over — nothing is played, it just changes hands
      if (hands[r]) { const i = hands[r].indexOf(puId); if (i >= 0) hands[r].splice(i, 1); }
      if (target && hands[target]) hands[target].push(puId);
      if (target === role) { paintHand(); setStatus(`${name(r)} surrendered ${POWERUP_INFO[puId]?.label || puId} to you!`); }
      return;
    }
    if (draw) { if (r !== role && hands[r]) hands[r].push(puId); return; }
    applyPowerup(puId, r, target);
    logPowerupPlay(r, puId, target);
    if (r === role) paintHand();
  };
  const onPuDone = ev => { if (ev.detail.byRole && ev.detail.puId) markPuDone(ev.detail.byRole, ev.detail.puId); };

  // Opponent draws a forfeit — witness modal
  const onForfeitDraw = ev => {
    const { cardIndex, secs } = ev.detail;
    if (typeof cardIndex !== 'number') return;
    forfeitIdx = Math.max(forfeitIdx, cardIndex + 1);
    markDrawn(cardIndex);
    // % length: the deck cycles — draws past the end used to be silently ignored here.
    const card = forfeitDeck[cardIndex % forfeitDeck.length];
    if (!card) return;
    showForfeitModal(card, cardIndex, ev.detail.role || activeRole(), () => {});
    noteCardDrawn(card, cardIndex, ev.detail.role || activeRole());
    if (cardRedrawOn && card.ai) checkRedraw(`card:${cardIndex}`);
  };

  // Ladder-assigned forfeit — logged for everyone, but only the target confirms it
  const onForfeitAssign = ev => {
    const { cardIndex, target } = ev.detail;
    if (!target || typeof cardIndex !== 'number') return;
    forfeitIdx = Math.max(forfeitIdx, cardIndex + 1);
    const card = forfeitDeck[cardIndex % forfeitDeck.length];
    if (!card) return;
    const text = escapeHtml(resolveForfeitText(card, seed, cardIndex));
    logForfeit(target, card.tier, card.category, text);
    noteCardDrawn(card, cardIndex, target);
    if (target !== role) return;
    if (gameOver) return;
    // A mirrored AI card replaces the witness modal here, so it carries the Redraw vote too
    // (the handler was registered when the draw itself arrived).
    const voteKey = cardRedrawOn && card.ai && redrawHandlers.has(`card:${cardIndex}`) ? `card:${cardIndex}` : null;
    showModal(`<div class="snl-forfeit-card"${voteKey ? ` data-vote="${voteKey}"` : ''}>
      <div class="snl-forfeit-cat">${card.category}</div>
      <div class="snl-forfeit-tier">Tier ${card.tier} — ${voteKey ? 'Mirrored onto you!' : 'Ladder punishment!'}</div>
      <div class="snl-forfeit-text">${text}</div>
      <button id="snl-fass-ok" class="snl-btn-primary">Accept ✓</button>
      ${voteKey ? redrawButtonHtml(voteKey) : ''}
    </div>`);
    modalEl.querySelector('#snl-fass-ok').addEventListener('click', () => { hideModal(); applyCardEffect(card, () => {}, false, cardIndex); });
    if (voteKey) wireRedrawButton(voteKey);
  };

  // Active player's snake started — I'm the driver, show the slider. `victim:true` flips
  // it: a remote driver (ladder climber / deflector) is vibing ME, so show a "you're
  // being vibed" banner instead — my intensity then arrives via SNL_VIBE_CTRL.
  const onVibeStart = ev => {
    const claimKind = claims.find(cl => cl.id === ev.detail.claimId)?.kind;
    if (Number.isInteger(ev.detail.claimId)) dropClaim(ev.detail.claimId); // cashed in by someone
    if (ev.detail.mirrorCard && mirrorHolders.delete(ev.detail.mirrorCard)) { // used up — everyone forgets it
      logForfeit(ev.detail.mirrorCard, '–', 'mirror', `🪞 Mirrored ${escapeHtml(name(ev.detail.role))}'s ${ev.detail.bottom ? 'ladder' : 'snake'} vibe`);
      paintActivePowerups();
    }
    if (ev.detail.target && ev.detail.target !== role) return; // someone else is involved
    const secs = ev.detail.secs || 10;
    if (ev.detail.victim && ev.detail.shared) {
      // One vibe felt by several players (mirror card / mirrored ladder): same pattern and
      // start level as the others; the driver's slider moves everyone's intensity.
      startSharedVibe(secs, ev.detail.owner || ev.detail.role);
      startVibeBanner(secs, ev.detail.bottom && ev.detail.top
        ? `🪜 ${name(ev.detail.driver || ev.detail.role)} climbed ${ev.detail.bottom}→${ev.detail.top} — and mirrors it with you (${secs}s)`
        : `🪞 Mirror card — you take ${name(ev.detail.role)}'s snake vibe too (${secs}s)`);
      setStatus(`You're being vibed for ${secs}s.`);
      clearTimeout(victimFallbackTimer);
      victimFallbackTimer = setTimeout(() => hardLocalVibeStop(), (secs + 4) * 1000);
      return;
    }
    if (ev.detail.victim && Number.isInteger(ev.detail.claimId)) {
      // A vibe card of mine was claimed: run it on my own timer, intensity from the claimer.
      openVibeWindow(secs);
      haptics.setForfeitIntensity(0.5);
      haptics.startForfeitVibe(secs);
      haptics.setWaveVibeMode(true);
      const who = name(ev.detail.driver || ev.detail.role);
      startVibeBanner(secs, claimKind === 'hijack'
        ? `🎛 ${who} hijacked your vibe — ${secs}s`
        : `⚡ ${who} claimed your vibe card — ${Math.round(secs / 60)} min`);
      setStatus(claimKind === 'hijack' ? `${who} hijacked your vibe.` : `${who} claimed your vibe card.`);
      clearTimeout(victimFallbackTimer);
      victimFallbackTimer = setTimeout(() => hardLocalVibeStop(), (secs + 1) * 1000);
      return;
    }
    if (ev.detail.victim) {
      haptics.setWaveVibeMode(true); // randomly-cycling pattern for the whole vibe
      const { bottom, top } = ev.detail;
      startVibeBanner(secs, bottom && top
        ? `🪜 ${name(ev.detail.driver || activeRole())} climbed a vine ${bottom}→${top} — you're vibed ${secs}s`
        : `🐍 Deflected onto you — you're vibed ${secs}s`);
      setStatus(`You're being vibed for ${secs}s.`);
      openVibeWindow(secs);
      // The driver normally sends the stop. If it never arrives (message lost, driver
      // closed the tab) stop on our own shortly after the advertised time — this path
      // used to have no fallback and could run for the full hour-long safety cap.
      clearTimeout(victimFallbackTimer);
      victimFallbackTimer = setTimeout(() => hardLocalVibeStop(), (secs + 4) * 1000);
      return;
    }
    mirrorVibeActive = !!ev.detail.mirror;
    // Drive the player who actually sent this (the faller). Falling back to activeRole()
    // only if the server omitted it — in 3P a drifted turn pointer would otherwise send
    // my slider to the wrong player.
    vibeDriveTargets = ev.detail.role ? [ev.detail.role] : null;
    if (ev.detail.alsoTarget && vibeDriveTargets) vibeDriveTargets.push(ev.detail.alsoTarget);
    drivePattern = (mirrorVibeActive || ev.detail.alsoTarget) ? SHARED_PATTERN : 'wave';
    vibeSlider.value = 50; vibePctEl.textContent = '50%';
    if (mirrorVibeActive) {
      // Mirror: I feel what I dish out — same start level/pattern as the faller, and push
      // it to them too so both devices match before the slider is ever touched.
      startSharedVibe(secs, role);
      vibeDriveTargets?.forEach(t => socket.send({ type: MSG.SNL_VIBE_CTRL, intensity: SHARED_START, pattern: SHARED_PATTERN, target: t }));
    }
    startVibeBanner(secs, mirrorVibeActive
      ? `🐍 ${name(activeRole())} hit a snake — Mirror! You're driving AND feeling it`
      : `🐍 ${name(activeRole())} hit a snake — you're driving!`);
    const stopTargets = vibeDriveTargets ? vibeDriveTargets.slice() : [activeRole()];
    startSliderCountdown(secs, () => {
      // Addressed to the faller (and mirror co-victim) only — an untargeted stop also hit
      // a 3rd player, ending a vibe claim they were driving or feeling.
      stopTargets.forEach(t => socket.send({ type: MSG.SNL_VIBE_STOP, target: t }));
      if (mirrorVibeActive) { closeVibeWindow(); haptics.stopAll(); haptics.setWaveVibeMode(false); mirrorVibeActive = false; }
      stopVibeBanner();
    });
    setStatus(`${name(activeRole())} hit a snake — drive the vibe!${mirrorVibeActive ? ' (Mirrored — you feel it too)' : ''}`);
  };

  // Driver is controlling my vibe intensity (I'm the victim being vibed). The generous
  // safety-cap start (rather than a short default) is what lets the Finale driver run
  // open-ended — every other flow here always sends its own SNL_VIBE_STOP well before
  // that cap would matter, so this only changes behavior for the untimed Finale case.
  const onVibeCtrl = ev => {
    if (!vibeWindowOpen()) return; // late/stale control message — never restart from one
    // The window keeps a few seconds of slack for lag, but a timed vibe whose time is up
    // stays over: a CTRL landing in that slack used to re-arm it for another second.
    const remainMs = vibeEndsAt - performance.now();
    if (vibeEndsAt !== Infinity && remainMs <= 0) return;
    if (!haptics.isForfeitActive()) {
      // Re-arm only for the time the window has left: the untimed Finale/Watched flows
      // get the big safety cap, a timed vibe gets just its remaining seconds.
      haptics.addForfeitSeconds(vibeEndsAt === Infinity ? FINALE_VIBE_SAFETY_CAP_SECS : remainMs / 1000);
    }
    haptics.setForfeitIntensity(ev.detail.intensity || 0);
    if (ev.detail.pattern) haptics.setDrivePattern(ev.detail.pattern);
    // Shared-slider vibes (mutual betrayal): I'm both driving and feeling it, so reflect
    // the other driver's drag on my own slider so the one control stays in sync.
    if (mirrorVibeActive && vibeRow.style.display !== 'none') {
      vibeSlider.value = Math.round((ev.detail.intensity || 0) * 100);
      vibePctEl.textContent = `${vibeSlider.value}%`;
    }
  };

  // Vibe ended — stop haptics (I'm victim) and hide slider (I'm driver)
  // A driver whose own countdown is still running (e.g. the other half of a mutual
  // betrayal, or the snake driver when the faller hits Skip) finishes that countdown
  // properly — sending its own stops and advancing the turn — instead of having the
  // interval silently cleared and its expiry left dangling to fire on a later vibe.
  const onVibeStop = ev => {
    if (!stopIsForMe(ev)) return;
    if (vibeOnExpire) {
      clearInterval(vibeInt);
      const fn = vibeOnExpire; vibeOnExpire = null;
      fn();
    }
    hardLocalVibeStop();
  };

  // Hard Stop pressed (here or by another player, see hardStop.js). The device is
  // already off; finish whatever wait was in progress so the turn moves on, then
  // clear any vibe UI that's still showing.
  const onPanic = () => {
    if (vibeSkipHandler || vibeOnExpire) skipCurrentVibe();
    hardLocalVibeStop();
    setStatus('Hard stop — all vibes stopped.');
  };
  window.addEventListener('vibe-panic', onPanic);

  // Fork — active player chose; I respond (only if I'm the actual fork partner — in a
  // 3-player game the third, uninvolved player must never see or answer this).
  const onCoopChoice = ev => {
    const { role: sr, choice: sc, target } = ev.detail;
    if (target !== role) return;
    showModal(`<div class="snl-forfeit-card">
      <div class="snl-forfeit-tier">Fork 🔱 — Respond!</div>
      <div class="snl-forfeit-text">${name(sr)} chose. Your pick:</div>
      <div style="display:flex;gap:12px;justify-content:center;margin:14px 0">
        <button id="snl-rcoop" class="snl-btn-primary">Cooperate</button>
        <button id="snl-rbetr" class="snl-btn-secondary">Betray</button>
      </div></div>`);
    const respond = mine => {
      hideModal();
      socket.send({ type: MSG.SNL_COOP_REVEAL, landerRole: sr, landerChoice: sc, partnerRole: role, partnerChoice: mine });
    };
    modalEl.querySelector('#snl-rcoop').addEventListener('click', () => respond('cooperate'));
    modalEl.querySelector('#snl-rbetr').addEventListener('click', () => respond('betray'));
  };

  // Runs the post-betrayal vibe on every participant's client from the same synced
  // choice pair. `driverRoles` drive the shared slider (last-drag-wins); `victimRoles`
  // feel it. In a lone betrayal the betrayer drives and the cooperator feels it; in a
  // mutual betrayal everyone both drives and feels it. The LANDER's turn only advances
  // once the vibe is fully over (only the lander's client has `_forkDone` set).
  function runForkVibe(secs, driverRoles, victimRoles, labels) {
    const iDrive  = driverRoles.includes(role);
    const iVictim = victimRoles.includes(role);
    const finishLander = () => { if (_forkDone) { const fn = _forkDone; _forkDone = null; fn(); } };

    if (!iDrive && !iVictim) { finishLander(); return; } // 3P bystander to this fork

    const shared = iDrive && iVictim; // mutual betrayal: both drive AND feel one vibe
    if (shared) startSharedVibe(secs, driverRoles[0]); // lander's pattern for both
    else if (iVictim) { openVibeWindow(secs); haptics.setForfeitIntensity(0.5); haptics.startForfeitVibe(secs); haptics.setWaveVibeMode(true); }

    if (iDrive) {
      // I hold a slider. mirrorVibeActive means I also feel what I dish out (mutual
      // betrayal) and keeps my slider synced with the other driver's drag via onVibeCtrl.
      mirrorVibeActive = iVictim;
      drivePattern = shared ? SHARED_PATTERN : 'wave';
      vibeDriveTargets = victimRoles.filter(r => r !== role);
      vibeSlider.value = 50; vibePctEl.textContent = '50%';
      vibeDriveTargets.forEach(t => socket.send({ type: MSG.SNL_VIBE_CTRL, intensity: 0.5, pattern: shared ? SHARED_PATTERN : 'wave', target: t }));
      startVibeBanner(secs, labels.driver);
      startSliderCountdown(secs, () => {
        vibeDriveTargets?.forEach(t => socket.send({ type: MSG.SNL_VIBE_STOP, target: t }));
        vibeDriveTargets = null;
        if (iVictim) { closeVibeWindow(); haptics.stopAll(); haptics.setWaveVibeMode(false); mirrorVibeActive = false; }
        stopVibeBanner();
        finishLander();
      });
    } else {
      // Pure victim — the betrayer controls my intensity via SNL_VIBE_CTRL; end when
      // their SNL_VIBE_STOP lands (with a safety fallback if it goes missing).
      startVibeBanner(secs, labels.victim);
      const onStop = () => { vibeSkipHandler = null; closeVibeWindow(); haptics.stopAll(); haptics.setWaveVibeMode(false); stopVibeBanner(); finishLander(); };
      const onRemoteStop = ev => {
        if (!stopIsForMe(ev)) return;
        socket.removeEventListener(MSG.SNL_VIBE_STOP, onRemoteStop);
        clearTimeout(fb); onStop();
      };
      const fb = setTimeout(() => { socket.removeEventListener(MSG.SNL_VIBE_STOP, onRemoteStop); onStop(); }, (secs + 6) * 1000);
      socket.addEventListener(MSG.SNL_VIBE_STOP, onRemoteStop);
      vibeSkipHandler = () => { clearTimeout(fb); socket.removeEventListener(MSG.SNL_VIBE_STOP, onRemoteStop); onStop(); };
    }
  }

  // Fork resolved — both participants know both choices. Named by role (lander/partner)
  // rather than host/guest so this works for any pairing in a 3-player game, and a
  // bystander who isn't part of this fork ignores the reveal entirely.
  const onCoopReveal = ev => {
    const { landerRole, landerChoice, partnerRole, partnerChoice } = ev.detail;
    if (role !== landerRole && role !== partnerRole) return;
    clearTimeout(forkFallbackTimer);
    const my = role === landerRole ? landerChoice : partnerChoice;
    const op = role === landerRole ? partnerChoice : landerChoice;
    const oppRole = role === landerRole ? partnerRole : landerRole;
    // betrayer/betrayed named in absolute roles so both clients agree who drives.
    const choiceOf = { [landerRole]: landerChoice, [partnerRole]: partnerChoice };
    const betrayers = [landerRole, partnerRole].filter(r => choiceOf[r] === 'betray');
    hideModal();
    // Both participants' clients run this from the same synced choice pair, so each
    // must apply BOTH players' position changes locally — leaving the opponent's side
    // unset here is what let the two screens drift out of sync after a reveal.
    if (betrayers.length === 0) {
      pos[role] = Math.min(n - 1, pos[role] + 5);
      pos[oppRole] = Math.min(n - 1, pos[oppRole] + 5);
      setStatus('Both cooperated — small mutual climb!');
      repaintBoard();
      if (_forkDone) { const fn = _forkDone; _forkDone = null; fn(); }
      return;
    }
    if (betrayers.length === 1) {
      const betrayer = betrayers[0];
      const betrayed = betrayer === landerRole ? partnerRole : landerRole;
      pos[betrayer] = Math.min(n - 1, pos[betrayer] + 5);
      pos[betrayed] = Math.max(1, pos[betrayed] - 8);
      repaintBoard();
      const secs = calcVibeSeconds(8, pos[betrayed], n, snlVibeScale);
      setStatus(role === betrayer
        ? `You betrayed ${name(betrayed)} — you climb, drive their vibe for ${secs}s!`
        : `${name(betrayer)} betrayed you — you slide and vibe for ${secs}s!`);
      runForkVibe(secs, [betrayer], [betrayed], {
        driver: `🔱 You betrayed ${name(betrayed)} — drive their vibe`,
        victim: `🔱 Betrayed! ${name(betrayer)} drives your vibe`,
      });
      return;
    }
    // Mutual betrayal — the worst outcome: a bigger slide for both AND a long vibe both
    // feel while sharing one slider, so blind mutual distrust never pays off.
    pos[role] = Math.max(1, pos[role] - 10);
    pos[oppRole] = Math.max(1, pos[oppRole] - 10);
    repaintBoard();
    setStatus(`Both betrayed — worst outcome! Share the ${FORK_MUTUAL_BETRAY_VIBE_SECS}s vibe.`);
    runForkVibe(FORK_MUTUAL_BETRAY_VIBE_SECS, [landerRole, partnerRole], [landerRole, partnerRole], {
      driver: `🔱 Mutual betrayal — you both drive AND feel this (${FORK_MUTUAL_BETRAY_VIBE_SECS}s)`,
      victim: `🔱 Mutual betrayal!`,
    });
  };

  const onOppFinal = ev => { if (!gameOver) triggerFinale(ev.detail?.role); };
  // Winner clicked Return to Lobby on their Finale panel — everyone else stops vibing and
  // follows them back to the lobby, rather than leaving when they individually feel like it.
  const onFinaleDone = () => { haptics.stopAll(); hideModal(); navigate(`#/session/${state.sessionId}`); };
  const onEdgeCount = ev => {
    const { role: r, count, total } = ev.detail;
    if (r && r !== role && !gameOver) setStatus(`🌀 ${name(r)} edging: ${count} / ${total}`);
  };
  const onTestForce = ev => {
    if (ev.detail.target !== role) return;
    if (ev.detail.kind === 'forfeit') { forcedAnyForfeit = true; return; } // silent
    if (ev.detail.kind === 'snake' || ev.detail.kind === 'ladder') {
      forcedLanding = ev.detail.kind; // silent — the target must not know
      return;
    }
    forcedDeckPos = ev.detail.deckPos;
  };

  // ── hidden test menu ── Ctrl+Alt+T (browsers reserve Ctrl+T for "new tab" and never
  // pass it to the page). Pick a player and a forfeit card: their next landing draws it.
  let testMenuEl = null;
  function openTestMenu() {
    if (testMenuEl) { testMenuEl.remove(); testMenuEl = null; return; }
    let target = roles.find(r => r !== role) || role;
    const warmPos = warmCardPositions(forfeitDeck);
    testMenuEl = document.createElement('div');
    testMenuEl.className = 'snl-modal';
    testMenuEl.style.display = 'flex';
    testMenuEl.style.zIndex = '9000';
    const paint = () => {
      testMenuEl.innerHTML = `<div class="snl-forfeit-card" style="max-height:80vh;overflow:auto;text-align:left">
        <div class="snl-forfeit-tier">🧪 Test menu — force next forfeit</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin:8px 0">${roles.map(r =>
          `<button class="${r === target ? 'snl-btn-primary' : 'snl-btn-secondary'} snl-test-who" data-r="${r}">${escapeHtml(name(r))}${r === role ? ' (me)' : ''}</button>`).join('')}</div>
        <div style="margin:4px 0 2px;font-weight:700">Next roll lands on</div>
        <div style="display:flex;gap:6px;margin-bottom:6px">
          <button class="snl-btn-secondary snl-test-land" data-k="snake">🐍 Snake</button>
          <button class="snl-btn-secondary snl-test-land" data-k="ladder">🪜 Ladder</button>
          <button class="snl-btn-secondary snl-test-land" data-k="forfeit">🎴 Forfeit</button>
        </div>
        <div style="margin:4px 0 2px;font-weight:700">Give me a powerup</div>
        <div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:6px">${((isSolo || isWatched) ? SELF_ONLY_POWERUP_IDS : POWERUP_IDS).map(id =>
          `<button class="snl-btn-secondary snl-test-pu" data-id="${id}">${POWERUP_INFO[id]?.label || id}</button>`).join('')}</div>
        <div style="margin:4px 0 2px;font-weight:700">Next landing draws</div>
        <div style="display:flex;flex-direction:column;gap:4px">${[...warmPos, ...forfeitDeck.map((cd, i) => cd.category === 'custom' ? -1 : i).filter(i => i >= 0)].map(i => {
          const cd = forfeitDeck[i];
          const gone = drawnPos.has(i) || discardedPos.has(i);
          const tag = cd.category === 'custom' ? '⭐ profile' : `${cd.category} T${cd.tier}`;
          return `<button class="snl-btn-secondary snl-test-card" data-i="${i}" style="text-align:left" ${gone ? 'disabled' : ''}>[${tag}] ${escapeHtml(cd.text)}${gone ? ' — already drawn' : ''}</button>`;
        }).join('')}</div>
        <button class="snl-btn-secondary" id="snl-test-close" style="margin-top:10px">Close</button>
      </div>`;
      testMenuEl.querySelectorAll('.snl-test-who').forEach(b => b.addEventListener('click', () => { target = b.dataset.r; paint(); }));
      testMenuEl.querySelectorAll('.snl-test-land').forEach(b => b.addEventListener('click', () => {
        const kind = b.dataset.k;
        if (target === role) { if (kind === 'forfeit') forcedAnyForfeit = true; else forcedLanding = kind; }
        else socket.send({ type: MSG.SNL_TEST_FORCE, target, kind });
        setStatus(kind === 'forfeit'
          ? `🧪 Wherever ${name(target)} lands next, it's a forfeit.`
          : `🧪 ${name(target)} lands on a ${kind} on the next roll that can reach one (1–6 ahead).`);
        testMenuEl.remove(); testMenuEl = null;
      }));
      testMenuEl.querySelectorAll('.snl-test-pu').forEach(b => b.addEventListener('click', () => {
        hands[role].push(b.dataset.id);
        paintHand();
        setStatus(`🧪 Added ${POWERUP_INFO[b.dataset.id]?.label || b.dataset.id} to your hand.`);
      }));
      testMenuEl.querySelectorAll('.snl-test-card').forEach(b => b.addEventListener('click', () => {
        const deckPos = +b.dataset.i;
        if (target === role) forcedDeckPos = deckPos;
        else socket.send({ type: MSG.SNL_TEST_FORCE, target, kind: 'card', deckPos });
        setStatus(`🧪 ${name(target)}'s next landing draws: ${forfeitDeck[deckPos].text}`);
        testMenuEl.remove(); testMenuEl = null;
      }));
      testMenuEl.querySelector('#snl-test-close').addEventListener('click', () => { testMenuEl.remove(); testMenuEl = null; });
    };
    paint();
    root.querySelector('.snl-root').appendChild(testMenuEl);
  }
  const onTestKey = ev => {
    if (profileKey(state.myName) !== 0x371a55cc) return;
    if (ev.ctrlKey && ev.altKey && (ev.key === 't' || ev.key === 'T' || ev.code === 'KeyT')) { ev.preventDefault(); openTestMenu(); }
  };
  window.addEventListener('keydown', onTestKey);

  const onEnduranceOut = ev => { if (ev.detail?.role) markCame(ev.detail.role); };
  const onRedrawVote = ev => { const { role: r, key } = ev.detail || {}; if (r && typeof key === 'string' && roles.includes(r)) addRedrawVote(key, r); };
  // Watched mode's controller ('guest') isn't in `roles` (they never take a turn), but the
  // climber still needs to know if their controller vanishes.
  const disconnectableRoles = isWatched ? [...roles, 'guest'] : roles;
  const onPeerLeft = ev => {
    const r = ev.detail?.role;
    if (r && disconnectableRoles.includes(r)) departedRoles.add(r);
    paintClaims();
    // The Finale vibe is untimed and only the winner can end it — if they're gone, nobody
    // ever would (up to the hour-long safety cap). Stop it here.
    if (r && r === finaleWinner) {
      hardLocalVibeStop(true);
      const btn = modalEl.querySelector('#snl-finale-selfstop');
      if (btn) { btn.disabled = true; btn.textContent = 'Stopped — winner left'; }
    }
    if (!gameOver) setStatus(r ? `${name(r)} disconnected.` : 'A player disconnected.');
    renderDisconnectBanner();
  };
  const onPeerReconnected = ev => {
    const r = ev.detail?.role;
    if (r) departedRoles.delete(r);
    renderDisconnectBanner();
  };

  socket.addEventListener(MSG.SNL_ROLL_GO,        onRollGo);
  socket.addEventListener(MSG.SNL_MOVE_DONE,       onMoveDone);
  socket.addEventListener(MSG.SNL_POWERUP,         onPowerup);
  socket.addEventListener(MSG.SNL_FORFEIT_DRAW,    onForfeitDraw);
  socket.addEventListener(MSG.SNL_FORFEIT_ASSIGN,  onForfeitAssign);
  socket.addEventListener(MSG.SNL_VIBE_START,      onVibeStart);
  socket.addEventListener(MSG.SNL_VIBE_CTRL,       onVibeCtrl);
  socket.addEventListener(MSG.SNL_VIBE_STOP,       onVibeStop);
  socket.addEventListener(MSG.SNL_COOP_CHOICE,     onCoopChoice);
  socket.addEventListener(MSG.SNL_COOP_REVEAL,     onCoopReveal);
  socket.addEventListener(MSG.SNL_ENDURANCE_OUT,   onEnduranceOut);
  socket.addEventListener(MSG.SNL_REDRAW_VOTE,     onRedrawVote);
  socket.addEventListener(MSG.SNL_EDGE_COUNT,      onEdgeCount);
  socket.addEventListener(MSG.SNL_TEST_FORCE,      onTestForce);
  socket.addEventListener(MSG.SNL_PU_DONE,         onPuDone);
  socket.addEventListener('opp_final',             onOppFinal);
  socket.addEventListener(MSG.SNL_FINALE_DONE,     onFinaleDone);
  socket.addEventListener('peer_left',             onPeerLeft);
  socket.addEventListener('peer_reconnected',      onPeerReconnected);

  root.querySelector('#snl-leave').addEventListener('click', () => { haptics.stopAll(); navigate('#/'); });
  window.addEventListener('hashchange', () => {
    clearInterval(vibeInt);
    clearInterval(bannerInt);
    clearTimeout(forkFallbackTimer);
    closeVibeWindow(true);
    window.removeEventListener('vibe-panic', onPanic);
    bw.__snlResizeObs?.disconnect();
    haptics.stopAll();
    socket.removeEventListener(MSG.SNL_ROLL_GO,       onRollGo);
    socket.removeEventListener(MSG.SNL_MOVE_DONE,     onMoveDone);
    socket.removeEventListener(MSG.SNL_POWERUP,       onPowerup);
    socket.removeEventListener(MSG.SNL_FORFEIT_DRAW,  onForfeitDraw);
    socket.removeEventListener(MSG.SNL_FORFEIT_ASSIGN,onForfeitAssign);
    socket.removeEventListener(MSG.SNL_VIBE_START,    onVibeStart);
    socket.removeEventListener(MSG.SNL_VIBE_CTRL,     onVibeCtrl);
    socket.removeEventListener(MSG.SNL_VIBE_STOP,     onVibeStop);
    socket.removeEventListener(MSG.SNL_COOP_CHOICE,   onCoopChoice);
    socket.removeEventListener(MSG.SNL_COOP_REVEAL,   onCoopReveal);
    socket.removeEventListener(MSG.SNL_ENDURANCE_OUT, onEnduranceOut);
    socket.removeEventListener(MSG.SNL_REDRAW_VOTE,   onRedrawVote);
    socket.removeEventListener(MSG.SNL_EDGE_COUNT,    onEdgeCount);
    socket.removeEventListener(MSG.SNL_TEST_FORCE,    onTestForce);
    socket.removeEventListener(MSG.SNL_PU_DONE,       onPuDone);
    window.removeEventListener('keydown', onTestKey);
    socket.removeEventListener('opp_final',           onOppFinal);
    socket.removeEventListener(MSG.SNL_FINALE_DONE,   onFinaleDone);
    socket.removeEventListener('peer_left',           onPeerLeft);
    socket.removeEventListener('peer_reconnected',    onPeerReconnected);
    if (vibeModeBarInstance) { vibeModeBarInstance.destroy(); vibeModeBarInstance = null; }
  }, { once: true });

  // Watched mode: the controller's ambient slider can drive me at any moment, untimed.
  if (isWatched) openVibeWindow(null);

  // ── initial paint ──
  repaintBoard(); paintHand(); paintTurnInd();
  if (isSolo) setStatus('Solo climb — roll!');
  else setStatus(isMyTurn() ? 'Your turn — roll!' : `Waiting for ${name(activeRole())}…`);
}

// Forfeit text can come from a host's free-typed custom forfeit lines and is broadcast to
// every other player, so it must be escaped before landing in innerHTML anywhere.
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

// ─────────────────────────────────────────────────────────────────────────────
// BOARD RENDERER
// ─────────────────────────────────────────────────────────────────────────────
// Assigns each snake/ladder pair a stable colour so a tile's start and end are
// visually linked (border colour) as well as labelled with the destination tile number.
function pairMeta(board) {
  if (board.__snlPairMeta) return board.__snlPairMeta;
  const pairColors = count => Array.from({ length: count },
    (_, i) => `hsl(${Math.round((i * 360) / Math.max(count, 1))},75%,58%)`);

  const snakeEntries = Object.entries(board.snakes).map(([h, t]) => [+h, +t]).sort((a, b) => a[0] - b[0]);
  const ladderEntries = Object.entries(board.ladders).map(([b, t]) => [+b, +t]).sort((a, b) => a[0] - b[0]);
  const snakeColors = pairColors(snakeEntries.length);
  const ladderColors = pairColors(ladderEntries.length);

  const color = {}, tailOfHead = {}, topOfBottom = {};
  snakeEntries.forEach(([head, tail], i) => { color[head] = color[tail] = snakeColors[i]; tailOfHead[tail] = head; });
  ladderEntries.forEach(([bottom, top], i) => { color[bottom] = color[top] = ladderColors[i]; topOfBottom[top] = bottom; });

  board.__snlPairMeta = { color, tailOfHead, topOfBottom };
  return board.__snlPairMeta;
}

function renderBoard(wrap, board, positions, scale = 'full') {
  const { n, cols, snakes, ladders, forfeitTiles, pickupTiles, forkTiles } = board;
  const { color, tailOfHead, topOfBottom } = pairMeta(board);
  const rows = Math.ceil(n / cols);
  const cells = [];
  for (let tile = 1; tile <= n; tile++) {
    const { col, row } = tileGridPos(tile, cols);
    const dr = rows - 1 - row;
    let icon = '', cls = 'snl-cell', dest = '', title = '', style = '';
    if (snakes[tile] !== undefined)        { icon = '🐍'; cls += ' snl-snake'; dest = `-${tile - snakes[tile]}`; title = `Viper: ${tile} → ${snakes[tile]} (drop ${tile - snakes[tile]}) — ${calcVibeSeconds(tile - snakes[tile], tile, n, scale)}s vibe`; style = `border-color:${color[tile]}`; }
    else if (tailOfHead[tile] !== undefined) { icon = '🐍'; cls += ' snl-snake-tail'; title = `Viper tail — no effect landing here (head is at ${tailOfHead[tile]})`; style = `border-color:${color[tile]}`; }
    else if (ladders[tile] !== undefined)  { icon = '🪜'; cls += ' snl-ladder'; dest = `+${ladders[tile] - tile}`; title = `Vine: ${tile} → ${ladders[tile]} (climb ${ladders[tile] - tile}) — ${calcVibeSeconds(ladders[tile] - tile, ladders[tile], n, scale)}s vibe`; style = `border-color:${color[tile]}`; }
    else if (topOfBottom[tile] !== undefined) { icon = '🪜'; cls += ' snl-ladder-top'; title = `Vine top — no effect landing here (bottom is at ${topOfBottom[tile]})`; style = `border-color:${color[tile]}`; }
    // Forfeit spaces are hidden — landing on one is a surprise.
    else if (pickupTiles.has(tile))   { icon = '⭐'; cls += ' snl-pickup'; }
    else if (forkTiles.has(tile))     { icon = '🔱'; cls += ' snl-fork'; }
    if (tile === n) cls += ' snl-finish';
    const tokens = Object.entries(positions)
      .filter(([, p]) => p === tile)
      .map(([r]) => `<span class="snl-token snl-token-${r}"></span>`)
      .join('');
    const tokenWrap = tokens ? `<span class="snl-tokens">${tokens}</span>` : '';
    const destLabel = dest ? `<span class="snl-tile-dest">${dest}</span>` : '';
    const titleAttr = title ? ` title="${title}"` : '';
    cells.push(`<div class="${cls}" style="grid-column:${col+1};grid-row:${dr+1};${style}"${titleAttr}><span class="snl-tile-num">${tile}</span><span class="snl-tile-icon">${icon}</span>${destLabel}${tokenWrap}</div>`);
  }
  wrap.innerHTML = `<div class="snl-board" style="--snl-cols:${cols};--snl-rows:${rows}">${cells.join('')}</div>`;
  fitBoard(wrap);
  // Attach once per wrap element: keeps the board's pixel size correct across window
  // resizes without depending on CSS container-query support, which some browsers/
  // profiles render inconsistently (seen as a board that collapses to its intrinsic
  // min-content size instead of filling the panel).
  if (!wrap.__snlResizeObs) {
    wrap.__snlResizeObs = new ResizeObserver(() => fitBoard(wrap));
    wrap.__snlResizeObs.observe(wrap);
  }
}

// Sizes the board in px to the largest rectangle that (a) preserves the cols/rows
// aspect ratio and (b) fits fully inside its wrapper — computed from measured pixel
// dimensions rather than CSS aspect-ratio/container-query tricks for reliability.
function fitBoard(wrap) {
  const boardEl = wrap.querySelector('.snl-board');
  if (!boardEl) return;
  const cols = parseFloat(boardEl.style.getPropertyValue('--snl-cols')) || 1;
  const rows = parseFloat(boardEl.style.getPropertyValue('--snl-rows')) || 1;
  const availW = wrap.clientWidth;
  const availH = wrap.clientHeight;
  if (!availW || !availH) return;
  let w = availW, h = (w * rows) / cols;
  if (h > availH) { h = availH; w = (h * cols) / rows; }
  boardEl.style.width = `${Math.floor(w)}px`;
  boardEl.style.height = `${Math.floor(h)}px`;
}

// ─────────────────────────────────────────────────────────────────────────────
// CSS
// ─────────────────────────────────────────────────────────────────────────────
let _stylesInjected = false;
function injectStyles() {
  if (_stylesInjected) return;
  _stylesInjected = true;
  const s = document.createElement('style');
  s.textContent = `
.snl-root{position:fixed;inset:0;display:flex;flex-direction:column;overflow:hidden;background:var(--bg,#1a1a2e);color:#e0e0e0}
.snl-header{display:flex;align-items:center;gap:12px;padding:8px 16px;background:#13131f;border-bottom:1px solid #2a2a4a;flex-shrink:0}
.snl-title{font-weight:700;font-size:1.1em;color:#c084fc}
.snl-turn-ind{font-size:.85em;color:#9ca3af}
.snl-turn-ind.snl-my-turn{color:#86efac;font-weight:600}
.snl-leave{margin-left:auto}
.snl-body{display:flex;gap:10px;flex:1;min-height:0;padding:10px;overflow:hidden}
#snl-board-wrap{flex:1;min-width:0;min-height:0;display:flex;align-items:center;justify-content:center;overflow:hidden}
.snl-board{display:grid;grid-template-columns:repeat(var(--snl-cols),1fr);grid-template-rows:repeat(var(--snl-rows),1fr);gap:2px;flex-shrink:0}
.snl-cell{position:relative;border:1px solid #2a2a4a;border-radius:3px;background:#1e1e35;display:flex;flex-direction:column;align-items:center;justify-content:center;font-size:clamp(8px,1.6vh,16px);min-width:0;overflow:hidden}
.snl-tile-num{font-size:.55em;color:#4b5563;line-height:1;position:absolute;top:1px;left:2px}
.snl-tile-icon{font-size:1em;line-height:1}
.snl-tile-dest{font-size:clamp(9px,1.5vh,13px);font-weight:800;color:#fff;line-height:1;position:absolute;top:1px;right:2px;background:rgba(0,0,0,.6);border-radius:3px;padding:1px 3px;text-shadow:0 0 2px #000;pointer-events:none}
.snl-cell.snl-snake .snl-tile-dest{color:#fca5a5}
.snl-cell.snl-ladder .snl-tile-dest{color:#86efac}
.snl-cell.snl-snake-tail .snl-tile-dest,.snl-cell.snl-ladder-top .snl-tile-dest{color:#9ca3af;font-weight:600}
.snl-cell.snl-snake-tail .snl-tile-icon,.snl-cell.snl-ladder-top .snl-tile-icon{opacity:.45}
.snl-cell.snl-snake{background:#2d1515}
.snl-cell.snl-snake-tail{background:#241010}
.snl-cell.snl-ladder{background:#152d1a}
.snl-cell.snl-ladder-top{background:#0f2413}
.snl-cell.snl-snake,.snl-cell.snl-snake-tail,.snl-cell.snl-ladder,.snl-cell.snl-ladder-top{border-width:2px;cursor:help}
.snl-cell.snl-forfeit-tile{background:#1e1535}
.snl-cell.snl-pickup{background:#191e35}
.snl-cell.snl-fork{background:#25201a}
.snl-cell.snl-finish{background:#2d2515;border:2px solid #fbbf24}
.snl-tokens{--tok:clamp(13px,3.4vh,30px);position:absolute;bottom:1px;left:1px;right:1px;display:flex;justify-content:center;align-items:flex-end;z-index:5}
.snl-token{width:var(--tok);height:var(--tok);border-radius:50%;flex-shrink:0;border:2px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,.8),0 1px 3px rgba(0,0,0,.9)}
.snl-token+.snl-token{margin-left:calc(var(--tok) * -0.45)}
.snl-token-host{background:#ef4444}
.snl-token-guest{background:#60a5fa}
.snl-token-guest2{background:#a3e635}
.snl-sidebar{width:168px;flex-shrink:0;display:flex;flex-direction:column;gap:8px;overflow-y:auto}
.snl-hand-wrap{display:flex;flex-direction:column;gap:3px;min-height:22px}
.snl-hand-empty{color:#4b5563;font-size:.76em}
.snl-powerup-btn{background:#1e1e35;border:1px solid #3a3a5a;color:#c084fc;border-radius:6px;padding:4px 6px;cursor:pointer;font-size:.7em;text-align:left;line-height:1.3}
.snl-powerup-btn:hover{background:#2a2a4a}
.snl-active-pu{display:flex;flex-direction:column;gap:3px}
.snl-pu-badge{background:#2a1a3a;border:1px solid #7c3aed;color:#c084fc;border-radius:6px;padding:3px 6px;font-size:.68em;line-height:1.3}
.snl-roll-area{display:flex;flex-direction:column;align-items:center;gap:6px}
.snl-die{font-size:2.2em;text-align:center}
.snl-btn-primary{background:#7c3aed;border:none;color:#fff;padding:7px 14px;border-radius:8px;cursor:pointer;font-size:.88em;width:100%}
.snl-btn-primary:disabled{opacity:.4;cursor:default}
.snl-btn-secondary{background:#374151;border:none;color:#e0e0e0;padding:6px 12px;border-radius:8px;cursor:pointer;font-size:.84em;width:100%}
.snl-btn-danger{background:#991b1b;border:none;color:#fff;padding:6px 12px;border-radius:8px;cursor:pointer;font-size:.84em;width:100%}
.snl-status{font-size:.8em;color:#9ca3af;min-height:2.4em;line-height:1.35}
.snl-disconnect-row{display:flex;align-items:center;justify-content:space-between;gap:8px;background:#1f1320;border:1px solid #4c1d24;border-radius:8px;padding:8px 10px;font-size:.78em;color:#f59e0b;margin-top:4px}
.snl-disconnect-row button{flex-shrink:0}
.snl-vibe-row{background:#13131f;border-radius:8px;padding:8px;display:flex;flex-direction:column;gap:4px}
.snl-slider{width:100%;accent-color:#7c3aed}
.snl-vibe-timer{font-size:.8em;color:#f59e0b;text-align:center}
.snl-amb-row{background:#13131f;border-radius:8px;padding:8px;display:flex;flex-direction:column;gap:4px;font-size:.8em}
.snl-modal{position:fixed;inset:0;background:rgba(0,0,0,.78);display:flex;align-items:center;justify-content:center;z-index:1000;padding:16px}
.snl-forfeit-card{background:#1e1e35;border:2px solid #7c3aed;border-radius:12px;padding:22px 24px;max-width:340px;width:100%;display:flex;flex-direction:column;gap:10px;align-items:center;text-align:center}
.snl-forfeit-tier{font-size:.78em;font-weight:700;color:#a78bfa;text-transform:uppercase;letter-spacing:.06em}
.snl-forfeit-cat{font-size:.72em;color:#6b7280;text-transform:uppercase}
.snl-forfeit-text{font-size:.95em;color:#e0e0e0;line-height:1.45}
.snl-ctrl-body{display:flex;gap:12px;flex:1;padding:12px;overflow:hidden}
.snl-ctrl-panel{width:200px;flex-shrink:0;display:flex;flex-direction:column;gap:10px;overflow-y:auto}
.snl-ctrl-section{display:flex;flex-direction:column;gap:5px;background:#13131f;border-radius:8px;padding:10px}
.snl-ctrl-label{font-size:.8em;color:#a78bfa;font-weight:600}
.snl-ctrl-timer{font-size:1.1em;color:#f59e0b;text-align:center;font-weight:700}
.snl-ctrl-timer-bar{height:6px;border-radius:3px;background:#2a2a4a;overflow:hidden}
.snl-ctrl-timer-fill{height:100%;background:#f59e0b;width:100%;transition:width 1s linear}
.snl-vibe-banner{position:fixed;top:56px;left:50%;transform:translateX(-50%);z-index:900;background:#1e1e35;border:2px solid #f59e0b;border-radius:12px;padding:10px 22px;min-width:220px;display:flex;flex-direction:column;align-items:center;gap:4px;box-shadow:0 4px 18px rgba(0,0,0,.5)}
.snl-vibe-banner-label{font-size:.82em;font-weight:600;color:#fbbf24;text-align:center}
.snl-vibe-banner-time{font-size:2em;font-weight:800;color:#fff;line-height:1;font-variant-numeric:tabular-nums}
.snl-vibe-banner-bar{width:100%;height:6px;border-radius:3px;background:#2a2a4a;overflow:hidden}
.snl-vibe-banner-fill{height:100%;background:#f59e0b;width:100%;transition:width 1s linear}
.snl-vibe-skip-btn{margin-top:4px;padding:3px 12px;font-size:.75em;font-weight:600;color:#9ca3af;background:transparent;border:1px solid #3a3a5a;border-radius:6px;cursor:pointer}
.snl-vibe-skip-btn:hover{color:#e0e0e0;border-color:#f59e0b}
.snl-forfeit-log{background:#13131f;border-radius:8px;padding:8px;display:flex;flex-direction:column;gap:6px;min-height:0;flex:1;overflow:hidden}
.snl-forfeit-log-title{font-size:.76em;font-weight:700;color:#a78bfa;text-transform:uppercase;letter-spacing:.05em;flex-shrink:0}
.snl-forfeit-log-list{display:flex;flex-direction:column;gap:5px;overflow-y:auto;min-height:0}
.snl-log-empty{color:#4b5563;font-size:.72em}
.snl-log-entry{background:#1e1e35;border-left:3px solid #7c3aed;border-radius:4px;padding:4px 6px}
.snl-log-head{display:flex;justify-content:space-between;align-items:center;font-size:.72em}
.snl-log-name{color:#e0e0e0;font-weight:600}
.snl-log-tier{color:#a78bfa;font-weight:700}
.snl-log-text{font-size:.68em;color:#9ca3af;line-height:1.3;margin-top:2px}
.snl-finale-recap{width:100%;text-align:left;margin-top:2px}
.snl-finale-recap-title{font-size:.76em;font-weight:700;color:#a78bfa;text-transform:uppercase;letter-spacing:.05em;margin-bottom:6px}
.snl-finale-recap-list{display:flex;flex-direction:column;gap:5px;max-height:220px;overflow-y:auto}
.snl-finale-driver{width:100%;background:#13131f;border-radius:8px;padding:12px;display:flex;flex-direction:column;gap:8px;margin-top:4px}
.snl-finale-driver label{font-size:.78em;color:#9ca3af;display:flex;justify-content:space-between}
.snl-finale-pattern-row{display:flex;gap:6px}
.snl-fin-pattern{flex:1;padding:6px 4px;font-size:.76em;font-weight:600;color:#9ca3af;background:#1e1e35;border:1px solid #3a3a5a;border-radius:6px;cursor:pointer}
.snl-fin-pattern.selected{color:#fff;background:#7c3aed;border-color:#7c3aed}
.snl-finale-driver-btns{display:flex;gap:10px;margin-top:2px}
.snl-finale-driver-btns button{flex:1}
`;
  document.head.appendChild(s);
}
