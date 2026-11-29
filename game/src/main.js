// WRECK YARD — main game: tools, challenges, scoring, screenshot staging.
// Vanilla JS, offline. Canvas is 1280x800 logical; ground at y = 740.

import { World, Body, Joint, mulberry32 } from './physics.js';
import { Particles, drawBody, drawBackground } from './render.js';
import { Sfx } from './audio.js';

const W = 1280, H = 800, GROUND = 740;
const $ = (id) => document.getElementById(id);
const canvas = $('game');
const ctx = canvas.getContext('2d');

const sfx = new Sfx();
const particles = new Particles();

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot') || null;
const SEED = parseInt(params.get('seed') || '7', 10);

const game = {
  world: null,
  level: 'free',
  tool: 'box',
  score: 0,
  partsPlaced: 0,
  booms: 0,
  bestWreck: 0,
  stars: {},
  startTime: 0,
  elapsed: 0,
  paused: false,
  shake: 0,
  time: 0,
  mouse: { x: 640, y: 300, down: false },
  dragStart: null,
  grabbed: null,
  wrecker: null, // { anchor, ball, joint }
  cannonCooldown: 0,
  quakeCooldown: 0,
  targets: [], // bodies whose displacement measures wrecked%
  targetHome: new Map(),
  truck: null,
  truckMotor: false,
  bucketBall: null,
  bucket: null,
  won: false,
  toastTimer: 0,
  verdict: 'Unproven',
};

try {
  game.stars = JSON.parse(localStorage.getItem('wreckyard-stars') || '{}');
  game.bestWreck = parseInt(localStorage.getItem('wreckyard-best') || '0', 10);
} catch { /* storage unavailable: play without saving */ }
function saveStars() {
  try {
    localStorage.setItem('wreckyard-stars', JSON.stringify(game.stars));
    localStorage.setItem('wreckyard-best', String(game.bestWreck));
  } catch { /* ignore */ }
}

// ---------- levels ----------

function newWorld() {
  const w = new World({ groundY: GROUND, width: W });
  w.onImpact = (a, b, speed, x, y) => {
    if (speed > 300) {
      const pts = Math.min(50, Math.round(speed / 20));
      game.score += pts;
      particles.burst(x, y, Math.min(14, Math.round(speed / 60)), ['#d8c49a', '#f5a623', '#fff'], 200, 0.5, 4);
      sfx.thud(speed);
      if (a && a.kind === 'bomb' && speed > 520) detonate(a);
      if (b && b.kind === 'bomb' && speed > 520) detonate(b);
    }
    if (speed > 700) game.shake = Math.max(game.shake, 6);
  };
  return w;
}

function clearWrecker() {
  if (!game.wrecker) return;
  game.wrecker.ball.dead = true;
  game.wrecker.anchor.dead = true;
  game.wrecker = null;
}

