import './style.css';
import { Game, type Input, type Event } from './engine';
import { getPrefs, setIntensity, setMusic, setSfx, setThrust, sfx, unlock } from './audio';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const cv = $<HTMLCanvasElement>('scene');
const g = cv.getContext('2d')!;
const best = {
  get score() { return Number(localStorage.getItem('space-rock-shooter.best') || 0); },
  set score(v: number) { localStorage.setItem('space-rock-shooter.best', String(v)); },
  get wave() { return Number(localStorage.getItem('space-rock-shooter.bestWave') || 0); },
  set wave(v: number) { localStorage.setItem('space-rock-shooter.bestWave', String(v)); },
};

let W = 0, H = 0, S = 1, dpr = 1;
// phones get a slightly smaller field so the ship and rocks are bigger on screen
function worldSize() { S = Math.min(W, H) / (Math.min(W, H) < 520 ? 480 : 580); return { w: W / S, h: H / S }; }
function resize() {
  dpr = Math.min(2, devicePixelRatio || 1);
  W = innerWidth; H = innerHeight;
  cv.width = W * dpr; cv.height = H * dpr;
  cv.style.width = `${W}px`; cv.style.height = `${H}px`;
  const { w, h } = worldSize();
  game?.resize(w, h);
  makeStars();
}
let game: Game;
let demo = true;
let state: 'menu' | 'play' | 'paused' | 'over' = 'menu';
let last = performance.now(), acc = 0, clock = 0, shake = 0, flash = 0;
const keys = { left: false, right: false, up: false, fire: false, dash: false };
let stick = { x: 0, y: 0, id: -1 }, fireHeld = false, dashTap = false, firePending = 0;
const parts: { x: number; y: number; vx: number; vy: number; t: number; max: number; color: string; size: number }[] = [];
const rings: { x: number; y: number; t: number; color: string }[] = [];
let stars: { x: number; y: number; z: number }[] = [];
function makeStars() { stars = Array.from({ length: Math.round(W * H / 5000) }, (_, i) => ({ x: ((i * 7919) % 1000) / 1000, y: ((i * 104729) % 1000) / 1000, z: 0.3 + ((i * 31) % 70) / 100 })); }
addEventListener('resize', resize);
W = innerWidth; H = innerHeight; { const s = worldSize(); game = new Game(s.w, s.h, 7); } resize();

