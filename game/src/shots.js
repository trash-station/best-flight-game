// Screenshot scenes behind ?shot=start|play|land|end&seed=N. Each scene plays
// the real rules forward from a fresh world for a fixed number of steps, steered
// by a simple autopilot (turn toward the next ring, hold a target altitude, keep
// the throttle at cruise), so the frame is what a short game really looks like
// and the same seed always gives the same frame.
import { STEP } from './config.js';
import { stepFlight } from './plane.js';
import { stepMission, targetOf } from './missions.js';
import { heightAt, stripProgress } from './terrain.js';

const SAMPLE = 1 / 30;

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

/** Bank toward a point in proportion to the heading error, so the turn eases
 *  off as the bearing lines up instead of overshooting it in S-turns. */
function steerHeadingSmooth(p, tx, tz, ctl, gain) {
  const dx = tx - p.x;
  const dz = tz - p.z;
  const dist = Math.hypot(dx, dz);
  const wantHeading = Math.atan2(dx, -dz);
  const diff = angleDiff(wantHeading, p.heading);
  ctl.bankTarget = Math.abs(diff) < 0.015 ? 0 : clamp(diff * (gain || 2.5), -0.9, 0.9);
  return { dist, diff };
}

/**
 * Follow a straight line (a point on it + a heading) with a lookahead: the
 * desired heading points at a spot `look` ahead on the line, so the plane
 * converges onto the line smoothly and then tracks it. Steering at a fixed
 * point instead makes the plane chase a bearing that spins faster than it
 * can turn, and it circles the point forever — the failure the earlier
 * autopilot hit twice. A line's lookahead point moves with the plane, so
 * there is nothing to circle.
 */
function followLine(p, linePoint, lineHeading, look, ctl, gain) {
  const dx = p.x - linePoint.x;
  const dz = p.z - linePoint.z;
  const fwdX = Math.sin(lineHeading);
  const fwdZ = -Math.cos(lineHeading);
  const rightX = Math.cos(lineHeading);
  const rightZ = Math.sin(lineHeading);
  const along = dx * fwdX + dz * fwdZ;
  const across = dx * rightX + dz * rightZ;
  const wantHeading = lineHeading + Math.atan2(-across, look);
  const diff = angleDiff(wantHeading, p.heading);
  ctl.bankTarget = Math.abs(diff) < 0.015 ? 0 : clamp(diff * (gain || 2.5), -0.9, 0.9);
  return { along, across, diff };
}

/** Binary pitch toward a target altitude (rings, climb-out). */
function pitchToward(p, wantAlt, ctl, band) {
  const altErr = wantAlt - p.y;
  const altBand = band !== undefined ? band : 20;
  if (altErr > altBand) ctl.pitchUp = true;
  else if (altErr < -altBand) ctl.pitchDown = true;
}

/** Nudge the throttle lever toward a setting. */
function throttleHold(p, target, ctl) {
  if (p.throttle < target - 0.02) ctl.throttleUp = true;
  if (p.throttle > target + 0.02) ctl.throttleDown = true;
}

/**
 * Track a target altitude: climb firmly only when below the terrain floor,
 * descend firmly when above the target, and fly LEVEL in between. Flying
 * level below a descending glide slope lets the slope come down to meet
 * the plane; climbing instead balloons it over the strip — the go-around
 * the earlier symmetric law caused.
 */
function pitchTrack(p, wantAlt, floorAlt, ctl) {
  if (p.y < floorAlt) ctl.pitchTarget = clamp((floorAlt - p.y) * 0.06, 0, 0.12);
  else if (p.y > wantAlt) ctl.pitchTarget = clamp((wantAlt - p.y) * 0.06, -0.15, 0);
  else ctl.pitchTarget = 0;
}

/**
 * Land on a strip, the way a careful pilot does it: fly a traffic pattern
 * out to a point 800 units behind the strip, on its axis, at the glide-slope
 * altitude; come back along the centreline; then ride the slope down slow
 * and level. A landing counts only when slow (<46), level (|pitch| < 0.18,
 * |roll| < 0.25), aligned (<0.26 rad) and sinking gently (descent < 9) — so
 * the final leg uses an exact analog pitch (clamped to ±0.15) instead of
 * the full ±0.6, and the plane stops steering inside the last 80 units so
 * the wings are level at touchdown. If it overflies the strip it goes
 * around and flies the pattern again.
 *
 * Two lessons from the earlier autopilot are built in here. First, the
 * pattern points are FAR away: steering at a near point makes the plane
 * chase a bearing that spins faster than it can turn, and it circles the
 * point forever. Second, the switch to final is judged on the runway
 * centreline, not on distance to the strip.
 */