function loadLevel(name) {
  game.level = name;
  game.world = newWorld();
  game.targets = [];
  game.targetHome = new Map();
  game.truck = null;
  game.truckMotor = false;
  game.bucketBall = null;
  game.bucket = null;
  game.anchors = null;
  game.won = false;
  game.elapsed = 0;
  game.startTime = performance.now();
  clearWrecker();
  hideBanner();
  const w = game.world;
  const rnd = mulberry32(SEED * 31 + name.length * 7);

  if (name === 'tower') {
    // a proud tower of crates with a golden crate on top
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4 - i; j++) {
        const b = w.box(560 + j * 54 + i * 27, GROUND - 27 - i * 54, 52, 52, { kind: 'crate' });
        game.targets.push(b);
      }
    }
    const gold = w.box(640, GROUND - 27 - 4 * 54 - 30, 56, 56, { kind: 'target', density: 0.8 });
    game.targets.push(gold);
    // a couple of balls lying around, for throwing
    w.circle(300, GROUND - 24, 24, { kind: 'ball', restitution: 0.55 });
    w.circle(980, GROUND - 24, 24, { kind: 'ball', restitution: 0.55 });
    setGoal('TOWER TAKEDOWN — knock the golden crate off its perch.');
  } else if (name === 'bridge') {
    // two cliffs with a pit between them; a stone pier stands mid-pit, so a
    // bridge is two short spans, not one impossible one
    const left = w.box(215, GROUND - 50, 430, 100, { kind: 'pillar', pinned: true });
    const right = w.box(1065, GROUND - 50, 430, 100, { kind: 'pillar', pinned: true });
    left.color = '#5d6b7a'; right.color = '#5d6b7a';
    const pier = w.box(640, GROUND - 50, 60, 100, { kind: 'pillar', pinned: true });
    pier.color = '#5d6b7a';
    // pit floor far below so the truck can fall in
    const pit = w.box(640, GROUND + 260, 420, 40, { kind: 'pillar', pinned: true });
    pit.dead = false;
    // anchor points sit at plank-centerline height (support top minus half
    // the plank thickness): pinning a plank end to the support top itself
    // would drag it 8 px low and lever it off the pier
    game.anchors = [{ x: 430, y: GROUND - 106 }, { x: 850, y: GROUND - 106 }];
    // the truck is ONE rolling circle, not a body on pinned wheels: a wheel
    // climbs a 12 px step on its own (proven in isolation), but a body hung
    // from two slack axle joints sags onto the ground, drags its belly, and
    // jams against the step no matter how the slack is tuned. The circle
    // rolls; the truck box is drawn axis-aligned on top of it (see render).
    const truck = w.circle(180, GROUND - 126, 26, { kind: 'truck', friction: 0.5, restitution: 0.1 });
    game.truck = truck;
    game.truckWheels = [];
    w.circle(150, GROUND - 100 - 24, 24, { kind: 'ball', restitution: 0.5 });
    setGoal('BRIDGE RUN — build a bridge, then press GO and get the truck across.');
  } else if (name === 'bucket') {
    // a bucket (open-top container) on the right, a ball on a ledge on the left
    const bx = 980, by = GROUND - 60;
    const bottom = w.box(bx, by + 20, 130, 16, { kind: 'bucket', pinned: true });
    const leftWall = w.box(bx - 62, by - 20, 14, 90, { kind: 'bucket', pinned: true });
    const rightWall = w.box(bx + 62, by - 20, 14, 90, { kind: 'bucket', pinned: true });
    void bottom; void leftWall; void rightWall;
    game.bucket = { x: bx, y: by, r: 55 };
    // ledge for the ball
    w.box(180, 420, 200, 20, { kind: 'pillar', pinned: true });
    const ball = w.circle(180, 380, 24, { kind: 'target', restitution: 0.45 });
    game.bucketBall = ball;
    game.targets = [ball];
    setGoal('BUCKET DROP — guide the golden ball into the bucket. Build ramps, not excuses.');
  } else {
    // free build: a starter tower + a plank bridge stub so the yard never looks empty
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3 - i; j++) {
        w.box(880 + j * 54 + i * 27, GROUND - 27 - i * 54, 52, 52, { kind: 'crate' });
      }
    }
    w.box(300, GROUND - 8, 200, 16, { kind: 'plank', angle: -0.12 });
    w.circle(300, GROUND - 60, 22, { kind: 'ball', restitution: 0.6 });
    w.circle(1120, GROUND - 24, 24, { kind: 'ball', restitution: 0.6 });
    setGoal('FREE BUILD — no rules, no mercy. Build something doomed.');
  }

  for (const b of game.targets) game.targetHome.set(b.id, { x: b.x, y: b.y });
  document.querySelectorAll('.level').forEach((el) => el.classList.toggle('active', el.dataset.level === name));
  updateStarsUI();
  updateRecordUI();
  setStatus('Yard ready. Build something doomed.');
}

// ---------- goals / scoring ----------

function setGoal(text) { $('goal-text').textContent = text; $('btn-go').classList.toggle('hidden', game.level !== 'bridge'); }
function setStatus(text) { $('status-line').textContent = text; }

function wreckedPct() {
  if (!game.targets.length) return 0;
  let displaced = 0;
  for (const b of game.targets) {
    const home = game.targetHome.get(b.id);
    if (!home || b.dead) { displaced++; continue; }
    const d = Math.hypot(b.x - home.x, b.y - home.y);
    if (d > 80 || Math.abs(b.angle) > 0.6) displaced++;
  }
  return Math.round((displaced / game.targets.length) * 100);
}

function showBanner(title, sub, stars) {
  $('banner-title').textContent = title;
  $('banner-sub').textContent = sub;
  $('banner-stars').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
  $('banner').classList.remove('hidden');
  sfx.win();
  particles.confetti(640, 300, 90);
}

function hideBanner() { $('banner').classList.add('hidden'); }

function toast(text, ms = 2600) {
  const el = $('toast');
  el.textContent = text;
  el.classList.remove('hidden');
  game.toastTimer = ms;
}

