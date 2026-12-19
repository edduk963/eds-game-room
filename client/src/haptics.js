import { ButtplugClient, ButtplugBrowserWebsocketClientConnector } from 'buttplug';
import { ButtplugWasmClientConnector } from 'buttplug-wasm/dist/buttplug-wasm.mjs';
import { makeRng } from './game/seededRng.js';
import { getVibeMode as _getVibeMode, setVibeMode as _setVibeMode, createVibeModeDriver, vibeModeLabel, VIBE_MODES } from './vibeModes.js';

export { VIBE_MODES };
export const getVibeMode = _getVibeMode;

export function setVibeMode(id) {
  _setVibeMode(id);
  if (_waveVibeMode) _modeDriver = createVibeModeDriver(id);
}

let client = null;
let devices = [];

// Timed channels run off a wall-clock deadline, not "subtract 0.1s per 100ms tick". Browsers
// throttle timers in a background tab / on a locked phone to ~1 tick per second (or less),
// and the old per-tick countdown then ran 10× too long — the vibe kept going long after
// the on-screen timer had hit zero.
const now = () => performance.now();
const secsLeft = endAt => Math.max(0, (endAt - now()) / 1000);
const extendEnd = (endAt, n) => Math.max(endAt, now()) + n * 1000;
let stopTimer = null;
let vibeSeconds = 0;
let vibeEndAt = 0;
let vibeTickInterval = null;
let missSpikeUntil = 0; // timestamp until which an explicit pulse() should win over ambient loops

// Hard-stop gate. Every command to a device goes through vibe(), so while this window is
// open nothing can drive the toy — not a pattern tick, a late network message, or an
// in-flight promise that resolves after the stop.
//
// The gate is a latch, not a fixed timer: every vibe request that hits it while it's
// closed pushes the release out again, so it only reopens after PANIC_QUIET_MS with
// nothing asking to vibe. A fixed 2s hold used to let anything still running (a game's
// own setInterval, a remote player's slider, a repeating pulse) switch the toy straight
// back on two seconds after the hard stop — which looked like the button "not working".
const PANIC_MIN_HOLD_MS = 2000;
const PANIC_QUIET_MS = 1500;
let suppressUntil = 0;
const suppressed = () => performance.now() < suppressUntil;
// Read-only check (unlike blocked(), asking doesn't hold the gate shut any longer).
export const isHardStopped = suppressed;
function blocked() {
  if (!suppressed()) return false;
  suppressUntil = Math.max(suppressUntil, performance.now() + PANIC_QUIET_MS);
  return true;
}

// One-shot pattern steps (win/lose) — tracked so a stop can cancel the ones still
// pending instead of letting them vibe again after it.
let _patternTimers = [];
function patternTimeout(fn, ms) {
  const id = setTimeout(() => { _patternTimers = _patternTimers.filter(t => t !== id); fn(); }, ms);
  _patternTimers.push(id);
}

// ── Device command pump ── At most one command per device is in flight, and only the
// newest requested level waits behind it (older ones are dropped). Before this, every
// 100ms pattern tick and every slider event fired its own vibrate() concurrently, and the
// buttplug server/Bluetooth stack doesn't guarantee they complete in the order sent — so
// a stop could land BEFORE a vibrate that was issued just ahead of it, leaving the toy
// running with nothing left to stop it. Now the last thing asked for is always the last
// thing the device receives.
const CMD_TIMEOUT_MS = 1500; // don't let one hung BLE write block every later command
let _pumpNext = null;        // level waiting to be sent (0 = stop), null = nothing queued
let _pumpForce = false;      // the queued 0 is a real stop — must reach the toy (see forceStop)
let _pumpBusy = false;
let _lastRequested = 0;
// Stop repeats after a real stop. The first always goes out (the original safety net); the
// later ones only if a vibrate actually reached the toy after the stop was sent — each
// repeat carries the forceStop nudge, so repeating unconditionally made a stopped toy give
// a small burst every second or so (felt on the Test Vibe screen at 0).
const STOP_REPEAT_MS = [400, 1200, 2500, 4000];
let _stopRepeatTimers = [];
let _forceStopSentAt = 0;   // when the last forced stop was handed to the devices
let _vibeLandedAt = 0;      // when the last non-zero vibrate write completed

