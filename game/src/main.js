// main.js — Emberwick Kart GP shell: input, cup flow, the frame loop and
// the deterministic screenshot scenes (?shot=race|grid|item|finish).
// Simulation lives in sim.js, world drawing in render.js, overlays in
// hud.js, sound in audio.js, circuits in tracks.js.

import { createRace, stepRace, playerKart, finishRace, CUP_POINTS } from './sim.js';
import { makeCamera, updateCamera, drawScene, drawParticles, stepParticles, VIEW_W, VIEW_H } from './render.js';
import { drawHud, drawTitle, drawResults, drawCountdown, drawPaused, drawBanner } from './hud.js';
import { makeAudio } from './audio.js';
import { clamp } from './tracks.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const audio = makeAudio();
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const seed = Number(params.get('seed') || 7) || 7;

// Cup state across the three circuits.
const cup = {
  raceIndex: 0,
  totalRaces: 3,
  points: new Array(8).fill(0),
};

let mode = 'title'; // title | race | results
let paused = false;
let state = null;
let cam = makeCamera();
let particles = [];
let time = 0;
let resultsAt = 0;
let itemBanner = null; // { text, t } shown when the player grabs an item

const keys = new Set();
const mouse = { down: false, x: VIEW_W / 2, steer: 0 };
let useItemQueued = false;

function announce(msg) { if (statusEl) statusEl.textContent = msg; }

// ------------------------------------------------------------- race setup
function startRace(trackIndex, autopilot = false) {
  state = createRace(trackIndex, { seed: seed + trackIndex * 101, autopilot });
  cam = makeCamera();
  const player = playerKart(state);
  cam.s = player.s - 13.5;
  cam.d = player.d * 0.55;
  particles = [];
  itemBanner = null;
  paused = false;
  updateCamera(cam, state, player, 1);
  announce(`${state.track.name}: ${state.track.laps} laps, eight karts. Good luck!`);
}

function startCup() {
  cup.raceIndex = 0;
  cup.points = new Array(8).fill(0);
  mode = 'race';
  startRace(0);
}

function awardCupPoints() {
  state.standings.forEach((kart, i) => {
    cup.points[kart.id] += CUP_POINTS[i] || 0;
  });
}

function advanceFromResults() {
  audio.sfx.click();
  if (cup.raceIndex >= cup.totalRaces - 1) {
    startCup();
  } else {
    cup.raceIndex += 1;
    mode = 'race';
    startRace(cup.raceIndex);
  }
}

// ------------------------------------------------------------------- input
function readPlayerInput() {
  let steer = 0;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) steer -= 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) steer += 1;
  if (mouse.down && steer === 0) steer = mouse.steer;
  let throttle = 0;
  if (keys.has('ArrowUp') || keys.has('KeyW')) throttle = 1;
  if (keys.has('ArrowDown') || keys.has('KeyS')) throttle = -1;
  const drift = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const useItem = useItemQueued;
  useItemQueued = false;
  return { steer, throttle, drift, useItem };
}

window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
    e.preventDefault();
  }
  audio.ensure();
  if (e.repeat) { keys.add(e.code); return; }
  keys.add(e.code);
  if (e.code === 'Space') useItemQueued = true;
  if (e.code === 'KeyM') announce(audio.toggleMute() ? 'Sound muted' : 'Sound on');
  if (mode === 'title' && (e.code === 'Enter' || e.code === 'Space')) startCup();
  else if (mode === 'results' && e.code === 'Enter') advanceFromResults();
  else if (mode === 'race' && e.code === 'KeyP') paused = !paused;
  else if (mode === 'race' && e.code === 'KeyR') startRace(cup.raceIndex);
});

window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

function canvasPos(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) / rect.width * VIEW_W,
    y: (e.clientY - rect.top) / rect.height * VIEW_H,
  };
}