function awardStars(level, n) {
  if ((game.stars[level] || 0) < n) {
    game.stars[level] = n;
    saveStars();
    updateStarsUI();
  }
}

function updateStarsUI() {
  for (const lvl of ['free', 'tower', 'bridge', 'bucket']) {
    const el = $('stars-' + lvl);
    if (!el) continue;
    const n = game.stars[lvl] || 0;
    el.textContent = n ? '★'.repeat(n) + '☆'.repeat(3 - n) : '';
  }
}

function updateRecordUI() {
  $('rec-wreck').textContent = game.bestWreck + '%';
  $('rec-parts').textContent = String(game.partsPlaced);
  $('rec-booms').textContent = String(game.booms);
  const v = game.bestWreck >= 90 ? 'Certified Menace' : game.bestWreck >= 50 ? 'Respectable Wrecker' : game.bestWreck > 0 ? 'Amateur Demolitionist' : 'Unproven';
  $('rec-verdict').textContent = v;
}

function checkWin() {
  if (game.won) return;
  const w = game.world;
  if (game.level === 'tower') {
    const gold = game.targets[game.targets.length - 1];
    if (!gold) return;
    const home = game.targetHome.get(gold.id);
    const d = gold.dead ? 9999 : Math.hypot(gold.x - home.x, gold.y - home.y);
    if (d > 120 || gold.y > GROUND - 80) {
      game.won = true;
      const t = game.elapsed;
      const stars = t < 20 ? 3 : t < 45 ? 2 : 1;
      awardStars('tower', stars);
      game.score += 500 * stars;
      showBanner('TOWER DOWN!', `The golden crate is off its perch. ${t.toFixed(1)}s. The tower never stood a chance.`, stars);
      setStatus('Tower down. The yard salutes your demolition.');
    }
  } else if (game.level === 'bridge') {
    const t = game.truck;
    if (!t) return;
    if (t.x > 1000 && t.y < GROUND - 40) {
      game.won = true;
      const parts = game.partsPlaced;
      const stars = parts <= 4 ? 3 : parts <= 7 ? 2 : 1;
      awardStars('bridge', stars);
      game.score += 500 * stars;
      showBanner('BRIDGE HOLDS!', `The truck made it across on ${parts} parts. Engineering? Luck? Who cares.`, stars);
      setStatus('Truck across. The bridge holds. Mostly.');
    } else if (t.y > GROUND + 30 || t.dead) {
      toast('The truck is swimming. Press RESET SCENE and build a stronger bridge.');
      setStatus('Truck lost to the pit. Rebuild and retry.');
      game.truck = null;
      setTimeout(() => { if (game.level === 'bridge' && !game.truck) loadLevel('bridge'); }, 1800);
    }
  } else if (game.level === 'bucket') {
    const b = game.bucketBall;
    if (!b || b.dead) return;
    const dx = b.x - game.bucket.x, dy = b.y - game.bucket.y;
    if (Math.abs(dx) < 45 && dy > -50 && dy < 40 && Math.abs(b.vy) < 300) {
      game.won = true;
      const parts = game.partsPlaced;
      const stars = parts <= 3 ? 3 : parts <= 6 ? 2 : 1;
      awardStars('bucket', stars);
      game.score += 500 * stars;
      showBanner('SPLASHDOWN!', `Ball in the bucket with ${parts} parts. Gravity did most of the work. You did the rest.`, stars);
      setStatus('Ball in the bucket. Beautiful.');
    }
  }
}

// ---------- tools ----------

function bodyAt(x, y) {
  const bs = game.world.bodies;
  for (let i = bs.length - 1; i >= 0; i--) {
    const b = bs[i];
    if (b.dead || b.pinned && b.kind === 'pillar') continue;
    if (b.type === 'circle') {
      if (Math.hypot(x - b.x, y - b.y) <= b.r + 4) return b;
    } else {
      const l = b.worldToLocal(x, y);
      if (Math.abs(l.x) <= b.w / 2 + 4 && Math.abs(l.y) <= b.h / 2 + 4) return b;
    }
  }
  return null;
}

