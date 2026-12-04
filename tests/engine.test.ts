import { describe, it, expect } from 'vitest';
import { Game, LIVES, type Input } from '../src/engine';

const DT = 1 / 60;
const idle: Input = { turn: 0, thrust: false, fire: false };
const run = (g: Game, secs: number, inp: Input | ((g: Game) => Input) = idle) => { for (let i = 0; i < secs * 60 && !g.over; i++) g.step(DT, typeof inp === 'function' ? inp(g) : inp); };

/** Turn toward the nearest rock (leading it a little) and shoot; back away when one is close. */
function aimBot(g: Game): Input {
  const s = g.ship;
  let best = null as null | { x: number; y: number; d: number; vx: number; vy: number; r: number };
  for (const r of g.rocks) { const d = Math.hypot(r.x - s.x, r.y - s.y); if (!best || d < best.d) best = { x: r.x, y: r.y, d, vx: r.vx, vy: r.vy, r: r.r }; }
  if (!best) return idle;
  const t = best.d / 560;
  const aim = Math.atan2(best.y + best.vy * t - s.y, best.x + best.vx * t - s.x);
  let diff = aim - s.a; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
  return { turn: 0, aim, thrust: false, fire: Math.abs(diff) < 0.15, dash: best.d < best.r + 30 };
}

describe('Space Rock Shooter', () => {
  it('starts wave 1 with big rocks away from the ship', () => {
    const g = new Game(900, 600, 1);
    expect(g.wave).toBe(1);
    expect(g.rocks.length).toBe(3);
    for (const r of g.rocks) { expect(r.size).toBe(3); expect(Math.hypot(r.x - 450, r.y - 300)).toBeGreaterThan(150); }
  });
  it('things wrap around the edges', () => {
    const g = new Game(900, 600, 2);
    g.rocks = []; g.ship.x = 895; g.ship.vx = 300; g.ship.safe = 99;
    run(g, 0.1);
    expect(g.ship.x).toBeLessThan(100);
  });
  it('shooting splits big rocks into two smaller ones and scores', () => {
    const g = new Game(900, 600, 3);
    const r = g.rocks[0];
    r.x = 450; r.y = 200; r.vx = 0; r.vy = 0; g.rocks = [r];
    g.ship.a = -Math.PI / 2;
    run(g, 0.6, { ...idle, fire: true });
    expect(g.score).toBeGreaterThanOrEqual(20);
    expect(g.rocks.some(q => q.size === 2)).toBe(true);
  });
  it('only a few of your shots fly at once', () => {
    const g = new Game(900, 600, 4); g.rocks = [];
    run(g, 0.8, { ...idle, fire: true });
    expect(g.bullets.filter(b => !b.enemy).length).toBeLessThanOrEqual(6);
  });
  it('a rock hit costs a life, then the ship comes back safe for a moment', () => {
    const g = new Game(900, 600, 5);
    g.ship.safe = 0;
    const r = g.rocks[0]; r.x = g.ship.x + 60; r.y = g.ship.y; r.vx = -200; r.vy = 0; g.rocks = [r];
    run(g, 0.5);
    expect(g.lives).toBe(LIVES - 1);
    expect(g.ship.alive).toBe(false);
    g.rocks = [];
    run(g, 2);
    expect(g.ship.alive).toBe(true);
    expect(g.ship.safe).toBeGreaterThan(0);
  });
  it('a shield soaks up one hit', () => {
    const g = new Game(900, 600, 6);
    g.ship.safe = 0; g.ship.shield = true;
    const r = g.rocks[0]; r.x = g.ship.x + 60; r.y = g.ship.y; r.vx = -200; r.vy = 0; r.size = 1; r.r = 14; g.rocks = [r];
    run(g, 0.4);
    expect(g.lives).toBe(LIVES);
    expect(g.ship.shield).toBe(false);
  });
  it('clearing every rock brings the next, bigger wave', () => {
    const g = new Game(900, 600, 7);
    g.rocks = [];
    run(g, 2.5);
    expect(g.wave).toBe(2);
    expect(g.rocks.length).toBe(4);
  });
  it('drones show up from wave 2 and shoot at you', () => {
    const g = new Game(900, 600, 8);
    g.rocks = []; run(g, 2.5); g.rocks = [];
    g.ship.safe = 999;
    let shots = 0;
    for (let i = 0; i < 60 * 40; i++) { g.step(DT, idle); shots += g.drainEvents().filter(e => e.type === 'droneShot').length; g.rocks = []; (g as unknown as { waveIn: number }).waveIn = 0; }
    expect(shots).toBeGreaterThan(0);
  });
  it('an extra life every 10,000 points', () => {
    const g = new Game(900, 600, 9);
    (g as unknown as { add: (n: number) => void }).add(10050);
    expect(g.lives).toBe(LIVES + 1);
  });
  it('losing every life ends the game', () => {
    const g = new Game(900, 600, 10);
    for (let k = 0; k < LIVES; k++) {
      run(g, 5); g.ship.safe = 0;
      const r = g.rocks[0] ?? g.rocks[0]; if (!r) break;
      r.x = g.ship.x; r.y = g.ship.y; run(g, 0.05);
    }
    expect(g.over).toBe(true);
  });
  it('an aiming bot clears the first waves', () => {
    let waves = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const g = new Game(900, 600, seed * 101);
      run(g, 120, aimBot);
      waves += g.wave;
    }
    console.log('avg wave reached', waves / 4);
    expect(waves / 4).toBeGreaterThanOrEqual(3);
  }, 120000);
});
