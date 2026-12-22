// render.js — pseudo-3D chase-camera renderer for Emberwick Kart GP.
// The world is flat plan-view geometry (track centreline + lateral offsets);
// every road quad, kart and lantern post is projected through one pinhole
// camera sitting behind and above the player kart. No libraries, no images:
// every sprite is drawn with canvas paths at draw time.

import { pointAt, clamp, wrapAngle, mulberry32, ROAD_HALF_WIDTH } from './tracks.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;
const FOCAL = VIEW_W * 0.69;
const HORIZON = VIEW_H * 0.375;
const CAM_BACK = 13.5; // metres behind the player kart
const CAM_HEIGHT = 5.4;

// Camera state is smoothed so the view glides instead of snapping to the
// centreline's curvature.
export function makeCamera() {
  return { s: 0, d: 0, angle: 0, shake: 0, fovKick: 0 };
}

export function updateCamera(cam, state, focusKart, dt) {
  const targetS = focusKart.s - CAM_BACK;
  const targetD = focusKart.d * 0.55;
  const k = Math.min(1, 7 * dt);
  cam.s += (targetS - cam.s) * k;
  cam.d += (targetD - cam.d) * Math.min(1, 4.5 * dt);
  const here = pointAt(state.track, cam.s, 0);
  const wantAngle = here.angle + focusKart.lean * 0.12;
  cam.angle += wrapAngle(wantAngle - cam.angle) * Math.min(1, 6 * dt);
  cam.shake = Math.max(0, cam.shake - dt * 2.2);
  const boosting = focusKart.boostT > 0 || focusKart.glowT > 0;
  cam.fovKick += ((boosting ? 1 : 0) - cam.fovKick) * Math.min(1, 3.5 * dt);
  const origin = pointAt(state.track, cam.s, cam.d);
  cam.x = origin.x;
  cam.y = origin.y;
  cam.fx = Math.cos(cam.angle);
  cam.fy = Math.sin(cam.angle);
  cam.rx = Math.sin(cam.angle); // screen-right in world space
  cam.ry = -Math.cos(cam.angle);
  return cam;
}

// Project a world ground point. Returns null when behind the near plane.
export function project(cam, x, y, height = 0) {
  const relX = x - cam.x, relY = y - cam.y;
  const forward = relX * cam.fx + relY * cam.fy;
  if (forward < 1.2) return null;
  const right = relX * cam.rx + relY * cam.ry;
  const focal = FOCAL * (1 + cam.fovKick * 0.07);
  return {
    x: VIEW_W / 2 + (right / forward) * focal,
    y: HORIZON + ((CAM_HEIGHT - height) / forward) * focal,
    forward,
    scale: focal / forward, // pixels per metre at this depth
  };
}

function projectTrackPoint(cam, track, s, d, height = 0) {
  const p = pointAt(track, s, d);
  return project(cam, p.x, p.y, height);
}

