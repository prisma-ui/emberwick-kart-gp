// Track definitions and spline building for Emberwick Kart GP.
// A track is a closed loop of control points. We sample it with a Catmull-Rom
// spline into evenly spaced segments; every kart races in (s, d) coordinates,
// where s is distance along the centreline and d is lateral offset in metres.

export const TRACKS = [
  {
    id: 'lagoon',
    name: 'Lantern Lagoon',
    tagline: 'Sunset boardwalks, paper lanterns and a lagoon shortcut.',
    laps: 3,
    width: 15,
    points: [
      [0, 0], [90, -18], [170, 6], [225, 70], [205, 150], [130, 185],
      [70, 150], [78, 82], [28, 52], [-52, 66], [-118, 34], [-140, -46],
      [-92, -104], [-28, -86],
    ],
    palette: {
      skyTop: '#2b1b5e', skyMid: '#8e3a7d', skyLow: '#ff9a5c',
      sun: '#ffd98a', far: '#4a2a6e', near: '#2e5d50',
      groundA: '#2e7a5a', groundB: '#2b7456',
      roadA: '#5b4a68', roadB: '#544362', edgeA: '#ff5964', edgeB: '#fff3e2',
      line: '#ffe9b8', water: '#2e8fb8',
    },
    scenery: 'lantern',
    shortcut: { from: 0.40, to: 0.50, side: -1, label: 'LAGOON CUT' },
  },
  {
    id: 'frostpine',
    name: 'Frostpine Hollow',
    tagline: 'Aurora skies, pine switchbacks and icy boost pads.',
    laps: 3,
    width: 14,
    points: [
      [0, 0], [80, 26], [150, 8], [196, -58], [168, -140], [88, -168],
      [30, -118], [44, -44], [-24, -6], [-96, -28], [-152, 28], [-128, 112],
      [-52, 138], [-8, 74],
    ],
    palette: {
      skyTop: '#06182e', skyMid: '#0d3350', skyLow: '#1d6a72',
      sun: '#c8ffe8', far: '#123a4a', near: '#0f2c38',
      groundA: '#d9ecf1', groundB: '#d2e7ee',
      roadA: '#3d4a63', roadB: '#37445c', edgeA: '#37c8d9', edgeB: '#ffffff',
      line: '#bdf3ff', water: '#7fd4e8',
    },
    scenery: 'pine',
    shortcut: { from: 0.62, to: 0.71, side: 1, label: 'FROZEN CUT' },
  },
  {
    id: 'canyon',
    name: 'Ember Canyon',
    tagline: 'Red rock hairpins, hot springs and a risky rim run.',
    laps: 3,
    width: 16,
    points: [
      [0, 0], [105, 12], [188, 58], [198, 142], [128, 198], [52, 168],
      [66, 92], [6, 58], [-72, 84], [-148, 52], [-176, -34], [-116, -112],
      [-34, -96], [-16, -34],
    ],
    palette: {
      skyTop: '#3a1650', skyMid: '#93335f', skyLow: '#ff7e47',
      sun: '#ffe3a3', far: '#6e2b3f', near: '#8a3b2e',
      groundA: '#c67a49', groundB: '#c07344',
      roadA: '#6b4a52', roadB: '#63444d', edgeA: '#ffb347', edgeB: '#fff1dd',
      line: '#ffd9a0', water: '#ff9a5c',
    },
    scenery: 'cactus',
    shortcut: { from: 0.24, to: 0.33, side: 1, label: 'RIM CUT' },
  },
];

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

// Build sampled segments: {x, y, tx, ty, curve, s} with s = arc length at segment start.
export function buildTrack(def, samplesPerSpan = 46) {
  const pts = def.points, n = pts.length, raw = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    for (let j = 0; j < samplesPerSpan; j++) raw.push(catmull(p0, p1, p2, p3, j / samplesPerSpan));
  }
  const segs = [];
  let length = 0;
  for (let i = 0; i < raw.length; i++) {
    const a = raw[i], b = raw[(i + 1) % raw.length];
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 0.001;
    segs.push({ x: a[0], y: a[1], tx: dx / len, ty: dy / len, len, s: length, curve: 0 });
    length += len;
  }
  for (let i = 0; i < segs.length; i++) {
    const prev = segs[(i - 3 + segs.length) % segs.length];
    const next = segs[(i + 3) % segs.length];
    const cross = prev.tx * next.ty - prev.ty * next.tx;
    const dot = prev.tx * next.tx + prev.ty * next.ty;
    segs[i].curve = Math.atan2(cross, dot);
  }
  // Smooth curvature so steering forces feel like a road, not a polygon.
  for (let pass = 0; pass < 3; pass++) {
    const src = segs.map((g) => g.curve);
    for (let i = 0; i < segs.length; i++) {
      const a = src[(i - 4 + segs.length) % segs.length];
      const b = src[(i + 4) % segs.length];
      segs[i].curve = (a + src[i] * 2 + b) / 4;
    }
  }
  return { def, segs, length, width: def.width };
}

export function wrapS(track, s) {
  const L = track.length;
  return ((s % L) + L) % L;
}

// Segment + interpolated centre point at arc distance s.
export function pointAt(track, s) {
  const segs = track.segs, L = track.length;
  const w = wrapS(track, s);
  let lo = 0, hi = segs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (segs[mid].s <= w) lo = mid; else hi = mid - 1;
  }
  const g = segs[lo], next = segs[(lo + 1) % segs.length];
  const f = Math.min(1, Math.max(0, (w - g.s) / g.len));
  return {
    x: g.x + (next.x - g.x) * f,
    y: g.y + (next.y - g.y) * f,
    tx: g.tx + (next.tx - g.tx) * f,
    ty: g.ty + (next.ty - g.ty) * f,
    curve: g.curve + (next.curve - g.curve) * f,
    index: lo,
  };
}

// Signed shortest distance from a to b along the loop (positive = b ahead).
export function sDelta(track, a, b) {
  let d = wrapS(track, b) - wrapS(track, a);
  if (d > track.length / 2) d -= track.length;
  if (d < -track.length / 2) d += track.length;
  return d;
}

// Item-box rows and boost pads are placed by lap fraction so every track
// gets the same readable rhythm: boxes before corners, pads on exits.
export function itemBoxRows(track) {
  return [0.10, 0.31, 0.52, 0.74, 0.92].map((f) => f * track.length);
}
export function boostPads(track) {
  return [0.18, 0.44, 0.66, 0.86].map((f, i) => ({
    s: f * track.length, d: (i % 2 === 0 ? -1 : 1) * track.width * 0.22,
  }));
}
export function inShortcut(track, s, d) {
  const sc = track.def.shortcut;
  if (!sc) return false;
  const f = wrapS(track, s) / track.length;
  const half = track.width / 2;
  return f >= sc.from && f <= sc.to && Math.sign(d) === sc.side && Math.abs(d) > half + 0.5 && Math.abs(d) < half + 7;
}