function sendLevel(level, force = false) {
  _lastRequested = level;
  _pumpNext = level;
  _pumpForce = level === 0 && force;
  if (!_pumpBusy) runPump();
}

// The buttplug server skips any command equal to the last level it SENT for a device.
// Patterns with off-beats (Pulse, Tease, Cha-Cha, Tempo, Heartbeat) send 0 several times
// a second; if one of those stop writes is lost over Bluetooth the toy keeps running
// while the server believes it's at 0 — and from then on every stop, Hard Stop
// included, is skipped as "no change", leaving the toy stuck on. A real stop therefore
// first sends a tiny non-zero level (guaranteed to differ, so it's written) and then
// the stop (now also guaranteed to differ, so it's written too).
const FORCE_STOP_NUDGE = 0.05;
async function forceStop(d) {
  try { await d.vibrate(FORCE_STOP_NUDGE); } catch {}
  try { await d.stop(); } catch {}
}

async function runPump() {
  _pumpBusy = true;
  try {
    while (_pumpNext !== null) {
      const lvl = _pumpNext;
      const force = _pumpForce;
      _pumpNext = null;
      _pumpForce = false;
      if (lvl === 0 && force) _forceStopSentAt = performance.now();
      // A vibrate's completion is tracked even after the timeout below gives up on it: a
      // write that lands late, after a stop, is exactly what the stop repeats are for.
      const sends = devices.map(d => (lvl > 0
        ? d.vibrate(lvl).then(() => { _vibeLandedAt = performance.now(); })
        : force ? forceStop(d) : d.stop()).catch(() => {}));
      await Promise.race([Promise.all(sends), new Promise(r => setTimeout(r, CMD_TIMEOUT_MS))]);
    }
  } finally {
    _pumpBusy = false;
  }
}

function stopAllDevices() {
  // A forced stop through the pump — it goes out right after whatever command is still in
  // flight and can't be skipped as a duplicate — plus one more shortly after in case a
  // timed-out write finally lands late, but only if nothing has asked to vibe since.
  // There used to be an extra immediate d.stop() here, sent alongside the pump. With any
  // pattern that changes level (everything but Vibrate) a write is nearly always in
  // flight, and Web Bluetooth rejects a second concurrent GATT write: the stop failed on
  // the toy but the buttplug server had already recorded 0, so the queued stop after it
  // was skipped as "no change" and the toy stayed on.
  //
  // The stop is then re-checked for ~4s: a pattern's last write or a Bluetooth write that
  // timed out can still land after the first stop and leave the toy running. The first
  // repeat always goes out; the later ones only if a vibrate landed after the stop. None go
  // out once something has asked to vibe again, so a new vibe is never cut off.
  sendLevel(0, true);
  _stopRepeatTimers.forEach(clearTimeout);
  _stopRepeatTimers = STOP_REPEAT_MS.map((ms, i) => setTimeout(() => {
    if (_lastRequested !== 0) return;
    if (i === 0 || _vibeLandedAt > _forceStopSentAt) sendLevel(0, true);
  }, ms));
}

// A channel just ended (or a pulse/pattern finished): hand the device back to whatever
// channel is still running instead of stopping it outright. The vibe and shoot channels
// only send their level once when they start, so a blanket stop here used to cut them
// off early whenever a forfeit vibe or a pulse ended while they were still running.
function settle() {
  if (vibeTickInterval && secsLeft(vibeEndAt) > 0) return void vibe(1.0);
  if (shootVibeInterval && secsLeft(shootEndAt) > 0) return void vibe(shootVibeIntensity);
  if (forfeitTickInterval && secsLeft(forfeitEndAt) > 0) {
    return void vibe(forfeitTickLevel());
  }
  if (continuousInterval) return void vibe(_waveVibeMode ? waveIntensity(continuousLevel) : continuousLevel);
  // A held testVibe() level (ambient "pressure" vibes, live sliders) is still wanted.
  if (_testLevel > 0) return void vibe(_testLevel);
  stopAllDevices();
}

