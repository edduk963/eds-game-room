// Lobby "Vibe Control" screen: pick a pattern, tempo and intensity for any player's
// device, see the pattern as a live graph, and optionally Sync every device to one
// shared pattern (same seed, so even Random makes the same moves on every device).
//
// Pattern and tempo use the session-wide per-player settings (state.vibeModes /
// state.vibeTempo via MSG.VIBE_MODE_SET / MSG.VIBE_TEMPO_SET), so a pick here also
// applies in games. Intensity, presence and sync go over MSG.VIBE_CTRL; the server keeps
// the latest copy so a screen opened late catches up. A device only buzzes while its
// owner has this screen open.

import { socket } from './net/socket.js';
import { state } from './state.js';
import { MSG } from './shared/messages.js';
import * as haptics from './haptics.js';
import { VIBE_MODES, createVibeModeDriver } from './vibeModes.js';
import { TEMPO_OPTIONS } from './vibeModeBar.js';
import { makeRng } from './game/seededRng.js';

const GRAPH_SECS = 5;
const GRAPH_HZ = 50;
const GRAPH_N = GRAPH_SECS * GRAPH_HZ;

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

let openInstance = null;

export function openVibeControl() {
  if (openInstance) return;
  const me = state.role;
  // The player list follows the lobby, so someone who joins after this screen was opened
  // still gets their own panel and slider.
  const players = [];
  const levels = {};
  function loadPlayers() {
    const list = [{ role: 'host', name: state.hostName || 'Host' }];
    if (state.guestName) list.push({ role: 'guest', name: state.guestName });
    if (state.guest2Name) list.push({ role: 'guest2', name: state.guest2Name });
    list.sort((a, b) => (a.role === me ? -1 : b.role === me ? 1 : 0)); // me first
    players.splice(0, players.length, ...list);
    for (const r of Object.keys(levels)) if (!list.some(p => p.role === r)) delete levels[r];
    for (const p of list) if (!(p.role in levels)) levels[p.role] = 0;
  }
  loadPlayers();
  const nameOf = (r) => esc(players.find(p => p.role === r)?.name || r);

  const open = { [me]: true };
  let sync = null; // { on, mode, tempo, level, seed }

  const send = (kind, extra = {}) => socket.send({ type: MSG.VIBE_CTRL, kind, ...extra });
  // In sync mode each player's level is the shared level plus their own adjustment.
  const trimOf = (r) => sync?.trim?.[r] || 0;
  const syncLevelOf = (r) => (sync ? Math.max(0, Math.min(1, sync.level + (sync.level > 0 ? trimOf(r) : 0))) : 0);
  const modeOf = (r) => state.vibeModes?.[r] || 'random';
  const tempoOf = (r) => state.vibeTempo?.[r] || 1;

  const overlay = document.createElement('div');
  overlay.className = 'instructions-overlay vc-overlay';
  document.body.appendChild(overlay);

  // ── Device ─────────────────────────────────────────────────────────────────

  // Only touch the device when something changes for it: re-applying "0" on every remote
  // update sent an idle toy a burst of forced stops each time anyone moved a control.
  let myRunning = false;
  function applyMine() {
    if (!haptics.isConnected()) return;
    const lvl = sync?.on ? syncLevelOf(me) : (levels[me] || 0);
    if (lvl <= 0) {
      if (myRunning) { haptics.stopTestPreview(); myRunning = false; }
      return;
    }
    if (sync?.on) haptics.startPatternPreview(lvl, { mode: sync.mode, seed: sync.seed, tempo: sync.tempo });
    else haptics.startPatternPreview(lvl);
    myRunning = true;
  }

  // ── Graphs: one scrolling trace per panel ─────────────────────────────────

  const graphs = new Map(); // key → { canvas, driver, cfgKey, buf, head, acc }
  function graphCfg(key) {
    if (key === 'sync') return { mode: sync.mode, tempo: sync.tempo, level: sync.level, seed: sync.seed };
    if (key.startsWith('sync:')) return { mode: sync.mode, tempo: sync.tempo, level: syncLevelOf(key.slice(5)), seed: sync.seed };
    return { mode: modeOf(key), tempo: tempoOf(key), level: levels[key] || 0, seed: null };
  }
  function ensureDriver(gr, cfg) {
    const k = `${cfg.mode}:${cfg.seed}`;
    if (gr.cfgKey === k) return;
    gr.cfgKey = k;
    gr.driver = createVibeModeDriver(cfg.mode, cfg.seed != null ? makeRng(cfg.seed) : Math.random);
    gr.buf.fill(0);
    // Pre-fill so the shape is visible straight away instead of scrolling in from empty.
    for (let i = 0; i < GRAPH_N; i++) gr.buf[i] = gr.driver.sample((1000 / GRAPH_HZ) * cfg.tempo, 1);
    gr.head = 0;
  }
  let lastFrame = performance.now();
  let raf = 0;
  function frame(t) {
    const dt = Math.min(250, t - lastFrame);
    lastFrame = t;
    for (const [key, gr] of graphs) {
      if (!gr.canvas.isConnected) { graphs.delete(key); continue; }
      const cfg = graphCfg(key);
      ensureDriver(gr, cfg);
      gr.acc += dt;
      const step = 1000 / GRAPH_HZ;
      while (gr.acc >= step) {
        gr.acc -= step;
        gr.buf[gr.head] = gr.driver.sample(step * cfg.tempo, 1);
        gr.head = (gr.head + 1) % GRAPH_N;
      }
      draw(gr, cfg);
    }
    raf = requestAnimationFrame(frame);
  }
  function draw(gr, cfg) {
    const c = gr.canvas;
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const pad = 4, H = h - pad * 2;
    const y = (v) => pad + H * (1 - v);
    // grid
    ctx.strokeStyle = 'rgba(135,148,184,0.15)';
    ctx.lineWidth = 1;
    for (const g of [0.25, 0.5, 0.75]) { ctx.beginPath(); ctx.moveTo(0, y(g)); ctx.lineTo(w, y(g)); ctx.stroke(); }
    for (let s = 1; s < GRAPH_SECS; s++) { const x = (w * s) / GRAPH_SECS; ctx.beginPath(); ctx.moveTo(x, pad); ctx.lineTo(x, h - pad); ctx.stroke(); }
    const at = (i) => gr.buf[(gr.head + i) % GRAPH_N];
    const xOf = (i) => (w * i) / (GRAPH_N - 1);
    // pattern shape at full strength (dim)
    ctx.strokeStyle = 'rgba(135,148,184,0.45)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let i = 0; i < GRAPH_N; i++) { const X = xOf(i), Y = y(at(i)); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
    ctx.stroke();
    // what the device gets: shape × intensity (filled)
    const lvl = cfg.level;
    if (lvl > 0) {
      const grad = ctx.createLinearGradient(0, pad, 0, h);
      grad.addColorStop(0, 'rgba(255,85,119,0.85)');
      grad.addColorStop(1, 'rgba(92,255,212,0.35)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, y(0));
      for (let i = 0; i < GRAPH_N; i++) ctx.lineTo(xOf(i), y(at(i) * lvl));
      ctx.lineTo(w, y(0));
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,204,68,0.7)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(0, y(lvl)); ctx.lineTo(w, y(lvl)); ctx.stroke();
      ctx.setLineDash([]);
    }
    // now marker
    const now = at(GRAPH_N - 1) * lvl;
    ctx.fillStyle = lvl > 0 ? '#ffcc44' : '#3a4566';
    ctx.beginPath(); ctx.arc(w - 4, y(now), 4, 0, Math.PI * 2); ctx.fill();
    const out = gr.canvas.parentElement.querySelector('.vc-now');
    if (out) out.textContent = lvl > 0 ? `${Math.round(now * 100)}%` : 'off';
  }
  function registerGraphs() {
    for (const c of overlay.querySelectorAll('canvas[data-graph]')) {
      const key = c.dataset.graph;
      const old = graphs.get(key);
      graphs.set(key, { canvas: c, driver: old?.driver || null, cfgKey: old?.cfgKey || null, buf: old?.buf || new Float32Array(GRAPH_N), head: old?.head || 0, acc: 0 });
    }
  }

  // ── Rendering ──────────────────────────────────────────────────────────────

  const patternSelect = (attrs, cur) => `<select class="vc-select" ${attrs}>${VIBE_MODES.map(m => `<option value="${m.id}"${m.id === cur ? ' selected' : ''}>${esc(m.label)}</option>`).join('')}</select>`;
  const tempoSelect = (attrs, cur) => `<select class="vc-select vc-tempo" ${attrs}>${TEMPO_OPTIONS.map(t => `<option value="${t}"${t === cur ? ' selected' : ''}>${t}× speed</option>`).join('')}</select>`;

  function panelHtml(p) {
    const r = p.role;
    const isMe = r === me;
    const lvl = Math.round((levels[r] || 0) * 100);
    let note;
    if (isMe) note = haptics.isConnected() ? '📳 Your device is connected' : '⚠ No device connected — connect one in the lobby first';
    else note = open[r] ? `📳 ${nameOf(r)} has this screen open` : `💤 ${nameOf(r)} doesn't have this screen open — they won't feel it`;
    return `
      <div class="vc-panel ${isMe ? 'vc-me' : ''}" data-panel="${r}">
        <div class="vc-head"><b>${nameOf(r)}</b>${isMe ? ' <span class="vc-dim">(you)</span>' : ''}</div>
        <div class="vc-graph"><canvas data-graph="${r}"></canvas><span class="vc-now"></span></div>
        <div class="vc-row">
          ${patternSelect(`data-role="${r}" data-field="mode"`, modeOf(r))}
          ${tempoSelect(`data-role="${r}" data-field="tempo"`, tempoOf(r))}
        </div>
        <div class="vc-row">
          <input type="range" min="0" max="100" value="${lvl}" class="vc-slider" data-role="${r}" data-field="level">
          <span class="vc-lvl" data-lvl="${r}">${lvl}%</span>
          <button class="ghost vc-stop" data-stop="${r}">Stop</button>
        </div>
        <div class="vc-note">${note}</div>
      </div>`;
  }

  const trimText = (t) => (t > 0 ? `+${Math.round(t * 100)}` : t < 0 ? `−${Math.round(-t * 100)}` : '±0');
  function syncPlayerPanelHtml(p) {
    const r = p.role;
    const isMe = r === me;
    const t = trimOf(r);
    const note = isMe
      ? (haptics.isConnected() ? '📳 Your device is connected' : '⚠ No device connected — connect one in the lobby first')
      : (open[r] ? `📳 ${nameOf(r)} has this screen open` : `💤 ${nameOf(r)} doesn't have this screen open — they won't feel it`);
    return `
      <div class="vc-panel ${isMe ? 'vc-me' : ''}" data-panel="${r}">
        <div class="vc-head"><b>${nameOf(r)}</b>${isMe ? ' <span class="vc-dim">(you)</span>' : ''}
          <span class="vc-dim vc-eff" data-eff="${r}">gets ${Math.round(syncLevelOf(r) * 100)}%</span></div>
        <div class="vc-graph"><canvas data-graph="sync:${r}"></canvas><span class="vc-now"></span></div>
        <div class="vc-row" title="Raise or lower this player's intensity against the shared level">
          <span class="vc-dim" style="font-size:12px">Less</span>
          <input type="range" min="-50" max="50" step="5" value="${Math.round(t * 100)}" class="vc-slider" data-trim="${r}">
          <span class="vc-dim" style="font-size:12px">More</span>
          <span class="vc-lvl" data-trimlbl="${r}">${trimText(t)}</span>
          <button class="ghost vc-stop" data-trimreset="${r}">Even</button>
        </div>
        <div class="vc-note">${note}</div>
      </div>`;
  }

  function waitingPanelHtml() {
    return `
      <div class="vc-panel vc-waiting">
        <div class="vc-head"><b>Player 2</b></div>
        <div class="vc-graph vc-graph-empty"><span>Waiting for the other player to join…</span></div>
        <div class="vc-note">Their pattern, speed and slider appear here as soon as they join the lobby.</div>
      </div>`;
  }

  function syncPanelHtml() {
    const lvl = Math.round(sync.level * 100);
    const who = players.map(p => (open[p.role] ? nameOf(p.role) : `<span class="vc-dim">${nameOf(p.role)} (screen closed)</span>`)).join(' · ');
    return `
      <div class="vc-panel vc-sync-panel">
        <div class="vc-head"><b>🔗 Shared</b> <span class="vc-dim">— one pattern, same beat on every device</span></div>
        <div class="vc-graph vc-graph-big"><canvas data-graph="sync"></canvas><span class="vc-now"></span></div>
        <div class="vc-row">
          ${patternSelect('data-sync="mode"', sync.mode)}
          ${tempoSelect('data-sync="tempo"', sync.tempo)}
        </div>
        <div class="vc-row">
          <input type="range" min="0" max="100" value="${lvl}" class="vc-slider" data-sync="level">
          <span class="vc-lvl" data-lvl="sync">${lvl}%</span>
        </div>
        <div class="vc-note">Synced: ${who}${haptics.isConnected() ? '' : ' · ⚠ no device connected on your side'}</div>
      </div>`;
  }

  function render() {
    overlay.innerHTML = `
      <div class="instructions-box vc-box">
        <div class="vc-top">
          <h2>🎛 Vibe Control</h2>
          <label class="vc-sync-toggle" title="Every device runs the same pattern at the same intensity, starting together">
            <input type="checkbox" id="vc-sync" ${sync?.on ? 'checked' : ''}> 🔗 Sync all devices
          </label>
        </div>
        <p class="vc-dim vc-intro">${sync?.on
          ? 'Anyone can change the shared pattern, speed and intensity. Each player’s own slider turns them up or down against it.'
          : 'Set each player’s pattern, speed and intensity. Pattern and speed also carry into games.'}
          The grey line is the pattern at full strength, and the filled area is what the device gets.</p>
        <div class="vc-panels ${sync?.on ? '' : `vc-n${Math.max(2, players.length)}`}">
          ${sync?.on ? syncPanelHtml() : players.map(panelHtml).join('') + (players.length < 2 ? waitingPanelHtml() : '')}
        </div>
        ${sync?.on ? `<div class="vc-panels vc-n${Math.max(2, players.length)}" style="margin-top:12px">
          ${players.map(syncPlayerPanelHtml).join('') + (players.length < 2 ? waitingPanelHtml() : '')}
        </div>` : ''}
        <div class="actions" style="margin-top:14px;justify-content:center;gap:10px;">
          <button class="ghost vc-stopall" id="vc-stopall">■ Stop all</button>
          <button id="vc-close">Done</button>
        </div>
      </div>
      <style>${CSS}</style>`;
    registerGraphs();
  }

  // Light refresh for remote changes: don't rebuild the DOM (that would kill a slider
  // drag in progress), just move the controls.
  function refreshControls() {
    if (sync?.on) {
      setIf(overlay.querySelector('[data-sync="mode"]'), sync.mode);
      setIf(overlay.querySelector('[data-sync="tempo"]'), String(sync.tempo));
      setIf(overlay.querySelector('[data-sync="level"]'), String(Math.round(sync.level * 100)));
      const sl = overlay.querySelector('[data-lvl="sync"]'); if (sl) sl.textContent = `${Math.round(sync.level * 100)}%`;
      for (const p of players) {
        setIf(overlay.querySelector(`[data-trim="${p.role}"]`), String(Math.round(trimOf(p.role) * 100)));
        const tl = overlay.querySelector(`[data-trimlbl="${p.role}"]`); if (tl) tl.textContent = trimText(trimOf(p.role));
        const ef = overlay.querySelector(`[data-eff="${p.role}"]`); if (ef) ef.textContent = `gets ${Math.round(syncLevelOf(p.role) * 100)}%`;
      }
      const l = overlay.querySelector('[data-lvl="sync"]'); if (l) l.textContent = `${Math.round(sync.level * 100)}%`;
      return;
    }
    for (const p of players) {
      const r = p.role;
      setIf(overlay.querySelector(`select[data-role="${r}"][data-field="mode"]`), modeOf(r));
      setIf(overlay.querySelector(`select[data-role="${r}"][data-field="tempo"]`), String(tempoOf(r)));
      setIf(overlay.querySelector(`input[data-role="${r}"]`), String(Math.round((levels[r] || 0) * 100)));
      const l = overlay.querySelector(`[data-lvl="${r}"]`); if (l) l.textContent = `${Math.round((levels[r] || 0) * 100)}%`;
    }
  }
  function setIf(el, v) { if (el && document.activeElement !== el && el.value !== v) el.value = v; }

  // ── Local actions ──────────────────────────────────────────────────────────

  function setLevel(r, v) {
    levels[r] = v;
    send('level', { target: r, level: v });
    if (r === me) applyMine();
  }
  function pushSync() {
    send('sync', sync ? { on: true, mode: sync.mode, tempo: sync.tempo, level: sync.level, seed: sync.seed, trim: sync.trim } : { on: false });
    applyMine();
  }
  function setTrim(r, t) {
    if (!sync) return;
    sync.trim = { ...(sync.trim || {}), [r]: t };
    send('trim', { target: r, trim: t });
    applyMine();
    refreshControls();
  }
  function stopAll() {
    if (sync?.on) { sync.level = 0; pushSync(); }
    for (const p of players) if (levels[p.role] > 0 || p.role === me) setLevel(p.role, 0);
    refreshControls();
  }

  overlay.addEventListener('input', (e) => {
    const el = e.target;
    if (el.dataset.field === 'level') {
      const v = el.value / 100;
      const l = overlay.querySelector(`[data-lvl="${el.dataset.role}"]`); if (l) l.textContent = `${el.value}%`;
      setLevel(el.dataset.role, v);
    } else if (el.dataset.sync === 'level') {
      sync.level = el.value / 100;
      pushSync();
      refreshControls();
    } else if (el.dataset.trim) {
      setTrim(el.dataset.trim, el.value / 100);
    }
  });

  overlay.addEventListener('change', (e) => {
    const el = e.target;
    if (el.id === 'vc-sync') {
      if (el.checked) {
        const start = Math.max(...players.map(p => levels[p.role] || 0)) || 0.3;
        sync = { on: true, mode: modeOf(me) === 'random' ? 'wave' : modeOf(me), tempo: tempoOf(me), level: start, seed: (Math.random() * 0xffffffff) >>> 0, trim: {} };
      } else {
        sync = null;
        for (const p of players) setLevel(p.role, 0); // nobody jumps to an old solo level
      }
      pushSync();
      render();
      return;
    }
    if (el.dataset.sync === 'mode') { sync.mode = el.value; sync.seed = (Math.random() * 0xffffffff) >>> 0; pushSync(); return; }
    if (el.dataset.sync === 'tempo') { sync.tempo = Number(el.value); pushSync(); return; }
    const r = el.dataset.role;
    if (!r) return;
    if (el.dataset.field === 'mode') {
      state.vibeModes[r] = el.value;
      if (r === me) haptics.setVibeMode(el.value);
      socket.send({ type: MSG.VIBE_MODE_SET, target: r, mode: el.value });
      if (r === me) applyMine();
    } else if (el.dataset.field === 'tempo') {
      const tempo = Number(el.value);
      state.vibeTempo[r] = tempo;
      if (r === me) haptics.setVibeTempo(tempo);
      socket.send({ type: MSG.VIBE_TEMPO_SET, target: r, tempo });
    }
    window.dispatchEvent(new CustomEvent('vibe-modes-updated'));
  });

  overlay.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.stop) { setLevel(b.dataset.stop, 0); refreshControls(); }
    else if (b.dataset.trimreset) setTrim(b.dataset.trimreset, 0);
    else if (b.id === 'vc-stopall') stopAll();
    else if (b.id === 'vc-close') close();
  });

  // ── Remote ─────────────────────────────────────────────────────────────────

  const onCtrl = (ev) => {
    const m = ev.detail;
    if (m.kind === 'state') {
      Object.assign(open, m.open || {}, { [me]: true });
      for (const [r, v] of Object.entries(m.levels || {})) if (r in levels && r !== me) levels[r] = v;
      sync = m.sync?.on ? m.sync : null;
      applyMine();
      render();
    } else if (m.kind === 'presence') {
      open[m.role] = m.open;
      if (!m.open && m.role in levels) levels[m.role] = 0;
      render();
    } else if (m.kind === 'level') {
      if (!(m.target in levels)) return;
      levels[m.target] = m.level;
      if (m.target === me) applyMine();
      refreshControls();
    } else if (m.kind === 'trim') {
      if (!sync) return;
      sync.trim = { ...(sync.trim || {}), [m.target]: m.trim };
      applyMine();
      refreshControls();
    } else if (m.kind === 'sync') {
      const was = !!sync?.on;
      sync = m.sync?.on ? m.sync : null;
      if (!sync) for (const r of Object.keys(levels)) levels[r] = 0;
      applyMine();
      if (was !== !!sync) render(); else refreshControls();
    }
  };
  const onModes = () => { if (!sync?.on) refreshControls(); applyMine(); };
  const onPanic = () => {
    for (const r of Object.keys(levels)) levels[r] = 0;
    if (sync) sync.level = 0;
    haptics.stopTestPreview();
    myRunning = false;
    refreshControls();
  };

  // Someone joined or left the lobby: rebuild the panels (the lobby has already updated state).
  const onLobby = () => {
    const before = players.map(p => p.role + p.name).join();
    loadPlayers();
    if (players.map(p => p.role + p.name).join() !== before) { render(); send('get'); }
  };
  const onLeft = () => setTimeout(onLobby, 0);

  socket.addEventListener(MSG.VIBE_CTRL, onCtrl);
  socket.addEventListener(MSG.LOBBY, onLobby);
  socket.addEventListener(MSG.PEER_LEFT, onLeft);
  window.addEventListener('vibe-modes-updated', onModes);
  window.addEventListener('vibe-panic', onPanic);

  function close() {
    if (!openInstance) return;
    openInstance = null;
    haptics.stopTestPreview();
    send('presence', { open: false });
    socket.removeEventListener(MSG.VIBE_CTRL, onCtrl);
    socket.removeEventListener(MSG.LOBBY, onLobby);
    socket.removeEventListener(MSG.PEER_LEFT, onLeft);
    window.removeEventListener('vibe-modes-updated', onModes);
    window.removeEventListener('vibe-panic', onPanic);
    window.removeEventListener('hashchange', close);
    cancelAnimationFrame(raf);
    overlay.remove();
  }
  window.addEventListener('hashchange', close);
  openInstance = { close };

  render();
  raf = requestAnimationFrame(frame);
  send('presence', { open: true });
  send('get');
}

