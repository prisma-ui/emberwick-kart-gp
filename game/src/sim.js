// sim.js — the pure race simulation for Emberwick Kart GP.
// No DOM, no canvas, no audio: the same module drives the browser game and
// the headless Node balance tests. Karts live in track coordinates
// (s = metres along the centreline, d = metres left of it), which makes
// laps, places, items and collisions simple and robust.

import {
  getTrack, pointAt, curveAhead, inShortcut, mulberry32, clamp,
  ROAD_HALF_WIDTH, WALL_D,
} from './tracks.js';

export const KART_COUNT = 8;
export const CUP_POINTS = [10, 8, 6, 5, 4, 3, 2, 1];
export const ITEMS = {
  boost: { name: 'Comet Boost', blurb: 'A burst of comet fire.' },
  shield: { name: 'Bubble Shield', blurb: 'Blocks one hit.' },
  slick: { name: 'Ink Slick', blurb: 'Drop it behind you.' },
  seeker: { name: 'Firefly Seeker', blurb: 'Homes on the kart ahead.' },
  glow: { name: 'Lantern Glow', blurb: 'Invincible, fast, bowls rivals.' },
};

// The festival field: the player plus seven named rivals, each with their
// own colours, number and skill. Skill scales top speed and corner speed.
export const RACERS = [
  { name: 'You', color: '#ffcf3f', accent: '#232946', number: 7, skill: 1.0 },
  { name: 'Mira', color: '#ef476f', accent: '#ffffff', number: 3, skill: 0.985 },
  { name: 'Juno', color: '#06d6a0', accent: '#073b4c', number: 11, skill: 0.975 },
  { name: 'Pip', color: '#4cc9f0', accent: '#ffffff', number: 5, skill: 0.965 },
  { name: 'Sable', color: '#9b5de5', accent: '#f1fa8c', number: 13, skill: 0.955 },
  { name: 'Rocco', color: '#f15bb5', accent: '#232946', number: 9, skill: 0.945 },
  { name: 'Wren', color: '#8ac926', accent: '#ffffff', number: 21, skill: 0.935 },
  { name: 'Otto', color: '#ff8c42', accent: '#5a2d0c', number: 17, skill: 0.92 },
];

// Grid slots: two columns, staggered. The player starts 5th so there is
// always a pack to chase and a pack breathing down their neck.
const GRID = [
  { back: 26, d: -2.6 }, // player slot is overwritten below
  { back: 8, d: -2.6 }, { back: 8, d: 2.6 },
  { back: 14, d: -2.6 }, { back: 14, d: 2.6 },
  { back: 20, d: -2.6 }, { back: 20, d: 2.6 },
  { back: 26, d: 2.6 },
];
const PLAYER_GRID = { back: 20, d: -2.6 };

const TUNING = {
  playerTopSpeed: 36.2,
  aiTopSpeed: 35.2,
  accel: 16.5, // m/s^2 at a standstill, tapering near top speed
  brakeDecel: 26,
  coastDecel: 5.5,
  reverseTop: 8,
  offroadTop: 15.5,
  shortcutTop: 24,
  shortcutRate: 1.38, // progress multiplier inside the shortcut strip
  boostTop: 45,
  miniTurboTop: [41, 45],
  glowTop: 42,
  cornerLatAccel: 26.5, // v = sqrt(latAccel / |curve|)
  centrifugal: 0.011,
  steerLatSpeed: 11.5,
  spinSeconds: 1.25,
};

function makeKart(def, index, isPlayer) {
  const slot = isPlayer ? PLAYER_GRID : GRID[index];
  return {
    id: index, name: def.name, color: def.color, accent: def.accent,
    number: def.number, skill: def.skill, isPlayer,
    s: -slot.back, d: slot.d, vd: 0, speed: 0,
    steerVis: 0, lean: 0, place: index + 1,
    lap: 1, lapStart: 0, lastLap: null, bestLap: null,
    item: null, itemAge: 0, itemDelay: 2,
    shieldT: 0, boostT: 0, boostTop: TUNING.boostTop, spinT: 0, glowT: 0,
    drifting: false, driftDir: 0, driftCharge: 0,
    finished: false, finishTime: null, offroad: false, shortcut: false,
    aiWobble: 0, aiOffset: 0, aiThinkT: 0,
  };
}

