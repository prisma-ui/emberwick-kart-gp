// HUD, menus and results screens for Emberwick Kart GP, all canvas-drawn so
// screenshots show exactly what a player sees.

import { ITEMS, formatTime } from './sim.js';
import { pointAt } from './tracks.js';

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function panel(ctx, x, y, w, h, r = 16) {
  ctx.fillStyle = 'rgba(18,13,38,0.72)';
  rr(ctx, x, y, w, h, r); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 1.5; ctx.stroke();
}
const FONT = 'system-ui, "Segoe UI", sans-serif';

export function drawHud(ctx, W, H, race, cup) {
  const player = race.karts[0];
  const lap = Math.min(race.laps, Math.max(1, player.lap));

  // Lap + time, top left
  panel(ctx, 22, 20, 252, 96);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffe74c';
  ctx.font = `900 40px ${FONT}`;
  ctx.fillText(`LAP ${lap}/${race.laps}`, 40, 66);
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 21px ${FONT}`;
  ctx.fillText(`⏱ ${formatTime(race.time)}   best ${formatTime(player.bestLap)}`, 40, 98);
  if (lap === race.laps && race.phase === 'racing') {
    ctx.fillStyle = '#ff5964';
    ctx.font = `900 19px ${FONT}`;
    ctx.fillText('★ FINAL LAP ★', 150, 40);
  }

  // Position, top right, big and proud
  panel(ctx, W - 216, 20, 194, 112);
  ctx.textAlign = 'center';
  ctx.fillStyle = player.place === 1 ? '#ffe74c' : '#ffffff';
  ctx.font = `900 64px ${FONT}`;
  ctx.fillText(`${player.place}${ordinal(player.place)}`, W - 119, 88);
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.font = `700 17px ${FONT}`;
  const leader = race.standings ? race.standings[0] : null;
  const gap = leader && leader !== player
    ? `-${((leader.total - player.total) / Math.max(18, player.speed)).toFixed(1)}s to ${leader.name}`
    : 'in the lead!';
  ctx.fillText(gap, W - 119, 116);

  // Live standings tower, left edge
  if (race.standings) {
    panel(ctx, 22, 132, 172, 34 + race.standings.length * 30);
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = `800 15px ${FONT}`;
    ctx.fillText('STANDINGS', 38, 156);
    race.standings.forEach((kart, i) => {
      const y = 186 + i * 30;
      if (kart.isPlayer) {
        ctx.fillStyle = 'rgba(255,231,76,0.22)';
        rr(ctx, 30, y - 20, 156, 27, 8); ctx.fill();
      }
      ctx.fillStyle = kart.color;
      ctx.beginPath(); ctx.arc(48, y - 6, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = `${kart.isPlayer ? 900 : 700} 18px ${FONT}`;
      ctx.fillText(`${i + 1}. ${kart.name}`, 64, y);
      if (kart.finished) {
        ctx.fillStyle = '#2ee6a8'; ctx.font = `800 15px ${FONT}`;
        ctx.fillText('🏁', 158, y);
      }
    });
  }

  drawMinimap(ctx, W, H, race);
  drawItemSlot(ctx, W, H, race);
  drawSpeedo(ctx, W, H, race);

  if (cup) {
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = `800 17px ${FONT}`;
    ctx.fillText(`EMBERWICK CUP · RACE ${cup.raceIndex + 1}/3 · ${race.track.def.name}`, W / 2, 34);
  }
  if (player.offroad && race.phase === 'racing') {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffb347';
    ctx.font = `900 24px ${FONT}`;
    ctx.fillText('OFF ROAD — SLOW!', W / 2, H - 148);
  }
  if (player.shortcutting && race.phase === 'racing') {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#2ee6a8';
    ctx.font = `900 24px ${FONT}`;
    ctx.fillText('★ SHORTCUT! ★', W / 2, H - 148);
  }
}

function ordinal(n) {
  return ['th', 'st', 'nd', 'rd'][n] || 'th';
}

function drawMinimap(ctx, W, H, race) {
  const track = race.track;
  const size = 176, x0 = W - size - 26, y0 = H - size - 26;
  panel(ctx, x0 - 10, y0 - 10, size + 20, size + 20, 18);
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  for (const g of track.segs) {
    minX = Math.min(minX, g.x); maxX = Math.max(maxX, g.x);
    minY = Math.min(minY, g.y); maxY = Math.max(maxY, g.y);
  }
  const sc = Math.min(size / (maxX - minX), size / (maxY - minY)) * 0.94;
  const ox = x0 + (size - (maxX - minX) * sc) / 2, oy = y0 + (size - (maxY - minY) * sc) / 2;
  const px = (wx) => ox + (wx - minX) * sc;
  const py = (wy) => oy + (wy - minY) * sc;
  ctx.beginPath();
  track.segs.forEach((g, i) => {
    if (i % 6) return;
    if (i === 0) ctx.moveTo(px(g.x), py(g.y)); else ctx.lineTo(px(g.x), py(g.y));
  });
  ctx.closePath();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = 9; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.strokeStyle = '#e8e3ff'; ctx.lineWidth = 3.4; ctx.stroke();
  // Start tick
  const start = pointAt(track, 0);
  ctx.fillStyle = '#ffe74c';
  ctx.fillRect(px(start.x) - 4, py(start.y) - 4, 8, 8);
  for (const kart of race.karts) {
    const p = pointAt(track, kart.s);
    const wx = p.x + (-p.ty) * kart.d, wy = p.y + p.tx * kart.d;
    ctx.fillStyle = kart.color;
    ctx.strokeStyle = kart.isPlayer ? '#ffffff' : 'rgba(0,0,0,0.5)';
    ctx.lineWidth = kart.isPlayer ? 2.6 : 1.2;
    ctx.beginPath(); ctx.arc(px(wx), py(wy), kart.isPlayer ? 7 : 5, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }
}

function drawItemSlot(ctx, W, H, race) {
  const player = race.karts[0];
  const x = 30, y = H - 172, s = 118;
  panel(ctx, x, y, s, s, 20);
  ctx.textAlign = 'center';
  if (player.item) {
    const item = ITEMS[player.item];
    const grad = ctx.createLinearGradient(x, y, x + s, y + s);
    grad.addColorStop(0, '#ffe74c'); grad.addColorStop(1, '#ff5964');
    ctx.fillStyle = grad;
    rr(ctx, x + 10, y + 10, s - 20, s - 44, 14); ctx.fill();
    ctx.fillStyle = '#241b3a';
    ctx.font = `900 52px ${FONT}`;
    ctx.fillText(item.glyph, x + s / 2, y + 66);
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 16px ${FONT}`;
    ctx.fillText(item.label, x + s / 2, y + s - 12);
  } else if (player.shield > 0) {
    ctx.strokeStyle = '#8ce6ff'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(x + s / 2, y + 52, 34, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#bdf3ff'; ctx.font = `800 16px ${FONT}`;
    ctx.fillText('SHIELDED', x + s / 2, y + s - 12);
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.font = `900 44px ${FONT}`;
    ctx.fillText('?', x + s / 2, y + 68);
    ctx.font = `700 15px ${FONT}`;
    ctx.fillText('grab a ? box', x + s / 2, y + s - 12);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = `700 15px ${FONT}`;
  ctx.fillText('SPACE / CLICK = use item', x + s / 2, y + s + 22);
}

function drawSpeedo(ctx, W, H, race) {
  const player = race.karts[0];
  const kmh = Math.round(player.speed * 3.6);
  const x = W - 122, y = H - 238;
  panel(ctx, x - 96, y - 52, 192, 68, 18);
  ctx.textAlign = 'center';
  ctx.fillStyle = player.boost > 0 || player.glow > 0 ? '#37e0ff' : '#ffffff';
  ctx.font = `900 46px ${FONT}`;
  ctx.fillText(`${kmh}`, x - 34, y);
  ctx.font = `800 19px ${FONT}`;
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillText('km/h', x + 52, y);
  // Drift charge meter: blue, then orange, then release for mini-turbo.
  if (player.driftCharge > 0.05) {
    const f = Math.min(1, player.driftCharge / 1.7);
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    rr(ctx, x - 84, y - 46, 168, 11, 6); ctx.fill();
    ctx.fillStyle = player.driftCharge > 1.7 ? '#ffb347' : player.driftCharge > 0.85 ? '#37e0ff' : '#7a8cff';
    rr(ctx, x - 84, y - 46, 168 * f, 11, 6); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = `800 13px ${FONT}`;
    ctx.fillText(player.driftCharge > 0.85 ? 'RELEASE — MINI-TURBO!' : 'DRIFTING…', x, y - 54);
  }
}

export function drawCountdown(ctx, W, H, race) {
  const n = Math.ceil(race.count);
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(14,10,32,0.20)';
  ctx.fillRect(0, H * 0.30, W, H * 0.34);
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 44px ${FONT}`;
  ctx.fillText(race.track.def.name.toUpperCase(), W / 2, H * 0.385);
  ctx.font = `700 23px ${FONT}`;
  ctx.fillStyle = '#ffe9b8';
  ctx.fillText(race.track.def.tagline, W / 2, H * 0.43);
  const frac = race.count - Math.floor(race.count);
  const scale = 1 + (1 - frac) * 0.25;
  ctx.save();
  ctx.translate(W / 2, H * 0.56);
  ctx.scale(scale, scale);
  ctx.fillStyle = n === 1 ? '#2ee6a8' : '#ff5964';
  ctx.font = `900 130px ${FONT}`;
  ctx.fillText(String(Math.max(1, n)), 0, 46);
  ctx.restore();
  // Start lights
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i >= n ? '#2ee6a8' : '#ff5964';
    ctx.beginPath(); ctx.arc(W / 2 + (i - 1) * 64, H * 0.665, 21, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 3; ctx.stroke();
  }
}

export function drawBanner(ctx, W, H, text, sub, color = '#ffe74c') {
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(14,10,32,0.42)';
  rr(ctx, W / 2 - 430, H * 0.335, 860, sub ? 132 : 96, 22); ctx.fill();
  ctx.fillStyle = color;
  ctx.font = `900 64px ${FONT}`;
  ctx.fillText(text, W / 2, H * 0.335 + 70);
  if (sub) {
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 24px ${FONT}`;
    ctx.fillText(sub, W / 2, H * 0.335 + 110);
  }
}

