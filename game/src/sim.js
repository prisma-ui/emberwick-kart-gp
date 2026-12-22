// Race simulation for Emberwick Kart GP. Pure logic, no DOM: the browser
// renders it, and Node runs the same code for autopilot balance tests.
// Karts live in (s, d) track coordinates; see tracks.js.

import { buildTrack, pointAt, wrapS, sDelta, itemBoxRows, boostPads, inShortcut } from './tracks.js';

export const RACERS = [
  { name: 'You', color: '#ff5964', accent: '#ffe74c', skill: 1.0 },
  { name: 'Pippa', color: '#35a7ff', accent: '#ffffff', skill: 0.985 },
  { name: 'Bram', color: '#ffb347', accent: '#5b2a86', skill: 0.975 },
  { name: 'Noor', color: '#2ee6a8', accent: '#073b4c', skill: 0.968 },
  { name: 'Vex', color: '#9b5de5', accent: '#f1fa8c', skill: 0.962 },
  { name: 'Momo', color: '#ff8fab', accent: '#590d22', skill: 0.955 },
  { name: 'Tarn', color: '#8ac926', accent: '#1b4332', skill: 0.948 },
  { name: 'Sable', color: '#f4f1de', accent: '#e07a5f', skill: 0.94 },
];

export const ITEMS = {
  comet: { label: 'Comet Boost', glyph: '»', blurb: 'A burst of starlight speed.' },
  bubble: { label: 'Bubble Shield', glyph: '○', blurb: 'Blocks one hit, then pops.' },
  slick: { label: 'Ink Slick', glyph: '●', blurb: 'Dropped behind you. Spin city.' },
  seeker: { label: 'Firefly Seeker', glyph: '✦', blurb: 'Homes on the kart ahead.' },
  lantern: { label: 'Lantern Glow', glyph: '☀', blurb: 'Fast, glowing, untouchable.' },
};

// Comeback-weighted item table: leaders get defence, trailers get rockets.
function rollItem(rand, place, field) {
  const t = field <= 1 ? 0 : (place - 1) / (field - 1); // 0 leader, 1 last
  const table = [
    ['comet', 0.30 + 0.25 * t],
    ['bubble', 0.30 - 0.18 * t],
    ['slick', 0.24 - 0.14 * t],
    ['seeker', 0.10 + 0.22 * t],
    ['lantern', 0.01 + 0.14 * t * t],
  ];
  let sum = 0;
  for (const [, w] of table) sum += w;
  let r = rand() * sum;
  for (const [id, w] of table) { r -= w; if (r <= 0) return id; }
  return 'comet';
}