// Create a fresh race on one circuit. opts: { seed, autopilot } — autopilot
// hands the player kart to the AI (attract mode and balance tests).
export function createRace(trackIndex, opts = {}) {
  const track = getTrack(trackIndex);
  const rng = mulberry32(opts.seed ?? 1);
  const karts = RACERS.map((def, i) => makeKart(def, i, i === 0));
  for (const k of karts) {
    k.aiWobble = rng() * Math.PI * 2;
    k.aiOffset = (rng() - 0.5) * 2.4;
  }
  const boxes = [];
  for (const rowS of track.boxRows) {
    for (let i = 0; i < 5; i++) {
      boxes.push({ s: rowS, d: -5 + i * 2.5, active: true, respawnT: 0, spin: rng() * 6 });
    }
  }
  const state = {
    track, trackIndex, rng,
    phase: 'countdown', // countdown -> racing -> finished
    countdownT: 3.6, time: 0, raceTime: 0,
    karts, boxes, slicks: [], seekers: [], events: [],
    autopilot: !!opts.autopilot,
    playerFinishedAt: null, banner: null, bannerT: 0,
  };
  updatePlaces(state);
  return state;
}

export function playerKart(state) { return state.karts[0]; }

// Places from total progress; finishers rank by finish time ahead of all.
export function updatePlaces(state) {
  const sorted = [...state.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.s - a.s;
  });
  sorted.forEach((k, i) => { k.place = i + 1; });
  state.standings = sorted;
  return sorted;
}

// Comeback-weighted item roll: leaders get defence, tail-enders get fireworks.
export function rollItem(state, kart) {
  const r = state.rng();
  const p = kart.place;
  if (p === 1) return r < 0.45 ? 'shield' : r < 0.8 ? 'slick' : 'boost';
  if (p <= 3) return r < 0.3 ? 'boost' : r < 0.55 ? 'shield' : r < 0.8 ? 'slick' : 'seeker';
  if (p <= 5) return r < 0.35 ? 'boost' : r < 0.6 ? 'seeker' : r < 0.8 ? 'shield' : 'slick';
  return r < 0.3 ? 'glow' : r < 0.6 ? 'seeker' : r < 0.9 ? 'boost' : 'shield';
}

function emit(state, type, kart, extra = {}) {
  state.events.push({ type, kartId: kart ? kart.id : -1, ...extra });
}

// Apply a hit to a kart unless shield or glow says otherwise.
// Returns true when the kart actually spun.
export function hitKart(state, kart, source) {
  if (kart.finished || kart.spinT > 0) return false;
  if (kart.glowT > 0) { emit(state, 'glowBlock', kart); return false; }
  if (kart.shieldT > 0) {
    kart.shieldT = 0;
    emit(state, 'shieldBlock', kart, { source });
    return false;
  }
  kart.spinT = TUNING.spinSeconds;
  kart.drifting = false;
  kart.driftCharge = 0;
  emit(state, 'spin', kart, { source });
  return true;
}

// Fire the held item. Shared by the player and every AI driver.
export function useItem(state, kart) {
  if (!kart.item || kart.spinT > 0 || state.phase !== 'racing') return false;
  const item = kart.item;
  kart.item = null;
  if (item === 'boost') {
    kart.boostT = Math.max(kart.boostT, 2.2);
    kart.boostTop = TUNING.boostTop;
  } else if (item === 'shield') {
    kart.shieldT = 20;
  } else if (item === 'glow') {
    kart.glowT = 6;
    kart.boostT = Math.max(kart.boostT, 6);
    kart.boostTop = TUNING.glowTop;
  } else if (item === 'slick') {
    state.slicks.push({
      s: kart.s - 4, d: kart.d, ownerId: kart.id, age: 0, life: 25,
    });
  } else if (item === 'seeker') {
    const ahead = state.karts
      .filter((k) => k !== kart && !k.finished && k.s > kart.s + 4)
      .sort((a, b) => a.s - b.s)[0];
    state.seekers.push({
      s: kart.s + 4, d: kart.d, speed: 47, ownerId: kart.id,
      targetId: ahead ? ahead.id : -1, life: 7,
    });
  }
  emit(state, 'useItem', kart, { item });
  return true;
}

