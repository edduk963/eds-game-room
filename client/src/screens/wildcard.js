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
  scramble: { icon: '🌀', name: 'Scramble', desc: "Shuffles the Planner's Foresight away. You get 20s Remote." },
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
      <b>Opening:</b> when he breaks the rules, your next play can also match the card he covered.<br>
      <b>Raid when</b> you think the Stash has a card that doesn't match its colour tag. Catch a cheat: −2 Escape. If it's honest, you draw 1 and edge.<br>
      <b>Watch out for</b> a full Stash (it cashes in on his next turn) and the Escape track reaching 4.`,
  W: `<b>Your goal:</b> get rid of your cards, or reach 6 Escape.<br>
      <b>Each turn:</b> play a match, break the rules (+1 Escape, but you draw 1 and he gets 30s and an Opening), stash a card face down (you draw 1), or draw.<br>
      <b>Getaway:</b> going out only wins once you're on 2+ Escape. Before that, emptying your hand just draws you 2.<br>
      <b>Stash:</b> 3 cards cash in for +2 Escape. Cards that don't match their colour tag are cheats. If he raids and finds one, you pay. If he raids an honest Stash, he pays.<br>
      <b>Chaos cards:</b> Slip, Scramble, Pin, Dare — always playable.<br>
      <b>Every forfeit you get:</b> take it, or flip for Double or Nothing.`,
};

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// Hover tip: data-tip is shown by the floating tooltip wired up in renderWildcard.
const tip = (text) => ` data-tip="${esc(text)}"`;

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
    return `<div class="wc-card wc-chaos ${cls}"${tip(`${info.name}: ${info.desc} Always playable; doesn't change the colour.`)} ${attrs}><span class="wc-chaos-icon">${info.icon}</span><span class="wc-chaos-name">${info.name}</span><span class="wc-chaos-tag">CHAOS</span></div>`;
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
  let vibeSuppressIds = new Set(); // hard stop silences the vibe forfeits running at that moment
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
  // My vibe forfeits that are running right now ("until" ones, and timed ones with time left).
  function myVibeForfeits() {
    if (!view || !me()) return [];
    return view.forfeits.filter(f => f.who === me() && f.kind === 'vibe' && f.status === 'active'
      && !vibeSuppressIds.has(f.id) && (f.endsInMs == null || msLeft(f.endsInMs) > 0));
  }
  function applyVibe() {
    // While a Hard Stop holds the toy, don't record a level: startContinuousVibe() would be
    // refused, and with curLevel already set the vibe would never be re-sent afterwards.
    if (haptics.isHardStopped()) { curLevel = 0; return; }
    let lvl = 0;
    // Once the game is closed the last view is stale: its forfeits must not restart the toy.
    if (!closedBy) {
      if (incomingActive()) lvl = remoteLevelIn;
      for (const f of myVibeForfeits()) lvl = Math.max(lvl, f.level ?? ALARM_LEVEL);
    }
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
    for (const f of myVibeForfeits()) vibeSuppressIds.add(f.id);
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

  // Floating hover tip for anything with data-tip (works on cards too, kept inside the viewport).
  const tipEl = document.createElement('div');
  tipEl.className = 'wc-tip wc-overlay';
  document.body.appendChild(tipEl);
  let tipFor = null;
  function showTip(el) {
    tipFor = el;
    tipEl.textContent = el.dataset.tip;
    tipEl.style.display = 'block';
    const r = el.getBoundingClientRect();
    const tw = tipEl.offsetWidth, th = tipEl.offsetHeight;
    const left = Math.max(6, Math.min(window.innerWidth - tw - 6, r.left + r.width / 2 - tw / 2));
    const top = r.top - th - 8 >= 6 ? r.top - th - 8 : r.bottom + 8;
    tipEl.style.left = `${left}px`;
    tipEl.style.top = `${top}px`;
  }
  function hideTip() { tipFor = null; tipEl.style.display = 'none'; }
  const onTipOver = (e) => {
    const el = e.target.closest?.('[data-tip]');
    if (el && el !== tipFor) showTip(el);
    else if (!el && tipFor) hideTip();
  };
  document.addEventListener('mouseover', onTipOver);
  document.addEventListener('scroll', hideTip, true);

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
    document.removeEventListener('mouseover', onTipOver);
    document.removeEventListener('scroll', hideTip, true);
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
    const inEl = root.querySelector('#wc-incoming-left');
    if (inEl && view.spend[opp()]) inEl.textContent = fmt(msLeft(view.spend[opp()].endsInMs));
    if (spendPanel && view.spend[me()]) {
      const t = spendPanel.querySelector('#wc-spend-left');
      if (t) t.textContent = fmt(msLeft(view.spend[me()].endsInMs));
    }
    root.querySelectorAll('[data-ff-left]').forEach(el => {
      const f = view.forfeits.find(x => x.id === +el.dataset.ffLeft);
      if (f && f.endsInMs != null) el.textContent = fmt(msLeft(f.endsInMs));
    });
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
      <button class="ghost" id="wc-spend-stop" style="width:100%;margin-top:6px;font-size:12px"${tip('Let go of the remote now. Unused whole seconds go back into your Remote time.')}>Stop (refund the rest)</button>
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
      opts.push(`<button class="btn wc-opt" data-opt="play"${tip(card.kind === 'chaos' ? 'Play this Chaos card. Always legal, even when Locked, and the colour stays the same.' : card.kind === 'wild' ? 'Play the wild and choose the colour in play. Playing by the rules ends a run-of-4 stroke.' : 'Play this matching card onto the pile. Playing by the rules ends a run-of-4 stroke.')}><b>Play</b><small>${esc(what)}</small></button>`);
    }
    if (canBreak) opts.push(`<button class="btn wc-opt wc-opt-break" data-opt="break"${tip("Play this card even though it doesn't match. It sets the colour and number. You move +1 on the Escape track, then draw 1 card. The Planner gets 30s of Remote time, and his next play may also match the card you covered. Not allowed while Locked.")}><b>Break the rules</b><small>+1 Escape · you draw 1 · ${nameOf('P')} gets 30s and an Opening</small></button>`);
    if (canStash) opts.push(`<button class="btn wc-opt wc-opt-stash" data-opt="stash"${tip(`Put this card face down in the Stash, tagged ${tag}, then draw 1. ${view.rules.stashSize} cards cash in for +2 Escape at the start of your next turn. If he Raids and finds a cheat you pay; if it's all honest, he pays.`)}><b>Stash it</b><small>You draw 1 · Tag: <span class="wc-dot" style="background:${COLOR_HEX[tag]}"></span>${tag} — this would be <b class="${honest ? 'wc-honest' : 'wc-cheat'}">${honest ? 'HONEST' : 'A CHEAT'}</b></small></button>`);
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
      <b>Any cheat:</b> he takes them back, −2 Escape, edges once per cheat, you get 20s Remote each.<br>
      <b>All honest:</b> you draw 1, edge once (Foresight hidden until done), he gets 30s Remote.</p>
      <button class="btn wc-opt-break" id="wc-raid-go" style="width:100%"${tip('Reveal every Stash card now. This uses your turn.')}>Raid!</button>`);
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
    return `<div class="wc-esc"${tip(`Escape track. The Wildcard moves up by breaking the rules (+1), Slip (+1) and cashing in the Stash (+${2}). Caught cheating: −2. Recapture: −2. At ${view.rules.escapeTarget} he escapes and wins. Below ${view.rules.getawayMin} he can't win by going out: emptying his hand just draws him 2. At ${view.rules.alarmEscape}+ the Planner vibes on low until it drops back below ${view.rules.alarmEscape}.`)}><span class="wc-esc-label">Escape</span>${cells.join('')}</div>`;
  }

  function stashHtml() {
    const slots = [];
    for (let i = 0; i < view.rules.stashSize; i++) {
      const s = view.stash[i];
      if (!s) { slots.push('<div class="wc-stash-slot wc-stash-empty"></div>'); continue; }
      let badge = '';
      if (me() === 'W') badge = `<span class="wc-badge ${s.honest ? 'wc-honest-bg' : 'wc-cheat-bg'}">${s.honest ? 'honest' : 'cheat'}</span>`;
      else if (s.audited) badge = '<span class="wc-badge wc-audit-bg">👁 audited</span>';
      const slotTip = `Tagged ${s.tag} (the colour in play when it was stashed). Honest if it's ${s.tag} or a wild, otherwise a cheat.${me() === 'P' && !s.audited ? ' Face down: Audit to peek, or Raid to reveal all.' : ''}`;
      slots.push(`<div class="wc-stash-slot" style="border-color:${COLOR_HEX[s.tag]}"${tip(slotTip)}>
        ${cardHtml(s.card, 'wc-small')}
        <span class="wc-stash-tag" style="background:${COLOR_HEX[s.tag]}">${s.tag}</span>${badge}</div>`);
    }
    const full = view.stash.length >= view.rules.stashSize;
    return `<div class="wc-stash">
      <div class="wc-zone-label"${tip(`The Wildcard's face-down cards. When it holds ${view.rules.stashSize}, it cashes in at the start of his next turn: +2 Escape, the cards leave the game, and the Planner strokes until his next successful Raid.`)}>Stash ${view.stash.length}/${view.rules.stashSize}${full ? ' — <b class="wc-warn">FULL: cashes in next Wildcard turn</b>' : ''}</div>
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

  const ffKindLabel = (f) => f.kind === 'edge' ? `EDGE${f.count > 1 ? ` ×${f.count}` : ''}` : f.kind === 'stroke' ? 'STROKE' : 'VIBE';

  // One card per forfeit group: a single forfeit, or a combo whose parts landed together
  // (and are taken or gambled together).
  function forfeitGroupHtml(parts) {
    const f0 = parts[0];
    const mine = f0.who === me();
    const offered = parts.some(f => f.status === 'offer');
    const canDouble = parts.some(f => f.kind === 'edge' || f.secs);
    const tailsText = canDouble ? 'edges double and timed parts run twice as long' : 'it stays, plus an edge';
    const lines = parts.map(f => {
      const left = f.endsInMs != null && f.status === 'active' ? ` <span class="wc-ff-left" data-ff-left="${f.id}">${fmt(msLeft(f.endsInMs))}</span>` : '';
      const done = mine && f.kind === 'edge' && f.status === 'active'
        ? ` <button class="btn wc-small-btn" data-ff-done="${f.id}"${tip(f.hidesForesight ? 'Tap when you have finished. Your Foresight comes back.' : 'Tap when you have finished this forfeit.')}>Done ✓</button>` : '';
      return `<div class="wc-ff-text">${parts.length > 1 ? `<span class="wc-ff-part">${ffKindLabel(f)}</span> ` : ''}${esc(f.text)}${left}${done}</div>`;
    }).join('');
    let actions = '';
    if (mine && offered) {
      actions = `<div class="wc-ff-actions">
        <button class="btn wc-small-btn" data-don-take="${f0.id}"${tip(parts.length > 1 ? 'Accept the whole combo as it is.' : 'Accept the forfeit as it is.')}>Take it</button>
        <button class="btn wc-small-btn wc-don" data-don-flip="${f0.id}"${tip(`Flip a coin. Heads: skip ${parts.length > 1 ? 'the whole combo' : 'this forfeit'}. Tails: ${tailsText}, and ${nameOf('P')} gets 20s of Remote time.`)}>🪙 Double or Nothing</button></div>
        <div class="wc-ff-note">Heads: skip ${parts.length > 1 ? 'all of it' : 'it'}. Tails: ${tailsText}, and ${nameOf('P')} gets 20s.${parts.some(f => f.until) ? ' "Until" parts are in force while you decide.' : ''}</div>`;
    } else if (offered) {
      actions = '<div class="wc-ff-note">Deciding: take it or Double or Nothing…</div>';
    }
    const head = parts.length > 1 ? `COMBO · ${parts.map(ffKindLabel).join(' + ')}` : ffKindLabel(f0);
    return `<div class="wc-ff wc-ff-${parts.length > 1 ? 'combo' : f0.kind}${mine ? ' wc-ff-mine' : ''}">
      <div class="wc-ff-head"><span class="wc-ff-kind">${head}</span><span class="wc-ff-who">${mine ? 'You' : nameOf(f0.who)}</span></div>
      ${lines}${actions}</div>`;
  }

  function forfeitsHtml() {
    if (!view.forfeits.length) return '';
    const groups = new Map();
    for (const f of view.forfeits) {
      const k = f.group ?? f.id;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(f);
    }
    const sorted = [...groups.values()].sort((a, b) => (b[0].who === me()) - (a[0].who === me()));
    return `<div class="wc-ffs"><div class="wc-zone-label">Forfeits</div>${sorted.map(forfeitGroupHtml).join('')}</div>`;
  }

  function remoteHtml() {
    if (!me()) return '';
    const bank = view.bank[me()];
    const mine = view.spend[me()];
    const presets = [5, 10, 15, 30].filter(n => n <= bank);
    const spendTip = (n) => `Spend ${n}s driving ${nameOf(opp())}'s vibe with a slider, any time (even on their turn). One spend at a time. Stop early to get unused seconds back.`;
    const earnTip = me() === 'P'
      ? 'You earn Remote time when the Wildcard breaks the rules (+30s), and per cheat you catch in a Raid (+20s), and when he loses a Double or Nothing (+20s). Left over at the end of the game, it is lost.'
      : 'You earn Remote time when the Planner has to draw because he can\'t play (+10s), raids an honest Stash (+30s), and when you Scramble him (+20s). If you escape, what is left is spent at once; otherwise it is lost at the end.';
    const buttons = mine ? '<span class="wc-muted">Spending — use the slider</span>'
      : bank < view.rules.minSpend ? `<span class="wc-muted">Min spend ${view.rules.minSpend}s</span>`
      : `${presets.map(n => `<button class="btn wc-small-btn" data-spend="${n}"${tip(spendTip(n))}>${n}s</button>`).join('')}${bank > 30 || !presets.includes(bank) ? `<button class="btn wc-small-btn" data-spend="${bank}"${tip(spendTip(bank))}>All ${bank}s</button>` : ''}`;
    const incoming = view.spend[opp()]
      ? `<div class="wc-incoming">🎮 ${nameOf(opp())} is driving your vibe — <span id="wc-incoming-left">${fmt(msLeft(view.spend[opp()].endsInMs))}</span></div>` : '';
    return `<div class="wc-remote">
      <div class="wc-remote-row"><span class="wc-remote-bank"${tip(earnTip)}>🎮 Remote time: <b>${bank}s</b></span><span class="wc-remote-opp">${nameOf(opp())}: ${view.bank[opp()]}s</span></div>
      <div class="wc-remote-row wc-remote-btns">${view.over ? '' : buttons}</div>${incoming}</div>`;
  }

  function actionsHtml() {
    const myTurn = view.turn === me() && !view.over;
    if (!me() || view.over) return '';
    if (me() === 'P') {
      const o = view.orders;
      const ORDER_TIPS = {
        lock: "Lock (once per game): for the Wildcard's next 2 turns he has to play by the rules (no breaking, no stashing), and he strokes until the Lock ends.",
        recapture: 'Recapture (once per game): move the Wildcard 2 back on the Escape track.',
        audit: 'Audit (once per game): secretly look at 1 card in the Stash. Only you see it.',
      };
      const orderBtn = (k, label, extraDisabled) =>
        `<button class="btn wc-order${o[k] ? '' : ' wc-used'}" data-order="${k}"${tip(ORDER_TIPS[k] + (o[k] ? ' Use one Order per turn, on top of your normal move.' : ' Already used.'))} ${!myTurn || !o[k] || view.orderUsedThisTurn || extraDisabled ? 'disabled' : ''}>${label}</button>`;
      const main = view.plannerDrawn
        ? `<button class="btn" id="wc-keep"${tip('Keep the card you just drew in your hand and end your turn.')} ${myTurn ? '' : 'disabled'}>Keep it (end turn)</button>`
        : `<button class="btn ghost" id="wc-draw"${tip("Draw 1 card. If it matches, you can play it straight away. If you had nothing playable, the Wildcard gets 10s of Remote time.")} ${myTurn ? '' : 'disabled'}>Draw</button>
           <button class="btn ${runMode ? 'wc-active-btn' : 'ghost'}" id="wc-run"${tip('Play 3 or more numbers in a row in one colour, all at once (up or down). The first card has to match. A run of 4+ makes the Wildcard stroke until he next plays a matching card.')} ${myTurn ? '' : 'disabled'}>${runMode ? 'Cancel run' : 'Run…'}</button>
           <button class="btn wc-raid" id="wc-raid"${tip('Reveal the whole Stash. Any cheat: he takes the cards back, −2 Escape, edges once per cheat, and you get 20s Remote per cheat. All honest: you draw 1, edge once with Foresight hidden, and he gets 30s Remote. Uses your turn.')} ${myTurn && view.stash.length ? '' : 'disabled'}>Raid${view.stash.length ? ` (${view.stash.length})` : ''}</button>`;
      const runBar = runMode
        ? `<div class="wc-runbar">Tap cards in order (3+ in a row, one colour, first must match): <b>${runSel.length}</b> picked
            <button class="btn wc-small-btn" id="wc-run-go"${tip('Play the selected cards in the order you picked them.')} ${runSel.length >= 3 ? '' : 'disabled'}>Play run</button></div>` : '';
      return `<div class="wc-actions">${main}</div>${runBar}
        <div class="wc-orders"><span class="wc-zone-label">Orders${view.orderUsedThisTurn ? ' (used this turn)' : ''}:</span>
          ${orderBtn('lock', '🔒 Lock')}${orderBtn('recapture', '⛓ Recapture', view.escape === 0)}${orderBtn('audit', '👁 Audit', !view.stash.length)}</div>`;
    }
    return `<div class="wc-actions">
      <button class="btn ghost" id="wc-draw"${tip('Draw 1 card and end your turn.')} ${myTurn ? '' : 'disabled'}>Draw</button>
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
      <button class="btn" id="wc-back"${tip('Return to the lobby. Unfinished forfeits are still owed.')}>Back to lobby</button></div>`;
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
      ? `<div class="wc-foresight"><div class="wc-zone-label"${tip('Foresight: you always see the top 3 cards of your deck, next card first. Scramble shuffles them away; an honest Raid hides them until you finish your edge.')}>Foresight — your next cards</div>
          <div class="wc-stash-row">${view.foresightHidden
            ? '<span class="wc-muted">Hidden until you finish your edge</span>'
            : (view.foresight || []).map(c => cardHtml(c, 'wc-small')).join('') || '<span class="wc-muted">Deck empty</span>'}</div></div>`
      : '';

    const oppMinis = Array.from({ length: Math.min(view.handCounts[o], 14) }, () => '<img src="/cards/back.svg" class="uno-back-mini" draggable="false" alt="">').join('');

    hideTip();
    root.innerHTML = `
      <div class="uno-game wc-game">
        <div class="uno-header wc-header">
          <span class="wc-role wc-role-${iAm || 'spec'}">${iAm ? `You: ${ROLE_NAME[iAm]}` : 'Spectating'}</span>
        </div>
        ${peerGone && !view.over ? `<div class="hilo-disconnect-row"><span>Your opponent disconnected — waiting for them to reconnect.</span><button id="wc-leave" class="ghost">Return to Lobby</button></div>` : ''}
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
            <div class="uno-pile-label"${tip(iAm === 'W' ? 'Match this colour or number. Wilds and Chaos cards are always playable.' : 'Match this colour or number.')}>Play: <b style="color:${COLOR_HEX[view.color] || '#fff'}">${view.color || '?'}</b>${view.value != null ? ` · ${view.value === 'skip' ? 'Skip' : view.value === 'draw2' ? '+2' : view.value}` : ''}</div>
            ${view.opening && view.turn === 'P' ? `<div class="wc-opening"${tip("He broke the rules, so the Planner's next play may match either the card on top or the one it covered. It lasts until the Planner plays or his turn ends.")}>🔓 Opening: also <b style="color:${COLOR_HEX[view.opening.color] || '#fff'}">${view.opening.color || '?'}</b>${view.opening.value != null ? ` · ${(v => v === 'skip' ? 'Skip' : v === 'draw2' ? '+2' : v)(view.opening.value)}` : ''}</div>` : ''}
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
