// All sound is synthesised with Web Audio: no audio files.
// Music: an original, driving minor-key synth loop with arpeggios that build up wave by wave.

let ctx: AudioContext | null = null;
let master: GainNode, sfxBus: GainNode, musicBus: GainNode, verb: ConvolverNode;
const KEY = 'space-rock-shooter';
const prefs = { music: localStorage.getItem(`${KEY}.music`) !== '0', sfx: localStorage.getItem(`${KEY}.sfx`) !== '0' };
const MUSIC_VOL = 0.32;

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = 0.85; master.connect(ctx.destination);
  verb = ctx.createConvolver();
  const len = ctx.sampleRate * 2.5, buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.5); }
  verb.buffer = buf;
  const wet = ctx.createGain(); wet.gain.value = 0.4; verb.connect(wet).connect(master);
  sfxBus = ctx.createGain(); sfxBus.gain.value = prefs.sfx ? 0.8 : 0; sfxBus.connect(master);
  musicBus = ctx.createGain(); musicBus.gain.value = prefs.music ? MUSIC_VOL : 0; musicBus.connect(master); musicBus.connect(verb);
  return ctx;
}
export function unlock() {
  const c = ensure();
  if (c && c.state === 'suspended') c.resume();
  if (c && !timer) startMusic();
}
export const getPrefs = () => ({ ...prefs });
export function setMusic(on: boolean) {
  prefs.music = on; localStorage.setItem(`${KEY}.music`, on ? '1' : '0');
  if (ctx) musicBus.gain.setTargetAtTime(on ? MUSIC_VOL : 0, ctx.currentTime, 0.1);
}
export function setSfx(on: boolean) {
  prefs.sfx = on; localStorage.setItem(`${KEY}.sfx`, on ? '1' : '0');
  if (ctx) sfxBus.gain.setTargetAtTime(on ? 0.8 : 0, ctx.currentTime, 0.05);
}

const mtof = (m: number) => 440 * 2 ** ((m - 69) / 12);
function tone(bus: AudioNode, t: number, f: number, vol: number, dur: number, type: OscillatorType = 'sine', f2?: number) {
  const c = ctx!;
  const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(bus); o.start(t); o.stop(t + dur + 0.05);
}
// music-box tine: sine plus a bright, fast-decaying overtone
function tine(bus: AudioNode, t: number, f: number, vol: number) {
  tone(bus, t, f, vol, 1.4, 'sine');
  tone(bus, t, f * 4.02, vol * 0.25, 0.25, 'sine');
}
function noiseHit(t: number, vol: number, dur: number, freq: number) {
  const c = ctx!;
  const b = c.createBuffer(1, c.sampleRate * dur, c.sampleRate);
  const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const n = c.createBufferSource(); n.buffer = b;
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq;
  const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  n.connect(f).connect(g).connect(sfxBus); n.start(t);
}

