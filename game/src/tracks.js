// tracks.js — the three Emberwick circuits.
// Each circuit is a closed Catmull-Rom spline through hand-placed control
// points, resampled into even arc-length segments. Karts race in track
// coordinates: s = metres along the centreline, d = metres left of it.
// This module is pure data + geometry; it never touches the DOM.

export const ROAD_HALF_WIDTH = 7; // metres from centreline to road edge
export const WALL_D = 11.4; // hard lateral clamp (festival barriers)
export const SEG_LEN = 2; // metres per resampled segment

// Deterministic PRNG so scenery and shot scenes are stable per seed.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// One point on a closed Catmull-Rom spline segment p1->p2.
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  const blend = (a, b, c, d) =>
    0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 +
      (-a + 3 * b - 3 * c + d) * t3);
  return {
    x: blend(p0.x, p1.x, p2.x, p3.x),
    y: blend(p0.y, p1.y, p2.y, p3.y),
  };
}

// Sample the spline densely, then resample at even arc-length steps so that
// s maps to a segment index with one division.
function buildCentreline(control) {
  const dense = [];
  const n = control.length;
  for (let i = 0; i < n; i++) {
    const p0 = control[(i + n - 1) % n];
    const p1 = control[i];
    const p2 = control[(i + 1) % n];
    const p3 = control[(i + 2) % n];
    for (let j = 0; j < 60; j++) dense.push(catmullRom(p0, p1, p2, p3, j / 60));
  }
  const cum = [0];
  for (let i = 1; i <= dense.length; i++) {
    const a = dense[i - 1], b = dense[i % dense.length];
    cum.push(cum[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const length = cum[cum.length - 1];
  const count = Math.max(120, Math.round(length / SEG_LEN));
  const segLen = length / count;
  const points = [];
  let cursor = 0;
  for (let i = 0; i < count; i++) {
    const target = i * segLen;
    while (cursor < dense.length - 1 && cum[cursor + 1] < target) cursor++;
    const a = dense[cursor % dense.length];
    const b = dense[(cursor + 1) % dense.length];
    const span = Math.max(0.0001, cum[cursor + 1] - cum[cursor]);
    const f = Math.min(1, Math.max(0, (target - cum[cursor]) / span));
    points.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
  }
  return { points, length, segLen };
}

// Signed curvature (rad per metre) at every segment, smoothed over a window
// so corner-speed and racing-line maths do not jitter.
function computeCurvature(points, segLen) {
  const n = points.length;
  const angle = points.map((p, i) => {
    const q = points[(i + 1) % n];
    return Math.atan2(q.y - p.y, q.x - p.x);
  });
  const raw = angle.map((a, i) => {
    let d = angle[(i + 1) % n] - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d / segLen;
  });
  const smooth = new Array(n).fill(0);
  const R = 4;
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let k = -R; k <= R; k++) sum += raw[(i + k + n) % n];
    smooth[i] = sum / (2 * R + 1);
  }
  return { angle, curve: smooth };
}

// The racing line: hug the inside of the bend that is coming up. Looking
// ahead (rather than at the current segment) makes karts set up wide, clip
// the apex and run out wide again, like a real line.
function computeRacingLine(curve, segLen) {
  const n = curve.length;
  const look = Math.round(26 / segLen);
  const line = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    let ahead = 0;
    for (let k = 0; k < look; k++) ahead += curve[(i + k) % n] * (1 - k / look);
    ahead /= look * 0.5;
    line[i] = clamp(-ahead * 300, -4.6, 4.6);
  }
  // Second smoothing pass so the line itself is a gentle path.
  const out = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let k = -6; k <= 6; k++) sum += line[(i + k + n) % n];
    out[i] = sum / 13;
  }
  return out;
}

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// Assemble one finished circuit object from its definition.
function buildTrack(def) {
  const { points, length, segLen } = buildCentreline(def.control);
  const { angle, curve } = computeCurvature(points, segLen);
  const line = computeRacingLine(curve, segLen);
  const segments = points.map((p, i) => ({
    x: p.x, y: p.y, angle: angle[i], curve: curve[i], line: line[i],
    s: i * segLen,
  }));
  const track = {
    ...def,
    length,
    segLen,
    segments,
    // Item-box rows and boost pads are placed by lap fraction.
    boxRows: def.boxFractions.map((f) => f * length),
    boostPads: def.boostPads.map((p) => ({ s: p.f * length, d: p.d })),
    shortcut: {
      s0: def.shortcut.f0 * length,
      s1: def.shortcut.f1 * length,
      side: def.shortcut.side, // +1 = left strip, -1 = right strip
      name: def.shortcut.name,
    },
  };
  track.scenery = buildScenery(track);
  return track;
}