// Pin a plank to any bridge anchor it passes near: the joint holds the
// point ON the plank closest to the anchor, so a long plank lying across a
// cliff edge is pinned where it lies, not dragged by its end to the anchor.
function pinPlankToAnchors(p) {
  if (game.level !== 'bridge' || !game.anchors) return;
  const w = game.world;
  for (const a of game.anchors) {
    const local = p.worldToLocal(a.x, a.y);
    const lx = Math.max(-p.w / 2 + 5, Math.min(p.w / 2 - 5, local.x));
    const pt = p.localToWorld(lx, 0);
    if (Math.hypot(pt.x - a.x, pt.y - a.y) < 70) {
      w.addJoint(new Joint(p, lx, 0, null, 0, 0, a.x, a.y));
      if (!SHOT) toast('Plank anchored. That point is not going anywhere.');
    }
  }
}

function placePart(tool, x0, y0, x1, y1) {
  const w = game.world;
  const dx = x1 - x0, dy = y1 - y0;
  const dist = Math.hypot(dx, dy);
  let b = null;
  if (tool === 'box') {
    const s = Math.max(26, Math.min(120, dist || 52));
    b = w.box(x0, y0, s, s, { kind: 'crate' });
  } else if (tool === 'plank') {
    const len = Math.max(50, Math.min(320, dist || 140));
    const ang = dist > 8 ? Math.atan2(dy, dx) : 0;
    const cx = x0 + Math.cos(ang) * len / 2, cy = y0 + Math.sin(ang) * len / 2;
    b = w.box(cx, cy, len, 12, { kind: 'plank', angle: ang });
    pinPlankToAnchors(b);
  } else if (tool === 'ball') {
    b = w.circle(x0, y0, 22, { kind: 'ball', restitution: 0.6 });
  } else if (tool === 'wheel') {
    b = w.circle(x0, y0, 26, { kind: 'wheel', restitution: 0.35, friction: 0.7 });
  } else if (tool === 'bomb') {
    b = w.circle(x0, y0, 18, { kind: 'bomb', restitution: 0.2, density: 1.4 });
  }
  if (b) {
    game.partsPlaced++;
    updateRecordUI();
    sfx.place();
  }
  return b;
}

function detonate(bomb) {
  if (!bomb || bomb.dead) return;
  const w = game.world;
  const x = bomb.x, y = bomb.y;
  bomb.dead = true;
  game.booms++;
  game.score += 50;
  updateRecordUI();
  w.wakeNear(x, y, 300);
  for (const b of w.bodies) {
    if (b.dead || b.pinned) continue;
    const dx = b.x - x, dy = b.y - y;
    const d = Math.hypot(dx, dy);
    if (d < 280 && d > 1) {
      const f = (1 - d / 280) * 1500;
      b.asleep = false; b.sleepy = 0;
      b.vx += (dx / d) * f * b.invMass * 2.2;
      b.vy += (dy / d) * f * b.invMass * 2.2 - 160;
      b.angVel += (Math.random() - 0.5) * 6;
    }
  }
  particles.burst(x, y, 46, ['#ffd94a', '#ff7a3c', '#e2483d', '#555'], 520, 1.0, 7);
  particles.burst(x, y, 20, ['#fff', '#ffe9b0'], 300, 0.6, 4);
  game.shake = 16;
  sfx.boom();
  setStatus('Boom. The neighbours felt that one.');
}

function fireCannon(tx, ty) {
  if (game.cannonCooldown > 0) return;
  game.cannonCooldown = 0.8;
  const w = game.world;
  const ox = 60, oy = GROUND - 40;
  const dx = tx - ox, dy = ty - oy;
  const d = Math.hypot(dx, dy) || 1;
  const shell = w.circle(ox, oy, 13, { kind: 'shell', density: 2.5, restitution: 0.2 });
  shell.vx = (dx / d) * 980;
  shell.vy = (dy / d) * 980 - 60;
  shell.born = game.time;
  particles.burst(ox, oy, 12, ['#ffd94a', '#fff'], 260, 0.4, 4);
  game.shake = Math.max(game.shake, 4);
  sfx.launch();
  setStatus('Cannon away. Somewhere, a tower is nervous.');
}

function doQuake() {
  if (game.quakeCooldown > 0) return;
  game.quakeCooldown = 3;
  const w = game.world;
  w.wakeNear(640, 400, 2000);
  for (const b of w.bodies) {
    if (b.dead || b.pinned) continue;
    b.vx += (Math.random() - 0.5) * 520;
    b.vy -= Math.random() * 200;
    b.angVel += (Math.random() - 0.5) * 4;
  }
  game.shake = 18;
  sfx.quake();
  setStatus('EARTHQUAKE. The yard objects. The yard always objects.');
}