// ------------------------------------------------------------- AI driving
// One AI brain for rivals and for the autopilot. Returns an input frame in
// exactly the shape a human produces, so balance tests are honest.
export function aiInputFor(state, kart, dt) {
  const track = state.track;
  kart.aiThinkT -= dt;
  const here = pointAt(track, kart.s, 0);
  let targetD = here.line + kart.aiOffset * 0.5 +
    Math.sin(state.time * 0.35 + kart.aiWobble) * 0.7;

  // Dodge ink slicks sitting on the line ahead.
  for (const slick of state.slicks) {
    const ds = slick.s - kart.s;
    if (ds > 2 && ds < 26 && Math.abs(slick.d - kart.d) < 2.6) {
      targetD = clamp(slick.d + (kart.d >= slick.d ? 4.2 : -4.2), -5.6, 5.6);
    }
  }
  // Overtake: swing out around a kart directly ahead.
  for (const other of state.karts) {
    if (other === kart) continue;
    const ds = other.s - kart.s;
    if (ds > 1 && ds < 15 && Math.abs(other.d - kart.d) < 2.1) {
      targetD = clamp(other.d + (kart.d >= other.d ? 3.6 : -3.6), -5.8, 5.8);
    }
  }
  // A glowing rival behind is best avoided sideways.
  for (const other of state.karts) {
    if (other === kart || other.glowT <= 0) continue;
    const ds = kart.s - other.s;
    if (ds > 0 && ds < 18) targetD = clamp(kart.d + (kart.d >= other.d ? 4 : -4), -5.8, 5.8);
  }

  const desiredVd = clamp((targetD - kart.d) * 1.35, -9.5, 9.5);
  const steer = clamp(desiredVd / TUNING.steerLatSpeed, -1, 1);

  // Brake for the tightest curvature in the braking zone ahead.
  let worst = 0;
  for (const look of [14, 28, 44, 62]) {
    worst = Math.max(worst, Math.abs(curveAhead(track, kart.s, look)));
  }
  const lat = TUNING.cornerLatAccel * (0.82 + kart.skill * 0.3);
  const cornerTop = worst > 0.0008 ? Math.sqrt(lat / worst) : 60;
  const throttle = kart.speed > cornerTop + 1.5 ? -1 : 1;

  // Item timing: hold briefly, then use with a little situational sense.
  let use = false;
  if (kart.item && kart.itemAge > kart.itemDelay) {
    const rivalBehind = state.karts.some(
      (k) => k !== kart && kart.s - k.s > 0 && kart.s - k.s < 30);
    const rivalAhead = state.karts.some(
      (k) => k !== kart && k.s - kart.s > 4 && k.s - kart.s < 130);
    if (kart.item === 'slick') use = rivalBehind || kart.itemAge > 7;
    else if (kart.item === 'seeker') use = rivalAhead;
    else if (kart.item === 'boost') use = worst < 0.012 || kart.itemAge > 6;
    else use = true;
  }
  return { steer, throttle, drift: false, useItem: use };
}

// ------------------------------------------------------------ kart physics
function topSpeedFor(state, kart) {
  let top = kart.isPlayer
    ? TUNING.playerTopSpeed
    : TUNING.aiTopSpeed * kart.skill;
  // Mild rubber-banding keeps the pack honest without deciding the race:
  // rivals far behind the player gain a little, runaway leaders ease off.
  if (!kart.isPlayer) {
    const gap = playerKart(state).s - kart.s;
    top *= 1 + clamp(gap / 900, -0.025, 0.035);
  }
  if (kart.boostT > 0) top = Math.max(top, kart.boostTop);
  if (kart.glowT > 0) top = Math.max(top, TUNING.glowTop);
  if (kart.shortcut) top = Math.min(top, Math.max(TUNING.shortcutTop, kart.boostT > 0 ? 30 : 0));
  else if (kart.offroad && kart.boostT <= 0 && kart.glowT <= 0) {
    top = Math.min(top, TUNING.offroadTop);
  }
  return top;
}

