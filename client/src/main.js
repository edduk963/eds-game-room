import './style.css';
import { socket } from './net/socket.js';
import { MSG } from './shared/messages.js';
import * as haptics from './haptics.js';
import { initHardStop } from './hardStop.js';
import { state, reset } from './state.js';
import { renderLanding } from './screens/landing.js';
import { renderLobby } from './screens/lobby.js';
import { renderGame } from './screens/game.js';
import { renderResults } from './screens/results.js';
import { renderMastermind } from './screens/mastermind.js';
import { renderMastermind3 } from './screens/mastermind3.js';
import { renderMastermind1P } from './screens/mastermind1p.js';
import { renderMastermindH2H } from './screens/mastermindH2H.js';
import { renderEndurance } from './screens/endurance.js';
import { renderTugOfWar } from './screens/tugofwar.js';
import { renderDice } from './screens/dice.js';
import { renderDiceTest } from './screens/diceTest.js';
import { renderHilo } from './screens/hilo.js';
import { renderHiloClassic } from './screens/hiloClassic.js';
import { renderHilo1P } from './screens/hilo1p.js';
import { renderSplitLoot } from './screens/splitloot.js';
import { renderWizardIsland } from './screens/wizardisland.js';
import { renderBeatDealer } from './screens/beatdealer.js';
import { renderStandoff } from './screens/standoff.js';
import { renderLastCall } from './screens/lastcall.js';
import { renderBattleships } from './screens/battleships.js';
import { renderWheel } from './screens/wheel.js';
import { renderUno } from './screens/uno.js';
import { renderSnakes } from './screens/snakes.js';
import { renderMemory } from './screens/memory.js';
import { renderConquest } from './screens/conquest.js';
import { renderWildcard } from './screens/wildcard.js';

const app = document.getElementById('app');

export function navigate(hash) {
  if (location.hash !== hash) {
    location.hash = hash;
  } else {
    route();
  }
}

function route() {
  const hash = location.hash || '#/';
  app.innerHTML = '';

  if (hash === '#/' || hash === '') {
    reset();
    socket.close();
    renderLanding(app);
    return;
  }

  const lobbyMatch = hash.match(/^#\/session\/([A-Z0-9]+)$/);
  if (lobbyMatch) {
    state.sessionId = lobbyMatch[1];
    renderLobby(app);
    return;
  }

  if (hash === '#/game') {
    if (!state.seed) { navigate('#/'); return; }
    renderGame(app);
    return;
  }

  if (hash === '#/mastermind') {
    if (!state.seed) { navigate('#/'); return; }
    renderMastermind(app);
    return;
  }

  if (hash === '#/mastermind3') {
    if (!state.seed) { navigate('#/'); return; }
    renderMastermind3(app);
    return;
  }

  if (hash === '#/mastermind1p') {
    if (!state.seed) { navigate('#/'); return; }
    renderMastermind1P(app);
    return;
  }

  if (hash === '#/mastermind-h2h') {
    if (!state.seed) { navigate('#/'); return; }
    renderMastermindH2H(app);
    return;
  }

  if (hash === '#/endurance') {
    if (!state.seed) { navigate('#/'); return; }
    renderEndurance(app);
    return;
  }

  if (hash === '#/tugofwar') {
    if (!state.seed) { navigate('#/'); return; }
    renderTugOfWar(app);
    return;
  }

  if (hash === '#/dice') {
    renderDice(app);
    return;
  }

  if (hash === '#/dice-test') {
    renderDiceTest(app);
    return;
  }

  if (hash === '#/hilo') {
    if (!state.seed) { navigate('#/'); return; }
    if (state.playerCount === 3) renderHiloClassic(app);
    else renderHilo(app);
    return;
  }

  if (hash === '#/hilo1p') {
    if (!state.seed) { navigate('#/'); return; }
    renderHilo1P(app);
    return;
  }

  if (hash === '#/splitloot') {
    if (!state.seed) { navigate('#/'); return; }
    renderSplitLoot(app);
    return;
  }

  if (hash === '#/wizardisland') {
    if (!state.seed) { navigate('#/'); return; }
    renderWizardIsland(app);
    return;
  }

  if (hash === '#/beatdealer') {
    if (!state.seed) { navigate('#/'); return; }
    renderBeatDealer(app);
    return;
  }

  if (hash === '#/standoff') {
    if (!state.seed) { navigate('#/'); return; }
    renderStandoff(app);
    return;
  }

  if (hash === '#/lastcall') {
    if (!state.seed) { navigate('#/'); return; }
    renderLastCall(app);
    return;
  }

  if (hash === '#/battleships') {
    if (!state.seed) { navigate('#/'); return; }
    renderBattleships(app);
    return;
  }

  if (hash === '#/uno') {
    if (!state.seed) { navigate('#/'); return; }
    renderUno(app);
    return;
  }

  if (hash === '#/snakes') {
    if (!state.seed) { navigate('#/'); return; }
    renderSnakes(app);
    return;
  }

  if (hash === '#/memory') {
    if (!state.seed) { navigate('#/'); return; }
    renderMemory(app);
    return;
  }

  if (hash === '#/conquest') {
    if (!state.seed) { navigate('#/'); return; }
    renderConquest(app);
    return;
  }

  if (hash === '#/wildcard') {
    if (!state.seed) { navigate('#/'); return; }
    renderWildcard(app);
    return;
  }

  if (hash === '#/wheel') {
    renderWheel(app);
    return;
  }

  if (hash === '#/results') {
    renderResults(app);
    return;
  }

  navigate('#/');
}

// Render the new screen only after every other hashchange listener has run. route() is
// registered first, so calling it directly built the next screen BEFORE the old screen's
// own hashchange cleanup ran — and that cleanup's haptics.stopAll() then killed whatever
// the new screen had just started (the results screen's win/lose pattern, a forfeit vibe).
window.addEventListener('hashchange', () => setTimeout(route, 0));

// Ctrl+Alt+T on the home screen opens the scripted Kiwini test game (solo, against a simulated
// opponent — see screens/diceTest.js). It's only reachable from the home screen so it can never
// touch a real session.
window.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey && e.altKey && e.key.toLowerCase() === 't')) return;
  const hash = location.hash || '#/';
  if (hash !== '#/') return;
  e.preventDefault();
  navigate('#/dice-test');
});
initHardStop();