// ---------- drawing ----------
const hsl = (h: number, s: number, l: number, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;
function drawBackground() {
  g.fillStyle = '#0c0a24'; g.fillRect(0, 0, W, H);
  const neb = g.createRadialGradient(W * 0.75, H * 0.25, 10, W * 0.75, H * 0.25, Math.max(W, H) * 0.6);
  neb.addColorStop(0, 'rgba(120,60,200,0.22)'); neb.addColorStop(1, 'rgba(12,10,36,0)');
  g.fillStyle = neb; g.fillRect(0, 0, W, H);
  const neb2 = g.createRadialGradient(W * 0.2, H * 0.8, 10, W * 0.2, H * 0.8, Math.max(W, H) * 0.5);
  neb2.addColorStop(0, 'rgba(40,140,200,0.16)'); neb2.addColorStop(1, 'rgba(12,10,36,0)');
  g.fillStyle = neb2; g.fillRect(0, 0, W, H);
  for (const st of stars) {
    const tw = 0.5 + 0.5 * Math.sin(clock * 2 + st.x * 40);
    g.fillStyle = `rgba(255,255,255,${0.25 + 0.5 * st.z * tw})`;
    g.fillRect(st.x * W, st.y * H, st.z * 2, st.z * 2);
  }
}
/** Draw something, plus its copies across the wrap edges when it overlaps them. */
function wrapDraw(x: number, y: number, r: number, fn: (x: number, y: number) => void) {
  const w = game.w, h = game.h;
  for (const dx of [0, -w, w]) for (const dy of [0, -h, h]) {
    const xx = x + dx, yy = y + dy;
    if (xx + r < 0 || xx - r > w || yy + r < 0 || yy - r > h) continue;
    fn(xx, yy);
  }
}
function drawGame() {
  g.save();
  if (shake > 0) g.translate((Math.random() - 0.5) * 10 * shake, (Math.random() - 0.5) * 10 * shake);
  g.scale(S, S);
  // rocks
  for (const r of game.rocks) wrapDraw(r.x, r.y, r.r, (x, y) => {
    g.beginPath();
    r.shape.forEach((k, i) => { const a = r.a + i / r.shape.length * Math.PI * 2; g.lineTo(x + Math.cos(a) * r.r * k, y + Math.sin(a) * r.r * k); });
    g.closePath();
    const grad = g.createRadialGradient(x - r.r * 0.3, y - r.r * 0.3, 1, x, y, r.r);
    grad.addColorStop(0, hsl(r.hue, 80, 78)); grad.addColorStop(1, hsl(r.hue, 60, 46));
    g.fillStyle = grad; g.fill();
    g.strokeStyle = hsl(r.hue, 90, 85, 0.8); g.lineWidth = 2; g.stroke();
    g.fillStyle = hsl(r.hue, 50, 38, 0.5);
    g.beginPath(); g.arc(x + Math.cos(r.a) * r.r * 0.3, y + Math.sin(r.a) * r.r * 0.3, r.r * 0.18, 0, 7); g.fill();
    g.beginPath(); g.arc(x - Math.sin(r.a) * r.r * 0.35, y + Math.cos(r.a) * r.r * 0.35, r.r * 0.11, 0, 7); g.fill();
  });
  // pickups
  for (const p of game.pickups) {
    const blink = p.life < 2 && Math.sin(clock * 20) < 0;
    if (blink) continue;
    g.fillStyle = p.kind === 'shield' ? 'rgba(120,230,255,0.9)' : 'rgba(255,210,90,0.9)';
    g.beginPath(); g.arc(p.x, p.y, 11 + Math.sin(clock * 5), 0, 7); g.fill();
    g.fillStyle = '#1a1440'; g.font = '900 13px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(p.kind === 'shield' ? 'S' : '3', p.x, p.y + 1);
  }
  // drones
  for (const d of game.drones) {
    const k = d.small ? 0.7 : 1;
    g.fillStyle = d.small ? '#ff7ab8' : '#9a8cff';
    g.beginPath(); g.ellipse(d.x, d.y, 20 * k, 8 * k, 0, 0, 7); g.fill();
    g.fillStyle = 'rgba(220,240,255,0.9)'; g.beginPath(); g.ellipse(d.x, d.y - 5 * k, 9 * k, 7 * k, 0, Math.PI, 0); g.fill();
    for (let i = -1; i <= 1; i++) { g.fillStyle = Math.floor(clock * 8 + i) % 2 ? '#fff6a0' : '#ff9a4a'; g.beginPath(); g.arc(d.x + i * 9 * k, d.y + 2 * k, 2.2 * k, 0, 7); g.fill(); }
  }
  // bullets
  for (const b of game.bullets) {
    g.fillStyle = b.enemy ? '#ff8ab8' : '#9af4ff';
    g.shadowColor = g.fillStyle; g.shadowBlur = 10;
    g.beginPath(); g.arc(b.x, b.y, b.enemy ? 3.5 : 2.6, 0, 7); g.fill();
  }
  g.shadowBlur = 0;
  // ship
  const s = game.ship;
  if (s.alive && !(s.safe > 0 && Math.sin(clock * 24) < -0.3)) wrapDraw(s.x, s.y, 20, (x, y) => {
    g.save(); g.translate(x, y); g.rotate(s.a);
    if (s.thrusting) {
      const f = 10 + Math.random() * 8;
      g.fillStyle = 'rgba(255,170,80,0.9)'; g.beginPath(); g.moveTo(-9, -5); g.lineTo(-9 - f, 0); g.lineTo(-9, 5); g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,240,160,0.9)'; g.beginPath(); g.moveTo(-9, -3); g.lineTo(-9 - f * 0.55, 0); g.lineTo(-9, 3); g.closePath(); g.fill();
    }
    if (s.dashing > 0) { g.strokeStyle = 'rgba(200,140,255,0.7)'; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 20, 0, 7); g.stroke(); }
    g.fillStyle = '#f4f2ff'; g.beginPath(); g.moveTo(16, 0); g.lineTo(-10, -11); g.quadraticCurveTo(-5, 0, -10, 11); g.closePath(); g.fill();
    g.fillStyle = '#ff7a8a'; g.beginPath(); g.moveTo(-10, -11); g.lineTo(-4, -6); g.lineTo(-6, -13); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(-10, 11); g.lineTo(-4, 6); g.lineTo(-6, 13); g.closePath(); g.fill();
    g.fillStyle = '#5ad8ff'; g.beginPath(); g.ellipse(3, 0, 5, 3.5, 0, 0, 7); g.fill();
    g.restore();
    if (s.shield) { g.strokeStyle = `rgba(120,230,255,${0.5 + 0.3 * Math.sin(clock * 6)})`; g.lineWidth = 2.5; g.beginPath(); g.arc(x, y, 22, 0, 7); g.stroke(); }
  });
  // particles
  for (const p of parts) { g.globalAlpha = Math.max(0, 1 - p.t / p.max); g.fillStyle = p.color; g.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size); }
  g.globalAlpha = 1;
  for (const r of rings) { g.strokeStyle = r.color; g.globalAlpha = Math.max(0, 1 - r.t / 0.5); g.lineWidth = 3; g.beginPath(); g.arc(r.x, r.y, 10 + r.t * 140, 0, 7); g.stroke(); }
  g.globalAlpha = 1;
  g.restore();
  if (flash > 0) { g.fillStyle = `rgba(255,120,150,${flash * 0.35})`; g.fillRect(0, 0, W, H); }
}
function burst(x: number, y: number, n: number, color: string, speed = 160, max = 0.7) {
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = speed * (0.3 + Math.random()); parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, max: max * (0.6 + Math.random() * 0.6), color, size: 2 + Math.random() * 3 }); }
}

