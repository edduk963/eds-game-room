// Wildcard (Core rules) — see WILDCARD_CORE.md.
//
// The server (server/wildcard.js) owns the whole game because the Stash and both hands are
// hidden information. This screen only renders the view the server sends (MSG.WC_STATE) and
// sends actions (MSG.WC_ACTION). Local-only concerns live here: haptics for Remote control
// aimed at me and for my "vibe on low" alarm forfeit, the Remote slider, and UI modes
// (run selection, action sheets).

import { socket } from '../net/socket.js';
import { state } from '../state.js';
import { navigate } from '../main.js';
import { MSG } from '../shared/messages.js';
import * as haptics from '../haptics.js';
import { initVibeModeBar } from '../vibeModeBar.js';

const COLORS = ['red', 'yellow', 'green', 'blue'];
const COLOR_HEX = { red: '#c62828', yellow: '#f9a825', green: '#2e7d32', blue: '#1565c0' };
const CHAOS_INFO = {
  slip:     { icon: '🦶', name: 'Slip',     desc: '+1 Escape. No cost.' },
  scramble: { icon: '🌀', name: 'Scramble', desc: "Shuffles the Planner's Foresight away. You get 10s Remote." },
  pin:      { icon: '📌', name: 'Pin',      desc: 'The Planner strokes until he plays a card of the current colour.' },
  dare:     { icon: '🪙', name: 'Dare',     desc: 'Coin flip: the loser draws 3 and edges once.' },
};
const ALARM_LEVEL = 0.2;   // "vibe on low"
const ROLE_NAME = { P: 'Planner', W: 'Wildcard' };

const QUICK_REF = {
  P: `<b>Your goal:</b> get rid of your cards before the Wildcard reaches 6 Escape.<br>
      <b>Each turn:</b> play a match, play a run of 3+ (one colour, in a row, first card matches), Raid the Stash, or draw. You can use one Order as well.<br>
      <b>You can see</b> your next 3 cards.<br>
      <b>Orders (once each):</b> Lock (he has to play by the rules for 2 turns), Recapture (−2 Escape), Audit (look at 1 Stash card).<br>
      <b>Raid when</b> you think the Stash has a card that doesn't match its colour tag. If you're wrong, you pay.<br>
      <b>Watch out for</b> a full Stash (it cashes in on his next turn) and the Escape track reaching 4.`,
  W: `<b>Your goal:</b> get rid of your cards, or reach 6 Escape.<br>
      <b>Each turn:</b> play a match, break the rules (+1 Escape, he gets 15s), stash a card face down, or draw.<br>
      <b>Stash:</b> 3 cards cash in for +2 Escape. Cards that don't match their colour tag are cheats. If he raids and finds one, you pay. If he raids an honest Stash, he pays.<br>
      <b>Chaos cards:</b> Slip, Scramble, Pin, Dare — always playable.<br>
      <b>Every forfeit you get:</b> take it, or flip for Double or Nothing.`,
};

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function cardImg(c) {
  if (c.kind === 'wild') return '/cards/wild.png';
  if (c.kind === 'skip') return `/cards/${c.color}_skip.png`;
  if (c.kind === 'draw2') return `/cards/${c.color}_draw2.png`;
  if (c.color === 'yellow' && c.value === 1) return '/cards/yellow_1.svg';
  return `/cards/${c.color}_${c.value}.png`;
}

function cardLabel(c) {
  if (!c) return '?';
  if (c.kind === 'num') return `${c.color} ${c.value}`;
  if (c.kind === 'skip') return `${c.color} Skip`;
  if (c.kind === 'draw2') return `${c.color} +2`;
  if (c.kind === 'wild') return 'Wild';
  return CHAOS_INFO[c.value]?.name || 'Chaos';
}

// One card. `cls` adds state classes (wc-playable, wc-selected, wc-dim, wc-small).
function cardHtml(c, cls = '', attrs = '') {
  if (!c) return `<img src="/cards/back.svg" class="wc-card ${cls}" draggable="false" alt="face-down card" ${attrs}>`;
  if (c.kind === 'chaos') {
    const info = CHAOS_INFO[c.value] || { icon: '?', name: 'Chaos' };
    return `<div class="wc-card wc-chaos ${cls}" title="${esc(info.desc)}" ${attrs}><span class="wc-chaos-icon">${info.icon}</span><span class="wc-chaos-name">${info.name}</span><span class="wc-chaos-tag">CHAOS</span></div>`;
  }
  return `<img src="${cardImg(c)}" class="wc-card ${cls}" draggable="false" alt="${esc(cardLabel(c))}" ${attrs}>`;
}