socket.addEventListener('opp_final', (ev) => {
  state.oppFinal = ev.detail.value;
  state.oppVibeResidual = ev.detail.vibeSeconds || 0;
  window.dispatchEvent(new CustomEvent('opp-final-landed'));
});

socket.addEventListener(MSG.LOBBY, (ev) => {
  if (ev.detail.vibeModes) {
    state.vibeModes = ev.detail.vibeModes;
    window.dispatchEvent(new CustomEvent('vibe-modes-updated'));
  }
  if (ev.detail.vibeTempo) {
    state.vibeTempo = ev.detail.vibeTempo;
    if (state.role && Number.isFinite(state.vibeTempo[state.role])) {
      haptics.setVibeTempo(state.vibeTempo[state.role]);
    }
    window.dispatchEvent(new CustomEvent('vibe-modes-updated'));
  }
});

socket.addEventListener(MSG.VIBE_MODE_SET, (ev) => {
  const { target, mode } = ev.detail;
  if (!target || !mode) return;
  state.vibeModes[target] = mode;
  if (target === state.role) haptics.setVibeMode(mode);
  window.dispatchEvent(new CustomEvent('vibe-modes-updated'));
});

// Tempo is per-role like vibeModes — only the target's own client applies it locally.
socket.addEventListener(MSG.VIBE_TEMPO_SET, (ev) => {
  const { target, tempo } = ev.detail;
  if (!target || !Number.isFinite(tempo)) return;
  state.vibeTempo[target] = tempo;
  if (target === state.role) haptics.setVibeTempo(tempo);
  window.dispatchEvent(new CustomEvent('vibe-modes-updated'));
});

