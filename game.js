'use strict';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const $ = (id) => document.getElementById(id);

const ui = {
  start: $('startScreen'), pause: $('pauseScreen'), result: $('resultScreen'),
  hud: $('hud'), mission: $('mission'), touch: $('touchControls'),
  level: $('levelLabel'), score: $('scoreLabel'), best: $('bestLabel'),
  lives: $('livesLabel'), missionText: $('missionText'), progress: $('progressBar'),
  resultTitle: $('resultTitle'), resultText: $('resultText'),
  resultEyebrow: $('resultEyebrow'), resultStats: $('resultStats'),
  next: $('nextBtn'), retry: $('retryBtn'), continue: $('continueBtn'),
  sound: $('soundBtn')
};

const storeKey = 'classicArcadeSaveV1';
let save = loadSave();
let state = 'menu';
let levelIndex = 0;
let score = 0;
let lives = 3;
let levelStartScore = 0;
let levelTime = 0;
let lastTime = 0;
let cameraShake = 0;
let particles = [];
let floaters = [];
let keys = {};
let soundEnabled = true;
let audioCtx = null;
let musicTimer = null;
let game = null;

const colors = ['#2de2e6', '#ff2e88', '#ffe66d', '#8f5cff', '#43ef86'];

function loadSave() {
  try {
    const raw = JSON.parse(localStorage.getItem(storeKey));
    if (raw && Number.isInteger(raw.unlocked)) {
      return { unlocked: Math.min(20, Math.max(1, raw.unlocked)), best: Number(raw.best) || 0 };
    }
  } catch (_) {}
  return { unlocked: 1, best: 0 };
}

function persist() {
  try {
    localStorage.setItem(storeKey, JSON.stringify(save));
  } catch (_) {}
}

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(innerWidth * dpr);
  canvas.height = Math.floor(innerHeight * dpr);
  canvas.style.width = innerWidth + 'px';
  canvas.style.height = innerHeight + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

function createLevel(index) {
  const n = index + 1;
  const w = innerWidth;
  const h = innerHeight;
  const safeTop = Math.min(170, h * .23);
  const safeBottom = h - (matchMedia('(pointer: coarse)').matches ? 155 : 35);
  const rng = mulberry32(1987 + n * 89);
  const coins = [];
  const stars = [];
  const enemies = [];
  const hazards = [];
  const powerups = [];
  const count = Math.min(7 + Math.floor(n * .55), 18);

  for (let i = 0; i < count; i++) {
    const x = 55 + rng() * Math.max(60, w - 110);
    const y = safeTop + 35 + rng() * Math.max(60, safeBottom - safeTop - 70);
    coins.push({ x, y, r: 11, collected: false, phase: rng() * 6 });
  }
  for (let i = 0; i < Math.floor(n / 5) + 1; i++) {
    stars.push({
      x: 70 + rng() * Math.max(60, w - 140),
      y: safeTop + 55 + rng() * Math.max(60, safeBottom - safeTop - 110),
      r: 15, collected: false, phase: rng() * 6
    });
  }

  const enemyCount = Math.min(1 + Math.floor(n / 3), 8);
  for (let i = 0; i < enemyCount; i++) {
    const horizontal = i % 2 === 0;
    const speed = 55 + n * 4 + rng() * 34;
    enemies.push({
      x: 50 + rng() * Math.max(80, w - 100),
      y: safeTop + 50 + rng() * Math.max(80, safeBottom - safeTop - 100),
      r: 17, vx: horizontal ? speed : 0, vy: horizontal ? 0 : speed,
      phase: rng() * 6, type: i % 3
    });
  }

  const hazardCount = Math.min(Math.floor(n / 4), 5);
  for (let i = 0; i < hazardCount; i++) {
    hazards.push({
      x: 55 + rng() * Math.max(80, w - 110),
      y: safeTop + 55 + rng() * Math.max(80, safeBottom - safeTop - 110),
      r: 22 + rng() * 10, phase: rng() * 6
    });
  }

  const powerTypes = ['shield', 'speed', 'magnet'];
  for (let i = 0; i < Math.min(1 + Math.floor(n / 6), 3); i++) {
    powerups.push({
      x: 65 + rng() * Math.max(80, w - 130),
      y: safeTop + 55 + rng() * Math.max(80, safeBottom - safeTop - 110),
      r: 15, type: powerTypes[i % powerTypes.length], collected: false, phase: rng() * 6
    });
  }

  return {
    index, w, h, rng,
    player: { x: w / 2, y: h - 80, r: 18, speed: 245, shield: 0, speedBoost: 0, magnet: 0, invincible: 0 },
    exit: { x: 45 + rng() * Math.max(20, w - 90), y: safeTop + 20, r: 28, open: false },
    coins, stars, enemies, hazards, powerups,
    theme: n % 5,
    goal: count
  };
}