// Roadside dressing placed by arc distance: lantern posts everywhere (it is
// a lantern festival), plus each circuit's signature flora and rocks.
function buildScenery(track) {
  const rng = mulberry32(track.scenerySeed);
  const items = [];
  const kinds = track.sceneryKinds;
  for (let s = 10; s < track.length - 6; s += 11 + rng() * 9) {
    const side = rng() < 0.5 ? -1 : 1;
    items.push({
      s, d: side * (10.5 + rng() * 9),
      kind: kinds[Math.floor(rng() * kinds.length)],
      scale: 0.8 + rng() * 0.7,
      hue: rng(),
    });
    // A lantern post on the opposite verge every other step keeps the
    // festival string of lights continuous around the whole lap.
    if (rng() < 0.62) {
      items.push({
        s: s + 4 + rng() * 4, d: -side * (9.2 + rng() * 1.6),
        kind: 'lantern', scale: 0.9 + rng() * 0.35, hue: rng(),
      });
    }
  }
  return items;
}

// World position + heading for track coordinates (s, d).
export function pointAt(track, s, d = 0) {
  const L = track.length;
  const wrapped = ((s % L) + L) % L;
  const pos = wrapped / track.segLen;
  const i = Math.floor(pos) % track.segments.length;
  const j = (i + 1) % track.segments.length;
  const f = pos - Math.floor(pos);
  const a = track.segments[i], b = track.segments[j];
  const x = a.x + (b.x - a.x) * f;
  const y = a.y + (b.y - a.y) * f;
  const angle = a.angle + wrapAngle(b.angle - a.angle) * f;
  const nx = -Math.sin(angle), ny = Math.cos(angle); // left normal
  return {
    x: x + nx * d, y: y + ny * d, angle,
    curve: a.curve + (b.curve - a.curve) * f,
    line: a.line + (b.line - a.line) * f,
  };
}

// Curvature a little ahead of s — what a driver brakes for.
export function curveAhead(track, s, metres) {
  return pointAt(track, s + metres, 0).curve;
}

// Is (s, d) inside this circuit's signed shortcut strip right now?
export function inShortcut(track, s, d) {
  const sc = track.shortcut;
  const wrapped = ((s % track.length) + track.length) % track.length;
  const inRange = sc.s0 <= sc.s1
    ? wrapped >= sc.s0 && wrapped <= sc.s1
    : wrapped >= sc.s0 || wrapped <= sc.s1;
  const inStrip = sc.side > 0
    ? d > ROAD_HALF_WIDTH + 0.4 && d < WALL_D
    : d < -ROAD_HALF_WIDTH - 0.4 && d > -WALL_D;
  return inRange && inStrip;
}

const pt = (x, y) => ({ x, y });