export async function connect(mode = 'bluetooth') {
  if (client) {
    try { await client.disconnect(); } catch {}
    client = null;
    devices = [];
  }

  client = new ButtplugClient("Ed's Game Room");

  client.addListener('deviceadded', (dev) => {
    devices.push(dev);
  });
  client.addListener('deviceremoved', (dev) => {
    devices = devices.filter(d => d.index !== dev.index);
  });
  client.addListener('disconnect', () => {
    devices = [];
    client = null;
  });

  const connector = mode === 'intiface'
    ? new ButtplugBrowserWebsocketClientConnector('ws://localhost:12345')
    : new ButtplugWasmClientConnector();
  await client.connect(connector);
  await client.startScanning();

  const already = client.devices;
  if (already.length > 0) {
    devices = [...already];
    return devices[0];
  }

  return new Promise((resolve) => {
    const onAdded = (dev) => {
      client.removeListener('deviceadded', onAdded);
      resolve(dev);
    };
    client.addListener('deviceadded', onAdded);
    setTimeout(() => {
      client.removeListener('deviceadded', onAdded);
      resolve(null);
    }, 30_000);
  });
}

async function vibe(intensity) {
  if (devices.length === 0 || blocked()) return;
  sendLevel(intensity);
}

export async function pulse(intensity, durationMs) {
  if (devices.length === 0 || blocked()) return;
  if (vibeSeconds > 0) return;
  clearTimeout(stopTimer);
  // Win over any ambient loop (e.g. forfeit vibe) for the pulse's duration, so an
  // explicit pulse is never immediately overwritten by a concurrent 100ms tick.
  missSpikeUntil = performance.now() + durationMs;
  // Arm the end timer before awaiting: armed after the await, two pulses fired in the same
  // tick each set stopTimer and the first one leaked — firing early, cutting the second
  // pulse short (and stopping the toy) while it was still meant to run.
  stopTimer = setTimeout(() => {
    stopTimer = null;
    missSpikeUntil = 0;
    settle();
  }, durationMs);
  await vibe(intensity);
}

export function addVibeSeconds(n) {
  if (blocked()) return;
  vibeEndAt = n >= 0 ? extendEnd(vibeEndAt, n) : Math.max(now(), vibeEndAt + n * 1000);
  vibeSeconds = secsLeft(vibeEndAt);
  if (!vibeTickInterval) {
    vibe(1.0);
    vibeTickInterval = setInterval(() => {
      vibeSeconds = secsLeft(vibeEndAt);
      if (vibeSeconds <= 0) {
        clearInterval(vibeTickInterval);
        vibeTickInterval = null;
        settle();
      }
    }, 100);
  }
}

export const getVibeSeconds = () => vibeSeconds;

export async function winPattern() {
  if (devices.length === 0 || blocked()) return;
  for (const [i, t, d] of [[0.4, 0, 200], [0.7, 350, 200], [1.0, 700, 300]]) {
    patternTimeout(async () => {
      await vibe(i);
      patternTimeout(() => settle(), d);
    }, t);
  }
}

export async function losePattern() {
  if (devices.length === 0 || blocked()) return;
  patternTimeout(() => vibe(0.3), 600);
  patternTimeout(() => settle(), 1200);
  await vibe(0.6);
}

export const isConnected = () => devices.length > 0;

export async function getBattery() {
  const d = devices.find(d => d.hasBattery);
  if (!d) return null;
  try { return Math.round((await d.battery()) * 100); } catch { return null; }
}

let forfeitSeconds = 0;
let forfeitEndAt = 0;
let forfeitIntensity = 1.0;
let forfeitTickInterval = null;
let _waveVibeMode = false;
let _modeDriver = null;
let _vibeTempo = 1;
let _sharedTempo = null; // overrides _vibeTempo while a shared pattern is running

// One pattern felt identically by several players (Mirror / mutual betrayal): every
// client builds the same mode, at the same tempo, from the same seed — so even the
// 'random' mode makes the same moves. Clients start a few ms apart; that drift is fine.
export function setSharedPattern(mode, seed, tempo = 1) {
  _drivePattern = null;
  _waveVibeMode = true;
  _sharedTempo = Math.max(0.5, Math.min(10, tempo));
  _modeDriver = createVibeModeDriver(mode, makeRng(seed >>> 0));
}