canvas.addEventListener('pointerdown', (e) => {
  audio.ensure();
  const pos = canvasPos(e);
  mouse.down = true;
  mouse.x = pos.x;
  mouse.steer = clamp((pos.x - VIEW_W / 2) / 320, -1, 1);
  if (mode === 'title') startCup();
  else if (mode === 'results') advanceFromResults();
  else useItemQueued = true;
});
canvas.addEventListener('pointermove', (e) => {
  if (!mouse.down) return;
  const pos = canvasPos(e);
  mouse.x = pos.x;
  mouse.steer = clamp((pos.x - VIEW_W / 2) / 320, -1, 1);
});
window.addEventListener('pointerup', () => { mouse.down = false; mouse.steer = 0; });

// ------------------------------------------------------- events -> effects
const ITEM_BANNERS = {
  boost: '☄ COMET BOOST!',
  shield: '🫧 BUBBLE SHIELD!',
  slick: '🖋 INK SLICK!',
  seeker: '✨ FIREFLY SEEKER!',
  glow: '🏮 LANTERN GLOW!',
};

function burst(x, y, colors, n = 16, speed = 190) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.35 + Math.random() * 0.85);
    particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60,
      life: 0.55 + Math.random() * 0.5, maxLife: 1,
      size: 3 + Math.random() * 4.5,
      color: colors[i % colors.length], gravity: 320,
    });
  }
}

function confetti(n = 90) {
  const colors = ['#ef476f', '#ffd166', '#06d6a0', '#4cc9f0', '#f15bb5'];
  for (let i = 0; i < n; i++) {
    particles.push({
      x: Math.random() * VIEW_W, y: -20 - Math.random() * 160,
      vx: (Math.random() - 0.5) * 70, vy: 90 + Math.random() * 130,
      life: 2.6 + Math.random() * 1.6, maxLife: 4,
      size: 8 + Math.random() * 7, color: colors[i % colors.length],
      gravity: 26, rect: true, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 9,
    });
  }
}

// Translate sim events into sound, particles and banners. Player-centred
// effects spawn near the player kart's screen anchor (bottom centre).
function drainEvents() {
  const player = playerKart(state);
  for (const ev of state.events) {
    const isPlayer = ev.kartId === player.id;
    switch (ev.type) {
      case 'countBeep': audio.sfx.countBeep(ev.n); break;
      case 'go': audio.sfx.go(); break;
      case 'pickup':
        if (isPlayer) {
          audio.sfx.pickup();
          itemBanner = { text: ITEM_BANNERS[ev.item], t: 1.7 };
          burst(VIEW_W / 2, VIEW_H - 190, ['#ffd166', '#fff3d6', '#ff8c42'], 20);
          announce(`Picked up ${ev.item}`);
        }
        break;
      case 'useItem':
        if (isPlayer) {
          if (ev.item === 'boost') audio.sfx.boost();
          else if (ev.item === 'shield') audio.sfx.shield();
          else if (ev.item === 'slick') audio.sfx.slick();
          else if (ev.item === 'seeker') audio.sfx.seeker();
          else if (ev.item === 'glow') audio.sfx.glow();
        }
        break;
      case 'pad': if (isPlayer) audio.sfx.pad(); break;
      case 'miniTurbo':
        if (isPlayer) {
          audio.sfx.miniTurbo(ev.tier);
          burst(VIEW_W / 2, VIEW_H - 120,
            ev.tier === 2 ? ['#ff8c42', '#ffd166'] : ['#4cc9f0', '#c9f2ff'], 18, 150);
        }
        break;
      case 'spin':
        if (isPlayer) {
          audio.sfx.spin();
          cam.shake = 1;
          itemBanner = { text: 'SPUN OUT!', t: 1.3 };
        }
        break;
      case 'shieldBlock':
        if (isPlayer) {
          audio.sfx.shieldBlock();
          burst(VIEW_W / 2, VIEW_H - 210, ['#a0ebff', '#ffffff'], 16);
          itemBanner = { text: 'SHIELD BLOCKED IT!', t: 1.4 };
        }
        break;
      case 'bump': if (isPlayer) { audio.sfx.bump(); cam.shake = Math.max(cam.shake, 0.45); } break;
      case 'lap':
        if (isPlayer && ev.lap <= state.track.laps) {
          audio.sfx.lap(ev.lap === state.track.laps);
          announce(ev.lap === state.track.laps ? 'Final lap!' : `Lap ${ev.lap}`);
        }
        break;
      case 'finish':
        if (isPlayer) {
          audio.sfx.finish();
          confetti(110);
          announce(`Finished ${player.place} of 8`);
        }
        break;
    }
  }
  state.events.length = 0;
}