function mulberry32(seed) {
  return function() {
    let t = seed += 0x6D2B79F5;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function startGame(continueLevel = false) {
  ensureAudio();
  levelIndex = continueLevel ? Math.min(save.unlocked - 1, 19) : 0;
  score = continueLevel ? save.best : 0;
  lives = 3;
  levelStartScore = score;
  startLevel(levelIndex);
  ui.start.classList.add('hidden');
  ui.pause.classList.add('hidden');
  ui.result.classList.add('hidden');
  ui.hud.classList.remove('hidden');
  ui.mission.classList.remove('hidden');
  ui.touch.classList.remove('hidden');
  state = 'playing';
  startMusic();
}

function startLevel(index) {
  levelIndex = index;
  levelStartScore = score;
  levelTime = 0;
  particles = [];
  floaters = [];
  game = createLevel(index);
  updateHud();
  ui.missionText.textContent = '׳׳¡׳•׳£ ׳׳× ׳›׳ ׳”׳׳˜׳‘׳¢׳•׳× ׳•׳’׳© ׳׳™׳¦׳™׳׳”';
  ui.progress.style.width = '0%';
  state = 'playing';
  ui.pause.classList.add('hidden');
  ui.result.classList.add('hidden');
}

function updateHud() {
  ui.level.textContent = `${levelIndex + 1} / 20`;
  ui.score.textContent = score.toLocaleString('he-IL');
  ui.best.textContent = save.best.toLocaleString('he-IL');
  ui.lives.textContent = 'ג™¥'.repeat(lives) + 'ג™¡'.repeat(3 - lives);
}

function update(dt) {
  if (state !== 'playing') return;
  levelTime += dt;
  const p = game.player;
  let dx = 0, dy = 0;
  if (keys.ArrowLeft || keys.a) dx--;
  if (keys.ArrowRight || keys.d) dx++;
  if (keys.ArrowUp || keys.w) dy--;
  if (keys.ArrowDown || keys.s) dy++;
  const len = Math.hypot(dx, dy) || 1;
  const boost = p.speedBoost > 0 ? 1.55 : 1;
  p.x += dx / len * p.speed * boost * dt;
  p.y += dy / len * p.speed * boost * dt;
  p.x = clamp(p.x, p.r, innerWidth - p.r);
  p.y = clamp(p.y, 90 + p.r, innerHeight - p.r);
  p.shield = Math.max(0, p.shield - dt);
  p.speedBoost = Math.max(0, p.speedBoost - dt);
  p.magnet = Math.max(0, p.magnet - dt);
  p.invincible = Math.max(0, p.invincible - dt);

  for (const coin of game.coins) {
    if (!coin.collected) {
      if (p.magnet > 0 && dist(p, coin) < 150) {
        coin.x += (p.x - coin.x) * dt * 4;
        coin.y += (p.y - coin.y) * dt * 4;
      }
      if (circleHit(p, coin)) collectCoin(coin);
    }
  }
  for (const star of game.stars) {
    if (!star.collected && circleHit(p, star)) collectStar(star);
  }
  for (const power of game.powerups) {
    if (!power.collected && circleHit(p, power)) collectPower(power);
  }

  for (const enemy of game.enemies) {
    enemy.x += enemy.vx * dt;
    enemy.y += enemy.vy * dt;
    if (enemy.x < enemy.r || enemy.x > innerWidth - enemy.r) enemy.vx *= -1;
    if (enemy.y < 90 + enemy.r || enemy.y > innerHeight - enemy.r) enemy.vy *= -1;
    enemy.x = clamp(enemy.x, enemy.r, innerWidth - enemy.r);
    enemy.y = clamp(enemy.y, 90 + enemy.r, innerHeight - enemy.r);
    if (circleHit(p, enemy) && p.invincible <= 0) hitPlayer();
  }

  for (const hazard of game.hazards) {
    if (circleHit(p, hazard) && p.invincible <= 0) hitPlayer();
  }

  const remaining = game.coins.filter(c => !c.collected).length;
  game.exit.open = remaining === 0;
  ui.progress.style.width = `${(game.goal - remaining) / game.goal * 100}%`;
  if (game.exit.open && circleHit(p, game.exit)) completeLevel();

  particles.forEach(pt => {
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += 120 * dt;
    pt.life -= dt;
  });
  particles = particles.filter(pt => pt.life > 0);
  floaters.forEach(f => { f.y -= 35 * dt; f.life -= dt; });
  floaters = floaters.filter(f => f.life > 0);
  cameraShake = Math.max(0, cameraShake - dt * 3);
}

function collectCoin(coin) {
  coin.collected = true;
  score += 100;
  burst(coin.x, coin.y, '#ffe66d', 10);
  floater(coin.x, coin.y, '+100');
  beep(660, .07, 'sine', .04);
  updateHud();
}

function collectStar(star) {
  star.collected = true;
  score += 500;
  burst(star.x, star.y, '#ff2e88', 18);
  floater(star.x, star.y, 'ג˜… +500');
  beep(880, .12, 'triangle', .055);
  updateHud();
}

function collectPower(power) {
  power.collected = true;
  const p = game.player;
  if (power.type === 'shield') p.shield = 8;
  if (power.type === 'speed') p.speedBoost = 8;
  if (power.type === 'magnet') p.magnet = 8;
  score += 250;
  burst(power.x, power.y, '#2de2e6', 20);
  floater(power.x, power.y, power.type === 'shield' ? '׳׳’׳!' : power.type === 'speed' ? '׳׳”׳™׳¨׳•׳×!' : '׳׳’׳ ׳˜!');
  beep(440, .18, 'square', .04);
  updateHud();
}

function hitPlayer() {
  const p = game.player;
  if (p.shield > 0) {
    p.shield = 0;
    p.invincible = 1;
    burst(p.x, p.y, '#2de2e6', 24);
    floater(p.x, p.y, '׳׳’׳ ׳ ׳©׳‘׳¨!');
    beep(180, .15, 'sawtooth', .05);
    return;
  }
  p.invincible = 1.5;
  lives--;
  cameraShake = .8;
  burst(p.x, p.y, '#ff2e88', 28);
  beep(110, .22, 'sawtooth', .06);
  updateHud();
  if (lives <= 0) gameOver();
}

function completeLevel() {
  if (state !== 'playing') return;
  state = 'transition';
  const bonus = Math.max(0, 1500 - Math.floor(levelTime * 20));
  score += bonus;
  const completed = levelIndex + 1;
  if (completed >= save.unlocked) save.unlocked = Math.min(20, completed + 1);
  save.best = Math.max(save.best, score);
  persist();
  updateHud();
  burst(game.exit.x, game.exit.y, '#ffe66d', 44);
  beep(1040, .28, 'triangle', .06);
  setTimeout(() => showResult(true, bonus), 500);
}

function gameOver() {
  state = 'gameover';
  save.best = Math.max(save.best, score);
  persist();
  showResult(false, 0);
}

function showResult(won, bonus) {
  state = won ? 'levelComplete' : 'gameover';
  ui.result.classList.remove('hidden');
  ui.touch.classList.add('hidden');
  ui.resultEyebrow.textContent = won ? `׳©׳׳‘ ${levelIndex + 1} ׳”׳•׳©׳׳` : '׳”׳׳©׳—׳§ ׳ ׳’׳׳¨';
  ui.resultTitle.textContent = won ? (levelIndex === 19 ? '׳׳׳•׳£ ׳”׳׳¨׳§׳™׳™׳“!' : '׳׳¢׳•׳׳”!') : '׳ ׳¡׳• ׳©׳•׳‘!';
  ui.resultText.textContent = won
    ? (levelIndex === 19 ? '׳¡׳™׳™׳׳×׳ ׳׳× ׳›׳ 20 ׳”׳©׳׳‘׳™׳!' : '׳”׳™׳¦׳™׳׳” ׳ ׳₪׳×׳—׳” ג€” ׳§׳“׳™׳׳” ׳׳©׳׳‘ ׳”׳‘׳.')
    : '׳”׳ ׳™׳¡׳™׳•׳ ׳•׳× ׳ ׳’׳׳¨׳•, ׳׳‘׳ ׳”׳©׳™׳ ׳ ׳©׳׳¨.';
  ui.resultStats.innerHTML = `<span>׳ ׳™׳§׳•׳“ ${score.toLocaleString('he-IL')}</span>${won ? `<span>׳‘׳•׳ ׳•׳¡ ${bonus}</span>` : ''}`;
  ui.next.classList.toggle('hidden', !won);
  ui.retry.classList.toggle('hidden', won);
  ui.next.textContent = levelIndex === 19 ? '׳©׳—׳§ ׳׳—׳“׳©' : '׳©׳׳‘ ׳”׳‘׳';
  stopMusic();
}

function retryLevel() {
  score = levelStartScore;
  lives = 3;
  startLevel(levelIndex);
  ui.result.classList.add('hidden');
  ui.touch.classList.remove('hidden');
  startMusic();
}

function nextLevel() {
  if (levelIndex >= 19) {
    levelIndex = 0;
    score = 0;
    lives = 3;
  } else {
    levelIndex++;
  }
  startLevel(levelIndex);
  ui.result.classList.add('hidden');
  ui.touch.classList.remove('hidden');
  startMusic();
}

function pause() {
  if (state !== 'playing') return;
  state = 'paused';
  ui.pause.classList.remove('hidden');
  ui.touch.classList.add('hidden');
  stopMusic();
}

function resume() {
  state = 'playing';
  ui.pause.classList.add('hidden');
  ui.touch.classList.remove('hidden');
  startMusic();
}

function goMenu() {
  state = 'menu';
  stopMusic();
  ui.pause.classList.add('hidden');
  ui.result.classList.add('hidden');
  ui.hud.classList.add('hidden');
  ui.mission.classList.add('hidden');
  ui.touch.classList.add('hidden');
  ui.start.classList.remove('hidden');
  ui.continue.classList.toggle('hidden', save.unlocked <= 1);
  ui.continue.textContent = `׳”׳׳©׳ ׳׳©׳׳‘ ${save.unlocked}`;
}

function draw() {
  const w = innerWidth, h = innerHeight;
  ctx.save();
  if (cameraShake > 0) ctx.translate((Math.random() - .5) * 12 * cameraShake, (Math.random() - .5) * 12 * cameraShake);
  drawBackground(w, h);
  if (game && state !== 'menu') drawGame();
  ctx.restore();
}

function drawBackground(w, h) {
  const theme = game ? game.theme : 0;
  const palettes = [
    ['#09041f', '#25114d'],
    ['#071a34', '#0f4561'],
    ['#21072d', '#5b135c'],
    ['#071e1a', '#15513e'],
    ['#24120a', '#743018']
  ];
  const [a, b] = palettes[theme];
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, a); grad.addColorStop(1, b);
  ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = .16;
  ctx.strokeStyle = '#2de2e6';
  ctx.lineWidth = 1;
  const grid = 48;
  for (let x = 0; x < w; x += grid) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
  for (let y = 0; y < h; y += grid) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
  ctx.globalAlpha = 1;
}

function drawGame() {
  const t = performance.now() / 1000;
  for (const hazard of game.hazards) drawHazard(hazard, t);
  for (const coin of game.coins) if (!coin.collected) drawCoin(coin, t);
  for (const star of game.stars) if (!star.collected) drawStar(star, t);
  for (const power of game.powerups) if (!power.collected) drawPower(power, t);
  drawExit(game.exit, t);
  for (const enemy of game.enemies) drawEnemy(enemy, t);
  drawPlayer(game.player, t);
  drawParticles();
}

function drawCoin(c, t) {
  ctx.save(); ctx.translate(c.x, c.y);
  ctx.scale(.55 + Math.abs(Math.sin(t * 4 + c.phase)) * .45, 1);
  ctx.shadowBlur = 16; ctx.shadowColor = '#ffe66d';
  ctx.fillStyle = '#ffe66d'; ctx.beginPath(); ctx.arc(0, 0, c.r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#d88b20'; ctx.beginPath(); ctx.arc(0, 0, c.r * .55, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff3a3'; ctx.fillRect(-2, -6, 4, 12);
  ctx.restore();
}

function drawStar(s, t) {
  ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(t * 1.7 + s.phase);
  ctx.shadowBlur = 22; ctx.shadowColor = '#ff2e88';
  ctx.fillStyle = '#ff2e88'; starPath(0, 0, s.r, s.r * .45, 5); ctx.fill();
  ctx.restore();
}

function starPath(x, y, outer, inner, points) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 ? inner : outer;
    const a = -Math.PI / 2 + i * Math.PI / points;
    const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
    i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
  }
  ctx.closePath();
}