export function setWaveVibeMode(enabled) {
  _sharedTempo = null;
  _drivePattern = null;
  _waveVibeMode = enabled;
  _modeDriver = enabled ? createVibeModeDriver(_getVibeMode()) : null;
}

// A remote driver's pattern choice, re-sent with every slider move. Re-creating the mode
// driver each time restarted the pattern from its first beat on every drag event (a held
// drag pinned e.g. Ramp at its bottom), so only switch when the choice actually changes.
//   'wave'   → this player's own chosen pattern · 'pulse' → the Pulse pattern
//   'steady' → flat level
let _drivePattern = null;
export function setDrivePattern(p) {
  if (!['wave', 'pulse', 'steady'].includes(p) || p === _drivePattern) return;
  _sharedTempo = null;
  _drivePattern = p;
  _waveVibeMode = p !== 'steady';
  _modeDriver = p === 'steady' ? null : createVibeModeDriver(p === 'pulse' ? 'pulse' : _getVibeMode());
}

// Global speed multiplier applied to every pattern's internal clock — 1 = normal
// speed, <1 slows patterns down, >1 speeds them up. Synced across all players via
// MSG.VIBE_TEMPO_SET (see main.js), so it's not tied to setVibeMode's per-role scoping.
export function setVibeTempo(mult) {
  _vibeTempo = Math.max(0.5, Math.min(10, mult));
}

export const getVibeTempo = () => _vibeTempo;

function waveIntensity(base) {
  if (!_modeDriver) _modeDriver = createVibeModeDriver(_getVibeMode());
  return Math.max(0, Math.min(1, _modeDriver.sample(100 * (_sharedTempo ?? _vibeTempo), base)));
}

export function startForfeitVibe(seconds) {
  if (devices.length === 0 || blocked()) return;
  forfeitEndAt = now() + seconds * 1000;
  forfeitSeconds = seconds;
  vibe(_waveVibeMode ? waveIntensity(forfeitIntensity) : forfeitIntensity);
  if (forfeitTickInterval) clearInterval(forfeitTickInterval);
  forfeitTickInterval = setInterval(() => {
    forfeitSeconds = secsLeft(forfeitEndAt);
    if (forfeitSeconds <= 0) {
      clearInterval(forfeitTickInterval);
      forfeitTickInterval = null;
      settle();
    } else if (performance.now() < missSpikeUntil) {
      // an explicit pulse() is mid-flight — don't stomp it
    } else {
      vibe(forfeitTickLevel());
    }
  }, 100);
}

// What a forfeit tick sends. When a continuous vibe (e.g. a winner's live control) runs at
// the same time, the device gets whichever is stronger — before, the 100ms forfeit tick
// and the 500ms continuous tick took turns overwriting each other, so a live slider
// barely registered.
function forfeitTickLevel() {
  const f = _waveVibeMode ? waveIntensity(forfeitIntensity) : forfeitIntensity;
  return continuousInterval ? Math.max(f, continuousLevel) : f;
}

let _intensityRaf = 0;
let _pendingIntensity = 1.0;

export function setForfeitIntensity(level) {
  forfeitIntensity = Math.max(0, Math.min(1, level));
  _pendingIntensity = forfeitIntensity;
  if (_pendingIntensity === 0) {
    if (_intensityRaf) { cancelAnimationFrame(_intensityRaf); _intensityRaf = 0; }
    // Only silence the device if the forfeit channel is what's driving it — dragging a
    // forfeit slider to 0 shouldn't kill an unrelated vibe/shoot/continuous channel.
    if (forfeitTickInterval) stopAllDevices();
    return;
  }
  if (_intensityRaf) return;
  _intensityRaf = requestAnimationFrame(() => {
    _intensityRaf = 0;
    if (devices.length === 0 || !forfeitTickInterval || _pendingIntensity === 0) return;
    if (performance.now() < missSpikeUntil) return;
    vibe(_waveVibeMode ? waveIntensity(_pendingIntensity) : _pendingIntensity);
  });
}

