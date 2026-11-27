// HUD and screens: every instrument, gauge and menu is drawn on the canvas,
// so the screenshots show exactly what a player sees — altitude, speed and
// heading on the HUD, throttle and fuel, an artificial horizon, and a compass.
import { FONT, MISSIONS, PALETTE, RINGS, STRIPS } from './config.js';
import { targetOf } from './missions.js';

const TAU = Math.PI * 2;

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = PALETTE.panel;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
}

function label(ctx, text, x, y, size, color, align = 'left') {
  ctx.fillStyle = color || PALETTE.hudText;
  ctx.font = `600 ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, x, y);
}

function value(ctx, text, x, y, size, color, align = 'left') {
  ctx.fillStyle = color || PALETTE.hudText;
  ctx.font = `700 ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, x, y);
}

function compassPoint(deg) {
  const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return names[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

function bar(ctx, x, y, w, h, frac, color, bg) {
  ctx.fillStyle = bg || 'rgba(255,255,255,0.18)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 4);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, Math.max(0, w * Math.min(1, frac)), h, 4);
  ctx.fill();
}

/** Artificial horizon: a round gauge with a sky/ground split that rolls and pitches. */
export function drawArtificialHorizon(ctx, x, y, r, roll, pitch) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.clip();
  ctx.translate(x, y);
  ctx.rotate(-roll);
  const pitchPx = Math.max(-r, Math.min(r, pitch * r * 1.6));
  ctx.fillStyle = '#3f7fc4';
  ctx.fillRect(-r, -r - pitchPx, r * 2, r + pitchPx);
  ctx.fillStyle = '#8a5a34';
  ctx.fillRect(-r, pitchPx, r * 2, r - pitchPx + 1);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-r, pitchPx);
  ctx.lineTo(r, pitchPx);
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.stroke();
  // Fixed wings marker.
  ctx.fillStyle = '#ffd23d';
  ctx.beginPath();
  ctx.moveTo(x - 4, y);
  ctx.lineTo(x + 4, y);
  ctx.lineTo(x, y + 5);
  ctx.closePath();
  ctx.fill();
}

function drawGauge(ctx, x, y, r, labelText, needleFrac, ticks) {
  ctx.fillStyle = 'rgba(10, 10, 24, 0.85)';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#8b93a3';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = '#eef1f5';
  ctx.lineWidth = 1.5;
  for (const t of ticks) {
    const a = (-0.75 + t * 1.5) * Math.PI;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * (r - 8), y + Math.sin(a) * (r - 8));
    ctx.lineTo(x + Math.cos(a) * (r - 2), y + Math.sin(a) * (r - 2));
    ctx.stroke();
  }
  const na = (-0.75 + Math.max(0, Math.min(1, needleFrac)) * 1.5) * Math.PI;
  ctx.strokeStyle = '#ffd23d';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + Math.cos(na) * (r - 10), y + Math.sin(na) * (r - 10));
  ctx.stroke();
  label(ctx, labelText, x, y + r + 16, 11, '#c8cdd8', 'center');
}