function stepKart(state, kart, input, dt) {
  const track = state.track;
  kart.itemAge += dt;
  kart.shieldT = Math.max(0, kart.shieldT - dt);
  kart.boostT = Math.max(0, kart.boostT - dt);
  kart.glowT = Math.max(0, kart.glowT - dt);
  kart.offroad = Math.abs(kart.d) > ROAD_HALF_WIDTH;
  kart.shortcut = inShortcut(track, kart.s, kart.d);

  if (input.useItem) useItem(state, kart);

  if (kart.spinT > 0) {
    kart.spinT -= dt;
    kart.speed = Math.max(0, kart.speed - 30 * dt);
    kart.vd *= Math.max(0, 1 - 4 * dt);
  } else if (state.phase === 'racing' || kart.finished) {
    const top = topSpeedFor(state, kart);
    if (kart.finished) {
      // Finishers cruise on so the results backdrop stays alive.
      kart.speed += clamp(20 - kart.speed, -8 * dt, 6 * dt);
    } else if (input.throttle > 0) {
      const taper = clamp(1 - kart.speed / (top * 1.25), 0.12, 1);
      kart.speed += TUNING.accel * taper * dt;
      if (kart.speed > top) kart.speed = Math.max(top, kart.speed - 14 * dt);
    } else if (input.throttle < 0) {
      if (kart.speed > 0.6) kart.speed -= TUNING.brakeDecel * dt;
      else kart.speed = Math.max(-TUNING.reverseTop, kart.speed - 9 * dt);
    } else {
      kart.speed -= Math.sign(kart.speed) *
        Math.min(Math.abs(kart.speed), TUNING.coastDecel * dt);
    }
    // Offroad drag bites even under power.
    if (kart.offroad && !kart.shortcut && kart.boostT <= 0 && kart.glowT <= 0 &&
        kart.speed > TUNING.offroadTop) {
      kart.speed = Math.max(TUNING.offroadTop, kart.speed - 22 * dt);
    }
  }

  // Steering: lateral velocity chases the driver's demand. Drifting (held
  // shift while steering at speed) sharpens the slide and charges a
  // mini-turbo; releasing it fires the boost.
  const speedFactor = clamp(Math.abs(kart.speed) / 18, 0, 1);
  const wantDrift = input.drift && Math.abs(input.steer) > 0.25 &&
    kart.speed > 14 && kart.spinT <= 0 && state.phase === 'racing';
  if (wantDrift && !kart.drifting) {
    kart.drifting = true;
    kart.driftDir = Math.sign(input.steer);
    kart.driftCharge = 0;
  }
  if (kart.drifting) {
    if (!input.drift || kart.speed < 9 || kart.spinT > 0) {
      const tier = kart.driftCharge >= 1.6 ? 2 : kart.driftCharge >= 0.7 ? 1 : 0;
      if (tier > 0) {
        kart.boostT = Math.max(kart.boostT, tier === 2 ? 1.6 : 0.9);
        kart.boostTop = TUNING.miniTurboTop[tier - 1];
        emit(state, 'miniTurbo', kart, { tier });
      }
      kart.drifting = false;
      kart.driftCharge = 0;
    } else {
      kart.driftCharge += dt * (0.75 + Math.abs(input.steer) * 0.55);
      kart.speed = Math.max(12, kart.speed - 1.6 * dt);
    }
  }
  const latDemand = kart.drifting
    ? kart.driftDir * TUNING.steerLatSpeed * 1.18
    : input.steer * TUNING.steerLatSpeed * speedFactor *
      Math.sign(kart.speed || 1);
  const response = kart.drifting ? 3.2 : 5.2;
  kart.vd += (latDemand - kart.vd) * Math.min(1, response * dt);

  // Centrifugal push: fast corners shove the kart toward the outside.
  const here = pointAt(track, kart.s, 0);
  kart.vd -= here.curve * kart.speed * Math.abs(kart.speed) *
    TUNING.centrifugal * dt * (kart.drifting ? 0.45 : 1);

  kart.d += kart.vd * dt;
  if (kart.d > WALL_D) { kart.d = WALL_D; kart.vd = Math.min(kart.vd, 0); kart.speed *= 1 - 0.7 * dt; }
  if (kart.d < -WALL_D) { kart.d = -WALL_D; kart.vd = Math.max(kart.vd, 0); kart.speed *= 1 - 0.7 * dt; }

  const rate = kart.shortcut ? TUNING.shortcutRate : 1;
  kart.s += kart.speed * rate * dt;
  kart.steerVis += (input.steer - kart.steerVis) * Math.min(1, 9 * dt);
  kart.lean = clamp(kart.vd * 0.035 + (kart.drifting ? kart.driftDir * 0.22 : 0), -0.5, 0.5);

  // Lap bookkeeping against total progress.
  const lapNow = Math.floor(Math.max(0, kart.s) / track.length) + 1;
  if (lapNow > kart.lap && state.phase === 'racing') {
    const lapTime = state.raceTime - kart.lapStart;
    if (kart.lap >= 1 && kart.s > track.length) {
      kart.lastLap = lapTime;
      if (!kart.bestLap || lapTime < kart.bestLap) kart.bestLap = lapTime;
    }
    kart.lapStart = state.raceTime;
    kart.lap = lapNow;
    emit(state, 'lap', kart, { lap: lapNow });
    if (kart.isPlayer && lapNow === track.laps) {
      state.banner = 'FINAL LAP!';
      state.bannerT = 2.4;
    }
  }
  if (!kart.finished && kart.s >= track.laps * track.length &&
      state.phase === 'racing') {
    kart.finished = true;
    kart.finishTime = state.raceTime;
    emit(state, 'finish', kart, { place: kart.place });
    if (kart.isPlayer) state.playerFinishedAt = state.raceTime;
  }
}