export function addForfeitSeconds(n) {
  if (devices.length === 0 || blocked()) return;
  forfeitEndAt = extendEnd(forfeitTickInterval ? forfeitEndAt : 0, n);
  forfeitSeconds = secsLeft(forfeitEndAt);
  vibe(_waveVibeMode ? waveIntensity(forfeitIntensity) : forfeitIntensity);
  if (!forfeitTickInterval) {
    forfeitTickInterval = setInterval(() => {
      forfeitSeconds = secsLeft(forfeitEndAt);
      if (forfeitSeconds <= 0) {
        clearInterval(forfeitTickInterval);
        forfeitTickInterval = null;
        settle();
      } else if (performance.now() < missSpikeUntil) {
        // an explicit pulse() is mid-flight — don't stomp it
      } else {
        vibe(forfeitTickLevel());
      }
    }, 100);
  }
}

export const isForfeitActive = () => !!forfeitTickInterval && secsLeft(forfeitEndAt) > 0;
export const getForfeitSeconds = () => (forfeitTickInterval ? secsLeft(forfeitEndAt) : 0);

export function pauseForfeitVibe() {
  if (forfeitTickInterval) { clearInterval(forfeitTickInterval); forfeitTickInterval = null; }
  forfeitSeconds = 0; forfeitEndAt = 0;
  _waveVibeMode = false;
  _drivePattern = null; // so the next setDrivePattern() with the same choice re-arms it
  settle();
}

let shootVibeSeconds = 0;
let shootEndAt = 0;
let shootVibeIntensity = 0;
let shootVibeInterval = null;

export function addShootVibe(intensity, seconds) {
  if (blocked()) return;
  shootEndAt = extendEnd(shootVibeInterval ? shootEndAt : 0, Math.max(0, seconds));
  shootVibeSeconds = secsLeft(shootEndAt);
  shootVibeIntensity = Math.min(1, Math.max(0, intensity));
  if (!shootVibeInterval) {
    vibe(shootVibeIntensity);
    shootVibeInterval = setInterval(() => {
      shootVibeSeconds = secsLeft(shootEndAt);
      if (shootVibeSeconds <= 0) {
        clearInterval(shootVibeInterval); shootVibeInterval = null;
        settle();
      }
    }, 100);
  } else {
    vibe(shootVibeIntensity);
  }
}

export const isShootVibeActive = () => shootVibeSeconds > 0;

let _testRaf = 0;
let _testLevel = 0;

export function testVibe(level) {
  _testLevel = Math.max(0, Math.min(1, level));
  if (_testLevel === 0) {
    if (_testRaf) { cancelAnimationFrame(_testRaf); _testRaf = 0; }
    settle(); // drop only the held level — leave any timed channel that's still running
    return;
  }
  if (_testRaf) return;
  _testRaf = requestAnimationFrame(() => {
    _testRaf = 0;
    if (devices.length === 0 || _testLevel === 0) return;
    vibe(_testLevel).then(() => {
      if (_testLevel === 0) stopAllDevices();
    });
  });
}

let _testPreviewInterval = null;
let _testPreviewBase = 0;

// Like testVibe, but loops the currently selected pattern (at the currently selected
// tempo) instead of a flat level — used by the lobby's Test Vibe overlay so the
// pattern/tempo selectors there have something to preview.
export function startTestPreview(base) {
  if (blocked()) return;
  _testPreviewBase = Math.max(0, Math.min(1, base));
  if (_testPreviewBase === 0) { stopTestPreview(); return; }
  setWaveVibeMode(true);
  if (!_testPreviewInterval) {
    vibe(waveIntensity(_testPreviewBase));
    _testPreviewInterval = setInterval(() => {
      vibe(waveIntensity(_testPreviewBase));
    }, 100);
  }
}

