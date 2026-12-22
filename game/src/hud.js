// hud.js — every 2D overlay: race HUD, title screen, countdown lights and
// the cup results podium. Kept apart from render.js so the world renderer
// stays about projection and the HUD stays about information design.

import { VIEW_W, VIEW_H } from './render.js';
import { ITEMS, CUP_POINTS, gapToLeader, formatTime } from './sim.js';
import { clamp } from './tracks.js';

const FONT = 'system-ui, "Segoe UI", Roboto, sans-serif';
const PANEL = 'rgba(18,16,38,0.84)';
const INK = '#ffffff';
const GOLD = '#ffd166';

function panel(ctx, x, y, w, h, radius = 14) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,209,102,0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function text(ctx, str, x, y, size, color = INK, align = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

const ORDINALS = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];

// ------------------------------------------------------------ item icons
export function drawItemIcon(ctx, item, cx, cy, size, time = 0) {
  ctx.save();
  ctx.translate(cx, cy);
  const u = size / 2;
  if (item === 'boost') {
    // Comet: bright head, streaming tail.
    ctx.beginPath();
    ctx.moveTo(-u * 0.15, -u * 0.28);
    ctx.quadraticCurveTo(-u * 1.05, u * 0.55, -u * 0.95, u * 0.95);
    ctx.quadraticCurveTo(-u * 0.35, u * 0.62, u * 0.28, u * 0.3);
    ctx.closePath();
    ctx.fillStyle = '#4cc9f0';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(u * 0.28, -u * 0.28, u * 0.52, 0, Math.PI * 2);
    const g = ctx.createRadialGradient(u * 0.28, -u * 0.28, 1, u * 0.28, -u * 0.28, u * 0.55);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.6, '#ffd166');
    g.addColorStop(1, '#ff8c42');
    ctx.fillStyle = g;
    ctx.fill();
  } else if (item === 'shield') {
    ctx.beginPath();
    ctx.arc(0, 0, u * 0.82, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(120,220,255,0.28)';
    ctx.fill();
    ctx.strokeStyle = '#a0ebff';
    ctx.lineWidth = size * 0.07;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(-u * 0.34, -u * 0.4, u * 0.3, u * 0.17, -0.7, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fill();
    ctx.beginPath(); // little kart silhouette inside the bubble
    ctx.roundRect(-u * 0.42, u * 0.05, u * 0.84, u * 0.4, u * 0.14);
    ctx.fillStyle = '#ffd166';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, -u * 0.12, u * 0.24, 0, Math.PI * 2);
    ctx.fillStyle = '#232946';
    ctx.fill();
  } else if (item === 'slick') {
    ctx.beginPath(); // ink drop over a puddle
    ctx.moveTo(0, -u * 0.95);
    ctx.quadraticCurveTo(u * 0.62, -u * 0.05, u * 0.5, u * 0.34);
    ctx.quadraticCurveTo(u * 0.4, u * 0.78, 0, u * 0.78);
    ctx.quadraticCurveTo(-u * 0.4, u * 0.78, -u * 0.5, u * 0.34);
    ctx.quadraticCurveTo(-u * 0.62, -u * 0.05, 0, -u * 0.95);
    ctx.fillStyle = '#2b2350';
    ctx.fill();
    ctx.strokeStyle = '#9b8cff';
    ctx.lineWidth = size * 0.045;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(-u * 0.18, u * 0.18, u * 0.14, u * 0.3, 0.35, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(200,190,255,0.75)';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, u * 0.88, u * 0.85, u * 0.16, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(43,35,80,0.85)';
    ctx.fill();
  } else if (item === 'seeker') {
    ctx.beginPath();
    ctx.arc(0, u * 0.1, u * 0.5, 0, Math.PI * 2);
    const g = ctx.createRadialGradient(0, u * 0.1, 1, 0, u * 0.1, u * 0.85);
    g.addColorStop(0, '#f4ffb0');
    g.addColorStop(0.55, '#b8f26d');
    g.addColorStop(1, 'rgba(120,255,140,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-u, -u, size, size);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * u * 0.55, -u * 0.32, u * 0.48, u * 0.2,
        side * (0.75 + Math.sin(time * 18) * 0.25), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(-u * 0.16, u * 0.02, u * 0.09, 0, Math.PI * 2);
    ctx.arc(u * 0.16, u * 0.02, u * 0.09, 0, Math.PI * 2);
    ctx.fillStyle = '#2d4a12';
    ctx.fill();
  } else if (item === 'glow') {
    // Paper lantern, lit from inside.
    const g = ctx.createRadialGradient(0, 0, 1, 0, 0, u);
    g.addColorStop(0, 'rgba(255,220,140,0.95)');
    g.addColorStop(1, 'rgba(255,160,60,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-u, -u, size, size);
    ctx.beginPath();
    ctx.ellipse(0, 0, u * 0.58, u * 0.76, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#ffb347';
    ctx.fill();
    ctx.strokeStyle = 'rgba(140,60,20,0.7)';
    ctx.lineWidth = size * 0.04;
    for (const f of [-0.6, 0, 0.6]) {
      ctx.beginPath();
      ctx.ellipse(0, 0, u * 0.58 * Math.abs(f || 0.14), u * 0.76, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#7a2d1a';
    ctx.fillRect(-u * 0.28, -u * 0.92, u * 0.56, u * 0.18);
    ctx.fillRect(-u * 0.28, u * 0.74, u * 0.56, u * 0.18);
    ctx.strokeStyle = '#ffd166';
    ctx.beginPath();
    ctx.moveTo(0, u * 0.92); ctx.lineTo(0, u * 1.05);
    ctx.stroke();
  }
  ctx.restore();
}

// ---------------------------------------------------------------- race HUD
export function drawHud(ctx, state, player, time, opts = {}) {
  drawLapPanel(ctx, state, player);
  if (!opts.hidePosition) drawPosition(ctx, state, player);
  drawStandings(ctx, state, player);
  drawMinimap(ctx, state, player);
  drawSpeedometer(ctx, player);
  drawItemSlot(ctx, player, time);
  drawDriftMeter(ctx, player);
  if (state.bannerT > 0 && state.banner) drawBanner(ctx, state.banner, state.bannerT);
  if (player.offroad && !player.shortcut && state.phase === 'racing') {
    text(ctx, 'OFFROAD — slow!', VIEW_W / 2, VIEW_H - 128, 21, '#ffb3a0', 'center', 800);
  }
  if (player.shortcut && state.phase === 'racing') {
    text(ctx, `${state.track.shortcut.name} — shortcut!`, VIEW_W / 2, VIEW_H - 128,
      21, GOLD, 'center', 800);
  }
  if (opts.muted) text(ctx, 'MUTED (M)', VIEW_W - 24, VIEW_H - 22, 14, '#cfd6ff', 'right', 600);
}

function drawLapPanel(ctx, state, player) {
  panel(ctx, 18, 16, 238, 96);
  const lap = clamp(player.lap, 1, state.track.laps);
  text(ctx, `LAP ${lap}/${state.track.laps}`, 36, 42, 30, GOLD, 'left', 900);
  text(ctx, `TIME  ${formatTime(state.raceTime)}`, 36, 72, 19, INK, 'left', 700);
  text(ctx, `BEST  ${formatTime(player.bestLap)}`, 36, 94, 16, '#cfd6ff', 'left', 600);
  text(ctx, state.track.name, 36, 128, 15, 'rgba(255,255,255,0.75)', 'left', 600);
}

function drawPosition(ctx, state, player) {
  const cx = VIEW_W / 2;
  panel(ctx, cx - 108, 14, 216, 84, 18);
  text(ctx, ORDINALS[player.place - 1] || `${player.place}th`, cx, 48, 52, GOLD, 'center', 900);
  const gap = gapToLeader(state, player);
  const label = player.place === 1 ? 'IN THE LEAD' : `+${gap.toFixed(1)}s TO LEADER`;
  text(ctx, label, cx, 84, 15, '#cfd6ff', 'center', 700);
}

function drawStandings(ctx, state, player) {
  const x = VIEW_W - 196, y = 196, w = 178, rowH = 27;
  panel(ctx, x, y, w, rowH * 8 + 14);
  state.standings.forEach((kart, i) => {
    const ry = y + 20 + i * rowH;
    if (kart === player) {
      ctx.beginPath();
      ctx.roundRect(x + 6, ry - 12, w - 12, 24, 8);
      ctx.fillStyle = 'rgba(255,209,102,0.28)';
      ctx.fill();
    }
    ctx.fillStyle = kart.color;
    ctx.beginPath();
    ctx.roundRect(x + 14, ry - 8, 16, 16, 4);
    ctx.fill();
    text(ctx, `${i + 1}`, x + 40, ry, 16, GOLD, 'left', 900);
    text(ctx, kart.name, x + 60, ry, 16, INK, 'left', kart === player ? 900 : 600);
    if (kart.finished) text(ctx, '🏁', x + w - 16, ry, 14, INK, 'right', 600);
    else if (kart.item) drawItemIcon(ctx, kart.item, x + w - 20, ry, 17);
  });
}

// Minimap: the circuit outline scaled from centreline bounds, kart dots on top.
function drawMinimap(ctx, state, player) {
  const track = state.track;
  const x = VIEW_W - 196, y = 16, w = 178, h = 166;
  panel(ctx, x, y, w, h);
  if (!track.mapBounds) {
    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    for (const seg of track.segments) {
      minX = Math.min(minX, seg.x); maxX = Math.max(maxX, seg.x);
      minY = Math.min(minY, seg.y); maxY = Math.max(maxY, seg.y);
    }
    track.mapBounds = { minX, maxX, minY, maxY };
  }
  const b = track.mapBounds;
  const scale = Math.min((w - 26) / (b.maxX - b.minX), (h - 26) / (b.maxY - b.minY));
  const ox = x + w / 2 - (b.minX + b.maxX) / 2 * scale;
  const oy = y + h / 2 + (b.minY + b.maxY) / 2 * scale;
  const px = (wx) => ox + wx * scale;
  const py = (wy) => oy - wy * scale;
  ctx.beginPath();
  track.segments.forEach((seg, i) => {
    if (i === 0) ctx.moveTo(px(seg.x), py(seg.y));
    else ctx.lineTo(px(seg.x), py(seg.y));
  });
  ctx.closePath();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.strokeStyle = '#3c405a';
  ctx.lineWidth = 2.6;
  ctx.stroke();
  // Start tick.
  const start = track.segments[0];
  ctx.fillStyle = GOLD;
  ctx.fillRect(px(start.x) - 3, py(start.y) - 3, 6, 6);
  for (const kart of state.karts) {
    const wrapped = ((kart.s % track.length) + track.length) % track.length;
    const seg = track.segments[Math.floor(wrapped / track.segLen) % track.segments.length];
    ctx.beginPath();
    ctx.arc(px(seg.x), py(seg.y), kart === player ? 6 : 4.4, 0, Math.PI * 2);
    ctx.fillStyle = kart.color;
    ctx.fill();
    ctx.strokeStyle = kart === player ? '#ffffff' : 'rgba(20,16,40,0.8)';
    ctx.lineWidth = kart === player ? 2.4 : 1.2;
    ctx.stroke();
  }
}

function drawSpeedometer(ctx, player) {
  const cx = 104, cy = VIEW_H - 92, r = 66;
  ctx.beginPath();
  ctx.arc(cx, cy, r + 12, 0, Math.PI * 2);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,209,102,0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  const kmh = Math.round(Math.abs(player.speed) * 3.6);
  const frac = clamp(kmh / 175, 0, 1);
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI * 0.78, Math.PI * 0.78 + Math.PI * 1.44);
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 11;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI * 0.78, Math.PI * 0.78 + Math.PI * 1.44 * frac);
  ctx.strokeStyle = player.boostT > 0 ? '#4cc9f0' : GOLD;
  ctx.stroke();
  text(ctx, String(kmh), cx, cy - 4, 42, INK, 'center', 900);
  text(ctx, 'km/h', cx, cy + 28, 15, '#cfd6ff', 'center', 700);
}

function drawItemSlot(ctx, player, time) {
  const x = VIEW_W - 168, y = VIEW_H - 168, size = 132;
  panel(ctx, x, y, size, size, 20);
  text(ctx, 'ITEM', x + size / 2, y + 20, 14, '#cfd6ff', 'center', 800);
  if (player.item) {
    const pulse = 1 + Math.sin(time * 5) * 0.05;
    drawItemIcon(ctx, player.item, x + size / 2, y + 68, 74 * pulse, time);
    text(ctx, ITEMS[player.item].name, x + size / 2, y + size - 16, 15, GOLD, 'center', 800);
  } else {
    text(ctx, '?', x + size / 2, y + 70, 52, 'rgba(255,255,255,0.28)', 'center', 900);
    text(ctx, 'grab a ? box', x + size / 2, y + size - 16, 13, '#cfd6ff', 'center', 600);
  }
  if (player.shieldT > 0) text(ctx, 'SHIELD UP', x + size / 2, y - 16, 15, '#a0ebff', 'center', 800);
  if (player.glowT > 0) text(ctx, 'LANTERN GLOW!', x + size / 2, y - 16, 15, GOLD, 'center', 800);
}

function drawDriftMeter(ctx, player) {
  const x = VIEW_W - 168, y = VIEW_H - 196, w = 132;
  if (!player.drifting && player.driftCharge <= 0) {
    panel(ctx, x - 14, y - 4, w + 28, 24, 12);
    text(ctx, 'SHIFT + steer = drift', x + w / 2, y + 8, 12.5, 'rgba(255,255,255,0.85)', 'center', 600);
    return;
  }
  panel(ctx, x, y - 6, w, 30, 10);
  const frac = clamp(player.driftCharge / 1.6, 0, 1);
  ctx.beginPath();
  ctx.roundRect(x + 8, y + 2, (w - 16) * frac, 13, 6);
  ctx.fillStyle = player.driftCharge >= 1.6 ? '#ff8c42'
    : player.driftCharge >= 0.7 ? '#4cc9f0' : '#8ac926';
  ctx.fill();
  text(ctx, player.driftCharge >= 1.6 ? 'MAX TURBO!' : 'DRIFT…',
    x + w / 2, y - 18, 14, GOLD, 'center', 800);
}

export function drawBanner(ctx, str, tLeft) {
  const scale = 1 + Math.max(0, tLeft - 2.1) * 0.8;
  ctx.save();
  ctx.translate(VIEW_W / 2, VIEW_H * 0.3);
  ctx.scale(scale, scale);
  ctx.font = `900 64px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 10;
  ctx.strokeStyle = 'rgba(24,16,48,0.85)';
  ctx.strokeText(str, 0, 0);
  ctx.fillStyle = GOLD;
  ctx.fillText(str, 0, 0);
  ctx.restore();
}

// Countdown: three red lamps, then green. Grid + gantry show behind.
export function drawCountdown(ctx, state) {
  const t = state.countdownT;
  const lit = t > 2.4 ? 1 : t > 1.2 ? 2 : 3;
  const cx = VIEW_W / 2, cy = 72;
  panel(ctx, cx - 240, 14, 480, 158, 22);
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(cx - 64 + i * 64, cy, 25, 0, Math.PI * 2);
    ctx.fillStyle = i < lit ? '#ff4757' : 'rgba(255,255,255,0.14)';
    ctx.fill();
    if (i < lit) {
      ctx.beginPath();
      ctx.arc(cx - 64 + i * 64, cy, 33, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,71,87,0.5)';
      ctx.lineWidth = 5;
      ctx.stroke();
    }
  }
  text(ctx, `${state.track.name} — ${state.track.laps} laps`, cx, cy + 52, 20, INK, 'center', 800);
  text(ctx, 'You start 5th — hold ↑ / W and go on green!', cx, cy + 78, 16, '#cfd6ff', 'center', 600);
}

// ------------------------------------------------------------- title screen
export function drawTitle(ctx, cup, time) {
  // Soft dark veil so the attract-mode race glows through behind the text.
  const veil = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  veil.addColorStop(0, 'rgba(14,10,36,0.42)');
  veil.addColorStop(0.55, 'rgba(14,10,36,0.18)');
  veil.addColorStop(1, 'rgba(14,10,36,0.55)');
  ctx.fillStyle = veil;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  const cx = VIEW_W / 2;
  // Hanging lanterns across the top.
  const lanternColors = ['#ffb347', '#ff7b6b', '#ffd166', '#06d6a0', '#4cc9f0'];
  for (let i = 0; i < 11; i++) {
    const x = 70 + i * ((VIEW_W - 140) / 10);
    const sway = Math.sin(time * 1.4 + i * 1.3) * 5;
    const y = 44 + Math.sin(i / 10 * Math.PI) * 26;
    ctx.strokeStyle = 'rgba(255,240,210,0.55)';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + sway, y - 20); ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(x + sway, y, 17, 21, 0, 0, Math.PI * 2);
    ctx.fillStyle = lanternColors[i % lanternColors.length];
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,50,20,0.6)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(x + sway, y, 6, 21, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  text(ctx, 'EMBERWICK', cx, 150, 92, GOLD, 'center', 900);
  ctx.font = `900 92px ${FONT}`;
  ctx.lineWidth = 3;
  text(ctx, 'KART GP', cx, 232, 92, INK, 'center', 900);
  text(ctx, 'Three lantern-lit circuits · eight karts · one very shiny cup',
    cx, 292, 21, '#ffe9c9', 'center', 600);

  // Cup card: the three circuits in order.
  const cardW = 760, cardX = cx - cardW / 2, cardY = 326;
  panel(ctx, cardX, cardY, cardW, 118, 18);
  const names = ['1 · Lantern Lagoon', '2 · Frostpine Hollow', '3 · Ember Canyon'];
  const subs = ['sunset · palms', 'aurora · snow pines', 'dusk · red rock'];
  names.forEach((name, i) => {
    const x = cardX + 44 + i * 252;
    text(ctx, name, x, cardY + 40, 21, GOLD, 'left', 800);
    text(ctx, subs[i], x, cardY + 68, 16, '#cfd6ff', 'left', 600);
    text(ctx, '3 laps · 8 karts', x, cardY + 92, 14, 'rgba(255,255,255,0.7)', 'left', 600);
  });

  // How to play, two columns.
  const helpY = 472;
  panel(ctx, cx - 430, helpY, 860, 132, 18);
  const lines = [
    ['↑ / W  accelerate      ↓ / S  brake', '← → / A D  steer (or hold mouse)'],
    ['SHIFT + steer  drift → mini-turbo', 'SPACE / click  use item'],
    ['? boxes hold comets, shields & seekers', 'P pause · M mute · R restart race'],
  ];
  lines.forEach((pair, i) => {
    text(ctx, pair[0], cx - 398, helpY + 34 + i * 36, 18, INK, 'left', 600);
    text(ctx, pair[1], cx + 24, helpY + 34 + i * 36, 18, INK, 'left', 600);
  });

  const pulse = 0.75 + Math.sin(time * 4) * 0.25;
  ctx.globalAlpha = pulse;
  text(ctx, '▶  CLICK OR PRESS ENTER TO RACE', cx, 656, 30, GOLD, 'center', 900);
  ctx.globalAlpha = 1;
  if (cup && cup.raceIndex > 0) {
    text(ctx, `Cup in progress — race ${cup.raceIndex + 1} of 3`,
      cx, 692, 16, '#cfd6ff', 'center', 600);
  }
}

// ------------------------------------------------------------ results screen
// cup: { points: Map/array by kart id, raceIndex, totalRaces }
// standings: this race's finishing order. champion set after race 3.
export function drawResults(ctx, state, cup, time) {
  ctx.fillStyle = 'rgba(12,9,32,0.62)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const cx = VIEW_W / 2;
  const isFinal = cup.raceIndex >= cup.totalRaces - 1;
  text(ctx, isFinal ? '🏆 EMBERWICK CUP — FINAL' : `${state.track.name} — RESULTS`,
    cx, 58, 44, GOLD, 'center', 900);

  drawPodium(ctx, state.standings.slice(0, 3), time);
  drawResultsTable(ctx, state, cup);

  if (isFinal) {
    const champion = [...state.karts].sort(
      (a, b) => (cup.points[b.id] || 0) - (cup.points[a.id] || 0))[0];
    text(ctx, champion.isPlayer
      ? '🎉 YOU WIN THE EMBERWICK CUP! 🎉'
      : `${champion.name} wins the Emberwick Cup`,
      cx, 640, 32, GOLD, 'center', 900);
    text(ctx, 'Press ENTER for a fresh cup', cx, 682, 18, '#cfd6ff', 'center', 600);
  } else {
    text(ctx, 'Press ENTER for the next race', cx, 656, 22, INK, 'center', 800);
    text(ctx, `Next: race ${cup.raceIndex + 2} of ${cup.totalRaces}`,
      cx, 686, 16, '#cfd6ff', 'center', 600);
  }
}

// Podium blocks with the top three karts' drivers standing on them,
// drawn as chunky festival mascots in each racer's colours.
function drawPodium(ctx, top3, time) {
  const baseY = 402;
  const blocks = [
    { kart: top3[1], x: VIEW_W / 2 - 252, h: 92, label: '2' },
    { kart: top3[0], x: VIEW_W / 2 - 84, h: 140, label: '1' },
    { kart: top3[2], x: VIEW_W / 2 + 84, h: 62, label: '3' },
  ];
  for (const block of blocks) {
    if (!block.kart) continue;
    const w = 168;
    ctx.beginPath();
    ctx.roundRect(block.x, baseY - block.h, w, block.h, 10);
    ctx.fillStyle = block.label === '1' ? '#8a6a1e' : '#3a3660';
    ctx.fill();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 2;
    ctx.stroke();
    text(ctx, block.label, block.x + w / 2, baseY - block.h / 2 + 4, 54,
      block.label === '1' ? '#ffe9a8' : '#cfd6ff', 'center', 900);
    drawPodiumDriver(ctx, block.kart, block.x + w / 2, baseY - block.h, time);
    text(ctx, block.kart.isPlayer ? 'YOU' : block.kart.name,
      block.x + w / 2, baseY + 24, 21, INK, 'center', 900);
    text(ctx, formatTime(block.kart.finishTime),
      block.x + w / 2, baseY + 48, 16, '#cfd6ff', 'center', 600);
  }
  // Confetti rain over the podium.
  const colors = ['#ef476f', '#ffd166', '#06d6a0', '#4cc9f0', '#f15bb5'];
  for (let i = 0; i < 70; i++) {
    const seed = i * 137.5;
    const x = (seed * 7.3) % VIEW_W;
    const y = ((seed + time * (46 + (i % 5) * 14)) % 430);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(time * 2 + i);
    ctx.fillStyle = colors[i % colors.length];
    ctx.fillRect(-5, -2.5, 10, 5);
    ctx.restore();
  }
}

function drawPodiumDriver(ctx, kart, cx, groundY, time) {
  const bounce = Math.abs(Math.sin(time * 3.2 + kart.id)) * 7;
  const y = groundY - bounce;
  // Trophy for the winner.
  if (kart.place === 1) {
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.moveTo(cx + 34, y - 118); ctx.lineTo(cx + 66, y - 118);
    ctx.quadraticCurveTo(cx + 64, y - 88, cx + 50, y - 86);
    ctx.quadraticCurveTo(cx + 36, y - 88, cx + 34, y - 118);
    ctx.fill();
    ctx.fillRect(cx + 46, y - 86, 8, 12);
    ctx.fillRect(cx + 38, y - 74, 24, 6);
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx + 30, y - 106, 9, Math.PI * 0.5, Math.PI * 1.5);
    ctx.arc(cx + 70, y - 106, 9, Math.PI * 1.5, Math.PI * 0.5);
    ctx.stroke();
  }
  // Legs, suit, arms up, helmet — a front-view celebration pose.
  ctx.strokeStyle = kart.accent;
  ctx.lineWidth = 13;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 8, y - 44); ctx.lineTo(cx - 15, y - 2);
  ctx.moveTo(cx + 8, y - 44); ctx.lineTo(cx + 15, y - 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.roundRect(cx - 24, y - 96, 48, 58, 14);
  ctx.fillStyle = kart.color;
  ctx.fill();
  ctx.fillStyle = kart.accent;
  ctx.fillRect(cx - 24, y - 70, 48, 10);
  ctx.strokeStyle = kart.color;
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.moveTo(cx - 22, y - 88); ctx.lineTo(cx - 46, y - 122);
  ctx.moveTo(cx + 22, y - 88);
  ctx.lineTo(cx + (kart.place === 1 ? 42 : 46), y - 122);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, y - 118, 23, 0, Math.PI * 2);
  ctx.fillStyle = kart.color;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx, y - 118, 9, 23, 0, 0, Math.PI * 2);
  ctx.fillStyle = kart.accent;
  ctx.fill();
  ctx.beginPath(); // visor
  ctx.ellipse(cx, y - 112, 17, 8, 0, 0, Math.PI);
  ctx.fillStyle = 'rgba(20,24,44,0.75)';
  ctx.fill();
}

function drawResultsTable(ctx, state, cup) {
  const x = VIEW_W / 2 - 330, y = 486, w = 660, rowH = 21;
  // Compact two-column table keeps all eight rows above the footer text.
  panel(ctx, x, y - 8, w, rowH * 4 + 26, 14);
  state.standings.forEach((kart, i) => {
    const col = i < 4 ? 0 : 1;
    const row = i % 4;
    const rx = x + 22 + col * (w / 2);
    const ry = y + 12 + row * rowH;
    ctx.fillStyle = kart.color;
    ctx.beginPath();
    ctx.roundRect(rx, ry - 8, 15, 15, 4);
    ctx.fill();
    text(ctx, `${i + 1}. ${kart.isPlayer ? 'YOU' : kart.name}`,
      rx + 24, ry, 16.5, kart.isPlayer ? GOLD : INK, 'left',
      kart.isPlayer ? 900 : 650);
    text(ctx, `+${CUP_POINTS[i]} pts · cup ${cup.points[kart.id] || 0}`,
      rx + w / 2 - 34, ry, 14.5, '#cfd6ff', 'right', 600);
  });
}

export function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(12,9,32,0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  text(ctx, 'PAUSED', VIEW_W / 2, VIEW_H / 2 - 30, 64, GOLD, 'center', 900);
  text(ctx, 'P resume · R restart race · M mute',
    VIEW_W / 2, VIEW_H / 2 + 28, 20, INK, 'center', 600);
}