// Kart-on-kart contact: a firm shove apart, a little speed exchanged, and a
// glowing kart bowls straight through whoever it touches.
function resolveContacts(state) {
  const karts = state.karts;
  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i], b = karts[j];
      const ds = b.s - a.s, dd = b.d - a.d;
      if (Math.abs(ds) > 3.4 || Math.abs(dd) > 2.0) continue;
      if (a.glowT > 0 && b.glowT <= 0) { hitKart(state, b, 'glow'); continue; }
      if (b.glowT > 0 && a.glowT <= 0) { hitKart(state, a, 'glow'); continue; }
      const push = (2.0 - Math.abs(dd)) * 0.5 * Math.sign(dd || 1);
      a.d -= push; b.d += push;
      a.vd -= push * 2.2; b.vd += push * 2.2;
      const avg = (a.speed + b.speed) / 2;
      a.speed += (avg - a.speed) * 0.18;
      b.speed += (avg - b.speed) * 0.18;
      if (a.isPlayer || b.isPlayer) emit(state, 'bump', a.isPlayer ? a : b);
    }
  }
}

// Item boxes, boost pads, ink slicks and firefly seekers.
function stepPickupsAndHazards(state, dt) {
  const track = state.track;
  for (const box of state.boxes) {
    if (!box.active) {
      box.respawnT -= dt;
      if (box.respawnT <= 0) box.active = true;
      continue;
    }
    for (const kart of state.karts) {
      if (kart.item || kart.finished || kart.spinT > 0) continue;
      const lapBase = Math.floor(Math.max(0, kart.s) / track.length) * track.length;
      const boxS = lapBase + box.s;
      const ds = Math.min(Math.abs(kart.s - boxS), Math.abs(kart.s - (boxS + track.length)));
      if (ds < 2.4 && Math.abs(kart.d - box.d) < 1.7) {
        box.active = false;
        box.respawnT = 6;
        kart.item = rollItem(state, kart);
        kart.itemAge = 0;
        kart.itemDelay = 1 + state.rng() * 3;
        emit(state, 'pickup', kart, { item: kart.item });
        break;
      }
    }
  }
  for (const kart of state.karts) {
    if (kart.finished || kart.spinT > 0) continue;
    for (const pad of track.boostPads) {
      const lapBase = Math.floor(Math.max(0, kart.s) / track.length) * track.length;
      if (Math.abs(kart.s - (lapBase + pad.s)) < 3.2 &&
          Math.abs(kart.d - pad.d) < 1.9 && kart.boostT < 0.4) {
        kart.boostT = 1.25;
        kart.boostTop = TUNING.boostTop;
        emit(state, 'pad', kart);
      }
    }
  }
  for (let i = state.slicks.length - 1; i >= 0; i--) {
    const slick = state.slicks[i];
    slick.age += dt;
    slick.life -= dt;
    if (slick.life <= 0) { state.slicks.splice(i, 1); continue; }
    for (const kart of state.karts) {
      if (kart.id === slick.ownerId && slick.age < 1.2) continue;
      if (Math.abs(kart.s - slick.s) < 2.1 && Math.abs(kart.d - slick.d) < 1.6) {
        // Consumed exactly once, whether it spins, is shielded or glowed past.
        state.slicks.splice(i, 1);
        hitKart(state, kart, 'slick');
        break;
      }
    }
  }
  for (let i = state.seekers.length - 1; i >= 0; i--) {
    const seeker = state.seekers[i];
    seeker.life -= dt;
    const target = state.karts[seeker.targetId];
    if (seeker.life <= 0 || (target && target.finished)) {
      state.seekers.splice(i, 1);
      continue;
    }
    if (target) {
      seeker.d += clamp(target.d - seeker.d, -14 * dt, 14 * dt);
      if (seeker.s >= target.s - 1.6 && Math.abs(seeker.d - target.d) < 2.4) {
        state.seekers.splice(i, 1);
        hitKart(state, target, 'seeker');
        continue;
      }
      if (seeker.s > target.s + 14) { state.seekers.splice(i, 1); continue; }
    }
    seeker.s += seeker.speed * dt;
  }
}