// Drift sparks and boost streaks while those states are live.
function ambientParticles(dt) {
  const player = playerKart(state);
  if (player.drifting && Math.random() < 0.85) {
    const tierColor = player.driftCharge >= 1.6 ? '#ff8c42'
      : player.driftCharge >= 0.7 ? '#4cc9f0' : '#c9f2ff';
    particles.push({
      x: VIEW_W / 2 + (Math.random() - 0.5) * 130, y: VIEW_H - 108,
      vx: (Math.random() - 0.5) * 240 - player.vd * 9,
      vy: -30 - Math.random() * 90,
      life: 0.4, maxLife: 0.4, size: 3.4, color: tierColor, gravity: 260,
    });
  }
  if ((player.boostT > 0 || player.glowT > 0) && Math.random() < 0.9) {
    const side = Math.random() < 0.5 ? -1 : 1;
    particles.push({
      x: VIEW_W / 2 + side * (190 + Math.random() * 380),
      y: Math.random() * VIEW_H * 0.8,
      vx: side * (60 + Math.random() * 120), vy: 420 + Math.random() * 320,
      life: 0.32, maxLife: 0.32, size: 2.6, color: 'rgba(210,240,255,0.9)',
      gravity: 0,
    });
  }
  void dt;
}

// ------------------------------------------------------- screenshot scenes
// Deterministic staged scenes for the dossier screenshots. The sim is
// frozen in shot mode so composition never drifts between captures.
function setupShot(name) {
  if (name === 'grid') {
    mode = 'race';
    startRace(0);
    state.countdownT = 1.8; // two red lamps lit, full grid under the gantry
    return;
  }
  if (name === 'item') {
    mode = 'race';
    cup.raceIndex = 2;
    startRace(2);
    state.phase = 'racing';
    const track = state.track;
    const player = playerKart(state);
    const base = track.length + track.boxRows[2] - 70;
    stagePack(base, [14, 28, 20, 4, -6, -14, -22, -32]);
    player.item = 'seeker';
    player.lap = 2;
    state.raceTime = 47.3;
    itemBanner = { text: ITEM_BANNERS.seeker, t: 2 };
    snapCamera();
    return;
  }
  if (name === 'finish') {
    mode = 'results';
    cup.raceIndex = 2;
    cup.points = [26, 24, 19, 15, 12, 9, 6, 4];
    startRace(2);
    const track = state.track;
    state.phase = 'finished';
    const order = [0, 1, 2, 3, 4, 5, 6, 7];
    const times = [96.4, 97.8, 99.1, 101.3, 103.0, 105.6, 108.2, 111.5];
    state.karts.forEach((kart, i) => {
      kart.finished = true;
      kart.finishTime = times[order.indexOf(i)];
      kart.s = track.laps * track.length + 60 - i * 9;
      kart.d = (i % 3 - 1) * 2.6;
      kart.speed = 18;
      kart.lap = track.laps;
    });
    state.standings = [...state.karts].sort((a, b) => a.finishTime - b.finishTime);
    state.standings.forEach((k, i) => { k.place = i + 1; });
    state.raceTime = 96.4;
    snapCamera();
    return;
  }
  // Default cover shot: Lantern Lagoon, lap 2, chasing the leader with a
  // row of item boxes ahead and a Comet Boost in the slot.
  mode = 'race';
  startRace(0);
  state.phase = 'racing';
  const track = state.track;
  const player = playerKart(state);
  const base = track.length + track.boxRows[1] - 58;
  stagePack(base, [12, 30, 20, 2, -8, -16, -24, -34]);
  player.item = 'boost';
  player.lap = 2;
  player.bestLap = 31.8;
  state.raceTime = 44.6;
  snapCamera();
}