// ---------- loop ----------
const STEP = 1 / 120;
function input(): Input {
  if (demo) return demoBot();
  const m = Math.hypot(stick.x, stick.y);
  const fire = keys.fire || fireHeld || performance.now() - firePending < 200;
  const dash = keys.dash || dashTap; dashTap = false;
  if (stick.id >= 0 && m > 0.25) return { turn: 0, aim: Math.atan2(stick.y, stick.x), thrust: true, push: Math.min(1, (m - 0.25) / 0.6), fire, dash };
  return { turn: (keys.right ? 1 : 0) - (keys.left ? 1 : 0), thrust: keys.up, fire, dash };
}
function demoBot(): Input {
  const s = game.ship;
  let best: { x: number; y: number; d: number } | null = null;
  for (const r of game.rocks) { const d = Math.hypot(r.x - s.x, r.y - s.y); if (!best || d < best.d) best = { x: r.x, y: r.y, d }; }
  if (!best) return { turn: 0.3, thrust: false, fire: false };
  const aim = Math.atan2(best.y - s.y, best.x - s.x);
  let diff = aim - s.a; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
  return { turn: 0, aim, thrust: best.d > 260, push: 0.4, fire: Math.abs(diff) < 0.2 };
}
function frame(now: number) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
  clock += dt;
  if (state === 'play' || state === 'menu' || state === 'over') {
    acc += dt;
    while (acc >= STEP) {
      game.step(STEP, state === 'over' ? { turn: 0, thrust: false, fire: false } : input());
      acc -= STEP;
      handle(game.drainEvents());
    }
    if (demo && game.over) game = new Game(game.w, game.h, (Math.random() * 1e9) | 0);
  }
  for (const p of parts) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.98; p.vy *= 0.98; }
  for (let i = parts.length - 1; i >= 0; i--) if (parts[i].t > parts[i].max) parts.splice(i, 1);
  for (const r of rings) r.t += dt;
  while (rings.length && rings[0].t > 0.5) rings.shift();
  shake = Math.max(0, shake - dt * 2.5); flash = Math.max(0, flash - dt * 2);
  if (state === 'play') { setThrust(game.ship.alive && game.ship.thrusting); hud(); } else setThrust(false);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawBackground(); drawGame();
  requestAnimationFrame(frame);
}
function handle(events: Event[]) {
  const quiet = demo;
  for (const e of events) {
    switch (e.type) {
      case 'shot': if (!quiet) sfx('shot'); break;
      case 'rock': burst(e.x, e.y, e.size * 7, hsl(e.hue, 85, 72), 60 + e.size * 40); if (!quiet) { sfx(e.size === 3 ? 'rockBig' : e.size === 2 ? 'rockMid' : 'rockSmall'); if (e.size === 3) shake = Math.max(shake, 0.25); } break;
      case 'drone': burst(e.x, e.y, 24, '#c8b8ff', 220); rings.push({ x: e.x, y: e.y, t: 0, color: '#c8b8ff' }); if (!quiet) { sfx('drone'); shake = 0.4; } break;
      case 'droneIn': if (!quiet) { sfx('droneIn'); banner('Drone!'); } break;
      case 'droneShot': if (!quiet) sfx('droneShot'); break;
      case 'die': burst(e.x, e.y, 40, '#ffd0e0', 240, 1.1); rings.push({ x: e.x, y: e.y, t: 0, color: '#ff8ab8' }); if (!quiet) { sfx('die'); shake = 1; flash = 1; if (game.lives > 0) banner(game.lives === 1 ? 'Last ship!' : `${game.lives} ships left`); } break;
      case 'shieldHit': rings.push({ x: e.x, y: e.y, t: 0, color: '#8ae8ff' }); if (!quiet) { sfx('shield'); banner('Shield saved you!'); } break;
      case 'pickup': if (!quiet) { sfx('pickup'); banner(e.kind === 'shield' ? 'Shield!' : 'Triple shot!'); } break;
      case 'wave': if (!quiet) { setIntensity(Math.min(3, e.n - 1)); if (e.n > 1) { sfx('wave'); banner(`Wave ${e.n}`); } } break;
      case 'life': if (!quiet) { sfx('life'); banner('Extra ship!'); } break;
      case 'dash': burst(game.ship.x, game.ship.y, 12, '#d0a8ff', 120, 0.4); if (!quiet) sfx('dash'); break;
      case 'over': if (!quiet) gameOver(); break;
    }
  }
}
function hud() {
  $('h-score').textContent = game.score.toLocaleString();
  $('h-wave').textContent = String(game.wave);
  $('h-lives').textContent = '▲'.repeat(Math.max(0, game.lives));
  const s = game.ship, bits = [];
  if (s.shield) bits.push('🛡');
  if (s.triple > 0) bits.push(`✳ ${Math.ceil(s.triple)}`);
  $('h-power').hidden = !bits.length; $('h-power').textContent = bits.join(' ');
  ($('dash') as HTMLButtonElement).disabled = s.dashCd > 0;
}
function banner(text: string) { const b = $('banner'); b.textContent = text; b.classList.remove('show'); void b.offsetWidth; b.classList.add('show'); }

