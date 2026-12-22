// Emberwick Kart GP — main loop, input and cup flow.
// Race the Lantern Lagoon, Frostpine Hollow and Ember Canyon for cup points.

import { TRACKS } from './tracks.js';
import { createRace, stepRace, autopilotControl, RACERS } from './sim.js';
import { drawSky, makeCamera, drawTrack, drawKarts, burst, stepParticles } from './render.js';
import { drawHud, drawCountdown, drawBanner, drawTitle, drawResults } from './hud.js';
import { initAudio, sfx, updateAudio, setMuted, isMuted } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = canvas.width, H = canvas.height;
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const seed = Number(params.get('seed') || 1);

const POINTS = [15, 12, 10, 8, 6, 4, 2, 1];
const state = {
  screen: 'title', // title | race | results
  cup: null,
  race: null,
  banner: null,
  bannerUntil: 0,
  paused: false,
  time: 0,
  lastCount: 4,
  demoRace: null,
};

function newCup() {
  const points = {};
  for (const r of RACERS) points[r.name] = 0;
  return { raceIndex: 0, points, champion: null };
}

function startRace(index) {
  state.race = createRace(TRACKS[index], seed + index * 101);
  state.screen = 'race';
  state.paused = false;
  state.lastCount = 4;
  state.banner = null;
}

function finishRace() {
  const race = state.race, cup = state.cup;
  race.standings.forEach((kart, i) => { cup.points[kart.name] += POINTS[i] || 0; });
  if (cup.raceIndex >= TRACKS.length - 1) {
    cup.champion = Object.entries(cup.points).sort((a, b) => b[1] - a[1])[0][0];
    try {
      const prev = localStorage.getItem('emberwick-best');
      const mine = cup.points.You;
      if (!prev || mine > Number(prev)) localStorage.setItem('emberwick-best', String(mine));
    } catch (e) { /* private mode: no persistence, still races */ }
  }
  state.screen = 'results';
  sfx('finish');
  for (let i = 0; i < 5; i++) {
    burst(W * (0.2 + i * 0.15), H * 0.3, ['#ff5964', '#ffe74c', '#2ee6a8', '#35a7ff', '#ffb347'][i], 42, 260, 1.3, 5);
  }
}

function bestLine() {
  try {
    const best = localStorage.getItem('emberwick-best');
    return best ? `★ your best cup: ${best} points ★` : '';
  } catch (e) { return ''; }
}

// ---------- input: keyboard and mouse ----------
const keys = new Set();
let mouseSteer = 0, mouseDown = false, useItemQueued = false;

addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  initAudio();
  if (e.code === 'Space') useItemQueued = true;
  if (e.code === 'KeyM') setMuted(!isMuted());
  if (e.code === 'KeyP' && state.screen === 'race') state.paused = !state.paused;
  if (e.code === 'Enter') advance();
  if (e.code === 'KeyR' && state.screen === 'race') startRace(state.cup.raceIndex);
});
addEventListener('keyup', (e) => keys.delete(e.code));

canvas.addEventListener('pointermove', (e) => {
  const rect = canvas.getBoundingClientRect();
  const x = (e.clientX - rect.left) / rect.width;
  mouseSteer = Math.max(-1, Math.min(1, (x - 0.5) * 2.6));
});
canvas.addEventListener('pointerdown', () => {
  initAudio();
  mouseDown = true;
  if (state.screen === 'race') useItemQueued = true;
  else advance();
});
addEventListener('pointerup', () => { mouseDown = false; });

function advance() {
  if (state.screen === 'title') {
    state.cup = newCup();
    startRace(0);
  } else if (state.screen === 'results') {
    if (state.cup.raceIndex >= TRACKS.length - 1) {
      state.cup = newCup();
      startRace(0);
    } else {
      state.cup.raceIndex++;
      startRace(state.cup.raceIndex);
    }
  }
}

function playerControl() {
  let steer = 0;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) steer -= 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) steer += 1;
  if (steer === 0 && mouseDown) steer = mouseSteer;
  const control = {
    steer,
    throttle: (keys.has('ArrowUp') || keys.has('KeyW')) ? 1 : 0,
    brake: (keys.has('ArrowDown') || keys.has('KeyS')) ? 1 : 0,
    drift: keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyX'),
    useItem: useItemQueued,
  };
  useItemQueued = false;
  return control;
}

// ---------- race events become juice ----------
function handleEvents(race) {
  const player = race.karts[0];
  for (const e of race.events) {
    const mine = e.kartId === 0;
    if (e.type === 'go') { sfx('go'); showBanner('GO!', 'first to the finish wins', '#2ee6a8', 1.1); }
    if (!mine && e.type !== 'finish') continue;
    if (e.type === 'pickup') { sfx('pickup'); burst(W / 2, H * 0.62, '#ffe74c', 18, 190, 0.7, 4); }
    if (e.type === 'boost' || e.type === 'pad') sfx('boost');
    if (e.type === 'miniTurbo') { sfx('miniTurbo'); burst(W / 2, H * 0.78, e.tier === 2 ? '#ffb347' : '#37e0ff', 22, 220, 0.6, 4); }
    if (e.type === 'spin') { sfx('spin'); showBanner('SPUN OUT!', 'ink slicks and seekers do that', '#ff5964', 1.2); }
    if (e.type === 'shield') sfx('shield');
    if (e.type === 'shieldPop') { sfx('shieldPop'); showBanner('SHIELD POPPED!', 'it saved you — grab another ?', '#8ce6ff', 1.2); }
    if (e.type === 'seeker') sfx('seeker');
    if (e.type === 'glow') { sfx('glow'); showBanner('LANTERN GLOW!', 'untouchable — bowl through them', '#ffe74c', 1.4); }
    if (e.type === 'bump') sfx('bump');
    if (e.type === 'wall') sfx('wall');
    if (e.type === 'lap') {
      sfx('lap');
      if (e.lap === race.laps) showBanner('FINAL LAP!', 'everything you have got', '#ff5964', 1.6);
      else showBanner(`LAP ${e.lap}`, '', '#ffffff', 1.1);
    }
    if (e.type === 'finish' && mine) {
      showBanner(player.place === 1 ? '🏁 YOU WIN! 🏁' : `FINISHED ${player.place}`, '', '#ffe74c', 2.2);
    }
  }
}
function showBanner(text, sub, color, secs) {
  state.banner = { text, sub, color };
  state.bannerUntil = state.time + secs;
}