// Place the pack at offsets from `base`; index 4 in the offsets list is
// where the player sits in the cover composition, so callers pass the
// player's own offset at their kart index (0). Speeds are race pace.
function stagePack(base, offsets) {
  const lateral = [0.6, -2.4, 2.8, -4.4, 4.6, -1.2, 1.8, -3.4];
  state.karts.forEach((kart, i) => {
    kart.s = base + offsets[i];
    kart.d = lateral[i];
    kart.speed = 30 - Math.abs(offsets[i]) * 0.02;
    kart.lap = 2;
    kart.lapStart = 13;
  });
  state.standings = [...state.karts].sort((a, b) => b.s - a.s);
  state.standings.forEach((k, i) => { k.place = i + 1; });
}

function snapCamera() {
  const player = playerKart(state);
  cam = makeCamera();
  cam.s = player.s - 13.5;
  cam.d = player.d * 0.55;
  updateCamera(cam, state, player, 1);
  updateCamera(cam, state, player, 1);
}

// -------------------------------------------------------------------- loop
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0.001, (now - frame.last) / 1000 || 0.016));
  frame.last = now;
  time += dt;
  const player = playerKart(state);

  if (!shot && !paused) {
    if (mode === 'title') {
      // Attract mode: the whole field races itself behind the title.
      stepRace(state, null, dt);
      state.events.length = 0;
      if (state.phase === 'finished' || state.raceTime > 75) {
        startRace((cup.raceIndex + 1) % 3, true);
        state.phase = 'racing';
        state.countdownT = 0;
        for (const k of state.karts) { k.s += 140; k.speed = 28; }
      }
    } else if (mode === 'race') {
      stepRace(state, readPlayerInput(), dt);
      drainEvents();
      if (state.phase === 'finished' && mode === 'race') {
        awardCupPoints();
        mode = 'results';
        resultsAt = time;
        confetti(70);
      }
    } else if (mode === 'results') {
      // Karts keep cruising behind the podium.
      for (const kart of state.karts) kart.s += kart.speed * dt * 0.4;
    }
    ambientParticles(dt);
    stepParticles(particles, dt);
    if (itemBanner) {
      itemBanner.t -= dt;
      if (itemBanner.t <= 0) itemBanner = null;
    }
  }

  updateCamera(cam, state, player, shot ? 1 : dt);
  drawScene(ctx, state, cam, player, time);
  drawParticles(ctx, particles);

  if (mode === 'title') {
    drawTitle(ctx, cup, time);
  } else if (mode === 'results') {
    drawResults(ctx, state, cup, time);
  } else {
    drawHud(ctx, state, player, time, {
      muted: audio.muted,
      hidePosition: state.phase === 'countdown',
    });
    if (state.phase === 'countdown') drawCountdown(ctx, state);
    if (itemBanner) drawBanner(ctx, itemBanner.text, itemBanner.t);
    if (paused) drawPaused(ctx);
  }

  audio.updateEngine(player.speed, player.boostT > 0,
    mode === 'race' && state.phase === 'racing');
}
frame.last = performance.now();

// --------------------------------------------------------------------- boot
if (shot) {
  setupShot(shot);
} else {
  mode = 'title';
  startRace(0, true);
  state.phase = 'racing';
  state.countdownT = 0;
  for (const k of state.karts) { k.s += 150; k.speed = 28; }
}
requestAnimationFrame(frame);