function start() {
  const { w, h } = worldSize();
  game = new Game(w, h, (Math.random() * 1e9) | 0); demo = false;
  parts.length = 0; rings.length = 0;
  state = 'play'; hideAll();
  $('hud').hidden = false;
  $('touch').hidden = !matchMedia('(pointer: coarse)').matches;
  resetInput();
  setIntensity(0); banner('Wave 1');
  last = performance.now(); acc = 0;
  game.drainEvents();
}
function resetInput() { Object.assign(keys, { left: false, right: false, up: false, fire: false, dash: false }); stick = { x: 0, y: 0, id: -1 }; fireHeld = false; dashTap = false; firePending = 0; knob(); }
function gameOver() {
  state = 'over'; setThrust(false);
  sfx('over');
  const score = game.score, prev = best.score, isBest = score > prev;
  if (isBest) best.score = score;
  if (game.wave > best.wave) best.wave = game.wave;
  setTimeout(() => {
    $('end-title').textContent = isBest && prev ? 'New high score!' : 'Game over';
    $('end-score').textContent = score.toLocaleString();
    $('end-text').textContent = `Reached wave ${game.wave}. ` + (isBest ? (prev ? `Beat your old best of ${prev.toLocaleString()}!` : 'Your first score on the board!') : prev ? `Your best is ${prev.toLocaleString()}.` : 'Hold Space (or FIRE) to keep shooting!');
    if (isBest && prev) sfx('best');
    $('touch').hidden = true;
    show('end');
  }, 1300);
}
function pause() { if (state !== 'play') return; state = 'paused'; resetInput(); show('paused'); }
function resume() { if (state !== 'paused') return; state = 'play'; hideAll(); last = performance.now(); acc = 0; resetInput(); }

