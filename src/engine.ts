// Space Rock Shooter rules: fly a little ship around a wrap-around field, break up drifting
// space rocks, dodge drone fire, and clear wave after wave.

export const ROCK_R = [0, 14, 26, 46];       // by size 1..3
export const ROCK_PTS = [0, 100, 50, 20];
export const LIVES = 3;
export const EXTRA_LIFE = 10000;
const SHIP_R = 13;
const TURN = 4.6;           // rad/s
const THRUST = 330;
const DRAG = 0.55;          // per second
const MAX_SPEED = 380;
const BULLET_SPEED = 560;
const BULLET_LIFE = 0.85;
const FIRE_GAP = 0.17;
const MAX_BULLETS = 6;
const RESPAWN = 1.4;
const SAFE = 2.5;           // seconds of invulnerability after a respawn

export interface Rock { id: number; x: number; y: number; vx: number; vy: number; size: number; r: number; spin: number; a: number; shape: number[]; hue: number }
export interface Bullet { x: number; y: number; vx: number; vy: number; life: number; enemy: boolean }
export interface Drone { x: number; y: number; vx: number; vy: number; small: boolean; fireIn: number; hp: number; wob: number }
export interface Pickup { x: number; y: number; kind: 'shield' | 'triple'; life: number }
export interface Input { turn: number; thrust: boolean; fire: boolean; aim?: number | null; push?: number; dash?: boolean }
export type Event =
  | { type: 'shot' } | { type: 'rock'; x: number; y: number; size: number; hue: number } | { type: 'drone'; x: number; y: number }
  | { type: 'die'; x: number; y: number } | { type: 'shieldHit'; x: number; y: number } | { type: 'pickup'; kind: string } | { type: 'wave'; n: number }
  | { type: 'life' } | { type: 'over' } | { type: 'droneShot' } | { type: 'droneIn' } | { type: 'dash' };

export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

export class Game {
  ship = { x: 0, y: 0, vx: 0, vy: 0, a: -Math.PI / 2, alive: true, safe: SAFE, thrusting: false, shield: false, triple: 0, dashCd: 0, dashing: 0 };
  rocks: Rock[] = [];
  bullets: Bullet[] = [];
  drones: Drone[] = [];
  pickups: Pickup[] = [];
  score = 0;
  lives = LIVES;
  wave = 0;
  time = 0;
  over = false;
  events: Event[] = [];
  private fireCd = 0;
  private respawnIn = 0;
  private waveIn = 0;
  private droneIn = 18;
  private nextLife = EXTRA_LIFE;
  private nextId = 1;
  private r: () => number;
  constructor(public w: number, public h: number, seed = Date.now()) {
    this.r = rng(seed);
    this.ship.x = w / 2; this.ship.y = h / 2;
    this.nextWave();
  }
  /** Change the field size (screen resized); things keep their relative places. */
  resize(w: number, h: number) {
    const fx = w / this.w, fy = h / this.h;
    const all: { x: number; y: number }[] = [this.ship, ...this.rocks, ...this.bullets, ...this.drones, ...this.pickups];
    for (const o of all) { o.x *= fx; o.y *= fy; }
    this.w = w; this.h = h;
  }
  private makeRock(x: number, y: number, size: number, speed: number, dir?: number): Rock {
    const a = dir ?? this.r() * Math.PI * 2;
    const n = 9 + Math.floor(this.r() * 4);
    const shape = Array.from({ length: n }, () => 0.72 + this.r() * 0.36);
    return { id: this.nextId++, x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, size, r: ROCK_R[size], spin: (this.r() - 0.5) * 1.6, a: this.r() * 6.28, shape, hue: Math.floor(this.r() * 360) };
  }
  private nextWave() {
    this.wave++;
    const count = Math.min(10, 2 + this.wave);
    const speed = 38 + this.wave * 6;
    for (let i = 0; i < count; i++) {
      // start along the edges, away from the ship
      let x = 0, y = 0;
      for (let t = 0; t < 30; t++) {
        if (this.r() < 0.5) { x = this.r() * this.w; y = this.r() < 0.5 ? 0 : this.h; } else { x = this.r() < 0.5 ? 0 : this.w; y = this.r() * this.h; }
        if (this.dist(x, y, this.ship.x, this.ship.y) > 220) break;
      }
      this.rocks.push(this.makeRock(x, y, 3, speed * (0.7 + this.r() * 0.6)));
    }
    this.events.push({ type: 'wave', n: this.wave });
  }
  private dist(ax: number, ay: number, bx: number, by: number) {
    // shortest distance across the wrap-around field
    let dx = Math.abs(ax - bx), dy = Math.abs(ay - by);
    dx = Math.min(dx, this.w - dx); dy = Math.min(dy, this.h - dy);
    return Math.hypot(dx, dy);
  }
  private wrap(o: { x: number; y: number }, m = 0) {
    if (o.x < -m) o.x += this.w + 2 * m; else if (o.x > this.w + m) o.x -= this.w + 2 * m;
    if (o.y < -m) o.y += this.h + 2 * m; else if (o.y > this.h + m) o.y -= this.h + 2 * m;
  }
  private add(p: number) {
    this.score += p;
    while (this.score >= this.nextLife) { this.lives++; this.nextLife += EXTRA_LIFE; this.events.push({ type: 'life' }); }
  }