function ensureWrecker() {
  if (game.wrecker) return;
  const w = game.world;
  // rope 420 px: the anchor sits at the top of the yard (y=46) and the
  // ball must reach the tower's golden crate (y=467). A 284 px rope only
  // reaches y=330, so the wrecker could never touch the tower at all.
  const anchor = w.box(500, 46, 12, 12, { pinned: true, kind: 'anchor' });
  const ball = w.circle(500, 466, 34, { kind: 'wrecker', density: 3, restitution: 0.15, friction: 0.3 });
  const joint = new Joint(anchor, 0, 0, ball, 0, 0);
  w.addJoint(joint);
  game.wrecker = { anchor, ball, joint };
  setStatus('Wrecker ready. Drag the ball back, let go, watch the chaos.');
}

// ---------- input ----------

function canvasPos(e) {
  const r = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - r.left) / r.width) * W,
    y: ((e.clientY - r.top) / r.height) * H,
  };
}

canvas.addEventListener('mousedown', (e) => {
  sfx.ensure();
  const p = canvasPos(e);
  game.mouse.x = p.x; game.mouse.y = p.y;
  game.mouse.down = true;
  const tool = game.tool;
  if (tool === 'grab' || tool === 'wrecking') {
    const b = bodyAt(p.x, p.y);
    if (b && !b.pinned) {
      game.grabbed = b;
      b.asleep = false; b.sleepy = 0;
      game.world.wakeNear(b.x, b.y, 120);
    }
    if (tool === 'wrecking') ensureWrecker();
  } else if (tool === 'pin') {
    const b = bodyAt(p.x, p.y);
    if (b && b.kind !== 'pillar') {
      b.setPinned(!b.pinned);
      toast(b.pinned ? 'Pinned in mid-air. Gravity is furious.' : 'Unpinned. Gravity says thanks.');
      sfx.click();
    }
  } else if (tool === 'erase') {
    const b = bodyAt(p.x, p.y);
    if (b && b.kind !== 'pillar') {
      b.dead = true;
      game.world.wakeNear(b.x, b.y, 120);
      particles.burst(p.x, p.y, 10, ['#d8c49a'], 160, 0.4, 4);
      sfx.pop();
    }
  } else if (tool === 'cannon') {
    fireCannon(p.x, p.y);
  } else if (tool === 'quake') {
    doQuake();
  } else if (tool === 'bomb') {
    const b = bodyAt(p.x, p.y);
    if (b && b.kind === 'bomb') detonate(b);
    else { game.dragStart = p; placePart('bomb', p.x, p.y, p.x, p.y); }
  } else {
    game.dragStart = p;
  }
});

canvas.addEventListener('mousemove', (e) => {
  const p = canvasPos(e);
  game.mouse.x = p.x; game.mouse.y = p.y;
  if (game.grabbed) {
    const b = game.grabbed;
    b.asleep = false; b.sleepy = 0;
    b.vx = (p.x - b.x) * 14;
    b.vy = (p.y - b.y) * 14;
  }
});

window.addEventListener('mouseup', (e) => {
  const p = canvasPos(e);
  game.mouse.down = false;
  if (game.grabbed) { game.grabbed = null; return; }
  if (game.dragStart) {
    const s = game.dragStart;
    game.dragStart = null;
    if (game.tool === 'box' || game.tool === 'plank' || game.tool === 'ball' || game.tool === 'wheel') {
      placePart(game.tool, s.x, s.y, p.x, p.y);
    }
  }
});

function selectTool(name) {
  game.tool = name;
  document.querySelectorAll('.tool').forEach((el) => el.classList.toggle('active', el.dataset.tool === name));
  if (name === 'wrecking') ensureWrecker();
  else if (game.wrecker && name !== 'grab') clearWrecker();
  const tips = {
    box: 'Drag on the yard to place a crate. Bigger drag, bigger crate.',
    plank: 'Drag to lay a plank — aim it. On Bridge Run, ends snap to anchors.',
    ball: 'Click to drop a bouncy ball. Throw it at things. You know you want to.',
    wheel: 'Click to drop a wheel. It rolls. That is the whole pitch.',
    bomb: 'Click to place a bomb. Click a bomb to blow it. Hard knocks blow it too.',
    wrecking: 'Drag the wrecking ball back and let go. Physics does the rest.',
    cannon: 'Click anywhere to fire a shell at it. The cannon never misses twice.',
    quake: 'Click to shake the whole yard. Structures hate this one trick.',
    grab: 'Grab anything and throw it. Yes, even the tower. Especially the tower.',
    pin: 'Click a part to pin it in mid-air. Click again to unpin.',
    erase: 'Click a part to delete it. No refunds.',
  };
  $('tip').textContent = tips[name] || '';
}