/** The full in-flight HUD. `s` carries plane, mission, view, time, best. */
export function drawHud(ctx, W, H, s) {
  const p = s.plane;
  const m = s.mission;
  const altFt = Math.max(0, Math.round(p.y * 3.28));
  const spdKt = Math.round(p.speed * 1.94);
  const hdgDeg = Math.round((((p.heading * 180) / Math.PI) % 360) + 360) % 360;

  // Top-left: the three numbers the bounty asks for, always visible.
  panel(ctx, 16, 14, 250, 92);
  label(ctx, 'ALT', 30, 38, 12, '#c8cdd8');
  value(ctx, `${altFt.toLocaleString()} ft`, 30, 64, 22);
  label(ctx, 'SPD', 150, 38, 12, '#c8cdd8');
  value(ctx, `${spdKt} kt`, 150, 64, 22, spdKt < 60 && p.airborne ? PALETTE.hudRed : PALETTE.hudText);
  label(ctx, 'HDG', 30, 96, 12, '#c8cdd8');
  value(ctx, `${String(hdgDeg).padStart(3, '0')}° ${compassPoint(hdgDeg)}`, 80, 96, 18);

  // Top-centre: heading tape.
  panel(ctx, W / 2 - 130, 14, 260, 34);
  ctx.save();
  ctx.beginPath();
  ctx.rect(W / 2 - 130, 14, 260, 34);
  ctx.clip();
  for (let d = -60; d <= 60; d += 15) {
    const deg = hdgDeg + d;
    const x = W / 2 + d * 1.9;
    const norm = ((deg % 360) + 360) % 360;
    ctx.strokeStyle = '#eef1f5';
    ctx.lineWidth = d % 45 === 0 ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x, 22);
    ctx.lineTo(x, d % 45 === 0 ? 34 : 28);
    ctx.stroke();
    if (d % 45 === 0) label(ctx, String(norm).padStart(3, '0'), x, 46, 10, '#eef1f5', 'center');
  }
  ctx.restore();
  ctx.fillStyle = PALETTE.hudAmber;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 6, 14);
  ctx.lineTo(W / 2 + 6, 14);
  ctx.lineTo(W / 2, 24);
  ctx.closePath();
  ctx.fill();

  // Top-right: mission, score, objective, timer/best (right column on its own row).
  panel(ctx, W - 266, 14, 250, 92);
  label(ctx, m.def.name, W - 252, 38, 13, PALETTE.hudAmber);
  value(ctx, `SCORE ${m.score.toLocaleString()}`, W - 252, 64, 20);
  const target = targetOf(m, p);
  label(ctx, target ? target.label : '—', W - 252, 88, 12, '#c8cdd8');
  if (m.def.timeLimit > 0) {
    const t = Math.max(0, Math.ceil(m.timeLeft));
    value(ctx, `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, W - 30, 88, 15, t < 30 ? PALETTE.hudRed : PALETTE.hudText, 'right');
  } else {
    label(ctx, `BEST ${s.best.toLocaleString()}`, W - 30, 88, 12, '#c8cdd8', 'right');
  }

  // Bottom row: throttle/fuel, attitude, hints — the cockpit dashboard
  // replaces this row in cockpit view, so it is skipped there.
  if (s.view !== 'cockpit') {
    // Bottom-left: throttle and fuel.
    panel(ctx, 16, H - 118, 170, 102);
    label(ctx, 'THROTTLE', 30, H - 94, 11, '#c8cdd8');
    bar(ctx, 30, H - 84, 142, 12, p.throttle, p.throttle > 0.85 ? PALETTE.hudRed : PALETTE.hudGreen);
    label(ctx, 'FUEL', 30, H - 56, 11, '#c8cdd8');
    bar(ctx, 30, H - 46, 142, 12, p.fuel / 100, p.fuel < 20 ? PALETTE.hudRed : PALETTE.hudAmber);
    value(ctx, `${Math.round(p.fuel)}%`, 30, H - 26, 13, p.fuel < 20 ? PALETTE.hudRed : PALETTE.hudText);

    // Bottom-centre: artificial horizon + trim readouts.
    panel(ctx, W / 2 - 90, H - 118, 180, 102);
    drawArtificialHorizon(ctx, W / 2 - 48, H - 67, 34, p.roll, p.pitch);
    label(ctx, 'PITCH', W / 2 + 4, H - 92, 11, '#c8cdd8');
    value(ctx, `${Math.round((p.pitch * 180) / Math.PI)}°`, W / 2 + 4, H - 72, 16);
    label(ctx, 'BANK', W / 2 + 4, H - 50, 11, '#c8cdd8');
    value(ctx, `${Math.round((p.roll * 180) / Math.PI)}°`, W / 2 + 4, H - 30, 16);

    // Bottom-right: view + hints.
    panel(ctx, W - 226, H - 118, 210, 102);
    label(ctx, s.view === 'cockpit' ? 'COCKPIT VIEW' : 'CHASE VIEW', W - 212, H - 94, 11, PALETTE.hudAmber);
    label(ctx, 'W/S throttle · A/D turn', W - 212, H - 72, 11, '#c8cdd8');
    label(ctx, '↑/↓ pitch · C camera', W - 212, H - 54, 11, '#c8cdd8');
    label(ctx, 'P pause · M sound · R restart', W - 212, H - 36, 11, '#c8cdd8');
  }

  // Centre: arrow toward the next target when it is off the flight path.
  if (target && !p.crashed) {
    const dx = target.x - p.x;
    const dz = target.z - p.z;
    const dist = Math.round(Math.sqrt(dx * dx + dz * dz + (target.y - p.y) ** 2));
    const ang = Math.atan2(dx, -dz) - p.heading;
    const ax = W / 2 + Math.sin(ang) * 150;
    const ay = H / 2 - 90 + -Math.cos(ang) * 60;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(ang);
    ctx.fillStyle = PALETTE.ringNext;
    ctx.beginPath();
    ctx.moveTo(0, -16);
    ctx.lineTo(12, 10);
    ctx.lineTo(-12, 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    label(ctx, `${target.label} · ${dist}m`, W / 2, H / 2 - 118, 14, PALETTE.ringNext, 'center');
  }

  // Flash message (ring scored, landing, warnings).
  if (m.message && s.time - m.messageAt < 2.6) {
    const alpha = Math.min(1, (2.6 - (s.time - m.messageAt)) / 0.8);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `700 30px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(10,10,24,0.8)';
    ctx.strokeText(m.message, W / 2, 150);
    ctx.fillStyle = '#ffd23d';
    ctx.fillText(m.message, W / 2, 150);
    ctx.restore();
  }

  // Warnings.
  if (p.stallWarn && p.airborne && !p.crashed) {
    const blink = Math.sin(s.time * 10) > 0;
    if (blink) {
      ctx.font = `700 26px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = PALETTE.hudRed;
      ctx.fillText('STALL! — THROTTLE UP', W / 2, 190);
    }
  }
  if (p.fuel < 20 && p.fuel > 0 && !p.crashed) {
    ctx.font = `700 20px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.hudRed;
    ctx.fillText('LOW FUEL', W / 2, 216);
  }
  if (p.fuel <= 0 && !p.crashed) {
    ctx.font = `700 22px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.hudRed;
    ctx.fillText('FUEL EMPTY — FIND A FIELD', W / 2, 190);
  }
}

/** Cockpit dashboard: lit gauges across the bottom of the screen. */
export function drawCockpitPanel(ctx, W, H, s) {
  const p = s.plane;
  const y0 = H - 150;
  ctx.fillStyle = 'rgba(12, 10, 22, 0.92)';
  ctx.fillRect(0, y0, W, 150);
  ctx.fillStyle = '#2a2438';
  ctx.fillRect(0, y0, W, 6);
  const spdKt = Math.round(p.speed * 1.94);
  const altFt = Math.round(p.y * 3.28);
  drawGauge(ctx, 150, y0 + 62, 44, 'AIRSPEED kt', spdKt / 260, [0, 0.25, 0.5, 0.75, 1]);
  drawArtificialHorizon(ctx, 300, y0 + 62, 44, p.roll, p.pitch);
  label(ctx, 'ATTITUDE', 300, y0 + 128, 11, '#c8cdd8', 'center');
  drawGauge(ctx, 450, y0 + 62, 44, 'ALT ft', Math.min(1, altFt / 9000), [0, 0.25, 0.5, 0.75, 1]);
  // Compass strip.
  const hdgDeg = Math.round((((p.heading * 180) / Math.PI) % 360) + 360) % 360;
  ctx.save();
  ctx.beginPath();
  ctx.rect(560, y0 + 26, 300, 72);
  ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.fillRect(560, y0 + 26, 300, 72);
  for (let d = -90; d <= 90; d += 10) {
    const deg = hdgDeg + d;
    const x = 710 + d * 1.6;
    const norm = ((deg % 360) + 360) % 360;
    ctx.strokeStyle = '#eef1f5';
    ctx.beginPath();
    ctx.moveTo(x, y0 + 40);
    ctx.lineTo(x, d % 30 === 0 ? y0 + 58 : y0 + 50);
    ctx.stroke();
    if (d % 30 === 0) label(ctx, String(norm).padStart(3, '0'), x, y0 + 76, 10, '#eef1f5', 'center');
  }
  ctx.restore();
  ctx.fillStyle = PALETTE.hudAmber;
  ctx.beginPath();
  ctx.moveTo(704, y0 + 26);
  ctx.lineTo(716, y0 + 26);
  ctx.lineTo(710, y0 + 38);
  ctx.closePath();
  ctx.fill();
  label(ctx, 'COMPASS', 710, y0 + 118, 11, '#c8cdd8', 'center');
  // Fuel + throttle on the right.
  label(ctx, 'FUEL', 920, y0 + 40, 11, '#c8cdd8');
  bar(ctx, 920, y0 + 48, 180, 12, p.fuel / 100, p.fuel < 20 ? PALETTE.hudRed : PALETTE.hudAmber);
  label(ctx, 'THR', 920, y0 + 80, 11, '#c8cdd8');
  bar(ctx, 920, y0 + 88, 180, 12, p.throttle, PALETTE.hudGreen);
  value(ctx, `${Math.round(p.fuel)}%`, 1120, y0 + 62, 14);
}

/** Title screen mission cards; returns the clickable rects for the main loop. */
export function drawTitle(ctx, W, H, best) {
  ctx.fillStyle = 'rgba(12, 8, 28, 0.45)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.font = `800 64px ${FONT}`;
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(10, 8, 24, 0.85)';
  ctx.strokeText('SUNSET RING RUN', W / 2, 120);
  const grad = ctx.createLinearGradient(0, 70, 0, 130);
  grad.addColorStop(0, '#ffe9a8');
  grad.addColorStop(1, '#ff8c2e');
  ctx.fillStyle = grad;
  ctx.fillText('SUNSET RING RUN', W / 2, 120);
  ctx.font = `600 20px ${FONT}`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText('A prop-plane flight over the islands at sunset — thread the rings, mind the volcano.', W / 2, 156);
  if (best > 0) {
    ctx.font = `700 18px ${FONT}`;
    ctx.fillStyle = '#ffd23d';
    ctx.fillText(`BEST SCORE  ${best.toLocaleString()}`, W / 2, 186);
  }

  const cards = [];
  const cw = 360;
  const ch = 170;
  const gap = 24;
  const x0 = W / 2 - (cw * 3 + gap * 2) / 2;
  const y0 = 230;
  MISSIONS.forEach((m, i) => {
    const x = x0 + i * (cw + gap);
    const hover = false;
    ctx.fillStyle = hover ? 'rgba(40, 32, 70, 0.92)' : 'rgba(16, 14, 32, 0.78)';
    ctx.beginPath();
    ctx.roundRect(x, y0, cw, ch, 14);
    ctx.fill();
    ctx.strokeStyle = '#ff8c2e';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffb347';
    ctx.font = `800 15px ${FONT}`;
    ctx.fillText(`MISSION ${i + 1} — press ${i + 1}`, x + 22, y0 + 34);
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 26px ${FONT}`;
    ctx.fillText(m.name, x + 22, y0 + 68);
    ctx.fillStyle = '#ffd23d';
    ctx.font = `600 15px ${FONT}`;
    ctx.fillText(m.tag, x + 22, y0 + 94);
    ctx.fillStyle = '#c8cdd8';
    ctx.font = `400 14px ${FONT}`;
    wrapText(ctx, m.blurb, x + 22, y0 + 118, cw - 44, 19);
    cards.push({ x, y: y0, w: cw, h: ch, mission: m.id });
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = `600 17px ${FONT}`;
  ctx.fillText('W/S throttle · A/D turn · ↑/↓ pitch · C camera · P pause · M sound', W / 2, 600);
  ctx.fillStyle = '#ffd23d';
  ctx.font = `700 22px ${FONT}`;
  ctx.fillText('Click a mission, or press 1 / 2 / 3, then ENTER to fly', W / 2, 636);
  ctx.fillStyle = '#c8cdd8';
  ctx.font = `400 14px ${FONT}`;
  ctx.fillText('Landings count only when slow, level and aligned with a strip. Fuel is real. The volcano is taller than it looks.', W / 2, 670);
  return cards;
}

function wrapText(ctx, text, x, y, maxW, lineH) {
  const words = text.split(' ');
  let line = '';
  let yy = y;
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, yy);
      line = w;
      yy += lineH;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, x, yy);
}

