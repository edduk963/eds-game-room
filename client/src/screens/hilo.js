// Hi-Lo v2 "Push Your Luck" (2-player) — see HILO_V2.md.
//
// The server (server/hilo.js) deals the cards and owns the game, because the dealer sees
// the next card and the guesser mustn't. This screen renders the view the server sends
// (MSG.HILO_STATE) and sends actions (MSG.HILO_ACTION). Local-only concerns: driving my
// own device for the vibes aimed at me, Space to escape, and UI.
// 3-player games still run v1 (hiloClassic.js).

import { socket } from '../net/socket.js';
import { state } from '../state.js';
import { navigate } from '../main.js';
import { MSG } from '../shared/messages.js';
import * as haptics from '../haptics.js';
import { initVibeModeBar } from '../vibeModeBar.js';

const RED = new Set(['♥', '♦']);
const VIBE_LABEL = {
  pot: '💰 Banked pot',
  backfire: '↩ Backfire',
  caught: '🤥 Caught lying',
  snap: '💥 Snap',
};
const UNTIL_LABEL = {
  bank: 'until you bank', miss: 'until you miss', seven: 'until a 7 shows', snap: 'until the next Snap',
  game: 'rest of the game', guess: 'until your next guess', claim: 'until your next claim',
  pot: 'until your next pot', manual: 'tick off when done',
};

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function cardHtml(c, extra = '') {
  if (!c) return `<div class="hilo-card hilo-card-back hl2-card ${extra}"><span class="hl2-q">?</span></div>`;
  const red = RED.has(c.suit) ? ' hilo-card-red' : '';
  return `
    <div class="hilo-card hl2-card${red} ${extra}">
      <div class="hilo-card-corner">${c.name}<br>${c.suit}</div>
      <div class="hilo-card-center">${c.suit}</div>
      <div class="hilo-card-corner hilo-card-corner-br">${c.name}<br>${c.suit}</div>
    </div>`;
}

const fmtS = (n) => `${(Math.round(n * 10) / 10).toFixed(1)}s`;
const pct = (x) => `${Math.round(x * 100)}%`;