// ------------------------------------------------------------------- sky
function drawSky(ctx, state, cam, time) {
  const theme = state.track.theme;
  const grad = ctx.createLinearGradient(0, 0, 0, HORIZON + 40);
  grad.addColorStop(0, theme.sky[0]);
  grad.addColorStop(0.45, theme.sky[1]);
  grad.addColorStop(0.78, theme.sky[2]);
  grad.addColorStop(1, theme.sky[3]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, HORIZON + 2);

  // Stars on the night circuit, twinkling gently.
  if (theme.aurora) {
    const rng = mulberry32(4242);
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 130; i++) {
      const x = rng() * VIEW_W, y = rng() * HORIZON * 0.85;
      ctx.globalAlpha = 0.35 + 0.6 * Math.abs(Math.sin(time * 0.8 + i));
      ctx.fillRect(x, y, rng() < 0.12 ? 2.4 : 1.4, 1.4);
    }
    ctx.globalAlpha = 1;
    drawAurora(ctx, cam, time);
  }

  // Sun or moon with a soft halo, drifting slowly against the heading.
  const sunX = VIEW_W * 0.72 - Math.sin(cam.angle) * 90;
  const sunY = VIEW_H * theme.sunY;
  const halo = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 150);
  halo.addColorStop(0, theme.sun);
  halo.addColorStop(0.25, 'rgba(255,220,160,0.35)');
  halo.addColorStop(1, 'rgba(255,220,160,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(sunX - 160, sunY - 160, 320, 320);
  ctx.beginPath();
  ctx.arc(sunX, sunY, theme.aurora ? 26 : 38, 0, Math.PI * 2);
  ctx.fillStyle = theme.sun;
  ctx.fill();
  if (theme.aurora) { // moon crater shading
    ctx.beginPath();
    ctx.arc(sunX - 9, sunY - 6, 22, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(160,190,220,0.35)';
    ctx.fill();
  }

  drawRidges(ctx, state, cam, theme.ridgeFar, 74, 0.35, 1.7);
  drawRidges(ctx, state, cam, theme.ridgeNear, 46, 0.6, 4.1);
  drawBalloons(ctx, cam, time, theme);
}

// Layered parallax ridges: two sine-sum silhouettes that slide with heading.
function drawRidges(ctx, state, cam, color, amp, parallax, seedPhase) {
  ctx.beginPath();
  ctx.moveTo(0, HORIZON + 2);
  for (let x = 0; x <= VIEW_W; x += 16) {
    const t = x / VIEW_W * 6.28 + cam.angle * parallax * 3 + seedPhase;
    const y = HORIZON - 6 - Math.abs(Math.sin(t * 1.3) * 0.6 +
      Math.sin(t * 2.9 + 1.2) * 0.4) * amp;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(VIEW_W, HORIZON + 2);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  if (state.track.theme.aurora) { // snow caps catch the moonlight
    ctx.fillStyle = 'rgba(230,245,255,0.5)';
    for (let x = 30; x < VIEW_W; x += 150) {
      const t = x / VIEW_W * 6.28 + cam.angle * parallax * 3 + seedPhase;
      const y = HORIZON - 6 - Math.abs(Math.sin(t * 1.3) * 0.6 +
        Math.sin(t * 2.9 + 1.2) * 0.4) * amp;
      ctx.beginPath();
      ctx.moveTo(x - 16, y + 13); ctx.lineTo(x, y); ctx.lineTo(x + 16, y + 13);
      ctx.closePath(); ctx.fill();
    }
  }
}

function drawAurora(ctx, cam, time) {
  for (let band = 0; band < 3; band++) {
    ctx.beginPath();
    for (let x = 0; x <= VIEW_W; x += 24) {
      const y = 42 + band * 30 +
        Math.sin(x * 0.004 + time * 0.35 + band * 1.7 + cam.angle) * 26;
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    for (let x = VIEW_W; x >= 0; x -= 24) {
      const y = 96 + band * 30 +
        Math.sin(x * 0.004 + time * 0.35 + band * 1.7 + cam.angle) * 26;
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, 20, 0, 190);
    grad.addColorStop(0, 'rgba(80,255,190,0)');
    grad.addColorStop(0.5, `rgba(80,255,190,${0.2 - band * 0.05})`);
    grad.addColorStop(1, 'rgba(120,120,255,0)');
    ctx.fillStyle = grad;
    ctx.fill();
  }
}

// Festival balloons drifting over every circuit.
function drawBalloons(ctx, cam, time, theme) {
  const rng = mulberry32(777);
  const colors = ['#ef476f', '#ffd166', '#06d6a0', '#4cc9f0', '#f15bb5'];
  for (let i = 0; i < 7; i++) {
    const bx = ((rng() * 1.4 - cam.angle * 0.12) % 1.2) * VIEW_W;
    const by = 52 + rng() * 120 + Math.sin(time * 0.5 + i * 2.1) * 7;
    const r = 13 + rng() * 15;
    ctx.beginPath();
    ctx.ellipse(bx, by, r * 0.82, r, 0, 0, Math.PI * 2);
    ctx.fillStyle = colors[i % colors.length];
    ctx.globalAlpha = 0.92;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath(); // envelope stripe
    ctx.ellipse(bx, by, r * 0.34, r, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(30,20,40,0.7)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(bx - r * 0.4, by + r * 0.85); ctx.lineTo(bx - 5, by + r + 13);
    ctx.moveTo(bx + r * 0.4, by + r * 0.85); ctx.lineTo(bx + 5, by + r + 13);
    ctx.stroke();
    ctx.fillStyle = '#7a4a21';
    ctx.fillRect(bx - 6, by + r + 13, 12, 9);
    // A tiny lantern hangs under each basket.
    ctx.beginPath();
    ctx.arc(bx, by + r + 30, 3.4, 0, Math.PI * 2);
    ctx.fillStyle = theme.accent;
    ctx.fill();
  }
}

// ------------------------------------------------------------------ ground
function drawGround(ctx, state) {
  const theme = state.track.theme;
  const grad = ctx.createLinearGradient(0, HORIZON, 0, VIEW_H);
  grad.addColorStop(0, theme.ground[0]);
  grad.addColorStop(1, theme.ground[1]);
  ctx.fillStyle = grad;
  // Fill the whole base below the horizon first: no sky can ever show
  // through gaps between road quads.
  ctx.fillRect(0, HORIZON, VIEW_W, VIEW_H - HORIZON);
  if (theme.water) { // lagoon sparkle bands
    ctx.fillStyle = 'rgba(255,190,120,0.06)';
    for (let i = 0; i < 4; i++) {
      const y = HORIZON + 14 + i * 26;
      ctx.fillRect(0, y, VIEW_W, 3 + i);
    }
  }
  if (theme.aurora) { // snowfield shading
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(0, HORIZON, VIEW_W, 26);
  }
}

// -------------------------------------------------------------------- road
function quad(ctx, a, b, c, d, fill) {
  if (!a || !b || !c || !d) return;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
  ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

// Road surface from far to near: rumble edges, asphalt, shortcut strip,
// centre dashes, start line and boost pads, one 2-metre slice at a time.
function drawRoad(ctx, state, cam, focusKart) {
  const track = state.track;
  const theme = track.theme;
  const nearS = cam.s - 6;
  const farS = cam.s + 300;
  const step = track.segLen;
  for (let s = farS; s > nearS; s -= step) {
    const s2 = s + step;
    const segIndex = Math.floor(s / step);
    const band = Math.abs(segIndex % 2);
    const l1 = projectTrackPoint(cam, track, s, ROAD_HALF_WIDTH + 1.0);
    const r1 = projectTrackPoint(cam, track, s, -ROAD_HALF_WIDTH - 1.0);
    const l2 = projectTrackPoint(cam, track, s2, ROAD_HALF_WIDTH + 1.0);
    const r2 = projectTrackPoint(cam, track, s2, -ROAD_HALF_WIDTH - 1.0);
    if (!l1 || !r1 || !l2 || !r2) continue;
    if (l1.y < HORIZON - 4 && l2.y < HORIZON - 4) continue;
    // Rumble strips first (the wider quad), then asphalt on top.
    quad(ctx, l1, r1, r2, l2, theme.rumble[band]);
    const al1 = projectTrackPoint(cam, track, s, ROAD_HALF_WIDTH);
    const ar1 = projectTrackPoint(cam, track, s, -ROAD_HALF_WIDTH);
    const al2 = projectTrackPoint(cam, track, s2, ROAD_HALF_WIDTH);
    const ar2 = projectTrackPoint(cam, track, s2, -ROAD_HALF_WIDTH);
    quad(ctx, al1, ar1, ar2, al2, theme.road[band]);

    // Shortcut strip: a signed, lantern-lined cut beside the road.
    const wrapped = ((s % track.length) + track.length) % track.length;
    const sc = track.shortcut;
    const inCut = sc.s0 <= sc.s1
      ? wrapped >= sc.s0 && wrapped <= sc.s1
      : wrapped >= sc.s0 || wrapped <= sc.s1;
    if (inCut) {
      const inner = sc.side * (ROAD_HALF_WIDTH + 0.6);
      const outer = sc.side * 11.2;
      const c1 = projectTrackPoint(cam, track, s, inner);
      const c2 = projectTrackPoint(cam, track, s, outer);
      const c3 = projectTrackPoint(cam, track, s2, outer);
      const c4 = projectTrackPoint(cam, track, s2, inner);
      quad(ctx, c1, c2, c3, c4, band ? '#8a6a3b' : '#9c7a44');
      if (Math.abs(segIndex % 5) === 0) { // chevrons point the way through
        const m1 = projectTrackPoint(cam, track, s, sc.side * 9.4);
        const m2 = projectTrackPoint(cam, track, s + step * 1.6, sc.side * 9.4);
        if (m1 && m2) {
          ctx.strokeStyle = '#ffe9a8';
          ctx.lineWidth = Math.max(1, m1.scale * 0.22);
          ctx.beginPath();
          ctx.moveTo(m1.x - m1.scale * 0.8, m1.y);
          ctx.lineTo(m2.x, m2.y);
          ctx.lineTo(m1.x + m1.scale * 0.8, m1.y);
          ctx.stroke();
        }
      }
    }

    // Dashed centre line.
    if (Math.abs(segIndex % 6) < 3) {
      const d1 = projectTrackPoint(cam, track, s, 0.16);
      const d2 = projectTrackPoint(cam, track, s, -0.16);
      const d3 = projectTrackPoint(cam, track, s2, -0.16);
      const d4 = projectTrackPoint(cam, track, s2, 0.16);
      quad(ctx, d1, d2, d3, d4, 'rgba(255,248,220,0.75)');
    }

    // Chequered start line across the full road width.
    const lapBase = Math.floor(s / track.length) * track.length;
    if (Math.abs(s - lapBase) < step) {
      for (let i = 0; i < 8; i++) {
        const da = ROAD_HALF_WIDTH - i * (ROAD_HALF_WIDTH * 2 / 8);
        const db = da - ROAD_HALF_WIDTH * 2 / 8;
        const q1 = projectTrackPoint(cam, track, lapBase, da);
        const q2 = projectTrackPoint(cam, track, lapBase, db);
        const q3 = projectTrackPoint(cam, track, lapBase + 3, db);
        const q4 = projectTrackPoint(cam, track, lapBase + 3, da);
        quad(ctx, q1, q2, q3, q4, i % 2 ? '#f8f8f8' : '#1c1c28');
      }
    }
  }

  // Cyan boost pads with forward chevrons, on every lap.
  for (const pad of track.boostPads) {
    for (let lap = -1; lap <= 1; lap++) {
      const base = Math.floor(focusKart.s / track.length) * track.length;
      const padS = base + lap * track.length + pad.s;
      if (padS < cam.s - 8 || padS > cam.s + 300) continue;
      const p1 = projectTrackPoint(cam, track, padS, pad.d + 1.9);
      const p2 = projectTrackPoint(cam, track, padS, pad.d - 1.9);
      const p3 = projectTrackPoint(cam, track, padS + 7, pad.d - 1.9);
      const p4 = projectTrackPoint(cam, track, padS + 7, pad.d + 1.9);
      quad(ctx, p1, p2, p3, p4, 'rgba(40,220,255,0.55)');
      const mid = projectTrackPoint(cam, track, padS + 3.5, pad.d);
      if (mid) {
        ctx.strokeStyle = '#e8fbff';
        ctx.lineWidth = Math.max(1.2, mid.scale * 0.28);
        ctx.beginPath();
        ctx.moveTo(mid.x - mid.scale * 1.1, mid.y + mid.scale * 0.5);
        ctx.lineTo(mid.x, mid.y - mid.scale * 0.7);
        ctx.lineTo(mid.x + mid.scale * 1.1, mid.y + mid.scale * 0.5);
        ctx.stroke();
      }
    }
  }
}

// Start gantry: posts, named banner and festival bunting over the line.
function drawGantry(ctx, state, cam, focusKart, time) {
  const track = state.track;
  const base = Math.round(focusKart.s / track.length) * track.length;
  for (const lapS of [base, base + track.length, base - track.length]) {
    const left = projectTrackPoint(cam, track, lapS, ROAD_HALF_WIDTH + 2.2);
    const right = projectTrackPoint(cam, track, lapS, -ROAD_HALF_WIDTH - 2.2);
    if (!left || !right || left.forward < 7 || left.forward > 320) continue;
    const h = left.scale * 7.2;
    ctx.fillStyle = '#33254d';
    ctx.fillRect(left.x - left.scale * 0.35, left.y - h, left.scale * 0.7, h);
    ctx.fillRect(right.x - right.scale * 0.35, right.y - h, right.scale * 0.7, h);
    // Banner board.
    const top = Math.min(left.y, right.y) - h;
    ctx.beginPath();
    ctx.moveTo(left.x, top);
    ctx.lineTo(right.x, top + (right.y - left.y) * 0.4);
    ctx.lineTo(right.x, top + (right.y - left.y) * 0.4 + left.scale * 1.9);
    ctx.lineTo(left.x, top + left.scale * 1.9);
    ctx.closePath();
    ctx.fillStyle = '#232946';
    ctx.fill();
    ctx.strokeStyle = state.track.theme.accent;
    ctx.lineWidth = Math.max(1.5, left.scale * 0.12);
    ctx.stroke();
    if (left.scale > 9) {
      ctx.fillStyle = '#ffe9a8';
      ctx.font = `800 ${Math.min(44, left.scale * 1.05)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(track.name.toUpperCase(),
        (left.x + right.x) / 2, top + left.scale * 0.98);
    }
    // Bunting triangles under the banner, swaying.
    const flags = ['#ef476f', '#ffd166', '#06d6a0', '#4cc9f0'];
    for (let i = 0; i < 14; i++) {
      const f = i / 13;
      const x = left.x + (right.x - left.x) * f;
      const y = top + left.scale * 1.9 + Math.sin(f * Math.PI) * left.scale * 0.55 +
        Math.sin(time * 2.4 + i) * left.scale * 0.05;
      const w = Math.abs(right.x - left.x) / 15;
      ctx.beginPath();
      ctx.moveTo(x - w / 2, y); ctx.lineTo(x + w / 2, y);
      ctx.lineTo(x, y + left.scale * 0.75);
      ctx.closePath();
      ctx.fillStyle = flags[i % flags.length];
      ctx.fill();
    }
    // Lanterns crowning each post.
    for (const post of [left, right]) {
      ctx.beginPath();
      ctx.arc(post.x, post.y - h - post.scale * 0.55, post.scale * 0.5, 0, Math.PI * 2);
      ctx.fillStyle = state.track.theme.accent;
      ctx.fill();
    }
  }
}

// Shortcut entrance sign so the cut reads as a deliberate, signed route.
function drawShortcutSign(ctx, state, cam, focusKart) {
  const track = state.track;
  const sc = track.shortcut;
  const base = Math.floor(focusKart.s / track.length) * track.length;
  for (const lap of [0, 1]) {
    const signS = base + lap * track.length + sc.s0 - 6;
    const p = projectTrackPoint(cam, track, signS, sc.side * 9.6);
    if (!p || p.forward < 8 || p.forward > 240) continue;
    const w = p.scale * 4.6, h = p.scale * 1.5;
    ctx.fillStyle = '#5a3d1e';
    ctx.fillRect(p.x - p.scale * 0.14, p.y - p.scale * 2.6, p.scale * 0.28, p.scale * 2.6);
    ctx.beginPath();
    ctx.roundRect(p.x - w / 2, p.y - p.scale * 2.6 - h, w, h, p.scale * 0.2);
    ctx.fillStyle = '#fff3d6';
    ctx.fill();
    ctx.strokeStyle = '#b3402a';
    ctx.lineWidth = Math.max(1.4, p.scale * 0.1);
    ctx.stroke();
    if (p.scale > 7) {
      ctx.fillStyle = '#7a2d1a';
      ctx.font = `800 ${Math.min(30, p.scale * 0.72)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${sc.name} ${sc.side > 0 ? '◀' : '▶'}`,
        p.x, p.y - p.scale * 2.6 - h / 2);
    }
  }
}

// ----------------------------------------------------------------- scenery
// Roadside dressing drawn as flat sprites anchored at their ground point.
// `u` is one metre in pixels at that depth.
function drawSceneryItem(ctx, item, p, theme, time) {
  const u = p.scale * item.scale;
  const x = p.x, y = p.y;
  ctx.save();
  ctx.translate(x, y);
  if (item.kind === 'lantern') {
    ctx.fillStyle = '#3a2b20';
    ctx.fillRect(-u * 0.09, -u * 3.4, u * 0.18, u * 3.4);
    ctx.fillRect(-u * 0.09, -u * 3.4, u * 0.85, u * 0.14);
    const sway = Math.sin(time * 1.6 + item.s) * u * 0.06;
    const lx = u * 0.72 + sway, ly = -u * 2.95;
    const glow = ctx.createRadialGradient(lx, ly, 1, lx, ly, u * 1.15);
    glow.addColorStop(0, 'rgba(255,205,110,0.45)');
    glow.addColorStop(1, 'rgba(255,205,110,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(lx - u * 1.15, ly - u * 1.15, u * 2.3, u * 2.3);
    ctx.beginPath();
    ctx.ellipse(lx, ly, u * 0.34, u * 0.44, 0, 0, Math.PI * 2);
    ctx.fillStyle = item.hue < 0.5 ? '#ffb347' : '#ff7b6b';
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,50,20,0.65)';
    ctx.lineWidth = Math.max(1, u * 0.045);
    for (const f of [-0.55, 0, 0.55]) {
      ctx.beginPath();
      ctx.ellipse(lx, ly, u * 0.34 * Math.abs(f || 0.12), u * 0.44, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#7a2d1a';
    ctx.fillRect(lx - u * 0.16, ly - u * 0.52, u * 0.32, u * 0.12);
    ctx.fillRect(lx - u * 0.16, ly + u * 0.42, u * 0.32, u * 0.12);
  } else if (item.kind === 'palm') {
    ctx.strokeStyle = '#6e4a2a';
    ctx.lineWidth = u * 0.24;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(u * 0.3, -u * 2.4, u * 0.95, -u * 4.4);
    ctx.stroke();
    ctx.strokeStyle = '#1f8a5b';
    ctx.lineWidth = u * 0.17;
    for (let i = 0; i < 7; i++) {
      const a = Math.PI * (0.08 + i * 0.15);
      ctx.beginPath();
      ctx.moveTo(u * 0.95, -u * 4.4);
      ctx.quadraticCurveTo(
        u * 0.95 + Math.cos(a) * u * 1.7, -u * 4.4 - Math.sin(a) * u * 1.5,
        u * 0.95 + Math.cos(a) * u * 2.7, -u * 4.4 - Math.sin(a) * u * 1.1 + u * 0.9);
      ctx.stroke();
    }
    ctx.fillStyle = '#8a5a2b';
    ctx.beginPath(); ctx.arc(u * 0.8, -u * 4.25, u * 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(u * 1.12, -u * 4.3, u * 0.17, 0, Math.PI * 2); ctx.fill();
  } else if (item.kind === 'pine') {
    ctx.fillStyle = '#4a3220';
    ctx.fillRect(-u * 0.14, -u * 0.9, u * 0.28, u * 0.9);
    for (let tier = 0; tier < 3; tier++) {
      const w = u * (2.3 - tier * 0.55), top = -u * (2.1 + tier * 1.35);
      ctx.beginPath();
      ctx.moveTo(-w / 2, top + u * 1.7);
      ctx.lineTo(0, top);
      ctx.lineTo(w / 2, top + u * 1.7);
      ctx.closePath();
      ctx.fillStyle = tier % 2 ? '#14532d' : '#1a6b3c';
      ctx.fill();
      ctx.beginPath(); // snow dusting on each tier
      ctx.moveTo(-w * 0.22, top + u * 0.62);
      ctx.lineTo(0, top);
      ctx.lineTo(w * 0.22, top + u * 0.62);
      ctx.closePath();
      ctx.fillStyle = 'rgba(240,250,255,0.9)';
      ctx.fill();
    }
  } else if (item.kind === 'cactus') {
    ctx.fillStyle = '#2e7d4f';
    ctx.beginPath(); ctx.roundRect(-u * 0.3, -u * 3.1, u * 0.6, u * 3.1, u * 0.3); ctx.fill();
    ctx.beginPath(); ctx.roundRect(-u * 1.05, -u * 2.2, u * 0.42, u * 1.15, u * 0.2); ctx.fill();
    ctx.beginPath(); ctx.roundRect(-u * 1.05, -u * 1.45, u * 0.8, u * 0.4, u * 0.2); ctx.fill();
    ctx.beginPath(); ctx.roundRect(u * 0.62, -u * 2.6, u * 0.42, u * 1.3, u * 0.2); ctx.fill();
    ctx.beginPath(); ctx.roundRect(u * 0.28, -u * 1.7, u * 0.76, u * 0.4, u * 0.2); ctx.fill();
    ctx.fillStyle = '#ff8fab';
    ctx.beginPath(); ctx.arc(0, -u * 3.25, u * 0.22, 0, Math.PI * 2); ctx.fill();
  } else if (item.kind === 'umbrella') {
    ctx.strokeStyle = '#5a4632';
    ctx.lineWidth = u * 0.12;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(u * 0.3, -u * 2.6); ctx.stroke();
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(u * 0.3, -u * 2.75);
      ctx.arc(u * 0.3, -u * 2.55, u * 1.85,
        Math.PI + i * Math.PI / 6, Math.PI + (i + 1) * Math.PI / 6);
      ctx.closePath();
      ctx.fillStyle = i % 2 ? '#f4f1de' : '#e07a5f';
      ctx.fill();
    }
  } else if (item.kind === 'arch') {
    ctx.fillStyle = '#a34a2e';
    ctx.beginPath();
    ctx.moveTo(-u * 1.7, 0); ctx.lineTo(-u * 1.7, -u * 3.4);
    ctx.quadraticCurveTo(0, -u * 4.6, u * 1.7, -u * 3.4);
    ctx.lineTo(u * 1.7, 0); ctx.lineTo(u * 0.95, 0);
    ctx.lineTo(u * 0.95, -u * 2.9);
    ctx.quadraticCurveTo(0, -u * 3.8, -u * 0.95, -u * 2.9);
    ctx.lineTo(-u * 0.95, 0);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,200,150,0.35)';
    ctx.fillRect(-u * 1.7, -u * 3.55, u * 3.4, u * 0.3);
  } else { // rock / snowrock
    ctx.beginPath();
    ctx.moveTo(-u * 1.3, 0); ctx.lineTo(-u * 0.9, -u * 1.15);
    ctx.lineTo(-u * 0.15, -u * 1.6); ctx.lineTo(u * 0.75, -u * 1.25);
    ctx.lineTo(u * 1.35, 0);
    ctx.closePath();
    ctx.fillStyle = item.kind === 'snowrock' ? '#7d94a8' : '#8a5a44';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-u * 0.9, -u * 1.15); ctx.lineTo(-u * 0.15, -u * 1.6);
    ctx.lineTo(u * 0.35, -u * 1.05); ctx.lineTo(-u * 0.3, -u * 0.8);
    ctx.closePath();
    ctx.fillStyle = item.kind === 'snowrock' ? '#eaf6ff' : 'rgba(255,210,170,0.4)';
    ctx.fill();
  }
  ctx.restore();
}

// ------------------------------------------------------------------- karts
// Rear-view kart sprite: tyres, bodywork, spoiler, number plate, driver
// with a striped helmet, plus shield bubble / boost flames / glow aura.
function drawKart(ctx, kart, p, time, isFocus) {
  const u = p.scale; // pixels per metre
  const w = u * 2.15, h = u * 1.72;
  ctx.save();
  ctx.translate(p.x, p.y);
  // Contact shadow.
  ctx.beginPath();
  ctx.ellipse(0, -u * 0.05, w * 0.58, u * 0.24, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(10,8,24,0.38)';
  ctx.fill();
  const spin = kart.spinT > 0 ? Math.sin((1.25 - kart.spinT) * 14) * 0.5 : 0;
  ctx.rotate(kart.lean * 0.35 + spin);
  ctx.translate(0, -Math.abs(Math.sin(time * 22 + kart.id * 3)) * u * 0.02 *
    Math.min(1, kart.speed / 20));

  if (kart.glowT > 0) {
    const aura = ctx.createRadialGradient(0, -h * 0.5, 2, 0, -h * 0.5, w * 0.95);
    aura.addColorStop(0, 'rgba(255,205,90,0.55)');
    aura.addColorStop(1, 'rgba(255,160,60,0)');
    ctx.fillStyle = aura;
    ctx.fillRect(-w, -h * 1.5, w * 2, h * 1.7);
  }
  // Boost flames from twin exhausts.
  if (kart.boostT > 0 || kart.glowT > 0) {
    for (const side of [-1, 1]) {
      const flick = 0.75 + Math.sin(time * 46 + side * 2) * 0.3;
      ctx.beginPath();
      ctx.moveTo(side * w * 0.2 - u * 0.13, -u * 0.34);
      ctx.lineTo(side * w * 0.2, -u * 0.34 + u * 0.95 * flick);
      ctx.lineTo(side * w * 0.2 + u * 0.13, -u * 0.34);
      ctx.closePath();
      ctx.fillStyle = kart.glowT > 0 ? '#ffd166' : '#4cc9f0';
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(side * w * 0.2 - u * 0.06, -u * 0.34);
      ctx.lineTo(side * w * 0.2, -u * 0.34 + u * 0.55 * flick);
      ctx.lineTo(side * w * 0.2 + u * 0.06, -u * 0.34);
      ctx.closePath();
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    }
  }
  // Rear tyres with hubs; front tyres peek out at the sides.
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.roundRect(side * w * 0.34 - u * 0.24, -u * 0.78, u * 0.48, u * 0.78, u * 0.16);
    ctx.fillStyle = '#17171f';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(side * w * 0.34, -u * 0.38, u * 0.17, 0, Math.PI * 2);
    ctx.fillStyle = '#c9ced6';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(side * w * 0.34, -u * 0.38, u * 0.08, 0, Math.PI * 2);
    ctx.fillStyle = kart.color;
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(side * w * 0.47 - u * 0.15, -u * 0.55, u * 0.3, u * 0.55, u * 0.12);
    ctx.fillStyle = '#1e1e28';
    ctx.fill();
  }
  // Bodywork: main shell, side pods and accent stripe.
  ctx.beginPath();
  ctx.moveTo(-w * 0.44, -u * 0.28);
  ctx.lineTo(-w * 0.4, -u * 0.92);
  ctx.quadraticCurveTo(0, -u * 1.08, w * 0.4, -u * 0.92);
  ctx.lineTo(w * 0.44, -u * 0.28);
  ctx.quadraticCurveTo(0, -u * 0.12, -w * 0.44, -u * 0.28);
  ctx.closePath();
  ctx.fillStyle = kart.color;
  ctx.fill();
  ctx.strokeStyle = 'rgba(16,12,32,0.45)';
  ctx.lineWidth = Math.max(1, u * 0.045);
  ctx.stroke();
  ctx.fillStyle = kart.accent;
  ctx.fillRect(-w * 0.44, -u * 0.52, w * 0.88, u * 0.14);
  // Number plate.
  ctx.beginPath();
  ctx.roundRect(-u * 0.3, -u * 0.88, u * 0.6, u * 0.44, u * 0.08);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#232946';
  ctx.stroke();
  if (u > 13) {
    ctx.fillStyle = '#232946';
    ctx.font = `900 ${u * 0.36}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(kart.number), 0, -u * 0.65);
  }
  // Driver: suit shoulders, arms to the wheel, striped helmet.
  ctx.beginPath();
  ctx.ellipse(0, -u * 1.02, u * 0.42, u * 0.34, 0, Math.PI, 0);
  ctx.fillStyle = kart.accent;
  ctx.fill();
  ctx.strokeStyle = kart.accent;
  ctx.lineWidth = u * 0.17;
  ctx.beginPath();
  ctx.moveTo(-u * 0.36, -u * 1.05); ctx.lineTo(-u * 0.52, -u * 0.82);
  ctx.moveTo(u * 0.36, -u * 1.05); ctx.lineTo(u * 0.52, -u * 0.82);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -u * 1.38, u * 0.34, 0, Math.PI * 2);
  ctx.fillStyle = kart.color;
  ctx.fill();
  ctx.strokeStyle = 'rgba(16,12,32,0.4)';
  ctx.lineWidth = Math.max(1, u * 0.04);
  ctx.stroke();
  ctx.beginPath(); // helmet centre stripe
  ctx.ellipse(0, -u * 1.38, u * 0.13, u * 0.34, 0, 0, Math.PI * 2);
  ctx.fillStyle = kart.accent;
  ctx.fill();
  ctx.beginPath(); // visor hint at the helmet's lower edge
  ctx.ellipse(0, -u * 1.24, u * 0.27, u * 0.1, 0, 0, Math.PI);
  ctx.fillStyle = 'rgba(20,24,44,0.55)';
  ctx.fill();
  // Spoiler on twin struts above the body.
  ctx.fillStyle = '#232946';
  ctx.fillRect(-w * 0.3, -u * 1.32, u * 0.1, u * 0.42);
  ctx.fillRect(w * 0.3 - u * 0.1, -u * 1.32, u * 0.1, u * 0.42);
  ctx.beginPath();
  ctx.roundRect(-w * 0.5, -u * 1.5, w, u * 0.2, u * 0.07);
  ctx.fillStyle = kart.color;
  ctx.fill();
  ctx.strokeStyle = 'rgba(16,12,32,0.45)';
  ctx.stroke();
  ctx.fillStyle = kart.accent;
  ctx.fillRect(-w * 0.5, -u * 1.5, w, u * 0.07);
  // Shield bubble.
  if (kart.shieldT > 0) {
    ctx.beginPath();
    ctx.ellipse(0, -h * 0.48, w * 0.66, h * 0.62, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(120,220,255,0.16)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(160,235,255,0.8)';
    ctx.lineWidth = Math.max(1.4, u * 0.05);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(-w * 0.3, -h * 0.78, w * 0.16, h * 0.12, -0.6, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fill();
  }
  ctx.restore();

  // Rival name plate so the pack reads as named competitors.
  if (!isFocus && p.forward < 85 && u > 8) {
    const label = `${kart.place}. ${kart.name}`;
    ctx.font = `700 ${Math.max(11, Math.min(17, u * 0.3))}px system-ui, sans-serif`;
    const tw = ctx.measureText(label).width + 14;
    const lx = p.x - tw / 2, ly = p.y - h - u * 0.62;
    ctx.beginPath();
    ctx.roundRect(lx, ly, tw, Math.max(17, u * 0.42), 8);
    ctx.fillStyle = 'rgba(18,16,38,0.72)';
    ctx.fill();
    ctx.fillStyle = kart.color;
    ctx.fillRect(lx + 5, ly + 4, 4, Math.max(9, u * 0.42 - 8));
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, p.x + 3, ly + Math.max(17, u * 0.42) / 2 + 0.5);
  }
}

// ------------------------------------------------------------- track props
// Rotating ? item boxes hovering over the road.
function drawItemBox(ctx, p, time, seedSpin) {
  const u = p.scale;
  const bob = Math.sin(time * 2.6 + seedSpin) * u * 0.14;
  const size = u * 1.05;
  const squash = 0.72 + Math.abs(Math.sin(time * 2.2 + seedSpin)) * 0.28;
  ctx.save();
  ctx.translate(p.x, p.y - u * 1.15 + bob);
  ctx.beginPath();
  ctx.ellipse(0, u * 1.1 - bob, size * 0.55, u * 0.16, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(10,8,24,0.3)';
  ctx.fill();
  ctx.scale(squash, 1);
  const grad = ctx.createLinearGradient(-size / 2, -size / 2, size / 2, size / 2);
  grad.addColorStop(0, '#ffe29a');
  grad.addColorStop(0.55, '#ffb347');
  grad.addColorStop(1, '#ff7b6b');
  ctx.beginPath();
  ctx.roundRect(-size / 2, -size / 2, size, size, size * 0.18);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = '#fff6dd';
  ctx.lineWidth = Math.max(1.4, u * 0.07);
  ctx.stroke();
  ctx.fillStyle = '#7a2d1a';
  ctx.font = `900 ${size * 0.72}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', 0, size * 0.04);
  ctx.restore();
}

function drawSlick(ctx, p) {
  const u = p.scale;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, u * 1.15, u * 0.34, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(24,18,54,0.88)';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(p.x - u * 0.35, p.y - u * 0.07, u * 0.42, u * 0.12, -0.3, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(150,130,255,0.5)';
  ctx.fill();
}

function drawSeeker(ctx, p, time) {
  const u = p.scale;
  const y = p.y - u * 0.95 + Math.sin(time * 9) * u * 0.08;
  const glow = ctx.createRadialGradient(p.x, y, 1, p.x, y, u * 0.85);
  glow.addColorStop(0, 'rgba(190,255,150,0.9)');
  glow.addColorStop(1, 'rgba(120,255,140,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(p.x - u * 0.85, y - u * 0.85, u * 1.7, u * 1.7);
  ctx.beginPath();
  ctx.arc(p.x, y, u * 0.3, 0, Math.PI * 2);
  ctx.fillStyle = '#eaffb0';
  ctx.fill();
  // Fluttering wings.
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(p.x + side * u * 0.34, y - u * 0.16, u * 0.3, u * 0.13,
      side * (0.7 + Math.sin(time * 34) * 0.35), 0, Math.PI * 2);
    ctx.fill();
  }
}

// Particles live in screen space, spawned by main.js from sim events and
// drift/boost states. Each: {x,y,vx,vy,life,maxLife,size,color,gravity}.
export function drawParticles(ctx, particles) {
  for (const pt of particles) {
    const f = clamp(pt.life / pt.maxLife, 0, 1);
    ctx.globalAlpha = f;
    ctx.fillStyle = pt.color;
    if (pt.rect) {
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(pt.rot || 0);
      ctx.fillRect(-pt.size / 2, -pt.size / 4, pt.size, pt.size / 2);
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size * (0.5 + f * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

export function stepParticles(particles, dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const pt = particles[i];
    pt.life -= dt;
    if (pt.life <= 0) { particles.splice(i, 1); continue; }
    pt.vy += (pt.gravity || 0) * dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    if (pt.rot !== undefined) pt.rot += (pt.vr || 0) * dt;
  }
}

// ------------------------------------------------------------------- scene
// Draw the whole 3D-ish scene. focusKart is who the camera follows (the
// player, or the demo driver on the title screen).
export function drawScene(ctx, state, cam, focusKart, time) {
  const track = state.track;
  ctx.save();
  if (cam.shake > 0) {
    ctx.translate(
      Math.sin(time * 71) * cam.shake * 7,
      Math.cos(time * 83) * cam.shake * 5);
  }
  drawSky(ctx, state, cam, time);
  drawGround(ctx, state);
  drawRoad(ctx, state, cam, focusKart);
  drawGantry(ctx, state, cam, focusKart, time);
  drawShortcutSign(ctx, state, cam, focusKart);

  // Everything standing on the world, painter-sorted far to near. Rivals
  // closer than ~6.5 m and scenery closer than ~9 m are culled so nothing
  // ever fills the screen as a giant clipped sprite.
  const drawables = [];
  const lapBase = Math.floor(Math.max(0, focusKart.s) / track.length) * track.length;
  for (const item of track.scenery) {
    for (const lap of [lapBase, lapBase + track.length]) {
      const s = lap + item.s;
      if (s < cam.s + 9 || s > cam.s + 300) continue;
      const p = projectTrackPoint(cam, track, s, item.d);
      if (p && p.forward >= 9) {
        drawables.push({ forward: p.forward, draw: () => drawSceneryItem(ctx, item, p, track.theme, time) });
      }
    }
  }
  for (const box of state.boxes) {
    if (!box.active) continue;
    for (const lap of [lapBase, lapBase + track.length]) {
      const s = lap + box.s;
      if (s < cam.s + 4 || s > cam.s + 280) continue;
      const p = projectTrackPoint(cam, track, s, box.d);
      if (p) drawables.push({ forward: p.forward, draw: () => drawItemBox(ctx, p, time, box.spin) });
    }
  }
  for (const slick of state.slicks) {
    const p = projectTrackPoint(cam, track, slick.s, slick.d);
    if (p && p.forward > 3) drawables.push({ forward: p.forward, draw: () => drawSlick(ctx, p) });
  }
  for (const seeker of state.seekers) {
    const p = projectTrackPoint(cam, track, seeker.s, seeker.d);
    if (p && p.forward > 3) drawables.push({ forward: p.forward, draw: () => drawSeeker(ctx, p, time) });
  }
  for (const kart of state.karts) {
    if (kart === focusKart) continue;
    const p = projectTrackPoint(cam, track, kart.s, kart.d);
    if (p && p.forward >= 6.5 && p.forward < 320 && p.y < VIEW_H + 40) {
      drawables.push({ forward: p.forward, draw: () => drawKart(ctx, kart, p, time, false) });
    }
  }
  drawables.sort((a, b) => b.forward - a.forward);
  for (const d of drawables) d.draw();

  // The focus kart last, always fully in frame above the bottom HUD.
  const fp = projectTrackPoint(cam, track, focusKart.s, focusKart.d);
  if (fp) drawKart(ctx, focusKart, fp, time, true);

  // Warm festival haze toward the horizon for depth.
  const haze = ctx.createLinearGradient(0, HORIZON - 60, 0, HORIZON + 130);
  haze.addColorStop(0, 'rgba(255,180,120,0)');
  haze.addColorStop(0.55, track.theme.fog);
  haze.addColorStop(1, 'rgba(255,180,120,0)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, HORIZON - 60, VIEW_W, 190);
  ctx.restore();
  return fp;
}