function drawPower(p, t) {
  ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(t);
  ctx.shadowBlur = 20; ctx.shadowColor = '#2de2e6';
  ctx.fillStyle = p.type === 'shield' ? '#2de2e6' : p.type === 'speed' ? '#ffe66d' : '#8f5cff';
  ctx.beginPath(); ctx.arc(0, 0, p.r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 16px Rubik';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(p.type === 'shield' ? 'ג—†' : p.type === 'speed' ? 'ֲ»' : 'U', 0, 0);
  ctx.restore();
}

function drawEnemy(e, t) {
  ctx.save(); ctx.translate(e.x, e.y);
  ctx.shadowBlur = 18; ctx.shadowColor = '#ff2e88';
  ctx.fillStyle = e.type === 0 ? '#ff2e88' : e.type === 1 ? '#8f5cff' : '#ff6534';
  ctx.beginPath(); ctx.arc(0, 0, e.r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-6, -4, 4, 0, 7); ctx.arc(6, -4, 4, 0, 7); ctx.fill();
  ctx.fillStyle = '#09041f'; ctx.beginPath(); ctx.arc(-6, -4, 2, 0, 7); ctx.arc(6, -4, 2, 0, 7); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-7, 7); ctx.lineTo(7, 7); ctx.stroke();
  ctx.restore();
}