// ---------- drawing ----------
function drawRace(race, cup, dt, withHud = true) {
  const player = race.karts[0];
  drawSky(ctx, W, H, race.track, state.time, player.s);
  const cam = makeCamera(race, W, H);
  drawTrack(ctx, W, H, race, cam, state.time);
  drawKarts(ctx, race, cam, state.time);
  stepParticles(ctx, dt);
  if (withHud) drawHud(ctx, W, H, race, cup);
  if (race.phase === 'countdown') drawCountdown(ctx, W, H, race);
  if (state.banner && state.time < state.bannerUntil) {
    drawBanner(ctx, W, H, state.banner.text, state.banner.sub, state.banner.color);
  }
  if (state.paused) drawBanner(ctx, W, H, 'PAUSED', 'P to resume · R to restart race', '#ffffff');
  if (isMuted()) {
    ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = '700 16px system-ui, sans-serif';
    ctx.fillText('muted (M)', W - 24, H - 14);
  }
}

// Attract mode behind the title: the autopilot races the lagoon.
function ensureDemo() {
  if (!state.demoRace || state.demoRace.phase === 'finished') {
    state.demoRace = createRace(TRACKS[0], 42);
    state.demoRace.phase = 'racing';
    // Fast-forward into the pack so the title sits over real racing.
    for (let i = 0; i < 60 * 14; i++) {
      stepRace(state.demoRace, 1 / 60, autopilotControl(state.demoRace, state.demoRace.karts[0], 1 / 60));
    }
  }
  return state.demoRace;
}

// Deterministic screenshot scenes: ?shot=grid|race|item|finish
function setupShot(name) {
  state.cup = newCup();
  if (name === 'grid') {
    startRace(0);
    state.race.count = 2.4;
  } else if (name === 'race') {
    startRace(0);
    runAutopilot(33);
    const player = state.race.karts[0];
    if (!player.item) player.item = 'comet';
    player.boost = Math.max(player.boost, 1.1);
  } else if (name === 'item') {
    state.cup.raceIndex = 2;
    startRace(2);
    runAutopilot(30);
    const player = state.race.karts[0];
    player.item = 'seeker';
    player.boost = 1.2;
    showBanner('FIREFLY SEEKER!', 'space to send it hunting', '#ffe74c', 99);
  } else if (name === 'finish') {
    state.cup.raceIndex = 2;
    Object.assign(state.cup.points, { You: 24, Pippa: 27, Bram: 18, Noor: 16, Vex: 12, Momo: 10, Tarn: 7, Sable: 4 });
    startRace(2);
    runAutopilot(400);
    if (state.race.phase === 'finished') finishRace();
  }
}
function runAutopilot(seconds) {
  const race = state.race;
  race.phase = 'racing';
  const steps = Math.floor(seconds * 60);
  for (let i = 0; i < steps && race.phase === 'racing'; i++) {
    stepRace(race, 1 / 60, autopilotControl(race, race.karts[0], 1 / 60));
  }
  race.events = [];
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  state.time += dt;

  if (shot) {
    // Frozen, deterministic frame for screenshots.
    if (state.screen === 'results') {
      drawRace(state.race, state.cup, 0, false);
      drawResults(ctx, W, H, state.race, state.cup, state.cup.raceIndex >= TRACKS.length - 1);
    } else {
      drawRace(state.race, state.cup, 0);
    }
    requestAnimationFrame(frame);
    return;
  }

  if (state.screen === 'title') {
    const demo = ensureDemo();
    stepRace(demo, dt, autopilotControl(demo, demo.karts[0], dt));
    drawSky(ctx, W, H, demo.track, state.time, demo.karts[0].s);
    const cam = makeCamera(demo, W, H);
    drawTrack(ctx, W, H, demo, cam, state.time);
    drawKarts(ctx, demo, cam, state.time);
    drawTitle(ctx, W, H, state.time, bestLine());
    updateAudio(dt, 0, false);
  } else if (state.screen === 'race') {
    const race = state.race;
    if (!state.paused) {
      const before = Math.ceil(race.count);
      // Fixed-step physics at 120 Hz keeps drift and items consistent.
      const steps = Math.max(1, Math.round(dt / (1 / 120)));
      for (let i = 0; i < steps; i++) {
        stepRace(race, dt / steps, playerControl());
        handleEvents(race);
      }
      if (race.phase === 'countdown' && Math.ceil(race.count) !== before) sfx('count');
      if (race.phase === 'finished') finishRace();
    }
    drawRace(race, state.cup, state.paused ? 0 : dt);
    const player = race.karts[0];
    updateAudio(dt, player.speed / 60, race.phase === 'racing' && !state.paused);
  } else if (state.screen === 'results') {
    drawRace(state.race, state.cup, dt, false);
    drawResults(ctx, W, H, state.race, state.cup, state.cup.raceIndex >= TRACKS.length - 1);
    updateAudio(dt, 0, false);
  }
  requestAnimationFrame(frame);
}

if (shot) setupShot(shot);
requestAnimationFrame(frame);
