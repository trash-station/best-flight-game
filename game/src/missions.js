// Missions: three different goals over the same archipelago, with scoring,
// fuel pressure and landing discipline. A mission is a small state machine the
// main loop drives once per step.
import { MISSIONS, RINGS, STRIPS, SCORE } from './config.js';
import { stripProgress } from './terrain.js';

export function freshMission(missionId) {
  const def = MISSIONS.find((m) => m.id === missionId) || MISSIONS[0];
  return {
    def,
    ringsPassed: 0,
    landingsDone: 0,
    nextStrip: 0, // index into STRIPS for Island Hop / delivery landing
    score: 0,
    time: 0,
    timeLeft: def.timeLimit,
    complete: false,
    message: '',
    messageAt: 0,
    best: 0,
  };
}

function flash(m, text) {
  m.message = text;
  m.messageAt = m.time;
}

/** Distance from the plane to the current target (ring or strip). */
export function targetOf(m, p) {
  if (m.def.rings > 0 && m.ringsPassed < m.def.rings) {
    const r = RINGS[m.ringsPassed];
    return { kind: 'ring', x: r.x, y: r.y, z: r.z, label: `RING ${m.ringsPassed + 1}/${m.def.rings}` };
  }
  if (m.def.landings > 0) {
    const strip = STRIPS[m.nextStrip];
    return { kind: 'strip', x: strip.x, y: 60, z: strip.z, label: `LAND: ${strip.name.toUpperCase()}`, strip };
  }
  return null;
}

function ringDistance(p, r) {
  const dx = p.x - r.x;
  const dy = p.y - r.y;
  const dz = p.z - r.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/**
 * Advance the mission one step. Returns an event: 'ring', 'landed', 'complete',
 * 'out-of-fuel', 'time-up' or ''.
 */
export function stepMission(m, p, dt) {
  if (m.complete) return '';
  m.time += dt;
  if (m.def.timeLimit > 0) {
    m.timeLeft = m.def.timeLimit - m.time;
    if (m.timeLeft <= 0) {
      m.timeLeft = 0;
      return 'time-up';
    }
  }

  // Ring check: inside the ring's sphere while crossing its plane counts.
  if (m.def.rings > 0 && m.ringsPassed < m.def.rings) {
    const r = RINGS[m.ringsPassed];
    if (ringDistance(p, r) < r.r) {
      m.ringsPassed += 1;
      m.score += SCORE.ring;
      flash(m, `RING ${m.ringsPassed}/${m.def.rings}  +${SCORE.ring}`);
      if (m.ringsPassed >= m.def.rings && m.def.landings === 0) {
        const bonus = Math.max(0, Math.round((300 - m.time) * SCORE.timeBonusPerSecond));
        m.score += bonus;
        m.complete = true;
        flash(m, `COURSE COMPLETE  +${bonus} time bonus`);
        return 'complete';
      }
      return 'ring';
    }
  }

  // Landing check is reported by the flight model; here we score it.
  if (p.landed && !m.complete) {
    const strip = STRIPS[m.nextStrip];
    const prog = stripProgress(strip, p.x, p.z);
    const centred = Math.abs(prog.across) < strip.width / 4;
    const bonus = centred ? SCORE.perfectLandingBonus : 0;
    m.landingsDone += 1;
    m.score += SCORE.landing + bonus;
    flash(m, centred ? `PERFECT LANDING  +${SCORE.landing + bonus}` : `LANDED  +${SCORE.landing}`);
    if (m.landingsDone >= m.def.landings) {
      const bonusTime = Math.max(0, Math.round((600 - m.time) * SCORE.timeBonusPerSecond));
      m.score += bonusTime;
      m.complete = true;
      flash(m, `MISSION COMPLETE  +${bonusTime} time bonus`);
      return 'complete';
    }
    // Next leg: refuel part-way and roll to the next strip.
    m.nextStrip = (m.nextStrip + 1) % STRIPS.length;
    p.fuel = Math.max(p.fuel, 60);
    resetForNextLeg(p, STRIPS[m.nextStrip]);
    return 'landed';
  }

  if (p.fuel <= 0 && p.airborne) {
    return 'out-of-fuel';
  }
  return '';
}

/** Put the plane back on the next strip after a scored landing (Island Hop). */
export function resetForNextLeg(p, strip) {
  const rad = (strip.heading * Math.PI) / 180;
  p.x = strip.x - Math.sin(rad) * (strip.length / 2 - 30);
  p.z = strip.z + Math.cos(rad) * (strip.length / 2 - 30);
  p.heading = rad;
  p.pitch = 0;
  p.roll = 0;
  p.speed = 0;
  p.throttle = 0;
  p.airborne = false;
  p.landed = false;
  p.crashed = false;
  p.y = 0; // stepFlight re-grounds it on the next step
}