export function renderHilo(root) {
  const names = {
    host: state.hostName || 'Host',
    guest: state.guestName || 'Guest',
  };
  const nm = (r) => esc(names[r] || r);

  let view = null;
  let viewAt = 0;
  let errMsg = '';
  let errTimer = null;
  let closedBy = null;
  let peerGone = false;
  let seenInstants = new Set();
  let suppressed = new Set();   // vibe ids silenced locally by the hard stop
  let driving = null;           // { key, level } — what my device is running
  let overPlayed = false;

  const me = () => view?.you || state.role;
  const opp = () => (me() === 'host' ? 'guest' : 'host');
  const send = (action, extra = {}) => socket.send({ type: MSG.HILO_ACTION, action, ...extra });
  const msLeft = (ms) => Math.max(0, viewAt + ms - Date.now());

  root.innerHTML = `
    <div class="hl2" id="hl2">
      <div class="hilo-header hl2-header">
        <button class="ghost" id="hl2-leave" style="padding:6px 14px;font-size:13px;">← Leave</button>
        <div class="hl2-title">Hi-Lo <span>Push Your Luck</span></div>
        <button id="hl2-vibe-btn" class="ghost" style="font-size:13px;padding:6px 12px;">${haptics.isConnected() ? '📳 Connected' : 'Connect Vibe'}</button>
      </div>
      <div id="hl2-disc"></div>
      <div id="hl2-main"><p style="color:var(--muted);text-align:center">Dealing…</p></div>
    </div>
    <style>${CSS}</style>`;

  const vibeModeBarInstance = initVibeModeBar(root.querySelector('.hl2-header'), { prepend: false });
  const mainEl = root.querySelector('#hl2-main');

  // ── Haptics ────────────────────────────────────────────────────────────────

  function myVibes() {
    if (!view) return [];
    return view.vibes.filter(v => v.targets[me()]?.state === 'on' && !suppressed.has(v.id) && msLeft(v.endsInMs) > 0);
  }

  function startDrive(mine, key, level, secs) {
    haptics.pauseForfeitVibe();
    const sharedV = mine.find(v => v.shared);
    if (sharedV) {
      // Snap / Mirror: both devices run the same pattern from the same seed.
      const owner = view.roles[0];
      haptics.setSharedPattern(state.vibeModes?.[owner] || 'random', sharedV.seed, state.vibeTempo?.[owner] || 1);
    } else {
      haptics.setWaveVibeMode(true);
    }
    haptics.setForfeitIntensity(level);
    haptics.startForfeitVibe(secs);
    driving = { key, level };
  }

  function syncVibe() {
    if (!haptics.isConnected()) return;
    const mine = myVibes();
    if (!mine.length) {
      if (driving) { haptics.pauseForfeitVibe(); driving = null; }
      return;
    }
    const level = Math.max(...mine.map(v => v.level));
    const secs = Math.max(...mine.map(v => msLeft(v.endsInMs))) / 1000;
    const sharedV = mine.find(v => v.shared);
    const key = sharedV ? `s${sharedV.id}` : 'own';
    if (!driving || driving.key !== key) { startDrive(mine, key, level, secs); return; }
    if (level !== driving.level) { haptics.setForfeitIntensity(level); driving.level = level; }
    const have = haptics.getForfeitSeconds();
    if (secs > have + 0.3) haptics.addForfeitSeconds(secs - have);
    else if (secs < have - 1) startDrive(mine, key, level, secs); // a vibe ended early (escaped)
  }

  function stopLocal() {
    driving = null;
    haptics.pauseForfeitVibe();
  }

  // ── Socket handlers ────────────────────────────────────────────────────────

  const onState = (ev) => {
    const hadView = !!view;
    const prevLives = view ? view.lives[me()] : null;
    view = ev.detail.view;
    viewAt = Date.now();
    closedBy = null;
    const mine = view.instants.filter(f => f.who === me());
    if (hadView && mine.some(f => !seenInstants.has(f.id))) haptics.pulse(0.6, 300);
    seenInstants = new Set(view.instants.map(f => f.id));
    if (hadView && prevLives != null && view.lives[me()] < prevLives && !myVibes().length) haptics.pulse(0.9, 250);
    if (view.over && !overPlayed) {
      overPlayed = true;
      stopLocal();
      if (view.over.winner === me()) haptics.winPattern(); else haptics.losePattern();
    }
    syncVibe();
    render();
  };

  const onError = (ev) => {
    errMsg = ev.detail.error || 'Not allowed.';
    clearTimeout(errTimer);
    errTimer = setTimeout(() => { errMsg = ''; render(); }, 3000);
    render();
  };

  const onClosed = (ev) => {
    if (view?.over) return;
    closedBy = ev.detail.from || 'someone';
    stopLocal();
    render();
  };

  const onJoined = () => socket.send({ type: MSG.HILO_SYNC });
  const onPeerLeft = () => { peerGone = true; renderDisc(); };
  const onPeerBack = () => { peerGone = false; renderDisc(); };
  const onPanic = () => {
    for (const v of myVibes()) suppressed.add(v.id);
    driving = null;
    render();
  };

  socket.addEventListener(MSG.HILO_STATE, onState);
  socket.addEventListener(MSG.HILO_ERROR, onError);
  socket.addEventListener(MSG.HILO_CLOSED, onClosed);
  socket.addEventListener(MSG.JOINED, onJoined);
  socket.addEventListener(MSG.PEER_LEFT, onPeerLeft);
  socket.addEventListener(MSG.PEER_RECONNECTED, onPeerBack);
  window.addEventListener('vibe-panic', onPanic);

  // ── Ticking countdowns ─────────────────────────────────────────────────────

  function tick() {
    if (!view) return;
    for (const el of mainEl.querySelectorAll('[data-ends]')) {
      const left = Math.max(0, Number(el.dataset.ends) - Date.now());
      el.textContent = el.dataset.fmt === 'clock'
        ? `${Math.floor(left / 60000)}:${String(Math.floor(left / 1000) % 60).padStart(2, '0')}`
        : fmtS(left / 1000);
    }
    syncVibe();
  }
  const tickTimer = setInterval(tick, 200);

  // ── Keyboard: Space escapes the vibe on me with the most time left ─────────

  function escapeTarget() {
    const mine = myVibes();
    if (!mine.length) return null;
    return mine.reduce((a, b) => (msLeft(b.endsInMs) > msLeft(a.endsInMs) ? b : a));
  }
  const onKey = (e) => {
    if (e.code !== 'Space' || e.target?.tagName === 'INPUT' || e.target?.tagName === 'TEXTAREA') return;
    const v = escapeTarget();
    if (!v || view?.over) return;
    e.preventDefault();
    send('escape', { vibeId: v.id });
  };
  window.addEventListener('keydown', onKey);

  // ── Rendering ──────────────────────────────────────────────────────────────

  function renderDisc() {
    const wrap = root.querySelector('#hl2-disc');
    if (!wrap) return;
    wrap.innerHTML = peerGone && !view?.over
      ? `<div class="hilo-disconnect-row"><span>${nm(opp())} disconnected — waiting for them to come back…</span>
         <button id="hl2-peer-lobby" class="ghost">Return to Lobby</button></div>`
      : '';
    wrap.querySelector('#hl2-peer-lobby')?.addEventListener('click', leave);
  }

  function hearts(r) {
    const n = view.lives[r];
    const lostN = Math.max(0, view.startLives - n);
    return `<span class="hl2-hearts">${'♥'.repeat(n)}<span class="hl2-lost">${'♡'.repeat(lostN)}</span></span>`;
  }

  function playerBox(r) {
    const isG = view.guesser === r;
    const tag = view.over ? '' : isG ? '<span class="hl2-tag hl2-tag-g">🎯 Guesser</span>' : '<span class="hl2-tag hl2-tag-d">🃏 Dealer</span>';
    return `
      <div class="hl2-player ${r === me() ? 'hl2-me' : 'hl2-opp'} ${isG && !view.over ? 'hl2-active' : ''}">
        <div class="hl2-pname">${nm(r)}${r === me() ? ' <span class="hl2-you">(you)</span>' : ''}</div>
        <div>${hearts(r)} ${view.mirrors[r] ? '<span class="hl2-mirror" title="Holding a Mirror">🪞</span>' : ''}</div>
        ${tag}
      </div>`;
  }

  function statusRow() {
    const lo = view.lastOrders
      ? '<span class="hl2-chip hl2-chip-hot">🔔 Last Orders</span>'
      : view.lastOrdersInMs != null
        ? `<span class="hl2-chip" title="At Last Orders every vibe runs at 100%, you can bank after any correct guess, and every miss gets you a forfeit">🔔 Last Orders in <b data-ends="${viewAt + view.lastOrdersInMs}" data-fmt="clock"></b></span>`
        : '';
    return `
      <div class="hl2-status">
        <span class="hl2-chip hl2-heat-${Math.min(view.heat, 8)}" title="Heat rises every round: bigger pots, stronger vibes, harder forfeits">🔥 Heat ${view.heat} · ×${view.heatMult} · Tier ${view.tier}</span>
        ${lo}
        <span class="hl2-chip" title="${view.decks} deck${view.decks === 1 ? '' : 's'} — the game ends when they run out">🂠 ${view.deckLeft} left</span>
      </div>`;
  }

  function potMeter() {
    const scale = Math.max(50, view.pot) * 1.05;
    const w = Math.min(100, (view.pot / scale) * 100);
    const line = Math.min(100, (view.dangerLine / scale) * 100);
    const past = view.pot > view.dangerLine || view.lastOrders;
    const bankFrom = view.deckLeft === 0 ? 1 : view.minStreak;
    return `
      <div class="hl2-pot">
        <div class="hl2-pot-head">
          <span>Pot <b>${fmtS(view.pot)}</b> at <b>${pct(view.intensity)}</b></span>
          <span>Streak <b>${view.streak}</b> <span class="hl2-dim">(bank from ${bankFrom})</span></span>
          ${view.doubled ? '<span class="hl2-chip hl2-chip-hot">✖2 Doubled</span>' : ''}
          ${view.potCards ? `<span class="hl2-chip">🎴 ×${view.potCards}</span>` : ''}
        </div>
        <div class="hl2-bar">
          <div class="hl2-fill ${past ? 'hl2-fill-past' : ''}" style="width:${w}%"></div>
          ${view.dangerLine > 0 ? `<div class="hl2-line" style="left:${line}%" title="Danger line: miss past it and the dealer picks you a forfeit"><span>${fmtS(view.dangerLine)}</span></div>` : ''}
        </div>
        <div class="hl2-dim hl2-small">${past
          ? (view.lastOrders ? 'Last Orders: every vibe at 100% — any miss gets you a forfeit.' : '⚠ Past the danger line — a miss now gets you a forfeit.')
          : 'Below the danger line — a miss gets no forfeit, but half the pot backfires.'}</div>
      </div>`;
  }

  function revealLine() {
    const r = view.reveal;
    if (!r) return '';
    const dirW = (d) => (d === 'higher' ? '▲ Higher' : '▼ Lower');
    let txt;
    if (r.result === 'snap') txt = `💥 Snap! ${r.card.name}${r.card.suit} matched.`;
    else if (r.result === 'correct') txt = `✓ ${r.card.name}${r.card.suit} — ${dirW(r.guess)} was right. +${fmtS(r.add)}${r.caught ? ' · 🤥 the claim was a lie!' : ''}`;
    else txt = `✗ ${r.card.name}${r.card.suit} — ${dirW(r.guess)} missed.`;
    const how = r.trust ? 'trusted' : 'called';
    const tail = view.bluff ? ` <span class="hl2-dim">(claim ${dirW(r.claim)}, ${how})</span>` : '';
    return `<div class="hl2-reveal hl2-reveal-${r.result}">${txt}${tail}</div>`;
  }

  function table() {
    const isD = me() === view.dealer;
    let right;
    if (view.next && isD) {
      right = `<div class="hl2-col"><div class="hl2-label">Next card — only you see it</div>${cardHtml(view.next, 'hl2-secret')}</div>`;
    } else if (view.bluff && view.phase === 'call' && view.claim) {
      right = `<div class="hl2-col"><div class="hl2-label">${nm(view.dealer)} claims</div>
        <div class="hl2-claim hl2-claim-${view.claim}">${view.claim === 'higher' ? '▲ HIGHER' : '▼ LOWER'}</div></div>`;
    } else {
      right = `<div class="hl2-col"><div class="hl2-label">Next</div>${cardHtml(null)}</div>`;
    }
    return `
      <div class="hl2-table">
        <div class="hl2-col"><div class="hl2-label">Current card</div>${cardHtml(view.current)}</div>
        <div class="hl2-odds">
          <div title="Chance the next card is higher, from what's left in the deck">▲ ${Math.round(view.odds.higher)}%</div>
          <div title="Chance the next card is lower">▼ ${Math.round(view.odds.lower)}%</div>
          <div class="hl2-dim hl2-small">tie ${Math.max(0, Math.round(100 - view.odds.higher - view.odds.lower))}%</div>
        </div>
        ${right}
      </div>`;
  }

  function actions() {
    const g = view.guesser, d = view.dealer;
    const iG = me() === g, iD = me() === d;
    const fx = view.effects[me()] || [];
    const waitingInstant = view.instants.length > 0;
    if (waitingInstant) {
      const f = view.instants[0];
      return `<div class="hl2-actions"><div class="hl2-wait">⏸ Waiting for ${nm(f.who)} to finish a forfeit…</div></div>`;
    }
    if (view.phase === 'pick' && view.pick) {
      const p = view.pick;
      if (p.picker === me()) {
        return `<div class="hl2-actions"><div class="hl2-prompt">${esc(p.why)} — pick a forfeit for ${nm(p.victim)}:</div>
          <div class="hl2-pick">${p.options.map((c, i) => `
            <button class="hl2-fcard" data-pick="${i}"><span class="hl2-ftier">Tier ${c.tier} · ${c.speed === 'l' ? 'lingering' : c.speed === 't' ? 'tab' : 'instant'}</span>${esc(c.text)}</button>`).join('')}
          </div></div>`;
      }
      return `<div class="hl2-actions"><div class="hl2-wait">${esc(p.why)} — ${nm(p.picker)} is picking a forfeit for ${p.victim === me() ? 'you' : nm(p.victim)}…</div></div>`;
    }
    if (view.phase === 'claim' && !view.bluff) {
      const dd = iD && view.ddAvailable
        ? `<button class="hl2-dd" data-act="double" title="Once per Heat level. If they bank you take double; if they miss they take the whole doubled pot.">✖2 Double Down (pot → ${fmtS(view.pot * 2)})</button>` : '';
      if (iG) {
        return `<div class="hl2-actions">
          <div class="hl2-prompt">Higher or lower than ${view.current.name}${view.current.suit}?</div>
          <div class="hl2-btns">
            <button class="hl2-big hl2-up" data-guess="higher">▲ Higher<span>${Math.round(view.odds.higher)}%</span></button>
            <button class="hl2-big hl2-down" data-guess="lower">▼ Lower<span>${Math.round(view.odds.lower)}%</span></button>
          </div>
        </div>`;
      }
      return `<div class="hl2-actions"><div class="hl2-wait">${nm(g)} is guessing higher or lower…</div>${dd}</div>`;
    }
    if (view.phase === 'claim') {
      if (iD) {
        const truth = view.next ? (view.next.value > view.current.value ? 'higher' : view.next.value < view.current.value ? 'lower' : 'tie') : null;
        const mustTruth = fx.includes('truthClaim') && truth && truth !== 'tie';
        return `<div class="hl2-actions">
          <div class="hl2-prompt">You're the dealer. ${truth === 'tie' ? "It's a tie — a Snap is coming whatever you say." : `The truth is <b>${truth === 'higher' ? '▲ Higher' : '▼ Lower'}</b>.`} What do you claim?</div>
          <div class="hl2-btns">
            <button class="hl2-big hl2-up" data-claim="higher" ${mustTruth && truth !== 'higher' ? 'disabled' : ''}>▲ Higher</button>
            <button class="hl2-big hl2-down" data-claim="lower" ${mustTruth && truth !== 'lower' ? 'disabled' : ''}>▼ Lower</button>
          </div>
          ${mustTruth ? '<div class="hl2-dim hl2-small">Your forfeit: this claim must be the truth.</div>' : ''}
          ${view.ddAvailable ? `<button class="hl2-dd" data-act="double" title="Once per Heat level. If they bank you take double; if they miss they take the whole doubled pot.">✖2 Double Down (pot → ${fmtS(view.pot * 2)})</button>` : ''}
        </div>`;
      }
      return `<div class="hl2-actions"><div class="hl2-wait">🃏 ${nm(d)} is looking at the next card…</div></div>`;
    }
    if (view.phase === 'call') {
      if (iG) {
        const mustCall = fx.includes('mustCall');
        const other = view.claim === 'higher' ? 'lower' : 'higher';
        const pT = view.odds[view.claim], pC = view.odds[other];
        return `<div class="hl2-actions">
          <div class="hl2-prompt">${nm(d)} says <b>${view.claim === 'higher' ? '▲ Higher' : '▼ Lower'}</b>. Do you believe them?</div>
          <div class="hl2-btns">
            <button class="hl2-big hl2-trust" data-call="trust" ${mustCall ? 'disabled' : ''}>🤝 Trust<span>go ${view.claim} · ${Math.round(pT)}%</span></button>
            <button class="hl2-big hl2-callit" data-call="callit">🫵 Call it<span>go ${other} · ${Math.round(pC)}%</span></button>
          </div>
          ${mustCall ? '<div class="hl2-dim hl2-small">Your forfeit: you have to Call it.</div>' : ''}
          <div class="hl2-dim hl2-small">Call it and be right = they were lying: they take ${25}s at 100%.</div>
        </div>`;
      }
      return `<div class="hl2-actions"><div class="hl2-wait">You claimed <b>${view.claim === 'higher' ? '▲ Higher' : '▼ Lower'}</b>${view.truthful === false ? ' (a lie 🤫)' : view.truthful ? ' (the truth)' : ''}. ${nm(g)} is deciding…</div></div>`;
    }
    if (view.phase === 'decide') {
      if (iG) {
        const lastCard = view.deckLeft === 0;
        const canBank = lastCard || view.streak >= view.minStreak;
        return `<div class="hl2-actions">
          <div class="hl2-prompt">${lastCard ? `Right — and that was the last card! Bank the pot on ${nm(d)}.` : `Right! Bank the pot on ${nm(d)}, or push your luck?`}</div>
          <div class="hl2-btns">
            <button class="hl2-big hl2-bank" data-act="bank" ${canBank ? '' : 'disabled'}>💰 Bank ${fmtS(view.pot)}<span>at ${pct(view.intensity)}</span></button>
            ${lastCard ? '' : '<button class="hl2-big hl2-push" data-act="push">➡ Push<span>next card</span></button>'}
          </div>
          ${canBank ? '' : `<div class="hl2-dim hl2-small">You need ${view.minStreak} correct guesses in a row before you can bank.</div>`}
        </div>`;
      }
      return `<div class="hl2-actions"><div class="hl2-wait">${nm(g)} is deciding: bank ${fmtS(view.pot)} on you, or push…</div></div>`;
    }
    if (view.phase === 'deckout') {
      return `<div class="hl2-actions"><div class="hl2-wait">🂠 The deck has run out. The last vibes play out, then the game ends — more lives wins; on equal lives, less vibe time taken wins (you ${view.vibeTaken[me()]}s · ${nm(opp())} ${view.vibeTaken[opp()]}s so far).</div></div>`;
    }
    return '';
  }

  function vibePanel() {
    if (!view.vibes.length) return '';
    const rows = [];
    for (const v of view.vibes) {
      for (const [r, t] of Object.entries(v.targets)) {
        if (t.state !== 'on') continue;
        const mineRow = r === me();
        const silenced = mineRow && suppressed.has(v.id);
        const lastLife = view.lives[r] <= 1;
        const noEsc = (view.effects[r] || []).includes('noEscape');
        const canMirror = mineRow && v.kind === 'pot' && !v.mirror && view.mirrors[me()] && v.from && !v.targets[v.from];
        rows.push(`
          <div class="hl2-vibe ${mineRow ? 'hl2-vibe-me' : ''} ${v.mirror ? 'hl2-vibe-mirror' : ''}">
            <div class="hl2-vibe-head">
              <span>${v.mirror ? '🪞 Mirror duel' : VIBE_LABEL[v.kind] || 'Vibe'} — ${mineRow ? '<b>you</b>' : nm(r)}</span>
              <span><b data-ends="${viewAt + v.endsInMs}"></b> at ${pct(v.level)}${silenced ? ' <span class="hl2-dim">(stopped here)</span>' : ''}</span>
            </div>
            <div class="hl2-price"><span class="hl2-dim">Escape price:</span> ${t.price.map(esc).join(' <b>+</b> ')}</div>
            ${mineRow ? `<div class="hl2-btns hl2-btns-sm">
              <button class="hl2-esc" data-escape="${v.id}" ${noEsc ? 'disabled' : ''}>${lastLife ? '⚠ Escape (last life — you lose)' : 'Escape <kbd>Space</kbd> · −1 life + price'}</button>
              ${canMirror ? `<button class="hl2-mirror-btn" data-mirror="${v.id}" title="${nm(v.from)} takes the same vibe; first to press Space loses a life and pays both prices">🪞 Play Mirror</button>` : ''}
            </div>${noEsc ? '<div class="hl2-dim hl2-small">Your forfeit: no escaping until the next Snap.</div>' : ''}` : ''}
          </div>`);
      }
    }
    return rows.length ? `<div class="hl2-vibes">${rows.join('')}</div>` : '';
  }

  function forfeitStrip() {
    if (!view.lingering.length) return '';
    return `<div class="hl2-strip"><div class="hl2-label">Active forfeits</div>${view.lingering.map(f => `
      <div class="hl2-linger ${f.who === me() ? 'hl2-linger-me' : ''}">
        <b>${f.who === me() ? 'You' : nm(f.who)}:</b> ${esc(f.text)}
        <span class="hl2-dim">· ${UNTIL_LABEL[f.until] || ''}${f.until === 'cards' ? `: ${f.n} card${f.n === 1 ? '' : 's'} left` : ''}</span>
        ${f.until === 'manual' && f.who === me() ? `<button class="hl2-mini" data-linger="${f.id}">Done</button>` : ''}
      </div>`).join('')}</div>`;
  }

  function tabsBox(open = false) {
    const t = view.tabs;
    const list = (r) => (t[r].length
      ? `<ul>${t[r].map(x => `<li>${esc(x.text)}${x.movedFrom ? ' <span class="hl2-dim">(moved over)</span>' : ''}</li>`).join('')}</ul>`
      : '<div class="hl2-dim hl2-small">Nothing owed.</div>');
    return `<details class="hl2-tabs" ${open ? 'open' : ''}><summary>📝 Tabs — you ${t[me()].length} · ${nm(opp())} ${t[opp()].length}</summary>
      <div class="hl2-tabcols"><div><b>You</b>${list(me())}</div><div><b>${nm(opp())}</b>${list(opp())}</div></div></details>`;
  }

  function logBox() {
    const items = view.log.slice(-8).reverse();
    return `<div class="hl2-log">${items.map(l => `<div class="${l.who === me() ? 'hl2-log-me' : ''}">${esc(l.text)}</div>`).join('')}</div>`;
  }

  function instantModal() {
    const f = view.instants.find(x => x.who === me());
    if (!f) return '';
    return `<div class="hilo-overlay hl2-overlay"><div class="hilo-overlay-box hl2-fmodal">
      <div class="hl2-ftier">${esc(f.why || 'Forfeit')} · Tier ${f.tier}</div>
      <div class="hl2-ftext">${esc(f.text)}</div>
      <button class="hl2-big" data-instant="${f.id}">✓ Done</button>
    </div></div>`;
  }

  function rulesBox() {
    return `<details class="hl2-rules"><summary>How to play</summary><ul>
      ${view.bluff ? `<li><b>Dealer</b> sees the next card and claims Higher or Lower — truth or lie. <b>Guesser</b> Trusts it or Calls it.</li>` : `<li><b>Guesser</b> calls Higher or Lower on the next card. The other player is the <b>dealer</b>.</li>`}
      <li>Right: the card's seconds go in the pot (riskier calls pay more). Then <b>Bank</b> it on the dealer or <b>Push</b>.</li>
      ${view.bluff ? '<li>Catch a lie (Call it and be right): the dealer takes 25s at 100%.</li>' : ''}
      <li>Miss: half the pot backfires on you. Past the <b>danger line</b> the dealer also picks you a forfeit.</li>
      <li>The only way to lose a life is escaping a vibe.</li>
      <li>The game ends when the deck runs out (${view.decks} deck${view.decks === 1 ? '' : 's'}): more lives wins; on equal lives, whoever took less vibe time wins.</li>
      <li><b>Space</b> escapes a vibe on you: −1 life and you pay the escape price shown. On your last life, escaping loses.</li>
      <li><b>Mirror</b>: earned by holding on through a 25s+ pot at 50%+. Play it on a pot banked on you — the banker takes it too, and the first to press Space loses a life and pays both prices.</li>
      <li><b>Double Down</b>: the dealer can double the pot after a Push, once per Heat level.</li>
      <li><b>Snap</b> (a tie): you both take the pot. Run out of lives and you lose.</li>
    </ul></details>`;
  }

  function overScreen() {
    const o = view.over;
    const won = o.winner === me();
    let settle = '';
    if (view.phase === 'settle') {
      if (won) {
        settle = `<div class="hl2-prompt">Before you settle up: move one item from your tab onto ${nm(o.loser)}'s?</div>
          <div class="hl2-pick">${view.tabs[me()].map(x => `<button class="hl2-fcard" data-move="${x.id}">${esc(x.text)}</button>`).join('')}</div>
          <button class="ghost" data-act="skip_move">Keep my tab as it is</button>`;
      } else {
        settle = `<div class="hl2-wait">${nm(o.winner)} may move one item from their tab onto yours…</div>`;
      }
    }
    return `<div class="hl2-over">
      <h2 class="${won ? 'hl2-win' : 'hl2-lose'}">${won ? '🏆 You win!' : '💀 You lose'}</h2>
      <div class="hl2-dim">${esc(o.reason)}</div>
      <div class="hl2-players">${playerBox(me())}${playerBox(opp())}</div>
      ${o.moved ? `<div class="hl2-small">↪ ${nm(o.winner)} moved “${esc(o.moved)}” onto ${nm(o.loser)}'s tab.</div>` : ''}
      ${settle}
      ${view.phase === 'over' ? `<div class="hl2-prompt">Settle up — each of you pays your whole tab.</div>${tabsBox(true)}` : ''}
      <button id="hl2-back">Back to Lobby</button>
    </div>`;
  }

  function render() {
    renderDisc();
    if (closedBy) {
      mainEl.innerHTML = `<div class="hl2-over"><h2>Game closed</h2><p>${nm(closedBy)} left the game.</p><button id="hl2-back">Back to Lobby</button></div>`;
      mainEl.querySelector('#hl2-back').addEventListener('click', leave);
      return;
    }
    if (!view) return;
    // Keep <details> panels open across re-renders.
    const wasOpen = new Set([...mainEl.querySelectorAll('details[open]')].map(d => d.className));
    if (view.over) {
      mainEl.innerHTML = overScreen();
    } else {
      mainEl.innerHTML = `
        <div class="hl2-players">${playerBox(me())}${playerBox(opp())}</div>
        ${statusRow()}
        ${forfeitStrip()}
        ${table()}
        ${revealLine()}
        ${potMeter()}
        ${errMsg ? `<div class="hl2-err">${esc(errMsg)}</div>` : ''}
        ${actions()}
        ${vibePanel()}
        ${tabsBox()}
        ${logBox()}
        ${rulesBox()}
        <div style="text-align:center"><button class="ghost hl2-tapout" id="hl2-tapout">Tap Out (counts as a loss)</button></div>
        ${instantModal()}`;
    }
    for (const d of mainEl.querySelectorAll('details')) if (wasOpen.has(d.className)) d.open = true;
    tick();
  }

  // One delegated click handler for everything rendered into main.
  mainEl.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.disabled) return;
    const ds = b.dataset;
    if (ds.guess) send('guess', { dir: ds.guess });
    else if (ds.claim) send('claim', { dir: ds.claim });
    else if (ds.call) send('call', { trust: ds.call === 'trust' });
    else if (ds.act) send(ds.act);
    else if (ds.pick != null) send('pick', { index: Number(ds.pick) });
    else if (ds.escape) send('escape', { vibeId: Number(ds.escape) });
    else if (ds.mirror) send('mirror', { vibeId: Number(ds.mirror) });
    else if (ds.instant) send('instant_done', { id: Number(ds.instant) });
    else if (ds.linger) send('linger_done', { id: Number(ds.linger) });
    else if (ds.move) send('move', { id: Number(ds.move) });
    else if (b.id === 'hl2-back') leave();
    else if (b.id === 'hl2-tapout') {
      if (b.dataset.confirm) send('tap_out');
      else { b.dataset.confirm = '1'; b.textContent = 'Really tap out? Click again'; }
    }
  });

  function leave() {
    state.seed = null;
    navigate(`#/session/${state.sessionId}`);
  }

  root.querySelector('#hl2-leave').addEventListener('click', () => {
    if (view && !view.over) send('leave');
    leave();
  });

  root.querySelector('#hl2-vibe-btn').addEventListener('click', async () => {
    const btn = root.querySelector('#hl2-vibe-btn');
    if (haptics.isConnected()) return;
    btn.textContent = 'Connecting…';
    btn.disabled = true;
    try {
      const dev = await haptics.connect();
      btn.textContent = dev ? `📳 ${dev.name}` : 'No device';
      btn.disabled = !!dev;
      driving = null;
      syncVibe();
    } catch {
      btn.textContent = 'Connect Vibe';
      btn.disabled = false;
    }
  });

  window.addEventListener('hashchange', () => {
    socket.removeEventListener(MSG.HILO_STATE, onState);
    socket.removeEventListener(MSG.HILO_ERROR, onError);
    socket.removeEventListener(MSG.HILO_CLOSED, onClosed);
    socket.removeEventListener(MSG.JOINED, onJoined);
    socket.removeEventListener(MSG.PEER_LEFT, onPeerLeft);
    socket.removeEventListener(MSG.PEER_RECONNECTED, onPeerBack);
    window.removeEventListener('vibe-panic', onPanic);
    window.removeEventListener('keydown', onKey);
    clearInterval(tickTimer);
    clearTimeout(errTimer);
    vibeModeBarInstance.destroy();
    stopLocal();
  }, { once: true });

  socket.send({ type: MSG.HILO_SYNC });
}

