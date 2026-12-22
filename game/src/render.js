// Pseudo-3D renderer for Emberwick Kart GP: projects the spline track,
// scenery and karts from a chase camera with plain canvas shapes.

import { pointAt, wrapS, sDelta } from './tracks.js';

export const particles = [];
export function burst(x, y, color, n = 14, speed = 160, life = 0.7, size = 4) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random() * 0.7);
    particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, life: life * (0.5 + Math.random()), max: life, color, size: size * (0.5 + Math.random()) });
  }
}
export function stepParticles(ctx, dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) { particles.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 320 * dt;
    ctx.globalAlpha = Math.max(0, p.life / p.max);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function drawSky(ctx, W, H, track, time, camS) {
  const pal = track.def.palette;
  const g = ctx.createLinearGradient(0, 0, 0, H * 0.62);
  g.addColorStop(0, pal.skyTop); g.addColorStop(0.55, pal.skyMid); g.addColorStop(1, pal.skyLow);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

  const horizon = H * 0.375;
  const sunX = W * 0.72 - (camS * 0.6 % 240), sunY = horizon - H * 0.17;
  const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 190);
  glow.addColorStop(0, pal.sun); glow.addColorStop(0.25, pal.sun + '88'); glow.addColorStop(1, pal.sun + '00');
  ctx.fillStyle = glow; ctx.fillRect(sunX - 200, sunY - 200, 400, 400);
  ctx.fillStyle = pal.sun;
  ctx.beginPath(); ctx.arc(sunX, sunY, 34, 0, Math.PI * 2); ctx.fill();

  if (track.def.scenery === 'pine') {
    // Aurora ribbons and stars over the hollow.
    for (let i = 0; i < 90; i++) {
      const sx = (i * 173.3) % W, sy = (i * 97.7) % (H * 0.34);
      ctx.globalAlpha = 0.35 + 0.6 * Math.abs(Math.sin(time * 0.8 + i));
      ctx.fillStyle = '#dff7ff'; ctx.fillRect(sx, sy, 2, 2);
    }
    ctx.globalAlpha = 1;
    for (let band = 0; band < 3; band++) {
      ctx.beginPath();
      for (let x = 0; x <= W; x += 24) {
        const y = H * (0.10 + band * 0.055) + Math.sin(x * 0.006 + time * 0.35 + band * 1.7) * 26;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = band === 1 ? 'rgba(94,255,196,0.34)' : 'rgba(64,196,255,0.22)';
      ctx.lineWidth = 17 - band * 4; ctx.stroke();
    }
  }

  // Layered ridges, parallaxed by camera travel.
  for (const [base, amp, color, par] of [
    [horizon + 4, 74, pal.far, 0.35],
    [horizon + 16, 46, pal.near, 0.8],
  ]) {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.moveTo(0, base);
    for (let x = 0; x <= W; x += 16) {
      const u = (x + camS * par) * 0.008;
      const y = base - amp * (0.45 + 0.55 * Math.abs(Math.sin(u * 2.1) * 0.6 + Math.sin(u * 5.3) * 0.4));
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, base); ctx.closePath(); ctx.fill();
  }

  // Festival balloons drifting over every circuit.
  for (let i = 0; i < 5; i++) {
    const bx = ((i * 331 + time * 9) % (W + 160)) - 80;
    const by = H * 0.10 + (i % 3) * 34 + Math.sin(time * 0.6 + i * 2) * 7;
    const cols = ['#ff5964', '#35a7ff', '#ffb347', '#2ee6a8', '#9b5de5'];
    ctx.fillStyle = cols[i];
    ctx.beginPath(); ctx.ellipse(bx, by, 17, 21, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.ellipse(bx - 6, by - 6, 5, 9, -0.4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(20,16,40,0.6)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(bx - 7, by + 18); ctx.lineTo(bx - 4, by + 30);
    ctx.moveTo(bx + 7, by + 18); ctx.lineTo(bx + 4, by + 30); ctx.stroke();
    ctx.fillStyle = '#7a4a21'; ctx.fillRect(bx - 5, by + 29, 10, 7);
  }
  return horizon;
}

// Camera basis from the player's place on the spline.
export function makeCamera(race, W, H) {
  const player = race.karts[0];
  const camS = player.s - 12.5;
  const at = pointAt(race.track, camS);
  const ahead = pointAt(race.track, player.s + 16);
  let fx = ahead.x - at.x, fy = ahead.y - at.y;
  const fl = Math.hypot(fx, fy) || 1; fx /= fl; fy /= fl;
  const rx = -fy, ry = fx;
  const cam = {
    x: at.x + rx * player.d * 0.72,
    y: at.y + ry * player.d * 0.72,
    fx, fy, rx, ry, s: camS,
    focal: W * 0.69, cx: W / 2, horizon: H * 0.375, height: 6.1,
  };
  cam.project = (wx, wy, wz = 0) => {
    const dx = wx - cam.x, dy = wy - cam.y;
    const depth = dx * fx + dy * fy;
    if (depth < 0.6) return null;
    const side = dx * rx + dy * ry;
    return {
      x: cam.cx + (side / depth) * cam.focal,
      y: cam.horizon + ((cam.height - wz) / depth) * cam.focal,
      depth, scale: cam.focal / depth,
    };
  };
  // Project a track-space point (s along centreline, d lateral, z up).
  cam.at = (s, d, z = 0) => {
    const p = pointAt(race.track, s);
    return cam.project(p.x + (-p.ty) * d, p.y + p.tx * d, z);
  };
  return cam;
}

function quad(ctx, a, b, c, d, color) {
  if (!a || !b || !c || !d) return;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y);
  ctx.closePath(); ctx.fill();
}

export function drawTrack(ctx, W, H, race, cam, time) {
  const track = race.track, pal = track.def.palette, half = track.width / 2;
  const step = 3, reach = 175;
  const rows = [];
  for (let z = 0; z <= reach; z += step) rows.push(cam.s + z);

  // Base ground first, so no sky ever shows below the horizon.
  ctx.fillStyle = pal.groundB;
  ctx.fillRect(0, cam.horizon + 14, W, H - cam.horizon);
  // Ground and road, far to near so nearer quads paint over.
  for (let i = rows.length - 2; i >= 0; i--) {
    const s0 = rows[i], s1 = rows[i + 1];
    const band = Math.floor(wrapS(track, s0) / 18) % 2 === 0;
    quad(ctx, cam.at(s1, -62), cam.at(s1, 62), cam.at(s0, 62), cam.at(s0, -62),
      band ? pal.groundA : pal.groundB);
    // Shortcut dirt strip beside the road.
    const sc = track.def.shortcut;
    if (sc) {
      const f = wrapS(track, s0) / track.length;
      if (f >= sc.from - 0.004 && f <= sc.to + 0.004) {
        const inner = sc.side * (half + 0.4), outer = sc.side * (half + 7.4);
        quad(ctx, cam.at(s1, inner), cam.at(s1, outer), cam.at(s0, outer), cam.at(s0, inner),
          band ? '#a97c50' : '#9c7147');
      }
    }
    // Rumble edges, then asphalt, then a dashed centre line.
    quad(ctx, cam.at(s1, -half - 1.1), cam.at(s1, half + 1.1), cam.at(s0, half + 1.1), cam.at(s0, -half - 1.1),
      band ? pal.edgeA : pal.edgeB);
    quad(ctx, cam.at(s1, -half), cam.at(s1, half), cam.at(s0, half), cam.at(s0, -half),
      band ? pal.roadA : pal.roadB);
    if (Math.floor(wrapS(track, s0) / 6) % 2 === 0) {
      quad(ctx, cam.at(s1, -0.22), cam.at(s1, 0.22), cam.at(s0, 0.22), cam.at(s0, -0.22), pal.line);
    }
  }

  drawStartLine(ctx, race, cam);
  drawPadsAndBoxes(ctx, race, cam, time);
  drawHazards(ctx, race, cam, time);
  drawScenery(ctx, W, H, race, cam, time);
}

function drawStartLine(ctx, race, cam) {
  const track = race.track, half = track.width / 2;
  const gap = sDelta(track, cam.s, 0);
  if (gap < -8 || gap > 175) return;
  const cols = 10, rowsN = 3;
  for (let r = 0; r < rowsN; r++) {
    for (let c = 0; c < cols; c++) {
      const d0 = -half + (c / cols) * track.width;
      const d1 = -half + ((c + 1) / cols) * track.width;
      quad(ctx, cam.at(r * 1.1 + 1.1, d0), cam.at(r * 1.1 + 1.1, d1),
        cam.at(r * 1.1, d1), cam.at(r * 1.1, d0), (r + c) % 2 ? '#14101f' : '#ffffff');
    }
  }
  // Gantry with the circuit name.
  const left = cam.at(0, -half - 2.2, 0), right = cam.at(0, half + 2.2, 0);
  const leftTop = cam.at(0, -half - 2.2, 8.6), rightTop = cam.at(0, half + 2.2, 8.6);
  if (left && right && leftTop && rightTop) {
    ctx.strokeStyle = '#241b3a'; ctx.lineWidth = Math.max(2, left.scale * 0.55);
    ctx.beginPath();
    ctx.moveTo(left.x, left.y); ctx.lineTo(leftTop.x, leftTop.y);
    ctx.moveTo(right.x, right.y); ctx.lineTo(rightTop.x, rightTop.y);
    ctx.stroke();
    quad(ctx, leftTop, rightTop,
      { x: rightTop.x, y: rightTop.y + rightTop.scale * 1.7 },
      { x: leftTop.x, y: leftTop.y + leftTop.scale * 1.7 }, '#241b3a');
    const w = Math.abs(rightTop.x - leftTop.x);
    if (w > 90) {
      ctx.fillStyle = '#ffe74c';
      ctx.font = `900 ${Math.min(30, w / 16)}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(`★ ${track.def.name.toUpperCase()} ★`,
        (leftTop.x + rightTop.x) / 2, leftTop.y + leftTop.scale * 0.85);
    }
    // Bunting flags under the banner.
    for (let i = 0; i <= 12; i++) {
      const f = i / 12;
      const x = leftTop.x + (rightTop.x - leftTop.x) * f;
      const y = leftTop.y + (rightTop.y - leftTop.y) * f + leftTop.scale * 1.7 + Math.sin(f * Math.PI) * leftTop.scale * 0.5;
      ctx.fillStyle = ['#ff5964', '#ffb347', '#2ee6a8', '#35a7ff'][i % 4];
      ctx.beginPath();
      ctx.moveTo(x - leftTop.scale * 0.32, y);
      ctx.lineTo(x + leftTop.scale * 0.32, y);
      ctx.lineTo(x, y + leftTop.scale * 0.85);
      ctx.closePath(); ctx.fill();
    }
  }
}

function drawPadsAndBoxes(ctx, race, cam, time) {
  const track = race.track;
  for (const pad of race.pads) {
    const gap = sDelta(track, cam.s, pad.s);
    if (gap < -4 || gap > 160) continue;
    for (let i = 0; i < 3; i++) {
      const s = pad.s + i * 1.5;
      const pulse = 0.65 + 0.35 * Math.sin(time * 6 - i * 1.2);
      ctx.globalAlpha = pulse;
      quad(ctx, cam.at(s + 1.1, pad.d - 1.7), cam.at(s + 1.1, pad.d + 1.7),
        cam.at(s, pad.d + 1.7), cam.at(s, pad.d - 1.7), '#37e0ff');
      ctx.globalAlpha = 1;
    }
  }
  for (const box of race.boxes) {
    if (box.taken > 0) continue;
    const gap = sDelta(track, cam.s, box.s);
    if (gap < -4 || gap > 165) continue;
    const bob = 1.15 + Math.sin(time * 3 + box.s) * 0.18;
    const p = cam.at(box.s, box.d, bob);
    if (!p) continue;
    const size = p.scale * 1.05;
    if (size < 3) continue;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.sin(time * 2.2 + box.s) * 0.35);
    const grad = ctx.createLinearGradient(-size / 2, -size / 2, size / 2, size / 2);
    grad.addColorStop(0, '#ffe74c'); grad.addColorStop(0.55, '#ffb347'); grad.addColorStop(1, '#ff5964');
    ctx.fillStyle = grad;
    rr(ctx, -size / 2, -size / 2, size, size, size * 0.18); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = Math.max(1, size * 0.06); ctx.stroke();
    ctx.fillStyle = '#241b3a';
    ctx.font = `900 ${size * 0.72}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, size * 0.04);
    ctx.restore();
  }
}

function drawHazards(ctx, race, cam, time) {
  const track = race.track;
  for (const hz of race.hazards) {
    const gap = sDelta(track, cam.s, hz.s);
    if (gap < -4 || gap > 160) continue;
    const p = cam.at(hz.s, hz.d);
    if (!p) continue;
    ctx.fillStyle = 'rgba(18,14,34,0.88)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, p.scale * 1.7, p.scale * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(140,120,255,0.5)';
    ctx.beginPath();
    ctx.ellipse(p.x - p.scale * 0.5, p.y - p.scale * 0.12, p.scale * 0.55, p.scale * 0.16, -0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const sk of race.seekers) {
    const p = cam.at(sk.s, sk.d, 1.0 + Math.sin(time * 9) * 0.15);
    if (!p) continue;
    const r = Math.max(3, p.scale * 0.42);
    const g = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, r * 3);
    g.addColorStop(0, 'rgba(255,240,170,0.95)'); g.addColorStop(1, 'rgba(255,180,60,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(p.x, p.y, r * 3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff3b0';
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
  }
}

// Roadside scenery, placed by arc distance so it streams past deterministically.
function drawScenery(ctx, W, H, race, cam, time) {
  const track = race.track, half = track.width / 2, kind = track.def.scenery;
  const items = [];
  const spacing = 17;
  const first = Math.floor(cam.s / spacing) * spacing;
  for (let s = first; s < cam.s + 180; s += spacing) {
    const idx = Math.round(s / spacing);
    for (const side of [-1, 1]) {
      const jitter = ((idx * 37 + (side > 0 ? 11 : 5)) % 10) / 10;
      const d = side * (half + 4.5 + jitter * 9);
      const p = cam.at(s + jitter * 6, d);
      if (p && p.depth > 9) items.push({ p, idx, side, d, s });
    }
  }
  items.sort((a, b) => b.p.depth - a.p.depth);
  for (const { p, idx, side } of items) {
    const u = p.scale; // pixels per metre at this depth
    if (u < 0.7) continue;
    const variant = Math.abs(idx * 7 + (side > 0 ? 3 : 0)) % 5;
    if (kind === 'lantern') drawLanternPost(ctx, p, u, variant, time);
    else if (kind === 'pine') drawPine(ctx, p, u, variant);
    else drawCactusRock(ctx, p, u, variant);
  }
  // Shortcut sign where the cut begins.
  const sc = track.def.shortcut;
  if (sc) {
    const sSign = sc.from * track.length - 14;
    const gap = sDelta(track, cam.s, sSign);
    if (gap > 0 && gap < 150) {
      const p = cam.at(sSign, sc.side * (half + 3.4));
      if (p) {
        const u = p.scale;
        ctx.strokeStyle = '#4a3220'; ctx.lineWidth = Math.max(1.5, u * 0.16);
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - u * 3.1); ctx.stroke();
        ctx.fillStyle = '#ffb347';
        rr(ctx, p.x - u * 2.5, p.y - u * 4.5, u * 5, u * 1.5, u * 0.3); ctx.fill();
        ctx.strokeStyle = '#241b3a'; ctx.lineWidth = Math.max(1, u * 0.09); ctx.stroke();
        if (u > 4.5) {
          ctx.fillStyle = '#241b3a';
          ctx.font = `900 ${u * 0.82}px system-ui, sans-serif`;
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(`${sc.side < 0 ? '◀' : ''} ${sc.label} ${sc.side > 0 ? '▶' : ''}`, p.x, p.y - u * 3.72);
        }
      }
    }
  }
}

function drawLanternPost(ctx, p, u, variant, time) {
  if (variant === 4) { // lagoon palm
    ctx.strokeStyle = '#6b4a2f'; ctx.lineWidth = Math.max(1.5, u * 0.34);
    ctx.beginPath(); ctx.moveTo(p.x, p.y);
    ctx.quadraticCurveTo(p.x + u * 0.7, p.y - u * 3.4, p.x + u * 1.7, p.y - u * 5.6); ctx.stroke();
    ctx.strokeStyle = '#1f9d6b'; ctx.lineWidth = Math.max(1.5, u * 0.3);
    for (let i = 0; i < 6; i++) {
      const a = -0.4 - i * 0.52;
      ctx.beginPath();
      ctx.moveTo(p.x + u * 1.7, p.y - u * 5.6);
      ctx.quadraticCurveTo(
        p.x + u * 1.7 + Math.cos(a) * u * 2.2, p.y - u * 5.6 + Math.sin(a) * u * 2.2 - u * 0.7,
        p.x + u * 1.7 + Math.cos(a) * u * 3.4, p.y - u * 5.6 + Math.sin(a) * u * 3.4 + u * 0.9);
      ctx.stroke();
    }
    return;
  }
  ctx.strokeStyle = '#33254d'; ctx.lineWidth = Math.max(1.5, u * 0.2);
  ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - u * 4.6); ctx.stroke();
  const cols = ['#ff5964', '#ffb347', '#ffe74c', '#ff8fab'];
  for (let i = 0; i < 3; i++) {
    const ly = p.y - u * (4.35 - i * 1.05);
    const sway = Math.sin(time * 1.6 + p.x * 0.02 + i) * u * 0.16;
    const g = ctx.createRadialGradient(p.x + sway, ly, 1, p.x + sway, ly, u * 1.15);
    g.addColorStop(0, cols[(variant + i) % 4] + 'cc'); g.addColorStop(1, cols[(variant + i) % 4] + '00');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(p.x + sway, ly, u * 1.15, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = cols[(variant + i) % 4];
    ctx.beginPath(); ctx.ellipse(p.x + sway, ly, u * 0.52, u * 0.66, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.ellipse(p.x + sway - u * 0.16, ly - u * 0.2, u * 0.16, u * 0.3, 0, 0, Math.PI * 2); ctx.fill();
  }
}

function drawPine(ctx, p, u, variant) {
  if (variant === 4) { // snowman spectator
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(p.x, p.y - u * 0.8, u * 0.85, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(p.x, p.y - u * 2.0, u * 0.58, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ff7e47';
    ctx.beginPath(); ctx.moveTo(p.x, p.y - u * 2.0); ctx.lineTo(p.x + u * 0.75, p.y - u * 1.88); ctx.lineTo(p.x, p.y - u * 1.8); ctx.fill();
    ctx.fillStyle = '#37c8d9'; ctx.fillRect(p.x - u * 0.55, p.y - u * 1.62, u * 1.1, u * 0.3);
    return;
  }
  ctx.fillStyle = '#5a3d26';
  ctx.fillRect(p.x - u * 0.22, p.y - u * 1.1, u * 0.44, u * 1.1);
  const greens = ['#14532d', '#166534', '#15803d', '#134e4a'];
  for (let i = 0; i < 3; i++) {
    const w = u * (2.5 - i * 0.62), top = p.y - u * (3.1 + i * 1.55), base = p.y - u * (0.9 + i * 1.35);
    ctx.fillStyle = greens[(variant + i) % 4];
    ctx.beginPath();
    ctx.moveTo(p.x - w / 2, base); ctx.lineTo(p.x, top); ctx.lineTo(p.x + w / 2, base);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.moveTo(p.x - w * 0.2, top + (base - top) * 0.42);
    ctx.lineTo(p.x, top);
    ctx.lineTo(p.x + w * 0.2, top + (base - top) * 0.42);
    ctx.closePath(); ctx.fill();
  }
}

function drawCactusRock(ctx, p, u, variant) {
  if (variant >= 3) { // red rock spire
    ctx.fillStyle = variant === 3 ? '#a44a32' : '#93402c';
    ctx.beginPath();
    ctx.moveTo(p.x - u * 1.7, p.y);
    ctx.lineTo(p.x - u * 0.9, p.y - u * 4.6);
    ctx.lineTo(p.x + u * 0.5, p.y - u * 5.4);
    ctx.lineTo(p.x + u * 1.6, p.y - u * 2.2);
    ctx.lineTo(p.x + u * 1.9, p.y);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,190,130,0.5)';
    ctx.beginPath();
    ctx.moveTo(p.x - u * 0.9, p.y - u * 4.6);
    ctx.lineTo(p.x + u * 0.5, p.y - u * 5.4);
    ctx.lineTo(p.x + u * 0.7, p.y - u * 3.4);
    ctx.lineTo(p.x - u * 0.5, p.y - u * 3.0);
    ctx.closePath(); ctx.fill();
    return;
  }
  ctx.fillStyle = '#2e7d4f';
  rr(ctx, p.x - u * 0.42, p.y - u * 3.6, u * 0.84, u * 3.6, u * 0.42); ctx.fill();
  rr(ctx, p.x - u * 1.35, p.y - u * 2.9, u * 0.6, u * 1.5, u * 0.3); ctx.fill();
  rr(ctx, p.x - u * 1.35, p.y - u * 2.9, u * 1.0, u * 0.58, u * 0.29); ctx.fill();
  rr(ctx, p.x + u * 0.78, p.y - u * 3.3, u * 0.6, u * 1.7, u * 0.3); ctx.fill();
  rr(ctx, p.x + u * 0.35, p.y - u * 3.3, u * 1.0, u * 0.58, u * 0.29); ctx.fill();
  ctx.fillStyle = '#ff8fab';
  ctx.beginPath(); ctx.arc(p.x, p.y - u * 3.75, u * 0.34, 0, Math.PI * 2); ctx.fill();
}

// One kart, drawn from behind at screen point p with unit u (px per metre).
export function drawKart(ctx, kart, p, time) {
  const u = p.scale;
  if (u < 1.2) return;
  const w = u * 2.15, h = u * 1.55;
  ctx.save();
  ctx.translate(p.x, p.y);
  // Shadow
  ctx.fillStyle = 'rgba(10,8,24,0.38)';
  ctx.beginPath(); ctx.ellipse(0, u * 0.12, w * 0.56, u * 0.3, 0, 0, Math.PI * 2); ctx.fill();
  ctx.rotate(Math.sin(kart.yaw) * 0.35);
  const lean = kart.steerVis * u * 0.14;
  ctx.translate(lean, 0);

  if (kart.glow > 0) {
    const g = ctx.createRadialGradient(0, -h * 0.5, 2, 0, -h * 0.5, w * 1.15);
    g.addColorStop(0, 'rgba(255,231,76,0.55)'); g.addColorStop(1, 'rgba(255,160,40,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, -h * 0.5, w * 1.15, 0, Math.PI * 2); ctx.fill();
  }
  // Boost flames
  if ((kart.boost > 0 || kart.glow > 0) && kart.speed > 18) {
    for (const sx of [-0.3, 0.3]) {
      const flick = 0.8 + Math.random() * 0.55;
      const fg = ctx.createLinearGradient(0, 0, 0, u * 1.5 * flick);
      fg.addColorStop(0, '#bdf3ff'); fg.addColorStop(0.4, '#37b6ff'); fg.addColorStop(1, 'rgba(60,80,255,0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(w * sx - u * 0.17, -u * 0.18);
      ctx.lineTo(w * sx + u * 0.17, -u * 0.18);
      ctx.lineTo(w * sx, u * 1.45 * flick);
      ctx.closePath(); ctx.fill();
    }
  }
  // Rear wheels with accent hubs
  for (const sx of [-1, 1]) {
    ctx.fillStyle = '#17131f';
    rr(ctx, sx * w * 0.5 - u * 0.34, -u * 0.78, u * 0.68, u * 0.82, u * 0.2); ctx.fill();
    ctx.fillStyle = kart.accent;
    ctx.beginPath(); ctx.arc(sx * w * 0.5, -u * 0.37, u * 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#17131f';
    ctx.beginPath(); ctx.arc(sx * w * 0.5, -u * 0.37, u * 0.09, 0, Math.PI * 2); ctx.fill();
  }
  // Body shell
  const body = ctx.createLinearGradient(0, -h, 0, 0);
  body.addColorStop(0, kart.color); body.addColorStop(1, shade(kart.color, -42));
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-w * 0.46, -u * 0.16);
  ctx.quadraticCurveTo(-w * 0.52, -u * 0.85, -w * 0.3, -u * 0.98);
  ctx.lineTo(w * 0.3, -u * 0.98);
  ctx.quadraticCurveTo(w * 0.52, -u * 0.85, w * 0.46, -u * 0.16);
  ctx.quadraticCurveTo(0, u * 0.06, -w * 0.46, -u * 0.16);
  ctx.fill();
  // Racing stripe + number plate
  ctx.fillStyle = kart.accent;
  ctx.fillRect(-u * 0.17, -u * 0.98, u * 0.34, u * 0.8);
  ctx.fillStyle = '#ffffff';
  rr(ctx, -u * 0.34, -u * 0.72, u * 0.68, u * 0.52, u * 0.1); ctx.fill();
  ctx.fillStyle = '#241b3a';
  ctx.font = `900 ${u * 0.46}px system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(kart.id + 1), 0, -u * 0.45);
  // Spoiler
  ctx.fillStyle = shade(kart.color, -58);
  ctx.fillRect(-w * 0.34, -u * 1.22, u * 0.13, u * 0.34);
  ctx.fillRect(w * 0.34 - u * 0.13, -u * 1.22, u * 0.13, u * 0.34);
  rr(ctx, -w * 0.55, -u * 1.42, w * 1.1, u * 0.3, u * 0.12); ctx.fill();
  ctx.fillStyle = kart.accent;
  ctx.fillRect(-w * 0.55, -u * 1.42, w * 1.1, u * 0.1);
  // Driver: torso, arms, helmet with visor stripe
  ctx.fillStyle = shade(kart.accent, -18);
  rr(ctx, -u * 0.42, -u * 1.52, u * 0.84, u * 0.66, u * 0.3); ctx.fill();
  ctx.strokeStyle = shade(kart.accent, -34); ctx.lineWidth = u * 0.24; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-u * 0.4, -u * 1.34); ctx.lineTo(-u * 0.72, -u * 1.02);
  ctx.moveTo(u * 0.4, -u * 1.34); ctx.lineTo(u * 0.72, -u * 1.02);
  ctx.stroke();
  const helm = ctx.createRadialGradient(-u * 0.18, -u * 1.95, u * 0.1, 0, -u * 1.8, u * 0.62);
  helm.addColorStop(0, '#ffffff'); helm.addColorStop(0.35, kart.color); helm.addColorStop(1, shade(kart.color, -46));
  ctx.fillStyle = helm;
  ctx.beginPath(); ctx.arc(0, -u * 1.8, u * 0.54, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = kart.accent;
  ctx.beginPath(); ctx.ellipse(0, -u * 2.02, u * 0.54, u * 0.24, 0, Math.PI, Math.PI * 2); ctx.fill();
  // Centre stripe down the back of the helmet (we see the driver from behind).
  ctx.fillRect(-u * 0.13, -u * 2.3, u * 0.26, u * 0.92);
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.beginPath(); ctx.ellipse(-u * 0.24, -u * 1.98, u * 0.14, u * 0.24, -0.5, 0, Math.PI * 2); ctx.fill();
  // Shield bubble
  if (kart.shield > 0) {
    ctx.strokeStyle = 'rgba(140,230,255,0.9)'; ctx.lineWidth = Math.max(1.5, u * 0.07);
    ctx.fillStyle = 'rgba(120,220,255,0.16)';
    ctx.beginPath(); ctx.arc(0, -u * 1.05, u * 1.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.ellipse(-u * 0.62, -u * 1.8, u * 0.34, u * 0.16, -0.7, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();

  // Name plate for rivals close enough to read
  if (!kart.isPlayer && u > 13) {
    ctx.font = `700 ${Math.min(17, u * 0.62)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    const label = `${kart.place}. ${kart.name}`;
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = 'rgba(16,12,34,0.62)';
    rr(ctx, p.x - tw / 2 - 7, p.y - u * 3.05, tw + 14, Math.min(24, u * 0.95), 8); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, p.x, p.y - u * 3.05 + Math.min(24, u * 0.95) / 2);
  }
}

export function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (n >> 16) + amt));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 0xff) + amt));
  const b = Math.max(0, Math.min(255, (n & 0xff) + amt));
  return `rgb(${r},${g},${b})`;
}

// All karts, far to near, through the same projection as the road.
export function drawKarts(ctx, race, cam, time) {
  const placed = [];
  for (const kart of race.karts) {
    const p = cam.at(kart.s, kart.d);
    if (p && p.depth > (kart.isPlayer ? 2.2 : 6.5)) placed.push({ kart, p });
  }
  placed.sort((a, b) => b.p.depth - a.p.depth);
  for (const { kart, p } of placed) drawKart(ctx, kart, p, time);
  return placed;
}