export function renderWildcard(root) {
  const names = {
    host: esc(state.hostName || 'Host'),
    guest: esc(state.guestName || 'Guest'),
    guest2: esc(state.guest2Name || 'Guest 2'),
  };

  let view = null;
  let viewAt = 0;           // Date.now() when `view` arrived (server sends relative times)
  let runMode = false;
  let runSel = [];          // Planner's selected run, in play order
  let errMsg = '';
  let errTimer = null;
  let closedBy = null;      // someone left the game early
  let peerGone = false;

  let remoteLevelIn = 0;    // level the opponent is driving me at
  let curLevel = 0;         // what this device is currently set to
  let alarmSuppressId = null; // hard stop silences the current alarm forfeit
  let seenForfeits = new Set();
  let spendPanel = null;
  let vibeModeBarInstance = null;

  const me = () => view?.you || null;
  const opp = () => (me() === 'P' ? 'W' : 'P');
  const nameOf = (who) => (view ? names[view.roles[who]] : ROLE_NAME[who]);
  const send = (action, extra = {}) => socket.send({ type: MSG.WC_ACTION, action, ...extra });
  const msLeft = (ms) => Math.max(0, viewAt + ms - Date.now());

  // ── Haptics ────────────────────────────────────────────────────────────────

  function incomingActive() {
    const s = view?.spend?.[opp()];
    return !!(me() && s && msLeft(s.endsInMs) > 0);
  }
  function myAlarm() {
    if (!view || !me()) return null;
    return view.forfeits.find(f => f.who === me() && f.kind === 'vibe' && f.status === 'active' && f.id !== alarmSuppressId) || null;
  }
  function applyVibe() {
    let lvl = 0;
    if (incomingActive()) lvl = remoteLevelIn;
    if (myAlarm()) lvl = Math.max(lvl, ALARM_LEVEL);
    if (lvl === curLevel) return;
    curLevel = lvl;
    if (lvl > 0) haptics.startContinuousVibe(lvl);
    else haptics.stopContinuousVibe();
  }

  // ── Socket handlers ────────────────────────────────────────────────────────

  const onState = (ev) => {
    const prevOver = !!view?.over;
    const hadView = !!view;
    view = ev.detail.view;
    viewAt = Date.now();
    closedBy = null;
    // Buzz when a new forfeit lands on me (not for ones already there on first sync).
    if (me()) {
      const fresh = view.forfeits.some(f => f.who === me() && !seenForfeits.has(f.id));
      if (fresh && hadView) haptics.pulse(0.6, 350);
      seenForfeits = new Set(view.forfeits.map(f => f.id));
    }
    if (!incomingActive()) remoteLevelIn = 0;
    const handIds = new Set((view.myHand || []).map(c => c.id));
    runSel = runSel.filter(id => handIds.has(id));
    if (view.turn !== me()) { runMode = false; runSel = []; }
    if (view.over && !prevOver && me()) {
      const won = view.over.winner === me();
      if (won) haptics.winPattern(); else haptics.losePattern();
    }
    applyVibe();
    syncSpendPanel();
    render();
  };

  const onRemoteLevel = (ev) => {
    remoteLevelIn = Math.max(0, Math.min(1, Number(ev.detail.level) || 0));
    applyVibe();
  };

  const onError = (ev) => {
    errMsg = ev.detail.error || 'Not allowed.';
    clearTimeout(errTimer);
    errTimer = setTimeout(() => { errMsg = ''; render(); }, 3500);
    render();
  };

  const onClosed = (ev) => {
    if (view?.over) return;
    closedBy = ev.detail.from || 'someone';
    stopLocal();
    render();
  };

  const onJoined = () => socket.send({ type: MSG.WC_SYNC });
  const onPeerLeft = () => { peerGone = true; render(); };
  const onPeerBack = () => { peerGone = false; render(); };

  const onPanic = () => {
    alarmSuppressId = myAlarm()?.id ?? alarmSuppressId;
    remoteLevelIn = 0;
    curLevel = 0;
    if (view?.spend?.[me()]) send('remote_stop');
    closeSpendPanel();
    render();
  };

  socket.addEventListener(MSG.WC_STATE, onState);
  socket.addEventListener(MSG.WC_REMOTE_LEVEL, onRemoteLevel);
  socket.addEventListener(MSG.WC_ERROR, onError);
  socket.addEventListener(MSG.WC_CLOSED, onClosed);
  socket.addEventListener(MSG.JOINED, onJoined);
  socket.addEventListener(MSG.PEER_LEFT, onPeerLeft);
  socket.addEventListener(MSG.PEER_RECONNECTED, onPeerBack);
  window.addEventListener('vibe-panic', onPanic);

  const tickTimer = setInterval(tick, 250);

  function stopLocal() {
    remoteLevelIn = 0;
    curLevel = 0;
    haptics.stopContinuousVibe();
    closeSpendPanel();
  }

  window.addEventListener('hashchange', () => {
    socket.removeEventListener(MSG.WC_STATE, onState);
    socket.removeEventListener(MSG.WC_REMOTE_LEVEL, onRemoteLevel);
    socket.removeEventListener(MSG.WC_ERROR, onError);
    socket.removeEventListener(MSG.WC_CLOSED, onClosed);
    socket.removeEventListener(MSG.JOINED, onJoined);
    socket.removeEventListener(MSG.PEER_LEFT, onPeerLeft);
    socket.removeEventListener(MSG.PEER_RECONNECTED, onPeerBack);
    window.removeEventListener('vibe-panic', onPanic);
    clearInterval(tickTimer);
    clearTimeout(errTimer);
    if (view?.spend?.[me()]) send('remote_stop');
    stopLocal();
    document.querySelectorAll('.wc-overlay').forEach(el => el.remove());
    if (vibeModeBarInstance) { vibeModeBarInstance.destroy(); vibeModeBarInstance = null; }
  }, { once: true });

  // ── Clock / countdown ticking (no full re-render) ──────────────────────────

  function fmt(ms) {
    const s = Math.ceil(ms / 1000);
    return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}s`;
  }

  function tick() {
    if (!view) return;
    const clock = root.querySelector('#wc-clock');
    if (clock) {
      const left = msLeft(view.turnEndsInMs);
      clock.textContent = view.over ? '' : fmt(left);
      clock.classList.toggle('wc-clock-low', left < 8000);
    }
    const inEl = root.querySelector('#wc-incoming-left');
    if (inEl && view.spend[opp()]) inEl.textContent = fmt(msLeft(view.spend[opp()].endsInMs));
    if (spendPanel && view.spend[me()]) {
      const t = spendPanel.querySelector('#wc-spend-left');
      if (t) t.textContent = fmt(msLeft(view.spend[me()].endsInMs));
    }
    applyVibe();
  }

  // ── Remote spend panel (lives on document.body so re-renders don't reset the slider) ──

  function closeSpendPanel() {
    spendPanel?.remove();
    spendPanel = null;
  }

  function syncSpendPanel() {
    const mine = me() && view.spend[me()];
    if (!mine) { closeSpendPanel(); return; }
    if (spendPanel) return;
    spendPanel = document.createElement('div');
    spendPanel.className = 'uno-vibe-ctrl-panel wc-overlay wc-spend-panel';
    spendPanel.innerHTML = `
      <div class="uno-vibe-ctrl-title">🎮 Remote · ${nameOf(opp())}</div>
      <input type="range" min="0" max="100" value="0" class="uno-vibe-ctrl-slider" id="wc-spend-range">
      <div class="uno-vibe-ctrl-timer" id="wc-spend-left">${fmt(msLeft(mine.endsInMs))}</div>
      <button class="ghost" id="wc-spend-stop" style="width:100%;margin-top:6px;font-size:12px">Stop (refund the rest)</button>
    `;
    document.body.appendChild(spendPanel);
    const slider = spendPanel.querySelector('#wc-spend-range');
    let last = 0;
    let pending = null;
    const push = () => { last = Date.now(); send('remote_level', { level: parseInt(slider.value, 10) / 100 }); };
    slider.addEventListener('input', () => {
      if (Date.now() - last > 120) push();
      else { clearTimeout(pending); pending = setTimeout(push, 130); }
    });
    slider.addEventListener('change', push);
    spendPanel.querySelector('#wc-spend-stop').addEventListener('click', () => send('remote_stop'));
  }

  // ── Overlays ───────────────────────────────────────────────────────────────

  function overlay(html) {
    document.querySelectorAll('.wc-sheet').forEach(el => el.remove());
    const el = document.createElement('div');
    el.className = 'uno-color-overlay wc-overlay wc-sheet';
    el.innerHTML = `<div class="uno-color-box wc-sheet-box">${html}<button class="ghost wc-sheet-cancel" style="margin-top:12px;width:100%">Cancel</button></div>`;
    document.body.appendChild(el);
    el.querySelector('.wc-sheet-cancel').addEventListener('click', () => el.remove());
    el.addEventListener('click', (e) => { if (e.target === el) el.remove(); });
    return el;
  }

  function colourPicker(title, onPick) {
    const el = overlay(`
      <div class="uno-color-title">${title}</div>
      <div class="uno-color-grid">
        ${COLORS.map(c => `<button class="uno-color-btn" data-color="${c}" style="background:${COLOR_HEX[c]}">${c}</button>`).join('')}
      </div>`);
    el.querySelectorAll('[data-color]').forEach(b => b.addEventListener('click', () => { el.remove(); onPick(b.dataset.color); }));
  }

  // Wildcard: tap a card → what can I do with it?
  function wildcardSheet(card) {
    const playable = view.playable.includes(card.id);
    const locked = view.lockTurns > 0;
    const canBreak = !playable && !locked && card.kind !== 'chaos' && card.kind !== 'wild';
    const canStash = !locked && card.kind !== 'chaos' && view.stash.length < view.rules.stashSize && view.myHand.length > 1;
    const tag = view.color;
    const honest = card.kind === 'wild' || card.color === tag;
    const opts = [];
    if (playable) {
      const what = card.kind === 'chaos' ? CHAOS_INFO[card.value].desc : card.kind === 'wild' ? 'Choose the colour.' : 'Matches — play it.';
      opts.push(`<button class="btn wc-opt" data-opt="play"><b>Play</b><small>${esc(what)}</small></button>`);
    }
    if (canBreak) opts.push(`<button class="btn wc-opt wc-opt-break" data-opt="break"><b>Break the rules</b><small>+1 Escape · ${nameOf('P')} gets 15s of Remote time</small></button>`);
    if (canStash) opts.push(`<button class="btn wc-opt wc-opt-stash" data-opt="stash"><b>Stash it</b><small>Tag: <span class="wc-dot" style="background:${COLOR_HEX[tag]}"></span>${tag} — this would be <b class="${honest ? 'wc-honest' : 'wc-cheat'}">${honest ? 'HONEST' : 'A CHEAT'}</b></small></button>`);
    if (!opts.length) {
      onError({ detail: { error: locked ? "You're Locked: only matching cards this turn." : "You can't do anything with that card right now." } });
      return;
    }
    const el = overlay(`
      <div class="wc-sheet-card">${cardHtml(card)}</div>
      <div class="uno-color-title">${esc(cardLabel(card))}</div>
      <div class="wc-opts">${opts.join('')}</div>`);
    el.querySelectorAll('[data-opt]').forEach(b => b.addEventListener('click', () => {
      el.remove();
      const opt = b.dataset.opt;
      if (opt === 'play' && card.kind === 'wild') colourPicker('Choose a colour', color => send('play', { cardId: card.id, color }));
      else if (opt === 'play') send('play', { cardId: card.id });
      else if (opt === 'break') send('break', { cardId: card.id });
      else if (opt === 'stash') send('stash', { cardId: card.id });
    }));
  }

  function confirmRaid() {
    const el = overlay(`
      <div class="uno-color-title">Raid the Stash?</div>
      <p class="wc-sheet-text">All ${view.stash.length} card${view.stash.length > 1 ? 's' : ''} get revealed.<br>
      <b>Any cheat:</b> he takes them back, −1 Escape, edges once per cheat, you get 10s Remote each.<br>
      <b>All honest:</b> you draw ${view.stash.length}, edge once (Foresight hidden until done), he gets 15s Remote.</p>
      <button class="btn wc-opt-break" id="wc-raid-go" style="width:100%">Raid!</button>`);
    el.querySelector('#wc-raid-go').addEventListener('click', () => { el.remove(); send('raid'); });
  }

  function orderSheet(order) {
    if (order === 'audit') {
      const el = overlay(`
        <div class="uno-color-title">Audit: look at one Stash card</div>
        <div class="wc-opts">${view.stash.map((s, i) => `<button class="btn wc-opt" data-i="${i}"><b>Card ${i + 1}</b><small>tag ${s.tag}${s.audited ? ' (already seen)' : ''}</small></button>`).join('')}</div>`);
      el.querySelectorAll('[data-i]').forEach(b => b.addEventListener('click', () => { el.remove(); send('order', { order: 'audit', index: parseInt(b.dataset.i, 10) }); }));
      return;
    }
    const text = order === 'lock'
      ? "For his next 2 turns he has to play by the rules (no breaking, no stashing), and he strokes until the Lock ends."
      : 'Move the Wildcard 2 back on the Escape track.';
    const el = overlay(`
      <div class="uno-color-title">Use ${order === 'lock' ? 'Lock' : 'Recapture'}?</div>
      <p class="wc-sheet-text">${text}<br><small>Once per game. You still take your normal turn.</small></p>
      <button class="btn" id="wc-order-go" style="width:100%">Use it</button>`);
    el.querySelector('#wc-order-go').addEventListener('click', () => { el.remove(); send('order', { order }); });
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  function escapeTrackHtml() {
    const cells = [];
    for (let i = 0; i <= view.rules.escapeTarget; i++) {
      const cls = [
        'wc-esc-cell',
        i === view.escape ? 'wc-esc-here' : '',
        i >= view.rules.alarmEscape && i < view.rules.escapeTarget ? 'wc-esc-alarm' : '',
        i === view.rules.escapeTarget ? 'wc-esc-goal' : '',
      ].join(' ');
      cells.push(`<div class="${cls}">${i === view.rules.escapeTarget ? '🏃' : i}</div>`);
    }
    return `<div class="wc-esc"><span class="wc-esc-label">Escape</span>${cells.join('')}</div>`;
  }

  function stashHtml() {
    const slots = [];
    for (let i = 0; i < view.rules.stashSize; i++) {
      const s = view.stash[i];
      if (!s) { slots.push('<div class="wc-stash-slot wc-stash-empty"></div>'); continue; }
      let badge = '';
      if (me() === 'W') badge = `<span class="wc-badge ${s.honest ? 'wc-honest-bg' : 'wc-cheat-bg'}">${s.honest ? 'honest' : 'cheat'}</span>`;
      else if (s.audited) badge = '<span class="wc-badge wc-audit-bg">👁 audited</span>';
      slots.push(`<div class="wc-stash-slot" style="border-color:${COLOR_HEX[s.tag]}">
        ${cardHtml(s.card, 'wc-small')}
        <span class="wc-stash-tag" style="background:${COLOR_HEX[s.tag]}">${s.tag}</span>${badge}</div>`);
    }
    const full = view.stash.length >= view.rules.stashSize;
    return `<div class="wc-stash">
      <div class="wc-zone-label">Stash ${view.stash.length}/${view.rules.stashSize}${full ? ' — <b class="wc-warn">FULL: cashes in next Wildcard turn</b>' : ''}</div>
      <div class="wc-stash-row">${slots.join('')}</div></div>`;
  }

  function lastRaidHtml() {
    const r = view.lastRaid;
    if (!r) return '';
    return `<details class="wc-lastraid"><summary>Last Raid: ${r.cheats ? `${r.cheats} cheat${r.cheats > 1 ? 's' : ''} caught` : 'all honest'}</summary>
      <div class="wc-stash-row">${r.entries.map(e => `<div class="wc-stash-slot" style="border-color:${COLOR_HEX[e.tag]}">${cardHtml(e.card, 'wc-small')}
        <span class="wc-stash-tag" style="background:${COLOR_HEX[e.tag]}">${e.tag}</span>
        <span class="wc-badge ${e.honest ? 'wc-honest-bg' : 'wc-cheat-bg'}">${e.honest ? 'honest' : 'cheat'}</span></div>`).join('')}</div></details>`;
  }

  function forfeitItemHtml(f) {
    const mine = f.who === me();
    const kindLabel = f.kind === 'edge' ? `EDGE${f.count > 1 ? ` ×${f.count}` : ''}` : f.kind === 'stroke' ? 'STROKE' : 'VIBE';
    let actions = '';
    if (mine && f.status === 'offer') {
      actions = `<div class="wc-ff-actions">
        <button class="btn wc-small-btn" data-don-take="${f.id}">Take it</button>
        <button class="btn wc-small-btn wc-don" data-don-flip="${f.id}">🪙 Double or Nothing</button></div>
        <div class="wc-ff-note">Heads: skip it. Tails: do it twice${f.kind === 'edge' ? '' : ' (plus an edge)'}, and ${nameOf('P')} gets 10s.${f.until ? ' In force while you decide.' : ''}</div>`;
    } else if (mine && f.kind === 'edge') {
      actions = `<div class="wc-ff-actions"><button class="btn wc-small-btn" data-ff-done="${f.id}">Done ✓</button></div>`;
    } else if (f.status === 'offer') {
      actions = '<div class="wc-ff-note">Deciding: take it or Double or Nothing…</div>';
    }
    return `<div class="wc-ff wc-ff-${f.kind}${mine ? ' wc-ff-mine' : ''}">
      <div class="wc-ff-head"><span class="wc-ff-kind">${kindLabel}</span><span class="wc-ff-who">${mine ? 'You' : nameOf(f.who)}</span></div>
      <div class="wc-ff-text">${esc(f.text)}</div>${actions}</div>`;
  }

  function forfeitsHtml() {
    if (!view.forfeits.length) return '';
    const sorted = [...view.forfeits].sort((a, b) => (b.who === me()) - (a.who === me()));
    return `<div class="wc-ffs"><div class="wc-zone-label">Forfeits</div>${sorted.map(forfeitItemHtml).join('')}</div>`;
  }

  function remoteHtml() {
    if (!me()) return '';
    const bank = view.bank[me()];
    const mine = view.spend[me()];
    const presets = [5, 10, 15, 30].filter(n => n <= bank);
    const buttons = mine ? '<span class="wc-muted">Spending — use the slider</span>'
      : bank < view.rules.minSpend ? `<span class="wc-muted">Min spend ${view.rules.minSpend}s</span>`
      : `${presets.map(n => `<button class="btn wc-small-btn" data-spend="${n}">${n}s</button>`).join('')}${bank > 30 || !presets.includes(bank) ? `<button class="btn wc-small-btn" data-spend="${bank}">All ${bank}s</button>` : ''}`;
    const incoming = view.spend[opp()]
      ? `<div class="wc-incoming">🎮 ${nameOf(opp())} is driving your vibe — <span id="wc-incoming-left">${fmt(msLeft(view.spend[opp()].endsInMs))}</span></div>` : '';
    return `<div class="wc-remote">
      <div class="wc-remote-row"><span class="wc-remote-bank">🎮 Remote time: <b>${bank}s</b></span><span class="wc-remote-opp">${nameOf(opp())}: ${view.bank[opp()]}s</span></div>
      <div class="wc-remote-row wc-remote-btns">${view.over ? '' : buttons}</div>${incoming}</div>`;
  }

  function actionsHtml() {
    const myTurn = view.turn === me() && !view.over;
    if (!me() || view.over) return '';
    if (me() === 'P') {
      const o = view.orders;
      const orderBtn = (k, label, extraDisabled) =>
        `<button class="btn wc-order${o[k] ? '' : ' wc-used'}" data-order="${k}" ${!myTurn || !o[k] || view.orderUsedThisTurn || extraDisabled ? 'disabled' : ''}>${label}</button>`;
      const main = view.plannerDrawn
        ? `<button class="btn" id="wc-keep" ${myTurn ? '' : 'disabled'}>Keep it (end turn)</button>`
        : `<button class="btn ghost" id="wc-draw" ${myTurn ? '' : 'disabled'}>Draw</button>
           <button class="btn ${runMode ? 'wc-active-btn' : 'ghost'}" id="wc-run" ${myTurn ? '' : 'disabled'}>${runMode ? 'Cancel run' : 'Run…'}</button>
           <button class="btn wc-raid" id="wc-raid" ${myTurn && view.stash.length ? '' : 'disabled'}>Raid${view.stash.length ? ` (${view.stash.length})` : ''}</button>`;
      const runBar = runMode
        ? `<div class="wc-runbar">Tap cards in order (3+ in a row, one colour, first must match): <b>${runSel.length}</b> picked
            <button class="btn wc-small-btn" id="wc-run-go" ${runSel.length >= 3 ? '' : 'disabled'}>Play run</button></div>` : '';
      return `<div class="wc-actions">${main}</div>${runBar}
        <div class="wc-orders"><span class="wc-zone-label">Orders${view.orderUsedThisTurn ? ' (used this turn)' : ''}:</span>
          ${orderBtn('lock', '🔒 Lock')}${orderBtn('recapture', '⛓ Recapture', view.escape === 0)}${orderBtn('audit', '👁 Audit', !view.stash.length)}</div>`;
    }
    return `<div class="wc-actions">
      <button class="btn ghost" id="wc-draw" ${myTurn ? '' : 'disabled'}>Draw</button>
      <span class="wc-muted">Tap a card to play, break the rules or stash it.</span></div>
      ${view.lockTurns > 0 ? `<div class="wc-lock">🔒 Locked: play by the rules (${view.lockTurns} turn${view.lockTurns > 1 ? 's' : ''} left)</div>` : ''}`;
  }

  function statusText() {
    if (view.over) return '';
    if (!me()) return `${nameOf(view.turn)}'s turn`;
    if (view.turn !== me()) return `${nameOf(opp())} (${ROLE_NAME[opp()]}) is thinking…`;
    if (me() === 'P' && view.plannerDrawn) return 'You drew a playable card — play it or keep it.';
    return 'Your turn';
  }

  function overHtml() {
    const o = view.over;
    if (!o) return '';
    const iWon = me() && o.winner === me();
    const title = !me() ? `${ROLE_NAME[o.winner]} wins` : iWon ? '🏆 You win!' : '💀 You lose';
    const how = o.winner === 'P' ? 'The Planner went out.' : o.how === 'escape' ? 'The Wildcard escaped (6 Escape).' : 'The Wildcard went out.';
    return `<div class="wc-over">
      <div class="wc-over-title">${title}</div>
      <div class="wc-over-how">${how}</div>
      ${o.lines.map(l => `<div class="wc-over-line">${esc(l)}</div>`).join('')}
      ${view.forfeits.length ? '<div class="wc-over-line wc-muted">Finish the forfeits below, then head back.</div>' : ''}
      <button class="btn" id="wc-back">Back to lobby</button></div>`;
  }

  function render() {
    if (!view) {
      root.innerHTML = `<div class="uno-game wc-game"><div class="uno-status">Dealing…</div></div>`;
      return;
    }
    const iAm = me();
    const myTurn = view.turn === iAm && !view.over;
    const o = opp();
    const top = view.top;
    const colourBadge = view.color ? `<div class="uno-active-color-badge" style="background:${COLOR_HEX[view.color]}"></div>` : '';
    const playable = new Set(view.playable);

    const hand = (view.myHand || []).map(c => {
      let cls = '';
      if (iAm === 'P' && runMode) {
        const idx = runSel.indexOf(c.id);
        cls = c.kind === 'num' ? (idx >= 0 ? 'wc-selected' : 'wc-selectable') : 'wc-dim';
        return `<div class="wc-hand-slot">${cardHtml(c, cls, `data-id="${c.id}"`)}${idx >= 0 ? `<span class="wc-run-num">${idx + 1}</span>` : ''}</div>`;
      }
      if (myTurn) cls = playable.has(c.id) ? 'wc-playable' : (iAm === 'W' ? 'wc-tappable' : 'wc-dim');
      else cls = 'wc-waiting';
      if (iAm === 'P' && view.plannerDrawn === c.id) cls += ' wc-drawn';
      return `<div class="wc-hand-slot">${cardHtml(c, cls, `data-id="${c.id}"`)}</div>`;
    }).join('');

    const foresight = iAm === 'P'
      ? `<div class="wc-foresight"><div class="wc-zone-label">Foresight — your next cards</div>
          <div class="wc-stash-row">${view.foresightHidden
            ? '<span class="wc-muted">Hidden until you finish your edge</span>'
            : (view.foresight || []).map(c => cardHtml(c, 'wc-small')).join('') || '<span class="wc-muted">Deck empty</span>'}</div></div>`
      : '';

    const oppMinis = Array.from({ length: Math.min(view.handCounts[o], 14) }, () => '<img src="/cards/back.svg" class="uno-back-mini" draggable="false" alt="">').join('');

    root.innerHTML = `
      <div class="uno-game wc-game">
        <div class="uno-header wc-header">
          <span class="wc-role wc-role-${iAm || 'spec'}">${iAm ? `You: ${ROLE_NAME[iAm]}` : 'Spectating'}</span>
          <span class="wc-clock" id="wc-clock"></span>
        </div>
        ${peerGone && !view.over ? `<div class="hilo-disconnect-row"><span>Your opponent disconnected — the clock waits for them.</span><button id="wc-leave" class="ghost">Return to Lobby</button></div>` : ''}
        ${closedBy ? `<div class="hilo-disconnect-row"><span>${names[closedBy] || 'A player'} left the game.</span><button id="wc-leave" class="ghost">Return to Lobby</button></div>` : ''}
        ${escapeTrackHtml()}
        <div class="uno-opp-zone wc-opp${view.turn === o ? ' uno-active-player' : ''}">
          <div class="uno-opp-label">${iAm ? `${nameOf(o)} · ${ROLE_NAME[o]}` : `${nameOf('W')} · Wildcard`} — ${view.handCounts[iAm ? o : 'W']} cards${view.turn === o ? ' — turn' : ''}</div>
          <div class="uno-opp-cards-row">${iAm ? oppMinis : ''}</div>
        </div>
        <div class="wc-table">
          <div class="uno-discard-wrap">
            ${cardHtml(top, 'wc-discard')}
            ${colourBadge}
            <div class="uno-pile-label">Play: <b style="color:${COLOR_HEX[view.color] || '#fff'}">${view.color || '?'}</b>${view.value != null ? ` · ${view.value === 'skip' ? 'Skip' : view.value === 'draw2' ? '+2' : view.value}` : ''}</div>
          </div>
          ${stashHtml()}
        </div>
        ${lastRaidHtml()}
        ${foresight}
        <div class="uno-status${myTurn ? ' uno-my-turn' : ''}">${statusText()}</div>
        ${errMsg ? `<div class="wc-error">${esc(errMsg)}</div>` : ''}
        ${overHtml()}
        <div class="uno-my-hand wc-hand" id="wc-hand">${hand}</div>
        ${actionsHtml()}
        ${remoteHtml()}
        ${forfeitsHtml()}
        <div class="wc-log">${view.log.slice().reverse().slice(0, 8).map(l => `<div>${esc(l)}</div>`).join('')}</div>
        ${iAm ? `<details class="wc-ref"><summary>📋 ${ROLE_NAME[iAm]} quick reference</summary><div>${QUICK_REF[iAm]}</div></details>` : ''}
        <div class="wc-decks wc-muted">Decks — Planner ${view.deckCounts.P} · Wildcard ${view.deckCounts.W}</div>
      </div>`;

    if (vibeModeBarInstance) vibeModeBarInstance.destroy();
    vibeModeBarInstance = initVibeModeBar(root.querySelector('.wc-header'), { prepend: false });
    tick();
    bind();
  }

  // ── Event wiring ───────────────────────────────────────────────────────────

  function leaveToLobby(endGame) {
    if (endGame) send('leave');
    haptics.stopAll();
    state.seed = null;
    navigate(`#/session/${state.sessionId}`);
  }

  function bind() {
    const $ = (sel) => root.querySelector(sel);
    $('#wc-leave')?.addEventListener('click', () => leaveToLobby(true));
    $('#wc-back')?.addEventListener('click', () => leaveToLobby(false));
    $('#wc-draw')?.addEventListener('click', () => send('draw'));
    $('#wc-keep')?.addEventListener('click', () => send('keep'));
    $('#wc-raid')?.addEventListener('click', confirmRaid);
    $('#wc-run')?.addEventListener('click', () => { runMode = !runMode; runSel = []; render(); });
    $('#wc-run-go')?.addEventListener('click', () => { send('run', { cardIds: runSel }); runMode = false; runSel = []; render(); });
    root.querySelectorAll('[data-order]').forEach(b => b.addEventListener('click', () => orderSheet(b.dataset.order)));
    root.querySelectorAll('[data-spend]').forEach(b => b.addEventListener('click', () => send('remote_start', { seconds: parseInt(b.dataset.spend, 10) })));
    root.querySelectorAll('[data-ff-done]').forEach(b => b.addEventListener('click', () => send('forfeit_done', { id: parseInt(b.dataset.ffDone, 10) })));
    root.querySelectorAll('[data-don-take]').forEach(b => b.addEventListener('click', () => send('don_take', { id: parseInt(b.dataset.donTake, 10) })));
    root.querySelectorAll('[data-don-flip]').forEach(b => b.addEventListener('click', () => send('don_flip', { id: parseInt(b.dataset.donFlip, 10) })));

    $('#wc-hand')?.addEventListener('click', (e) => {
      const el = e.target.closest('[data-id]');
      if (!el || !view || view.over || view.turn !== me()) return;
      const card = view.myHand.find(c => c.id === el.dataset.id);
      if (!card) return;
      if (me() === 'P') {
        if (runMode) {
          if (card.kind !== 'num') return;
          const i = runSel.indexOf(card.id);
          if (i >= 0) runSel.splice(i, 1); else runSel.push(card.id);
          render();
        } else if (view.playable.includes(card.id)) {
          send('play', { cardId: card.id });
        }
      } else {
        wildcardSheet(card);
      }
    });
  }

  render();
  socket.send({ type: MSG.WC_SYNC });
}