// Vibe Control screen: loop a pattern at `base` intensity. `shared` = { mode, seed, tempo }
// runs one pattern identically on every synced device; null = this player's own
// pattern/tempo. Unlike startTestPreview, moving the slider doesn't restart the pattern —
// the driver is only rebuilt when the pattern itself changes.
let _previewKey = null;
export function startPatternPreview(base, shared = null) {
  if (blocked()) return;
  _testPreviewBase = Math.max(0, Math.min(1, base));
  if (_testPreviewBase === 0) { stopTestPreview(); return; }
  const key = shared ? `s:${shared.mode}:${shared.seed}:${shared.tempo}` : `own:${_getVibeMode()}`;
  if (key !== _previewKey || !_waveVibeMode) {
    if (shared) setSharedPattern(shared.mode, shared.seed, shared.tempo);
    else setWaveVibeMode(true);
    _previewKey = key;
  }
  if (!_testPreviewInterval) {
    vibe(waveIntensity(_testPreviewBase));
    _testPreviewInterval = setInterval(() => {
      vibe(waveIntensity(_testPreviewBase));
    }, 100);
  }
}

export function stopTestPreview() {
  if (_testPreviewInterval) { clearInterval(_testPreviewInterval); _testPreviewInterval = null; }
  _previewKey = null;
  _testPreviewBase = 0;
  _waveVibeMode = false;
  _drivePattern = null;
  stopAllDevices();
}

export function pauseHaptics() {
  const saved = {
    vibeSeconds:      vibeTickInterval    ? secsLeft(vibeEndAt)    : 0,
    forfeitSeconds:   forfeitTickInterval ? secsLeft(forfeitEndAt) : 0,
    shootVibeSeconds: shootVibeInterval   ? secsLeft(shootEndAt)   : 0,
  };
  if (vibeTickInterval)    { clearInterval(vibeTickInterval);    vibeTickInterval    = null; }
  if (forfeitTickInterval) { clearInterval(forfeitTickInterval); forfeitTickInterval = null; }
  if (shootVibeInterval)   { clearInterval(shootVibeInterval);   shootVibeInterval   = null; }
  vibeSeconds = 0; forfeitSeconds = 0; shootVibeSeconds = 0;
  vibeEndAt = 0; forfeitEndAt = 0; shootEndAt = 0;
  stopAllDevices();
  return saved;
}

export function resumeHaptics(saved) {
  if (!saved) return;
  if (saved.vibeSeconds > 0) addVibeSeconds(saved.vibeSeconds);
  if (saved.forfeitSeconds > 0) startForfeitVibe(saved.forfeitSeconds);
  if (saved.shootVibeSeconds > 0) addShootVibe(shootVibeIntensity || 0.5, saved.shootVibeSeconds);
}

export function setBtdVibe(intensity) {
  if (devices.length === 0) return;
  const level = Math.max(0, Math.min(1, intensity));
  if (level === 0) {
    settle();
  } else {
    vibe(level);
  }
}

let continuousLevel = 0;
let continuousInterval = null;

// An indefinite background vibe that runs until explicitly stopped — distinct from the
// countdown-based forfeit/vibe/shoot channels above. Used for Conquest's Secret Trap (flat
// intensity, no pattern) and its match-end winner-controlled vibe (respects wave/pattern mode
// via the same setWaveVibeMode/setVibeMode toggles the forfeit channel uses, so a selected
// pattern is audible here too). Calling again while already running just updates the level —
// the next 500ms tick picks it up, so a live slider can drive this without restarting it.
export function startContinuousVibe(intensity) {
  if (blocked()) return;
  continuousLevel = Math.max(0, Math.min(1, intensity));
  if (!continuousInterval) {
    vibe(_waveVibeMode ? waveIntensity(continuousLevel) : continuousLevel);
    continuousInterval = setInterval(() => {
      if (performance.now() < missSpikeUntil) return;
      if (forfeitTickInterval) return; // the forfeit tick already sends max(forfeit, this)
      vibe(_waveVibeMode ? waveIntensity(continuousLevel) : continuousLevel);
    }, 500);
  } else if (!forfeitTickInterval && performance.now() >= missSpikeUntil) {
    // Apply a new level now rather than up to 500ms later.
    vibe(_waveVibeMode ? waveIntensity(continuousLevel) : continuousLevel);
  }
}

export function stopContinuousVibe() {
  if (continuousInterval) { clearInterval(continuousInterval); continuousInterval = null; }
  continuousLevel = 0;
  settle();
}

