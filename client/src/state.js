export const state = {
  myName: '',
  sessionId: null,
  role: null,
  hostName: null,
  guestName: null,
  guest2Name: null,
  playerCount: 2,
  seed: null,
  startAt: null,
  myFinal: null,
  oppFinal: null,
  myVibeResidual: 0,
  oppVibeResidual: 0,
  // Set by games with their own self-contained forfeit screen (currently Mastermind)
  // right before navigating to #/results, so that screen's generic forfeit panel
  // doesn't stack a second forfeit on top of the one already delivered in-game.
  forfeitAlreadyResolved: false,
  devMode: false,
  devPreselect: 'splitloot',
  gameType: 'galactic',
  gameRounds: 3,
  gameMode: 'easy',
  forfeitDuration: 30,
  edgeMode: false,
  edgeLives: 3,
  hiloMode: 'submission',
  hiloCycles: 1,
  hiloDeckSize: 1,
  hiloVibeRamp: 10,
  hiloLives: 3,
  hiloVibeTarget: 'both',
  hiloLoadedPots: false,
  hiloLastOrders: true,
  hiloForfeitLines: [],
  stlDifficulty: 'normal',
  stlForfeitCards: ['truth', 'dare', 'control', 'strip', 'drink', 'surrender'],
  soDifficulty: 'beginner',
  btdForfeits: [],
  btdMode: 'draw',
  btdGameMode: 'dealer',
  wiWinCondition: 'normal',
  wiSpellLimit: 5,
  diceVibeRule: 'lowest',
  diceKiwini: false,
  diceScript: null,   // scripted Kiwini test game (diceTest.js) — never set in a real session
  lcTimer: false,
  lcMinutes: 10,
  lcDeckSize: 2,
  lcReward: 'full',
  bsGridSize: 'standard',
  bsVibeMultiplier: 1.5,
  bsTurns: 'classic',
  bsMines: false,
  bsRoulette: false,
  snlMode: 'versus',
  snlBoardSize: 'standard',
  snlDensity: 'even',
  snlStakeMix: 'mixed',
  snlVibeScale: 'full',
  snlWinCondition: 'race',
  snlFinalRule: 'exact',
  snlPowerups: true,
  snlCoopBetray: false,
  snlForfeitCards: ['vibe', 'edge', 'task', 'surrender'],
  snlForfeitLines: [],
  snlAmbient: false,
  snlTapOut: false,
  snlAiList: false,
  snlVipersList: false,
  snlTier3Pct: 25,
  btdMasterList: false,
  btdTier3Pct: 25,
  unoSpecialPacks: [],
  wcPlanner: 'host',
  memMode: 'versus',
  memForfeitLines: [],
  memVibeDurations: [],
  memGridSize: '6x6',
  cqPublicMap: null,
  cqOwnership: null,
  cqDicePool: null,
  cqRoundCap: 10,
  cqBaseDice: 8,
  cqPlayerRoles: null,
  cqBotRoles: [],
  cqReckoningForfeitText: '',
  cqGameForfeitText: '',
  vibeModes: { host: 'random', guest: 'random', guest2: 'random' },
  vibeTempo: { host: 1, guest: 1, guest2: 1 },
};

export function reset() {
  state.sessionId = null;
  state.role = null;
  state.hostName = null;
  state.guestName = null;
  state.guest2Name = null;
  state.playerCount = 2;
  state.seed = null;
  state.startAt = null;
  state.myFinal = null;
  state.oppFinal = null;
  state.myVibeResidual = 0;
  state.oppVibeResidual = 0;
  state.forfeitAlreadyResolved = false;
  state.devMode = false;
  state.devPreselect = 'splitloot';
  state.gameType = 'galactic';
  state.gameRounds = 3;
  state.gameMode = 'easy';
  state.forfeitDuration = 30;
  state.edgeMode = false;
  state.edgeLives = 3;
  state.hiloMode = 'submission';
  state.hiloCycles = 1;
  state.hiloDeckSize = 1;
  state.hiloVibeRamp = 10;
  state.hiloLives = 3;
  state.hiloVibeTarget = 'both';
  state.hiloLoadedPots = false;
  state.hiloLastOrders = true;
  state.hiloForfeitLines = [];
  state.stlDifficulty = 'normal';
  state.stlForfeitCards = ['truth', 'dare', 'control', 'strip', 'drink', 'surrender'];
  state.soDifficulty = 'beginner';
  state.btdForfeits = [];
  state.btdMode = 'draw';
  state.btdGameMode = 'dealer';
  state.wiWinCondition = 'normal';
  state.wiSpellLimit = 5;
  state.diceVibeRule = 'lowest';
  state.diceKiwini = false;
  state.diceScript = null;
  state.lcTimer = false;
  state.lcMinutes = 10;
  state.lcDeckSize = 2;
  state.lcReward = 'full';
  state.bsGridSize = 'standard';
  state.bsVibeMultiplier = 1.5;
  state.bsTurns = 'classic';
  state.bsMines = false;
  state.bsRoulette = false;
  state.snlMode = 'versus';
  state.snlBoardSize = 'standard';
  state.snlDensity = 'even';
  state.snlStakeMix = 'mixed';
  state.snlVibeScale = 'full';
  state.snlWinCondition = 'race';
  state.snlFinalRule = 'exact';
  state.snlPowerups = true;
  state.snlCoopBetray = false;
  state.snlForfeitCards = ['vibe', 'edge', 'task', 'surrender'];
  state.snlForfeitLines = [];
  state.snlAmbient = false;
  state.snlTapOut = false;
  state.snlAiList = false;
  state.snlVipersList = false;
  state.snlTier3Pct = 25;
  state.btdMasterList = false;
  state.btdTier3Pct = 25;
  state.wcPlanner = 'host';
  state.memMode = 'versus';
  state.memForfeitLines = [];
  state.memVibeDurations = [];
  state.memGridSize = '6x6';
  state.cqPublicMap = null;
  state.cqOwnership = null;
  state.cqDicePool = null;
  state.cqRoundCap = 10;
  state.cqBaseDice = 8;
  state.cqPlayerRoles = null;
  state.cqBotRoles = [];
  state.cqReckoningForfeitText = '';
  state.cqGameForfeitText = '';
  state.vibeModes = { host: 'random', guest: 'random', guest2: 'random' };
  state.vibeTempo = { host: 1, guest: 1, guest2: 1 };
}