export function mulberry(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TOP_SPEED = 46;        // m/s, about 165 km/h on the HUD
const BOOST_SPEED = 60;
const ACCEL = 21;
const BRAKE = 34;

export function createRace(trackDef, seed = 1, laps = trackDef.laps) {
  const track = buildTrack(trackDef);
  const rand = mulberry(seed * 7919 + 13);
  const karts = RACERS.map((r, i) => {
    const row = Math.floor(i / 2), col = i % 2;
    return {
      id: i, name: r.name, color: r.color, accent: r.accent, skill: r.skill,
      isPlayer: i === 0,
      s: -14 - row * 9, d: (col === 0 ? -1 : 1) * track.width * 0.24,
      speed: 0, steerVis: 0, yaw: 0, total: -14 - row * 9,
      lap: 1, place: i + 1, finished: false, finishTime: 0,
      item: null, shield: 0, boost: 0, glow: 0, spin: 0, drift: 0, driftCharge: 0,
      offroad: false, shortcutting: false, aiPhase: rand() * Math.PI * 2,
      aiItemTimer: 2 + rand() * 4, wrongWay: 0, bestLap: 0, lapStart: 0,
    };
  });
  // Player starts mid-grid so the opening lap is a fight, not a parade.
  const player = karts[0];
  const swap = karts[5];
  [player.s, swap.s] = [swap.s, player.s];
  [player.d, swap.d] = [swap.d, player.d];
  [player.total, swap.total] = [swap.total, player.total];

  const race = {
    track, laps, karts, rand, time: 0, phase: 'countdown', count: 3.999,
    hazards: [], seekers: [], events: [],
    boxes: itemBoxRows(track).flatMap((s) =>
      [-0.3, 0, 0.3].map((f) => ({ s, d: f * track.width, taken: 0 }))),
    pads: boostPads(track),
    playerInput: { steer: 0, throttle: 0, brake: 0, drift: false, useItem: false },
    standings: [],
  };
  updatePlaces(race);
  return race;
}

function emit(race, type, kart, extra = {}) {
  race.events.push({ type, kartId: kart ? kart.id : -1, at: race.time, ...extra });
}

export function useItem(race, kart) {
  if (!kart.item || kart.spin > 0 || kart.finished) return;
  const item = kart.item;
  kart.item = null;
  if (item === 'comet') { kart.boost = Math.max(kart.boost, 1.6); emit(race, 'boost', kart); }
  if (item === 'bubble') { kart.shield = 9; emit(race, 'shield', kart); }
  if (item === 'lantern') { kart.glow = 5.5; kart.boost = Math.max(kart.boost, 5.5); emit(race, 'glow', kart); }
  if (item === 'slick') {
    race.hazards.push({ s: wrapS(race.track, kart.s - 4), d: kart.d, owner: kart.id, age: 0 });
    emit(race, 'slick', kart);
  }
  if (item === 'seeker') {
    race.seekers.push({ s: kart.s + 3, d: kart.d, owner: kart.id, speed: kart.speed + 16, life: 9 });
    emit(race, 'seeker', kart);
  }
}

function hitKart(race, kart, cause) {
  if (kart.finished || kart.spin > 0) return;
  if (kart.glow > 0) { emit(race, 'shrugged', kart, { cause }); return; }
  if (kart.shield > 0) {
    kart.shield = 0;
    emit(race, 'shieldPop', kart, { cause });
    return;
  }
  kart.spin = 1.25; // exactly one full spin, every time
  kart.boost = 0; kart.drift = 0; kart.driftCharge = 0;
  emit(race, 'spin', kart, { cause });
}

// AI driver: aims at a racing line that opens corners, brakes for curvature,
// dodges ink, and spends items on a personality timer.
export function aiControl(race, kart, dt) {
  const track = race.track;
  const ahead = pointAt(track, kart.s + 26 + kart.speed * 0.55);
  const here = pointAt(track, kart.s + 6);
  const curve = ahead.curve * 0.7 + here.curve * 0.3;
  let targetD = Math.max(-1, Math.min(1, curve * 6.5)) * track.width * 0.34;
  targetD += Math.sin(race.time * 0.35 + kart.aiPhase) * 1.1;

  for (const hz of race.hazards) {
    const gap = sDelta(track, kart.s, hz.s);
    if (gap > 0 && gap < 30 && Math.abs(hz.d - kart.d) < 3.4) {
      targetD = hz.d + (kart.d >= hz.d ? 4.6 : -4.6);
    }
  }
  for (const other of race.karts) {
    if (other === kart) continue;
    const gap = other.total - kart.total;
    if (gap > 0 && gap < 9 && Math.abs(other.d - kart.d) < 2.6) {
      targetD = other.d + (kart.d >= other.d ? 3.6 : -3.6);
    }
  }
  const steer = Math.max(-1, Math.min(1, (targetD - kart.d) * 0.32));
  const cornerSpeed = TOP_SPEED * Math.max(0.52, 1 - Math.abs(curve) * 2.6);
  const wantDrift = Math.abs(curve) > 0.16 && kart.speed > 30 && Math.abs(steer) > 0.45;

  kart.aiItemTimer -= dt;
  if (kart.item && kart.aiItemTimer <= 0) {
    useItem(race, kart);
    kart.aiItemTimer = 3 + race.rand() * 5;
  }
  return {
    steer,
    throttle: kart.speed < cornerSpeed * kart.skill + 6 ? 1 : 0.25,
    brake: kart.speed > cornerSpeed * kart.skill + 9 ? 1 : 0,
    drift: wantDrift,
    useItem: false,
  };
}

// The autopilot is just the AI driving the player's kart with perfect lines;
// balance tests use it to prove a good driver can win and items matter.
export function autopilotControl(race, kart, dt) {
  const c = aiControl(race, kart, dt);
  if (kart.item && race.time > 4) useItem(race, kart);
  return c;
}

function stepKart(race, kart, input, dt) {
  const track = race.track;
  const half = track.width / 2;
  const pt = pointAt(track, kart.s);
  kart.shortcutting = inShortcut(track, kart.s, kart.d);
  kart.offroad = Math.abs(kart.d) > half && !kart.shortcutting;

  if (kart.boost > 0) kart.boost -= dt;
  if (kart.shield > 0) kart.shield -= dt;
  if (kart.glow > 0) kart.glow -= dt;

  // Drift: hold drift while steering at speed to charge a mini-turbo.
  const drifting = input.drift && Math.abs(input.steer) > 0.25 && kart.speed > 24 && kart.spin <= 0;
  if (drifting) {
    if (kart.drift === 0) kart.drift = Math.sign(input.steer);
    kart.driftCharge = Math.min(2.2, kart.driftCharge + dt);
  } else if (kart.drift !== 0) {
    if (kart.driftCharge > 0.85) {
      kart.boost = Math.max(kart.boost, kart.driftCharge > 1.7 ? 1.5 : 0.8);
      emit(race, 'miniTurbo', kart, { tier: kart.driftCharge > 1.7 ? 2 : 1 });
    }
    kart.drift = 0; kart.driftCharge = 0;
  }

  let top = TOP_SPEED * (kart.isPlayer ? 1 : kart.skill);
  if (kart.boost > 0 || kart.glow > 0) top = BOOST_SPEED;
  if (kart.offroad) top = Math.min(top, 24);
  if (kart.shortcutting) top = Math.min(top, 38);

  if (kart.spin > 0) {
    kart.spin -= dt;
    kart.speed = Math.max(6, kart.speed - 30 * dt);
    kart.yaw += dt * (Math.PI * 2 / 1.25);
    if (kart.spin <= 0) kart.yaw = 0;
  } else {
    if (input.throttle > 0) kart.speed += ACCEL * input.throttle * dt * (1 - kart.speed / (top * 1.25));
    if (input.brake > 0) kart.speed -= BRAKE * input.brake * dt;
    if (input.throttle === 0 && input.brake === 0) kart.speed -= 7 * dt;
    if (kart.speed > top) kart.speed = Math.max(top, kart.speed - 26 * dt);
    kart.speed = Math.max(0, Math.min(BOOST_SPEED + 4, kart.speed));

    // Steering moves the kart across the road; corners throw it outward.
    const grip = kart.drift !== 0 ? 1.45 : 1;
    const latSpeed = input.steer * (7.5 + kart.speed * 0.16) * grip;
    const centrifugal = -pt.curve * kart.speed * kart.speed * 0.011;
    kart.d += (latSpeed + centrifugal) * dt;
    kart.steerVis += ((input.steer + (kart.drift * 0.55)) - kart.steerVis) * Math.min(1, dt * 9);
    kart.yaw = kart.steerVis * 0.42;
  }

  const wall = half + 8.5;
  if (Math.abs(kart.d) > wall) {
    kart.d = Math.sign(kart.d) * wall;
    kart.speed *= 0.985;
    if (kart.isPlayer) emit(race, 'wall', kart);
  }

  const progressRate = kart.shortcutting ? 1.22 : 1;
  const ds = kart.speed * dt * progressRate;
  kart.s += ds;
  kart.total += ds;

  // Lap counting on total distance keeps it honest through shortcuts.
  const lapNow = Math.floor(kart.total / track.length) + 1;
  if (lapNow > kart.lap && !kart.finished) {
    const lapTime = race.time - kart.lapStart;
    if (kart.lap >= 1 && lapTime > 5 && (kart.bestLap === 0 || lapTime < kart.bestLap)) kart.bestLap = lapTime;
    kart.lapStart = race.time;
    kart.lap = lapNow;
    if (kart.lap > race.laps) {
      kart.finished = true;
      kart.finishTime = race.time;
      emit(race, 'finish', kart);
    } else {
      emit(race, 'lap', kart, { lap: kart.lap });
    }
  }
}

function interact(race, dt) {
  const track = race.track;
  for (const box of race.boxes) {
    if (box.taken > 0) { box.taken -= dt; continue; }
    for (const kart of race.karts) {
      if (kart.item || kart.finished) continue;
      if (Math.abs(sDelta(track, kart.s, box.s)) < 2.4 && Math.abs(kart.d - box.d) < 2.3) {
        kart.item = rollItem(race.rand, kart.place, race.karts.length);
        box.taken = 6;
        emit(race, 'pickup', kart, { item: kart.item });
        break;
      }
    }
  }
  for (const pad of race.pads) {
    for (const kart of race.karts) {
      if (Math.abs(sDelta(track, kart.s, pad.s)) < 2.6 && Math.abs(kart.d - pad.d) < 2.6 && kart.boost <= 0.2) {
        kart.boost = Math.max(kart.boost, 1.1);
        emit(race, 'pad', kart);
      }
    }
  }
  for (const hz of race.hazards) {
    hz.age += dt;
    for (const kart of race.karts) {
      if (kart.id === hz.owner && hz.age < 2.5) continue;
      if (Math.abs(sDelta(track, kart.s, hz.s)) < 2.2 && Math.abs(kart.d - hz.d) < 2.2) {
        hitKart(race, kart, 'slick');
        hz.age = 999;
      }
    }
  }
  race.hazards = race.hazards.filter((h) => h.age < 26);

  for (const sk of race.seekers) {
    sk.life -= dt;
    let target = null, best = 1e9;
    for (const kart of race.karts) {
      if (kart.id === sk.owner || kart.finished) continue;
      const gap = kart.total - (race.karts[sk.owner].total + (sk.s - race.karts[sk.owner].s));
      if (gap > -4 && gap < best) { best = gap; target = kart; }
    }
    sk.speed = Math.min(66, sk.speed + 22 * dt);
    sk.s += sk.speed * dt;
    if (target) sk.d += Math.max(-9 * dt, Math.min(9 * dt, (target.d - sk.d) * 3.2 * dt));
    for (const kart of race.karts) {
      if (kart.id === sk.owner || kart.finished) continue;
      if (Math.abs(sDelta(track, kart.s, sk.s)) < 2.6 && Math.abs(kart.d - sk.d) < 2.6) {
        hitKart(race, kart, 'seeker');
        sk.life = 0;
      }
    }
  }
  race.seekers = race.seekers.filter((s) => s.life > 0);

  // Kart-to-kart contact: shove sideways, trade a little speed, glow karts bowl through.
  for (let i = 0; i < race.karts.length; i++) {
    for (let j = i + 1; j < race.karts.length; j++) {
      const a = race.karts[i], b = race.karts[j];
      if (Math.abs(a.total - b.total) < 3.4 && Math.abs(a.d - b.d) < 2.5) {
        const push = (a.d <= b.d ? -1 : 1) * 3.2 * dt;
        a.d += push; b.d -= push;
        if (a.glow > 0 && b.glow <= 0) hitKart(race, b, 'glow');
        else if (b.glow > 0 && a.glow <= 0) hitKart(race, a, 'glow');
        else {
          const avg = (a.speed + b.speed) / 2;
          a.speed += (avg - a.speed) * 0.25;
          b.speed += (avg - b.speed) * 0.25;
        }
        if (a.isPlayer || b.isPlayer) emit(race, 'bump', a.isPlayer ? a : b);
      }
    }
  }
}

function updatePlaces(race) {
  const sorted = [...race.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.total - a.total;
  });
  sorted.forEach((kart, i) => { kart.place = i + 1; });
  race.standings = sorted;
}

export function stepRace(race, dt, playerControl) {
  race.events = [];
  if (race.phase === 'countdown') {
    race.count -= dt;
    if (race.count <= 0) {
      race.phase = 'racing';
      race.time = 0;
      for (const kart of race.karts) kart.lapStart = 0;
      emit(race, 'go', null);
    }
    return race;
  }
  if (race.phase !== 'racing') return race;
  race.time += dt;

  for (const kart of race.karts) {
    let input;
    if (kart.finished) input = { steer: 0, throttle: 0.4, brake: 0, drift: false };
    else if (kart.isPlayer) input = playerControl || race.playerInput;
    else input = aiControl(race, kart, dt);
    if (kart.isPlayer && input.useItem) useItem(race, kart);
    stepKart(race, kart, input, dt);
  }
  interact(race, dt);
  updatePlaces(race);

  const player = race.karts[0];
  if (player.finished || race.karts.every((k) => k.finished)) race.phase = 'finished';
  return race;
}

export function formatTime(sec) {
  if (!sec || sec <= 0) return '--:--.-';
  const m = Math.floor(sec / 60), s = sec - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}