socket.addEventListener('begin', (ev) => {
  state.seed = ev.detail.seed;
  state.startAt = ev.detail.startAt;
  state.forfeitAlreadyResolved = false;
  state.gameType = ev.detail.gameType || 'galactic';
  state.gameRounds = ev.detail.rounds || 3;
  state.gameMode = ev.detail.mode || 'easy';
  state.mmVariant = ev.detail.mmVariant || 'turns';
  state.mmContinueUntilSolved = !!ev.detail.mmContinueUntilSolved;
  state.forfeitDuration = ev.detail.forfeitDuration || 30;
  state.edgeMode = !!ev.detail.edgeMode;
  state.edgeLives = ev.detail.edgeLives || 3;
  state.hiloMode = ev.detail.hiloMode || 'submission';
  state.hiloCycles = ev.detail.hiloCycles ?? 1;
  state.hiloDeckSize = ev.detail.hiloDeckSize ?? 1;
  state.hiloVibeRamp = ev.detail.hiloVibeRamp || 10;
  state.hiloLives = ev.detail.hiloLives || 3;
  state.hiloVibeTarget = ev.detail.hiloVibeTarget || 'both';
  state.hiloLoadedPots = !!ev.detail.hiloLoadedPots;
  state.hiloLastOrders = ev.detail.hiloLastOrders !== false;
  state.hiloForfeitLines = ev.detail.hiloForfeitLines || [];
  state.playerCount = ev.detail.playerCount || 2;
  if (ev.detail.guest2Name) state.guest2Name = ev.detail.guest2Name;
  state.stlDifficulty = ev.detail.stlDifficulty || 'normal';
  state.stlForfeitCards = ev.detail.stlForfeitCards || ['truth', 'dare', 'control', 'strip', 'drink', 'surrender'];
  state.soDifficulty = ev.detail.soDifficulty === 'experienced' ? 'experienced' : 'beginner';
  state.btdForfeits = ev.detail.btdForfeits || [];
  state.btdMode = ev.detail.btdMode || 'draw';
  state.btdGameMode = ev.detail.btdGameMode || 'dealer';
  state.wiWinCondition = ev.detail.wiWinCondition || 'normal';
  state.wiSpellLimit = ev.detail.wiSpellLimit || 5;
  state.diceVibeRule = ev.detail.diceVibeRule || 'lowest';
  state.diceKiwini = !!ev.detail.diceKiwini;
  state.lcTimer = !!ev.detail.lcTimer;
  state.lcMinutes = ev.detail.lcMinutes || 10;
  state.lcDeckSize = ev.detail.lcDeckSize ?? 2;
  state.lcReward = ev.detail.lcReward || 'full';
  state.bsGridSize = ev.detail.bsGridSize || 'standard';
  state.bsVibeMultiplier = ev.detail.bsVibeMultiplier ?? 1.5;
  state.bsTurns = ev.detail.bsTurns === 'salvo' ? 'salvo' : 'classic';
  state.bsMines = !!ev.detail.bsMines;
  state.bsRoulette = !!ev.detail.bsRoulette;
  if (ev.detail.gameType === 'uno') state.gameRounds = ev.detail.unoRounds || ev.detail.rounds || 5;
  state.unoSpecialPacks = ev.detail.unoSpecialPacks || [];
  state.wcPlanner = ev.detail.wcPlanner === 'guest' ? 'guest' : 'host';
  state.snlMode = ev.detail.snlMode || 'versus';
  state.snlBoardSize = ev.detail.snlBoardSize || 'standard';
  state.snlDensity = ev.detail.snlDensity || 'even';
  state.snlStakeMix = ev.detail.snlStakeMix || 'mixed';
  state.snlVibeScale = ev.detail.snlVibeScale || 'full';
  state.snlWinCondition = ev.detail.snlWinCondition || 'race';
  state.snlFinalRule = ev.detail.snlFinalRule || 'exact';
  state.snlPowerups = ev.detail.snlPowerups !== false;
  state.snlCoopBetray = !!ev.detail.snlCoopBetray;
  state.snlForfeitCards = ev.detail.snlForfeitCards || ['vibe', 'edge', 'task', 'surrender'];
  state.snlForfeitLines = ev.detail.snlForfeitLines || [];
  state.snlAmbient = !!ev.detail.snlAmbient;
  state.snlTapOut = !!ev.detail.snlTapOut;
  state.snlAiList = !!ev.detail.snlAiList;
  state.snlVipersList = !!ev.detail.snlVipersList;
  state.snlTier3Pct = (v => Number.isFinite(+v) ? Math.min(100, Math.max(0, Math.round(+v))) : 25)(ev.detail.snlTier3Pct);
  state.btdMasterList = !!ev.detail.btdMasterList;
  state.btdTier3Pct = (v => Number.isFinite(+v) ? Math.min(100, Math.max(0, Math.round(+v))) : 25)(ev.detail.btdTier3Pct);
  state.memMode = ev.detail.memMode || 'versus';
  state.memForfeitLines = ev.detail.memForfeitLines || [];
  state.memVibeDurations = ev.detail.memVibeDurations || [];
  state.memGridSize = ev.detail.memGridSize || '6x6';
  state.cqPublicMap = ev.detail.cqPublicMap || null;
  state.cqOwnership = ev.detail.cqOwnership || null;
  state.cqDicePool = ev.detail.cqDicePool || null;
  state.cqRoundCap = ev.detail.cqRoundCap || 10;
  state.cqBaseDice = ev.detail.cqBaseDice || 8;
  state.cqPlayerRoles = ev.detail.cqPlayerRoles || null;
  state.cqBotRoles = ev.detail.cqBotRoles || [];
  state.cqReckoningForfeitText = ev.detail.cqReckoningForfeitText || '';
  state.cqGameForfeitText = ev.detail.cqGameForfeitText || '';
  const gt = state.gameType;
  if (gt === 'mastermind') navigate(
    state.playerCount === 3 ? '#/mastermind3' :
    state.playerCount === 1 ? '#/mastermind1p' :
    state.mmVariant === 'h2h' ? '#/mastermind-h2h' : '#/mastermind'
  );
  else if (gt === 'endurance') navigate('#/endurance');
  else if (gt === 'tugofwar') navigate('#/tugofwar');
  else if (gt === 'dice') navigate('#/dice');
  else if (gt === 'hilo') navigate(state.playerCount === 1 ? '#/hilo1p' : '#/hilo');
  else if (gt === 'splitloot') navigate('#/splitloot');
  else if (gt === 'wizardisland') navigate('#/wizardisland');
  else if (gt === 'beatdealer') navigate('#/beatdealer');
  else if (gt === 'standoff') navigate('#/standoff');
  else if (gt === 'lastcall') navigate('#/lastcall');
  else if (gt === 'battleships') navigate('#/battleships');
  else if (gt === 'uno') navigate('#/uno');
  else if (gt === 'snakes') navigate('#/snakes');
  else if (gt === 'memory') navigate('#/memory');
  else if (gt === 'conquest') navigate('#/conquest');
  else if (gt === 'wildcard') navigate('#/wildcard');
  else navigate('#/game');
});

route();