function drawHazard(h, t) {
  ctx.save(); ctx.translate(h.x, h.y); ctx.rotate(t * .6 + h.phase);
  ctx.shadowBlur = 14; ctx.shadowColor = '#ff6534';
  ctx.fillStyle = '#ff6534';
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    ctx.save(); ctx.rotate(a); ctx.fillRect(-4, -h.r, 8, h.r * 1.7); ctx.restore();
  }
  ctx.beginPath(); ctx.arc(0, 0, h.r * .55, 0, 7); ctx.fill();
  ctx.restore();
}

function drawExit(e, t) {
  ctx.save(); ctx.translate(e.x, e.y);
  ctx.globalAlpha = e.open ? 1 : .28;
  ctx.shadowBlur = e.open ? 26 : 0; ctx.shadowColor = '#43ef86';
  ctx.strokeStyle = '#43ef86'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(0, 0, e.r + Math.sin(t * 5) * 2, 0, 7); ctx.stroke();
  ctx.fillStyle = '#43ef86'; ctx.beginPath(); ctx.arc(0, 0, e.r * .55, 0, 7); ctx.fill();
  ctx.fillStyle = '#09041f'; ctx.font = 'bold 14px Rubik'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(e.open ? 'EXIT' : 'LOCK', 0, 0);
  ctx.restore();
}