document.querySelectorAll('.tool').forEach((el) => {
  el.addEventListener('click', () => { selectTool(el.dataset.tool); sfx.click(); });
});
document.querySelectorAll('.level').forEach((el) => {
  el.addEventListener('click', () => { loadLevel(el.dataset.level); sfx.click(); });
});
$('btn-clear').addEventListener('click', () => {
  const w = game.world;
  for (const b of w.bodies) if (!b.pinned) b.dead = true;
  game.targets = [];
  setStatus('Yard cleared. A blank canvas of bad decisions.');
  sfx.click();
});
$('btn-reset').addEventListener('click', () => { loadLevel(game.level); sfx.click(); });
$('btn-go').addEventListener('click', () => {
  if (game.level === 'bridge' && game.truck && !game.truck.dead) {
    game.truckMotor = true;
    game.truck.vx = 100;
    setStatus('Truck rolling. Hold your breath.');
    sfx.launch();
  }
});
$('btn-help').addEventListener('click', () => { $('help').classList.remove('hidden'); });
$('help-close').addEventListener('click', () => { $('help').classList.add('hidden'); });
$('banner-btn').addEventListener('click', () => { hideBanner(); });
$('btn-sound').addEventListener('click', () => {
  sfx.setEnabled(!sfx.enabled);
  $('btn-sound').textContent = sfx.enabled ? 'SOUND ON' : 'SOUND OFF';
});
$('gravity').addEventListener('input', (e) => {
  const v = parseFloat(e.target.value);
  game.world.gravity = 980 * v;
  $('gravity-val').textContent = v.toFixed(1) + 'x';
});
$('wind').addEventListener('input', (e) => {
  const v = parseFloat(e.target.value);
  game.world.wind = v * 160;
  $('wind-val').textContent = v.toFixed(1);
});
$('bounce').addEventListener('input', (e) => {
  const v = parseFloat(e.target.value);
  for (const b of game.world.bodies) b.restitution = v;
  $('bounce-val').textContent = v.toFixed(1);
});

window.addEventListener('keydown', (e) => {
  if (e.target && (e.target.tagName === 'INPUT')) return;
  const map = { 1: 'box', 2: 'plank', 3: 'ball', 4: 'wheel', 5: 'bomb', 6: 'wrecking', 7: 'cannon', 8: 'quake' };
  if (map[e.key]) selectTool(map[e.key]);
  else if (e.key === 'g' || e.key === 'G') selectTool('grab');
  else if (e.key === 'p' || e.key === 'P') selectTool('pin');
  else if (e.key === 'x' || e.key === 'X') selectTool('erase');
  else if (e.key === ' ') { game.paused = !game.paused; setStatus(game.paused ? 'Paused. The tower waits.' : 'Back to the wrecking.'); e.preventDefault(); }
  else if (e.key === 'r' || e.key === 'R') loadLevel(game.level);
});

// ---------- screenshot staging ----------

