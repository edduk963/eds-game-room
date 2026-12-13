import { socket } from '../net/socket.js';
import { state } from '../state.js';
import { navigate } from '../main.js';
import { MSG } from '../shared/messages.js';
import * as haptics from '../haptics.js';
import { initEdgeMode } from '../game/edgeMode.js';
import { showEdgeReadyOverlay } from '../game/edgeAssignment.js';
import { initVibeBattery } from '../vibeBattery.js';
import { initVibeModeBar } from '../vibeModeBar.js';
import { TEST_SCRIPT } from '../game/kiwiniTestScript.js';
import { createKiwiniDealer, CLOTHES_START, END_GAME_AFTER, isEd, KIWINI_CARDS, CATEGORY_LABELS } from '../game/kiwiniGame.js';

const DICE_FACES = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

export function renderDice(root) {
  const playerCount = state.playerCount === 3 ? 3 : 2;
  const roles = playerCount === 3 ? ['host', 'guest', 'guest2'] : ['host', 'guest'];
  const myRole = state.role;
  const vibeRule = state.diceVibeRule === 'all_but_winner' ? 'all_but_winner' : 'lowest';
  // Kiwini: losers strip first (CLOTHES_START items each), then draw forfeit cards once naked.
  const kiwini = !!state.diceKiwini;
  const kiwiniDealer = kiwini ? createKiwiniDealer(state.seed) : null;
  // Kiwini vibes this long (20-minute cards) run in the background while play carries on,
  // with their own timer and intensity slider, instead of holding up the next round.
  const LONG_VIBE_SECS = 300;
  let longVibe = null;   // { endAt, mine } while one is running
  let longVibeInterval = null;
  // 20-minute cards are banked rather than started: { id, label, targets, holders, secs }.
  // Ids count up in draw order, which both clients share, so a claim names the same card.
  const claims = [];
  let claimSeq = 0;

  // Scripted test game (diceTest.js): the opponent is simulated here, rolls follow the script,
  // and nothing is sent over the network. In a real game `script` is null.
  const script = Array.isArray(state.diceScript) && kiwini ? state.diceScript : null;
  let scriptStep = 0;
  let currentStep = null;   // the step this round is playing
  const oppRole = roles.find(r => r !== myRole);
  const send = (msg) => { if (!script) socket.send(msg); };

  // Test mode (Ctrl+Alt+T, Kiwini only): for testing on two screens. The screen it was turned
  // on from plays the planned round order in kiwiniTestScript.js — before each round it sends
  // that round's plan (who loses, which card) to the other screen, so both deal the same card.
  // Both screens show a Test chip while it's on. After the last planned round, play is random.
  let testOn = false;
  let testDriver = false;   // this screen is running the script
  let testPlan = null;      // { loser, tieValue, picks: { role: { category, card } } } — next round only
  let scriptIdx = 0;

  // Rig panel (Ctrl+Alt+Y, Ed's screen — or the host's if nobody is called Ed): pick who loses
  // and, in Kiwini, which card each player draws if they lose. Uses the same plan as test mode;
  // the choice sticks round after round until it's changed, and closing the panel ends it.
  let rigOpen = false;
  const rig = { loser: null, cards: {} };   // loser: null (random) | role | 'tie'; cards: role → card index
  let rigCardFor = null;                    // whose card the list below is picking
  const rigOpenCats = new Set();            // categories expanded in the list

  // Kiwini: banked long vibes are owed for after the game. Finish game ends play on both
  // screens and opens the bank to claim.
  let finished = false;

  function nameFor(role) {
    const n = role === 'host' ? state.hostName : role === 'guest' ? state.guestName : state.guest2Name;
    return n || (role === 'host' ? 'Host' : role === 'guest' ? 'Guest' : 'Guest 2');
  }

  const losses = {};
  const rolls = {};
  const clothes = {};
  roles.forEach(r => { losses[r] = 0; rolls[r] = null; clothes[r] = CLOTHES_START; });

  let forfeitDuration = 0;
  let countdownInterval = null;
  let nextReadySent = false;
  const nextReadyRoles = new Set();
  let edgeModeInstance = null;
  let vibeBatteryInstance = initVibeBattery(root);
  let edgePaused = false;
  let savedHaptics = null;
  let diceRoundIndex = 0;
  let roundResolved = false;

  function forfeitSecondsForLoss(losses) {
    return 15 * Math.pow(2, losses);
  }

  const lossesHtml = roles.map((r, i) =>
    `${i > 0 ? '<span class="dice-losses-sep">|</span>' : ''}<span id="dice-losses-${r}">${escapeHtml(nameFor(r))}: 0 losses</span>`
  ).join('');

  const arenaHtml = roles.map((r, i) => `
        ${i > 0 ? '<div class="dice-vs">vs</div>' : ''}
        <div class="dice-player-col" data-role="${r}">
          <div class="dice-player-name">${escapeHtml(nameFor(r))}${r === myRole ? ' (you)' : ''}</div>
          <div class="dice-face" id="dice-face-${r}">?</div>
          <div class="dice-next-forfeit" id="dice-next-${r}">${kiwini ? clothesText(CLOTHES_START) : 'Next loss: 15s'}</div>
        </div>`).join('');

  root.innerHTML = `
    <div class="dice-root" id="dice-root">
      <div class="dice-header">
        <button class="ghost" id="dice-leave" style="padding:6px 14px;font-size:13px;">← Leave</button>
        <div class="dice-losses-display">${lossesHtml}</div>
        <span id="dice-test-chip" class="dice-test-chip" style="display:none" title="Test mode">🧪</span>
        ${kiwini ? '<button id="dice-finish-btn" class="ghost" style="font-size:13px;padding:6px 12px;">Finish game</button>' : ''}
        <button id="dice-vibe-btn" class="ghost" style="font-size:13px;padding:6px 12px;">${haptics.isConnected() ? '📳' : 'Connect Vibe'}</button>
      </div>

      ${state.diceScript && state.diceKiwini ? '<div id="dice-script-banner" class="dice-script-banner"></div>' : ''}
      <div id="dice-rig" class="dice-rig" style="display:none"></div>
      <div class="dice-arena${playerCount === 3 ? ' dice-arena-3' : ''}">${arenaHtml}</div>

      <div id="dice-roll-area">
        <button id="dice-roll-btn" class="dice-roll-btn">Roll</button>
        <div id="dice-roll-status" class="dice-roll-status"></div>
      </div>

      <div id="dice-finished" class="dice-finished" style="display:none">
        <div class="dice-finished-title">Game over</div>
        <div id="dice-finished-sub" class="dice-finished-sub"></div>
      </div>

      <div id="dice-claims" class="dice-claims" style="display:none"></div>

      <div id="dice-longvibe" class="dice-longvibe" style="display:none">
        <div class="dice-longvibe-label"><span id="dice-longvibe-who"></span> · <span id="dice-longvibe-left"></span>
          <button id="dice-longvibe-pause" class="ghost dice-claim-btn" style="margin-left:8px;">Pause</button></div>
        <div class="forfeit-slider-row">
          <span>Intensity</span>
          <input type="range" id="dice-longvibe-slider" min="0" max="100" value="100" style="flex:1;margin:0 12px;">
          <span id="dice-longvibe-pct">100%</span>
        </div>
      </div>

      <div id="dice-forfeit-area" style="display:none" class="dice-forfeit-area">
        <div id="dice-result-line" class="dice-result-line"></div>
        <div id="dice-kiwini-cards" class="dice-kiwini-cards"></div>
        <div class="dice-countdown-wrap" id="dice-countdown-wrap">
          <div class="dice-countdown-label" id="dice-countdown-label">Forfeit: 0s</div>
          <div class="dice-bar-wrap"><div class="dice-bar" id="dice-bar"></div></div>
          <div id="dice-countdown-num" class="dice-countdown-num">0</div>
        </div>
        <div class="forfeit-slider-row" id="dice-slider-row">
          <span>Intensity</span>
          <input type="range" id="dice-intensity-slider" min="0" max="100" value="100" style="flex:1;margin:0 12px;">
          <span id="dice-intensity-pct">100%</span>
        </div>
        <button id="dice-next-btn" class="dice-next-btn" style="display:none">Next Round</button>
      </div>
    </div>`;

  let vibeModeBarInstance = initVibeModeBar(root.querySelector('.dice-header'));

  const faceEls = {};
  const lossEls = {};
  const nextEls = {};
  roles.forEach(r => {
    faceEls[r] = root.querySelector(`#dice-face-${r}`);
    lossEls[r] = root.querySelector(`#dice-losses-${r}`);
    nextEls[r] = root.querySelector(`#dice-next-${r}`);
  });
  const rollArea = root.querySelector('#dice-roll-area');
  const rollBtn = root.querySelector('#dice-roll-btn');
  const rollStatus = root.querySelector('#dice-roll-status');
  const forfeitArea = root.querySelector('#dice-forfeit-area');

  function updateLossDisplays() {
    roles.forEach(r => {
      lossEls[r].textContent = `${nameFor(r)}: ${losses[r]} loss${losses[r] !== 1 ? 'es' : ''}`;
      nextEls[r].textContent = kiwini ? kiwiniStatus(r) : `Next loss: ${forfeitSecondsForLoss(losses[r])}s`;
    });
  }

  function allRolled() {
    return roles.every(r => rolls[r] !== null);
  }

  function resetRound() {
    roles.forEach(r => {
      rolls[r] = null;
      faceEls[r].textContent = '?';
      faceEls[r].className = 'dice-face';
    });
    nextReadySent = false;
    nextReadyRoles.clear();
    roundResolved = false;
    forfeitDuration = 0;
    rollBtn.disabled = false;
    rollBtn.textContent = 'Roll';
    rollStatus.textContent = '';
    rollArea.style.display = '';
    forfeitArea.style.display = 'none';
    const nextBtn = root.querySelector('#dice-next-btn');
    if (nextBtn) { nextBtn.style.display = 'none'; nextBtn.disabled = false; nextBtn.textContent = 'Next Round'; }
    root.querySelector('#dice-kiwini-cards').innerHTML = '';
    root.querySelector('#dice-intensity-slider').disabled = false;
    setVibeUiVisible(true);
    renderScriptBanner();
  }

  // Under each player's die: clothes left, then how close they are to end-game forfeits.
  function kiwiniStatus(r) {
    if (clothes[r] > 0) return clothesText(clothes[r]);
    const left = END_GAME_AFTER - kiwiniDealer.drawsFor(nameFor(r));
    return left > 0 ? `Naked — end-game forfeits after ${left} more` : 'Naked — end-game forfeits in';
  }

  function fmtTime(secs) {
    const s = Math.max(0, Math.ceil(secs));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  function renderScriptBanner() {
    const el = root.querySelector('#dice-script-banner');
    if (!el || !script) return;
    el.textContent = scriptStep < script.length
      ? `Test round ${scriptStep + 1}/${script.length}: ${script[scriptStep].note}`
      : 'Script finished — random rolls from here. Leave to end the test.';
  }

  // The rolls for this round of the script: the loser gets a 2, the winner a 5, a tie 3s.
  function scriptedRolls() {
    const step = script[scriptStep];
    if (!step) return null;
    const edRole = roles.find(r => isEd(nameFor(r)));
    const otherRole = roles.find(r => r !== edRole);
    const loserRole = step.loser === 'ed' ? edRole : step.loser === 'other' ? otherRole : null;
    const out = {};
    roles.forEach(r => { out[r] = loserRole === null ? 3 : r === loserRole ? 2 : 5; });
    return out;
  }

  // Test mode: a random-looking roll that still makes the planned loser lose — the loser rolls
  // 1–3, everyone else 4–6, and a tie is the plan's shared number.
  function testRollFor(role) {
    if (testPlan.loser === 'tie') return testPlan.tieValue;
    return role === testPlan.loser ? 1 + Math.floor(Math.random() * 3) : 4 + Math.floor(Math.random() * 3);
  }

  // Roles for the script's 'ed' / 'other' (if nobody is named Ed, the host stands in for Ed).
  function scriptRole(who) {
    const edRole = roles.find(r => isEd(nameFor(r))) || roles[0];
    return who === 'ed' ? edRole : roles.find(r => r !== edRole);
  }

  // Plan the next round from the script and send it to the other screen.
  function sendScriptPlan() {
    const step = TEST_SCRIPT[scriptIdx];
    if (!step) return;
    const loser = step.loser === 'tie' ? 'tie' : scriptRole(step.loser);
    const picks = {};
    if (step.card !== null && loser !== 'tie') picks[loser] = { category: null, card: step.card };
    testPlan = { loser, tieValue: 1 + Math.floor(Math.random() * 6), picks, scriptIdx };
    send({ type: MSG.DICE_TEST, on: true, plan: testPlan });
  }

  // A round has been decided: the plan it used is spent. Whoever is steering sends the next
  // round's plan now rather than at Next Round — the other screen gets it straight after the
  // roll that ended this round, so it can't roll the next one before the plan arrives.
  function afterRoundTest() {
    if (!testPlan && !rigOpen && !testDriver) return;
    if (testPlan && testDriver && Number.isInteger(testPlan.scriptIdx)) scriptIdx = testPlan.scriptIdx + 1;
    testPlan = null;
    if (rigOpen) { sendRigPlan(); renderRigPanel(); }
    else if (testDriver) sendScriptPlan();
  }

  // --- Rig panel ---
  const rigOwner = roles.find(r => isEd(nameFor(r))) || 'host';
  function rigPlan() {
    const picks = {};
    if (kiwini) for (const r of roles) if (Number.isInteger(rig.cards[r])) picks[r] = { category: null, card: rig.cards[r] };
    return { loser: rig.loser, tieValue: 1 + Math.floor(Math.random() * 6), picks };
  }
  function sendRigPlan() {
    testPlan = rigPlan();
    send({ type: MSG.DICE_TEST, on: true, plan: testPlan });
  }
  // Mid-round (someone has rolled), a change waits for the round to end — a plan that only the
  // second roller follows could rig the wrong result.
  function midRound() { return !roundResolved && roles.some(r => rolls[r] !== null); }
  function rigChanged() {
    if (!midRound()) sendRigPlan();
    renderRigPanel();
  }
  function shortCard(i) {
    const t = KIWINI_CARDS[i]?.text || '';
    return t.length > 60 ? t.slice(0, 57) + '…' : t;
  }
  // Every card, listed under its category; the categories open and close.
  function rigCardList(sel) {
    const byCat = {};
    for (const c of KIWINI_CARDS) (byCat[c.category] ||= []).push(c);
    return Object.entries(byCat).map(([cat, cards]) => {
      const open = rigOpenCats.has(cat) || cards.some(c => c.i === sel);
      return `<details class="dice-rig-cat" data-rig-cat="${cat}" ${open ? 'open' : ''}>
        <summary>${escapeHtml(CATEGORY_LABELS[cat] || cat)} <span class="dice-rig-dim">(${cards.length})</span></summary>
        ${cards.map(c => `<button class="dice-rig-card ${c.i === sel ? 'dice-rig-sel' : ''}" data-rig-card="${c.i}">${escapeHtml(c.text)}</button>`).join('')}
      </details>`;
    }).join('');
  }
  function renderRigPanel() {
    const el = root.querySelector('#dice-rig');
    if (!el) return;
    el.style.display = rigOpen ? '' : 'none';
    if (!rigOpen) return;
    const scroll = el.scrollTop;
    if (!roles.includes(rigCardFor)) rigCardFor = roles.includes(rig.loser) ? rig.loser : roles[0];
    const loserBtn = (val, label) => `<button class="dice-rig-btn ${rig.loser === val ? 'dice-rig-sel' : ''}" data-rig-loser="${val === null ? '' : val}">${escapeHtml(label)}</button>`;
    let cardsHtml = '';
    if (kiwini) {
      const picked = roles.map(r => {
        const status = clothes[r] > 0 ? `${clothes[r]} item${clothes[r] !== 1 ? 's' : ''} left — a loss strips, no card` : 'naked — a loss draws a card';
        const card = Number.isInteger(rig.cards[r])
          ? `${escapeHtml(shortCard(rig.cards[r]))} <button class="dice-rig-x" data-rig-clear="${r}" title="Back to a random card">✕</button>`
          : '<span class="dice-rig-dim">random card</span>';
        return `<div class="dice-rig-pick"><b>${escapeHtml(nameFor(r))}</b> <span class="dice-rig-dim">(${status})</span><br>${card}</div>`;
      }).join('');
      cardsHtml = `
        <div class="dice-rig-row"><div class="dice-rig-label">If they lose, they draw</div>${picked}</div>
        <div class="dice-rig-row"><div class="dice-rig-label">Pick a card for</div>
          <div class="dice-rig-btns">${roles.map(r => `<button class="dice-rig-btn ${r === rigCardFor ? 'dice-rig-sel' : ''}" data-rig-for="${r}">${escapeHtml(nameFor(r))}</button>`).join('')}</div></div>
        <div class="dice-rig-list">${rigCardList(rig.cards[rigCardFor])}</div>`;
    }
    el.innerHTML = `
      <div class="dice-rig-head"><b>🎯 Rig rounds</b><button class="ghost dice-rig-close" data-rig-close>✕</button></div>
      <div class="dice-rig-row"><div class="dice-rig-label">Who loses</div>
        <div class="dice-rig-btns">${loserBtn(null, 'Random')}${roles.map(r => loserBtn(r, nameFor(r))).join('')}${loserBtn('tie', 'Tie')}</div></div>
      ${cardsHtml}
      <div class="dice-rig-dim">${midRound() ? 'This round is under way — your choice starts next round.' : 'Applies from the next roll, every round until you change it.'} Close the panel to play normally.</div>`;
    el.scrollTop = scroll;
  }
  function openRig(open) {
    if (open === rigOpen) return;
    rigOpen = open;
    if (open) {
      setTestOn(true, { driver: false });   // the panel takes over from a running test script
      if (!midRound()) sendRigPlan(); else send({ type: MSG.DICE_TEST, on: true, plan: null });
    } else {
      rig.loser = null;
      rig.cards = {};
      setTestOn(false);
      send({ type: MSG.DICE_TEST, on: false, plan: null });
    }
    renderRigPanel();
  }

  function setTestOn(on, { driver = false } = {}) {
    testOn = on;
    testDriver = on && driver;
    if (!on) testPlan = null;
    root.querySelector('#dice-test-chip').style.display = on ? '' : 'none';
  }

  // The players who control a vibe on `targets`: everyone not being vibed — or, if everyone is
  // being vibed, everyone.
  function controllersOf(targets) {
    const free = roles.filter(r => !targets.includes(r));
    return free.length ? free : roles.slice();
  }

  function whoText(list) {
    return list.length === roles.length && roles.length > 1 ? 'both of you'
      : list.map(r => r === myRole ? 'you' : nameFor(r)).join(' and ');
  }

  // The bank of 20-minute cards, each with a Claim button for the player(s) holding it.
  function renderClaims() {
    const el = root.querySelector('#dice-claims');
    el.style.display = claims.length ? '' : 'none';
    el.innerHTML = `<div class="dice-claims-title">${finished ? 'Banked vibes — claim them now' : 'Banked vibes — owed after the game'}</div>` + claims.map(c => {
      const mine = c.holders.includes(myRole) || !!script;
      return `<div class="dice-claim">
        <div class="dice-claim-text"><strong>${escapeHtml(c.label)}</strong> — ${fmtTime(c.secs)}, vibes ${escapeHtml(whoText(c.targets))}</div>
        ${!finished ? `<span class="dice-claim-wait">${escapeHtml(whoText(c.holders))} claims after the game</span>`
          : mine ? `<button class="dice-claim-btn" data-claim="${c.id}">${script && !c.holders.includes(myRole) ? `Claim as ${escapeHtml(nameFor(c.holders[0]))}` : 'Claim'}</button>`
               : `<span class="dice-claim-wait">${escapeHtml(whoText(c.holders))} can claim</span>`}
      </div>`;
    }).join('');
  }

  // End the game: no more rounds, and the banked vibes can be claimed.
  function finishGame() {
    if (finished) return;
    finished = true;
    clearInterval(countdownInterval);
    countdownInterval = null;
    if (!(longVibe && longVibe.mine)) haptics.stopAll();
    rollArea.style.display = 'none';
    forfeitArea.style.display = 'none';
    const btn = root.querySelector('#dice-finish-btn');
    if (btn) btn.style.display = 'none';
    root.querySelector('#dice-finished').style.display = '';
    root.querySelector('#dice-finished-sub').textContent = claims.length
      ? 'Claim the banked vibes below whenever you like. Leave when you\'re done.'
      : 'No banked vibes to claim. Leave when you\'re done.';
    renderClaims();
  }

  function claim(id) {
    if (!finished) return;
    const i = claims.findIndex(c => c.id === id);
    if (i < 0) return;
    const [c] = claims.splice(i, 1);
    renderClaims();
    startLongVibe(c);
  }

  // Pause the running long vibe: the time left goes back in the bank under the same card, to
  // claim again later. `left` comes from the screen that paused, so both bank the same time.
  function pauseLongVibe(left) {
    if (!longVibe) return;
    const c = longVibe.claim;
    if (longVibe.mine) haptics.stopAll();
    stopLongVibe();
    if (left >= 1) {
      claims.push({ ...c, secs: Math.round(left) });
      claims.sort((a, b) => a.id - b.id);
    }
    renderClaims();
  }

  // Run a long vibe on `targetRoles` for `secs`, in the background. Both clients show the
  // timer; only a targeted player's device buzzes. Anyone can move its intensity slider.
  function startLongVibe(c) {
    const targetRoles = c.targets, secs = c.secs;
    const mine = targetRoles.includes(myRole);
    const controls = c.holders.includes(myRole) || !!script;
    longVibe = { endAt: performance.now() + secs * 1000, mine, claim: c };
    const who = targetRoles.length === roles.length ? 'Both vibing'
      : `Vibing: ${targetRoles.map(r => r === myRole ? 'You' : nameFor(r)).join(', ')}`;
    root.querySelector('#dice-longvibe-who').textContent = who;
    root.querySelector('#dice-longvibe').style.display = '';
    root.querySelector('#dice-longvibe-slider').disabled = !controls;
    root.querySelector('#dice-longvibe-pause').style.display = controls ? '' : 'none';
    if (mine) {
      const sl = root.querySelector('#dice-longvibe-slider');
      haptics.setForfeitIntensity(sl.value / 100);
      haptics.startForfeitVibe(secs);
    }
    const leftEl = root.querySelector('#dice-longvibe-left');
    const tick = () => {
      const left = (longVibe.endAt - performance.now()) / 1000;
      leftEl.textContent = `${fmtTime(left)} left`;
      if (left <= 0) stopLongVibe();
    };
    clearInterval(longVibeInterval);
    longVibeInterval = setInterval(tick, 500);
    tick();
  }

  function stopLongVibe() {
    clearInterval(longVibeInterval);
    longVibeInterval = null;
    longVibe = null;
    root.querySelector('#dice-longvibe').style.display = 'none';
  }

  function setVibeUiVisible(on) {
    root.querySelector('#dice-countdown-wrap').style.display = on ? '' : 'none';
    root.querySelector('#dice-slider-row').style.display = on ? '' : 'none';
  }

  // Kiwini round: each loser strips if they still have clothes on, otherwise draws a card.
  // Vibe cards run the loser's vibe; every other card is done off-screen, then Next Round.
  function resolveKiwini(losers) {
    const resultLine = root.querySelector('#dice-result-line');
    const cardsEl = root.querySelector('#dice-kiwini-cards');
    if (losers.length === 0) {
      resultLine.textContent = 'Everyone tied — no forfeit!';
      setVibeUiVisible(false);
      showNextBtn();
      return;
    }
    // Ed won if a player named Ed rolled and didn't lose this round.
    const edWon = roles.some(r => isEd(nameFor(r)) && !losers.includes(r));
    const otherWon = roles.some(r => !isEd(nameFor(r)) && !losers.includes(r));
    const outcomes = losers.map(r => {
      if (clothes[r] > 0) { clothes[r]--; return { role: r, strip: true }; }
      const pick = testPlan?.picks?.[r];
      return { role: r, card: kiwiniDealer.draw(nameFor(r), {
        edWon, otherWon,
        force: pick?.category || currentStep?.force,
        forceCard: Number.isInteger(pick?.card) ? pick.card : null,
      }) };
    });
    updateLossDisplays();
    resultLine.textContent = `${losers.length === 1 ? 'Loser' : 'Losers'}: ${losers.map(r => r === myRole ? 'You' : nameFor(r)).join(', ')}`;
    cardsEl.innerHTML = outcomes.map(o => {
      const who = o.role === myRole ? 'You' : escapeHtml(nameFor(o.role));
      if (o.strip) {
        const left = clothes[o.role];
        const tail = left > 0 ? `${left} item${left !== 1 ? 's' : ''} left` : 'now naked — forfeits from the next loss';
        return `<div class="dice-kiwini-card dice-kiwini-strip"><div class="dice-kiwini-cat">Strip</div>
          <div class="dice-kiwini-text">${who}: take off one item of clothing — ${tail}.</div></div>`;
      }
      return `<div class="dice-kiwini-card"><div class="dice-kiwini-cat">${escapeHtml(o.card.label)}${losers.length > 1 ? ` · ${who}` : ''}</div>
        <div class="dice-kiwini-text">${escapeHtml(o.card.text)}</div></div>`;
    }).join('');

    // Who a vibe card buzzes: the loser, the other player(s) — the ones who didn't lose, or
    // the loser if everyone lost — or both. The longest buzz wins if two cards overlap.
    // Long (20-minute) cards are banked to claim later; short ones run now.
    const secsByRole = {};
    const buzz = (r, secs) => { secsByRole[r] = Math.max(secsByRole[r] || 0, secs); };
    outcomes.forEach(o => {
      if (!o.card || !(o.card.vibeSecs > 0)) return;
      const others = roles.filter(r => !losers.includes(r));
      const targets = o.card.vibeTarget === 'both' ? [o.role, ...others]
        : o.card.vibeTarget === 'other' ? (others.length ? others : [o.role])
        : [o.role];
      if (o.card.vibeSecs >= LONG_VIBE_SECS) {
        // by-loser / by-other names who controls (and holds) it; otherwise whoever isn't vibed.
        const holders = o.card.vibeBy === 'loser' ? [o.role]
          : o.card.vibeBy === 'other' ? (others.length ? others : [o.role])
          : controllersOf(targets);
        claims.push({ id: claimSeq++, label: o.card.label, targets, holders, secs: o.card.vibeSecs });
      } else {
        targets.forEach(r => buzz(r, o.card.vibeSecs));
      }
    });
    renderClaims();
    // Whoever is being vibed can't touch the intensity — the other player controls it.
    const shortTargets = Object.keys(secsByRole);
    root.querySelector('#dice-intensity-slider').disabled = !controllersOf(shortTargets).includes(myRole);
    const maxSecs = Math.max(0, ...Object.values(secsByRole));
    forfeitDuration = maxSecs;
    if (maxSecs <= 0) {
      setVibeUiVisible(false);
      showNextBtn();
      return;
    }
    setVibeUiVisible(true);
    const mySecs = secsByRole[myRole] || 0;
    // A short vibe doesn't cut across a long one already buzzing this player.
    if (mySecs > 0 && !(longVibe && longVibe.mine)) {
      const sl = root.querySelector('#dice-intensity-slider');
      haptics.setForfeitIntensity(sl ? sl.value / 100 : 1);
      haptics.startForfeitVibe(mySecs);
    }
    startForfeitCountdown(maxSecs);
  }

  function revealAndResolve() {
    if (!allRolled() || roundResolved) return;
    roundResolved = true;

    roles.forEach(r => { faceEls[r].textContent = DICE_FACES[rolls[r]]; });

    let losers;
    if (vibeRule === 'all_but_winner') {
      // Everyone except the highest roller suffers (a full tie at the top = nobody suffers).
      const mx = Math.max(...roles.map(r => rolls[r]));
      losers = roles.filter(r => rolls[r] !== mx);
    } else {
      // Only the lowest roller suffers; ties for lowest all suffer (in 2-player, a tie = both).
      const mn = Math.min(...roles.map(r => rolls[r]));
      losers = roles.filter(r => rolls[r] === mn);
    }
    const loserSet = new Set(losers);

    if (kiwini) {
      losers.forEach(r => { losses[r]++; });
      roles.forEach(r => {
        faceEls[r].classList.toggle('dice-face-loser', loserSet.has(r));
        faceEls[r].classList.toggle('dice-face-winner', !loserSet.has(r) && losers.length > 0);
      });
      rollArea.style.display = 'none';
      forfeitArea.style.display = '';
      resolveKiwini(losers);
      if (script && currentStep) { scriptStep++; currentStep = null; }
      afterRoundTest();
      return;
    }
    afterRoundTest();

    const secsByRole = {};
    losers.forEach(r => { losses[r]++; secsByRole[r] = forfeitSecondsForLoss(losses[r] - 1); });
    updateLossDisplays();

    const myForfeitSecs = loserSet.has(myRole) ? secsByRole[myRole] : 0;
    const maxSecs = losers.length ? Math.max(...losers.map(r => secsByRole[r])) : 0;
    forfeitDuration = maxSecs;

    roles.forEach(r => {
      faceEls[r].classList.toggle('dice-face-loser', loserSet.has(r));
      faceEls[r].classList.toggle('dice-face-winner', !loserSet.has(r) && losers.length > 0);
    });

    rollArea.style.display = 'none';
    forfeitArea.style.display = '';

    const resultLine = root.querySelector('#dice-result-line');
    if (losers.length === 0) {
      resultLine.textContent = 'Everyone tied — no forfeit!';
    } else {
      const parts = losers.map(r => `${r === myRole ? 'You' : nameFor(r)} (${secsByRole[r]}s)`);
      resultLine.textContent = `${losers.length === 1 ? 'Loser' : 'Losers'}: ${parts.join(', ')}`;
    }

    if (myForfeitSecs > 0) {
      // Start at what the slider shows, not whatever level a previous game left behind.
      const sl = root.querySelector('#dice-intensity-slider');
      haptics.setForfeitIntensity(sl ? sl.value / 100 : 1);
      haptics.startForfeitVibe(myForfeitSecs);
    }

    startForfeitCountdown(maxSecs);
  }

  function startForfeitCountdown(totalSecs) {
    let remaining = totalSecs;
    const label = root.querySelector('#dice-countdown-label');
    const bar = root.querySelector('#dice-bar');
    const num = root.querySelector('#dice-countdown-num');
    const slider = root.querySelector('#dice-intensity-slider');
    const pct = root.querySelector('#dice-intensity-pct');

    if (label) label.textContent = `Forfeit: ${totalSecs >= 60 ? fmtTime(totalSecs) : `${totalSecs}s`}`;
    if (num) num.textContent = remaining;
    if (bar) bar.style.width = '100%';

    if (totalSecs <= 0) { showNextBtn(); return; }
    // Test game: Next Round is available straight away (it stops the vibe).
    if (script) showNextBtn();

    // Wall-clock countdown that stands still during an edge pause (a 1s "remaining--"
    // tick drifts badly in a background tab, out of step with the device's own timer).
    let lastT = performance.now();
    let left = totalSecs;
    countdownInterval = setInterval(() => {
      const t = performance.now();
      if (!edgePaused) left -= (t - lastT) / 1000;
      lastT = t;
      if (edgePaused) return;
      remaining = Math.ceil(left);
      if (num) num.textContent = Math.max(0, remaining);
      if (bar && totalSecs > 0) bar.style.width = `${(Math.max(0, remaining) / totalSecs) * 100}%`;
      if (remaining <= 0) {
        clearInterval(countdownInterval);
        countdownInterval = null;
        showNextBtn();
      }
    }, 250);
  }

  // Attached once — it used to be re-added every round, stacking duplicate listeners.
  {
    const slider = root.querySelector('#dice-intensity-slider');
    const pct = root.querySelector('#dice-intensity-pct');
    slider.addEventListener('input', () => {
      const level = slider.value / 100;
      pct.textContent = `${slider.value}%`;
      if (!(longVibe && longVibe.mine)) haptics.setForfeitIntensity(level);
      send({ type: MSG.DICE_INTENSITY, level });
    });
    const longSlider = root.querySelector('#dice-longvibe-slider');
    const longPct = root.querySelector('#dice-longvibe-pct');
    longSlider.addEventListener('input', () => {
      const level = longSlider.value / 100;
      longPct.textContent = `${longSlider.value}%`;
      if (longVibe && longVibe.mine) haptics.setForfeitIntensity(level);
      send({ type: MSG.DICE_INTENSITY, level, long: true });
    });
  }

  function showNextBtn() {
    const nextBtn = root.querySelector('#dice-next-btn');
    if (nextBtn) nextBtn.style.display = '';
    checkAllNext();
  }

  function checkAllNext() {
    if (finished) return;
    if (nextReadySent && nextReadyRoles.size >= roles.length - 1) {
      clearInterval(countdownInterval);
      countdownInterval = null;
      if (!(longVibe && longVibe.mine)) haptics.stopAll();
      diceRoundIndex++;
      if (state.edgeMode) {
        rollArea.style.display = 'none';
        showEdgeReadyOverlay({ role: state.role, seed: state.seed, roundIndex: diceRoundIndex, onReady: (assignment) => {
          if (edgeModeInstance) edgeModeInstance.setAssignment(assignment);
          resetRound();
        }});
      } else {
        resetRound();
      }
    }
  }

  // --- Roll button ---
  rollBtn.addEventListener('click', () => {
    if (edgePaused) return;
    if (rolls[myRole] !== null) return;
    const planned = script ? scriptedRolls() : null;
    currentStep = script ? (script[scriptStep] || null) : null;
    const value = planned ? planned[myRole]
      : testPlan && testPlan.loser ? testRollFor(myRole)
      : Math.ceil(Math.random() * 6);
    rolls[myRole] = value;
    faceEls[myRole].textContent = DICE_FACES[value];
    rollBtn.disabled = true;
    rollStatus.textContent = 'Waiting for other players…';
    send({ type: MSG.DICE_ROLL, value });
    if (script) {
      // The simulated opponent rolls half a second later.
      const oppValue = planned ? planned[oppRole] : Math.ceil(Math.random() * 6);
      setTimeout(() => onOppRoll({ detail: { role: oppRole, value: oppValue } }), 500);
      return;
    }
    if (allRolled()) revealAndResolve();
  });

  // --- Finish game (Kiwini): first click asks, second click finishes on both screens ---
  const finishBtn = root.querySelector('#dice-finish-btn');
  if (finishBtn) {
    let armed = null;
    finishBtn.addEventListener('click', () => {
      if (!armed) {
        finishBtn.textContent = 'Tap again to finish';
        armed = setTimeout(() => { armed = null; finishBtn.textContent = 'Finish game'; }, 3000);
        return;
      }
      clearTimeout(armed);
      send({ type: MSG.DICE_FINISH });
      finishGame();
    });
  }
  const onDiceFinish = () => finishGame();

  // --- Test mode ---
  const onTestKey = (e) => {
    if (script || !e.ctrlKey || !e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'y') {
      if (myRole !== rigOwner || finished) return;
      e.preventDefault();
      openRig(!rigOpen);
      return;
    }
    if (!kiwini || k !== 't') return;
    e.preventDefault();
    // From the rig panel, Ctrl+Alt+T switches straight to the test script.
    const on = rigOpen || !testOn;
    if (rigOpen) { rigOpen = false; rig.loser = null; rig.cards = {}; renderRigPanel(); }
    setTestOn(on, { driver: on });
    send({ type: MSG.DICE_TEST, on, plan: null });
    // Turning test mode on starts the planned round order from the top.
    if (on) { scriptIdx = 0; sendScriptPlan(); }
  };
  window.addEventListener('keydown', onTestKey);
  const onDiceTest = (ev) => {
    const on = !!ev.detail?.on;
    // The other screen is steering now (its test script or its rig panel): stop ours.
    if (on && (testDriver || rigOpen)) {
      testDriver = false;
      if (rigOpen) { rigOpen = false; rig.loser = null; rig.cards = {}; renderRigPanel(); }
    }
    if (on !== testOn) setTestOn(on, { driver: false });
    if (on && ev.detail.plan) testPlan = ev.detail.plan;
  };

  const rigEl = root.querySelector('#dice-rig');
  rigEl.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-rig-close')) { openRig(false); return; }
    if (b.hasAttribute('data-rig-loser')) {
      const v = b.dataset.rigLoser;
      rig.loser = v === '' ? null : v;
      if (roles.includes(rig.loser)) rigCardFor = rig.loser;   // pick the loser's card next
      rigChanged();
    } else if (b.dataset.rigFor) {
      rigCardFor = b.dataset.rigFor;
      renderRigPanel();
    } else if (b.dataset.rigCard) {
      const i = +b.dataset.rigCard;
      // Clicking the chosen card again puts it back to random.
      if (rig.cards[rigCardFor] === i) delete rig.cards[rigCardFor];
      else rig.cards[rigCardFor] = i;
      rigChanged();
    } else if (b.dataset.rigClear) {
      delete rig.cards[b.dataset.rigClear];
      rigChanged();
    }
  });
  // Remember which categories are open, so a re-render doesn't fold them away.
  rigEl.addEventListener('toggle', (e) => {
    const d = e.target.closest?.('[data-rig-cat]');
    if (!d) return;
    if (d.open) rigOpenCats.add(d.dataset.rigCat); else rigOpenCats.delete(d.dataset.rigCat);
  }, true);

  // --- Claim a banked 20-minute card ---
  root.querySelector('#dice-claims').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-claim]');
    if (!btn) return;
    const id = +btn.dataset.claim;
    send({ type: MSG.DICE_CLAIM, id });
    claim(id);
  });
  root.querySelector('#dice-longvibe-pause').addEventListener('click', () => {
    if (!longVibe) return;
    const left = Math.max(0, (longVibe.endAt - performance.now()) / 1000);
    send({ type: MSG.DICE_CLAIM, id: longVibe.claim.id, pause: true, left: Math.round(left) });
    pauseLongVibe(left);
  });
  const onDiceClaim = (ev) => {
    if (!Number.isInteger(ev.detail?.id)) return;
    if (ev.detail.pause) { if (longVibe && longVibe.claim.id === ev.detail.id) pauseLongVibe(ev.detail.left || 0); return; }
    claim(ev.detail.id);
  };

  // --- Next round button (delegated since it's created after initial render) ---
  forfeitArea.addEventListener('click', (e) => {
    if (!e.target.matches('#dice-next-btn')) return;
    if (nextReadySent) return;
    nextReadySent = true;
    e.target.disabled = true;
    e.target.textContent = 'Waiting for other players…';
    send({ type: MSG.DICE_NEXT });
    if (script) nextReadyRoles.add(oppRole);
    checkAllNext();
  });

  // --- Socket events ---
  const onOppRoll = (ev) => {
    const role = ev.detail.role;
    const value = ev.detail.value;
    if (!role || !(role in rolls) || !Number.isInteger(value) || value < 1 || value > 6) return;
    rolls[role] = value;
    faceEls[role].textContent = DICE_FACES[value];
    if (allRolled()) revealAndResolve();
    else if (rolls[myRole] === null) rollStatus.textContent = `${nameFor(role)} rolled — your turn!`;
    else rollStatus.textContent = 'Waiting for other players…';
  };

  const onDiceIntensity = (ev) => {
    const level = ev.detail.level;
    if (ev.detail.long) {
      // The long-vibe slider only drives devices that the long vibe is buzzing.
      if (longVibe && longVibe.mine) haptics.setForfeitIntensity(level);
      const ls = root.querySelector('#dice-longvibe-slider');
      const lp = root.querySelector('#dice-longvibe-pct');
      if (ls) ls.value = Math.round(level * 100);
      if (lp) lp.textContent = `${Math.round(level * 100)}%`;
      return;
    }
    if (!(longVibe && longVibe.mine)) haptics.setForfeitIntensity(level);
    const slider = root.querySelector('#dice-intensity-slider');
    const pct = root.querySelector('#dice-intensity-pct');
    if (slider) slider.value = Math.round(level * 100);
    if (pct) pct.textContent = `${Math.round(level * 100)}%`;
  };

  const onDiceNext = (ev) => {
    if (ev.detail?.role) nextReadyRoles.add(ev.detail.role);
    checkAllNext();
  };

  const onPeerLeft = () => {
    clearInterval(countdownInterval); countdownInterval = null;
    haptics.stopAll();
    root.innerHTML = `
      <div class="card">
        <h2>A player left</h2>
        <div class="actions"><button id="dice-peer-home">Home</button></div>
      </div>`;
    root.querySelector('#dice-peer-home').addEventListener('click', () => { location.hash = '#/'; });
  };

  socket.addEventListener(MSG.DICE_OPP_ROLL, onOppRoll);
  socket.addEventListener(MSG.DICE_INTENSITY, onDiceIntensity);
  socket.addEventListener(MSG.DICE_NEXT, onDiceNext);
  socket.addEventListener(MSG.DICE_CLAIM, onDiceClaim);
  socket.addEventListener(MSG.DICE_TEST, onDiceTest);
  socket.addEventListener(MSG.DICE_FINISH, onDiceFinish);
  socket.addEventListener(MSG.PEER_LEFT, onPeerLeft);

  // --- Edge mode init (called once with first assignment) ---
  function _initEdge(assignment) {
    edgeModeInstance = initEdgeMode({
      role: state.role,
      myLives: state.edgeLives,
      assignment,
      containerEl: root,
      onPause: () => {
        edgePaused = true;
        rollBtn.disabled = true;
        savedHaptics = haptics.pauseHaptics();
      },
      onResume: () => {
        edgePaused = false;
        if (rolls[myRole] === null) rollBtn.disabled = false;
        haptics.resumeHaptics(savedHaptics);
      },
    });
  }

  if (state.edgeMode) {
    rollArea.style.display = 'none';
    showEdgeReadyOverlay({ role: state.role, seed: state.seed, roundIndex: 0, onReady: (assignment) => {
      _initEdge(assignment);
      rollArea.style.display = '';
    }});
  }

  // --- Vibe connect ---
  const vibeBtn = root.querySelector('#dice-vibe-btn');
  vibeBtn.addEventListener('click', async () => {
    if (haptics.isConnected()) return;
    vibeBtn.textContent = 'Connecting…';
    vibeBtn.disabled = true;
    try {
      const dev = await haptics.connect();
      vibeBtn.textContent = dev ? `📳 ${dev.name}` : 'No device';
      vibeBtn.disabled = !!dev;
    } catch {
      vibeBtn.textContent = 'Connect Vibe';
      vibeBtn.disabled = false;
    }
  });

  root.querySelector('#dice-leave').addEventListener('click', () => {
    state.myFinal = null;
    state.oppFinal = null;
    state.seed = null;
    if (script) { state.diceScript = null; navigate('#/'); return; }
    navigate(`#/session/${state.sessionId}`);
  });

  updateLossDisplays();
  renderScriptBanner();

  window.addEventListener('hashchange', () => {
    clearInterval(countdownInterval);
    clearInterval(longVibeInterval);
    state.diceScript = null;   // a test game never leaks into a real one
    if (edgeModeInstance) { edgeModeInstance.destroy(); edgeModeInstance = null; }
    if (vibeBatteryInstance) { vibeBatteryInstance.destroy(); vibeBatteryInstance = null; }
    if (vibeModeBarInstance) { vibeModeBarInstance.destroy(); vibeModeBarInstance = null; }
    socket.removeEventListener(MSG.DICE_OPP_ROLL, onOppRoll);
    socket.removeEventListener(MSG.DICE_INTENSITY, onDiceIntensity);
    socket.removeEventListener(MSG.DICE_NEXT, onDiceNext);
    socket.removeEventListener(MSG.DICE_CLAIM, onDiceClaim);
    socket.removeEventListener(MSG.DICE_TEST, onDiceTest);
    socket.removeEventListener(MSG.DICE_FINISH, onDiceFinish);
    window.removeEventListener('keydown', onTestKey);
    socket.removeEventListener(MSG.PEER_LEFT, onPeerLeft);
    haptics.stopAll();
  }, { once: true });
}

function clothesText(n) {
  return n > 0 ? `Clothes: ${n} item${n !== 1 ? 's' : ''}` : 'Naked — forfeits';
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
}