// Escalating ramp toward a forced climax cue, then a flat lower-intensity cooldown —
// Conquest's "The Reckoning" end-of-match effect.
let _reckoningRamp = null;
let _reckoningTail = null;
// The ramp holds the device (like a pulse) so forfeit/continuous ticks running alongside
// it can't flatten it, and it no longer switches off the player's chosen pattern for the
// other channels. The cooldown only starts if it would outlast a forfeit already owed —
// it used to replace e.g. a 600s forfeit with its own 180s one.
export function triggerReckoning(postCumSeconds = 180) {
  if (blocked()) return;
  let lvl = 0.5;
  missSpikeUntil = performance.now() + 1600;
  addShootVibe(lvl, 6);
  clearInterval(_reckoningRamp); clearTimeout(_reckoningTail);
  _reckoningRamp = setInterval(() => {
    lvl = Math.min(1, lvl + 0.1);
    missSpikeUntil = performance.now() + (lvl >= 1 ? 1600 : 1100);
    addShootVibe(lvl, 1);
    if (lvl >= 1) {
      clearInterval(_reckoningRamp); _reckoningRamp = null;
      _reckoningTail = setTimeout(() => {
        _reckoningTail = null;
        missSpikeUntil = 0;
        if (getForfeitSeconds() >= postCumSeconds) { settle(); return; }
        setForfeitIntensity(0.3);
        startForfeitVibe(postCumSeconds);
      }, 1500);
    }
  }, 1000);
}

export const isWaveVibeMode = () => _waveVibeMode;
export const getWaveState = () => _waveVibeMode ? vibeModeLabel(_getVibeMode()) : 'Steady';

// Clears every timer this module owns. stopAll() used to miss the pulse timer, the two
// pending rAF intensity updates and the lobby test-preview loop — any of which could
// send one more vibrate after the "stop".
function clearAllChannels() {
  if (vibeTickInterval)     { clearInterval(vibeTickInterval);     vibeTickInterval     = null; }
  if (forfeitTickInterval)  { clearInterval(forfeitTickInterval);  forfeitTickInterval  = null; }
  if (shootVibeInterval)    { clearInterval(shootVibeInterval);    shootVibeInterval    = null; }
  if (continuousInterval)   { clearInterval(continuousInterval);   continuousInterval   = null; }
  if (_testPreviewInterval) { clearInterval(_testPreviewInterval); _testPreviewInterval = null; }
  if (_intensityRaf)        { cancelAnimationFrame(_intensityRaf); _intensityRaf        = 0; }
  if (_testRaf)             { cancelAnimationFrame(_testRaf);      _testRaf             = 0; }
  clearTimeout(stopTimer); stopTimer = null;
  _patternTimers.forEach(clearTimeout); _patternTimers = [];
  if (_reckoningRamp) { clearInterval(_reckoningRamp); _reckoningRamp = null; }
  if (_reckoningTail) { clearTimeout(_reckoningTail);  _reckoningTail = null; }
  vibeSeconds      = 0;
  forfeitSeconds   = 0;
  shootVibeSeconds = 0;
  vibeEndAt = forfeitEndAt = shootEndAt = 0;
  _drivePattern    = null;
  continuousLevel  = 0;
  _testPreviewBase = 0;
  _testLevel       = 0;
  _pendingIntensity = 0;
  missSpikeUntil   = 0;
  _waveVibeMode    = false;
  _sharedTempo     = null;
}

export function stopAll() {
  clearAllChannels();
  stopAllDevices();
}

// Emergency stop: kill every channel, block all new vibrate commands for a short
// window, and repeat the stop a few times in case a vibrate was already queued in the
// Bluetooth stack ahead of it.
let _panicStopTimers = [];
export function panicStop(holdMs = PANIC_MIN_HOLD_MS) {
  suppressUntil = Math.max(suppressUntil, performance.now() + holdMs);
  clearAllChannels();
  _panicStopTimers.forEach(clearTimeout);
  stopAllDevices();
  _panicStopTimers = [150, 400, 900, 1600].map(ms => setTimeout(stopAllDevices, ms));
}

export const isAnyVibeActive = () =>
  vibeSeconds > 0 || forfeitSeconds > 0 || shootVibeSeconds > 0 ||
  !!continuousInterval || !!_testPreviewInterval;