function drawPlayer(p, t) {
  ctx.save(); ctx.translate(p.x, p.y);
  if (p.invincible > 0 && Math.floor(t * 12) % 2) ctx.globalAlpha = .35;
  ctx.shadowBlur = 22; ctx.shadowColor = p.shield > 0 ? '#2de2e6' : '#ffe66d';
  ctx.fillStyle = '#ffe66d'; ctx.beginPath(); ctx.arc(0, 0, p.r, 0, 7); ctx.fill();
  ctx.fillStyle = '#ff2e88'; ctx.beginPath(); ctx.arc(0, 2, p.r * .68, 0, Math.PI); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-6, -5, 4, 0, 7); ctx.arc(6, -5, 4, 0, 7); ctx.fill();
  ctx.fillStyle = '#09041f'; ctx.beginPath(); ctx.arc(-6, -5, 2, 0, 7); ctx.arc(6, -5, 2, 0, 7); ctx.fill();
  if (p.shield > 0) {
    ctx.strokeStyle = '#2de2e6'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, p.r + 8 + Math.sin(t * 7) * 2, 0, 7); ctx.stroke();
  }
  ctx.restore();
}

function drawParticles() {
  for (const pt of particles) {
    ctx.globalAlpha = Math.min(1, pt.life * 3);
    ctx.fillStyle = pt.color;
    ctx.fillRect(pt.x, pt.y, pt.size, pt.size);
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center'; ctx.font = '900 16px Rubik';
  for (const f of floaters) {
    ctx.globalAlpha = Math.min(1, f.life * 2);
    ctx.fillStyle = '#fff'; ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
}

function burst(x, y, color, count) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, speed = 40 + Math.random() * 160;
    particles.push({ x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life: .5 + Math.random() * .5, size: 2 + Math.random() * 5, color });
  }
}