function autopilotLanding(p, target, ctl) {
  const strip = target.strip;
  const sRad = (strip.heading * Math.PI) / 180;
  const fwd = { x: Math.sin(sRad), z: -Math.cos(sRad) };
  const stripGround = heightAt(strip.x, strip.z);
  const prog = stripProgress(strip, p.x, p.z);
  const dist = Math.hypot(strip.x - p.x, strip.z - p.z);
  const headDiff = Math.abs(angleDiff(sRad, p.heading));

  // Phase state lives on the plane: 'fix' (pattern) or 'final'. Initialise it
  // on the first landing call, not only when parked: after the ring course
  // the plane is already airborne, and an uninitialised pattern leg sends
  // it down the wrong leg of the pattern.
  if (p.patternLeg === undefined || !p.airborne) { p.apprPhase = 'fix'; p.patternLeg = 0; }
  const slopeAlt = stripGround + Math.max(0.5, dist * 0.075);
  const linedUp =
    p.patternLeg === 1 && prog.along < -150 && Math.abs(prog.across) < 200 && headDiff < 0.3;
  if (p.apprPhase === 'final') {
    if (prog.along > 80 || headDiff > 0.5) { p.apprPhase = 'fix'; p.patternLeg = 0; }
  } else if (p.airborne && linedUp) {
    p.apprPhase = 'final';
  }

  if (p.apprPhase === 'final') {
    // Final: ride the slope down along the centreline, aiming 300 units
    // ahead on it. Stop steering inside 80 units so the wings are level at
    // touchdown; the heading is already set by then.
    if (dist > 80) followLine(p, strip, sRad, 300, ctl, 2.5);
    else ctl.bankTarget = 0;
    const wantAlt = stripGround + Math.max(0.5, dist * 0.075);
    pitchTrack(p, wantAlt, stripGround, ctl);
    throttleHold(p, 0.3, ctl);
    return ctl;
  }

  // Pattern: leg 0 flies WEST along the centreline, out to 800 behind the
  // strip; leg 1 comes back EAST along it, already riding the glide slope
  // down, and the lined-up check above takes over into final. Both legs
  // follow the line, never a point. Leg 1 never descends below the terrain
  // floor or 12 above the strip ground, so a missed line-up flies over the
  // strip and around again instead of into the ground short of it.
  const ax = p.x + Math.sin(p.heading) * 220;
  const az = p.z - Math.cos(p.heading) * 220;
  const floor = Math.max(heightAt(p.x, p.z), heightAt(ax, az)) + 55;
  if (p.patternLeg === 0) {
    followLine(p, strip, sRad + Math.PI, 300, ctl, 2.0);
    if (prog.along < -750) p.patternLeg = 1;
    pitchToward(p, Math.max(stripGround + 49, floor), ctl);
  } else {
    followLine(p, strip, sRad, 300, ctl, 2.0);
    if (prog.along > 100) { p.patternLeg = 0; } // past the strip, unlanded: go around
    const legFloor = Math.max(heightAt(p.x, p.z), heightAt(ax, az)) + 12;
    pitchTrack(p, Math.max(slopeAlt, legFloor), legFloor, ctl);
  }
  throttleHold(p, 0.65, ctl);
  return ctl;
}

/** Steer toward the mission target: bank toward it, pitch toward its altitude.
 *  The deadband tightens as the plane closes in, so it threads the ring
 *  instead of circling it. */
export function autopilot(p, mission) {
  const target = targetOf(mission, p);
  const ctl = {
    throttleUp: false,
    throttleDown: false,
    left: false,
    right: false,
    pitchUp: false,
    pitchDown: false,
    brake: false,
  };
  if (!target) return ctl;
  if (target.kind === 'strip') return autopilotLanding(p, target, ctl);
  const dist = Math.hypot(target.x - p.x, target.z - p.z);
  steerHeadingSmooth(p, target.x, target.z, ctl, 2.5);
  const wantAlt0 = target.y;
  // Terrain clearance: never dive into a slope while chasing a ring. Look at
  // the ground under the plane and 220 units ahead, and stay 55 above the
  // higher of the two — except on final approach to a strip.
  let wantAlt = wantAlt0;
  if (target.kind !== 'strip' || dist > 700) {
    const ax = p.x + Math.sin(p.heading) * 220;
    const az = p.z - Math.cos(p.heading) * 220;
    const floor = Math.max(heightAt(p.x, p.z), heightAt(ax, az)) + 55;
    wantAlt = Math.max(wantAlt0, floor);
  }
  const altBand = dist < 400 ? 8 : 20;
  pitchToward(p, wantAlt, ctl, altBand);
  if (p.throttle < 0.62) ctl.throttleUp = true;
  if (p.throttle > 0.68) ctl.throttleDown = true;
  // Slow down for a landing approach.
  if (target.kind === 'strip' && dist < 500 && p.throttle > 0.3) ctl.throttleDown = true;
  return ctl;
}

/**
 * Set the game to the named scene and return the screen to draw over it.
 * Scenes: start (title), play (mid-flight through the rings), land (on final
 * approach to a strip), end (mission complete).
 */
export function stageShot(name, game) {
  const { plane, mission } = game;
  if (name === 'play') {
    // Take off, climb, and chase the rings for 26 seconds of real flight.
    for (let t = 0; t < 26; t += SAMPLE) {
      stepFlight(plane, autopilot(plane, mission), SAMPLE);
      stepMission(mission, plane, SAMPLE);
      if (plane.crashed || mission.complete) break;
    }
    return 'play';
  }
  if (name === 'land') {
    // Fly the whole ring course, then line up for the main strip.
    for (let t = 0; t < 150; t += SAMPLE) {
      stepFlight(plane, autopilot(plane, mission), SAMPLE);
      stepMission(mission, plane, SAMPLE);
      if (plane.crashed || plane.landed || mission.complete) break;
    }
    return 'play';
  }
  if (name === 'end') {
    // A patient pilot finishes the ring course.
    for (let t = 0; t < 1200; t += SAMPLE) {
      stepFlight(plane, autopilot(plane, mission), SAMPLE);
      const ev = stepMission(mission, plane, SAMPLE);
      if (plane.crashed) break;
      if (ev === 'complete' || mission.complete) break;
    }
    return mission.complete ? 'complete' : 'play';
  }
  // start: a few seconds of idling on the strip, engine warm.
  for (let t = 0; t < 5; t += SAMPLE) {
    stepFlight(plane, { throttleUp: false, throttleDown: false, left: false, right: false, pitchUp: false, pitchDown: false, brake: false }, SAMPLE);
  }
  return 'title';
}