// ---------- overlays ----------
const OVERLAYS = ['menu', 'how', 'paused', 'end'];
function show(id: string) {
  for (const o of OVERLAYS) $(o).hidden = o !== id;
  if (id === 'end') (document.activeElement as HTMLElement | null)?.blur();
  else ($(id).querySelector('button') as HTMLElement | null)?.focus({ preventScroll: true });
}
function hideAll() { for (const o of OVERLAYS) $(o).hidden = true; }
function syncToggles() {
  const p = getPrefs();
  $('music-btn').setAttribute('aria-pressed', String(p.music)); $('music-btn').textContent = `♪ Music: ${p.music ? 'On' : 'Off'}`;
  $('sfx-btn').setAttribute('aria-pressed', String(p.sfx)); $('sfx-btn').textContent = `🔊 Sound: ${p.sfx ? 'On' : 'Off'}`;
}
/** Keep the score of a run that was quit or restarted part-way. */
function saveRun() {
  if (demo || !game) return;
  if (game.score > best.score) best.score = game.score;
  if (game.wave > best.wave) best.wave = game.wave;
}
function openMenu() {
  state = 'menu'; demo = true; setIntensity(0);
  const { w, h } = worldSize(); game = new Game(w, h, 7);
  $('hud').hidden = true; $('touch').hidden = true;
  $('records').textContent = best.score ? `High score ${best.score.toLocaleString()} · best wave ${best.wave}` : '';
  syncToggles(); show('menu');
}

const click = (id: string, fn: () => void) => $(id).addEventListener('click', () => { unlock(); sfx('click'); fn(); });
click('play', start);
click('how-btn', () => show('how'));
click('how-close', () => { localStorage.setItem('space-rock-shooter.seenHow', '1'); openMenu(); });
click('pause', pause);
click('resume', resume);
click('restart', () => { saveRun(); start(); });
click('quit', () => { saveRun(); openMenu(); });
click('end-primary', start);
click('end-secondary', openMenu);
$('music-btn').addEventListener('click', () => { unlock(); setMusic(!getPrefs().music); syncToggles(); });
$('sfx-btn').addEventListener('click', () => { unlock(); setSfx(!getPrefs().sfx); syncToggles(); sfx('click'); });

// ---------- controls ----------
const KEYMAP: Record<string, keyof typeof keys> = { arrowleft: 'left', a: 'left', arrowright: 'right', d: 'right', arrowup: 'up', w: 'up', ' ': 'fire', shift: 'dash', x: 'dash' };
addEventListener('keydown', e => {
  unlock();
  const k = e.key.toLowerCase();
  if (state === 'play' && k in KEYMAP) {
    e.preventDefault();
    keys[KEYMAP[k]] = true;
    if (KEYMAP[k] === 'fire' && !e.repeat) firePending = performance.now();
    return;
  }
  if (k === 'escape' || k === 'p') {
    if (state === 'play') return pause();
    if (state === 'paused') return resume();
    if (k === 'escape' && !$('how').hidden) { localStorage.setItem('space-rock-shooter.seenHow', '1'); return openMenu(); }
    if (k === 'escape' && !$('end').hidden) return openMenu();
  }
  if (!$('end').hidden && k === 'enter' && document.activeElement === document.body) { e.preventDefault(); $('end-primary').click(); }
});
addEventListener('keyup', e => { const k = e.key.toLowerCase(); if (k in KEYMAP) keys[KEYMAP[k]] = false; });
function knob() { $('knob').style.transform = `translate(${stick.x * 38}px, ${stick.y * 38}px)`; }
function stickAt(e: PointerEvent) {
  const r = $('stick').getBoundingClientRect();
  let x = (e.clientX - (r.left + r.width / 2)) / (r.width / 2), y = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
  const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
  stick.x = x; stick.y = y; knob();
}
$('stick').addEventListener('pointerdown', e => { e.preventDefault(); unlock(); stick.id = e.pointerId; $('stick').setPointerCapture(e.pointerId); stickAt(e); });
$('stick').addEventListener('pointermove', e => { if (e.pointerId === stick.id) stickAt(e); });
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) $('stick').addEventListener(ev, e => { if ((e as PointerEvent).pointerId === stick.id) { stick = { x: 0, y: 0, id: -1 }; knob(); } });
$('fire').addEventListener('pointerdown', e => { e.preventDefault(); unlock(); fireHeld = true; firePending = performance.now(); $('fire').classList.add('on'); });
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $('fire').addEventListener(ev, () => { fireHeld = false; $('fire').classList.remove('on'); });
$('dash').addEventListener('pointerdown', e => { e.preventDefault(); unlock(); dashTap = true; });
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
addEventListener('blur', () => pause());

if (!localStorage.getItem('space-rock-shooter.seenHow')) { openMenu(); show('how'); } else openMenu();
requestAnimationFrame(frame);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', () => navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {}));
}

(window as unknown as Record<string, unknown>).__rocks = {
  get game() { return game; },
  get state() { return state; },
  start,
};