function floater(x, y, text) {
  floaters.push({ x, y, text, life: .85 });
}

function circleHit(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r;
}
function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }

function ensureAudio() {
  if (!audioCtx) {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (Audio) audioCtx = new Audio();
  }
  if (audioCtx?.state === 'suspended') audioCtx.resume();
}

function beep(freq, duration, type = 'square', volume = .04) {
  if (!soundEnabled || !audioCtx) return;
  const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
  osc.frequency.value = freq; osc.type = type;
  gain.gain.setValueAtTime(volume, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(.001, audioCtx.currentTime + duration);
  osc.connect(gain); gain.connect(audioCtx.destination);
  osc.start(); osc.stop(audioCtx.currentTime + duration);
}

function startMusic() {
  stopMusic();
  if (!soundEnabled || !audioCtx) return;
  const notes = [220, 277, 330, 277, 196, 247, 294, 247];
  let i = 0;
  musicTimer = setInterval(() => { beep(notes[i++ % notes.length], .16, 'triangle', .018); }, 220);
}
function stopMusic() {
  if (musicTimer) clearInterval(musicTimer);
  musicTimer = null;
}

function loop(now) {
  const dt = Math.min(.033, (now - lastTime) / 1000 || 0);
  lastTime = now;
  update(dt); draw();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

function setKey(code, down) {
  const map = { ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight', ArrowUp: 'ArrowUp', ArrowDown: 'ArrowDown',
    KeyA: 'a', KeyD: 'd', KeyW: 'w', KeyS: 's' };
  if (map[code]) keys[map[code]] = down;
}
window.addEventListener('keydown', e => {
  if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space'].includes(e.code)) e.preventDefault();
  setKey(e.code, true);
  if (e.code === 'Escape') state === 'playing' ? pause() : state === 'paused' ? resume() : null;
});
window.addEventListener('keyup', e => setKey(e.code, false));

document.querySelectorAll('[data-key]').forEach(btn => {
  const code = btn.dataset.key;
  const on = e => { e.preventDefault(); setKey(code, true); };
  const off = e => { e.preventDefault(); setKey(code, false); };
  btn.addEventListener('pointerdown', on);
  btn.addEventListener('pointerup', off);
  btn.addEventListener('pointercancel', off);
  btn.addEventListener('pointerleave', off);
});

$('startBtn').addEventListener('click', () => startGame(false));
ui.continue.addEventListener('click', () => startGame(true));
$('pauseBtn').addEventListener('click', pause);
$('resumeBtn').addEventListener('click', resume);
$('restartPauseBtn').addEventListener('click', () => {
  score = levelStartScore; lives = 3; startLevel(levelIndex);
  ui.touch.classList.remove('hidden'); startMusic();
});
$('menuBtn').addEventListener('click', goMenu);
$('resultMenuBtn').addEventListener('click', goMenu);
ui.next.addEventListener('click', nextLevel);
ui.retry.addEventListener('click', retryLevel);
ui.sound.addEventListener('click', () => {
  soundEnabled = !soundEnabled;
  ui.sound.textContent = `׳¦׳׳™׳: ${soundEnabled ? '׳₪׳•׳¢׳' : '׳׳•׳©׳×׳§'}`;
  if (soundEnabled) { ensureAudio(); startMusic(); } else stopMusic();
});

goMenu();