export type Sfx = 'shot' | 'rockBig' | 'rockMid' | 'rockSmall' | 'drone' | 'droneIn' | 'droneShot' | 'die' | 'shield' | 'pickup' | 'wave' | 'life' | 'over' | 'click' | 'best' | 'dash';
export function sfx(kind: Sfx) {
  const c = ensure(); if (!c || !prefs.sfx) return;
  const t = c.currentTime + 0.005;
  switch (kind) {
    case 'shot': tone(sfxBus, t, 1300, 0.03, 0.08, 'square', 500); break;
    case 'rockBig': noiseHit(t, 0.16, 0.5, 300); tone(sfxBus, t, 90, 0.12, 0.4, 'sine', 40); break;
    case 'rockMid': noiseHit(t, 0.12, 0.32, 600); tone(sfxBus, t, 160, 0.08, 0.25, 'sine', 70); break;
    case 'rockSmall': noiseHit(t, 0.08, 0.18, 1400); break;
    case 'drone': noiseHit(t, 0.14, 0.4, 900); [84, 79, 76, 72].forEach((m, i) => tone(sfxBus, t + i * 0.04, mtof(m), 0.05, 0.1, 'square')); break;
    case 'droneIn': for (let i = 0; i < 4; i++) tone(sfxBus, t + i * 0.12, i % 2 ? 660 : 880, 0.03, 0.1, 'triangle'); break;
    case 'droneShot': tone(sfxBus, t, 500, 0.04, 0.12, 'sawtooth', 200); break;
    case 'die': noiseHit(t, 0.22, 0.8, 400); tone(sfxBus, t, 400, 0.12, 0.8, 'sawtooth', 40); break;
    case 'shield': tone(sfxBus, t, 300, 0.1, 0.3, 'triangle', 900); noiseHit(t, 0.08, 0.2, 3000); break;
    case 'pickup': [72, 79, 84, 91].forEach((m, i) => tone(sfxBus, t + i * 0.05, mtof(m), 0.05, 0.12, 'triangle')); break;
    case 'wave': [69, 72, 76, 81].forEach((m, i) => tine(sfxBus, t + i * 0.09, mtof(m), 0.06)); break;
    case 'life': [76, 81, 88].forEach((m, i) => tone(sfxBus, t + i * 0.08, mtof(m), 0.06, 0.2, 'square')); break;
    case 'dash': tone(sfxBus, t, 200, 0.08, 0.25, 'sawtooth', 1200); noiseHit(t, 0.05, 0.2, 4000); break;
    case 'over': [69, 65, 62, 57].forEach((m, i) => tone(sfxBus, t + i * 0.22, mtof(m), 0.07, 0.3, 'triangle')); break;
    case 'best': [81, 84, 88, 93].forEach((m, i) => tine(sfxBus, t + 0.6 + i * 0.1, mtof(m), 0.07)); break;
    case 'click': tone(sfxBus, t, mtof(84), 0.04, 0.06, 'square'); break;
  }
}
let thrustNode: { o: OscillatorNode; g: GainNode } | null = null;
/** A soft rumble while the engine fires. */
export function setThrust(on: boolean) {
  const c = ctx; if (!c || !prefs.sfx) { if (thrustNode) { thrustNode.g.gain.value = 0; } return; }
  if (!thrustNode) {
    const b = c.createBuffer(1, c.sampleRate, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const n = c.createBufferSource(); n.buffer = b; n.loop = true;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380;
    const g = c.createGain(); g.gain.value = 0;
    n.connect(f).connect(g).connect(sfxBus); n.start();
    thrustNode = { o: n as unknown as OscillatorNode, g };
  }
  thrustNode.g.gain.setTargetAtTime(on ? 0.12 : 0, c.currentTime, 0.04);
}

// ---- music: A minor, 4/4 sixteenth grid, 120 BPM; layers join as the waves go up ----
let timer = 0, step = 0, next = 0, level = 0;
const BPM = 120;
export function setIntensity(n: number) { level = n; }
// Am – F – C – G
const ROOTS = [45, 41, 48, 43];
const ARP = [0, 7, 12, 7, 15, 12, 7, 12];
function scheduleStep(t: number, s: number) {
  const bar = Math.floor(s / 16) % 4, pos = s % 16;
  const r = ROOTS[bar], minor = bar === 0 ? 3 : 4;
  if (pos % 4 === 0) tone(musicBus, t, 110, 0.1, 0.12, 'sine', 40);
  if (pos % 2 === 0) tone(musicBus, t, mtof(r - 12 + (pos % 8 === 6 ? 7 : 0)), 0.05, 0.12, 'sawtooth');
  if (level >= 1) { const n = ARP[pos % 8] === 15 ? 12 + minor : ARP[pos % 8]; tone(musicBus, t, mtof(r + 12 + n), 0.018, 0.1, 'square'); }
  if (level >= 2 && pos % 8 === 4) noiseHit(t, 0.05, 0.1, 1800);
  if (level >= 1 && pos % 2 === 1) noiseHit(t, 0.008, 0.03, 8000);
  if (level >= 3 && pos === 0) tone(musicBus, t, mtof(r + 24 + minor), 0.02, 1.2, 'triangle');
}
function startMusic() {
  const c = ctx!;
  next = c.currentTime + 0.1;
  timer = window.setInterval(() => {
    if (c.state !== 'running') return;
    while (next < c.currentTime + 0.25) { scheduleStep(next, step++); next += 60 / BPM / 4; }
  }, 40);
}
document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (document.hidden) ctx.suspend(); else { ctx.resume(); next = ctx.currentTime + 0.1; }
});