export function drawPause(ctx, W, H) {
  ctx.fillStyle = 'rgba(12, 8, 28, 0.55)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.font = `800 52px ${FONT}`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText('PAUSED', W / 2, H / 2 - 10);
  ctx.font = `600 20px ${FONT}`;
  ctx.fillStyle = '#ffd23d';
  ctx.fillText('Press P to keep flying', W / 2, H / 2 + 30);
}

export function drawEnd(ctx, W, H, title, lines, best, isBest) {
  ctx.fillStyle = 'rgba(12, 8, 28, 0.6)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 280, H / 2 - 150, 560, 300);
  ctx.textAlign = 'center';
  ctx.font = `800 44px ${FONT}`;
  ctx.fillStyle = '#ffd23d';
  ctx.fillText(title, W / 2, H / 2 - 84);
  ctx.font = `600 19px ${FONT}`;
  ctx.fillStyle = '#ffffff';
  lines.forEach((line, i) => ctx.fillText(line, W / 2, H / 2 - 40 + i * 30));
  if (isBest) {
    ctx.font = `700 18px ${FONT}`;
    ctx.fillStyle = '#7dff9a';
    ctx.fillText('★ NEW BEST SCORE ★', W / 2, H / 2 + 56);
  } else {
    ctx.font = `600 16px ${FONT}`;
    ctx.fillStyle = '#c8cdd8';
    ctx.fillText(`Best score: ${best.toLocaleString()}`, W / 2, H / 2 + 56);
  }
  ctx.font = `600 17px ${FONT}`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText('R — fly again · T — choose another mission', W / 2, H / 2 + 96);
}