function stageShot(name) {
  // Deterministic staged scenes for screenshots: build, step the physics a
  // fixed number of frames, then freeze. The page then renders one frame.
  const rnd = mulberry32(SEED);
  if (name === 'start') {
    loadLevel('free');
    selectTool('box');
    setGoal('FREE BUILD — no rules, no mercy. Build something doomed.');
    stepFixed(50);
  } else if (name === 'play') {
    loadLevel('tower');
    // wrecking ball mid-swing into the tower, debris flying
    ensureWrecker();
    const ball = game.wrecker.ball;
    ball.x = 330; ball.y = 420; ball.vx = 620; ball.vy = -80;
    game.wrecker.anchor.x = 330; game.wrecker.anchor.y = 46;
    game.world.joints.length = 0; // free swing, no rope for the staged shot
    const w = game.world;
    w.box(700, GROUND - 120, 52, 52, { kind: 'crate', angle: 0.4, vx: 120, vy: -260 });
    w.box(600, GROUND - 90, 52, 52, { kind: 'crate', angle: -0.7, vx: -90, vy: -320 });
    particles.burst(640, 480, 30, ['#d8c49a', '#f5a623', '#fff'], 300, 0.8, 5);
    stepFixed(26);
    selectTool('wrecking');
    setGoal('TOWER TAKEDOWN — knock the golden crate off its perch.');
  } else if (name === 'build') {
    loadLevel('bridge');
    // two long planks that MEET at the pier centre: a gap between them is a
    // 12 px step down onto the pier and back up, which tips the truck into
    // the pit; a flush seam rolls straight over
    const w = game.world;
    const p1 = w.box(507.5, GROUND - 106, 265, 12, { kind: 'plank' });
    const p2 = w.box(772.5, GROUND - 106, 265, 12, { kind: 'plank' });
    pinPlankToAnchors(p1);
    pinPlankToAnchors(p2);
    // truck mid-crossing, on the bridge deck (circle centre 26 px above it)
    game.truck.x = 620; game.truck.y = GROUND - 138; game.truck.vx = 100;
    game.truck.angVel = 100 / 26;
    game.truckMotor = true;
    stepFixed(40);
    selectTool('plank');
    setGoal('BRIDGE RUN — build a bridge, then press GO and get the truck across.');
  } else if (name === 'end') {
    loadLevel('tower');
    // tower already wrecked: crates spread in a line far from their homes,
    // golden crate on the ground, banner up
    const w = game.world;
    // crates spread in two clusters far from their tower homes: a spread
    // point must be >80 px from its crate's home or wrecked% reads under
    // 100% (the middle rows sit only 55 px above the ground, so a point
    // near their x fails even on the ground line)
    const spreadX = [300, 370, 440, 820, 880, 940, 1000, 1060, 1120, 1180, 1240];
    let i = 0;
    for (const b of [...w.bodies]) {
      if (b.kind === 'crate' || b.kind === 'target') {
        b.x = spreadX[i % spreadX.length];
        b.y = GROUND - 26;
        b.angle = (i % 2 === 0 ? 1 : -1) * (0.3 + (i % 4) * 0.25);
        b.vx = 0; b.vy = 0; b.angVel = 0;
        i++;
      }
    }
    const gold = game.targets[game.targets.length - 1];
    if (gold) { gold.x = 980; gold.y = GROUND - 28; gold.angle = 0.5; }
    game.score = 2840;
    game.won = true;
    game.bestWreck = 100;
    particles.confetti(640, 300, 90);
    stepFixed(30);
    showBanner('TOWER DOWN!', 'The golden crate is off its perch. 14.2s. The tower never stood a chance.', 3);
    $('goal-progress').textContent = 'WRECKED 100%';
    selectTool('wrecking');
  }
  game.paused = true; // freeze the staged frame
  document.title = 'SHOT READY';
}

function stepFixed(n) {
  for (let i = 0; i < n; i++) {
    game.world.step(1 / 60);
    particles.update(1 / 60);
    game.time += 1 / 60;
  }
}

// ---------- main loop ----------

let last = performance.now();
let fpsAcc = 0, fpsN = 0, fpsShown = 0;