// Advance the whole race. playerInput is ignored when autopilot is on.
// Events accumulate in state.events for audio/particles; caller drains them.
export function stepRace(state, playerInput, dt) {
  state.time += dt;
  state.bannerT = Math.max(0, state.bannerT - dt);
  if (state.phase === 'countdown') {
    const before = Math.ceil(state.countdownT);
    state.countdownT -= dt;
    const after = Math.ceil(state.countdownT);
    if (after !== before && after >= 0) emit(state, 'countBeep', null, { n: after });
    if (state.countdownT <= 0) {
      state.phase = 'racing';
      state.banner = 'GO!';
      state.bannerT = 1.1;
      emit(state, 'go', null);
      for (const k of state.karts) k.lapStart = 0;
    }
    return state;
  }
  if (state.phase !== 'racing') return state;
  state.raceTime += dt;

  for (const kart of state.karts) {
    const input = kart.isPlayer && !state.autopilot
      ? playerInput
      : aiInputFor(state, kart, dt);
    stepKart(state, kart, input, dt);
  }
  resolveContacts(state);
  stepPickupsAndHazards(state, dt);
  updatePlaces(state);

  // The race ends a few seconds after the player crosses the line; anyone
  // still out gets a projected finish time from their remaining distance.
  if (state.playerFinishedAt !== null &&
      state.raceTime - state.playerFinishedAt > 3.5) {
    finishRace(state);
  } else if (state.karts.every((k) => k.finished)) {
    finishRace(state);
  }
  return state;
}

export function finishRace(state) {
  if (state.phase === 'finished') return state;
  const total = state.track.laps * state.track.length;
  for (const kart of state.karts) {
    if (!kart.finished) {
      const remaining = Math.max(0, total - kart.s);
      kart.finishTime = state.raceTime + remaining / Math.max(12, kart.speed);
      kart.projected = true;
    }
  }
  state.phase = 'finished';
  updatePlaces(state);
  return state;
}

// Gap from a kart to the leader, in seconds (metres over current speed).
export function gapToLeader(state, kart) {
  const leader = state.standings[0];
  if (!leader || leader === kart) return 0;
  return Math.max(0, (leader.s - kart.s) / Math.max(14, kart.speed));
}

export function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !isFinite(seconds)) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}
