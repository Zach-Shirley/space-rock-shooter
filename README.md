# Space Rock Shooter

**Status: Finished (v1.1, December 2026).** Playable on desktop and phones, installable, plays offline.

A wrap-around space shooter. Fly a little ship through a field of drifting, candy-coloured space rocks. Blast them into smaller and smaller pieces, dodge the drones that fly in to shoot at you, and clear wave after wave.

**Play:** https://zach-shirley.github.io/space-rock-shooter/

![Space Rock Shooter: the ship firing at pastel space rocks over a purple nebula](docs/screenshot.png)

## How to play

- ← → or A D turn, ↑ or W thrusts, Space fires (hold it), and Shift or X dashes.
- On a phone, push the stick the way you want to fly, hold FIRE to shoot and tap DASH.
- Big rocks break into two medium ones, and medium into two small. They score 20, 50 and 100. Clear every rock to start the next wave, which has more rocks and faster ones.
- From wave 2, drones cross the field and shoot at you. The small pink ones aim better and are worth more. A knocked-out drone drops a shield 🛡 (soaks up one hit) or a triple shot ✳ (12 seconds).
- A dash makes you safe for a moment and smashes rocks in your way. It recharges in 3 seconds.
- Flying off one edge brings you back on the other. You start with 3 ships and get an extra one every 10,000 points. Esc or P pauses.

## Run it locally

```
npm install
npm run dev        # http://127.0.0.1:5591
npm test
npm run build      # base "/"
BASE_PATH=/play/space-rock-shooter/ npm run build   # or: npx vite build --base=/play/space-rock-shooter/
```

On Git Bash for Windows, set `MSYS_NO_PATHCONV=1` before passing `BASE_PATH`. When previewing a base-path build, pass the same `BASE_PATH` to `vite preview`.

## How it works

Vite and TypeScript with no runtime dependencies, drawn on a 2D canvas. `src/engine.ts` holds the rules apart from the drawing:
- ship physics, with thrust, drag and a speed cap;
- wrap-around movement, with distances measured across the edges;
- rock splitting, waves, drones that lead or miss their shots depending on type and wave;
- pickups, extra ships, and a safe respawn that waits for the middle to clear.

The field is sized to the screen. It stays about 580 units on the short side (480 on phones, so the ship and rocks are bigger there), and phones in portrait get a tall field rather than tiny rocks. Drawing is scaled for high-density screens. Rocks drawn near an edge also appear on the opposite edge. The screen runs the game on a fixed 1/120 s clock.

All music and sound effects are synthesised in code with Web Audio (`src/audio.ts`): an original minor-key synth loop that adds layers as the waves go up, plus an engine rumble while thrusting. The live site is built and published to GitHub Pages by `.github/workflows/pages.yml` (tests, then a build with base path `/space-rock-shooter/`). `build/pwa-plugin.ts` writes a service worker that precaches the build relative to its own scope.

## Verification

- `npm test` (11 tests):
  - wave 1 starts away from the ship;
  - wrapping;
  - splitting and scoring;
  - the shot limit;
  - a rock hit costs a ship, and the ship comes back safe;
  - a shield soaks one hit;
  - the next wave is bigger;
  - drones appear from wave 2 and shoot;
  - an extra ship at 10,000 points;
  - game over;
  - an aiming bot reaches wave 6 on average in 2 minutes.
- Headless Chromium (Playwright):
  - how-to, menu and play at 1280×720, 390×844 and 844×390;
  - real arrow and Space keys at desktop size;
  - on phones, the touch stick and FIRE held together;
  - 30 seconds of key-driven play;
  - pause;
  - game over, with Enter to play again;
  - the service worker registers;
  - no console errors;
  - v1.1: play at device pixel ratios 2 and 3 fills the whole screen, and quitting or restarting part-way keeps the high score.
- A Haiku play-test agent played the live v1.0 with real keys and touch. Fixed in v1.1 from its findings: at device pixel ratio 2 (phones, Retina screens) the game drew into the top-left quarter of the screen; quitting a run part-way threw its score away; the ship was small on phones.
- Not tested: real phones and how the music sounds on phone speakers.

## Known limitations

- One endless mode. High score and best wave are stored per device (localStorage).
- If rocks keep the middle crowded for over 4 seconds, the ship comes back anyway; its 2.5 seconds of safety still apply.

## Story

Part of Foundry's Arcade Classics set: quick, original takes on well-known genres for the Foundry Arcade, a hub of browser games aimed at roughly 11 to 13 year olds. Wrap-around rock-blasting shooters are a familiar genre. This game's own pieces are the candy-coloured rocks and nebula look, the dash, the drones and pickups, and the music that builds with the waves.

## AI assistance and Zach's role

Claude Code (Anthropic) wrote the code, art, synthesised audio and tests. Zach Shirley chose to build a quick set of original genre games for his arcade, set the rules for originality and publication, and owns the project.

## Attribution

- No third-party assets. Fonts come from the visitor's own system.

## License

All rights reserved; source is public to read.