  step(dt: number, inp: Input) {
    if (this.over) return;
    this.time += dt;
    const s = this.ship;
    // ---- ship ----
    if (s.alive) {
      if (inp.aim != null) {
        let d = inp.aim - s.a; d = Math.atan2(Math.sin(d), Math.cos(d));
        s.a += Math.sign(d) * Math.min(Math.abs(d), TURN * 1.4 * dt);
      } else s.a += inp.turn * TURN * dt;
      const push = inp.push ?? (inp.thrust ? 1 : 0);
      s.thrusting = push > 0.05;
      if (s.thrusting) { s.vx += Math.cos(s.a) * THRUST * push * dt; s.vy += Math.sin(s.a) * THRUST * push * dt; }
      s.dashCd = Math.max(0, s.dashCd - dt);
      if (inp.dash && s.dashCd === 0) {
        // a quick dash forward that can't be hurt for a moment
        s.vx = Math.cos(s.a) * 520; s.vy = Math.sin(s.a) * 520; s.dashing = 0.3; s.dashCd = 3; this.events.push({ type: 'dash' });
      }
      s.dashing = Math.max(0, s.dashing - dt);
      const drag = Math.exp(-DRAG * dt); s.vx *= drag; s.vy *= drag;
      const sp = Math.hypot(s.vx, s.vy), max = s.dashing > 0 ? 560 : MAX_SPEED;
      if (sp > max) { s.vx *= max / sp; s.vy *= max / sp; }
      s.x += s.vx * dt; s.y += s.vy * dt; this.wrap(s);
      s.safe = Math.max(0, s.safe - dt);
      s.triple = Math.max(0, s.triple - dt);
      this.fireCd -= dt;
      const mine = this.bullets.filter(b => !b.enemy).length;
      if (inp.fire && this.fireCd <= 0 && mine < MAX_BULLETS) {
        this.fireCd = FIRE_GAP;
        const angles = s.triple > 0 ? [-0.2, 0, 0.2] : [0];
        for (const da of angles) {
          const a = s.a + da;
          this.bullets.push({ x: s.x + Math.cos(a) * SHIP_R, y: s.y + Math.sin(a) * SHIP_R, vx: Math.cos(a) * BULLET_SPEED + s.vx * 0.5, vy: Math.sin(a) * BULLET_SPEED + s.vy * 0.5, life: BULLET_LIFE, enemy: false });
        }
        this.events.push({ type: 'shot' });
      }
    } else {
      this.respawnIn -= dt;
      if (this.respawnIn <= 0) {
        // wait until the middle is clear
        const clear = this.rocks.every(r => this.dist(r.x, r.y, this.w / 2, this.h / 2) > r.r + 90);
        if (clear || this.respawnIn < -4) Object.assign(s, { x: this.w / 2, y: this.h / 2, vx: 0, vy: 0, a: -Math.PI / 2, alive: true, safe: SAFE, shield: false, triple: 0, dashing: 0 });
      }
    }
    // ---- rocks ----
    for (const r of this.rocks) { r.x += r.vx * dt; r.y += r.vy * dt; r.a += r.spin * dt; this.wrap(r, r.r); }
    // ---- bullets ----
    for (const b of this.bullets) { b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt; this.wrap(b); }
    // ---- drones ----
    if (this.wave >= 2) {
      this.droneIn -= dt;
      if (this.droneIn <= 0 && this.drones.length === 0) {
        const small = this.wave >= 4 && this.r() < 0.4 + this.wave * 0.04;
        const left = this.r() < 0.5;
        this.drones.push({ x: left ? -20 : this.w + 20, y: this.h * (0.15 + this.r() * 0.7), vx: (left ? 1 : -1) * (small ? 120 : 85), vy: 0, small, fireIn: 1.2, hp: small ? 1 : 2, wob: this.r() * 6 });
        this.droneIn = Math.max(9, 22 - this.wave);
        this.events.push({ type: 'droneIn' });
      }
    }
    for (const d of this.drones) {
      d.wob += dt; d.x += d.vx * dt; d.y += Math.sin(d.wob * 1.6) * 40 * dt; this.wrap({ x: 0, y: d.y });
      d.fireIn -= dt;
      if (d.fireIn <= 0 && s.alive) {
        d.fireIn = d.small ? 1.1 : 1.6;
        const miss = d.small ? Math.max(0.08, 0.35 - this.wave * 0.03) : 0.6;
        const a = Math.atan2(s.y - d.y, s.x - d.x) + (this.r() - 0.5) * miss * 2;
        this.bullets.push({ x: d.x, y: d.y, vx: Math.cos(a) * 300, vy: Math.sin(a) * 300, life: 1.6, enemy: true });
        this.events.push({ type: 'droneShot' });
      }
    }
    this.drones = this.drones.filter(d => d.x > -40 && d.x < this.w + 40);
    // ---- pickups ----
    for (const p of this.pickups) p.life -= dt;
    this.pickups = this.pickups.filter(p => p.life > 0);
    // ---- hits ----
    const newRocks: Rock[] = [];
    for (const b of this.bullets) {
      if (b.life <= 0) continue;
      for (const r of this.rocks) {
        if (r.size === 0) continue;
        if (this.dist(b.x, b.y, r.x, r.y) < r.r * 0.92) { b.life = 0; this.breakRock(r, newRocks, !b.enemy); break; }
      }
      if (b.life <= 0 || b.enemy) continue;
      for (const d of this.drones) {
        if (d.hp > 0 && this.dist(b.x, b.y, d.x, d.y) < (d.small ? 12 : 18)) {
          b.life = 0; d.hp--;
          if (d.hp <= 0) {
            this.add(d.small ? 1000 : 200); this.events.push({ type: 'drone', x: d.x, y: d.y });
            this.pickups.push({ x: d.x, y: d.y, kind: this.r() < 0.5 ? 'shield' : 'triple', life: 9 });
          }
          break;
        }
      }
    }
    this.drones = this.drones.filter(d => d.hp > 0);
    this.rocks = this.rocks.filter(r => r.size > 0).concat(newRocks);
    this.bullets = this.bullets.filter(b => b.life > 0);
    if (s.alive) {
      const vulnerable = s.safe <= 0 && s.dashing <= 0;
      for (const r of this.rocks) if (this.dist(s.x, s.y, r.x, r.y) < r.r * 0.85 + SHIP_R * 0.8) { if (vulnerable) { this.hurt(r); } else if (s.dashing > 0) { const nr: Rock[] = []; this.breakRock(r, nr, true); this.rocks = this.rocks.filter(q => q.size > 0).concat(nr); } break; }
      if (s.alive) for (const b of this.bullets) if (b.enemy && this.dist(s.x, s.y, b.x, b.y) < SHIP_R) { b.life = 0; if (vulnerable) this.hurt(null); break; }
      if (s.alive) for (const d of this.drones) if (this.dist(s.x, s.y, d.x, d.y) < SHIP_R + 14) { d.hp = 0; this.events.push({ type: 'drone', x: d.x, y: d.y }); if (vulnerable) this.hurt(null); break; }
      this.drones = this.drones.filter(d => d.hp > 0);
      this.bullets = this.bullets.filter(b => b.life > 0);
      if (s.alive) for (const p of this.pickups) if (this.dist(s.x, s.y, p.x, p.y) < SHIP_R + 14) {
        p.life = 0;
        if (p.kind === 'shield') s.shield = true; else s.triple = 12;
        this.events.push({ type: 'pickup', kind: p.kind });
      }
      this.pickups = this.pickups.filter(p => p.life > 0);
    }
    // ---- next wave ----
    if (this.rocks.length === 0) {
      this.waveIn += dt;
      if (this.waveIn > 2) { this.waveIn = 0; this.nextWave(); }
    } else this.waveIn = 0;
  }
  private breakRock(r: Rock, out: Rock[], byPlayer: boolean) {
    if (byPlayer) this.add(ROCK_PTS[r.size]);
    this.events.push({ type: 'rock', x: r.x, y: r.y, size: r.size, hue: r.hue });
    if (r.size > 1) {
      const speed = Math.hypot(r.vx, r.vy) * 1.35 + 20;
      const base = Math.atan2(r.vy, r.vx);
      for (const da of [-0.6, 0.6]) {
        const nr = this.makeRock(r.x, r.y, r.size - 1, speed, base + da + (this.r() - 0.5) * 0.5);
        nr.hue = r.hue; out.push(nr);
      }
    }
    // small chance of a pickup from the smallest rocks
    if (r.size === 1 && byPlayer && this.r() < 0.04) this.pickups.push({ x: r.x, y: r.y, kind: this.r() < 0.5 ? 'shield' : 'triple', life: 8 });
    r.size = 0;
  }
  private hurt(_r: Rock | null) {
    const s = this.ship;
    if (s.shield) { s.shield = false; s.safe = 1; this.events.push({ type: 'shieldHit', x: s.x, y: s.y }); return; }
    s.alive = false; this.lives--;
    this.events.push({ type: 'die', x: s.x, y: s.y });
    if (this.lives <= 0) { this.over = true; this.events.push({ type: 'over' }); return; }
    this.respawnIn = RESPAWN;
  }
  drainEvents() { const e = this.events; this.events = []; return e; }
}
