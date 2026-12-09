import { socket } from '../net/socket.js';
import { state } from '../state.js';
import { navigate } from '../main.js';
import { MSG } from '../shared/messages.js';
import * as haptics from '../haptics.js';
import { makeRng, rngInt } from '../game/seededRng.js';
import {
  ISLANDS, WIZARD_POS, SPELL_CARDS,
  createGameState, resolveDestinations, moveWizardAfterTurn, planTowerFight,
  collectIslandCard, addCardToPlayer, discardFromInventory,
  startBattle, startGroupWizardBattle, doBattleRound, reduceWizardStat, retreatFromBattle,
  drawWizardSpell, checkWinCondition, redealIslands, applyInventorySync, applyHandRemoval, battlesAreEndless,
  lureLevel, decideWizardAction,
  getAttack, getDefence, getMaxStamina, getArmourCount,
} from '../game/wizardIslandGame.js';
import { initVibeModeBar } from '../vibeModeBar.js';

export function renderWizardIsland(root) {
  const has3 = state.playerCount === 3 && !!state.guest2Name;
  const myKey = state.role === 'host' ? 'A' : state.role === 'guest' ? 'B' : 'C';
  const ALL_KEYS = has3 ? ['A', 'B', 'C'] : ['A', 'B'];
  const otherKeys = ALL_KEYS.filter(k => k !== myKey);
  // oppKey: "the" other player — exactly correct for 2-player games (the only opponent),
  // and used as a reasonable single stand-in wherever 3-player code hasn't been fully
  // generalized to address both other players individually.
  const oppKey = otherKeys[0];

  const rng = makeRng(state.seed);
  const gs = createGameState(state.seed, rng, state.hostName, state.guestName, has3 ? state.guest2Name : undefined);

  // ── Styles ───────────────────────────────────────────────────────────────
  document.getElementById('wi-styles')?.remove();
  const styleEl = document.createElement('style');
  styleEl.id = 'wi-styles';
  styleEl.textContent = `
    #wi-hud { background: linear-gradient(180deg,#160d24,#0d0816) !important; border-bottom: 1px solid #3a2458 !important; }
    .wi-hud-panel { flex: 1; min-width: 110px; padding: 4px 8px; border: 1px solid #333; border-radius: 9px; background: rgba(255,255,255,0.025); font-size: 11px; }
    .wi-hud-wiz { flex: 0 1 150px; text-align: center; border-color: #6b3a9c; background: radial-gradient(circle at 50% 0%, rgba(150,60,230,0.22), rgba(20,8,34,0.6)); }
    .wi-chip { display: inline-flex; align-items: center; gap: 3px; padding: 1px 6px; border: 1px solid; border-radius: 10px; background: rgba(0,0,0,0.35); font-size: 11px; line-height: 1.4; }
    .wi-chip b { color: #fff; }
    #wi-hand { background: linear-gradient(0deg,#0a0612,#120a1e) !important; }
    .wi-hand-card { position: relative; flex: 0 0 auto; width: 56px; height: 76px; border-radius: 8px; border: 2px solid; background-size: cover; background-position: center 30%; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 2px; padding: 3px 2px 5px; cursor: pointer; box-shadow: 0 3px 8px rgba(0,0,0,0.6); transition: transform .12s; }
    .wi-hand-card:hover { transform: translateY(-4px); }
    .wi-hand-star { position: absolute; top: 2px; right: 4px; color: #ffd86a; font-size: 11px; text-shadow: 0 0 4px #000; }
    .wi-box { background: linear-gradient(180deg,#1a1028,#0e0a18); border: 1px solid #4a2e72; border-radius: 16px; padding: 18px; max-width: 370px; width: 92%; max-height: 86vh; overflow-y: auto; box-shadow: 0 10px 40px rgba(0,0,0,0.6), 0 0 30px rgba(120,40,200,0.15); }
    .wi-bigcard { position: relative; margin: 0 auto; width: 200px; height: 270px; border: 3px solid; border-radius: 14px; background-size: cover; background-position: center 30%; display: flex; flex-direction: column; justify-content: flex-end; padding: 12px; box-shadow: 0 8px 24px rgba(0,0,0,0.7); }
    .wi-bigcard-type { position: absolute; top: 8px; left: 8px; font-size: 10px; font-weight: bold; letter-spacing: 1px; padding: 2px 7px; border: 1px solid; border-radius: 10px; background: rgba(0,0,0,0.65); }
    .wi-bigcard-value { font-size: 34px; font-weight: 900; color: #fff; text-align: center; text-shadow: 0 2px 6px #000; line-height: 1; }
    .wi-bigcard-name { font-size: 14px; font-weight: bold; text-align: center; margin-top: 4px; text-shadow: 0 1px 3px #000; }
    .wi-bigcard-desc { font-size: 11px; color: #ddd; text-align: center; margin-top: 6px; line-height: 1.4; }
    .wi-drop-grid { display: flex; gap: 6px; justify-content: center; flex-wrap: wrap; }
    .wi-isl-btn { font-size: 12px !important; padding: 5px 9px !important; min-width: 52px; border-width: 1.5px !important; background: #150e22 !important; }
    .wi-wiz-btn { border-color: #ff5a6a !important; color: #ffb0b8 !important; background: linear-gradient(180deg,#3a0f1e,#1e0812) !important; }
    .wi-rules-list div { font-size: 11.5px; color: #bbb; line-height: 1.5; padding: 4px 0; border-bottom: 1px solid #241a34; }
    .wi-roll-btn { font-size: 15px !important; padding: 9px 26px !important; background: linear-gradient(180deg,#7a3ad0,#4a1c8c) !important; border-color: #b080ff !important; color: #fff !important; box-shadow: 0 0 16px rgba(150,70,255,0.45); }
    .wi-battle { border-color: #7a1830 !important; }
    .wi-battle-title { font-size: 16px; font-weight: bold; color: #ff7080; text-align: center; margin-bottom: 4px; }
    .wi-battle-rule { font-size: 10.5px; color: #998; text-align: center; margin-bottom: 10px; line-height: 1.4; }
    .wi-fighters { display: flex; gap: 6px; align-items: stretch; margin-bottom: 10px; }
    .wi-fighters-3 .wi-fighter { min-width: 0; }
    .wi-fighter { flex: 1; border: 1.5px solid; border-radius: 10px; padding: 6px; background: rgba(0,0,0,0.35); font-size: 11px; }
    .wi-fighter-name { font-weight: bold; font-size: 12px; margin-bottom: 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .wi-fighter-stats { display: flex; gap: 3px; flex-wrap: wrap; margin-bottom: 3px; }
    .wi-fighter-row { margin-top: 2px; color: #aaa; }
    .wi-vs-big { align-self: center; font-weight: 900; color: #ff4060; font-size: 13px; text-shadow: 0 0 8px rgba(255,40,80,0.6); }
    .wi-pips { letter-spacing: 1px; font-size: 11px; }
    .wi-pips i { font-style: normal; color: #3a2a2a; }
    .wi-pips i.on { color: #ff6a7a; }
    .wi-exchange { background: rgba(0,0,0,0.4); border: 1px solid #2c2040; border-radius: 10px; padding: 8px; }
    .wi-exchange-empty { text-align: center; color: #887; font-size: 12px; padding: 16px 8px; }
    .wi-exchange-title { font-size: 10px; letter-spacing: 1px; color: #776; text-transform: uppercase; margin-bottom: 4px; }
    .wi-swing { display: grid; grid-template-columns: 1fr 38px 18px 38px 1fr 44px; align-items: center; gap: 4px; padding: 4px 0; font-size: 11px; }
    .wi-swing-skip { display: block; color: #887; font-style: italic; text-align: center; }
    .wi-swing-name { font-weight: bold; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .wi-die { display: inline-flex; align-items: center; justify-content: center; width: 34px; height: 34px; border-radius: 8px; font-size: 16px; font-weight: 900; color: #1a0e00; background: linear-gradient(145deg,#fff6dc,#d8c08a); box-shadow: inset 0 -3px 0 rgba(0,0,0,0.2), 0 2px 5px rgba(0,0,0,0.5); }
    .wi-die-def { background: linear-gradient(145deg,#e2efff,#8aa8d8); color: #04122a; }
    .wi-die.rolling { animation: wiDieRoll .18s linear infinite; }
    .wi-vs { text-align: center; color: #665; font-size: 10px; }
    .wi-result { font-weight: 900; font-size: 11px; text-align: center; border-radius: 6px; padding: 3px 0; transition: opacity .2s; }
    .wi-result.hit { background: #8a1020; color: #fff; }
    .wi-result.miss { background: #1e2430; color: #889; }
    .wi-result.pop { animation: wiPop .35s ease-out; }
    .wi-history { margin-top: 6px; font-size: 10px; color: #776; }
    .wi-history summary { cursor: pointer; }
    .wi-history div { padding: 2px 0; }
    .wi-wait { font-size: 12px; color: #889; }
    .wi-banner { font-size: 14px; font-weight: bold; color: #ccc; padding: 6px; border-radius: 8px; background: rgba(255,255,255,0.05); }
    .wi-banner.win { color: #5fd99a; background: rgba(40,160,90,0.15); }
    .wi-banner.lose { color: #ff6a6a; background: rgba(180,30,40,0.15); }
    .wi-box.shake { animation: wiShake .35s; }
    .wi-mercy { position: fixed; right: 14px; bottom: 150px; z-index: 300; font-size: 16px !important; padding: 12px 20px !important; border-radius: 30px !important; color: #fff !important; background: linear-gradient(180deg,#6a2a9a,#3a0f5e) !important; border: 2px solid #d090ff !important; box-shadow: 0 0 20px rgba(200,100,255,0.6); animation: wiMercy 1.6s ease-in-out infinite; }
    @keyframes wiDieRoll { 0% { transform: rotate(0deg) scale(1); } 50% { transform: rotate(12deg) scale(1.08); } 100% { transform: rotate(-8deg) scale(1); } }
    @keyframes wiPop { 0% { transform: scale(0.4); } 70% { transform: scale(1.25); } 100% { transform: scale(1); } }
    @keyframes wiShake { 0%,100% { transform: translateX(0); } 20% { transform: translateX(-7px); } 40% { transform: translateX(6px); } 60% { transform: translateX(-4px); } 80% { transform: translateX(3px); } }
    @keyframes wiMercy { 0%,100% { box-shadow: 0 0 14px rgba(200,100,255,0.5); } 50% { box-shadow: 0 0 30px rgba(230,140,255,0.95); } }
  `;
  document.head.appendChild(styleEl);

  // ── Layout ───────────────────────────────────────────────────────────────
  root.innerHTML = `
    <div id="wi-root" style="position:fixed;inset:0;display:flex;flex-direction:column;background:#0a0a14;color:#e8dfc8;font-family:inherit;overflow:hidden;z-index:50;">
      <div id="wi-hud" style="display:flex;gap:6px;padding:6px 10px;background:#111;border-bottom:1px solid #2a2a3a;flex-shrink:0;align-items:stretch;flex-wrap:wrap;min-height:fit-content;"></div>
      <div id="wi-board-wrap" style="position:relative;flex:1;min-height:0;overflow:hidden;">
        <canvas id="wi-canvas" style="position:absolute;inset:0;display:block;"></canvas>
        <div id="wi-rules" style="position:absolute;left:6px;top:6px;width:128px;max-height:calc(100% - 12px);overflow:hidden;display:flex;flex-direction:column;gap:4px;pointer-events:none;z-index:6;"></div>
        <div id="wi-status" style="position:absolute;top:8px;left:50%;transform:translateX(-50%);background:rgba(0,0,0,0.75);padding:5px 14px;border-radius:20px;font-size:13px;pointer-events:none;white-space:nowrap;max-width:90%;text-align:center;"></div>
      </div>
      <div id="wi-hand" style="flex-shrink:0;background:#0d0d18;border-top:1px solid #2a2a3a;padding:6px 8px;display:flex;gap:6px;align-items:center;overflow-x:auto;min-height:fit-content;"></div>
      <div id="wi-actions" style="padding:8px;display:flex;gap:6px;justify-content:center;background:#111;border-top:1px solid #2a2a3a;flex-shrink:0;flex-wrap:wrap;min-height:fit-content;align-items:center;"></div>
      <div id="wi-overlay" style="display:none;position:fixed;inset:0;background:rgba(0,0,0,0.88);z-index:100;align-items:center;justify-content:center;"></div>
      <div id="wi-popup" style="display:none;position:fixed;inset:0;background:rgba(0,0,0,0.7);z-index:150;align-items:center;justify-content:center;"></div>
    </div>`;

  const vibeModeBarInstance = initVibeModeBar(root.querySelector('#wi-root'));

  const canvas = root.querySelector('#wi-canvas');
  const ctx = canvas.getContext('2d');
  const overlay = root.querySelector('#wi-overlay');
  const popup = root.querySelector('#wi-popup');

  // ── Canvas / board drawing ────────────────────────────────────────────────
  const BOARD_ISLAND_POS = [
    [0.50, 0.11],  // 0 Sandy Beach   — top
    [0.76, 0.22],  // 1 Volcano Peak  — upper-right
    [0.84, 0.49],  // 2 Rocky Desert  — right
    [0.75, 0.77],  // 3 Dark Earth    — lower-right
    [0.50, 0.88],  // 4 Green Forest  — bottom
    [0.23, 0.77],  // 5 Dark Swamp    — lower-left
    [0.15, 0.49],  // 6 Flower Forest — left
    [0.23, 0.22],  // 7 Gray Peaks    — upper-left
  ];
  const TOWER_POS = [0.50, 0.50];

  const ISLAND_ICONS = ['🏖', '🌋', '🏜', '🌑', '🌲', '🌿', '🌸', '⛰'];

  // Per-player token/HUD color.
  const TOKEN_COLOR = { A: '#4a9eff', B: '#ff6b4a', C: '#7ee08a' };

  const CARD_TYPE_ICON  = { attack: '⚔', defence: '🛡', stamina: '❤', armour: '🧥', spell: '🔮' };
  const CARD_TYPE_COLOR = { attack: '#ff6a5a', defence: '#5aa8ff', stamina: '#ffa04a', armour: '#d8d2c0', spell: '#c77dff' };
  const CARD_TYPE_NAME  = { attack: 'ATTACK', defence: 'DEFENCE', stamina: 'STAMINA', armour: 'ARMOUR', spell: 'SPELL' };
  const CARD_ART = {
    attack: '/wizardisland/back-attack.jpg', defence: '/wizardisland/back-defence.jpg',
    stamina: '/wizardisland/back-stamina.jpg', armour: '/wizardisland/back-armour.jpg',
    spell: '/wizardisland/back-spell.jpg',
  };

  function cardValueLabel(card) {
    if (card.type === 'attack' || card.type === 'defence' || card.type === 'stamina') return '+' + card.value;
    if (card.type === 'armour') return card.value > 0 ? '+1' : '0';
    return '';
  }
  function lighten(hex, amt = 0.4) {
    const n = parseInt(hex.slice(1), 16);
    let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    r = Math.round(r + (255 - r) * amt);
    g = Math.round(g + (255 - g) * amt);
    b = Math.round(b + (255 - b) * amt);
    return `rgb(${r},${g},${b})`;
  }

  const boardImg = new Image();
  boardImg.src = '/wizard-island-board.jpg';
  boardImg.onload = () => drawBoard();
  const artImg = {};
  Object.entries(CARD_ART).forEach(([type, src]) => {
    const img = new Image();
    img.src = src;
    img.onload = () => drawBoard();
    artImg[type] = img;
  });

  // ── Token animation ──────────────────────────────────────────────────────
  // Fractional board positions for each player token (animated). Everyone starts at
  // the tower.
  const tok = {
    A: { fx: 0.44, fy: 0.56 },
    B: { fx: 0.56, fy: 0.56 },
    ...(has3 ? { C: { fx: 0.50, fy: 0.44 } } : {}),
  };
  let pendingDest = null;   // island/wizard I've picked but others haven't yet
  let animRafId = null;
  let hoverTarget = null;   // island index / 'wizard' under the pointer while choosing

  // Per-key offset so 2 or 3 tokens sharing a space don't fully overlap.
  const TOKEN_OFFSET = has3
    ? { A: [-0.040, 0.030], B: [0.040, 0.030], C: [0, 0.058] }
    : { A: [-0.040, 0.040], B: [0.040, 0.040] };

  function destFrac(key, dest) {
    const [ox, oy] = TOKEN_OFFSET[key];
    // Attacking the wizard means walking to the island he's on.
    if (dest === 'wizard') dest = gs.wizard.island;
    if (dest === null || dest === undefined) return [TOWER_POS[0] + ox, TOWER_POS[1] + 0.07 + oy * 0.4];
    const [fx, fy] = BOARD_ISLAND_POS[dest];
    return [fx + ox, fy + oy];
  }

  function snapTokens() {
    ALL_KEYS.forEach(k => {
      const [fx, fy] = destFrac(k, gs.players[k].island);
      tok[k].fx = fx; tok[k].fy = fy;
    });
  }

  function animateTokens(destA, destB, destC, onDone) {
    if (animRafId) { cancelAnimationFrame(animRafId); animRafId = null; }
    const dests = { A: destA, B: destB, C: destC };
    const targets = {}; const starts = {};
    ALL_KEYS.forEach(k => { targets[k] = destFrac(k, dests[k]); starts[k] = [tok[k].fx, tok[k].fy]; });
    const t0 = performance.now();
    const dur = 700;
    function step(now) {
      const p = Math.min(1, (now - t0) / dur);
      const e = 1 - Math.pow(1 - p, 3);  // cubic ease-out
      const hop = Math.sin(p * Math.PI) * 0.03;
      ALL_KEYS.forEach(k => {
        tok[k].fx = starts[k][0] + (targets[k][0] - starts[k][0]) * e;
        tok[k].fy = starts[k][1] + (targets[k][1] - starts[k][1]) * e - hop;
      });
      drawBoard();
      if (p < 1) { animRafId = requestAnimationFrame(step); }
      else { animRafId = null; snapTokens(); if (onDone) onDone(); }
    }
    animRafId = requestAnimationFrame(step);
  }

  // The wizard glides between islands in a high arc, trailing dark sparks.
  let wizPos = null;          // [fx, fy] while animating, otherwise null (use his island)
  const wizTrail = [];        // recent positions for the spark trail
  function wizardIslandFrac(island) {
    const [fx, fy] = BOARD_ISLAND_POS[island];
    return [fx, fy - 0.085];
  }
  function animateWizard(from, to, onDone) {
    if (from === to || from === null || to === null) { onDone(); return; }
    const [sx, sy] = wizardIslandFrac(from);
    const [ex, ey] = wizardIslandFrac(to);
    const t0 = performance.now();
    const dur = 1100;
    function step(now) {
      const p = Math.min(1, (now - t0) / dur);
      const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;  // ease in-out
      const lift = Math.sin(p * Math.PI) * 0.12;
      wizPos = [sx + (ex - sx) * e, sy + (ey - sy) * e - lift];
      wizTrail.push({ fx: wizPos[0], fy: wizPos[1], t: now });
      drawBoard();
      if (p < 1) requestAnimationFrame(step);
      else { wizPos = null; drawBoard(); onDone(); }
    }
    requestAnimationFrame(step);
  }

  // ── roundRect helper (Safari 15 compat) ──────────────────────────────────
  function rrect(x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) { ctx.roundRect(x, y, w, h, r); }
    else {
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    }
  }

  // Draw an image to fill a box (like CSS background-size: cover).
  function drawCover(img, x, y, w, h) {
    const ir = img.naturalWidth / img.naturalHeight, br = w / h;
    let sw = img.naturalWidth, sh = img.naturalHeight, sx = 0, sy = 0;
    if (ir > br) { sw = sh * br; sx = (img.naturalWidth - sw) / 2; }
    else { sh = sw / br; sy = (img.naturalHeight - sh) * 0.35; }
    ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  }

  function cardSize(sz) { return { cw: sz * 0.104, ch: sz * 0.142 }; }

  function drawIslandCard(i, cx, cy, sz, t) {
    const isl = gs.islands[i];
    const card = isl.card;
    const locked = isl.locked;
    const hovered = hoverTarget === i && canChoose() && !locked;
    const picked = pendingDest === i;
    const scale = hovered ? 1.08 : 1;
    let { cw, ch } = cardSize(sz);
    cw *= scale; ch *= scale;
    const cr = sz * 0.012;
    const x = cx - cw / 2, y = cy - ch / 2 - (hovered ? sz * 0.006 : 0);

    ctx.save();

    // Dark-magic glow: how strongly this card pulls the wizard.
    const lvl = card && !locked ? lureLevel(card) : 0;
    if (lvl > 0) {
      const pulse = 0.7 + 0.3 * Math.sin(t / (380 - lvl * 60) + i * 1.7);
      ctx.save();
      ctx.shadowColor = `rgba(190, 60, 255, ${0.35 + lvl * 0.18})`;
      ctx.shadowBlur = sz * (0.008 + lvl * 0.014) * pulse;
      rrect(x, y, cw, ch, cr);
      ctx.fillStyle = 'rgba(120, 30, 180, 0.9)';
      ctx.fill();
      ctx.restore();
    }

    if (hovered || picked) {
      ctx.save();
      ctx.shadowColor = picked ? TOKEN_COLOR[myKey] : '#ffd86a';
      ctx.shadowBlur = sz * 0.03;
      rrect(x - 2, y - 2, cw + 4, ch + 4, cr + 2);
      ctx.strokeStyle = picked ? TOKEN_COLOR[myKey] : '#ffd86a';
      ctx.lineWidth = sz * 0.005;
      ctx.stroke();
      ctx.restore();
    }

    if (card) {
      const col = CARD_TYPE_COLOR[card.type] ?? '#f0c040';
      // Card shadow
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.7)';
      ctx.shadowBlur = sz * 0.015;
      ctx.shadowOffsetY = sz * 0.006;
      rrect(x, y, cw, ch, cr);
      ctx.fillStyle = '#120c1c';
      ctx.fill();
      ctx.restore();

      // Card-back art for its type (only the type is public, not the exact card)
      ctx.save();
      rrect(x, y, cw, ch, cr);
      ctx.clip();
      const img = artImg[card.type];
      if (img && img.complete && img.naturalWidth) drawCover(img, x, y, cw, ch);
      else { ctx.fillStyle = '#24243a'; ctx.fillRect(x, y, cw, ch); }
      // Darken the lower part for the label
      const g = ctx.createLinearGradient(0, y + ch * 0.55, 0, y + ch);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(0,0,0,0.88)');
      ctx.fillStyle = g;
      ctx.fillRect(x, y, cw, ch);
      ctx.restore();

      // Type label
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = col;
      ctx.font = `bold ${ch * 0.105}px sans-serif`;
      ctx.fillText(CARD_TYPE_NAME[card.type] ?? '?', cx, y + ch * 0.88);
      ctx.font = `${ch * 0.17}px sans-serif`;
      ctx.fillText(CARD_TYPE_ICON[card.type] ?? '', cx, y + ch * 0.72);

      // Gold-and-type double border
      rrect(x, y, cw, ch, cr);
      ctx.strokeStyle = '#1a1206';
      ctx.lineWidth = Math.max(2, sz * 0.006);
      ctx.stroke();
      rrect(x, y, cw, ch, cr);
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(1.2, sz * 0.0028);
      ctx.stroke();
    } else {
      // Empty slot
      rrect(x, y, cw, ch, cr);
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.fill();
      ctx.setLineDash([sz * 0.009, sz * 0.007]);
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = Math.max(1, sz * 0.0022);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Island-number badge
    const br = sz * 0.016;
    const bx = x + br * 0.9, by = y + br * 0.9;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(10,6,18,0.9)';
    ctx.fill();
    ctx.strokeStyle = '#e6c46a'; ctx.lineWidth = Math.max(1, sz * 0.002); ctx.stroke();
    ctx.fillStyle = '#f5e6b8';
    ctx.font = `bold ${br * 1.2}px sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(i + 1), bx, by + br * 0.05);

    // Orbiting sparks, one per glow level
    for (let s = 0; s < lvl; s++) {
      const a = t / 700 + (s * Math.PI * 2) / lvl + i;
      const sx = cx + Math.cos(a) * cw * 0.62;
      const sy = cy + Math.sin(a) * ch * 0.58;
      const rr = sz * (0.004 + 0.002 * Math.sin(t / 150 + s));
      const sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, rr * 3);
      sg.addColorStop(0, 'rgba(240,200,255,1)');
      sg.addColorStop(0.4, 'rgba(190,70,255,0.8)');
      sg.addColorStop(1, 'rgba(120,0,200,0)');
      ctx.fillStyle = sg;
      ctx.beginPath(); ctx.arc(sx, sy, rr * 3, 0, Math.PI * 2); ctx.fill();
    }

    if (locked) {
      rrect(x, y, cw, ch, cr);
      ctx.fillStyle = 'rgba(8,8,12,0.72)';
      ctx.fill();
      ctx.strokeStyle = '#8a2020';
      ctx.lineWidth = sz * 0.006;
      ctx.beginPath();
      ctx.moveTo(x + cw * 0.2, y + ch * 0.25); ctx.lineTo(x + cw * 0.8, y + ch * 0.75);
      ctx.moveTo(x + cw * 0.8, y + ch * 0.25); ctx.lineTo(x + cw * 0.2, y + ch * 0.75);
      ctx.stroke();
    }
    ctx.restore();
  }

  // The Dark Wizard: hooded robe, tall hat, glowing eyes and a staff with a green orb
  // (matching the crystal on the tower). r is roughly his half-height.
  function drawWizardFigure(x, y, r, t, angry) {
    const bob = Math.sin(t / 480) * r * 0.07;
    y += bob;
    ctx.save();

    // Ground shadow
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(x, y + r * 1.05 - bob, r * 0.8, r * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Aura
    const pulse = 0.85 + 0.15 * Math.sin(t / 300);
    const aura = ctx.createRadialGradient(x, y, r * 0.2, x, y, r * 1.9 * pulse);
    aura.addColorStop(0, angry ? 'rgba(255,40,80,0.55)' : 'rgba(170,40,255,0.5)');
    aura.addColorStop(1, 'rgba(80,0,140,0)');
    ctx.fillStyle = aura;
    ctx.beginPath(); ctx.arc(x, y, r * 1.9 * pulse, 0, Math.PI * 2); ctx.fill();

    // Staff
    ctx.strokeStyle = '#5a3a1e';
    ctx.lineWidth = r * 0.11;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + r * 0.62, y + r * 1.0);
    ctx.lineTo(x + r * 0.78, y - r * 0.95);
    ctx.stroke();
    const orbG = ctx.createRadialGradient(x + r * 0.8, y - r * 1.05, 0, x + r * 0.8, y - r * 1.05, r * 0.28);
    orbG.addColorStop(0, '#eafff4');
    orbG.addColorStop(0.45, '#3dffa8');
    orbG.addColorStop(1, 'rgba(0,160,90,0)');
    ctx.fillStyle = orbG;
    ctx.beginPath(); ctx.arc(x + r * 0.8, y - r * 1.05, r * 0.28 * pulse, 0, Math.PI * 2); ctx.fill();

    // Robe
    const robe = ctx.createLinearGradient(x, y - r * 0.4, x, y + r);
    robe.addColorStop(0, '#3a1260');
    robe.addColorStop(1, '#12041f');
    ctx.fillStyle = robe;
    ctx.beginPath();
    ctx.moveTo(x - r * 0.18, y - r * 0.35);
    ctx.quadraticCurveTo(x - r * 0.5, y + r * 0.3, x - r * 0.68, y + r * 1.0);
    ctx.quadraticCurveTo(x, y + r * 1.12, x + r * 0.68, y + r * 1.0);
    ctx.quadraticCurveTo(x + r * 0.5, y + r * 0.3, x + r * 0.18, y - r * 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#7a3ab8'; ctx.lineWidth = r * 0.05; ctx.stroke();
    // Belt with rune
    ctx.fillStyle = '#c99a2e';
    ctx.fillRect(x - r * 0.36, y + r * 0.32, r * 0.72, r * 0.08);

    // Hood (face shadow)
    ctx.fillStyle = '#08020e';
    ctx.beginPath(); ctx.arc(x, y - r * 0.38, r * 0.27, 0, Math.PI * 2); ctx.fill();
    // Eyes
    ctx.shadowColor = angry ? '#ff3050' : '#ff4dff';
    ctx.shadowBlur = r * 0.3;
    ctx.fillStyle = angry ? '#ff5a6e' : '#ff8cff';
    ctx.beginPath();
    ctx.arc(x - r * 0.09, y - r * 0.38, r * 0.045, 0, Math.PI * 2);
    ctx.arc(x + r * 0.09, y - r * 0.38, r * 0.045, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Hat: brim + bent cone
    ctx.fillStyle = '#2a0c48';
    ctx.beginPath();
    ctx.ellipse(x, y - r * 0.58, r * 0.5, r * 0.11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x - r * 0.3, y - r * 0.6);
    ctx.quadraticCurveTo(x - r * 0.12, y - r * 1.25, x + r * 0.32, y - r * 1.52);
    ctx.quadraticCurveTo(x + r * 0.08, y - r * 1.05, x + r * 0.3, y - r * 0.6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#7a3ab8'; ctx.lineWidth = r * 0.04; ctx.stroke();
    // Stars on the hat
    ctx.fillStyle = '#f4d35e';
    [[-0.04, -0.85, 0.05], [0.1, -1.12, 0.035]].forEach(([dx, dy, s]) => {
      ctx.beginPath(); ctx.arc(x + r * dx, y + r * dy, r * s, 0, Math.PI * 2); ctx.fill();
    });
    ctx.restore();
  }

  let LW = 0, LH = 0;   // logical (CSS pixel) dimensions; canvas backing store is DPR-scaled
  function resizeCanvas() {
    const c = canvas.parentElement;
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth, h = c.clientHeight;
    if (!w || !h) return;
    LW = w; LH = h;
    canvas.width = Math.round(LW * dpr);
    canvas.height = Math.round(LH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);   // draw in CSS pixels, render at device resolution
    snapTokens();
    drawBoard();
    positionRulesPanel();
  }
  const boardWrap = root.querySelector('#wi-board-wrap');
  const resizeObs = (typeof ResizeObserver !== 'undefined') ? new ResizeObserver(() => resizeCanvas()) : null;
  if (resizeObs) resizeObs.observe(boardWrap);

  // ── Click-to-move directly on the board ────────────────────────────────────
  function boardHitTest(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left, y = clientY - rect.top;
    const sz = Math.min(LW, LH);
    // The wizard himself, then the tower — both mean "attack the wizard".
    if (!gs.wizard.defeated && gs.wizard.island !== null) {
      const [wfx, wfy] = wizardIslandFrac(gs.wizard.island);
      const [wx, wy] = boardPx(wfx, wfy - 0.01);
      if (Math.hypot(x - wx, y - wy) <= sz * 0.045) return 'wizard';
    }
    const [tx, ty] = boardPx(TOWER_POS[0], TOWER_POS[1]);
    if (Math.hypot(x - tx, y - ty) <= sz * 0.1) return 'wizard';
    const { cw, ch } = cardSize(sz);
    for (let i = 0; i < BOARD_ISLAND_POS.length; i++) {
      const [px, py] = boardPx(BOARD_ISLAND_POS[i][0], BOARD_ISLAND_POS[i][1]);
      if (x >= px - cw / 2 && x <= px + cw / 2 && y >= py - ch / 2 && y <= py + ch / 2) return i;
    }
    return null;
  }
  function canChoose() { return gs.phase === 'choosing' && !gs.players[myKey].choiceSubmitted; }
  function canAttackWizard() { return !gs.wizard.defeated && getMaxStamina(gs.players[myKey]) > 0; }
  function onBoardClick(e) {
    if (!canChoose()) return;
    const hit = boardHitTest(e.clientX, e.clientY);
    if (hit === null) return;
    if (hit === 'wizard' && !canAttackWizard()) { setStatus('You need at least 1 stamina to attack the Dark Wizard.'); return; }
    if (hit !== 'wizard' && gs.islands[hit].locked) return;
    submitChoice(hit);
  }
  function onBoardHover(e) {
    const hit = canChoose() ? boardHitTest(e.clientX, e.clientY) : null;
    const choosable = (hit === 'wizard' && canAttackWizard()) || (typeof hit === 'number' && !gs.islands[hit].locked);
    hoverTarget = choosable ? hit : null;
    canvas.style.cursor = choosable ? 'pointer' : 'default';
  }
  function onBoardLeave() { hoverTarget = null; }
  canvas.addEventListener('click', onBoardClick);
  canvas.addEventListener('mousemove', onBoardHover);
  canvas.addEventListener('mouseleave', onBoardLeave);

  function boardPx(fx, fy) {
    const sz = Math.min(LW, LH);
    const ox = (LW - sz) / 2;
    const oy = (LH - sz) / 2;
    return [ox + fx * sz, oy + fy * sz];
  }

  // Premonition (held spell): for a few turns I can see where the wizard is heading.
  let premonitionTurns = 0;

  function drawBoard(now) {
    if (!LW || !LH) return;
    const t = now ?? performance.now();
    const width = LW, height = LH;
    const sz = Math.min(width, height);
    const ox = (width - sz) / 2, oy = (height - sz) / 2;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#05080f';
    ctx.fillRect(0, 0, width, height);

    // Board image + vignette
    if (boardImg.complete && boardImg.naturalWidth) {
      ctx.drawImage(boardImg, ox, oy, sz, sz);
    } else {
      const bg = ctx.createRadialGradient(width/2, height/2, 0, width/2, height/2, sz/2);
      bg.addColorStop(0, '#0e1a2e'); bg.addColorStop(1, '#060c14');
      ctx.fillStyle = bg; ctx.fillRect(ox, oy, sz, sz);
    }
    const vig = ctx.createRadialGradient(width/2, height/2, sz * 0.35, width/2, height/2, sz * 0.75);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = vig;
    ctx.fillRect(ox, oy, sz, sz);

    // Tower: glowing "attack" ring when it can be picked
    {
      const [tx, ty] = boardPx(TOWER_POS[0], TOWER_POS[1]);
      const choosing = canChoose() && canAttackWizard();
      const hov = hoverTarget === 'wizard';
      const picked = pendingDest === 'wizard';
      if (choosing || picked) {
        ctx.save();
        const p = 0.6 + 0.4 * Math.sin(t / 350);
        ctx.strokeStyle = picked ? TOKEN_COLOR[myKey] : hov ? '#ff5a5a' : `rgba(255,90,90,${0.25 + 0.25 * p})`;
        ctx.lineWidth = sz * (hov || picked ? 0.007 : 0.004);
        ctx.shadowColor = '#ff2040'; ctx.shadowBlur = sz * 0.02;
        ctx.beginPath(); ctx.arc(tx, ty, sz * 0.095, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
      ctx.save();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const label = gs.wizard.defeated ? '☠ The wizard is defeated' : '⚔ Attack the Wizard';
      ctx.font = `bold ${sz * 0.017}px sans-serif`;
      const lw = ctx.measureText(label).width + sz * 0.03, lh = sz * 0.03;
      rrect(tx - lw / 2, ty + sz * 0.105, lw, lh, lh / 2);
      ctx.fillStyle = 'rgba(12,4,20,0.82)'; ctx.fill();
      ctx.strokeStyle = hoverTarget === 'wizard' ? '#ff5a5a' : '#6b3a9c'; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = hoverTarget === 'wizard' ? '#ffb0b0' : '#d8b8f0';
      ctx.fillText(label, tx, ty + sz * 0.105 + lh / 2 + 1);
      ctx.restore();
    }

    // Island cards
    BOARD_ISLAND_POS.forEach(([fx, fy], i) => {
      const [px, py] = boardPx(fx, fy);
      drawIslandCard(i, px, py, sz, t);
    });

    // Premonition: mark the island the wizard is heading for
    if (premonitionTurns > 0 && !gs.wizard.defeated && gs.wizard.nextIsland !== null && gs.wizard.nextIsland !== undefined) {
      const [px, py] = boardPx(...BOARD_ISLAND_POS[gs.wizard.nextIsland]);
      ctx.save();
      ctx.setLineDash([sz * 0.01, sz * 0.008]);
      ctx.lineDashOffset = -t / 40;
      ctx.strokeStyle = '#d58cff';
      ctx.lineWidth = sz * 0.004;
      ctx.beginPath(); ctx.arc(px, py, sz * 0.085, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = `${sz * 0.03}px sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('👁', px + sz * 0.07, py + sz * 0.06);
      ctx.restore();
    }

    // My pending destination ghost
    if (pendingDest !== null) {
      const color = TOKEN_COLOR[myKey];
      const [pfx, pfy] = destFrac(myKey, pendingDest);
      const [gx, gy] = boardPx(pfx, pfy);
      const tr = sz * 0.03;
      ctx.save();
      ctx.globalAlpha = 0.4 + 0.15 * Math.sin(t / 250);
      ctx.beginPath(); ctx.arc(gx, gy, tr, 0, Math.PI*2);
      ctx.fillStyle = color; ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = sz * 0.003; ctx.stroke();
      ctx.restore();
    }

    // Player tokens
    ALL_KEYS.forEach(key => {
      const color = TOKEN_COLOR[key];
      const isMe = key === myKey;
      const bob = isMe && canChoose() ? Math.sin(t / 300) * sz * 0.004 : 0;
      const [px, py0] = boardPx(tok[key].fx, tok[key].fy);
      const py = py0 + bob;
      const tr = sz * (isMe ? 0.034 : 0.03);
      ctx.save();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

      ctx.globalAlpha = 0.45;
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.ellipse(px, py0 + tr * 0.95, tr * 0.85, tr * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      if (isMe) {
        ctx.shadowColor = color; ctx.shadowBlur = sz * 0.03;
        ctx.beginPath(); ctx.arc(px, py, tr + sz * 0.006, 0, Math.PI * 2);
        ctx.strokeStyle = '#fff'; ctx.lineWidth = sz * 0.004; ctx.stroke();
        ctx.shadowBlur = 0;
      }

      const g = ctx.createRadialGradient(px - tr * 0.3, py - tr * 0.35, tr * 0.1, px, py, tr);
      g.addColorStop(0, lighten(color, 0.5));
      g.addColorStop(1, color);
      ctx.beginPath(); ctx.arc(px, py, tr, 0, Math.PI * 2);
      ctx.fillStyle = g; ctx.fill();
      ctx.lineWidth = sz * 0.004; ctx.strokeStyle = '#fff'; ctx.stroke();

      ctx.fillStyle = '#fff';
      ctx.font = `bold ${tr * 1.05}px sans-serif`;
      ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 3;
      ctx.fillText(gs.players[key].name.charAt(0).toUpperCase(), px, py + tr * 0.04);
      ctx.restore();
    });

    // Dark wizard (drawn last so he stands over everything)
    if (!gs.wizard.defeated && gs.wizard.island !== null && gs.wizard.island >= 0) {
      // Spark trail from his last glide
      while (wizTrail.length && t - wizTrail[0].t > 600) wizTrail.shift();
      wizTrail.forEach(p => {
        const age = (t - p.t) / 600;
        const [sx, sy] = boardPx(p.fx, p.fy);
        ctx.fillStyle = `rgba(190,80,255,${0.6 * (1 - age)})`;
        ctx.beginPath(); ctx.arc(sx, sy + sz * 0.02, sz * 0.008 * (1 - age), 0, Math.PI * 2); ctx.fill();
      });
      const [wfx, wfy] = wizPos || wizardIslandFrac(gs.wizard.island);
      const [wx, wy] = boardPx(wfx, wfy);
      const hov = hoverTarget === 'wizard';
      drawWizardFigure(wx, wy, sz * (hov ? 0.046 : 0.04), t, gs.phase === 'battle');
    }
  }

  // Ambient animation (glows, sparks, bobbing) at ~30fps.
  let loopRafId = null, lastFrame = 0;
  function renderLoop(now) {
    loopRafId = requestAnimationFrame(renderLoop);
    if (document.hidden || now - lastFrame < 33) return;
    lastFrame = now;
    drawBoard(now);
  }
  loopRafId = requestAnimationFrame(renderLoop);

  window.addEventListener('resize', resizeCanvas);
  resizeCanvas();
  renderRulesPanel();

  // ── HUD ───────────────────────────────────────────────────────────────────
  function statChip(icon, val, col) {
    return `<span class="wi-chip" style="border-color:${col}55;color:${col};"><span>${icon}</span><b>${val}</b></span>`;
  }
  function pips(n, icon, col, max) {
    const shown = Math.min(n, max ?? 8);
    return `<span style="letter-spacing:-1px;color:${col};font-size:10px;">${icon.repeat(shown)}${n > shown ? `+${n - shown}` : ''}</span>`;
  }
  function playerPanel(k, align) {
    const p = gs.players[k];
    const isMe = k === myKey;
    const col = TOKEN_COLOR[k];
    return `
      <div class="wi-hud-panel" style="text-align:${align};border-color:${col}66;${isMe ? `box-shadow:inset 0 0 0 1px ${col}55;` : ''}">
        <div style="font-weight:bold;color:${col};font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(p.name)}${isMe ? ' <span style="color:#889;font-weight:normal;font-size:10px;">(you)</span>' : ''}</div>
        <div style="display:flex;gap:3px;flex-wrap:wrap;justify-content:${align === 'right' ? 'flex-end' : 'flex-start'};margin:3px 0;">
          ${statChip('⚔', getAttack(p), CARD_TYPE_COLOR.attack)}${statChip('🛡', getDefence(p), CARD_TYPE_COLOR.defence)}${statChip('❤', getMaxStamina(p), CARD_TYPE_COLOR.stamina)}
        </div>
        <div style="font-size:10px;color:#889;">🧥 ${getArmourCount(p) ? pips(getArmourCount(p), '▰', '#d8d2c0') : '<span style="color:#a55;">naked</span>'} · ${p.inventory.length}/${p.maxInventory} cards · 🔮${p.spells.length}</div>
      </div>`;
  }
  function updateHud() {
    const w = gs.wizard;
    const hud = root.querySelector('#wi-hud');
    const wizPanel = `
      <div class="wi-hud-panel wi-hud-wiz">
        ${w.defeated ? '<div style="color:#999;font-weight:bold;padding-top:8px;">☠ Defeated</div>' : `
          <div style="font-weight:bold;color:#d8b0ff;font-size:12px;">🧙 Dark Wizard</div>
          <div style="display:flex;gap:3px;justify-content:center;margin:3px 0;">
            ${statChip('⚔', w.attack, '#ff8a9a')}${statChip('🛡', w.defence, '#9ac0ff')}
          </div>
          <div style="font-size:10px;color:#a8a;">${w.armour > 0 ? `🧥 ${pips(w.armour, '▰', '#c77dff', 10)}` : '<span style="color:#ff5050;font-weight:bold;">ARMOUR BROKEN</span>'} · turn ${gs.turn}</div>
        `}
      </div>`;
    const others = otherKeys.map(k => playerPanel(k, 'right')).join('');
    hud.innerHTML = playerPanel(myKey, 'left') + wizPanel + others;
    renderHand();
  }

  // ── Active rules panel (rule-changing cards everyone can see) ───────────────
  // A spell changes the rules of the game if it takes effect "for the rest of
  // the game" (e.g. No Surrender, Endless Battle, Armour Burns, Naked Hit Edge…).
  function isRuleSpell(card) {
    return !!card && card.type === 'spell' && /rest of the game/i.test(card.description || '');
  }
  function addActiveRule(name, description, by) {
    if (!gs.activeRules) gs.activeRules = [];
    if (gs.activeRules.some(r => r.name === name)) return;
    gs.activeRules.push({ name, description, by: by || null });
    renderRulesPanel();
  }
  function positionRulesPanel() {
    const el = root.querySelector('#wi-rules');
    if (!el || !LW || !LH) return;
    const sz = Math.min(LW, LH);
    const ox = (LW - sz) / 2;
    // Tuck the panel into the letterbox just left of the board when there's room,
    // otherwise pin it to the far-left edge (overlay, click-through).
    el.style.left = Math.max(6, ox - 134) + 'px';
  }
  function renderRulesPanel() {
    const el = root.querySelector('#wi-rules');
    if (!el) return;
    const items = [
      { name: gs.modifier.name, description: gs.modifier.description, base: true },
      ...(gs.activeRules || []),
    ];
    el.innerHTML = items.map(it => `
      <div style="background:rgba(18,10,32,0.85);border:1px solid ${it.base ? '#5c3d8c' : '#9a5cd8'};border-radius:6px;padding:4px 6px;box-shadow:0 2px 8px rgba(0,0,0,0.4);">
        <div style="font-size:9px;font-weight:bold;letter-spacing:0.5px;color:${it.base ? '#c4a0e0' : '#e0b0ff'};line-height:1.15;">${it.base ? '🎲' : '📜'} ${esc(it.name)}</div>
        <div style="font-size:8px;color:#99a;line-height:1.25;margin-top:2px;">${esc(it.description)}</div>
        ${it.by ? `<div style="font-size:7px;color:#778;margin-top:1px;">— ${esc(it.by)}</div>` : ''}
      </div>`).join('');
    positionRulesPanel();
  }

  // ── Player hand (your collected cards) ─────────────────────────────────────
  const HAND_COLOR = CARD_TYPE_COLOR;

  // A hand card: the type's card-back art behind its value, with a short name.
  function makeHandCard(card, kind) {
    const col = CARD_TYPE_COLOR[card.type] ?? '#f0c040';
    const el = document.createElement('button');
    el.className = 'wi-hand-card';
    el.style.cssText = `border-color:${col};background-image:linear-gradient(180deg,rgba(0,0,0,0.15) 0%,rgba(0,0,0,0.2) 40%,rgba(5,3,10,0.92) 100%),url(${CARD_ART[card.type]});`;
    const detail = kind === 'spell' ? '🔮' : cardValueLabel(card);
    const name = card.type === 'armour' ? card.label : kind === 'spell' ? card.name : CARD_TYPE_NAME[card.type];
    const special = card.description && kind !== 'spell' && card.type !== 'armour';
    el.innerHTML = `
      ${special ? '<div class="wi-hand-star" title="Has a special rule">✦</div>' : ''}
      <div style="font-size:17px;font-weight:900;color:#fff;line-height:1;text-shadow:0 1px 3px #000;">${esc(detail)}</div>
      <div style="font-size:8px;font-weight:bold;letter-spacing:0.3px;line-height:1.1;color:${col};text-shadow:0 1px 2px #000;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(name)}</div>`;
    el.title = `${card.label || card.name}${card.description ? ' — ' + card.description : ''}`;
    return el;
  }

  function renderHand() {
    const hand = root.querySelector('#wi-hand');
    if (!hand) return;
    hand.innerHTML = '';
    const me = gs.players[myKey];

    const label = document.createElement('div');
    label.style.cssText = 'flex:0 0 auto;font-size:9px;color:#667;writing-mode:vertical-rl;text-orientation:mixed;transform:rotate(180deg);letter-spacing:1px;text-transform:uppercase;padding:0 2px;';
    label.textContent = 'Hand';
    hand.appendChild(label);

    if (me.inventory.length === 0 && me.spells.length === 0) {
      const empty = document.createElement('div');
      empty.style.cssText = 'font-size:11px;color:#556;padding:0 8px;';
      empty.textContent = 'No cards yet — land on an island to collect one.';
      hand.appendChild(empty);
      return;
    }

    const count = document.createElement('div');
    count.style.cssText = 'flex:0 0 auto;font-size:10px;color:#889;text-align:center;line-height:1.3;padding:0 4px;';
    count.innerHTML = `<b style="color:${me.inventory.length >= me.maxInventory ? '#f0a040' : '#ccd'};font-size:13px;">${me.inventory.length}/${me.maxInventory}</b><br>cards`;
    hand.appendChild(count);

    me.inventory.forEach((card, i) => {
      const el = makeHandCard(card, 'inventory');
      el.addEventListener('click', () => showHeldCardDetail(card, i));
      hand.appendChild(el);
    });
    me.spells.forEach((spell, i) => {
      const el = makeHandCard(spell, 'spell');
      el.addEventListener('click', () => showSpellDetail(spell, i));
      hand.appendChild(el);
    });
  }

  function showHeldCardDetail(card, idx) {
    const box = makeBox();
    box.innerHTML = `
      ${bigCardHTML(card)}
      ${canChoose() ? '' : '<div style="font-size:10px;color:#778;text-align:center;margin-bottom:8px;">You can discard while choosing where to move.</div>'}
      <div style="display:flex;gap:8px;justify-content:center;">
        ${canChoose() ? '<button class="ghost" id="hc-discard" style="color:#ff6b4a;border-color:#ff6b4a;">Discard</button>' : ''}
        <button id="hc-close">Keep</button>
      </div>`;
    showPopup(box);
    box.querySelector('#hc-close').addEventListener('click', closePopup);
    box.querySelector('#hc-discard')?.addEventListener('click', () => {
      // Only before my move is sent: the server then orders this hand sync ahead of the
      // turn reveal on every client, so nobody fights with a different hand.
      if (!canChoose() || gs.players[myKey].inventory[idx] !== card) { closePopup(); return; }
      const removed = discardFromInventory(gs, myKey, idx, true);
      closePopup();
      if (removed) sendHandRemoval({ drop: [removed._id] });
      updateHud(); drawBoard();
      if (removed) setStatus(`Discarded: ${removed.label || removed.name}`);
    });
  }

  function showSpellDetail(spell, idx) {
    const box = makeBox();
    box.innerHTML = `
      ${bigCardHTML(spell)}
      <div style="display:flex;gap:8px;justify-content:center;">
        <button id="spell-play">Play now</button>
        <button class="ghost" id="spell-cancel">Keep</button>
      </div>`;
    showPopup(box);
    box.querySelector('#spell-play').addEventListener('click', () => {
      if (gs.players[myKey].spells[idx] !== spell) { closePopup(); return; }
      gs.players[myKey].spells.splice(idx, 1);
      closePopup();
      sendHandRemoval({ played: [spell._id] });
      if (spell.name === 'Premonition') { premonitionTurns = 3; drawBoard(); }
      renderHand();
      if (isRuleSpell(spell)) addActiveRule(spell.name, spell.description, gs.players[myKey].name);
      // Held spells that "wear the vibe" target the OTHER player, same as immediate spells.
      triggerVibeCard(spell, myKey, false);
      socket.send({ type: MSG.WI_SPELL_PLAY, spellName: spell.name });
      setStatus(`Played: ${spell.name} — ${spell.description}`);
    });
    box.querySelector('#spell-cancel').addEventListener('click', closePopup);
  }

  // ── Status / actions ──────────────────────────────────────────────────────
  function setStatus(msg) { const el = root.querySelector('#wi-status'); if (el) el.textContent = msg; }
  function setActions(html) { root.querySelector('#wi-actions').innerHTML = html; }

  // ── Overlay helpers ───────────────────────────────────────────────────────
  function makeBox(extraStyle = '') {
    const box = document.createElement('div');
    box.className = 'wi-box';
    box.style.cssText = extraStyle;
    return box;
  }
  function showOverlay(el) {
    overlay.style.display = 'flex';
    overlay.innerHTML = '';
    overlay.appendChild(el);
  }
  function closeOverlay() {
    overlay.style.display = 'none';
    overlay.innerHTML = '';
  }
  // Hand-card details open on their own layer above the main overlay, so looking at a
  // card mid-battle (or mid-forfeit) never replaces — and loses — that screen.
  function showPopup(el) {
    popup.style.display = 'flex';
    popup.innerHTML = '';
    popup.appendChild(el);
  }
  function closePopup() {
    popup.style.display = 'none';
    popup.innerHTML = '';
  }

  // A large card face: the type's art, its name, value and rule text.
  function bigCardHTML(card, sub) {
    const col = CARD_TYPE_COLOR[card.type] ?? '#c4a0e0';
    const isSpell = card.type === 'spell';
    const value = isSpell ? (card.timing === 'held' ? 'KEEP' : 'NOW') : cardValueLabel(card);
    return `
      <div class="wi-bigcard" style="border-color:${col};background-image:linear-gradient(180deg,rgba(0,0,0,0.05) 0%,rgba(0,0,0,0.25) 45%,rgba(6,3,12,0.95) 78%),url(${CARD_ART[card.type]});">
        <div class="wi-bigcard-type" style="color:${col};border-color:${col}88;">${CARD_TYPE_ICON[card.type] ?? ''} ${CARD_TYPE_NAME[card.type] ?? ''}</div>
        <div class="wi-bigcard-value">${esc(value)}</div>
        <div class="wi-bigcard-name" style="color:${col};">${esc(card.label || card.name)}</div>
        ${card.description ? `<div class="wi-bigcard-desc">${esc(card.description)}</div>` : ''}
      </div>
      ${sub ? `<div style="font-size:12px;color:#5fd99a;text-align:center;margin:10px 0 4px;">${esc(sub)}</div>` : ''}`;
  }

  // ── Hand sync ─────────────────────────────────────────────────────────────
  // Every client simulates every player, but some hand changes are a private choice
  // (what to drop when full, a manual discard, playing a held spell). The owner sends
  // their resulting hand; everyone else applies it so stats — and therefore dice —
  // stay identical on every screen. 'card' syncs answer a specific card pickup (one
  // per pickup, in order) with the whole hand. 'manual' syncs are spontaneous and carry
  // only what left the hand (a card dropped, a spell played): a whole-hand snapshot taken
  // mid-battle could undo an armour loss the other clients have already applied.
  // Each player's syncs are applied strictly in the order they were sent: a manual sync
  // waits behind any pickup sync before it until this client has reached that pickup.
  let invSyncSeq = 0;
  const syncQueue = {};
  const syncWaiter = {};
  function sendInvSync(reason) {
    const p = gs.players[myKey];
    socket.send({
      type: MSG.WI_INV_SYNC, reason, seq: ++invSyncSeq,
      inv: p.inventory.map(c => c._id), spells: p.spells.map(c => c._id),
    });
  }
  function sendHandRemoval({ drop = [], played = [] }) {
    socket.send({ type: MSG.WI_INV_SYNC, reason: 'manual', seq: ++invSyncSeq, drop, played });
  }
  function applySync(key, d, pendingCard) {
    applyInventorySync(gs, key, d.inv, d.spells, pendingCard);
    updateHud(); drawBoard();
  }
  function applyRemoval(key, d) {
    applyHandRemoval(gs, key, d.drop || [], d.played || []);
    updateHud(); drawBoard();
  }
  function pumpSyncs(key) {
    const q = (syncQueue[key] ??= []);
    while (q.length) {
      if (q[0].reason === 'manual') { applyRemoval(key, q.shift()); continue; }
      if (!syncWaiter[key]) break;
      const cb = syncWaiter[key]; syncWaiter[key] = null;
      cb(q.shift());
    }
  }
  function awaitInvSync(key, cb) {
    syncWaiter[key] = cb;
    pumpSyncs(key);
  }
  const onInvSync = (ev) => {
    const d = ev.detail || {};
    const key = keyForRole(d.role);
    if (!key || key === myKey || !gs.players[key]) return;
    (syncQueue[key] ??= []).push(d);
    pumpSyncs(key);
  };
  // Another player collected `card`: add it on our copy, then wait for their sync.
  function resolveRemoteCard(key, card, done) {
    const result = addCardToPlayer(gs.players[key], card);
    if (result.action === 'spell_immediate') gs.discard.push(card);
    updateHud(); drawBoard();
    awaitInvSync(key, d => { applySync(key, d, result.action === 'full' ? card : null); done(); });
  }
  // Effects that every client applies the moment a card is picked up.
  function onCardCollected(card, key) {
    if (card.type === 'spell' && card.timing === 'immediate' && isRuleSpell(card)) {
      addActiveRule(card.name, card.description, gs.players[key].name);
    }
    // "Wear the vibe" fires on pickup for stamina cards (self-targeted) and immediate
    // spells (targets the OTHER player); held spells wait until they're played.
    if (!(card.type === 'spell' && card.timing === 'held')) {
      triggerVibeCard(card, key, card.type !== 'spell');
    }
  }

  // ── Island choice UI ──────────────────────────────────────────────────────
  function proceedToChoosing() {
    gs.phase = 'choosing';
    gs.players[myKey].choiceSubmitted = false;
    updateHud();
    renderHand();
    renderRulesPanel();
    drawBoard();
    setStatus(premonitionTurns > 0 && gs.wizard.nextIsland != null
      ? `👁 Premonition: the wizard is heading for Island ${gs.wizard.nextIsland + 1}. Choose where to move.`
      : 'Tap an island to move there — or the wizard to attack him.');
    showChoiceUI();
  }

  function showChoiceUI() {
    setActions('');
    const actions = root.querySelector('#wi-actions');
    actions.style.flexWrap = 'wrap';

    const fragment = document.createDocumentFragment();

    ISLANDS.forEach((isl, i) => {
      const locked = gs.islands[i].locked;
      const card = gs.islands[i].card;
      const btn = document.createElement('button');
      btn.className = 'wi-isl-btn';
      const col = card ? CARD_TYPE_COLOR[card.type] : '#556';
      btn.style.cssText = `border-color:${col};${locked ? 'opacity:0.35;cursor:not-allowed;' : ''}`;
      btn.disabled = locked;
      btn.innerHTML = `<b>${i + 1}</b> ${card ? CARD_TYPE_ICON[card.type] : '·'}${gs.wizard.island === i && !gs.wizard.defeated ? ' 🧙' : ''}`;
      btn.title = isl.name + (card ? ` — ${CARD_TYPE_NAME[card.type].toLowerCase()} card` : ' — empty') + (locked ? ' (locked)' : '');
      if (!locked) btn.addEventListener('click', () => submitChoice(i));
      fragment.appendChild(btn);
    });

    const wizBtn = document.createElement('button');
    wizBtn.className = 'wi-isl-btn wi-wiz-btn';
    const ok = canAttackWizard();
    wizBtn.disabled = !ok;
    wizBtn.textContent = ok ? '⚔ Attack the Wizard' : '⚔ Attack (needs stamina)';
    if (ok) wizBtn.addEventListener('click', () => submitChoice('wizard'));
    fragment.appendChild(wizBtn);

    actions.appendChild(fragment);
  }

  function submitChoice(dest) {
    gs.players[myKey].choiceSubmitted = true;
    pendingDest = dest;
    hoverTarget = null;
    drawBoard();
    const waitingFor = otherKeys.map(k => gs.players[k].name).join(' & ');
    setActions(`<div style="color:#889;font-size:13px;">Waiting for ${esc(waitingFor)}…</div>`);
    setStatus(dest === 'wizard' ? 'You chose to attack the Dark Wizard.' : `You chose Island ${dest+1} — ${ISLANDS[dest].name}.`);
    socket.send({ type: MSG.WI_DEST_READY, dest: dest === 'wizard' ? 'wizard' : dest });
  }

  // ── Destination reveal & event processing ─────────────────────────────────
  function processEvents(events, idx, onDone) {
    if (idx >= events.length) { onDone(); return; }
    const ev = events[idx];
    const next = () => processEvents(events, idx + 1, onDone);

    if (ev.type === 'island_card') {
      const card = collectIslandCard(gs, ev.island);
      if (!card) { next(); return; }
      onCardCollected(card, ev.player);
      if (ev.player === myKey) {
        const result = addCardToPlayer(gs.players[myKey], card);
        handleCardResult(card, result, () => { sendInvSync('card'); next(); });
      } else {
        setStatus(`${gs.players[ev.player].name} collects a ${CARD_TYPE_NAME[card.type].toLowerCase()} card from Island ${ev.island+1}.`);
        resolveRemoteCard(ev.player, card, () => setTimeout(next, 350));
      }
      return;
    }

    if (ev.type === 'pvp_battle') {
      const others = ev.players.filter(k => k !== myKey).map(k => gs.players[k].name).join(' and ');
      setStatus(ev.players.includes(myKey)
        ? `⚔ You landed with ${others} — battle for the card!`
        : `⚔ ${ev.players.map(k => gs.players[k].name).join(' and ')} battle over the island card!`);
      startBattle(gs, 'pvp', myKey, ev.island, ev.players);
      updateHud(); drawBoard();
      setTimeout(() => showBattleOverlay(next), 600);
      return;
    }

    if (ev.type === 'wizard_battle') {
      const isMyBattle = ev.player === myKey;
      setStatus(isMyBattle ? '⚔ You attack the Dark Wizard!' : `⚔ ${gs.players[ev.player].name} attacks the Dark Wizard!`);
      startBattle(gs, 'wizard', ev.player, null);
      updateHud(); drawBoard();
      setTimeout(() => showBattleOverlay(next), 600);
      return;
    }

    if (ev.type === 'cooperate_or_betray') {
      setStatus('Approaching the Dark Wizard…');
      setTimeout(() => showCooperateBetrayUI(ev, next), 600);
      return;
    }

    next();
  }

  // ── Wizard's turn (after player events) ───────────────────────────────────
  function wizardMovePhase() {
    function finishTurn() {
      redealIslands(gs, rng);
      if (premonitionTurns > 0) premonitionTurns--;
      drawBoard();
      const w2 = checkWinCondition(gs);
      if (w2) showEndScreen(w2.winner, w2.reason);
      else proceedToChoosing();
    }

    const win = checkWinCondition(gs);
    if (win) { setTimeout(() => showEndScreen(win.winner, win.reason), 800); return; }

    // Sometimes he casts a whisper instead of moving.
    const action = decideWizardAction(gs, rng);
    if (action.type === 'whisper') {
      setStatus(`🧙 The Dark Wizard stays on Island ${gs.wizard.island + 1}.`);
      const mine = gs.players[myKey].island;
      if (typeof mine === 'number' && action.islands.includes(mine)) startWhisperSession(action);
      setTimeout(finishTurn, 1600);
      return;
    }

    const from = gs.wizard.island;
    const { island, summoned, attacksPlayers } = moveWizardAfterTurn(gs, rng);
    setStatus(summoned
      ? `🙏 A plea for mercy is heard… the Dark Wizard comes to Island ${island+1}!`
      : `🧙 The Dark Wizard moves to Island ${island+1} — ${ISLANDS[island].name}.`);
    if (summoned && summoned === myKey) clearWhisperSession();

    // Every player on the wizard's new island is attacked, one at a time.
    function runAttack(idx) {
      if (idx >= attacksPlayers.length) { setTimeout(finishTurn, 900); return; }
      if (checkWinCondition(gs)) { setTimeout(finishTurn, 400); return; }
      const attacksPlayer = attacksPlayers[idx];
      setTimeout(() => {
        const isMe = attacksPlayer === myKey;
        setStatus(isMe ? '🧙 The Dark Wizard attacks you!' : `🧙 The Dark Wizard attacks ${gs.players[attacksPlayer].name}!`);
        startBattle(gs, 'wizard', attacksPlayer, null, undefined, { ambush: true, endless: battlesAreEndless(gs) });
        updateHud(); drawBoard();
        setTimeout(() => showBattleOverlay(() => runAttack(idx + 1)), 500);
      }, 700);
    }

    animateWizard(from, island, () => { updateHud(); drawBoard(); runAttack(0); });
  }

  // ── Wizard's Whisper (private vibe + Mercy button) ────────────────────────
  // Only the players standing on a cursed island see anything: a random vibe pattern
  // for a random time, and a Mercy button. Pressing Mercy stops your vibe; the FIRST
  // press (the server decides who was first) draws the wizard to that player at the
  // end of the next turn. If nobody presses it, the vibe simply runs out.
  let whisperInt = null, whisperEnd = null, whisperId = null;
  function clearWhisperSession() {
    if (whisperInt) { clearInterval(whisperInt); whisperInt = null; }
    if (whisperEnd) { clearTimeout(whisperEnd); whisperEnd = null; }
    if (whisperId !== null) haptics.pauseForfeitVibe();
    whisperId = null;
    root.querySelector('#wi-mercy')?.remove();
  }
  function startWhisperSession(action) {
    // Never interrupt a forfeit vibe that's already running.
    if (vibeCountdownInt || whisperId !== null) return;
    whisperId = action.id;
    haptics.setWaveVibeMode(false);
    haptics.setForfeitIntensity(0.5);
    haptics.startForfeitVibe(action.durationMs / 1000);
    // Random pattern: every 1–4 s jump to a new intensity, sometimes a short pause.
    let nextChange = 0;
    const t0 = performance.now();
    whisperInt = setInterval(() => {
      const now = performance.now();
      if (now - t0 >= action.durationMs) { clearWhisperSession(); return; }
      if (now < nextChange) return;
      nextChange = now + 1000 + Math.random() * 3000;
      const r = Math.random();
      haptics.setWaveVibeMode(r < 0.3);
      haptics.setForfeitIntensity(r < 0.12 ? 0 : 0.3 + Math.random() * 0.7);
    }, 200);
    whisperEnd = setTimeout(clearWhisperSession, action.durationMs);
    const btn = document.createElement('button');
    btn.id = 'wi-mercy';
    btn.className = 'wi-mercy';
    btn.textContent = '🙏 Mercy';
    btn.addEventListener('click', () => {
      socket.send({ type: MSG.WI_MERCY, id: action.id });
      clearWhisperSession();
    });
    root.querySelector('#wi-root').appendChild(btn);
  }
  // The server relays only the first Mercy for each whisper, to everyone (including
  // the presser), so every client queues the same summons in the same order.
  // Only message order decides (pendingMercy is set here and cleared at the next turn
  // reveal); mercySummons is cleared when the wizard moves, which happens at a different
  // moment on each client, so it must not decide whether a press counts. mercySummons is
  // always empty by the next reveal: he moves every turn he doesn't whisper, and he
  // never whispers while it's set.
  const onMercyGo = (ev) => {
    const key = keyForRole(ev.detail?.role);
    if (gs.pendingMercy == null && gs.players[key]) gs.pendingMercy = key;
  };

  // ── Card handling overlay ─────────────────────────────────────────────────
  function handleCardResult(card, result, onDone) {
    updateHud(); drawBoard();

    if (result.action === 'spell_immediate') { showImmediateSpellOverlay(card, onDone); return; }
    if (result.action === 'spell_added') { showCardPickupOverlay(card, 'Spell kept in your hand — play it when you choose.', onDone); return; }
    if (result.action === 'added') { showCardPickupOverlay(card, 'Added to your hand.', onDone); return; }

    if (result.action === 'full') {
      const me = gs.players[myKey];
      const box = makeBox();
      box.innerHTML = `
        <div style="font-size:14px;font-weight:bold;color:#f0a040;text-align:center;margin-bottom:8px;">Hand full (${me.maxInventory}/${me.maxInventory})</div>
        ${bigCardHTML(card)}
        <div style="font-size:11px;color:#99a;margin:10px 0 6px;text-align:center;">Drop a card to make room, or leave this one.</div>
        <div id="inv-opts" class="wi-drop-grid"></div>
        <div style="text-align:center;margin-top:10px;"><button class="ghost" id="card-skip">Leave the new card</button></div>`;
      showOverlay(box);
      const opts = box.querySelector('#inv-opts');
      me.inventory.forEach((held, i) => {
        const el = makeHandCard(held, 'inventory');
        el.title = `Drop ${held.label || held.name}${held.description ? ' — ' + held.description : ''}`;
        el.addEventListener('click', () => {
          discardFromInventory(gs, myKey, i);
          me.inventory.push(card);
          closeOverlay(); updateHud(); renderHand(); onDone();
        });
        opts.appendChild(el);
      });
      box.querySelector('#card-skip').addEventListener('click', () => {
        gs.discard.push(card);
        closeOverlay(); onDone();
      });
      return;
    }
    onDone();
  }

  function showCardPickupOverlay(card, sub, onDone) {
    const box = makeBox();
    box.innerHTML = `
      ${bigCardHTML(card, sub)}
      <div style="text-align:center;margin-top:8px;"><button id="card-ok">Got it</button></div>`;
    showOverlay(box);
    box.querySelector('#card-ok').addEventListener('click', () => { closeOverlay(); onDone(); });
  }

  function showImmediateSpellOverlay(card, onDone) {
    const box = makeBox();
    box.innerHTML = `
      <div style="font-size:12px;font-weight:bold;color:#e0b0ff;text-align:center;margin-bottom:6px;letter-spacing:1px;">⚡ IMMEDIATE SPELL</div>
      ${bigCardHTML(card)}
      <div style="text-align:center;margin-top:12px;"><button id="spell-ok">Done — effect applied</button></div>`;
    showOverlay(box);
    gs.discard.push(card);
    if (card.name === 'Vibe Pulse' && haptics.isConnected()) haptics.pulse(0.8, 5000);
    box.querySelector('#spell-ok').addEventListener('click', () => {
      closeOverlay(); onDone();
    });
  }

  // ── Battle overlay ────────────────────────────────────────────────────────
  let activeBattleCleanup = null;
  // A faster client can press Roll before this client has opened the same battle;
  // hold that "ready" until the battle screen exists, or the fight deadlocks.
  let earlyRollReady = null;
  const onEarlyRollReady = (ev) => { if (!activeBattleCleanup) earlyRollReady = ev.detail || {}; };

  function showBattleOverlay(onDone) {
    if (activeBattleCleanup) activeBattleCleanup();
    const bs = gs.battleState;
    // The keys actually in this battle; anyone else is a bystander who still watches
    // (and auto-echoes readiness) so every client rolls the same dice.
    const battleKeys = bs.combatants || bs.groupKeys || (bs.playerKey ? [bs.playerKey] : ALL_KEYS);
    const isParticipant = battleKeys.includes(myKey);
    const wiz = gs.wizard;
    const sideKey = bs.groupKeys ? 'GROUP' : bs.playerKey;   // wizard battles only
    let animatedRound = 0;   // newest exchange whose dice have been rolled on screen
    let finishing = false;

    const box = makeBox('max-width:430px;');
    box.classList.add('wi-battle');

    const nameOf = k => k === 'wizard' ? 'Dark Wizard'
      : k === 'GROUP' ? battleKeys.map(x => gs.players[x].name).join(' & ')
      : gs.players[k].name;
    const colourOf = k => k === 'wizard' ? '#c77dff' : k === 'GROUP' ? '#7ee0c0' : TOKEN_COLOR[k];

    function staminaPips(left, max) {
      if (!max) return '<span style="color:#a55;">no stamina</span>';
      return `<span class="wi-pips">${'<i class="on">♥</i>'.repeat(Math.max(0, left))}${'<i>♥</i>'.repeat(Math.max(0, max - left))}</span>`;
    }
    function armourPips(n, col) {
      return n > 0 ? `<span class="wi-pips" style="color:${col};">${'▰'.repeat(Math.min(n, 10))}${n > 10 ? '+' + (n - 10) : ''}</span>` : '<span style="color:#ff6b6b;">no armour</span>';
    }
    function fighterPanel(k) {
      const col = colourOf(k);
      if (k === 'wizard') {
        return `
          <div class="wi-fighter" style="border-color:${col};">
            <div class="wi-fighter-name" style="color:${col};">🧙 Dark Wizard</div>
            <div class="wi-fighter-stats">${statChip('⚔', wiz.attack, '#ff8a9a')}${statChip('🛡', wiz.defence, '#9ac0ff')}</div>
            <div class="wi-fighter-row">🧥 ${wiz.armour > 0 ? armourPips(wiz.armour, '#c77dff') : '<span style="color:#ff4040;font-weight:bold;">BROKEN — next hit kills!</span>'}</div>
          </div>`;
      }
      const keys = k === 'GROUP' ? battleKeys : [k];
      const atk = keys.reduce((s, x) => s + getAttack(gs.players[x]), 0) + (bs.type === 'wizard' ? (bs._coopAtkBoost ?? 0) : 0);
      const def = keys.reduce((s, x) => s + getDefence(gs.players[x]), 0) + (bs.type === 'wizard' ? (bs._coopDefBoost ?? 0) : 0);
      const arm = keys.reduce((s, x) => s + getArmourCount(gs.players[x]), 0);
      const left = bs.staminaLeft ? bs.staminaLeft[k] : null;
      const max = bs.staminaMax ? bs.staminaMax[k] : null;
      return `
        <div class="wi-fighter" style="border-color:${col};${keys.includes(myKey) ? `box-shadow:0 0 12px ${col}55;` : ''}">
          <div class="wi-fighter-name" style="color:${col};">${esc(nameOf(k))}${keys.includes(myKey) && k !== 'GROUP' ? ' (you)' : ''}</div>
          <div class="wi-fighter-stats">${statChip('⚔', atk, CARD_TYPE_COLOR.attack)}${statChip('🛡', def, CARD_TYPE_COLOR.defence)}</div>
          <div class="wi-fighter-row">🧥 ${armourPips(arm, '#d8d2c0')}</div>
          ${left !== null && left !== undefined ? `<div class="wi-fighter-row">${staminaPips(left, max)}</div>` : ''}
        </div>`;
    }

    function swingRow(sw, entryRound, idx) {
      if (sw.skipped) {
        return `<div class="wi-swing wi-swing-skip">${esc(nameOf(sw.by))} has no stamina left — can't swing.</div>`;
      }
      const animate = entryRound > animatedRound;
      return `
        <div class="wi-swing" data-round="${entryRound}" data-idx="${idx}">
          <span class="wi-swing-name" style="color:${colourOf(sw.by)};">${esc(nameOf(sw.by))}</span>
          <span class="wi-die wi-die-atk" data-final="${sw.atkRoll}" data-max="${sw.atkStat}">${animate ? '?' : sw.atkRoll}</span>
          <span class="wi-vs">vs</span>
          <span class="wi-die wi-die-def" data-final="${sw.defRoll}" data-max="${sw.defStat}">${animate ? '?' : sw.defRoll}</span>
          <span class="wi-swing-name" style="color:${colourOf(sw.vs)};text-align:right;">${esc(nameOf(sw.vs))}</span>
          <span class="wi-result ${sw.hit ? 'hit' : 'miss'}" style="${animate ? 'opacity:0;' : ''}">${sw.hit ? 'HIT' : 'miss'}</span>
        </div>`;
    }

    function buildBattleHTML() {
      const isGroup = !!bs.groupKeys;
      let title, rule, left, right;
      if (bs.type === 'pvp') {
        title = '⚔ Island Battle';
        rule = bs.mode === 'ffa'
          ? 'Take turns picking a target. The first hit wins the island card.'
          : 'Higher Attack swings first, then the other strikes back. Each swing costs 1 stamina. First hit wins the card.';
        left = bs.combatants[0]; right = bs.combatants[1];
      } else if (bs.ambush) {
        title = bs.playerKey === myKey ? '🧙 Ambush! The Dark Wizard attacks you' : `🧙 The Dark Wizard ambushes ${esc(nameOf(bs.playerKey))}`;
        rule = bs.endless ? 'He strikes first. The fight lasts until stamina runs out.' : 'He strikes first, then one swing back (if there\'s stamina). Then he moves on.';
        left = sideKey; right = 'wizard';
      } else {
        title = isGroup ? `🤝 ${esc(nameOf('GROUP'))} vs the Dark Wizard`
          : bs.playerKey === myKey ? '⚔ You attack the Dark Wizard' : `⚔ ${esc(nameOf(bs.playerKey))} attacks the Dark Wizard`;
        rule = 'You swing, he strikes back. Each swing costs 1 stamina. Hit him to lower a stat — at 0 armour the next hit kills.';
        left = sideKey; right = 'wizard';
      }

      const fighters = bs.mode === 'ffa'
        ? `<div class="wi-fighters wi-fighters-3">${bs.combatants.map(k => fighterPanel(k)).join('')}</div>`
        : `<div class="wi-fighters">${fighterPanel(left)}<div class="wi-vs-big">VS</div>${fighterPanel(right)}</div>`;

      const last = bs.log[bs.log.length - 1];
      const older = bs.log.slice(0, -1).reverse();
      const exchange = last
        ? `<div class="wi-exchange"><div class="wi-exchange-title">Exchange ${last.round}</div>${(last.swings || []).map((sw, i) => swingRow(sw, last.round, i)).join('')}</div>`
        : `<div class="wi-exchange wi-exchange-empty">${bs.ambush ? 'The wizard raises his staff…' : 'Roll to begin the exchange.'}</div>`;
      const history = older.length ? `<details class="wi-history"><summary>Earlier exchanges (${older.length})</summary>${older.map(e =>
        `<div>#${e.round}: ${(e.swings || []).map(sw => sw.skipped ? `${esc(nameOf(sw.by))} no stamina` : `${esc(nameOf(sw.by))} ${sw.atkRoll} v ${sw.defRoll} ${sw.hit ? 'HIT' : 'miss'}`).join(' · ')}</div>`).join('')}</details>` : '';

      return `
        <div class="wi-battle-title">${title}</div>
        <div class="wi-battle-rule">${rule}</div>
        ${bs.type === 'pvp' && bs.islandIdx !== null ? `<div style="font-size:11px;color:#f0c040;text-align:center;margin-bottom:6px;">🏝 Island ${bs.islandIdx+1} card at stake${bs.cardWinner ? ` — <b style="color:#5fd99a;">${esc(nameOf(bs.cardWinner))} has won it</b>` : ''}</div>` : ''}
        ${fighters}
        ${exchange}
        ${history}
        <div id="b-actions" style="text-align:center;margin-top:10px;min-height:34px;"></div>`;
    }

    showOverlay(box);

    // Roll the newest exchange's dice on screen: numbers tumble, then settle in order.
    function animateDice() {
      const last = bs.log[bs.log.length - 1];
      if (!last || last.round <= animatedRound) return;
      animatedRound = last.round;
      const rows = [...box.querySelectorAll(`.wi-swing[data-round="${last.round}"]`)];
      rows.forEach((row, n) => {
        const dice = [...row.querySelectorAll('.wi-die')];
        const result = row.querySelector('.wi-result');
        const start = n * 650;
        dice.forEach(d => d.classList.add('rolling'));
        const spin = setInterval(() => {
          dice.forEach(d => { const m = Math.max(1, Number(d.dataset.max) || 1); d.textContent = Number(d.dataset.max) > 0 ? 1 + Math.floor(Math.random() * m) : 0; });
        }, 60);
        setTimeout(() => {
          clearInterval(spin);
          dice.forEach(d => { d.classList.remove('rolling'); d.textContent = d.dataset.final; });
          if (result) {
            result.style.opacity = '1';
            result.classList.add('pop');
            if (result.classList.contains('hit')) { box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake'); }
          }
        }, start + 550);
      });
    }

    function refreshBox() {
      box.innerHTML = buildBattleHTML();
      attachBattleActions();
      animateDice();
    }

    // Do I click Roll myself this exchange? Bystanders, and whoever isn't acting in a
    // solo/FFA turn, auto-echo readiness instead (see onBattleRollReady).
    function iActThisRound() {
      if (!isParticipant) return false;
      if (bs.mode === 'ffa') return bs.attackerKey === myKey;
      if (bs.type === 'wizard' && !bs.groupKeys) return bs.playerKey === myKey;
      return true;
    }

    function finishBattle() {
      if (finishing) return;
      finishing = true;
      drainForfeits(() => checkAndEndBattle(onDone));
    }

    function attachBattleActions() {
      const bActions = box.querySelector('#b-actions');
      if (!bActions) return;

      if (bs.ended && !bs.pendingWizardHit) {
        const winners = Array.isArray(bs.winner) ? bs.winner : bs.winner ? [bs.winner] : [];
        let msg;
        if (gs.wizard.defeated) msg = `<div class="wi-banner win">☠ The Dark Wizard falls!</div>`;
        else if (bs.retreated) msg = '<div class="wi-banner">↩ Retreated.</div>';
        else if (bs.type === 'wizard' && bs.ambush && !bs.winner) msg = '<div class="wi-banner">🧙 The Dark Wizard moves on…</div>';
        else if (bs.winner === 'wizard') msg = '<div class="wi-banner lose">Out of stamina — the Dark Wizard stands.</div>';
        else if (winners.includes(myKey)) msg = '<div class="wi-banner win">🏆 You win the island card!</div>';
        else if (winners.length) msg = `<div class="wi-banner lose">${esc(winners.map(k => gs.players[k].name).join(' & '))} wins the card.</div>`;
        else msg = '<div class="wi-banner">Nobody landed a hit — the card stays on the island.</div>';
        bActions.innerHTML = msg;
        return;
      }

      // Only one person (the fighter, or the first cooperator) picks the stat to lower.
      const statChooser = bs.groupKeys ? bs.groupKeys[0] : bs.playerKey;
      if (bs.pendingWizardHit) {
        if (statChooser !== myKey) {
          bActions.innerHTML = `<div class="wi-wait">${esc(gs.players[statChooser]?.name || '…')} hit the wizard and is choosing a stat to lower…</div>`;
          return;
        }
        bActions.innerHTML = `
          <div style="font-size:12px;color:#5fd99a;margin-bottom:8px;font-weight:bold;">You hit the Dark Wizard! Lower one of his stats:</div>
          <div style="display:flex;gap:6px;justify-content:center;flex-wrap:wrap;">
            <button id="stat-atk">⚔ Attack ${wiz.attack}→${Math.max(1, wiz.attack - 1)}</button>
            <button id="stat-def">🛡 Defence ${wiz.defence}→${Math.max(1, wiz.defence - 1)}</button>
            <button id="stat-arm">🧥 Armour ${wiz.armour}→${wiz.armour - 1}</button>
          </div>`;
        const handle = (stat) => {
          const result = reduceWizardStat(gs, stat);
          socket.send({ type: MSG.WI_WIZARD_STAT, stat });
          updateHud();
          setStatus(`Wizard ${stat} lowered to ${result.newValue}${result.armourZero ? ' — ARMOUR BROKEN! The next hit kills him.' : ''}`);
          refreshBox();
          if (bs.ended) setTimeout(finishBattle, 1200);
        };
        box.querySelector('#stat-atk').addEventListener('click', () => handle('attack'));
        box.querySelector('#stat-def').addEventListener('click', () => handle('defence'));
        box.querySelector('#stat-arm').addEventListener('click', () => handle('armour'));
        return;
      }

      // Free-for-all: the current attacker picks a target before rolling.
      if (bs.mode === 'ffa' && bs.attackerKey === myKey && !bs.targetKey) {
        const targets = bs.combatants.filter(k => k !== myKey);
        bActions.innerHTML = `<div style="font-size:12px;margin-bottom:8px;">Choose your target:</div>` +
          targets.map(k => `<button class="ffa-target" data-k="${k}" style="margin:0 3px;">${esc(gs.players[k].name)}</button>`).join('');
        box.querySelectorAll('.ffa-target').forEach(btn => btn.addEventListener('click', () => {
          bs.targetKey = btn.dataset.k;
          refreshBox();
        }));
        return;
      }

      if (!iActThisRound()) {
        const who = bs.mode === 'ffa' ? gs.players[bs.attackerKey].name
          : bs.type === 'wizard' && !bs.groupKeys ? (gs.players[bs.playerKey]?.name || '…')
          : battleKeys.filter(k => k !== myKey).map(k => gs.players[k].name).join(' & ');
        bActions.innerHTML = `<div class="wi-wait">Waiting for ${esc(who)} to roll…</div>`;
        return;
      }

      if (gs._myBattleRollReady) {
        bActions.innerHTML = `<div class="wi-wait">Waiting for ${esc(battleKeys.filter(k => k !== myKey).map(k => gs.players[k].name).join(' & ') || 'the others')}…</div>`;
        return;
      }

      let html = `<button id="b-roll" class="wi-roll-btn">🎲 Roll</button>`;
      if (bs.type === 'wizard' && !bs.groupKeys && !bs.ambush && bs.round > 0) {
        html += ` <button class="ghost" id="b-retreat" style="color:#f0a040;border-color:#f0a040;">↩ Retreat</button>`;
      }
      bActions.innerHTML = html;

      box.querySelector('#b-roll')?.addEventListener('click', () => {
        gs._myBattleRollReady = true;
        socket.send({ type: MSG.WI_BATTLE_ROLL_READY, ...(bs.mode === 'ffa' ? { target: bs.targetKey } : {}) });
        refreshBox();
      });

      box.querySelector('#b-retreat')?.addEventListener('click', () => {
        const retreatIsland = gs.players[myKey].prevIsland ?? 0;
        gs.players[myKey].island = retreatIsland;
        retreatFromBattle(gs);
        socket.send({ type: MSG.WI_BATTLE_RETREAT, island: retreatIsland });
        refreshBox();
        setTimeout(finishBattle, 700);
      });
    }

    function checkAndEndBattle(onDone) {
      gs._myBattleRollReady = false;
      if (activeBattleCleanup) activeBattleCleanup();
      closeOverlay();
      snapTokens();
      updateHud(); drawBoard();

      const after = () => {
        gs.battleState = null;
        gs.phase = 'resolving';
        updateHud(); drawBoard();
        const win = checkWinCondition(gs);
        if (win) showEndScreen(win.winner, win.reason);
        else onDone();
      };

      // Award the island card to whoever won the duel.
      if (bs.type === 'pvp' && bs.islandIdx !== null && bs.cardWinner) {
        const card = collectIslandCard(gs, bs.islandIdx);
        if (card) {
          onCardCollected(card, bs.cardWinner);
          if (bs.cardWinner === myKey) {
            const result = addCardToPlayer(gs.players[myKey], card);
            handleCardResult(card, result, () => { sendInvSync('card'); after(); });
          } else {
            resolveRemoteCard(bs.cardWinner, card, after);
          }
          return;
        }
      }
      after();
    }

    refreshBox();

    const onBattleRollGo = () => {
      gs._myBattleRollReady = false;
      const result = doBattleRound(gs, rng);
      if (!result) return;
      updateHud();

      result.events.forEach(ev => {
        if (ev.type === 'wizard_spell_draw') {
          const spell = drawWizardSpell(gs, ev.player);
          triggerVibeCard(spell, ev.player, true);
          pendingForfeits.push({ victim: ev.player, text: spell.text });
        }
        if (ev.type === 'naked_hit' && (gs.activeRules || []).some(r => r.name === 'Naked Hit Edge')) {
          pendingForfeits.push({ victim: ev.player, text: 'Hit while naked — edge once (Naked Hit Edge is in play).' });
        }
      });

      refreshBox();
      if ((bs.ended && !bs.pendingWizardHit) || gs.wizard.defeated) {
        const swings = result.logEntry.swings?.length || 1;
        setTimeout(finishBattle, 900 + swings * 650);
      }
    };

    const onBattleRollReady = (ev) => {
      // This fight is over (just not closed yet): the ready is for the next one. Keep it
      // for that battle; echoing it from here would let its roll arrive before it opens.
      if (bs.ended && !bs.pendingWizardHit) { earlyRollReady = ev.detail || {}; return; }
      const { target } = ev.detail || {};
      if (bs.mode === 'ffa' && typeof target === 'string' && !bs.targetKey) bs.targetKey = target;
      if (!iActThisRound() && !gs._myBattleRollReady) {
        gs._myBattleRollReady = true;
        socket.send({ type: MSG.WI_BATTLE_ROLL_READY });
      }
      refreshBox();
    };

    const onOppWizardStat = (ev) => {
      const { stat } = ev.detail;
      reduceWizardStat(gs, stat);
      updateHud();
      refreshBox();
      if (bs.ended) setTimeout(finishBattle, 1200);
    };

    const onOppRetreat = (ev) => {
      // Retreat is only offered in a solo wizard battle, so bs.playerKey retreated.
      const { island } = ev.detail;
      if (island !== undefined && bs.playerKey) gs.players[bs.playerKey].island = island;
      retreatFromBattle(gs);
      refreshBox();
      setTimeout(finishBattle, 800);
    };

    socket.addEventListener(MSG.WI_BATTLE_ROLL_GO, onBattleRollGo);
    socket.addEventListener(MSG.WI_BATTLE_ROLL_READY, onBattleRollReady);
    socket.addEventListener(MSG.WI_WIZARD_STAT, onOppWizardStat);
    socket.addEventListener(MSG.WI_OPP_RETREAT, onOppRetreat);
    if (earlyRollReady) { const d = earlyRollReady; earlyRollReady = null; setTimeout(() => onBattleRollReady({ detail: d }), 0); }

    activeBattleCleanup = () => {
      socket.removeEventListener(MSG.WI_BATTLE_ROLL_GO, onBattleRollGo);
      socket.removeEventListener(MSG.WI_BATTLE_ROLL_READY, onBattleRollReady);
      socket.removeEventListener(MSG.WI_WIZARD_STAT, onOppWizardStat);
      socket.removeEventListener(MSG.WI_OPP_RETREAT, onOppRetreat);
      activeBattleCleanup = null;
    };
  }

  // ── Cooperate / betray ────────────────────────────────────────────────────
  // ev.players is the 2 or 3 keys actually at the tower this round. Only those
  // players choose — everyone else (only possible with a 3rd player on the board)
  // just watches for the reveal, since they still need to run the resulting battle
  // locally to stay in rng lockstep with everyone else.
  function showCooperateBetrayUI(ev, onDone) {
    const participants = ev.players;
    const amParticipant = participants.includes(myKey);
    const box = makeBox();

    if (!amParticipant) {
      box.innerHTML = `
        <div style="font-size:15px;font-weight:bold;color:#c4a0e0;text-align:center;margin-bottom:8px;">⚔ At the Dark Wizard's Tower</div>
        <div style="font-size:12px;color:#aaa;text-align:center;">${esc(participants.map(k => gs.players[k].name).join(' & '))} are deciding whether to cooperate…</div>`;
      showOverlay(box);
    } else {
      box.innerHTML = `
        <div style="font-size:15px;font-weight:bold;color:#c4a0e0;text-align:center;margin-bottom:8px;">⚔ ${participants.length > 2 ? 'All Three' : 'Both'} at the Dark Wizard's Tower</div>
        <div style="font-size:11px;color:#aaa;text-align:center;margin-bottom:14px;line-height:1.5;">Choose secretly. Choices are revealed simultaneously.<br><br>
          <strong>Cooperate:</strong> Fight together with everyone else who cooperates.<br>
          <strong>Betray:</strong> Side with the wizard against the cooperators.<br>
          ${participants.length > 2 ? 'Majority rules when choices split.' : '<strong>Both Betray:</strong> Fight the wizard separately, both draw a dark wizard spell.'}
        </div>
        <div style="display:flex;gap:10px;justify-content:center;">
          <button id="cb-coop" style="background:#0a2e14;border-color:#40cc80;color:#40cc80;">🤝 Cooperate</button>
          <button id="cb-bet" style="background:#2e0a0a;border-color:#ff4040;color:#ff4040;">🗡 Betray</button>
        </div>
        <div id="cb-wait" style="display:none;text-align:center;color:#888;font-size:12px;margin-top:12px;">Waiting for the others…</div>`;
      showOverlay(box);

      const submitCoopChoice = (choice) => {
        box.querySelector('#cb-coop').disabled = true;
        box.querySelector('#cb-bet').disabled = true;
        box.querySelector('#cb-wait').style.display = 'block';
        socket.send({ type: MSG.WI_COOPERATE_CHOICE, choice });
      };
      box.querySelector('#cb-coop').addEventListener('click', () => submitCoopChoice('cooperate'));
      box.querySelector('#cb-bet').addEventListener('click', () => submitCoopChoice('betray'));
    }

    const onReveal = (revEv) => {
      socket.removeEventListener(MSG.WI_COOPERATE_REVEAL, onReveal);
      closeOverlay();
      const { choiceA, choiceB, choiceC } = revEv.detail;
      const choicesAll = { A: choiceA, B: choiceB, C: choiceC };

      if (participants.length === 2) {
        const [k1, k2] = participants;
        resolveCooperateBetray(k1, choicesAll[k1], k2, choicesAll[k2], onDone);
        return;
      }

      const choices = {};
      participants.forEach(k => { choices[k] = choicesAll[k]; });
      resolveTowerPlan(planTowerFight(choices), onDone);
    };
    socket.addEventListener(MSG.WI_COOPERATE_REVEAL, onReveal);
  }

  // Classic 2-participant outcomes (cooperate+cooperate / betray+betray / one betrays) —
  // generalized from the original A/B-only version to any pair of keys, so it works
  // whether it's a true 2-player game or exactly 2 of 3 players reaching the tower.
  function resolveCooperateBetray(k1, choice1, k2, choice2, onDone) {
    const box = makeBox();
    const p1 = gs.players[k1], p2 = gs.players[k2];

    if (choice1 === 'cooperate' && choice2 === 'cooperate') {
      // k1 (the same player on every screen) fights with k2's attack or defence
      // added, and only k1 picks which; the choice is relayed to everyone else.
      const iChoose = myKey === k1;
      box.innerHTML = `
        <div style="font-size:14px;font-weight:bold;color:#40cc80;text-align:center;margin-bottom:8px;">🤝 ${esc(p1.name)} & ${esc(p2.name)} Cooperate!</div>
        <div style="font-size:11px;color:#aaa;text-align:center;margin-bottom:12px;">${iChoose
          ? `You fight, with ${esc(p2.name)}'s strength added. Choose what to combine:`
          : `${esc(p1.name)} fights, with ${myKey === k2 ? 'your' : esc(p2.name) + "'s"} strength added, and is choosing what to combine…`}</div>
        ${iChoose ? `<div style="display:flex;gap:8px;justify-content:center;">
          <button id="c-atk">Combine Attack (${getAttack(p1)+getAttack(p2)})</button>
          <button id="c-def">Combine Defence (${getDefence(p1)+getDefence(p2)})</button>
        </div>` : ''}`;
      showOverlay(box);
      let fought = false;
      const onCombine = (ev) => { const st = ev.detail?.stat; if (st === 'attack' || st === 'defence') fight(st); };
      socket.addEventListener(MSG.WI_COOP_COMBINE, onCombine);
      const fight = (combineStat) => {
        if (fought) return;
        fought = true;
        socket.removeEventListener(MSG.WI_COOP_COMBINE, onCombine);
        closeOverlay();
        setStatus(`${esc(p1.name)} & ${esc(p2.name)} cooperating! Combined ${combineStat} active for this battle.`);
        startBattle(gs, 'wizard', k1, null);
        if (combineStat === 'attack') gs.battleState._coopAtkBoost = getAttack(p2);
        else gs.battleState._coopDefBoost = getDefence(p2);
        setTimeout(() => showBattleOverlay(onDone), 500);
      };
      const choose = (st) => { socket.send({ type: MSG.WI_COOP_COMBINE, stat: st }); fight(st); };
      box.querySelector('#c-atk')?.addEventListener('click', () => choose('attack'));
      box.querySelector('#c-def')?.addEventListener('click', () => choose('defence'));

    } else if (choice1 === 'betray' && choice2 === 'betray') {
      box.innerHTML = `
        <div style="font-size:14px;font-weight:bold;color:#ff4040;text-align:center;margin-bottom:8px;">🗡 Both Betray!</div>
        <div style="font-size:11px;color:#aaa;text-align:center;margin-bottom:12px;">${esc(p1.name)} & ${esc(p2.name)} each fight the wizard separately and both draw a dark wizard spell regardless.</div>
        <button id="bb-ok" style="display:block;margin:0 auto;">Begin battle</button>`;
      showOverlay(box);
      box.querySelector('#bb-ok').addEventListener('click', () => {
        closeOverlay();
        fightSoloChain([k1, k2], true, onDone);
      });

    } else {
      const betrayer = choice1 === 'betray' ? k1 : k2;
      const cooperator = betrayer === k1 ? k2 : k1;
      box.innerHTML = `
        <div style="font-size:14px;font-weight:bold;color:#ff4040;text-align:center;margin-bottom:8px;">🗡 ${esc(gs.players[betrayer].name)} Betrays!</div>
        <div style="font-size:11px;color:#aaa;text-align:center;margin-bottom:12px;">${esc(gs.players[betrayer].name)}'s attack and defence are added to the Dark Wizard for this battle.<br>${esc(gs.players[cooperator].name)} must fight alone against a boosted wizard.</div>
        <button id="bt-ok" style="display:block;margin:0 auto;">Begin battle</button>`;
      showOverlay(box);
      box.querySelector('#bt-ok').addEventListener('click', () => {
        closeOverlay();
        const unboost = boostWizard(gs.players[betrayer]);
        startBattle(gs, 'wizard', cooperator, null);
        showBattleOverlay(() => { unboost(); onDone(); });
      });
    }
  }

  // A betrayer's attack and defence are added to the wizard for one fight. Returns the
  // undo, which takes back only that boost: stats the cooperators knocked off him during
  // the fight stay knocked off (never below 1, as with any hit).
  function boostWizard(betrayer) {
    const atk = getAttack(betrayer), def = getDefence(betrayer);
    gs.wizard.attack += atk;
    gs.wizard.defence += def;
    return () => {
      gs.wizard.attack = Math.max(1, gs.wizard.attack - atk);
      gs.wizard.defence = Math.max(1, gs.wizard.defence - def);
      updateHud();
    };
  }

  // 3-participant majority-rule outcomes (see planTowerFight in wizardIslandGame.js).
  // No manual "begin" click here — unlike the classic 2-participant flow above, these
  // paths must run identically (and without any local-only choice) on every client,
  // including the one player who *isn't* at the tower, so battle rng stays in lockstep.
  function resolveTowerPlan(plan, onDone) {
    const namesOf = keys => keys.map(k => gs.players[k].name).join(' & ');

    if (plan.type === 'coop_duo' || plan.type === 'coop_group') {
      setStatus(`🤝 ${esc(namesOf(plan.cooperators))} cooperate! Fighting the Dark Wizard together.`);
      setTimeout(() => {
        startGroupWizardBattle(gs, plan.cooperators);
        updateHud(); drawBoard();
        showBattleOverlay(onDone);
      }, 600);
      return;
    }

    if (plan.type === 'coop_duo_plus_betrayer') {
      setStatus(`🤝 ${esc(namesOf(plan.cooperators))} cooperate — 🗡 ${esc(gs.players[plan.betrayer].name)} betrays and boosts the wizard!`);
      setTimeout(() => {
        const unboost = boostWizard(gs.players[plan.betrayer]);
        startGroupWizardBattle(gs, plan.cooperators);
        updateHud(); drawBoard();
        showBattleOverlay(() => { unboost(); onDone(); });
      }, 600);
      return;
    }

    if (plan.type === 'betray_all') {
      setStatus('🗡 Everyone betrays! Each fights the wizard alone, drawing a dark wizard spell first.');
      setTimeout(() => fightSoloChain(plan.betrayers, true, onDone), 600);
      return;
    }

    if (plan.type === 'betray_duo_plus_cooperator') {
      setStatus(`🗡 ${esc(namesOf(plan.betrayers))} betray! Each draws a dark wizard spell and fights solo — then ${esc(gs.players[plan.cooperator].name)} fights alone, unboosted.`);
      setTimeout(() => fightSoloChain(plan.betrayers, true, () => fightSoloChain([plan.cooperator], false, onDone)), 600);
      return;
    }

    // one_betrays (2-of-3 case reached via planTowerFight, not the classic 2p path above)
    setStatus(`🗡 ${esc(gs.players[plan.betrayer].name)} betrays! ${esc(gs.players[plan.cooperator].name)} must fight alone against a boosted wizard.`);
    setTimeout(() => {
      const unboost = boostWizard(gs.players[plan.betrayer]);
      startBattle(gs, 'wizard', plan.cooperator, null);
      updateHud(); drawBoard();
      showBattleOverlay(() => { unboost(); onDone(); });
    }, 600);
  }

  // Sequential solo wizard fights for a list of keys — every client runs every fight in
  // the same order (rng lockstep); showBattleOverlay itself handles participant vs
  // bystander display for whoever isn't the current fighter.
  function fightSoloChain(keys, drawSpellFirst, onDone) {
    if (keys.length === 0) { onDone(); return; }
    const [k, ...rest] = keys;
    if (drawSpellFirst) {
      const spell = drawWizardSpell(gs, k);
      triggerVibeCard(spell, k, true);
      pendingForfeits.push({ victim: k, text: spell.text });
    }
    startBattle(gs, 'wizard', k, null);
    updateHud(); drawBoard();
    showBattleOverlay(() => fightSoloChain(rest, drawSpellFirst, onDone));
  }

  // ── "Wear the vibe" forfeit automation ──────────────────────────────────────
  // Cards tagged with vibeDurationMs/vibeController (see wizardIslandGame.js) get a
  // real timed haptics session instead of being left as honor-system text. Both clients
  // simulate the shared game state identically (same seed), so a card object drawn or
  // played anywhere is already known — identically — on both clients; only the *live*
  // intensity/pattern a controller dials in needs to travel over the wire (WI_VIBE_CTRL).
  let vibeCountdownInt = null;
  let vibeEndTimeout = null;
  let vibeCtrlCleanup = null;   // sends a final "stop" ctrl message when a controller session ends
  let receivingVibeCtrl = false; // true while I'm wearing a vibe someone ELSE is live-driving

  function vibeWidget() {
    let el = root.querySelector('#wi-vibe-widget');
    if (!el) {
      el = document.createElement('div');
      el.id = 'wi-vibe-widget';
      el.style.cssText = 'position:fixed;right:10px;bottom:78px;z-index:200;max-width:220px;background:#1a0a1e;border:1px solid #8b0044;border-radius:10px;padding:10px;box-shadow:0 4px 16px rgba(0,0,0,0.5);font-size:11px;color:#e8dfc8;line-height:1.5;';
      root.querySelector('#wi-root').appendChild(el);
    }
    return el;
  }

  // Ends whatever vibe-forfeit session (mine or one I'm driving) is currently active and
  // stops the vibration — called on natural expiry, early stop, or screen teardown, so no
  // timer or vibration channel is ever left running after this screen goes away.
  function clearVibeSession() {
    if (vibeCountdownInt) { clearInterval(vibeCountdownInt); vibeCountdownInt = null; }
    if (vibeEndTimeout) { clearTimeout(vibeEndTimeout); vibeEndTimeout = null; }
    receivingVibeCtrl = false;
    root.querySelector('#wi-vibe-widget')?.remove();
    if (vibeCtrlCleanup) { const fn = vibeCtrlCleanup; vibeCtrlCleanup = null; fn(); }
    haptics.pauseForfeitVibe();
  }

  function fmtMs(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  // I wear it, on my own currently-selected pattern + tempo (shared mode bar) — the
  // ambient _modeDriver.sample() baseline in haptics.js. vibeController null/'self'.
  function startSelfVibeSession(card) {
    clearVibeSession();
    const label = card.name || card.label || 'Vibe';
    const dur = card.vibeDurationMs;
    haptics.setWaveVibeMode(true);
    haptics.setForfeitIntensity(1.0);
    haptics.startForfeitVibe(dur / 1000);
    const el = vibeWidget();
    const t0 = performance.now();
    const tick = () => {
      const left = dur - (performance.now() - t0);
      el.innerHTML = `🌀 <strong>${esc(label)}</strong><br>${fmtMs(left)} remaining`;
      if (left <= 0) clearVibeSession();
    };
    tick();
    vibeCountdownInt = setInterval(tick, 250);
    vibeEndTimeout = setTimeout(clearVibeSession, dur);
  }

  // I wear it, but the OTHER player is live-driving the intensity/pattern over the wire.
  function startReceivingVibeSession(card, controllerName) {
    clearVibeSession();
    const label = card.name || card.label || 'Vibe';
    const dur = card.vibeDurationMs;
    receivingVibeCtrl = true;
    haptics.setForfeitIntensity(1.0);
    haptics.startForfeitVibe(dur / 1000);
    const el = vibeWidget();
    const t0 = performance.now();
    const tick = () => {
      const left = dur - (performance.now() - t0);
      el.innerHTML = `🌀 <strong>${esc(label)}</strong><br>${esc(controllerName)} is driving your vibe<br>${fmtMs(left)} remaining`;
      if (left <= 0) clearVibeSession();
    };
    tick();
    vibeCountdownInt = setInterval(tick, 250);
    vibeEndTimeout = setTimeout(clearVibeSession, dur);
  }

  // I'm driving the OTHER player's device live for the card's duration — a floating,
  // non-blocking panel (mirrors battleships.js's post-match vibe-control panel) so it
  // doesn't stall the rest of the game while the timer runs.
  function startControllerVibeSession(card, targetKey, targetName) {
    clearVibeSession();
    const label = card.name || card.label || 'Vibe';
    const dur = card.vibeDurationMs;
    const el = vibeWidget();
    el.innerHTML = `
      <div style="font-weight:bold;color:#ff6b9c;margin-bottom:4px;">🌀 Driving ${esc(targetName)}'s Vibe</div>
      <div style="color:#999;margin-bottom:6px;">${esc(label)} — <span id="wi-vc-rem"></span></div>
      <div style="display:flex;align-items:center;gap:6px;margin-bottom:6px;">
        <input type="range" id="wi-vc-intensity" min="0" max="100" value="80" style="flex:1;">
        <span id="wi-vc-pct">80%</span>
      </div>
      <div style="display:flex;gap:4px;margin-bottom:6px;">
        <button class="ghost wi-vc-pat" data-pat="steady" style="flex:1;font-size:10px;padding:3px;">Steady</button>
        <button class="ghost wi-vc-pat" data-pat="wave" style="flex:1;font-size:10px;padding:3px;">Wave</button>
        <button class="ghost wi-vc-pat" data-pat="pulse" style="flex:1;font-size:10px;padding:3px;">Pulse</button>
      </div>
      <button class="ghost" id="wi-vc-stop" style="width:100%;font-size:10px;">Stop early</button>`;

    let curPattern = 'steady';
    const slider  = el.querySelector('#wi-vc-intensity');
    const pctEl   = el.querySelector('#wi-vc-pct');
    const remEl   = el.querySelector('#wi-vc-rem');
    const patBtns = [...el.querySelectorAll('.wi-vc-pat')];

    function markPattern() {
      patBtns.forEach(b => b.style.background = b.dataset.pat === curPattern ? '#3a1466' : '');
    }
    markPattern();

    const send = (active) => socket.send({
      type: MSG.WI_VIBE_CTRL, active, target: targetKey,
      intensity: active ? Number(slider.value) / 100 : 0,
      pattern: curPattern, durationMs: dur, label,
    });
    send(true);

    slider.addEventListener('input', () => { pctEl.textContent = `${slider.value}%`; send(true); });
    patBtns.forEach(btn => btn.addEventListener('click', () => { curPattern = btn.dataset.pat; markPattern(); send(true); }));
    el.querySelector('#wi-vc-stop').addEventListener('click', () => clearVibeSession());

    const t0 = performance.now();
    const tick = () => {
      const left = dur - (performance.now() - t0);
      if (remEl) remEl.textContent = fmtMs(left);
      if (left <= 0) clearVibeSession();
    };
    tick();
    vibeCountdownInt = setInterval(tick, 250);
    vibeEndTimeout = setTimeout(clearVibeSession, dur);
    vibeCtrlCleanup = () => send(false);
  }

  // Works out my role (wearer / controller / bystander) for a drawn/played vibe card and
  // starts the matching side locally. selfTargeted: the wearer IS the drawer/victim
  // themselves (stamina pickups, dark wizard forfeits — "you wear..."); false: the
  // wearer is the OTHER player (spell cards phrased "make the other player wear...").
  function triggerVibeCard(card, drawerKey, selfTargeted) {
    if (!card || !card.vibeDurationMs) return;
    // otherOf: single-player "other" stand-in for a given key — same simplification
    // convention as oppKey above (documented at file top): for 3 players, picks the
    // first remaining key in ALL_KEYS order. Applied at most ONCE per role below (never
    // double-applied), so the caster's own role is always preserved even with a 3rd
    // player on the board.
    const otherOf = k => ALL_KEYS.find(x => x !== k) ?? k;
    const targetKey = selfTargeted ? drawerKey : otherOf(drawerKey);
    const controllerKey = card.vibeController === 'other'
      ? (selfTargeted ? otherOf(drawerKey) : drawerKey)
      : targetKey;
    if (targetKey === myKey && controllerKey === myKey) {
      startSelfVibeSession(card);
    } else if (targetKey === myKey) {
      startReceivingVibeSession(card, gs.players[controllerKey].name);
    } else if (controllerKey === myKey) {
      startControllerVibeSession(card, targetKey, gs.players[targetKey].name);
    }
  }

  const onWiVibeCtrl = (ev) => {
    if (!receivingVibeCtrl) return;
    const { active, intensity, pattern, target } = ev.detail;
    // In a 3-player game broadcast() reaches two other clients — only apply this if
    // it's actually addressed to me (older/untargeted messages have no target field
    // and are accepted as before, since that only ever happens in a 2-player game).
    if (target && target !== myKey) return;
    if (!active) { clearVibeSession(); return; }
    haptics.setForfeitIntensity(typeof intensity === 'number' ? intensity : 1);
    haptics.setWaveVibeMode(pattern === 'wave' || pattern === 'pulse');
  };
  socket.addEventListener(MSG.WI_VIBE_CTRL, onWiVibeCtrl);

  // ── Forfeit queue ─────────────────────────────────────────────────────────
  // Every client queues every forfeit in the same order and shows it, so the whole
  // table sees it. The victim taps "I'll do it", everyone else "Seen"; it closes once
  // all players have tapped. Acks are counted cumulatively (each forfeit needs one
  // from each other player), so a fast client acking the next forfeit early is safe.
  const pendingForfeits = [];
  let forfeitsShown = 0;
  let forfeitAcksIn = 0;
  let forfeitAckWaiter = null;
  const onForfeitAck = () => { forfeitAcksIn++; if (forfeitAckWaiter) forfeitAckWaiter(); };

  function drainForfeits(onDone) {
    if (pendingForfeits.length === 0) { onDone(); return; }
    const f = pendingForfeits.shift();
    showForfeitOverlay(f, () => drainForfeits(onDone));
  }

  function showForfeitOverlay({ victim, text }, onDone) {
    const index = forfeitsShown++;
    const need = (index + 1) * otherKeys.length;
    const isMine = victim === myKey;
    const box = makeBox('border-color:#8b0000;box-shadow:0 0 40px rgba(180,0,40,0.45);');
    box.innerHTML = `
      <div style="text-align:center;font-size:34px;margin-bottom:2px;">🧙</div>
      <div style="font-size:14px;font-weight:bold;color:#ff5060;text-align:center;margin-bottom:4px;letter-spacing:1px;">DARK WIZARD FORFEIT</div>
      <div style="font-size:12px;color:#c9a;text-align:center;margin-bottom:12px;">${isMine ? 'For you' : `For ${esc(gs.players[victim]?.name || '…')}`}</div>
      <div style="font-size:14px;color:#f0e6d0;line-height:1.6;margin-bottom:16px;background:#1a0810;border:1px solid #5a1020;border-radius:10px;padding:12px;">${esc(text)}</div>
      <div style="text-align:center;"><button id="f-ok">${isMine ? "I'll do it" : 'Seen'}</button></div>
      <div id="f-wait" style="display:none;font-size:11px;color:#888;text-align:center;margin-top:8px;">Waiting for everyone to acknowledge…</div>`;
    showOverlay(box);

    let myAck = false;
    function tryClose() {
      if (myAck && forfeitAcksIn >= need) { forfeitAckWaiter = null; closeOverlay(); onDone(); }
    }
    forfeitAckWaiter = tryClose;

    box.querySelector('#f-ok').addEventListener('click', () => {
      box.querySelector('#f-ok').disabled = true;
      box.querySelector('#f-wait').style.display = 'block';
      myAck = true;
      socket.send({ type: MSG.WI_FORFEIT_ACK });
      tryClose();
    });
  }

  // ── End screen ────────────────────────────────────────────────────────────
  function showEndScreen(winnerKey, reason) {
    gs.phase = 'ended';
    setActions('');
    if (activeBattleCleanup) activeBattleCleanup();
    // winnerKey is a single player key for a solo kill, or an array of keys for a
    // merged group-battle kill (only reachable in a 3-player game — see
    // startGroupWizardBattle/doBattleRoundGroup in wizardIslandGame.js).
    const iWon = Array.isArray(winnerKey) ? winnerKey.includes(myKey) : winnerKey === myKey;
    const box = makeBox();
    const myForfeits = gs.players[myKey].forfeitLog;
    const forfeitHTML = (forfeits, label, color) =>
      forfeits.length ? `<div style="margin-bottom:10px;"><div style="font-weight:bold;color:${color};font-size:12px;margin-bottom:4px;">${label}:</div>${forfeits.map(f => `<div style="font-size:11px;color:#e8dfc8;padding:3px 0;border-bottom:1px solid #1a1a2e;">• ${esc(f.text)}</div>`).join('')}</div>` : '';

    box.innerHTML = `
      <div style="font-size:20px;font-weight:bold;color:${iWon ? '#40cc80' : '#ff4040'};text-align:center;margin-bottom:6px;">${iWon ? '🏆 Victory!' : '💀 Defeated'}</div>
      <div style="font-size:12px;color:#888;text-align:center;margin-bottom:16px;">${esc(reason)}</div>
      ${forfeitHTML(myForfeits, 'Your forfeits', '#4a9eff')}
      ${otherKeys.map(k => forfeitHTML(gs.players[k].forfeitLog, `${esc(gs.players[k].name)}'s forfeits`, TOKEN_COLOR[k])).join('')}
      <div style="text-align:center;"><button id="end-lobby">Back to Lobby</button></div>`;
    showOverlay(box);
    box.querySelector('#end-lobby').addEventListener('click', () => {
      closeOverlay();
      navigate(`#/session/${state.sessionId}`);
    });
    if (haptics.isConnected()) {
      if (iWon) haptics.winPattern?.();
      else haptics.losePattern?.();
    }
  }

  // ── Socket message handlers ───────────────────────────────────────────────
  const onDestGo = (ev) => {
    const { destA, destB, destC } = ev.detail;
    processDestGo(destA, destB, destC);
  };

  // Note: defined earlier as inline function; expose via socket listener
  function processDestGo(destA, destB, destC) {
    pendingDest = null;
    // A Mercy press that reached us before this turn's moves summons the wizard at the
    // end of this turn (the server orders it identically for every client).
    if (gs.pendingMercy != null) { gs.mercySummons = gs.pendingMercy; gs.pendingMercy = null; }
    const dests = { A: destA, B: destB, C: destC };
    const fmt = d => d === 'wizard' ? 'the Wizard' : `Island ${d+1}`;
    const order = [myKey, ...otherKeys];
    setStatus(order.map(k => `${esc(gs.players[k].name)} → ${fmt(dests[k])}`).join(' · '));
    setActions('');
    // Animate all tokens moving simultaneously, then process events
    animateTokens(destA, destB, destC, () => {
      const events = resolveDestinations(gs, destA, destB, destC);
      updateHud(); drawBoard();
      setTimeout(() => processEvents(events, 0, () => wizardMovePhase()), 300);
    });
  }

  const onSpellPlayOpp = (ev) => {
    const { spellName, role } = ev.detail;
    const casterKey = role ? keyForRole(role) : oppKey;
    const caster = gs.players[casterKey] || gs.players[oppKey];
    setStatus(`${esc(caster.name)} played spell: ${esc(spellName)}`);
    const spell = SPELL_CARDS.find(s => s.name === spellName);
    if (isRuleSpell(spell)) addActiveRule(spell.name, spell.description, caster.name);
    triggerVibeCard(spell, casterKey, false);
  };

  // Non-destructive: the server only fires peer_left after a 5s grace window, and a
  // reconnect (peer_reconnected) can still land after that — even a genuine-looking drop
  // may just be a network blip, so don't end the match or wipe local state on it. Just
  // cover the screen with a "reconnecting" overlay and put things back if they return.
  // role → player key, matching the server/wire convention (host→A, guest→B, guest2→C).
  function keyForRole(role) {
    return role === 'host' ? 'A' : role === 'guest' ? 'B' : role === 'guest2' ? 'C' : oppKey;
  }
  let preDisconnectStatus = null;
  const onPeerLeft = (ev) => {
    if (document.getElementById('wi-reconn-overlay')) return;
    const who = gs.players[keyForRole(ev?.detail?.role)] || gs.players[oppKey];
    const statusEl = root.querySelector('#wi-status');
    preDisconnectStatus = statusEl ? statusEl.textContent : null;
    const name = esc(who.name);
    setStatus(`${name} disconnected — waiting for them to reconnect…`);
    const reconnOverlay = document.createElement('div');
    reconnOverlay.id = 'wi-reconn-overlay';
    reconnOverlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.78);display:flex;align-items:center;justify-content:center;z-index:500;';
    reconnOverlay.innerHTML = `<div style="color:#e8dfc8;font-size:18px;text-align:center;line-height:1.6;">⚡ Connection lost<br><span style="font-size:14px;opacity:0.7;">${name} disconnected — Reconnecting…</span></div>`;
    document.body.appendChild(reconnOverlay);
  };

  const onPeerReconnected = (ev) => {
    document.getElementById('wi-reconn-overlay')?.remove();
    if (preDisconnectStatus !== null) { setStatus(preDisconnectStatus); preDisconnectStatus = null; }
    const who = gs.players[keyForRole(ev?.detail?.role)] || gs.players[oppKey];
    const name = esc(who.name);
    const toast = document.createElement('div');
    toast.style.cssText = 'position:fixed;top:20px;left:50%;transform:translateX(-50%);background:#2a7a4f;color:#fff;padding:8px 20px;border-radius:8px;z-index:500;font-size:14px;';
    toast.textContent = `${name} reconnected`;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
  };

  socket.addEventListener(MSG.WI_DEST_GO, onDestGo);
  socket.addEventListener(MSG.WI_SPELL_PLAY, onSpellPlayOpp);
  socket.addEventListener(MSG.PEER_LEFT, onPeerLeft);
  socket.addEventListener(MSG.PEER_RECONNECTED, onPeerReconnected);
  socket.addEventListener(MSG.WI_INV_SYNC, onInvSync);
  socket.addEventListener(MSG.WI_BATTLE_ROLL_READY, onEarlyRollReady);
  socket.addEventListener(MSG.WI_MERCY_GO, onMercyGo);
  socket.addEventListener(MSG.WI_OPP_FORFEIT_ACK, onForfeitAck);

  const cleanup = () => {
    window.removeEventListener('resize', resizeCanvas);
    if (resizeObs) resizeObs.disconnect();
    canvas.removeEventListener('click', onBoardClick);
    canvas.removeEventListener('mousemove', onBoardHover);
    canvas.removeEventListener('mouseleave', onBoardLeave);
    socket.removeEventListener(MSG.WI_INV_SYNC, onInvSync);
    socket.removeEventListener(MSG.WI_BATTLE_ROLL_READY, onEarlyRollReady);
    socket.removeEventListener(MSG.WI_MERCY_GO, onMercyGo);
    socket.removeEventListener(MSG.WI_OPP_FORFEIT_ACK, onForfeitAck);
    socket.removeEventListener(MSG.WI_DEST_GO, onDestGo);
    socket.removeEventListener(MSG.WI_SPELL_PLAY, onSpellPlayOpp);
    socket.removeEventListener(MSG.WI_VIBE_CTRL, onWiVibeCtrl);
    socket.removeEventListener(MSG.PEER_LEFT, onPeerLeft);
    socket.removeEventListener(MSG.PEER_RECONNECTED, onPeerReconnected);
    document.getElementById('wi-reconn-overlay')?.remove();
    clearVibeSession();
    clearWhisperSession();
    if (activeBattleCleanup) activeBattleCleanup();
    if (animRafId) { cancelAnimationFrame(animRafId); animRafId = null; }
    if (loopRafId) { cancelAnimationFrame(loopRafId); loopRafId = null; }
    document.getElementById('wi-styles')?.remove();
    vibeModeBarInstance.destroy();
  };
  window.addEventListener('hashchange', cleanup, { once: true });

  // ── Start: show modifier + instructions ───────────────────────────────────
  const startBox = makeBox('max-width:400px;');
  startBox.innerHTML = `
    <div style="text-align:center;font-size:40px;line-height:1;margin-bottom:4px;">🧙</div>
    <div style="font-size:20px;font-weight:bold;color:#e0c0ff;text-align:center;margin-bottom:12px;letter-spacing:1px;">Wizard Island</div>
    <div style="background:linear-gradient(135deg,#24103e,#140a24);border:1px solid #5c3d8c;border-radius:10px;padding:10px;margin-bottom:12px;">
      <div style="font-size:12px;font-weight:bold;color:#f0c040;margin-bottom:4px;">🎲 Game mode: ${esc(gs.modifier.name)}</div>
      <div style="font-size:11px;color:#bbb;line-height:1.5;">${esc(gs.modifier.description)}</div>
    </div>
    <div class="wi-rules-list">
      <div>🗺 Each turn, pick an island to take its card — or the wizard to attack him.</div>
      <div>🃏 You start with nothing. Hold up to ${gs.players[myKey].maxInventory} attack, defence, stamina or armour cards in any mix; their values add up. Spells don't count.</div>
      <div>🎲 A swing rolls 1–Attack against 1–Defence; the attack must be higher. Each swing costs 1 stamina, then the other side strikes back.</div>
      <div>⚔ Two players on one island fight; the first hit wins the card.</div>
      <div>🧥 A hit takes a piece of armour. Hit by the wizard with none left? Draw a Dark Wizard forfeit.</div>
      <div>🧙 The wizard (⚔${gs.wizard.attack} 🛡${gs.wizard.defence} 🧥${gs.wizard.armour}) can't see you, but he's drawn to powerful cards — the more an island crackles, the likelier he lands there. If he lands on you, he strikes first.</div>
      <div>🎯 Hit him to lower a stat. At 0 armour, the next hit kills him and wins the game.</div>
    </div>
    <div style="text-align:center;margin-top:14px;"><button id="wi-start" class="wi-roll-btn">Ready!</button></div>`;
  showOverlay(startBox);
  startBox.querySelector('#wi-start').addEventListener('click', () => {
    closeOverlay();
    proceedToChoosing();
  });
}

// ── Helpers ────────────────────────────────────────────────────────────────
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