export function drawTitle(ctx, W, H, time, cupBest) {
  ctx.textAlign = 'center';
  const bounce = Math.sin(time * 2.2) * 5;
  ctx.fillStyle = 'rgba(14,10,32,0.30)';
  ctx.fillRect(0, 0, W, H);
  ctx.font = `900 30px ${FONT}`;
  ctx.fillStyle = '#ffe9b8';
  ctx.fillText('🏮  THE FESTIVAL OF LANTERNS PRESENTS  🏮', W / 2, 96);
  ctx.font = `900 118px ${FONT}`;
  ctx.lineWidth = 14; ctx.strokeStyle = '#241b3a'; ctx.lineJoin = 'round';
  ctx.strokeText('EMBERWICK', W / 2, 212 + bounce);
  const grad = ctx.createLinearGradient(0, 120, 0, 230);
  grad.addColorStop(0, '#ffe74c'); grad.addColorStop(0.6, '#ffb347'); grad.addColorStop(1, '#ff5964');
  ctx.fillStyle = grad;
  ctx.fillText('EMBERWICK', W / 2, 212 + bounce);
  ctx.font = `900 74px ${FONT}`;
  ctx.strokeText('KART GP', W / 2, 292 + bounce);
  ctx.fillStyle = '#ffffff';
  ctx.fillText('KART GP', W / 2, 292 + bounce);
  ctx.font = `700 25px ${FONT}`;
  ctx.fillStyle = '#e8e3ff';
  ctx.fillText('8 karts · 3 circuits · drift mini-turbos · comeback items · one cup', W / 2, 342);

  const pulse = 0.75 + 0.25 * Math.sin(time * 4);
  ctx.globalAlpha = pulse;
  panel(ctx, W / 2 - 300, 386, 600, 74, 20);
  ctx.fillStyle = '#ffe74c';
  ctx.font = `900 36px ${FONT}`;
  ctx.fillText('▶  CLICK OR PRESS ENTER — START CUP', W / 2, 434);
  ctx.globalAlpha = 1;

  panel(ctx, W / 2 - 430, 492, 860, 168, 20);
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 23px ${FONT}`;
  ctx.fillText('HOW TO RACE', W / 2, 530);
  ctx.font = `600 21px ${FONT}`;
  ctx.fillStyle = '#d9d2ff';
  ctx.fillText('↑ / W accelerate · ↓ / S brake · ← → or A D steer (mouse steers too)', W / 2, 566);
  ctx.fillText('Hold SHIFT while steering to drift — release for a mini-turbo', W / 2, 598);
  ctx.fillText('SPACE / click uses your item · ? boxes refill · cyan pads boost · P pause · M mute', W / 2, 630);
  if (cupBest) {
    ctx.fillStyle = '#ffe74c'; ctx.font = `800 20px ${FONT}`;
    ctx.fillText(cupBest, W / 2, 700 - 8);
  }
}

export function drawResults(ctx, W, H, race, cup, isFinal) {
  ctx.fillStyle = 'rgba(12,9,30,0.62)';
  ctx.fillRect(0, 0, W, H);
  const player = race.karts[0];
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe74c';
  ctx.font = `900 62px ${FONT}`;
  const headline = isFinal
    ? (cup.champion === player.name ? '🏆 CUP CHAMPION! 🏆' : `${cup.champion} TAKES THE CUP`)
    : player.place === 1 ? '🏁 YOU WIN! 🏁' : `FINISHED ${player.place}${ordinal(player.place)}`;
  ctx.fillText(headline, W / 2, 104);
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 24px ${FONT}`;
  ctx.fillText(`${race.track.def.name} · your time ${formatTime(player.finishTime)} · best lap ${formatTime(player.bestLap)}`, W / 2, 144);

  // Podium for the top three
  const top = race.standings.slice(0, 3);
  const heights = [150, 104, 76];
  const order = [1, 0, 2];
  order.forEach((slot, i) => {
    const kart = top[slot];
    if (!kart) return;
    const x = W / 2 + (i - 1) * 190, base = 452, hgt = heights[slot];
    ctx.fillStyle = ['#ffd700', '#c0c8d8', '#e09a5f'][slot];
    rr(ctx, x - 78, base - hgt, 156, hgt, 10); ctx.fill();
    ctx.fillStyle = '#241b3a';
    ctx.font = `900 52px ${FONT}`;
    ctx.fillText(String(slot + 1), x, base - hgt + 62);
    // Driver on the step: torso in accent colours, helmet with centre stripe.
    ctx.fillStyle = kart.accent;
    rr(ctx, x - 30, base - hgt - 34, 60, 36, 14); ctx.fill();
    ctx.fillStyle = kart.color;
    ctx.beginPath(); ctx.arc(x, base - hgt - 62, 30, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = kart.accent;
    ctx.fillRect(x - 7, base - hgt - 92, 14, 58);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.ellipse(x - 13, base - hgt - 74, 8, 14, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 27px ${FONT}`;
    ctx.fillText(kart.name, x, base - hgt - 88);
  });

  // Full table with cup points
  panel(ctx, W / 2 - 330, 478, 660, 196, 18);
  race.standings.forEach((kart, i) => {
    const col = i < 4 ? 0 : 1, row = i % 4;
    const x = W / 2 - 300 + col * 330, y = 522 + row * 40;
    ctx.textAlign = 'left';
    ctx.fillStyle = kart.color;
    ctx.beginPath(); ctx.arc(x + 12, y - 7, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = kart.isPlayer ? '#ffe74c' : '#ffffff';
    ctx.font = `${kart.isPlayer ? 900 : 700} 22px ${FONT}`;
    const pts = cup ? ` · ${cup.points[kart.name]} pts` : '';
    ctx.fillText(`${i + 1}. ${kart.name}${pts}`, x + 32, y);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe74c';
  ctx.font = `900 28px ${FONT}`;
  ctx.fillText(isFinal ? 'ENTER — RACE THE CUP AGAIN' : 'ENTER — NEXT CIRCUIT ▶', W / 2, H - 26);
}
