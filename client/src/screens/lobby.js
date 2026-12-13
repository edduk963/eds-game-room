import { socket } from '../net/socket.js';
import { state } from '../state.js';
import { navigate } from '../main.js';
import { MSG } from '../shared/messages.js';
import * as haptics from '../haptics.js';
import { initVibeModeBar } from '../vibeModeBar.js';
import { openVibeControl } from '../vibeControl.js';
import { DEFAULT_FORFEIT_LINES } from '../game/beatdealerGame.js';
import { MASTER_CARDS, VIPERS_CARDS, DEFAULT_TIER3_PCT, maxTier3Pct } from '../game/forfeitLists.js';
import { pairBudget as memPairBudget, fitsGrid as memFitsGrid } from '../game/memoryGame.js';

export function renderLobby(root) {
  if (!state.myName) {
    _renderNameEntry(root);
    return;
  }

  let selectedGame = state.devMode ? (state.devPreselect || 'splitloot') : 'galactic';
  let selectedRounds = 3;
  let selectedMode = 'easy';
  let selectedMmVariant = 'turns';
  let selectedMmContinueUntilSolved = false;
  let selectedForfeit = 30;
  let selectedEdgeMode = false;
  let selectedEdgeLives = 3;
  let selectedHiloMode = 'submission';
  let selectedHiloCycles = 1;
  let selectedHiloDeckSize = 1;
  let selectedHiloVibeRamp = 10;
  let selectedHiloLives = 5;
  let selectedHiloLoadedPots = false;
  let selectedHiloLastOrders = true;
  let selectedHiloBluff = false;
  let selectedHiloDecks = 2;   // 2-player Hi-Lo: 1–6 decks, or 0 = random 2–8
  let selectedHiloForfeitLines = [];
  let selectedHiloVibeTarget = 'both';
  let selectedStlDifficulty = 'normal';
  let selectedSoDifficulty = 'beginner';
  let selectedCqBotEnabled = false;
  let selectedCqRounds = 10;
  let selectedCqReckoning = 'random';
  let selectedCqReckoningForfeitText = '';
  let selectedCqGameForfeitText = '';
  let selectedCqDisabledLocations = [];
  let selectedCqTrapCount = 'auto';
  let selectedStlForfeitCards = ['truth', 'dare', 'control', 'strip', 'drink', 'surrender'];
  let selectedBtdForfeits = [...DEFAULT_FORFEIT_LINES];
  let selectedBtdMode = 'draw';
  let selectedBtdGameMode = 'dealer';
  let selectedWiWinCondition = 'normal';
  let selectedWiSpellLimit = 5;
  let selectedDiceVibeRule = 'lowest';
  let selectedDiceKiwini = false;
  let selectedLcTimer = false;
  let selectedLcMinutes = 10;
  let selectedLcDeckSize = 2;
  let selectedLcReward = 'full';
  let selectedBsGridSize = 'standard';
  let selectedBsVibeMultiplier = 1.5;
  let selectedBsTurns = 'classic';
  let selectedBsMines = false;
  let selectedBsRoulette = false;
  let selectedUnoRounds = 5;
  let selectedWcPlanner = 'host';
  const ALL_UNO_PACKS = ['plus10', 'edge', 'skipall', 'swaphands', 'doubledown', 'ctrl2', 'mirror', 'deflect'];
  // Special cards are all-or-nothing: [] = off, the full list = on.
  let selectedUnoSpecialPacks = [];
  let selectedSnlMode = 'versus';
  let selectedSnlBoardSize = 'standard';
  let selectedSnlDensity = 'even';
  let selectedSnlStakeMix = 'mixed';
  let selectedSnlVibeScale = 'full';
  let selectedSnlWinCondition = 'race';
  let selectedSnlFinalRule = 'exact';
  let selectedSnlPowerups = true;
  let selectedSnlCoopBetray = false;
  // No longer a lobby option — every built-in category is always in the deck.
  const selectedSnlForfeitCards = ['vibe', 'edge', 'task', 'surrender'];
  let selectedSnlForfeitLines = [];
  let selectedSnlAmbient = false;
  let selectedSnlTapOut = false;
  let selectedSnlAiList = false;   // "Master list" switch (kept under its old name)
  let selectedSnlVipersList = false;
  let selectedSnlTier3Pct = DEFAULT_TIER3_PCT;
  let selectedBtdMasterList = false;
  let selectedBtdTier3Pct = DEFAULT_TIER3_PCT;
  let selectedMemMode = 'versus';
  let selectedMemForfeitLines = [];
  let selectedMemVibeDurations = [];
  let selectedMemGridSize = '6x6';
  let selectedMemFits = true;
  let randomDrawGame = null;

  const RANDOM_GAME_POOL = [
    { key: 'hilo', name: 'Hi-Lo' },
    { key: 'beatdealer', name: 'Beat the Dealer' },
    { key: 'mastermind', name: 'Mastermind' },
    { key: 'dice', name: 'Dice' },
    { key: 'lastcall', name: 'Last Call' },
    { key: 'uno', name: 'UNO' },
    { key: 'memory', name: 'Memory Match' },
    { key: 'battleships', name: 'Battleships' },
    { key: 'standoff', name: 'Standoff' },
    { key: 'snakes', name: 'Vipers & Vines' },
    { key: 'conquest', name: 'Conquest' },
  ];
  // Games with a solo mode — used by the "1P" quick filter below.
  const SOLO_CAPABLE_GAMES = new Set(['hilo', 'beatdealer', 'mastermind', 'lastcall', 'memory', 'snakes']);
  // Games built around a 3rd player, with no solo mode — excluded by the "2P" quick filter.
  const THREE_P_ONLY_GAMES = new Set(['dice', 'uno', 'conquest']);

  root.innerHTML = `
    <div class="card">
      <h2>Session ${state.sessionId}</h2>
      <p class="subtitle">Share this link with a friend so they can join.</p>
      <div class="share" id="share">${location.origin}/#/session/${state.sessionId}</div>
      <div class="players">
        <div class="player ${state.hostName ? '' : 'empty'}" id="p-host">
          <div class="name">${state.hostName || 'waiting…'}</div>
          <div class="role">Host</div>
        </div>
        <div class="player ${state.guestName ? '' : 'empty'}" id="p-guest">
          <div class="name">${state.guestName || 'waiting for player 2…'}</div>
          <div class="role">Guest</div>
        </div>
        <div class="player ${state.guest2Name ? '' : 'empty'}" id="p-guest2">
          <div class="name">${state.guest2Name || 'player 3 (optional)…'}</div>
          <div class="role">Guest 2</div>
        </div>
      </div>
      ${state.devMode ? '' : `
      <div class="random-picker" id="random-picker">
        <h2>🎲 Random Game</h2>
        <p class="subtitle">Tap a game to exclude it from the draw, then randomize — its rules come pre-set.</p>
        <div class="random-picker-grid" id="random-picker-grid">
          ${RANDOM_GAME_POOL.map(g => `<button type="button" class="mm-rounds-btn mm-rounds-selected random-picker-btn" data-random-game="${g.key}">${g.name}</button>`).join('')}
        </div>
        <div class="mm-rounds-row" style="margin-top:8px;">
          <span style="font-size:12px;color:var(--muted);">Quick filter:</span>
          <div class="mm-rounds-btns">
            <button type="button" class="mm-rounds-btn ghost" id="random-filter-1p" title="Only include games with a solo mode">1P</button>
            <button type="button" class="mm-rounds-btn ghost" id="random-filter-2p" title="Exclude games built around a 3rd player">2P</button>
          </div>
        </div>
        <button id="randomize-btn">🎲 Randomize</button>
        <div class="random-picker-grid" id="random-picker-force-grid" style="display:none;margin-top:10px;">
          ${RANDOM_GAME_POOL.map(g => `<button type="button" class="mm-rounds-btn ghost random-picker-btn" data-force-random-game="${g.key}">${g.name}</button>`).join('')}
        </div>
      </div>
      `}
      <h2>Choose a game</h2>
      <div class="game-list" id="game-list">
        ${state.devMode ? `
        <div class="game-tile game-tile-selectable" data-game="splitloot">
          <div class="name">Split the Loot</div>
          <div class="desc">Two-player vault escape. Collect loot, dodge guards, trigger hidden traps. Escape with enough loot or face the forfeits.</div>
        </div>
        <div class="game-tile game-tile-selectable" data-game="wizardisland">
          <div class="name">Wizard Island</div>
          <div class="desc">Roll dice to explore 8 islands, collect stat cards, cast spells, and battle each other and the Dark Wizard boss.</div>
        </div>
        ` : `
        <div class="game-category-label">Arcade</div>
        <div class="game-category-grid">
          <div class="game-tile game-tile-selectable selected" data-game="galactic">
            <div class="game-tile-icon">🚀</div>
            <div>
              <div class="name">Space Shooter</div>
              <div class="desc">90s. Shoot invaders, dodge debris. Vibe on hits, win with score.</div>
            </div>
          </div>
          <div class="game-tile game-tile-selectable" data-game="endurance">
            <div class="game-tile-icon">🛸</div>
            <div>
              <div class="name-row"><span class="name">Endurance</span><span class="vibe-badge">Vibe</span></div>
              <div class="desc">Rapid fire stacks recoil vibe. Aliens reaching your line hit full intensity.</div>
            </div>
          </div>
        </div>
        <div class="game-category-label">Card Games</div>
        <div class="game-category-grid">
          <div class="game-tile game-tile-selectable" data-game="hilo">
            <div class="game-tile-icon">🃏</div>
            <div>
              <div class="name-row"><span class="name">Hi-Lo</span><span class="vibe-badge">Vibe</span><span class="badge-1p">1P</span><span class="badge-3p">3P</span></div>
              <div class="desc">Push your luck. Call higher or lower, then bank the pot on the other player or push on; miss and it backfires. Optional: the dealer bluffs about the next card. Last one with lives wins.</div>
            </div>
          </div>
          <div class="game-tile game-tile-selectable" data-game="beatdealer">
            <div class="game-tile-icon">🎴</div>
            <div>
              <div class="name-row"><span class="name">Beat the Dealer</span><span class="badge-1p">1P</span><span class="badge-3p">3P</span></div>
              <div class="desc">Beat the computer dealer. Lose a hand and face the forfeit. 10 rounds. Playable solo.</div>
            </div>
          </div>
          <div class="game-tile game-tile-selectable" data-game="mastermind">
            <div class="game-tile-icon">🔐</div>
            <div>
              <div class="name-row"><span class="name">Mastermind</span><span class="badge-1p">1P</span><span class="badge-3p">3P</span></div>
              <div class="desc">Crack the colour code before your opponent. Each close guess vibrates them.</div>
            </div>
          </div>
          <div class="game-tile game-tile-selectable" data-game="dice">
            <div class="game-tile-icon">🎲</div>
            <div>
              <div class="name-row"><span class="name">Dice</span><span class="badge-3p">3P</span></div>
              <div class="desc">Roll each round. Loser suffers escalating forfeit — starts 15s and doubles on each loss.</div>
            </div>
          </div>
          <div class="game-tile game-tile-selectable" data-game="lastcall">
            <div class="game-tile-icon">🏁</div>
            <div>
              <div class="name-row"><span class="name">Last Call</span><span class="vibe-badge">Vibe</span><span class="badge-1p">1P</span><span class="badge-3p">3P</span></div>
              <div class="desc">Win vibe time off Hi-Lo, then run it on yourself. Race to finish before the clock — whoever doesn't, forfeits.</div>
            </div>
          </div>
          <div class="game-tile game-tile-selectable" data-game="uno">
            <div class="game-tile-icon">🎴</div>
            <div>
              <div class="name-row"><span class="name">UNO</span><span class="vibe-badge">Vibe</span><span class="badge-3p">3P</span></div>
              <div class="desc">Classic UNO — match colors and numbers. Draw 2 and Draw 4 buzz your opponent. Loser forfeits.</div>
            </div>
          </div>
          <div class="game-tile game-tile-selectable" data-game="wildcard">
            <div class="game-tile-icon">🃏</div>
            <div>
              <div class="name-row"><span class="name">Wildcard</span><span class="vibe-badge">Vibe</span></div>
              <div class="desc">UNO-style duel with different rules for each side. The Planner sees what's coming; the Wildcard cheats into a hidden Stash to escape. Raid, gamble, and bank Remote time on each other.</div>
            </div>
          </div>
          <div class="game-tile game-tile-selectable" data-game="memory">
            <div class="game-tile-icon">🧠</div>
            <div>
              <div class="name-row"><span class="name">Memory Match</span><span class="vibe-badge">Vibe</span><span class="badge-1p">1P</span><span class="badge-3p">3P</span></div>
              <div class="desc">Flip pairs on a custom grid. Mismatches bank your own forfeits and vibe charges — anyone can trigger a rival's vibe stash any time. Find both win cards to take it all.</div>
            </div>
          </div>
        </div>
        <div class="game-category-label">Strategy</div>
        <div class="game-category-grid">
          <div class="game-tile game-tile-selectable" data-game="battleships">
            <div class="game-tile-icon">🚢</div>
            <div>
              <div class="name">Battleships</div>
              <div class="desc">Place your fleet, sink theirs. Each hit deals 15s — stack them up. Winner takes control of the loser's vibe.</div>
            </div>
          </div>
          <div class="game-tile game-tile-selectable" data-game="standoff">
            <div class="game-tile-icon">⚔️</div>
            <div>
              <div class="name">Standoff</div>
              <div class="desc">Secretly distribute tokens across 5 battlefields. Reveal simultaneously. Outthink — every loss is felt.</div>
            </div>
          </div>
          <div class="game-tile game-tile-selectable" data-game="conquest">
            <div class="game-tile-icon">🗺️</div>
            <div>
              <div class="name-row"><span class="name">Conquest</span><span class="badge-3p">3P</span></div>
              <div class="desc">A fresh random map every match. Allocate dice to spaces each round — highest roll takes the territory. Hidden traps, claimable powers, a realm to dominate.</div>
            </div>
          </div>
          <div class="game-tile game-tile-selectable" data-game="tugofwar">
            <div class="game-tile-icon">💪</div>
            <div>
              <div class="name-row"><span class="name">Tug of War</span><span class="vibe-badge">Vibe</span></div>
              <div class="desc">Both vibe continuously. The losing player feels it more. Pool escalates every 10s.</div>
            </div>
          </div>
          <div class="game-tile game-tile-selectable" data-game="wizardisland">
            <div class="game-tile-icon">🏝</div>
            <div>
              <div class="name">Wizard Island</div>
              <div class="desc">Explore 8 islands, collect stat cards and spells, battle each other and the Dark Wizard. Reduce his armour to zero to win.</div>
            </div>
          </div>
          <div class="game-tile game-tile-selectable" data-game="snakes">
            <div class="game-tile-icon">🐍</div>
            <div>
              <div class="name-row"><span class="name">Vipers &amp; Vines</span><span class="vibe-badge">Vibe</span><span class="badge-1p">1P</span><span class="badge-3p">3P</span></div>
              <div class="desc">Race up the board. Climb a ladder and punish your opponent. Land on a snake and pay — stakes scale with height.</div>
            </div>
          </div>
        </div>
        `}
      </div>
      <div id="hilo-config" style="display:none">
        <div class="mm-rounds-row">
          <span>Lives:</span>
          <div class="mm-rounds-btns" id="hilo-lives-btns">
            <button class="mm-rounds-btn ghost" data-hilo-lives="3" title="You lose a life each time you escape a vibe">3</button>
            <button class="mm-rounds-btn mm-rounds-selected" data-hilo-lives="5" title="You lose a life each time you escape a vibe">5</button>
            <button class="mm-rounds-btn ghost" data-hilo-lives="7" title="You lose a life each time you escape a vibe">7</button>
          </div>
        </div>
        <div id="hilo-v2-rows">
        <div class="mm-rounds-row" style="margin-top:4px;">
          <span title="The game ends when the cards run out. One deck is 52 cards.">Decks:</span>
          <div class="mm-rounds-btns" id="hilo-decks-btns">
            ${[1, 2, 3, 4, 5, 6].map(n => `<button class="mm-rounds-btn ${n === 2 ? 'mm-rounds-selected' : 'ghost'}" data-hilo-decks="${n}">${n}</button>`).join('')}
            <button class="mm-rounds-btn ghost" data-hilo-decks="0" title="2 to 8 decks, picked when the game starts">Random</button>
          </div>
        </div>
        <div class="mm-rounds-row" style="margin-top:4px;">
          <span title="At Heat 3+, every 3rd correct guess slips a face-down forfeit into the pot. Banking hands them to the dealer; a miss past the line hands them to the guesser. Adds 2–3 forfeits a game — try 4 lives.">Loaded Pots:</span>
          <div class="mm-rounds-btns" id="hilo-loaded-btns">
            <button class="mm-rounds-btn ghost" data-hilo-loaded="on">On</button>
            <button class="mm-rounds-btn mm-rounds-selected" data-hilo-loaded="off">Off</button>
          </div>
        </div>
        <div class="mm-rounds-row" style="margin-top:4px;">
          <span title="At 9 minutes Heat jumps to max, every vibe runs at 100% and you can bank after any correct guess. Every miss gets you a forfeit.">Last Orders (9 min):</span>
          <div class="mm-rounds-btns" id="hilo-lastorders-btns">
            <button class="mm-rounds-btn mm-rounds-selected" data-hilo-lastorders="on">On</button>
            <button class="mm-rounds-btn ghost" data-hilo-lastorders="off">Off</button>
          </div>
        </div>
        <div class="mm-rounds-row" style="margin-top:4px;">
          <span title="On: the dealer sees the next card and claims Higher or Lower, truth or lie, and the guesser Trusts it or Calls it. Off: the guesser just calls Higher or Lower.">Dealer bluffs:</span>
          <div class="mm-rounds-btns" id="hilo-bluff-btns">
            <button class="mm-rounds-btn ghost" data-hilo-bluff="on">On</button>
            <button class="mm-rounds-btn mm-rounds-selected" data-hilo-bluff="off">Off</button>
          </div>
        </div>
        <div class="mm-rounds-row" style="flex-direction:column;align-items:stretch;gap:6px;margin-top:8px;">
          <span>Custom forfeits <span style="font-size:11px;color:var(--muted)">(one per line, mixed in with the built-in list. [1]/[2]/[3] sets the tier, then i / l / t for instant / lingering / tab, e.g. [2l]. Lingering lines end on: until you bank · until you miss · until a 7 shows · until the next Snap · for the next N cards · for the rest of the game)</span>:</span>
          <textarea id="hilo-forfeits-input" rows="4"
            placeholder="[1i] 15 squats&#10;[2l] Kneel until you bank&#10;[3t] Owe 3 edges"
            style="width:100%;box-sizing:border-box;resize:vertical;font-size:13px;line-height:1.5;padding:8px 10px;border-radius:8px;border:1px solid #2a3556;background:#0f1626;color:var(--ink);font-family:inherit;"></textarea>
        </div>
        </div>
        <div id="hilo-classic-rows" style="display:none">
        <div style="font-size:12px;color:var(--muted);margin:6px 0 2px;">Solo and 3-player games play classic Hi-Lo.</div>
        <div class="mm-rounds-row">
          <span>Mode:</span>
          <div class="mm-rounds-btns" id="hilo-mode-btns">
            <button class="mm-rounds-btn mm-rounds-selected" data-hilo-mode="submission">Submission</button>
            <button class="mm-rounds-btn ghost" data-hilo-mode="fixed">Escape</button>
            <button class="mm-rounds-btn ghost" data-hilo-mode="random">Random</button>
          </div>
        </div>
        <div id="hilo-cycles-row" class="mm-rounds-row" style="margin-top:4px;display:none;">
          <span>Rounds:</span>
          <div class="mm-rounds-btns" id="hilo-cycles-btns">
            <button class="mm-rounds-btn mm-rounds-selected" data-hilo-cycles="1">1</button>
            <button class="mm-rounds-btn ghost" data-hilo-cycles="2">2</button>
            <button class="mm-rounds-btn ghost" data-hilo-cycles="3">3</button>
            <button class="mm-rounds-btn ghost" data-hilo-cycles="4">4</button>
            <button class="mm-rounds-btn ghost" data-hilo-cycles="5">5</button>
            <button class="mm-rounds-btn ghost" data-hilo-cycles="6">6</button>
            <button class="mm-rounds-btn ghost" data-hilo-cycles="0">Random</button>
          </div>
        </div>
        <div class="mm-rounds-row" style="margin-top:4px;">
          <span>Deck size:</span>
          <div class="mm-rounds-btns" id="hilo-deck-btns">
            <button class="mm-rounds-btn mm-rounds-selected" data-hilo-deck="1">1</button>
            <button class="mm-rounds-btn ghost" data-hilo-deck="2">2</button>
            <button class="mm-rounds-btn ghost" data-hilo-deck="3">3</button>
            <button class="mm-rounds-btn ghost" data-hilo-deck="4">4</button>
            <button class="mm-rounds-btn ghost" data-hilo-deck="5">5</button>
            <button class="mm-rounds-btn ghost" data-hilo-deck="6">6</button>
            <button class="mm-rounds-btn ghost" data-hilo-deck="0">Random</button>
          </div>
        </div>
        <div class="mm-rounds-row" style="margin-top:4px;">
          <span>Vibe ramp:</span>
          <div class="mm-rounds-btns" id="hilo-ramp-btns">
            <button class="mm-rounds-btn mm-rounds-selected" data-hilo-ramp="10">10%</button>
            <button class="mm-rounds-btn ghost" data-hilo-ramp="15">15%</button>
            <button class="mm-rounds-btn ghost" data-hilo-ramp="20">20%</button>
          </div>
        </div>
        <div class="mm-rounds-row" style="margin-top:4px;">
          <span>Vibe target <span style="font-size:11px;color:var(--muted)">(3-player)</span>:</span>
          <div class="mm-rounds-btns" id="hilo-vibe-target-btns">
            <button class="mm-rounds-btn mm-rounds-selected" data-hilo-vibe-target="both">Both vibers</button>
            <button class="mm-rounds-btn ghost" data-hilo-vibe-target="highest_lives">Highest lives</button>
            <button class="mm-rounds-btn ghost" data-hilo-vibe-target="random">Random</button>
          </div>
        </div>
        </div>
      </div>
      <div id="stl-config" style="display:none">
        <div class="mm-rounds-row">
          <span>Difficulty:</span>
          <div class="mm-rounds-btns" id="stl-diff-btns">
            <button class="mm-rounds-btn ghost" data-stl-diff="easy">Easy</button>
            <button class="mm-rounds-btn mm-rounds-selected" data-stl-diff="normal">Normal</button>
            <button class="mm-rounds-btn ghost" data-stl-diff="hard">Hard</button>
          </div>
        </div>
        <div class="mm-rounds-row" style="margin-top:8px;flex-wrap:wrap;gap:6px;">
          <span style="width:100%">Forfeit cards:</span>
          <button class="mm-rounds-btn mm-rounds-selected" data-stl-card="truth">Truth</button>
          <button class="mm-rounds-btn mm-rounds-selected" data-stl-card="dare">Dare</button>
          <button class="mm-rounds-btn mm-rounds-selected" data-stl-card="drink">Drink</button>
          <button class="mm-rounds-btn mm-rounds-selected" data-stl-card="strip">Strip</button>
          <button class="mm-rounds-btn mm-rounds-selected" data-stl-card="control">Control</button>
          <button class="mm-rounds-btn mm-rounds-selected" data-stl-card="surrender">Surrender</button>
        </div>
      </div>
      <div id="so-config" style="display:none">
        <div class="mm-rounds-row">
          <span>Difficulty:</span>
          <div class="mm-rounds-btns" id="so-diff-btns">
            <button class="mm-rounds-btn mm-rounds-selected" data-so-diff="beginner" title="Round 1 has only the 4 plain battlefields — special-rule fields are introduced a couple at a time in later rounds">Beginner</button>
            <button class="mm-rounds-btn ghost" data-so-diff="experienced" title="All 5 battlefields (including special-rule fields) are set from round 1, as usual">Experienced</button>
          </div>
        </div>
        <div style="font-size:12px;color:var(--muted);line-height:1.55;margin-top:8px;">
          <strong>Beginner</strong> — battlefields start simple and gain special rules gradually across rounds, clearly marked NEW.
          <strong>Experienced</strong> — all battlefields and their special rules are in play from round 1.
        </div>
      </div>
      <div id="cq-config" style="display:none">
        <div class="mm-rounds-row" id="cq-rounds-row">
          <span>Rounds:</span>
          <div class="mm-rounds-btns" id="cq-rounds-btns">
            <button class="mm-rounds-btn ghost" data-cq-rounds="5">5</button>
            <button class="mm-rounds-btn mm-rounds-selected" data-cq-rounds="10">10</button>
          </div>
        </div>
        <div class="mm-rounds-row" id="cq-bot-row">
          <span>Computer 3rd player:</span>
          <div class="mm-rounds-btns" id="cq-bot-btns">
            <button class="mm-rounds-btn mm-rounds-selected" data-cq-bot="off">Off</button>
            <button class="mm-rounds-btn ghost" data-cq-bot="on">On</button>
          </div>
        </div>
        <div id="cq-rounds-bot-desc" style="font-size:12px;color:var(--muted);line-height:1.55;margin-top:8px;">
          <strong>Rounds</strong> — the fallback round cap if no one reaches domination first (control ≥60% of the board for 3 straight rounds ends the match early regardless).<br>
          <strong>Computer 3rd player</strong> — adds a computer-controlled 3rd player if no one joins as player 3. It plays normally — claims territory, allocates dice each round, invokes claim abilities it holds — but is exempt from any forfeit that would need a physical response.
        </div>
        <div class="mm-rounds-row" id="cq-reckoning-row" style="margin-top:8px;">
          <span>The Reckoning:</span>
          <div class="mm-rounds-btns" id="cq-reckoning-btns">
            <button class="mm-rounds-btn ghost" data-cq-reckoning="off">Off</button>
            <button class="mm-rounds-btn mm-rounds-selected" data-cq-reckoning="random">Random</button>
            <button class="mm-rounds-btn ghost" data-cq-reckoning="on">On</button>
          </div>
        </div>
        <div id="cq-reckoning-desc" style="font-size:12px;color:var(--muted);line-height:1.55;">
          The end-of-match forfeit space. Off removes it from the map entirely; On guarantees it appears every match; Random (default) leaves it as one of the landmarks that may or may not show up — <strong>either way, it never actually appears unless you set a forfeit for it below.</strong>
        </div>
        <div class="mm-rounds-row" style="flex-direction:column;align-items:stretch;gap:6px;margin-top:8px;">
          <span>The Reckoning forfeit <span style="font-size:11px;color:var(--muted)">(required for Reckoning to appear at all — leave blank to exclude it regardless of the setting above)</span>:</span>
          <textarea id="cq-reckoning-forfeit-input" rows="2"
            placeholder="Required — e.g. do 20 pushups and edge for 2 minutes. Leave blank to keep Reckoning out of the map."
            style="width:100%;box-sizing:border-box;resize:vertical;font-size:13px;line-height:1.5;padding:8px 10px;border-radius:8px;border:1px solid #2a3556;background:#0f1626;color:var(--ink);font-family:inherit;"></textarea>
          <div id="cq-reckoning-note" style="font-size:11px;color:#e0a052;"></div>
        </div>
        <div class="mm-rounds-row" id="cq-locations-row" style="flex-direction:column;align-items:stretch;gap:6px;margin-top:8px;">
          <span>Special locations <span style="font-size:11px;color:var(--muted)">(tap to turn off — hover a button for what it does. Normally only 4 of these 5 landmarks appear per match anyway; Sanctuary &amp; Edge Post are otherwise always on)</span>:</span>
          <div class="mm-rounds-btns" id="cq-locations-btns" style="flex-wrap:wrap;">
            <button class="mm-rounds-btn mm-rounds-selected" data-cq-loc="dungeonGate" title="Invoke once per session to assign your opponent a 5-minute punishment forfeit.">Dungeon Gate</button>
            <button class="mm-rounds-btn mm-rounds-selected" data-cq-loc="ironThrone" title="Invoke once per session to double your opponent's still-active Dungeon Gate punishment.">Iron Throne</button>
            <button class="mm-rounds-btn mm-rounds-selected" data-cq-loc="mirror" title="While held, any forfeit you owe is also owed by every other player.">Mirror</button>
            <button class="mm-rounds-btn mm-rounds-selected" data-cq-loc="muster" title="+2 dice per round for as long as you control this space.">Muster</button>
            <button class="mm-rounds-btn mm-rounds-selected" data-cq-loc="ridgepath" title="Whoever does not control this at match end owes a 10-minute edging session before the next match.">Ridgepath</button>
            <button class="mm-rounds-btn mm-rounds-selected" data-cq-loc="sanctuary" title="Grants a skip token — cancels one future forfeit.">Sanctuary</button>
            <button class="mm-rounds-btn mm-rounds-selected" data-cq-loc="edgePost" title="While held, every other player must edge once before each round starts.">Edge Post</button>
          </div>
        </div>
        <div class="mm-rounds-row" id="cq-trap-count-row">
          <span>Traps <span style="font-size:11px;color:var(--muted)">(hidden — auto scales with player count)</span>:</span>
          <div class="mm-rounds-btns" id="cq-trap-count-btns">
            <button class="mm-rounds-btn mm-rounds-selected" data-cq-trap-count="auto">Auto</button>
            <button class="mm-rounds-btn ghost" data-cq-trap-count="0">0</button>
            <button class="mm-rounds-btn ghost" data-cq-trap-count="1">1</button>
            <button class="mm-rounds-btn ghost" data-cq-trap-count="2">2</button>
            <button class="mm-rounds-btn ghost" data-cq-trap-count="3">3</button>
            <button class="mm-rounds-btn ghost" data-cq-trap-count="4">4</button>
          </div>
        </div>
        <div id="cq-trap-count-desc" style="font-size:12px;color:var(--muted);line-height:1.55;">
          Traps look identical to a quiet, empty space — never marked on the map, even to whoever's standing on one. Capturing one starts a continuous vibe that only stops when you lose the tile.
        </div>
        <div class="mm-rounds-row" style="flex-direction:column;align-items:stretch;gap:6px;margin-top:8px;">
          <span>Overall game forfeit <span style="font-size:11px;color:var(--muted)">(shown on the final match-end screen)</span>:</span>
          <textarea id="cq-game-forfeit-input" rows="2"
            placeholder="e.g. Loser does whatever the winner says for the rest of the night"
            style="width:100%;box-sizing:border-box;resize:vertical;font-size:13px;line-height:1.5;padding:8px 10px;border-radius:8px;border:1px solid #2a3556;background:#0f1626;color:var(--ink);font-family:inherit;"></textarea>
        </div>
      </div>
      <div id="wc-config" style="display:none">
        <div class="mm-rounds-row">
          <span>The Planner is:</span>
          <div class="mm-rounds-btns" id="wc-planner-btns">
            <button class="mm-rounds-btn mm-rounds-selected" data-wc-planner="host">Host</button>
            <button class="mm-rounds-btn ghost" data-wc-planner="guest">Guest</button>
          </div>
        </div>
        <div class="mm-rounds-row" style="font-size:11px;color:var(--muted);margin-top:-6px;">
          The other player is the Wildcard. 2 players only.
        </div>
      </div>
      <div id="uno-config" style="display:none">
        <div class="mm-rounds-row">
          <span>Rounds:</span>
          <div class="mm-rounds-btns" id="uno-rounds-btns">
            <button class="mm-rounds-btn ghost" data-uno-rounds="1">1</button>
            <button class="mm-rounds-btn ghost" data-uno-rounds="3">3</button>
            <button class="mm-rounds-btn mm-rounds-selected" data-uno-rounds="5">5</button>
          </div>
        </div>
        <div class="mm-rounds-row">
          <span>Special cards:</span>
          <div class="mm-rounds-btns" id="uno-packs-btns">
            <button class="mm-rounds-btn ghost" data-uno-packs="off">Off</button>
            <button class="mm-rounds-btn ghost" data-uno-packs="on">On</button>
          </div>
        </div>
        <div class="mm-rounds-row" id="uno-packs-note" style="font-size:11px;color:var(--muted);margin-top:-6px;">
          Adds +10, Edge, Skip All, Swap Hands, Double Down, 30s Ctrl, Mirror &amp; Deflect.
        </div>
      </div>
      <div id="mm-config" style="display:none">
        <div class="mm-rounds-row">
          <span>Rounds:</span>
          <div class="mm-rounds-btns" id="rounds-btns">
            <button class="mm-rounds-btn ghost" data-rounds="2">2</button>
            <button class="mm-rounds-btn mm-rounds-selected" data-rounds="3">3</button>
            <button class="mm-rounds-btn ghost" data-rounds="4">4</button>
            <button class="mm-rounds-btn ghost" data-rounds="5">5</button>
          </div>
        </div>
        <div class="mm-rounds-row">
          <span>Mode:</span>
          <div class="mm-rounds-btns" id="mode-btns">
            <button class="mm-rounds-btn mm-rounds-selected" data-mode="easy" title="Dots appear in slot order — you can see exactly which positions are correct">Easy</button>
            <button class="mm-rounds-btn ghost" data-mode="hard" title="Dots are only a count — no positions revealed">Hard</button>
          </div>
        </div>
        <div class="mm-rounds-row">
          <span>Match type:</span>
          <div class="mm-rounds-btns" id="mm-variant-btns">
            <button class="mm-rounds-btn mm-rounds-selected" data-mmvariant="turns" title="One board — you and your opponent alternate guesses">Shared Board</button>
            <button class="mm-rounds-btn ghost" data-mmvariant="h2h" title="Same code, both players guess independently at their own pace — first to crack it wins">Head-to-Head</button>
          </div>
        </div>
        <div class="mm-rounds-row" id="mm-h2h-limit-row" style="display:none;">
          <span>Guess limit:</span>
          <div class="mm-rounds-btns" id="mm-h2h-limit-btns">
            <button class="mm-rounds-btn mm-rounds-selected" data-h2h-limit="limited">Limited</button>
            <button class="mm-rounds-btn ghost" data-h2h-limit="unlimited" title="No guess cap — keep guessing until you crack it">Continue Until Solved</button>
          </div>
        </div>
      </div>
      <div id="btd-config" style="display:none">
        <div class="mm-rounds-row" id="btd-gamemode-row">
          <span>Game mode:</span>
          <div class="mm-rounds-btns" id="btd-gamemode-btns">
            <button class="mm-rounds-btn mm-rounds-selected" data-btd-gamemode="dealer" title="Players race a dealer card — anyone who doesn't beat the dealer suffers">Vs Dealer</button>
            <button class="mm-rounds-btn ghost" data-btd-gamemode="h2h" title="No dealer — players lay a card, highest wins, everyone below the top suffers">Head to Head</button>
          </div>
        </div>
        <div id="btd-gamemode-desc" style="font-size:12px;color:var(--muted);line-height:1.55;margin:-2px 0 8px;">
          <strong>Vs Dealer</strong> — every player lays a card against one dealer card; anyone who doesn't beat it takes the forfeit.
          <strong>Head to Head</strong> — no dealer; highest card laid is safe (ties at the top are all safe), everyone below takes the forfeit. Works for 2 or 3 players.
        </div>
        <div class="mm-rounds-row" id="btd-forfeitmode-row">
          <span>Forfeit mode:</span>
          <div class="mm-rounds-btns" id="btd-mode-btns">
            <button class="mm-rounds-btn mm-rounds-selected" data-btd-mode="draw" title="The forfeit stays hidden until someone loses, then it's drawn">Draw</button>
            <button class="mm-rounds-btn ghost" data-btd-mode="reveal" title="The round's forfeit is shown before you play your card">Reveal</button>
          </div>
        </div>
        <div id="btd-forfeitmode-desc" style="font-size:12px;color:var(--muted);line-height:1.55;margin:-2px 0 8px;">
          <strong>Draw</strong> — the forfeit is hidden until someone loses the round, then drawn from the deck.
          <strong>Reveal</strong> — the round's forfeit is shown up front, so you know the stakes before playing.
        </div>
        <div class="mm-rounds-row" style="flex-direction:column;align-items:stretch;gap:6px;">
          <span>Forfeits <span style="font-size:11px;color:var(--muted)">(agree these together before starting)</span>:</span>
          <div style="font-size:12px;color:var(--muted);line-height:1.55;">
            This box is <strong>pre-filled with the built-in forfeits</strong> — edit, add or remove lines as you both agree, or paste your own. <strong>One forfeit per line.</strong>
            Optionally start a line with <code>[1]</code>, <code>[2]</code> or <code>[3]</code> to set how hard it is to beat:
            <code>[1]</code> easy (dealer plays a low card), <code>[2]</code> medium, <code>[3]</code> hard (dealer plays a high card).
            Clear the box to fall back to the built-in list. Vibe forfeits are always mixed in.
          </div>
          <textarea id="btd-forfeits-input" rows="6"
            placeholder="[1] Take a sip of your drink&#10;[2] Truth or dare — opponent chooses&#10;[3] Loser gives a 2-minute massage"
            style="width:100%;box-sizing:border-box;resize:vertical;font-size:13px;line-height:1.5;padding:8px 10px;border-radius:8px;border:1px solid #2a3556;background:#0f1626;color:var(--ink);font-family:inherit;"></textarea>
          <div id="btd-forfeits-count" style="font-size:11px;color:var(--muted);text-align:right;"></div>
        </div>
        <div class="mm-rounds-row" style="margin-top:6px;">
          <span title="Adds ${MASTER_CARDS.length} shared forfeits that work in any game. For 2+ players — in a 3-player game, you pick who &quot;the other player&quot; is.">Master list:</span>
          <div class="mm-rounds-btns" id="btd-master-btns">
            <button class="mm-rounds-btn ghost" data-btd-master="on">On</button>
            <button class="mm-rounds-btn mm-rounds-selected" data-btd-master="off">Off</button>
          </div>
        </div>
        <div class="mm-rounds-row" id="btd-tier3-row" style="margin-top:4px;gap:8px;">
          <span title="Share of tier-3 (heaviest) master-list cards, picked at random. Tier-3 forfeits make the dealer play higher cards.">Tier 3 cards:</span>
          <input type="range" id="btd-tier3" min="0" max="100" step="5" style="flex:1;min-width:120px;accent-color:var(--accent);">
            <span id="btd-tier3-val" style="min-width:42px;white-space:nowrap;text-align:right;font-variant-numeric:tabular-nums;"></span>
        </div>
      </div>
      <div id="dice-config" style="display:none">
        <div class="mm-rounds-row">
          <span>Who suffers <span style="font-size:11px;color:var(--muted)">(3-player)</span>:</span>
          <div class="mm-rounds-btns" id="dice-rule-btns">
            <button class="mm-rounds-btn mm-rounds-selected" data-dice-rule="lowest" title="Each round only the lowest roller suffers (ties for lowest all suffer)">Lowest roller</button>
            <button class="mm-rounds-btn ghost" data-dice-rule="all_but_winner" title="Everyone except the highest roller suffers">All but winner</button>
          </div>
        </div>
        <div class="mm-rounds-row" style="margin-top:4px;">
          <span title="Strip + forfeit mode: losers take off one of 3 items of clothing per loss, then draw a forfeit card on every loss once naked. Dildo, cum-eating and multi-cum cards only go to the player not named Ed.">Kiwini:</span>
          <div class="mm-rounds-btns" id="dice-kiwini-btns">
            <button class="mm-rounds-btn ghost" data-dice-kiwini="on">On</button>
            <button class="mm-rounds-btn mm-rounds-selected" data-dice-kiwini="off">Off</button>
          </div>
        </div>
      </div>
      <div id="lc-config" style="display:none">
        <div style="font-size:12px;color:var(--muted);line-height:1.55;margin-bottom:10px;">
          Win Hi-Lo guesses to build vibe time — <strong>harder cards (middle values) pay more</strong>. <strong>Bank</strong> to stash it safe (ends your turn), then <strong>claim</strong> it to run the vibes or <strong>play on</strong>. Miss and your unbanked time is gone. Claiming buzzes <strong>both</strong> devices, draining each player's own banked time while you control one shared intensity slider. <strong>Finish before the buzzer</strong> or forfeit. Power-ups are dealt from the deck.
        </div>
        <div class="mm-rounds-row">
          <span>Deadline:</span>
          <div class="mm-rounds-btns" id="lc-timer-btns">
            <button class="mm-rounds-btn mm-rounds-selected" data-lc-timer="off" title="No clock — play until everyone presses Finish">No timer</button>
            <button class="mm-rounds-btn ghost" data-lc-timer="on" title="Shared countdown — whoever hasn't finished at 0:00 forfeits">Timer</button>
          </div>
        </div>
        <div id="lc-minutes-row" class="mm-rounds-row" style="margin-top:4px;display:none;">
          <span>Clock:</span>
          <div class="mm-rounds-btns" id="lc-minutes-btns">
            <button class="mm-rounds-btn ghost" data-lc-minutes="5">5m</button>
            <button class="mm-rounds-btn mm-rounds-selected" data-lc-minutes="10">10m</button>
            <button class="mm-rounds-btn ghost" data-lc-minutes="15">15m</button>
            <button class="mm-rounds-btn ghost" data-lc-minutes="20">20m</button>
            <button class="mm-rounds-btn ghost" data-lc-minutes="30">30m</button>
          </div>
        </div>
        <div class="mm-rounds-row" style="margin-top:4px;">
          <span>Deck size:</span>
          <div class="mm-rounds-btns" id="lc-deck-btns">
            <button class="mm-rounds-btn ghost" data-lc-deck="1">1</button>
            <button class="mm-rounds-btn mm-rounds-selected" data-lc-deck="2">2</button>
            <button class="mm-rounds-btn ghost" data-lc-deck="3">3</button>
          </div>
        </div>
        <div class="mm-rounds-row" style="margin-top:4px;">
          <span>Time scaling:</span>
          <div class="mm-rounds-btns" id="lc-reward-btns">
            <button class="mm-rounds-btn mm-rounds-selected" data-lc-reward="full" title="Hard (middle) cards pay 10s, easy cards 2s">Full (2–10s)</button>
            <button class="mm-rounds-btn ghost" data-lc-reward="half" title="Everything worth half — slower build, encourages banking">Half (1–5s)</button>
          </div>
        </div>
      </div>
      <div id="wi-config" style="display:none">
        <div class="mm-rounds-row">
          <span>Win condition:</span>
          <div class="mm-rounds-btns" id="wi-win-btns">
            <button class="mm-rounds-btn mm-rounds-selected" data-wi-win="normal">Normal</button>
            <button class="mm-rounds-btn ghost" data-wi-win="endurance">Endurance</button>
            <button class="mm-rounds-btn ghost" data-wi-win="timed">Timed</button>
          </div>
        </div>
        <div id="wi-limit-row" class="mm-rounds-row" style="margin-top:4px;display:none;">
          <span>Forfeit limit:</span>
          <div class="mm-rounds-btns" id="wi-limit-btns">
            <button class="mm-rounds-btn ghost" data-wi-limit="3">3</button>
            <button class="mm-rounds-btn mm-rounds-selected" data-wi-limit="5">5</button>
            <button class="mm-rounds-btn ghost" data-wi-limit="8">8</button>
            <button class="mm-rounds-btn ghost" data-wi-limit="10">10</button>
          </div>
        </div>
      </div>
      <div id="bs-config" style="display:none">
        <div class="mm-rounds-row">
          <span>Grid size:</span>
          <div class="mm-rounds-btns" id="bs-grid-btns">
            <button class="mm-rounds-btn mm-rounds-selected" data-bs-grid="standard">Standard (10×10)</button>
            <button class="mm-rounds-btn ghost" data-bs-grid="large">Large (14×14)</button>
          </div>
        </div>
        <div class="mm-rounds-row" style="margin-top:4px;">
          <span title="Misses and hits taken fill your bank; it pays out when one of your ships sinks">Bank rate:</span>
          <div class="mm-rounds-btns" id="bs-vibe-mult-btns">
            <button class="mm-rounds-btn ghost" data-bs-mult="0">Off</button>
            <button class="mm-rounds-btn mm-rounds-selected" data-bs-mult="1.5">Low</button>
            <button class="mm-rounds-btn ghost" data-bs-mult="2">Medium</button>
            <button class="mm-rounds-btn ghost" data-bs-mult="3">High</button>
          </div>
        </div>
        <div class="mm-rounds-row" style="margin-top:4px;">
          <span title="Salvo: one shot per ship you still have afloat; turn ends when they're used">Turns:</span>
          <div class="mm-rounds-btns" id="bs-turns-btns">
            <button class="mm-rounds-btn mm-rounds-selected" data-bs-turns="classic">Classic (hit = fire again)</button>
            <button class="mm-rounds-btn ghost" data-bs-turns="salvo">Salvo</button>
          </div>
        </div>
        <div class="mm-rounds-row" style="margin-top:4px;">
          <span title="Lay mines on open water. Hitting one sets off a random effect on the shooter">Mines:</span>
          <div class="mm-rounds-btns" id="bs-mines-btns">
            <button class="mm-rounds-btn mm-rounds-selected" data-bs-mines="off">Off</button>
            <button class="mm-rounds-btn ghost" data-bs-mines="on">On</button>
          </div>
        </div>
        <div class="mm-rounds-row" style="margin-top:4px;">
          <span title="One end-of-game forfeit is always showing — the loser pays it (rarely, the winner). Sinking a ship lets you keep it or swap it; the winning sink can't.">Forfeit Roulette:</span>
          <div class="mm-rounds-btns" id="bs-roulette-btns">
            <button class="mm-rounds-btn mm-rounds-selected" data-bs-roulette="off">Off</button>
            <button class="mm-rounds-btn ghost" data-bs-roulette="on">On</button>
          </div>
        </div>
      </div>
      <div id="memory-config" style="display:none">
        <div class="mm-rounds-row" id="mem-mode-row">
          <span>Mode:</span>
          <div class="mm-rounds-btns" id="mem-mode-btns">
            <button class="mm-rounds-btn mm-rounds-selected" data-mem-mode="versus" title="2-3 players take turns flipping cards, competing to find the win pair">Versus</button>
            <button class="mm-rounds-btn ghost" data-mem-mode="solo" title="Play alone — vibe charges you collect fire automatically without pausing play">Solo</button>
            <button class="mm-rounds-btn ghost" data-mem-mode="watched" title="Play alone while a second connected player watches and controls your vibe charges">Solo + Watcher</button>
          </div>
        </div>
        <div style="font-size:12px;color:var(--muted);line-height:1.55;margin:-2px 0 8px;" id="mem-mode-desc"></div>
        <div class="mm-rounds-row" id="mem-grid-row" style="margin-top:4px;">
          <span>Grid size:</span>
          <div class="mm-rounds-btns" id="mem-grid-btns">
            <button class="mm-rounds-btn ghost" data-mem-grid="4x4">4×4</button>
            <button class="mm-rounds-btn ghost" data-mem-grid="5x5">5×5</button>
            <button class="mm-rounds-btn mm-rounds-selected" data-mem-grid="6x6">6×6</button>
            <button class="mm-rounds-btn ghost" data-mem-grid="8x8">8×8</button>
          </div>
        </div>
        <div class="mm-rounds-row" style="flex-direction:column;align-items:stretch;gap:6px;margin-top:8px;">
          <span>Forfeits <span style="font-size:11px;color:var(--muted)">(one per line — each becomes a matching pair on the board)</span>:</span>
          <textarea id="mem-forfeits-input" rows="5"
            placeholder="Take a shot&#10;20 push-ups&#10;Truth or dare"
            style="width:100%;box-sizing:border-box;resize:vertical;font-size:13px;line-height:1.5;padding:8px 10px;border-radius:8px;border:1px solid #2a3556;background:#0f1626;color:var(--ink);font-family:inherit;"></textarea>
        </div>
        <div id="mem-vibe-durations-row" class="mm-rounds-row" style="flex-direction:column;align-items:stretch;gap:6px;margin-top:8px;">
          <span>Vibe durations in seconds <span style="font-size:11px;color:var(--muted)">(one per line — each becomes a matching pair. Leave empty for no vibe cards)</span>:</span>
          <textarea id="mem-vibe-durations-input" rows="4"
            placeholder="15&#10;30&#10;60"
            style="width:100%;box-sizing:border-box;resize:vertical;font-size:13px;line-height:1.5;padding:8px 10px;border-radius:8px;border:1px solid #2a3556;background:#0f1626;color:var(--ink);font-family:inherit;"></textarea>
        </div>
        <div id="mem-budget-msg" style="font-size:12px;margin-top:6px;"></div>
      </div>
      <div id="snl-config" style="display:none">
        <div class="mm-rounds-row" id="snl-mode-row">
          <span>Players:</span>
          <div class="mm-rounds-btns" id="snl-mode-btns">
            <button class="mm-rounds-btn mm-rounds-selected" data-snl-mode="versus">Versus (2–3P)</button>
            <button class="mm-rounds-btn ghost" data-snl-mode="solo">Solo</button>
            <button class="mm-rounds-btn ghost" data-snl-mode="watched">Watched</button>
          </div>
        </div>
        <div class="mm-rounds-row" id="snl-board-row" style="margin-top:4px;">
          <span>Board size:</span>
          <div class="mm-rounds-btns" id="snl-board-btns">
            <button class="mm-rounds-btn ghost" data-snl-board="short">Short (60)</button>
            <button class="mm-rounds-btn mm-rounds-selected" data-snl-board="standard">Standard (100)</button>
            <button class="mm-rounds-btn ghost" data-snl-board="long">Long (150)</button>
          </div>
        </div>
        <div class="mm-rounds-row" id="snl-density-row" style="margin-top:4px;">
          <span>Density:</span>
          <div class="mm-rounds-btns" id="snl-density-btns">
            <button class="mm-rounds-btn ghost" data-snl-density="tame">Tame</button>
            <button class="mm-rounds-btn mm-rounds-selected" data-snl-density="even">Even</button>
            <button class="mm-rounds-btn ghost" data-snl-density="brutal">Brutal</button>
          </div>
        </div>
        <div class="mm-rounds-row" id="snl-stake-row" style="margin-top:4px;">
          <span>Stakes:</span>
          <div class="mm-rounds-btns" id="snl-stake-btns">
            <button class="mm-rounds-btn ghost" data-snl-stake="vibe">Vibe only</button>
            <button class="mm-rounds-btn ghost" data-snl-stake="forfeits">Forfeits only</button>
            <button class="mm-rounds-btn mm-rounds-selected" data-snl-stake="mixed">Mixed</button>
          </div>
        </div>
        <div class="mm-rounds-row" id="snl-win-row" style="margin-top:4px;">
          <span>Win condition:</span>
          <div class="mm-rounds-btns" id="snl-win-btns">
            <button class="mm-rounds-btn mm-rounds-selected" data-snl-win="race">Race</button>
            <button class="mm-rounds-btn ghost" data-snl-win="endurance" title="Race to the summit, but each player has an 'I came' button — if everyone comes first, the game ends and you all take a joint forfeit">Endurance</button>
          </div>
        </div>
        <div id="snl-finalrule-row" class="mm-rounds-row" style="margin-top:4px;">
          <span>Final tile:</span>
          <div class="mm-rounds-btns" id="snl-finalrule-btns">
            <button class="mm-rounds-btn mm-rounds-selected" data-snl-final="exact" title="Land exactly on the last tile to win — overshoot bounces you back">Exact</button>
            <button class="mm-rounds-btn ghost" data-snl-final="pass" title="Reaching or passing the last tile wins">Pass</button>
          </div>
        </div>
        <div class="mm-rounds-row" id="snl-powerups-row" style="margin-top:4px;">
          <span>Powerups:</span>
          <div class="mm-rounds-btns" id="snl-powerups-btns">
            <button class="mm-rounds-btn mm-rounds-selected" data-snl-powerups="on">On</button>
            <button class="mm-rounds-btn ghost" data-snl-powerups="off">Off</button>
          </div>
        </div>
        <div class="mm-rounds-row" style="margin-top:4px;" id="snl-fork-row">
          <span>Fork tiles:</span>
          <div class="mm-rounds-btns" id="snl-fork-btns">
            <button class="mm-rounds-btn ghost" data-snl-fork="on">On</button>
            <button class="mm-rounds-btn mm-rounds-selected" data-snl-fork="off">Off</button>
          </div>
        </div>
        <div class="mm-rounds-row" style="flex-direction:column;align-items:stretch;gap:6px;margin-top:8px;">
          <span>Custom forfeits <span style="font-size:11px;color:var(--muted)">(one per line — mixed in with the built-in vibe/edge/task/surrender cards; prefix with [1], [2], or [3] to set severity tier, default tier 1)</span>:</span>
          <textarea id="snl-forfeits-input" rows="5"
            placeholder="[1] 10 push-ups&#10;[2] Wear the vibe for 1 minute&#10;[3] Edge 3 times"
            style="width:100%;box-sizing:border-box;resize:vertical;font-size:13px;line-height:1.5;padding:8px 10px;border-radius:8px;border:1px solid #2a3556;background:#0f1626;color:var(--ink);font-family:inherit;"></textarea>
        </div>
        <div class="mm-rounds-row" style="margin-top:4px;">
          <span title="Adds ${MASTER_CARDS.length} shared forfeits that work in any game. For 2+ players — in a 3-player game, you pick who &quot;the other player&quot; is.">Master list:</span>
          <div class="mm-rounds-btns" id="snl-ailist-btns">
            <button class="mm-rounds-btn ghost" data-snl-ailist="on">On</button>
            <button class="mm-rounds-btn mm-rounds-selected" data-snl-ailist="off">Off</button>
          </div>
        </div>
        <div class="mm-rounds-row" style="margin-top:4px;">
          <span title="Adds ${VIPERS_CARDS.length} forfeits tied to the board — vipers, vines, rolls and turns.">Vipers &amp; Vines list:</span>
          <div class="mm-rounds-btns" id="snl-vipers-btns">
            <button class="mm-rounds-btn ghost" data-snl-vipers="on">On</button>
            <button class="mm-rounds-btn mm-rounds-selected" data-snl-vipers="off">Off</button>
          </div>
        </div>
        <div class="mm-rounds-row" id="snl-tier3-row" style="margin-top:4px;gap:8px;">
          <span title="Share of tier-3 (heaviest) cards taken from the lists above, picked at random. Your custom lines are always kept.">Tier 3 cards:</span>
          <input type="range" id="snl-tier3" min="0" max="100" step="5" style="flex:1;min-width:120px;accent-color:var(--accent);">
            <span id="snl-tier3-val" style="min-width:42px;white-space:nowrap;text-align:right;font-variant-numeric:tabular-nums;"></span>
        </div>
        <div id="snl-ambient-row" class="mm-rounds-row" style="margin-top:4px;display:none;">
          <span>Ambient vibe:</span>
          <div class="mm-rounds-btns" id="snl-ambient-btns">
            <button class="mm-rounds-btn ghost" data-snl-ambient="on">On</button>
            <button class="mm-rounds-btn mm-rounds-selected" data-snl-ambient="off">Off</button>
          </div>
        </div>
        <div id="snl-tapout-row" class="mm-rounds-row" style="margin-top:4px;display:none;">
          <span>Tap-out:</span>
          <div class="mm-rounds-btns" id="snl-tapout-btns">
            <button class="mm-rounds-btn ghost" data-snl-tapout="on">On</button>
            <button class="mm-rounds-btn mm-rounds-selected" data-snl-tapout="off">Off</button>
          </div>
        </div>
      </div>
      <div id="forfeit-row" class="mm-rounds-row" style="margin-top:16px;">
        <span>Forfeit vibe:</span>
        <div class="mm-rounds-btns" id="forfeit-btns">
          <button class="mm-rounds-btn ghost" data-forfeit="15">15s</button>
          <button class="mm-rounds-btn mm-rounds-selected" data-forfeit="30">30s</button>
          <button class="mm-rounds-btn ghost" data-forfeit="60">60s</button>
          <button class="mm-rounds-btn ghost" data-forfeit="120">2min</button>
          <button class="mm-rounds-btn ghost" data-forfeit="300">5min</button>
          <button class="mm-rounds-btn ghost" data-forfeit="600">10min</button>
        </div>
      </div>
      <div id="edge-mode-row" class="mm-rounds-row" style="margin-top:16px;">
        <span>Edge mode:</span>
        <div class="mm-rounds-btns" id="edge-btns">
          <button class="mm-rounds-btn mm-rounds-selected" data-edge="off">Off</button>
          <button class="mm-rounds-btn ghost" data-edge="on">On</button>
        </div>
      </div>
      <div id="edge-lives-row" class="mm-rounds-row" style="display:none;margin-top:8px;">
        <span>Lives (E key):</span>
        <div class="mm-rounds-btns" id="edge-lives-btns">
          <button class="mm-rounds-btn ghost" data-lives="1">1</button>
          <button class="mm-rounds-btn ghost" data-lives="2">2</button>
          <button class="mm-rounds-btn mm-rounds-selected" data-lives="3">3</button>
          <button class="mm-rounds-btn ghost" data-lives="5">5</button>
          <button class="mm-rounds-btn ghost" data-lives="10">10</button>
        </div>
      </div>
      <div class="actions">
        <button class="ghost" id="copy">Copy link</button>
        <button class="ghost" id="leave">Leave</button>
        <button id="start" disabled>Start</button>
      </div>
      <div class="vibe-row" style="margin-top:16px;display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
        <button id="btn-vibe-bt">Connect via Bluetooth</button>
        <button class="ghost" id="btn-vibe-intiface">Connect via Intiface</button>
        <span id="vibe-hint" style="font-size:12px;color:#888;">Bluetooth: Chrome/Edge only &nbsp;·&nbsp; Intiface: requires Intiface Central running locally</span>
      </div>
      <div style="margin-top:8px;">
        <button class="ghost" id="btn-test-vibe" style="font-size:13px;padding:8px 14px;" title="Pattern, speed and intensity for every device, with a live graph and Sync">🎛 Vibe Control</button>
      </div>
      <div id="vibe-mode-bar-slot" style="margin-top:8px;"></div>
      <div id="err" style="margin-top:8px;"></div>
    </div>
  `;

  const startBtn = root.querySelector('#start');
  const errEl = root.querySelector('#err');
  const gameList = root.querySelector('#game-list');
  const randomPickerGrid = root.querySelector('#random-picker-grid');
  const randomizeBtn = root.querySelector('#randomize-btn');
  const randomPickerForceGrid = root.querySelector('#random-picker-force-grid');
  const randomFilter1pBtn = root.querySelector('#random-filter-1p');
  const randomFilter2pBtn = root.querySelector('#random-filter-2p');
  const unoConfig = root.querySelector('#uno-config');
  const wcConfig = root.querySelector('#wc-config');
  const wcPlannerBtns = root.querySelector('#wc-planner-btns');
  const unoRoundsBtns = root.querySelector('#uno-rounds-btns');
  const unoPacksBtns = root.querySelector('#uno-packs-btns');
  const mmConfig = root.querySelector('#mm-config');
  const hiloConfig = root.querySelector('#hilo-config');
  const stlConfig = root.querySelector('#stl-config');
  const soConfig = root.querySelector('#so-config');
  const soDiffBtns = root.querySelector('#so-diff-btns');
  const cqConfig = root.querySelector('#cq-config');
  const cqBotBtns = root.querySelector('#cq-bot-btns');
  const cqRoundsBtns = root.querySelector('#cq-rounds-btns');
  const cqReckoningBtns = root.querySelector('#cq-reckoning-btns');
  const cqLocationsBtns = root.querySelector('#cq-locations-btns');
  const cqTrapCountBtns = root.querySelector('#cq-trap-count-btns');
  const cqReckoningForfeitInput = root.querySelector('#cq-reckoning-forfeit-input');
  const cqReckoningNote = root.querySelector('#cq-reckoning-note');
  const cqGameForfeitInput = root.querySelector('#cq-game-forfeit-input');
  const cqRoundsRow = root.querySelector('#cq-rounds-row');
  const cqBotRow = root.querySelector('#cq-bot-row');
  const cqRoundsBotDesc = root.querySelector('#cq-rounds-bot-desc');
  const cqReckoningRow = root.querySelector('#cq-reckoning-row');
  const cqReckoningDesc = root.querySelector('#cq-reckoning-desc');
  const cqLocationsRow = root.querySelector('#cq-locations-row');
  const cqTrapCountRow = root.querySelector('#cq-trap-count-row');
  const cqTrapCountDesc = root.querySelector('#cq-trap-count-desc');
  const roundsBtns = root.querySelector('#rounds-btns');
  const modeBtns = root.querySelector('#mode-btns');
  const mmVariantBtns = root.querySelector('#mm-variant-btns');
  const mmH2hLimitRow = root.querySelector('#mm-h2h-limit-row');
  const mmH2hLimitBtns = root.querySelector('#mm-h2h-limit-btns');
  const forfeitRow = root.querySelector('#forfeit-row');
  const edgeModeRow = root.querySelector('#edge-mode-row');
  const forfeitBtns = root.querySelector('#forfeit-btns');
  const edgeBtns = root.querySelector('#edge-btns');
  const edgeLivesBtns = root.querySelector('#edge-lives-btns');
  const edgeLivesRow = root.querySelector('#edge-lives-row');
  const hiloModeBtns = root.querySelector('#hilo-mode-btns');
  const hiloCyclesBtns = root.querySelector('#hilo-cycles-btns');
  const hiloCyclesRow = root.querySelector('#hilo-cycles-row');
  const hiloDeckBtns = root.querySelector('#hilo-deck-btns');
  const hiloRampBtns = root.querySelector('#hilo-ramp-btns');
  const hiloLivesBtns = root.querySelector('#hilo-lives-btns');
  const wiConfig = root.querySelector('#wi-config');
  const wiWinBtns = root.querySelector('#wi-win-btns');
  const wiLimitRow = root.querySelector('#wi-limit-row');
  const wiLimitBtns = root.querySelector('#wi-limit-btns');
  const btdConfig = root.querySelector('#btd-config');
  const btdModeBtns = root.querySelector('#btd-mode-btns');
  const btdGamemodeBtns = root.querySelector('#btd-gamemode-btns');
  const btdGamemodeRow = root.querySelector('#btd-gamemode-row');
  const btdGamemodeDesc = root.querySelector('#btd-gamemode-desc');
  const btdForfeitmodeRow = root.querySelector('#btd-forfeitmode-row');
  const btdForfeitmodeDesc = root.querySelector('#btd-forfeitmode-desc');
  const btdForfeitsInput = root.querySelector('#btd-forfeits-input');
  const btdForfeitsCount = root.querySelector('#btd-forfeits-count');
  const lcConfig = root.querySelector('#lc-config');
  const lcTimerBtns = root.querySelector('#lc-timer-btns');
  const lcMinutesRow = root.querySelector('#lc-minutes-row');
  const lcMinutesBtns = root.querySelector('#lc-minutes-btns');
  const lcDeckBtns = root.querySelector('#lc-deck-btns');
  const lcRewardBtns = root.querySelector('#lc-reward-btns');
  const diceConfig = root.querySelector('#dice-config');
  const diceRuleBtns = root.querySelector('#dice-rule-btns');
  const diceKiwiniBtns = root.querySelector('#dice-kiwini-btns');
  const bsConfig = root.querySelector('#bs-config');
  const bsGridBtns = root.querySelector('#bs-grid-btns');
  const bsVibeBtns = root.querySelector('#bs-vibe-mult-btns');
  const bsTurnsBtns = root.querySelector('#bs-turns-btns');
  const bsMinesBtns = root.querySelector('#bs-mines-btns');
  const bsRouletteBtns = root.querySelector('#bs-roulette-btns');
  const snlConfig = root.querySelector('#snl-config');
  const snlModeRow = root.querySelector('#snl-mode-row');
  const snlModeBtns = root.querySelector('#snl-mode-btns');
  const snlBoardRow = root.querySelector('#snl-board-row');
  const snlBoardBtns = root.querySelector('#snl-board-btns');
  const snlDensityRow = root.querySelector('#snl-density-row');
  const snlDensityBtns = root.querySelector('#snl-density-btns');
  const snlStakeRow = root.querySelector('#snl-stake-row');
  const snlStakeBtns = root.querySelector('#snl-stake-btns');
  const snlWinRow = root.querySelector('#snl-win-row');
  const snlWinBtns = root.querySelector('#snl-win-btns');
  const snlFinalRuleRow = root.querySelector('#snl-finalrule-row');
  const snlFinalRuleBtns = root.querySelector('#snl-finalrule-btns');
  const snlPowerupsRow = root.querySelector('#snl-powerups-row');
  const snlPowerupsBtns = root.querySelector('#snl-powerups-btns');
  const snlForkRow = root.querySelector('#snl-fork-row');
  const snlForkBtns = root.querySelector('#snl-fork-btns');
  const snlForfeitsInput = root.querySelector('#snl-forfeits-input');
  const snlAmbientRow = root.querySelector('#snl-ambient-row');
  const snlAmbientBtns = root.querySelector('#snl-ambient-btns');
  const snlTapOutRow = root.querySelector('#snl-tapout-row');
  const snlTapOutBtns = root.querySelector('#snl-tapout-btns');
  const snlAiListBtns = root.querySelector('#snl-ailist-btns');
  const snlVipersBtns = root.querySelector('#snl-vipers-btns');
  const snlTier3Row = root.querySelector('#snl-tier3-row');
  const snlTier3Input = root.querySelector('#snl-tier3');
  const snlTier3Val = root.querySelector('#snl-tier3-val');
  const btdMasterBtns = root.querySelector('#btd-master-btns');
  const btdTier3Row = root.querySelector('#btd-tier3-row');
  const btdTier3Input = root.querySelector('#btd-tier3');
  const btdTier3Val = root.querySelector('#btd-tier3-val');
  // The lists can only reach their natural tier-3 share; above that the slider says so.
  const snlTier3Max = () => maxTier3Pct([...(selectedSnlAiList ? MASTER_CARDS : []), ...(selectedSnlVipersList ? VIPERS_CARDS : [])]);
  const tier3Label = (pct, max) => (pct > max ? `${pct}% (max ${max}%)` : `${pct}%`);
  const memConfig = root.querySelector('#memory-config');
  const memModeRow = root.querySelector('#mem-mode-row');
  const memModeBtns = root.querySelector('#mem-mode-btns');
  const memModeDesc = root.querySelector('#mem-mode-desc');
  const memGridRow = root.querySelector('#mem-grid-row');
  const memGridBtns = root.querySelector('#mem-grid-btns');
  const memForfeitsInput = root.querySelector('#mem-forfeits-input');
  const memVibeDurationsRow = root.querySelector('#mem-vibe-durations-row');
  const memVibeDurationsInput = root.querySelector('#mem-vibe-durations-input');
  const memBudgetMsg = root.querySelector('#mem-budget-msg');

  const MEM_MODE_DESC = {
    versus: 'Everyone takes turns. Mismatches bank forfeits/vibe to your own pile — any other player can trigger your vibe charges at any time.',
    solo: 'Just you. Vibe charges you collect fire automatically as soon as you bank them, at a comfortable default intensity — play keeps going, pause it any time from the vibe bar.',
    watched: 'You play alone, but a second connected player sees the board and manually controls your vibe charges — pattern, intensity, and timing are up to them.',
  };

  function updateMemBudget() {
    const vibeDurations = selectedMemVibeDurations;
    selectedMemFits = memFitsGrid({ forfeitLines: selectedMemForfeitLines, vibeDurations, gridSize: selectedMemGridSize });
    const budget = memPairBudget(selectedMemGridSize);
    const needed = selectedMemForfeitLines.length + vibeDurations.length + 1;
    memBudgetMsg.textContent = selectedMemFits
      ? `${needed} of ${budget} pairs used.`
      : `Too many cards for this grid — ${needed} pairs needed but only ${budget} fit. Trim a list or pick a bigger grid.`;
    memBudgetMsg.style.color = selectedMemFits ? 'var(--muted)' : '#e05252';
  }

  function paintOptions() {
    if (randomizeBtn) randomizeBtn.disabled = state.role !== 'host';
    if (randomFilter1pBtn) randomFilter1pBtn.disabled = state.role !== 'host';
    if (randomFilter2pBtn) randomFilter2pBtn.disabled = state.role !== 'host';
    if (randomPickerGrid) {
      randomPickerGrid.querySelectorAll('[data-random-game]').forEach(b => {
        b.disabled = state.role !== 'host';
      });
    }
    if (randomPickerForceGrid) {
      randomPickerForceGrid.querySelectorAll('[data-force-random-game]').forEach(b => {
        b.disabled = state.role !== 'host';
      });
    }
    const isRandomLocked = randomDrawGame !== null && randomDrawGame === selectedGame;
    btdConfig.style.display = selectedGame === 'beatdealer' ? 'block' : 'none';
    btdModeBtns.querySelectorAll('[data-btd-mode]').forEach(b => {
      const sel = b.dataset.btdMode === selectedBtdMode;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
      b.disabled = state.role !== 'host';
    });
    btdGamemodeBtns.querySelectorAll('[data-btd-gamemode]').forEach(b => {
      const sel = b.dataset.btdGamemode === selectedBtdGameMode;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
      b.disabled = state.role !== 'host';
    });
    btdForfeitsInput.disabled = state.role !== 'host';
    btdMasterBtns.querySelectorAll('[data-btd-master]').forEach(b => {
      const sel = (b.dataset.btdMaster === 'on') === selectedBtdMasterList;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
      b.disabled = state.role !== 'host';
    });
    btdTier3Row.style.display = selectedBtdMasterList ? 'flex' : 'none';
    if (document.activeElement !== btdTier3Input) btdTier3Input.value = String(selectedBtdTier3Pct);
    btdTier3Input.disabled = state.role !== 'host';
    btdTier3Val.textContent = tier3Label(selectedBtdTier3Pct, maxTier3Pct(MASTER_CARDS));
    // Don't clobber the host's caret while they're typing.
    if (document.activeElement !== btdForfeitsInput) {
      btdForfeitsInput.value = selectedBtdForfeits.join('\n');
    }
    btdForfeitsCount.textContent = selectedBtdForfeits.length
      ? `${selectedBtdForfeits.length} forfeit${selectedBtdForfeits.length === 1 ? '' : 's'} in the deck`
      : 'Empty — using built-in forfeits';
    const btdLocked = selectedGame === 'beatdealer' && isRandomLocked;
    btdGamemodeRow.style.display = btdLocked ? 'none' : '';
    btdGamemodeDesc.style.display = btdLocked ? 'none' : '';
    btdForfeitmodeRow.style.display = btdLocked ? 'none' : '';
    btdForfeitmodeDesc.style.display = btdLocked ? 'none' : '';
    root.querySelectorAll('.game-tile-selectable').forEach(t =>
      t.classList.toggle('selected', t.dataset.game === selectedGame)
    );
    mmConfig.style.display = (selectedGame === 'mastermind' && !isRandomLocked) ? 'block' : 'none';
    diceConfig.style.display = (selectedGame === 'dice' && !isRandomLocked) ? 'block' : 'none';
    bsConfig.style.display = (selectedGame === 'battleships' && !isRandomLocked) ? 'block' : 'none';
    bsGridBtns.querySelectorAll('[data-bs-grid]').forEach(b => {
      const sel = b.dataset.bsGrid === selectedBsGridSize;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
      b.disabled = state.role !== 'host';
    });
    bsVibeBtns.querySelectorAll('[data-bs-mult]').forEach(b => {
      const sel = parseFloat(b.dataset.bsMult) === selectedBsVibeMultiplier;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
      b.disabled = state.role !== 'host';
    });
    bsTurnsBtns.querySelectorAll('[data-bs-turns]').forEach(b => {
      const sel = b.dataset.bsTurns === selectedBsTurns;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
      b.disabled = state.role !== 'host';
    });
    bsMinesBtns.querySelectorAll('[data-bs-mines]').forEach(b => {
      const sel = (b.dataset.bsMines === 'on') === selectedBsMines;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
      b.disabled = state.role !== 'host';
    });
    bsRouletteBtns.querySelectorAll('[data-bs-roulette]').forEach(b => {
      const sel = (b.dataset.bsRoulette === 'on') === selectedBsRoulette;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
      b.disabled = state.role !== 'host';
    });
    diceRuleBtns.querySelectorAll('[data-dice-rule]').forEach(b => {
      const sel = b.dataset.diceRule === selectedDiceVibeRule;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
    });
    diceKiwiniBtns.querySelectorAll('[data-dice-kiwini]').forEach(b => {
      const sel = (b.dataset.diceKiwini === 'on') === selectedDiceKiwini;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
      b.disabled = state.role !== 'host';
    });
    lcConfig.style.display = (selectedGame === 'lastcall' && !isRandomLocked) ? 'block' : 'none';
    lcMinutesRow.style.display = selectedLcTimer ? 'flex' : 'none';
    lcTimerBtns.querySelectorAll('[data-lc-timer]').forEach(b => {
      const sel = (b.dataset.lcTimer === 'on') === selectedLcTimer;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
    });
    lcMinutesBtns.querySelectorAll('[data-lc-minutes]').forEach(b => {
      const sel = parseInt(b.dataset.lcMinutes, 10) === selectedLcMinutes;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
    });
    lcDeckBtns.querySelectorAll('[data-lc-deck]').forEach(b => {
      const sel = parseInt(b.dataset.lcDeck, 10) === selectedLcDeckSize;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
    });
    lcRewardBtns.querySelectorAll('[data-lc-reward]').forEach(b => {
      const sel = b.dataset.lcReward === selectedLcReward;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
    });
    hiloConfig.style.display = (selectedGame === 'hilo' && !isRandomLocked) ? 'block' : 'none';
    stlConfig.style.display = selectedGame === 'splitloot' ? 'block' : 'none';
    soConfig.style.display = (selectedGame === 'standoff' && !isRandomLocked) ? 'block' : 'none';
    soDiffBtns.querySelectorAll('[data-so-diff]').forEach(b => {
      const sel = b.dataset.soDiff === selectedSoDifficulty;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
      b.disabled = state.role !== 'host';
    });
    cqConfig.style.display = selectedGame === 'conquest' ? 'block' : 'none';
    const cqLocked = selectedGame === 'conquest' && isRandomLocked;
    cqRoundsRow.style.display = cqLocked ? 'none' : '';
    cqBotRow.style.display = cqLocked ? 'none' : '';
    cqRoundsBotDesc.style.display = cqLocked ? 'none' : '';
    cqReckoningRow.style.display = cqLocked ? 'none' : '';
    cqReckoningDesc.style.display = cqLocked ? 'none' : '';
    cqLocationsRow.style.display = cqLocked ? 'none' : '';
    cqTrapCountRow.style.display = cqLocked ? 'none' : '';
    cqTrapCountDesc.style.display = cqLocked ? 'none' : '';
    cqBotBtns.querySelectorAll('[data-cq-bot]').forEach(b => {
      const sel = (b.dataset.cqBot === 'on') === selectedCqBotEnabled;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
      b.disabled = state.role !== 'host';
    });
    cqRoundsBtns.querySelectorAll('[data-cq-rounds]').forEach(b => {
      const sel = parseInt(b.dataset.cqRounds, 10) === selectedCqRounds;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
      b.disabled = state.role !== 'host';
    });
    cqReckoningBtns.querySelectorAll('[data-cq-reckoning]').forEach(b => {
      const sel = b.dataset.cqReckoning === selectedCqReckoning;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
      b.disabled = state.role !== 'host';
    });
    cqLocationsBtns.querySelectorAll('[data-cq-loc]').forEach(b => {
      const sel = !selectedCqDisabledLocations.includes(b.dataset.cqLoc);
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
      b.disabled = state.role !== 'host';
    });
    cqTrapCountBtns.querySelectorAll('[data-cq-trap-count]').forEach(b => {
      const sel = b.dataset.cqTrapCount === String(selectedCqTrapCount);
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
      b.disabled = state.role !== 'host';
    });
    cqReckoningForfeitInput.disabled = state.role !== 'host';
    if (document.activeElement !== cqReckoningForfeitInput) {
      cqReckoningForfeitInput.value = selectedCqReckoningForfeitText;
    }
    cqReckoningNote.textContent = selectedCqReckoningForfeitText
      ? ''
      : 'No forfeit set — Reckoning will not appear on the map, regardless of the setting above.';
    cqGameForfeitInput.disabled = state.role !== 'host';
    if (document.activeElement !== cqGameForfeitInput) {
      cqGameForfeitInput.value = selectedCqGameForfeitText;
    }
    wiConfig.style.display = selectedGame === 'wizardisland' ? 'block' : 'none';
    wiWinBtns.querySelectorAll('[data-wi-win]').forEach(b => {
      const sel = b.dataset.wiWin === selectedWiWinCondition;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
    });
    wiLimitRow.style.display = selectedWiWinCondition === 'endurance' ? 'flex' : 'none';
    wiLimitBtns.querySelectorAll('[data-wi-limit]').forEach(b => {
      const sel = parseInt(b.dataset.wiLimit, 10) === selectedWiSpellLimit;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
    });
    stlConfig.querySelectorAll('[data-stl-diff]').forEach(b => {
      const sel = b.dataset.stlDiff === selectedStlDifficulty;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
    });
    stlConfig.querySelectorAll('[data-stl-card]').forEach(b => {
      const sel = selectedStlForfeitCards.includes(b.dataset.stlCard);
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
    });
    hiloCyclesRow.style.display = selectedHiloMode === 'fixed' ? 'flex' : 'none';
    {
      const classic = !!state.guest2Name || !state.guestName;
      root.querySelector('#hilo-classic-rows').style.display = classic ? '' : 'none';
      root.querySelector('#hilo-v2-rows').style.display = classic ? 'none' : '';
      root.querySelectorAll('[data-hilo-loaded]').forEach(b => {
        const sel = (b.dataset.hiloLoaded === 'on') === selectedHiloLoadedPots;
        b.classList.toggle('mm-rounds-selected', sel);
        b.classList.toggle('ghost', !sel);
      });
      root.querySelectorAll('[data-hilo-lastorders]').forEach(b => {
        const sel = (b.dataset.hiloLastorders === 'on') === selectedHiloLastOrders;
        b.classList.toggle('mm-rounds-selected', sel);
        b.classList.toggle('ghost', !sel);
      });
      root.querySelectorAll('[data-hilo-decks]').forEach(b => {
        const sel = parseInt(b.dataset.hiloDecks, 10) === selectedHiloDecks;
        b.classList.toggle('mm-rounds-selected', sel);
        b.classList.toggle('ghost', !sel);
      });
      root.querySelectorAll('[data-hilo-bluff]').forEach(b => {
        const sel = (b.dataset.hiloBluff === 'on') === selectedHiloBluff;
        b.classList.toggle('mm-rounds-selected', sel);
        b.classList.toggle('ghost', !sel);
      });
      const inp = root.querySelector('#hilo-forfeits-input');
      inp.disabled = state.role !== 'host';
      if (document.activeElement !== inp) inp.value = selectedHiloForfeitLines.join('\n');
    }
    hiloModeBtns.querySelectorAll('[data-hilo-mode]').forEach(b => {
      const sel = b.dataset.hiloMode === selectedHiloMode;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
    });
    hiloCyclesBtns.querySelectorAll('[data-hilo-cycles]').forEach(b => {
      const sel = parseInt(b.dataset.hiloCycles, 10) === selectedHiloCycles;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
    });
    hiloDeckBtns.querySelectorAll('[data-hilo-deck]').forEach(b => {
      const sel = parseInt(b.dataset.hiloDeck, 10) === selectedHiloDeckSize;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
    });
    hiloRampBtns.querySelectorAll('[data-hilo-ramp]').forEach(b => {
      const sel = parseInt(b.dataset.hiloRamp, 10) === selectedHiloVibeRamp;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
    });
    hiloLivesBtns.querySelectorAll('[data-hilo-lives]').forEach(b => {
      const sel = parseInt(b.dataset.hiloLives, 10) === selectedHiloLives;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
    });
    root.querySelectorAll('[data-hilo-vibe-target]').forEach(b => {
      const sel = b.dataset.hiloVibeTarget === selectedHiloVibeTarget;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
    });
    roundsBtns.querySelectorAll('[data-rounds]').forEach(b => {
      const sel = parseInt(b.dataset.rounds, 10) === selectedRounds;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
    });
    modeBtns.querySelectorAll('[data-mode]').forEach(b => {
      const sel = b.dataset.mode === selectedMode;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
    });
    mmVariantBtns.querySelectorAll('[data-mmvariant]').forEach(b => {
      const sel = b.dataset.mmvariant === selectedMmVariant;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
    });
    mmH2hLimitRow.style.display = selectedMmVariant === 'h2h' ? '' : 'none';
    mmH2hLimitBtns.querySelectorAll('[data-h2h-limit]').forEach(b => {
      const sel = (b.dataset.h2hLimit === 'unlimited') === selectedMmContinueUntilSolved;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
    });
    const isHilo = selectedGame === 'hilo';
    const isStl = selectedGame === 'splitloot';
    const isWi = selectedGame === 'wizardisland';
    const isBtd = selectedGame === 'beatdealer';
    const isSo = selectedGame === 'standoff';
    const isLc = selectedGame === 'lastcall';
    const isBs = selectedGame === 'battleships';
    const isMemory = selectedGame === 'memory';
    const isUno = selectedGame === 'uno';
    const isSnl = selectedGame === 'snakes';
    const isCq = selectedGame === 'conquest';
    snlConfig.style.display = isSnl ? 'block' : 'none';
    if (isSnl) {
      const snlLocked = isRandomLocked;
      snlModeRow.style.display = snlLocked ? 'none' : '';
      snlBoardRow.style.display = snlLocked ? 'none' : '';
      snlDensityRow.style.display = snlLocked ? 'none' : '';
      snlStakeRow.style.display = snlLocked ? 'none' : '';
      snlWinRow.style.display = snlLocked ? 'none' : '';
      snlPowerupsRow.style.display = snlLocked ? 'none' : '';
      snlModeBtns.querySelectorAll('[data-snl-mode]').forEach(b => {
        const sel = b.dataset.snlMode === selectedSnlMode;
        b.classList.toggle('mm-rounds-selected', sel);
        b.classList.toggle('ghost', !sel);
        b.disabled = state.role !== 'host';
      });
      snlBoardBtns.querySelectorAll('[data-snl-board]').forEach(b => {
        const sel = b.dataset.snlBoard === selectedSnlBoardSize;
        b.classList.toggle('mm-rounds-selected', sel);
        b.classList.toggle('ghost', !sel);
        b.disabled = state.role !== 'host';
      });
      snlDensityBtns.querySelectorAll('[data-snl-density]').forEach(b => {
        const sel = b.dataset.snlDensity === selectedSnlDensity;
        b.classList.toggle('mm-rounds-selected', sel);
        b.classList.toggle('ghost', !sel);
        b.disabled = state.role !== 'host';
      });
      snlStakeBtns.querySelectorAll('[data-snl-stake]').forEach(b => {
        const sel = b.dataset.snlStake === selectedSnlStakeMix;
        b.classList.toggle('mm-rounds-selected', sel);
        b.classList.toggle('ghost', !sel);
        b.disabled = state.role !== 'host';
      });
      snlWinBtns.querySelectorAll('[data-snl-win]').forEach(b => {
        const sel = b.dataset.snlWin === selectedSnlWinCondition;
        b.classList.toggle('mm-rounds-selected', sel);
        b.classList.toggle('ghost', !sel);
        b.disabled = state.role !== 'host';
      });
      // Race and Endurance both finish at the summit, so the rule applies (and shows) for both.
      snlFinalRuleRow.style.display = !snlLocked ? 'flex' : 'none';
      snlFinalRuleBtns.querySelectorAll('[data-snl-final]').forEach(b => {
        const sel = b.dataset.snlFinal === selectedSnlFinalRule;
        b.classList.toggle('mm-rounds-selected', sel);
        b.classList.toggle('ghost', !sel);
        b.disabled = state.role !== 'host';
      });
      snlPowerupsBtns.querySelectorAll('[data-snl-powerups]').forEach(b => {
        const sel = (b.dataset.snlPowerups === 'on') === selectedSnlPowerups;
        b.classList.toggle('mm-rounds-selected', sel);
        b.classList.toggle('ghost', !sel);
        b.disabled = state.role !== 'host';
      });
      const vsMode = selectedSnlMode === 'versus';
      snlForkRow.style.display = (vsMode && !snlLocked) ? 'flex' : 'none';
      snlForkBtns.querySelectorAll('[data-snl-fork]').forEach(b => {
        const sel = (b.dataset.snlFork === 'on') === selectedSnlCoopBetray;
        b.classList.toggle('mm-rounds-selected', sel);
        b.classList.toggle('ghost', !sel);
        b.disabled = state.role !== 'host';
      });
      snlForfeitsInput.disabled = state.role !== 'host';
      if (document.activeElement !== snlForfeitsInput) {
        snlForfeitsInput.value = selectedSnlForfeitLines.join('\n');
      }
      const soloWatched = selectedSnlMode === 'solo' || selectedSnlMode === 'watched';
      snlAmbientRow.style.display = (soloWatched && !snlLocked) ? 'flex' : 'none';
      snlAmbientBtns.querySelectorAll('[data-snl-ambient]').forEach(b => {
        const sel = (b.dataset.snlAmbient === 'on') === selectedSnlAmbient;
        b.classList.toggle('mm-rounds-selected', sel);
        b.classList.toggle('ghost', !sel);
        b.disabled = state.role !== 'host';
      });
      snlTapOutRow.style.display = (soloWatched && !snlLocked) ? 'flex' : 'none';
      snlAiListBtns.querySelectorAll('[data-snl-ailist]').forEach(b => {
        const sel = (b.dataset.snlAilist === 'on') === selectedSnlAiList;
        b.classList.toggle('mm-rounds-selected', sel);
        b.classList.toggle('ghost', !sel);
        b.disabled = state.role !== 'host';
      });
      snlVipersBtns.querySelectorAll('[data-snl-vipers]').forEach(b => {
        const sel = (b.dataset.snlVipers === 'on') === selectedSnlVipersList;
        b.classList.toggle('mm-rounds-selected', sel);
        b.classList.toggle('ghost', !sel);
        b.disabled = state.role !== 'host';
      });
      snlTier3Row.style.display = (selectedSnlAiList || selectedSnlVipersList) ? 'flex' : 'none';
      if (document.activeElement !== snlTier3Input) snlTier3Input.value = String(selectedSnlTier3Pct);
      snlTier3Input.disabled = state.role !== 'host';
      snlTier3Val.textContent = tier3Label(selectedSnlTier3Pct, snlTier3Max());
      snlTapOutBtns.querySelectorAll('[data-snl-tapout]').forEach(b => {
        const sel = (b.dataset.snlTapout === 'on') === selectedSnlTapOut;
        b.classList.toggle('mm-rounds-selected', sel);
        b.classList.toggle('ghost', !sel);
        b.disabled = state.role !== 'host';
      });
    }
    memConfig.style.display = selectedGame === 'memory' ? 'block' : 'none';
    memModeBtns.querySelectorAll('[data-mem-mode]').forEach(b => {
      const sel = b.dataset.memMode === selectedMemMode;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
      b.disabled = state.role !== 'host';
    });
    memModeDesc.textContent = MEM_MODE_DESC[selectedMemMode] || '';
    memGridBtns.querySelectorAll('[data-mem-grid]').forEach(b => {
      const sel = b.dataset.memGrid === selectedMemGridSize;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
      b.disabled = state.role !== 'host';
    });
    const memLocked = selectedGame === 'memory' && isRandomLocked;
    memModeRow.style.display = memLocked ? 'none' : '';
    memModeDesc.style.display = memLocked ? 'none' : '';
    memGridRow.style.display = memLocked ? 'none' : '';
    memForfeitsInput.disabled = state.role !== 'host';
    if (document.activeElement !== memForfeitsInput) {
      memForfeitsInput.value = selectedMemForfeitLines.join('\n');
    }
    memVibeDurationsInput.disabled = state.role !== 'host';
    if (document.activeElement !== memVibeDurationsInput) {
      memVibeDurationsInput.value = selectedMemVibeDurations.join('\n');
    }
    updateMemBudget();
    const isWc = selectedGame === 'wildcard';
    wcConfig.style.display = isWc ? 'block' : 'none';
    wcPlannerBtns.querySelectorAll('[data-wc-planner]').forEach(b => {
      const sel = b.dataset.wcPlanner === selectedWcPlanner;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
      b.disabled = state.role !== 'host';
      b.textContent = (b.dataset.wcPlanner === 'host' ? state.hostName : state.guestName) || (b.dataset.wcPlanner === 'host' ? 'Host' : 'Guest');
    });
    unoConfig.style.display = (isUno && !isRandomLocked) ? 'block' : 'none';
    unoRoundsBtns.querySelectorAll('[data-uno-rounds]').forEach(b => {
      const sel = parseInt(b.dataset.unoRounds, 10) === selectedUnoRounds;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
      b.disabled = state.role !== 'host';
    });
    const packsOn = selectedUnoSpecialPacks.length > 0;
    unoPacksBtns.querySelectorAll('[data-uno-packs]').forEach(b => {
      const sel = (b.dataset.unoPacks === 'on') === packsOn;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
      b.disabled = state.role !== 'host';
    });
    const hideForfeit = isHilo || isStl || isWi || isBtd || isSo || isBs || isUno || isWc || isSnl || isMemory || isCq || (isLc && !selectedLcTimer) || isRandomLocked;
    const noEdge = isHilo || isStl || isWi || isBtd || isSo || isLc || isBs || isUno || isWc || isSnl || isMemory || isCq || isRandomLocked;
    forfeitRow.style.display   = hideForfeit ? 'none' : '';
    edgeModeRow.style.display  = noEdge ? 'none' : '';
    if (noEdge) edgeLivesRow.style.display = 'none';
    forfeitBtns.querySelectorAll('[data-forfeit]').forEach(b => {
      const sel = parseInt(b.dataset.forfeit, 10) === selectedForfeit;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
    });
    edgeBtns.querySelectorAll('[data-edge]').forEach(b => {
      const sel = (b.dataset.edge === 'on') === selectedEdgeMode;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
    });
    // Mastermind's edge mode is self-paced (loser edges between rounds) and doesn't use lives.
    edgeLivesRow.style.display = (selectedEdgeMode && selectedGame !== 'mastermind') ? 'flex' : 'none';
    edgeLivesBtns.querySelectorAll('[data-lives]').forEach(b => {
      const sel = parseInt(b.dataset.lives, 10) === selectedEdgeLives;
      b.classList.toggle('mm-rounds-selected', sel);
      b.classList.toggle('ghost', !sel);
    });
    // Refresh start button when game selection changes (solo-capable games can start without a guest)
    const _soloGames = ['beatdealer', 'hilo', 'mastermind', 'lastcall'];
    let _isSolo = _soloGames.includes(selectedGame);
    if (selectedGame === 'snakes' && selectedSnlMode === 'solo') _isSolo = true;
    if (selectedGame === 'memory' && selectedMemMode === 'solo') _isSolo = true;
    const _memOk = selectedGame !== 'memory' || selectedMemFits;
    const _canStart = state.role === 'host' && state.hostName && (state.guestName || _isSolo) && _memOk;
    startBtn.disabled = !_canStart;
    startBtn.textContent = state.role === 'host'
      ? (_canStart ? (state.guestName ? 'Start' : 'Play Solo') : 'Waiting for guest…')
      : 'Waiting for host…';
  }

  // Shared by sendConfig() (live lobby-config broadcast) and the Start button's
  // click handler (actual game start) -- every per-game-mode config field that
  // both messages must carry lives here so a new field only needs to be added
  // once. Fields whose value or presence legitimately differs between the two
  // call sites (devMode, randomPick, rounds) are intentionally left out and
  // set explicitly at each call site instead -- see the comments there.
  const buildGameConfigPayload = () => ({
    gameType: selectedGame,
    mode: selectedMode,
    mmVariant: selectedMmVariant,
    mmContinueUntilSolved: selectedMmContinueUntilSolved,
    forfeitDuration: selectedForfeit,
    edgeMode: selectedEdgeMode,
    edgeLives: selectedEdgeLives,
    hiloMode: selectedHiloMode,
    hiloCycles: selectedHiloCycles,
    hiloDeckSize: selectedHiloDeckSize,
    hiloVibeRamp: selectedHiloVibeRamp,
    hiloLives: selectedHiloLives,
    hiloVibeTarget: selectedHiloVibeTarget,
    hiloLoadedPots: selectedHiloLoadedPots,
    hiloLastOrders: selectedHiloLastOrders,
    hiloBluff: selectedHiloBluff,
    hiloDecks: selectedHiloDecks,
    hiloForfeitLines: selectedHiloForfeitLines,
    stlDifficulty: selectedStlDifficulty,
    stlForfeitCards: selectedStlForfeitCards,
    soDifficulty: selectedSoDifficulty,
    cqBotEnabled: selectedCqBotEnabled,
    cqRounds: selectedCqRounds,
    cqReckoning: selectedCqReckoning,
    cqReckoningForfeitText: selectedCqReckoningForfeitText,
    cqGameForfeitText: selectedCqGameForfeitText,
    cqDisabledLocations: selectedCqDisabledLocations,
    cqTrapCount: selectedCqTrapCount,
    btdForfeits: selectedBtdForfeits,
    btdMode: selectedBtdMode,
    btdGameMode: selectedBtdGameMode,
    wiWinCondition: selectedWiWinCondition,
    wiSpellLimit: selectedWiSpellLimit,
    diceVibeRule: selectedDiceVibeRule,
    diceKiwini: selectedDiceKiwini,
    lcTimer: selectedLcTimer,
    lcMinutes: selectedLcMinutes,
    lcDeckSize: selectedLcDeckSize,
    lcReward: selectedLcReward,
    bsGridSize: selectedBsGridSize,
    bsVibeMultiplier: selectedBsVibeMultiplier,
    bsTurns: selectedBsTurns,
    bsMines: selectedBsMines,
    bsRoulette: selectedBsRoulette,
    unoRounds: selectedUnoRounds,
    unoSpecialPacks: selectedUnoSpecialPacks,
    wcPlanner: selectedWcPlanner,
    snlMode: selectedSnlMode,
    snlBoardSize: selectedSnlBoardSize,
    snlDensity: selectedSnlDensity,
    snlStakeMix: selectedSnlStakeMix,
    snlVibeScale: selectedSnlVibeScale,
    snlWinCondition: selectedSnlWinCondition,
    snlFinalRule: selectedSnlFinalRule,
    snlPowerups: selectedSnlPowerups,
    snlCoopBetray: selectedSnlCoopBetray,
    snlForfeitCards: selectedSnlForfeitCards,
    snlForfeitLines: selectedSnlForfeitLines,
    snlAmbient: selectedSnlAmbient,
    snlTapOut: selectedSnlTapOut,
    snlAiList: selectedSnlAiList,
    snlVipersList: selectedSnlVipersList,
    snlTier3Pct: selectedSnlTier3Pct,
    btdMasterList: selectedBtdMasterList,
    btdTier3Pct: selectedBtdTier3Pct,
    memMode: selectedMemMode,
    memForfeitLines: selectedMemForfeitLines,
    memVibeDurations: selectedMemVibeDurations,
    memGridSize: selectedMemGridSize,
  });

  const sendConfig = () => socket.send({
    type: MSG.LOBBY_CONFIG,
    devMode: state.devMode,
    gameType: selectedGame,
    randomPick: randomDrawGame,
    rounds: selectedRounds,
    ...buildGameConfigPayload(),
  });

  socket.connect();
  socket.send({ type: MSG.JOIN, sessionId: state.sessionId, name: state.myName });

  const onLobby = (ev) => {
    const hadGuest = !!state.guestName;
    state.hostName = ev.detail.host?.name || null;
    state.guestName = ev.detail.guest?.name || null;
    state.guest2Name = ev.detail.guest2?.name || null;
    if (state.role === 'host' && !hadGuest && state.guestName) sendConfig();
    paint();
  };
  const onJoined = (ev) => { state.role = ev.detail.role; paint(); };
  const onError = (ev) => {
    if (ev.detail.code === 'no_session') showError(errEl, 'That session no longer exists.');
    else if (ev.detail.code === 'session_full') showError(errEl, 'This session is already full.');
  };
  const onPeerLeft = (ev) => {
    const leftRole = ev.detail?.role;
    if (leftRole === 'host') state.hostName = null;
    else if (leftRole === 'guest') state.guestName = null;
    else if (leftRole === 'guest2') state.guest2Name = null;
    else {
      // fallback for older server: clear based on my role
      if (state.role === 'host') state.guestName = null;
      else state.hostName = null;
    }
    paint();
    showError(errEl, 'A player left.');
  };

  const onLobbyConfig = (ev) => {
    const modeChanged = ev.detail.devMode !== undefined && !!ev.detail.devMode !== state.devMode;
    if (ev.detail.devMode !== undefined) state.devMode = !!ev.detail.devMode;
    selectedGame      = ev.detail.gameType        || selectedGame;
    if ('randomPick' in ev.detail) randomDrawGame = ev.detail.randomPick;
    selectedRounds    = ev.detail.rounds          || selectedRounds;
    selectedMode      = ev.detail.mode            || selectedMode;
    selectedMmVariant = ev.detail.mmVariant       || selectedMmVariant;
    if (ev.detail.mmContinueUntilSolved !== undefined) selectedMmContinueUntilSolved = !!ev.detail.mmContinueUntilSolved;
    selectedForfeit   = ev.detail.forfeitDuration || selectedForfeit;
    if (ev.detail.edgeMode !== undefined) selectedEdgeMode = !!ev.detail.edgeMode;
    if (ev.detail.edgeLives)              selectedEdgeLives = ev.detail.edgeLives;
    if (ev.detail.hiloMode)                    selectedHiloMode = ev.detail.hiloMode;
    if (ev.detail.hiloCycles !== undefined)    selectedHiloCycles = ev.detail.hiloCycles;
    if (ev.detail.hiloDeckSize !== undefined)  selectedHiloDeckSize = ev.detail.hiloDeckSize;
    if (ev.detail.hiloVibeRamp)               selectedHiloVibeRamp = ev.detail.hiloVibeRamp;
    if (ev.detail.hiloLives)                   selectedHiloLives = ev.detail.hiloLives;
    if (ev.detail.hiloVibeTarget)              selectedHiloVibeTarget = ev.detail.hiloVibeTarget;
    if (ev.detail.hiloLoadedPots !== undefined) selectedHiloLoadedPots = !!ev.detail.hiloLoadedPots;
    if (ev.detail.hiloLastOrders !== undefined) selectedHiloLastOrders = !!ev.detail.hiloLastOrders;
    if (ev.detail.hiloBluff !== undefined)      selectedHiloBluff = !!ev.detail.hiloBluff;
    if (ev.detail.hiloDecks !== undefined)      selectedHiloDecks = ev.detail.hiloDecks;
    if (ev.detail.hiloForfeitLines)            selectedHiloForfeitLines = ev.detail.hiloForfeitLines;
    if (ev.detail.stlDifficulty)               selectedStlDifficulty = ev.detail.stlDifficulty;
    if (ev.detail.stlForfeitCards)             selectedStlForfeitCards = ev.detail.stlForfeitCards;
    if (ev.detail.soDifficulty)                 selectedSoDifficulty = ev.detail.soDifficulty;
    if (ev.detail.cqBotEnabled !== undefined)   selectedCqBotEnabled = !!ev.detail.cqBotEnabled;
    if (ev.detail.cqRounds)                     selectedCqRounds = ev.detail.cqRounds;
    if (ev.detail.cqReckoning)                  selectedCqReckoning = ev.detail.cqReckoning;
    if (ev.detail.cqReckoningForfeitText !== undefined) selectedCqReckoningForfeitText = ev.detail.cqReckoningForfeitText;
    if (ev.detail.cqGameForfeitText !== undefined)      selectedCqGameForfeitText = ev.detail.cqGameForfeitText;
    if (ev.detail.cqDisabledLocations)          selectedCqDisabledLocations = ev.detail.cqDisabledLocations;
    if (ev.detail.cqTrapCount !== undefined)    selectedCqTrapCount = ev.detail.cqTrapCount;
    if (ev.detail.btdForfeits)                 selectedBtdForfeits = ev.detail.btdForfeits;
    if (ev.detail.btdMode)                     selectedBtdMode = ev.detail.btdMode;
    if (ev.detail.btdGameMode)                 selectedBtdGameMode = ev.detail.btdGameMode;
    if (ev.detail.wiWinCondition)              selectedWiWinCondition = ev.detail.wiWinCondition;
    if (ev.detail.wiSpellLimit !== undefined)  selectedWiSpellLimit = ev.detail.wiSpellLimit;
    if (ev.detail.diceVibeRule)                selectedDiceVibeRule = ev.detail.diceVibeRule;
    if (ev.detail.diceKiwini !== undefined)    selectedDiceKiwini = !!ev.detail.diceKiwini;
    if (ev.detail.lcTimer !== undefined)       selectedLcTimer = !!ev.detail.lcTimer;
    if (ev.detail.lcMinutes)                   selectedLcMinutes = ev.detail.lcMinutes;
    if (ev.detail.lcDeckSize !== undefined)        selectedLcDeckSize = ev.detail.lcDeckSize;
    if (ev.detail.lcReward)                        selectedLcReward = ev.detail.lcReward;
    if (ev.detail.bsGridSize)                      selectedBsGridSize = ev.detail.bsGridSize;
    if (ev.detail.bsVibeMultiplier !== undefined)  selectedBsVibeMultiplier = ev.detail.bsVibeMultiplier;
    if (ev.detail.bsTurns)                         selectedBsTurns = ev.detail.bsTurns;
    if (ev.detail.bsMines !== undefined)           selectedBsMines = !!ev.detail.bsMines;
    if (ev.detail.bsRoulette !== undefined)        selectedBsRoulette = !!ev.detail.bsRoulette;
    if (ev.detail.unoRounds)                        selectedUnoRounds = ev.detail.unoRounds;
    if (ev.detail.unoSpecialPacks)                  selectedUnoSpecialPacks = ev.detail.unoSpecialPacks;
    if (ev.detail.wcPlanner)                        selectedWcPlanner = ev.detail.wcPlanner;
    if (ev.detail.snlMode)                          selectedSnlMode = ev.detail.snlMode;
    if (ev.detail.snlBoardSize)                     selectedSnlBoardSize = ev.detail.snlBoardSize;
    if (ev.detail.snlDensity)                       selectedSnlDensity = ev.detail.snlDensity;
    if (ev.detail.snlStakeMix)                      selectedSnlStakeMix = ev.detail.snlStakeMix;
    if (ev.detail.snlVibeScale)                     selectedSnlVibeScale = ev.detail.snlVibeScale;
    if (ev.detail.snlWinCondition)                  selectedSnlWinCondition = ev.detail.snlWinCondition;
    if (ev.detail.snlFinalRule)                     selectedSnlFinalRule = ev.detail.snlFinalRule;
    if (ev.detail.snlPowerups !== undefined)        selectedSnlPowerups = !!ev.detail.snlPowerups;
    if (ev.detail.snlCoopBetray !== undefined)      selectedSnlCoopBetray = !!ev.detail.snlCoopBetray;
    if (ev.detail.snlForfeitLines)                  selectedSnlForfeitLines = ev.detail.snlForfeitLines;
    if (ev.detail.snlAmbient !== undefined)         selectedSnlAmbient = !!ev.detail.snlAmbient;
    if (ev.detail.snlTapOut !== undefined)          selectedSnlTapOut = !!ev.detail.snlTapOut;
    if (ev.detail.snlAiList !== undefined)          selectedSnlAiList = !!ev.detail.snlAiList;
    if (ev.detail.snlVipersList !== undefined)      selectedSnlVipersList = !!ev.detail.snlVipersList;
    if (ev.detail.snlTier3Pct !== undefined)        selectedSnlTier3Pct = ev.detail.snlTier3Pct;
    if (ev.detail.btdMasterList !== undefined)      selectedBtdMasterList = !!ev.detail.btdMasterList;
    if (ev.detail.btdTier3Pct !== undefined)        selectedBtdTier3Pct = ev.detail.btdTier3Pct;
    if (ev.detail.memMode)                          selectedMemMode = ev.detail.memMode;
    if (ev.detail.memForfeitLines)                  selectedMemForfeitLines = ev.detail.memForfeitLines;
    if (ev.detail.memVibeDurations)                 selectedMemVibeDurations = ev.detail.memVibeDurations;
    if (ev.detail.memGridSize)                      selectedMemGridSize = ev.detail.memGridSize;
    if (modeChanged) { renderLobby(root); return; }
    paintOptions();
  };

  socket.addEventListener(MSG.LOBBY, onLobby);
  socket.addEventListener(MSG.JOINED, onJoined);
  socket.addEventListener(MSG.ERROR, onError);
  socket.addEventListener(MSG.PEER_LEFT, onPeerLeft);
  socket.addEventListener(MSG.LOBBY_CONFIG, onLobbyConfig);

  const cleanup = () => {
    socket.removeEventListener(MSG.LOBBY, onLobby);
    socket.removeEventListener(MSG.JOINED, onJoined);
    socket.removeEventListener(MSG.ERROR, onError);
    socket.removeEventListener(MSG.PEER_LEFT, onPeerLeft);
    socket.removeEventListener(MSG.LOBBY_CONFIG, onLobbyConfig);
  };
  window.addEventListener('hashchange', cleanup, { once: true });

  gameList.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const tile = e.target.closest('[data-game]');
    if (!tile) return;
    selectedGame = tile.dataset.game;
    randomDrawGame = null;
    paintOptions();
    sendConfig();
  });

  if (randomPickerGrid) {
    randomPickerGrid.addEventListener('click', (e) => {
      if (state.role !== 'host') return;
      const btn = e.target.closest('[data-random-game]');
      if (!btn) return;
      const included = !btn.classList.contains('mm-rounds-selected');
      btn.classList.toggle('mm-rounds-selected', included);
      btn.classList.toggle('ghost', !included);
    });
  }

  function applyRandomPoolFilter(shouldInclude) {
    if (state.role !== 'host' || !randomPickerGrid) return;
    randomPickerGrid.querySelectorAll('[data-random-game]').forEach(b => {
      const included = shouldInclude(b.dataset.randomGame);
      b.classList.toggle('mm-rounds-selected', included);
      b.classList.toggle('ghost', !included);
    });
  }
  if (randomFilter1pBtn) {
    randomFilter1pBtn.addEventListener('click', () => applyRandomPoolFilter(key => SOLO_CAPABLE_GAMES.has(key)));
  }
  if (randomFilter2pBtn) {
    randomFilter2pBtn.addEventListener('click', () => applyRandomPoolFilter(key => !THREE_P_ONLY_GAMES.has(key)));
  }

  function applyRandomPreset(key) {
    selectedGame = key;
    randomDrawGame = key;
    switch (key) {
      case 'hilo':
        selectedHiloMode = 'submission';
        selectedHiloDeckSize = 0;
        selectedHiloVibeRamp = 15;
        selectedHiloLives = 5;
        selectedHiloVibeTarget = 'both';
        selectedHiloLoadedPots = false;
        selectedHiloLastOrders = true;
        selectedHiloBluff = false;
        selectedHiloDecks = 2;
        break;
      case 'beatdealer':
        selectedBtdGameMode = 'dealer';
        selectedBtdMode = 'reveal';
        selectedBtdForfeits = [];
        break;
      case 'mastermind':
        selectedRounds = 5;
        selectedMode = 'hard';
        selectedMmVariant = Math.random() < 0.5 ? 'turns' : 'h2h';
        selectedForfeit = 30;
        break;
      case 'dice':
        selectedDiceVibeRule = 'all_but_winner';
        selectedForfeit = 30;
        selectedEdgeMode = true;
        break;
      case 'lastcall':
        selectedLcTimer = false;
        selectedLcDeckSize = 3;
        selectedLcReward = 'full';
        break;
      case 'uno':
        selectedUnoRounds = 5;
        selectedUnoSpecialPacks = [...ALL_UNO_PACKS];
        break;
      case 'memory':
        selectedMemMode = state.guestName ? 'versus' : 'solo';
        selectedMemGridSize = '6x6';
        selectedMemForfeitLines = [];
        selectedMemVibeDurations = [];
        break;
      case 'battleships':
        selectedBsGridSize = 'large';
        selectedBsVibeMultiplier = 2;
        selectedBsTurns = 'classic';
        selectedBsMines = true;
        selectedBsRoulette = false;
        break;
      case 'standoff':
        selectedSoDifficulty = 'experienced';
        break;
      case 'snakes':
        selectedSnlMode = state.guestName ? 'versus' : 'solo';
        selectedSnlBoardSize = 'standard';
        selectedSnlDensity = 'even';
        selectedSnlStakeMix = 'mixed';
        selectedSnlWinCondition = 'race';
        selectedSnlFinalRule = 'exact';
        selectedSnlPowerups = true;
        selectedSnlCoopBetray = true;
        selectedSnlForfeitLines = [];
        break;
      case 'conquest':
        selectedCqBotEnabled = false;
        selectedCqRounds = 10;
        selectedCqReckoning = 'random';
        selectedCqReckoningForfeitText = '';
        selectedCqGameForfeitText = '';
        selectedCqDisabledLocations = [];
        selectedCqTrapCount = 'auto';
        break;
    }
    paintOptions();
    sendConfig();
    const tile = gameList.querySelector(`[data-game="${key}"]`);
    if (tile) tile.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  if (randomizeBtn) {
    randomizeBtn.addEventListener('click', (e) => {
      if (state.role !== 'host') return;
      if (e.ctrlKey || e.metaKey) {
        if (randomPickerForceGrid) {
          randomPickerForceGrid.style.display = randomPickerForceGrid.style.display === 'none' ? 'flex' : 'none';
        }
        return;
      }
      const included = new Set(
        Array.from(randomPickerGrid.querySelectorAll('[data-random-game]'))
          .filter(b => b.classList.contains('mm-rounds-selected'))
          .map(b => b.dataset.randomGame)
      );
      const pool = RANDOM_GAME_POOL.filter(g => included.has(g.key));
      if (!pool.length) {
        showError(errEl, 'Every game is excluded — include at least one.');
        return;
      }
      const pick = pool[Math.floor(Math.random() * pool.length)];
      applyRandomPreset(pick.key);
    });
  }

  if (randomPickerForceGrid) {
    randomPickerForceGrid.addEventListener('click', (e) => {
      if (state.role !== 'host') return;
      const btn = e.target.closest('[data-force-random-game]');
      if (!btn) return;
      randomPickerForceGrid.style.display = 'none';
      applyRandomPreset(btn.dataset.forceRandomGame);
    });
  }

  roundsBtns.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-rounds]');
    if (!btn) return;
    selectedRounds = parseInt(btn.dataset.rounds, 10);
    paintOptions();
    sendConfig();
  });

  modeBtns.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-mode]');
    if (!btn) return;
    selectedMode = btn.dataset.mode;
    paintOptions();
    sendConfig();
  });

  mmVariantBtns.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-mmvariant]');
    if (!btn) return;
    selectedMmVariant = btn.dataset.mmvariant;
    paintOptions();
    sendConfig();
  });

  mmH2hLimitBtns.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-h2h-limit]');
    if (!btn) return;
    selectedMmContinueUntilSolved = btn.dataset.h2hLimit === 'unlimited';
    paintOptions();
    sendConfig();
  });

  btdGamemodeBtns.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-btd-gamemode]');
    if (!btn) return;
    selectedBtdGameMode = btn.dataset.btdGamemode;
    paintOptions();
    sendConfig();
  });

  btdModeBtns.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-btd-mode]');
    if (!btn) return;
    selectedBtdMode = btn.dataset.btdMode;
    paintOptions();
    sendConfig();
  });

  memModeBtns.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-mem-mode]');
    if (!btn) return;
    selectedMemMode = btn.dataset.memMode;
    paintOptions();
    sendConfig();
  });

  memGridBtns.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-mem-grid]');
    if (!btn) return;
    selectedMemGridSize = btn.dataset.memGrid;
    paintOptions();
    sendConfig();
  });

  snlForfeitsInput.addEventListener('input', () => {
    if (state.role !== 'host') return;
    selectedSnlForfeitLines = snlForfeitsInput.value
      .split('\n')
      .map(l => l.trim())
      .filter(l => l.length > 0)
      .slice(0, 100);
    sendConfig();
  });

  memForfeitsInput.addEventListener('input', () => {
    if (state.role !== 'host') return;
    selectedMemForfeitLines = memForfeitsInput.value
      .split('\n')
      .map(l => l.trim())
      .filter(l => l.length > 0)
      .slice(0, 60);
    updateMemBudget();
    sendConfig();
  });

  memVibeDurationsInput.addEventListener('input', () => {
    if (state.role !== 'host') return;
    selectedMemVibeDurations = memVibeDurationsInput.value
      .split('\n')
      .map(l => parseInt(l.trim(), 10))
      .filter(n => Number.isFinite(n) && n > 0)
      .slice(0, 30);
    updateMemBudget();
    sendConfig();
  });

  // Tier-3 sliders: the label follows the thumb live; the value is sent when it's let go.
  const wireTier3 = (input, label, set, max) => {
    input.addEventListener('input', () => { label.textContent = tier3Label(+input.value, max()); });
    input.addEventListener('change', () => {
      if (state.role !== 'host') return;
      set(Math.min(100, Math.max(0, Math.round(+input.value) || 0)));
      paintOptions();
      sendConfig();
    });
  };
  wireTier3(snlTier3Input, snlTier3Val, v => { selectedSnlTier3Pct = v; }, snlTier3Max);
  wireTier3(btdTier3Input, btdTier3Val, v => { selectedBtdTier3Pct = v; }, () => maxTier3Pct(MASTER_CARDS));
  btdMasterBtns.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-btd-master]');
    if (!btn || state.role !== 'host') return;
    selectedBtdMasterList = btn.dataset.btdMaster === 'on';
    paintOptions();
    sendConfig();
  });

  btdForfeitsInput.addEventListener('input', () => {
    if (state.role !== 'host') return;
    selectedBtdForfeits = btdForfeitsInput.value
      .split('\n')
      .map(l => l.trim())
      .filter(l => l.length > 0)
      .slice(0, 100);
    btdForfeitsCount.textContent = selectedBtdForfeits.length
      ? `${selectedBtdForfeits.length} forfeit${selectedBtdForfeits.length === 1 ? '' : 's'} in the deck`
      : 'Empty — using built-in forfeits';
    sendConfig();
  });

  cqReckoningForfeitInput.addEventListener('input', () => {
    if (state.role !== 'host') return;
    selectedCqReckoningForfeitText = cqReckoningForfeitInput.value.slice(0, 300);
    cqReckoningNote.textContent = selectedCqReckoningForfeitText
      ? ''
      : 'No forfeit set — Reckoning will not appear on the map, regardless of the setting above.';
    sendConfig();
  });

  cqGameForfeitInput.addEventListener('input', () => {
    if (state.role !== 'host') return;
    selectedCqGameForfeitText = cqGameForfeitInput.value.slice(0, 300);
    sendConfig();
  });

  forfeitBtns.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-forfeit]');
    if (!btn) return;
    selectedForfeit = parseInt(btn.dataset.forfeit, 10);
    paintOptions();
    sendConfig();
  });

  edgeBtns.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-edge]');
    if (!btn) return;
    selectedEdgeMode = btn.dataset.edge === 'on';
    paintOptions();
    sendConfig();
  });

  edgeLivesBtns.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-lives]');
    if (!btn) return;
    selectedEdgeLives = parseInt(btn.dataset.lives, 10);
    paintOptions();
    sendConfig();
  });

  startBtn.addEventListener('click', () => {
    socket.send({
      type: MSG.START,
      gameType: selectedGame,
      // Uno's round count is edited via a separate control (selectedUnoRounds)
      // from every other game's (selectedRounds); pick the right one here.
      rounds: selectedGame === 'uno' ? selectedUnoRounds : selectedRounds,
      ...buildGameConfigPayload(),
    });
  });

  wiWinBtns.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-wi-win]');
    if (!btn) return;
    selectedWiWinCondition = btn.dataset.wiWin;
    paintOptions();
    sendConfig();
  });

  wiLimitBtns.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-wi-limit]');
    if (!btn) return;
    selectedWiSpellLimit = parseInt(btn.dataset.wiLimit, 10);
    paintOptions();
    sendConfig();
  });

  diceKiwiniBtns.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-dice-kiwini]');
    if (!btn) return;
    selectedDiceKiwini = btn.dataset.diceKiwini === 'on';
    paintOptions();
    sendConfig();
  });

  diceRuleBtns.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-dice-rule]');
    if (!btn) return;
    selectedDiceVibeRule = btn.dataset.diceRule;
    paintOptions();
    sendConfig();
  });

  lcTimerBtns.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-lc-timer]');
    if (!btn) return;
    selectedLcTimer = btn.dataset.lcTimer === 'on';
    paintOptions();
    sendConfig();
  });

  lcMinutesBtns.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-lc-minutes]');
    if (!btn) return;
    selectedLcMinutes = parseInt(btn.dataset.lcMinutes, 10);
    paintOptions();
    sendConfig();
  });

  lcDeckBtns.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-lc-deck]');
    if (!btn) return;
    selectedLcDeckSize = parseInt(btn.dataset.lcDeck, 10);
    paintOptions();
    sendConfig();
  });

  lcRewardBtns.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-lc-reward]');
    if (!btn) return;
    selectedLcReward = btn.dataset.lcReward;
    paintOptions();
    sendConfig();
  });

  bsGridBtns.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-bs-grid]');
    if (!btn) return;
    selectedBsGridSize = btn.dataset.bsGrid;
    paintOptions();
    sendConfig();
  });

  bsTurnsBtns.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-bs-turns]');
    if (!btn) return;
    selectedBsTurns = btn.dataset.bsTurns === 'salvo' ? 'salvo' : 'classic';
    paintOptions();
    sendConfig();
  });

  bsRouletteBtns.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-bs-roulette]');
    if (!btn) return;
    selectedBsRoulette = btn.dataset.bsRoulette === 'on';
    paintOptions();
    sendConfig();
  });

  bsMinesBtns.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-bs-mines]');
    if (!btn) return;
    selectedBsMines = btn.dataset.bsMines === 'on';
    paintOptions();
    sendConfig();
  });

  bsVibeBtns.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-bs-mult]');
    if (!btn) return;
    selectedBsVibeMultiplier = parseFloat(btn.dataset.bsMult);
    paintOptions();
    sendConfig();
  });

  unoRoundsBtns.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-uno-rounds]');
    if (!btn) return;
    selectedUnoRounds = parseInt(btn.dataset.unoRounds, 10);
    paintOptions();
    sendConfig();
  });

  wcPlannerBtns.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-wc-planner]');
    if (!btn) return;
    selectedWcPlanner = btn.dataset.wcPlanner;
    paintOptions();
    sendConfig();
  });

  unoPacksBtns.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-uno-packs]');
    if (!btn) return;
    selectedUnoSpecialPacks = btn.dataset.unoPacks === 'on' ? [...ALL_UNO_PACKS] : [];
    paintOptions();
    sendConfig();
  });

  snlConfig.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const modeBtn = e.target.closest('[data-snl-mode]');
    if (modeBtn) { selectedSnlMode = modeBtn.dataset.snlMode; paintOptions(); sendConfig(); return; }
    const boardBtn = e.target.closest('[data-snl-board]');
    if (boardBtn) { selectedSnlBoardSize = boardBtn.dataset.snlBoard; paintOptions(); sendConfig(); return; }
    const densityBtn = e.target.closest('[data-snl-density]');
    if (densityBtn) { selectedSnlDensity = densityBtn.dataset.snlDensity; paintOptions(); sendConfig(); return; }
    const stakeBtn = e.target.closest('[data-snl-stake]');
    if (stakeBtn) { selectedSnlStakeMix = stakeBtn.dataset.snlStake; paintOptions(); sendConfig(); return; }
    const winBtn = e.target.closest('[data-snl-win]');
    if (winBtn) { selectedSnlWinCondition = winBtn.dataset.snlWin; paintOptions(); sendConfig(); return; }
    const finalBtn = e.target.closest('[data-snl-final]');
    if (finalBtn) { selectedSnlFinalRule = finalBtn.dataset.snlFinal; paintOptions(); sendConfig(); return; }
    const powerupsBtn = e.target.closest('[data-snl-powerups]');
    if (powerupsBtn) { selectedSnlPowerups = powerupsBtn.dataset.snlPowerups === 'on'; paintOptions(); sendConfig(); return; }
    const forkBtn = e.target.closest('[data-snl-fork]');
    if (forkBtn) { selectedSnlCoopBetray = forkBtn.dataset.snlFork === 'on'; paintOptions(); sendConfig(); return; }
    const ambientBtn = e.target.closest('[data-snl-ambient]');
    if (ambientBtn) { selectedSnlAmbient = ambientBtn.dataset.snlAmbient === 'on'; paintOptions(); sendConfig(); return; }
    const tapOutBtn = e.target.closest('[data-snl-tapout]');
    if (tapOutBtn) { selectedSnlTapOut = tapOutBtn.dataset.snlTapout === 'on'; paintOptions(); sendConfig(); return; }
    const aiListBtn = e.target.closest('[data-snl-ailist]');
    if (aiListBtn) { selectedSnlAiList = aiListBtn.dataset.snlAilist === 'on'; paintOptions(); sendConfig(); return; }
    const vipersBtn = e.target.closest('[data-snl-vipers]');
    if (vipersBtn) { selectedSnlVipersList = vipersBtn.dataset.snlVipers === 'on'; paintOptions(); sendConfig(); return; }
  });

  stlConfig.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const diffBtn = e.target.closest('[data-stl-diff]');
    if (diffBtn) { selectedStlDifficulty = diffBtn.dataset.stlDiff; paintOptions(); sendConfig(); return; }
    const cardBtn = e.target.closest('[data-stl-card]');
    if (cardBtn) {
      const card = cardBtn.dataset.stlCard;
      if (selectedStlForfeitCards.includes(card)) {
        selectedStlForfeitCards = selectedStlForfeitCards.filter(c => c !== card);
      } else {
        selectedStlForfeitCards = [...selectedStlForfeitCards, card];
      }
      paintOptions();
      sendConfig();
    }
  });

  soConfig.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const diffBtn = e.target.closest('[data-so-diff]');
    if (diffBtn) { selectedSoDifficulty = diffBtn.dataset.soDiff; paintOptions(); sendConfig(); }
  });

  cqConfig.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const botBtn = e.target.closest('[data-cq-bot]');
    if (botBtn) { selectedCqBotEnabled = botBtn.dataset.cqBot === 'on'; paintOptions(); sendConfig(); }
    const roundsBtn = e.target.closest('[data-cq-rounds]');
    if (roundsBtn) { selectedCqRounds = parseInt(roundsBtn.dataset.cqRounds, 10); paintOptions(); sendConfig(); }
    const reckoningBtn = e.target.closest('[data-cq-reckoning]');
    if (reckoningBtn) { selectedCqReckoning = reckoningBtn.dataset.cqReckoning; paintOptions(); sendConfig(); }
    const locBtn = e.target.closest('[data-cq-loc]');
    if (locBtn) {
      const loc = locBtn.dataset.cqLoc;
      selectedCqDisabledLocations = selectedCqDisabledLocations.includes(loc)
        ? selectedCqDisabledLocations.filter(l => l !== loc)
        : [...selectedCqDisabledLocations, loc];
      paintOptions(); sendConfig();
    }
    const trapCountBtn = e.target.closest('[data-cq-trap-count]');
    if (trapCountBtn) {
      const v = trapCountBtn.dataset.cqTrapCount;
      selectedCqTrapCount = v === 'auto' ? 'auto' : parseInt(v, 10);
      paintOptions(); sendConfig();
    }
  });

  hiloModeBtns.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-hilo-mode]');
    if (!btn) return;
    selectedHiloMode = btn.dataset.hiloMode;
    paintOptions();
    sendConfig();
  });

  hiloCyclesBtns.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-hilo-cycles]');
    if (!btn) return;
    selectedHiloCycles = parseInt(btn.dataset.hiloCycles, 10);
    paintOptions();
    sendConfig();
  });

  hiloDeckBtns.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-hilo-deck]');
    if (!btn) return;
    selectedHiloDeckSize = parseInt(btn.dataset.hiloDeck, 10);
    paintOptions();
    sendConfig();
  });

  hiloRampBtns.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-hilo-ramp]');
    if (!btn) return;
    selectedHiloVibeRamp = parseInt(btn.dataset.hiloRamp, 10);
    paintOptions();
    sendConfig();
  });

  hiloLivesBtns.addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-hilo-lives]');
    if (!btn) return;
    selectedHiloLives = parseInt(btn.dataset.hiloLives, 10);
    paintOptions();
    sendConfig();
  });

  root.querySelector('#hilo-loaded-btns').addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-hilo-loaded]');
    if (!btn) return;
    selectedHiloLoadedPots = btn.dataset.hiloLoaded === 'on';
    paintOptions();
    sendConfig();
  });

  root.querySelector('#hilo-lastorders-btns').addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-hilo-lastorders]');
    if (!btn) return;
    selectedHiloLastOrders = btn.dataset.hiloLastorders === 'on';
    paintOptions();
    sendConfig();
  });

  root.querySelector('#hilo-decks-btns').addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-hilo-decks]');
    if (!btn) return;
    selectedHiloDecks = parseInt(btn.dataset.hiloDecks, 10);
    paintOptions();
    sendConfig();
  });

  root.querySelector('#hilo-bluff-btns').addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-hilo-bluff]');
    if (!btn) return;
    selectedHiloBluff = btn.dataset.hiloBluff === 'on';
    paintOptions();
    sendConfig();
  });

  root.querySelector('#hilo-forfeits-input').addEventListener('input', (e) => {
    if (state.role !== 'host') return;
    selectedHiloForfeitLines = e.target.value.split('\n').map(l => l.trim()).filter(Boolean).slice(0, 100);
    sendConfig();
  });

  root.querySelector('#hilo-vibe-target-btns').addEventListener('click', (e) => {
    if (state.role !== 'host') return;
    const btn = e.target.closest('[data-hilo-vibe-target]');
    if (!btn) return;
    selectedHiloVibeTarget = btn.dataset.hiloVibeTarget;
    paintOptions();
    sendConfig();
  });

  root.querySelector('#copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(`${location.origin}/#/session/${state.sessionId}`);
      root.querySelector('#copy').textContent = 'Copied!';
      setTimeout(() => { const b = root.querySelector('#copy'); if (b) b.textContent = 'Copy link'; }, 1500);
    } catch {}
  });

  root.querySelector('#leave').addEventListener('click', () => {
    socket.close();
    navigate('#/');
  });

  const vibeBtBtn = root.querySelector('#btn-vibe-bt');
  const vibeIntifaceBtn = root.querySelector('#btn-vibe-intiface');
  const vibeHint = root.querySelector('#vibe-hint');
  if (haptics.isConnected()) {
    vibeHint.textContent = '📳 Connected';
  }

  async function connectVibe(mode, btn) {
    const other = btn === vibeBtBtn ? vibeIntifaceBtn : vibeBtBtn;
    const originalLabel = btn.textContent;
    btn.textContent = 'Connecting…';
    btn.disabled = true;
    other.disabled = true;
    vibeHint.textContent = mode === 'intiface'
      ? 'Make sure Intiface Central is running on port 12345.'
      : 'Approve the Bluetooth pairing dialog in the browser.';
    try {
      const dev = await haptics.connect(mode);
      vibeHint.textContent = dev ? `📳 ${dev.name} ready` : 'No device found — try again.';
    } catch (err) {
      vibeHint.textContent = `Failed: ${err.message ?? err}`;
    }
    btn.textContent = haptics.isConnected() ? '📳 Connected — reconnect' : originalLabel;
    btn.disabled = false;
    other.disabled = false;
  }

  vibeBtBtn.addEventListener('click', () => connectVibe('bluetooth', vibeBtBtn));
  vibeIntifaceBtn.addEventListener('click', () => connectVibe('intiface', vibeIntifaceBtn));

  root.querySelector('#btn-test-vibe').addEventListener('click', () => {
    openVibeControl();
  });

  const vibeModeBarInstance = initVibeModeBar(root.querySelector('#vibe-mode-bar-slot'), { prepend: false });
  window.addEventListener('hashchange', () => vibeModeBarInstance.destroy(), { once: true });

  function paint() {
    const ph = root.querySelector('#p-host');
    const pg = root.querySelector('#p-guest');
    const pg2 = root.querySelector('#p-guest2');
    if (ph) {
      ph.classList.toggle('empty', !state.hostName);
      ph.querySelector('.name').textContent = state.hostName || 'waiting…';
    }
    if (pg) {
      pg.classList.toggle('empty', !state.guestName);
      pg.querySelector('.name').textContent = state.guestName || 'waiting for player 2…';
    }
    if (pg2) {
      pg2.classList.toggle('empty', !state.guest2Name);
      pg2.querySelector('.name').textContent = state.guest2Name || 'player 3 (optional)…';
    }
    vibeModeBarInstance.refresh();
    paintOptions();
  }
  paint();
}

function _renderNameEntry(root) {
  root.innerHTML = `
    <div class="card">
      <h1>Ed's Game Hub</h1>
      <label for="join-name">Your name</label>
      <input id="join-name" type="text" maxlength="24" placeholder="e.g. Alice" />
      <div id="join-err"></div>
      <div class="actions">
        <button class="ghost" id="join-cancel">Cancel</button>
        <button id="join-submit">Join game</button>
      </div>
    </div>
  `;

  const nameEl = root.querySelector('#join-name');
  const errEl  = root.querySelector('#join-err');
  nameEl.focus();

  const submit = () => {
    const name = nameEl.value.trim();
    if (!name) { errEl.innerHTML = '<div class="error">Please enter a name.</div>'; return; }
    state.myName = name.slice(0, 24);
    renderLobby(root);
  };

  root.querySelector('#join-submit').addEventListener('click', submit);
  nameEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
  root.querySelector('#join-cancel').addEventListener('click', () => navigate('#/'));
}

function showError(el, msg) {
  el.innerHTML = `<div class="error">${escapeHtml(msg)}</div>`;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
}