const CSS = `
.hl2{display:flex;flex-direction:column;gap:12px;width:100%;max-width:680px;padding:16px 16px 80px;margin:0 auto}
.hl2-title{flex:1;text-align:center;font-weight:800;font-size:18px;letter-spacing:.02em}
.hl2-title span{color:var(--gold);font-weight:600;font-size:13px;margin-left:6px}
#hl2-main{display:flex;flex-direction:column;gap:12px}
.hl2-players{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.hl2-player{background:var(--panel);border:1px solid #25304d;border-radius:12px;padding:10px 12px;display:flex;flex-direction:column;gap:4px}
.hl2-player.hl2-active{border-color:var(--accent);box-shadow:0 0 0 1px var(--accent) inset}
.hl2-pname{font-weight:700}
.hl2-me .hl2-pname{color:var(--accent)} .hl2-opp .hl2-pname{color:var(--gold)}
.hl2-you{color:var(--muted);font-weight:400;font-size:12px}
.hl2-hearts{color:#ff5577;letter-spacing:2px;font-size:16px}
.hl2-lost{color:#3a4566}
.hl2-tag{font-size:12px;align-self:flex-start;padding:2px 8px;border-radius:999px;background:#1c2540}
.hl2-tag-g{color:var(--accent)} .hl2-tag-d{color:var(--gold)}
.hl2-status{display:flex;gap:8px;flex-wrap:wrap;justify-content:center}
.hl2-chip{font-size:12px;padding:4px 10px;border-radius:999px;background:#1a2238;border:1px solid #2a3556;color:var(--ink)}
.hl2-chip-hot{background:#4a1424;border-color:#ff5577;color:#ffd0da}
.hl2-heat-2,.hl2-heat-3,.hl2-heat-4{border-color:#ff9944}
.hl2-heat-5,.hl2-heat-6,.hl2-heat-7,.hl2-heat-8{border-color:#ff5577;background:#3a1420}
.hl2-table{display:flex;justify-content:center;align-items:center;gap:22px}
.hl2-col{display:flex;flex-direction:column;align-items:center;gap:6px}
.hl2-label{font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.06em}
.hl2-card{width:96px;height:140px}
.hl2-secret{outline:3px dashed var(--gold);outline-offset:3px}
.hl2-q{font-size:40px;color:#3a4566;font-weight:800}
.hl2-odds{display:flex;flex-direction:column;gap:4px;font-weight:700;font-size:15px;text-align:center}
.hl2-claim{width:96px;height:140px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:18px;border:2px solid}
.hl2-claim-higher{color:var(--accent);border-color:var(--accent);background:#0f2a2a}
.hl2-claim-lower{color:var(--warn);border-color:var(--warn);background:#2a0f18}
.hl2-reveal{text-align:center;font-size:14px;padding:6px 10px;border-radius:8px;background:#141c30}
.hl2-reveal-correct{color:var(--accent)} .hl2-reveal-miss{color:var(--warn)} .hl2-reveal-snap{color:var(--gold)}
.hl2-pot{background:var(--panel);border:1px solid #25304d;border-radius:12px;padding:10px 12px;display:flex;flex-direction:column;gap:8px}
.hl2-pot-head{display:flex;gap:12px;flex-wrap:wrap;align-items:center;font-size:14px}
.hl2-bar{position:relative;height:16px;border-radius:8px;background:#0c1222;border:1px solid #25304d;margin:10px 0 4px}
.hl2-fill{height:100%;border-radius:8px;background:linear-gradient(90deg,#2bd6a8,#5cffd4);transition:width .3s}
.hl2-fill-past{background:linear-gradient(90deg,#ff9944,#ff5577)}
.hl2-line,.hl2-ko{position:absolute;top:-6px;bottom:-6px;width:2px;background:#ffcc44}
.hl2-ko{background:#ff5577}
.hl2-line span,.hl2-ko span{position:absolute;top:-14px;left:50%;transform:translateX(-50%);font-size:10px;white-space:nowrap;color:inherit}
.hl2-line span{color:#ffcc44} .hl2-ko span{color:#ff5577}
.hl2-dim{color:var(--muted)} .hl2-small{font-size:12px}
.hl2-err{color:var(--warn);text-align:center;font-size:13px}
.hl2-actions{display:flex;flex-direction:column;align-items:center;gap:10px;background:#10172a;border:1px solid #25304d;border-radius:12px;padding:12px}
.hl2-prompt{text-align:center;font-size:15px}
.hl2-wait{text-align:center;color:var(--muted);font-size:14px;padding:8px}
.hl2-btns{display:flex;gap:10px;flex-wrap:wrap;justify-content:center}
.hl2-big{min-width:140px;padding:12px 18px;font-size:16px;font-weight:800;border-radius:10px;display:flex;flex-direction:column;align-items:center;gap:2px}
.hl2-big span{font-size:11px;font-weight:500;opacity:.85}
.hl2-big:disabled{opacity:.35;cursor:not-allowed}
.hl2-up,.hl2-trust,.hl2-bank{background:#11806a} .hl2-down,.hl2-callit{background:#a3324c} .hl2-push{background:#2c3a66}
.hl2-dd{background:#5a3a0a;border:1px solid var(--gold);color:#ffe7a8;padding:8px 14px;border-radius:8px;font-weight:700}
.hl2-pick{display:flex;gap:10px;flex-wrap:wrap;justify-content:center}
.hl2-fcard{max-width:250px;min-height:90px;text-align:left;background:#f6f1e4;color:#1a1a1a;border:2px solid #c9b98a;border-radius:10px;padding:10px 12px;font-size:14px;display:flex;flex-direction:column;gap:6px}
.hl2-fcard:hover{border-color:var(--gold);transform:translateY(-2px)}
.hl2-ftier{font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#8a6d1e;font-weight:700}
.hl2-vibes{display:flex;flex-direction:column;gap:8px}
.hl2-vibe{background:#1a1428;border:1px solid #4a2c6a;border-radius:10px;padding:10px 12px;display:flex;flex-direction:column;gap:6px}
.hl2-vibe-me{background:#2a1230;border-color:#ff5577;animation:hl2-throb 1.4s ease-in-out infinite}
.hl2-vibe-mirror{border-color:var(--gold)}
@keyframes hl2-throb{0%,100%{box-shadow:0 0 0 0 rgba(255,85,119,.35)}50%{box-shadow:0 0 0 6px rgba(255,85,119,0)}}
.hl2-vibe-head{display:flex;justify-content:space-between;gap:8px;font-size:14px}
.hl2-price{font-size:13px;background:#f6f1e4;color:#1a1a1a;border-radius:6px;padding:6px 8px}
.hl2-price .hl2-dim{color:#7a6a40}
.hl2-btns-sm button{padding:6px 12px;font-size:13px}
.hl2-esc{background:#7a1f33} .hl2-mirror-btn{background:#5a4a12;border:1px solid var(--gold)}
.hl2-strip{background:#141a2c;border:1px dashed #3a4566;border-radius:10px;padding:8px 10px;display:flex;flex-direction:column;gap:4px}
.hl2-linger{font-size:13px}
.hl2-linger-me b{color:var(--accent)}
.hl2-mini{padding:2px 8px;font-size:11px;margin-left:6px}
.hl2-tabs,.hl2-rules{background:#10172a;border:1px solid #25304d;border-radius:10px;padding:8px 12px;font-size:13px}
.hl2-tabs summary,.hl2-rules summary{cursor:pointer;color:var(--muted)}
.hl2-tabcols{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:6px}
.hl2-tabcols ul,.hl2-rules ul{margin:4px 0;padding-left:18px}
.hl2-log{font-size:12px;color:var(--muted);display:flex;flex-direction:column;gap:2px;max-height:150px;overflow:auto}
.hl2-log-me{color:#b8c4e6}
.hl2-fmodal{text-align:center;display:flex;flex-direction:column;gap:14px;align-items:center;max-width:380px}
.hl2-ftext{font-size:20px;font-weight:700;line-height:1.35}
.hl2-over{display:flex;flex-direction:column;gap:12px;align-items:center;text-align:center}
.hl2-over .hl2-players{width:100%}
.hl2-win{color:var(--accent)} .hl2-lose{color:var(--warn)}
.hl2-tapout{font-size:12px;padding:6px 12px;opacity:.7}
@media (max-width:520px){.hl2-table{gap:10px}.hl2-card,.hl2-claim{width:78px;height:114px}.hl2-big{min-width:120px}}
`;