const CSS = `
.vc-box{max-width:900px;width:min(96vw,900px);max-height:92vh;overflow:auto}
.vc-top{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.vc-top h2{margin:0}
.vc-sync-toggle{display:flex;align-items:center;gap:8px;padding:8px 14px;border-radius:999px;background:#1a2238;border:1px solid #2a3556;cursor:pointer;font-weight:700;user-select:none}
.vc-sync-toggle:has(input:checked){background:#3a2a08;border-color:var(--gold);color:#ffe7a8}
.vc-sync-toggle input{width:16px;height:16px;accent-color:var(--gold)}
.vc-intro{font-size:12px;margin:8px 0 12px}
.vc-dim{color:var(--muted)}
.vc-panels{display:grid;gap:12px;grid-template-columns:1fr}
.vc-panels.vc-n2{grid-template-columns:1fr 1fr}
.vc-panels.vc-n3{grid-template-columns:1fr 1fr 1fr}
@media (max-width:760px){.vc-panels.vc-n2,.vc-panels.vc-n3{grid-template-columns:1fr}}
.vc-panel{background:#10172a;border:1px solid #25304d;border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:10px;text-align:left}
.vc-me{border-color:rgba(92,255,212,.5)}
.vc-sync-panel{border-color:var(--gold)}
.vc-head{font-size:15px}
.vc-graph{position:relative;height:110px;background:#0a0f1d;border:1px solid #1e2742;border-radius:8px}
.vc-graph-big{height:170px}
.vc-graph canvas{width:100%;height:100%;display:block}
.vc-now{position:absolute;top:6px;right:10px;font-size:12px;font-weight:700;color:var(--gold)}
.vc-row{display:flex;gap:8px;align-items:center}
.vc-select{flex:1;min-width:0;background:#0f1626;color:var(--ink);border:1px solid #2a3556;border-radius:8px;padding:7px 8px;font-size:13px}
.vc-tempo{flex:0 0 auto}
.vc-slider{flex:1;accent-color:var(--warn)}
.vc-lvl{width:42px;text-align:right;font-weight:700;font-variant-numeric:tabular-nums}
.vc-stop{padding:5px 10px;font-size:12px}
.vc-stopall{border-color:var(--warn);color:var(--warn)}
.vc-note{font-size:12px;color:var(--muted)}
.vc-eff{float:right;font-size:12px;font-weight:700;color:var(--gold)}
.vc-waiting{border-style:dashed;opacity:.75}
.vc-graph-empty{display:flex;align-items:center;justify-content:center;font-size:13px;color:var(--muted)}
`;