function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  fpsAcc += dt; fpsN++;
  if (fpsAcc >= 0.5) { fpsShown = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; $('fps').textContent = fpsShown + ' fps'; }

  if (!game.paused) {
    game.time += dt;
    game.elapsed = (now - game.startTime) / 1000;
    game.cannonCooldown = Math.max(0, game.cannonCooldown - dt);
    game.quakeCooldown = Math.max(0, game.quakeCooldown - dt);
    // truck motor: a rolling circle, so it just needs speed and spin.
    // 100 px/s crosses the bridge in ~8 s without launching off the steps.
    // vx is SET (not accumulated): a dynamic push stalls against the 12 px
    // lip of a plank, while a set speed rolls straight over it.
    if (game.truck && game.truckMotor && !game.truck.dead) {
      game.truck.vx = 100;
      game.truck.angVel = game.truck.vx / 26;
    }
    // wrecker anchor follows the mouse
    if (game.wrecker && game.tool === 'wrecking') {
      const a = game.wrecker.anchor;
      a.x += (game.mouse.x - a.x) * Math.min(1, dt * 6);
      a.y = 46;
    }
    // shells expire
    for (const b of game.world.bodies) {
      if (b.kind === 'shell' && game.time - (b.born || 0) > 4) b.dead = true;
    }
    game.world.step(dt);
    particles.update(dt);
    checkWin();
    // toast timer
    if (game.toastTimer > 0) {
      game.toastTimer -= dt * 1000;
      if (game.toastTimer <= 0) $('toast').classList.add('hidden');
    }
  }

  // HUD
  $('score').textContent = String(game.score);
  const wp = wreckedPct();
  $('wrecked').textContent = wp + '%';
  if (wp > game.bestWreck) { game.bestWreck = wp; updateRecordUI(); saveStars(); }
  const mins = Math.floor(game.elapsed / 60), secs = Math.floor(game.elapsed % 60);
  $('clock').textContent = `${mins}:${String(secs).padStart(2, '0')}`;
  $('goal-progress').textContent = game.targets.length ? `WRECKED ${wp}%` : '';

  // render
  ctx.save();
  if (game.shake > 0.3) {
    ctx.translate((Math.random() - 0.5) * game.shake, (Math.random() - 0.5) * game.shake);
    game.shake *= Math.pow(0.02, dt);
    if (game.shake < 0.3) game.shake = 0;
  }
  drawBackground(ctx, W, H, GROUND, game.time);
  // anchors glow
  if (game.level === 'bridge' && game.anchors) {
    for (const a of game.anchors) {
      ctx.fillStyle = 'rgba(255,217,74,0.25)';
      ctx.beginPath(); ctx.arc(a.x, a.y, 26 + Math.sin(game.time * 4) * 4, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffd94a'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(a.x, a.y, 14, 0, Math.PI * 2); ctx.stroke();
    }
  }
  // bucket target glow
  if (game.level === 'bucket' && game.bucket) {
    ctx.fillStyle = 'rgba(143,227,136,0.18)';
    ctx.beginPath(); ctx.arc(game.bucket.x, game.bucket.y - 20, 70, 0, Math.PI * 2); ctx.fill();
  }
  // wrecker chain
  if (game.wrecker) {
    const a = game.wrecker.anchor, b = game.wrecker.ball;
    ctx.strokeStyle = '#999'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  // drag preview
  if (game.dragStart && game.mouse.down && (game.tool === 'box' || game.tool === 'plank')) {
    const s = game.dragStart, m = game.mouse;
    ctx.strokeStyle = '#ffe9b0'; ctx.lineWidth = 2; ctx.setLineDash([6, 6]);
    if (game.tool === 'box') {
      const sz = Math.max(26, Math.min(120, Math.hypot(m.x - s.x, m.y - s.y) || 52));
      ctx.strokeRect(s.x - sz / 2, s.y - sz / 2, sz, sz);
    } else {
      ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(m.x, m.y); ctx.stroke();
    }
    ctx.setLineDash([]);
  }
  for (const b of game.world.bodies) {
    if (!b.dead) drawBody(ctx, b);
  }
  particles.draw(ctx);
  // cannon
  ctx.fillStyle = '#4a4a52';
  ctx.fillRect(28, GROUND - 46, 64, 46);
  ctx.fillStyle = '#2e2e33';
  ctx.beginPath(); ctx.arc(60, GROUND - 46, 16, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e2483d';
  ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('CANNON', 60, GROUND - 52);
  ctx.restore();
}

// ---------- boot ----------

loadLevel('free');
selectTool('box');
if (SHOT) {
  stageShot(SHOT);
  renderOnce();
} else {
  requestAnimationFrame(frame);
}

function renderOnce() {
  // one static render for the staged screenshot (loop is paused)
  $('score').textContent = String(game.score);
  $('wrecked').textContent = wreckedPct() + '%';
  drawBackground(ctx, W, H, GROUND, game.time);
  if (game.level === 'bridge' && game.anchors) {
    for (const a of game.anchors) {
      ctx.fillStyle = 'rgba(255,217,74,0.25)';
      ctx.beginPath(); ctx.arc(a.x, a.y, 26, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffd94a'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(a.x, a.y, 14, 0, Math.PI * 2); ctx.stroke();
    }
  }
  if (game.wrecker) {
    const a = game.wrecker.anchor, b = game.wrecker.ball;
    ctx.strokeStyle = '#999'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  for (const b of game.world.bodies) if (!b.dead) drawBody(ctx, b);
  particles.draw(ctx);
  ctx.fillStyle = '#4a4a52';
  ctx.fillRect(28, GROUND - 46, 64, 46);
  ctx.fillStyle = '#2e2e33';
  ctx.beginPath(); ctx.arc(60, GROUND - 46, 16, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e2483d';
  ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('CANNON', 60, GROUND - 52);
}