// ---------------------------------------------------------------- circuits
export const TRACK_DEFS = [
  {
    id: 'lantern-lagoon',
    name: 'Lantern Lagoon',
    tagline: 'Sunset over the water, paper lanterns on every post.',
    laps: 3,
    scenerySeed: 1103,
    sceneryKinds: ['palm', 'palm', 'lantern', 'rock', 'umbrella'],
    boxFractions: [0.16, 0.42, 0.68, 0.9],
    boostPads: [{ f: 0.3, d: -2.5 }, { f: 0.58, d: 2.5 }, { f: 0.82, d: 0 }],
    shortcut: { f0: 0.5, f1: 0.585, side: 1, name: 'Boardwalk Cut' },
    control: [
      pt(0, -150), pt(95, -128), pt(150, -62), pt(138, 18), pt(88, 66),
      pt(96, 128), pt(30, 162), pt(-52, 140), pt(-118, 92), pt(-142, 8),
      pt(-112, -74), pt(-58, -132),
    ],
    theme: {
      sky: ['#2b1b4d', '#7a2d63', '#e2603f', '#ffb347'],
      sun: '#ffd98a', sunY: 0.3, ground: ['#1d5c57', '#123f42'],
      road: ['#4a4e69', '#3c405a'], rumble: ['#f4f1de', '#e07a5f'],
      ridgeFar: '#4a2c6d', ridgeNear: '#33204f', water: true,
      accent: '#ffb347', fog: 'rgba(255,150,90,0.16)',
    },
  },
  {
    id: 'frostpine-hollow',
    name: 'Frostpine Hollow',
    tagline: 'Aurora skies, snow pines and ice-blue lanterns.',
    laps: 3,
    scenerySeed: 2207,
    sceneryKinds: ['pine', 'pine', 'pine', 'lantern', 'snowrock'],
    boxFractions: [0.14, 0.4, 0.64, 0.88],
    boostPads: [{ f: 0.26, d: 2.5 }, { f: 0.55, d: -2.5 }, { f: 0.78, d: 0 }],
    shortcut: { f0: 0.66, f1: 0.745, side: -1, name: 'Frozen Creek' },
    control: [
      pt(0, -142), pt(82, -138), pt(142, -84), pt(118, -6), pt(150, 62),
      pt(84, 124), pt(8, 100), pt(-44, 152), pt(-122, 118), pt(-104, 34),
      pt(-148, -38), pt(-88, -118),
    ],
    theme: {
      sky: ['#050b26', '#0d2150', '#1c4a6e', '#2e7d8c'],
      sun: '#e8f4ff', sunY: 0.16, ground: ['#dfeef7', '#b9d4e6'],
      road: ['#3d4a63', '#313d55'], rumble: ['#eaf6ff', '#3fa7c4'],
      ridgeFar: '#16324f', ridgeNear: '#0e2438', aurora: true,
      accent: '#7fe7d2', fog: 'rgba(140,220,255,0.12)',
    },
  },
  {
    id: 'ember-canyon',
    name: 'Ember Canyon',
    tagline: 'Dusk dust, red rock arches and the fastest straight of the cup.',
    laps: 3,
    scenerySeed: 3313,
    sceneryKinds: ['cactus', 'cactus', 'rock', 'lantern', 'arch'],
    boxFractions: [0.15, 0.38, 0.62, 0.86],
    boostPads: [{ f: 0.24, d: 0 }, { f: 0.5, d: -3 }, { f: 0.74, d: 3 }],
    shortcut: { f0: 0.34, f1: 0.43, side: 1, name: 'Dry Wash' },
    control: [
      pt(0, -158), pt(104, -120), pt(128, -38), pt(76, 22), pt(122, 92),
      pt(52, 156), pt(-38, 128), pt(-66, 62), pt(-140, 66), pt(-128, -28),
      pt(-152, -96), pt(-66, -140),
    ],
    theme: {
      sky: ['#2a1030', '#6e2140', '#c1442e', '#f28c4b'],
      sun: '#ffcf87', sunY: 0.34, ground: ['#b96a44', '#8f4c30'],
      road: ['#5a4638', '#4c3a2e'], rumble: ['#f7e3c3', '#b3402a'],
      ridgeFar: '#7a3040', ridgeNear: '#57222e', mesas: true,
      accent: '#ffcf87', fog: 'rgba(255,140,80,0.15)',
    },
  },
];

let cachedTracks = null;
export function getTracks() {
  if (!cachedTracks) cachedTracks = TRACK_DEFS.map(buildTrack);
  return cachedTracks;
}
export function getTrack(index) { return getTracks()[index % TRACK_DEFS.length]; }
