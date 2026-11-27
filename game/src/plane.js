// The aeroplane: flight model and low-poly mesh.
// Heading 0 = north (-z), 90 = east (+x). Pitch positive = nose up. The model
// rewards throttle and turn discipline: slow flight stalls, steep banks bleed
// speed, and a hard landing is a crash, not a bounce.
import { PLANE, STRIPS } from './config.js';
import { heightAt, stripProgress } from './terrain.js';

/** Fresh flight state, parked at the head of the main strip, engine idling. */
export function freshPlane() {
  const strip = STRIPS[0];
  return {
    x: strip.x - Math.sin((strip.heading * Math.PI) / 180) * (strip.length / 2 - 30),
    z: strip.z + Math.cos((strip.heading * Math.PI) / 180) * (strip.length / 2 - 30),
    y: heightAt(strip.x, strip.z) + 2,
    heading: (strip.heading * Math.PI) / 180,
    pitch: 0,
    roll: 0,
    speed: 0,
    throttle: 0,
    fuel: 100,
    damage: 0,
    airborne: false,
    landed: false,
    crashed: false,
    crashReason: '',
    stallWarn: false,
    propAngle: 0,
  };
}

/** Forward unit vector in the (x, z) plane for a heading in radians. */
export function forwardOf(heading) {
  return { x: Math.sin(heading), z: -Math.cos(heading) };
}

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * One fixed step of flight. `ctl` is { throttleUp, throttleDown, left, right,
 * pitchUp, pitchDown, brake }. Returns an event string or ''.
 */
export function stepFlight(p, ctl, dt) {
  if (p.crashed || p.landed) return '';
  const ground = heightAt(p.x, p.z);

  // Throttle: W/S move it, it stays where you leave it (like a real lever).
  if (ctl.throttleUp) p.throttle = Math.min(1, p.throttle + dt * 0.9);
  if (ctl.throttleDown) p.throttle = Math.max(0, p.throttle - dt * 0.9);
  if (ctl.brake) p.throttle = Math.max(0, p.throttle - dt * 2.5);

  // Speed chases the throttle setting; drag grows with the square of speed.
  const target = p.throttle * PLANE.maxSpeed;
  const drag = PLANE.drag * (p.speed / PLANE.maxSpeed) ** 2 * 14;
  p.speed += ((target - p.speed) * 0.55 - drag) * dt;
  if (p.speed < 0) p.speed = 0;

  // Bank and turn: a banked wing turns the plane; steep banks bleed speed.
  // The autopilot may set ctl.bankTarget (radians) instead, for smooth
  // proportional turns; human input never sets it.
  const bankWant = (ctl.right ? 1 : 0) - (ctl.left ? 1 : 0);
  const bankTarget = ctl.bankTarget !== undefined ? ctl.bankTarget : bankWant * PLANE.maxBank;
  p.roll += (bankTarget - p.roll) * Math.min(1, dt * 4);
  const turnRate = Math.sin(p.roll) * PLANE.turnRate * Math.min(1, p.speed / 60);
  p.heading += turnRate * dt;
  p.speed -= Math.abs(Math.sin(p.roll)) * 6 * dt;

  // Pitch: up/down arrows. Climb costs speed, diving gains it. The autopilot
  // may set ctl.pitchTarget (radians) instead, for a gentle, exact pitch on
  // final approach; human input never sets it.
  const pitchWant = (ctl.pitchUp ? 1 : 0) - (ctl.pitchDown ? 1 : 0);
  const pitchTarget = ctl.pitchTarget !== undefined ? ctl.pitchTarget : pitchWant * PLANE.maxPitch;
  p.pitch += (pitchTarget - p.pitch) * Math.min(1, dt * 3.5);
  const climb = Math.sin(p.pitch) * p.speed * PLANE.climbFactor;
  p.speed -= Math.sin(p.pitch) * 9 * dt;

  // Stall: too slow and the wing gives up — the nose drops on its own.
  p.stallWarn = p.airborne && p.speed < PLANE.minSpeed + 12;
  if (p.airborne && p.speed < PLANE.minSpeed) {
    p.pitch -= dt * 0.9;
    p.speed = Math.max(6, p.speed);
  }

  // Move.
  const fwd = forwardOf(p.heading);
  p.x += fwd.x * p.speed * dt;
  p.z += fwd.z * p.speed * dt;
  if (p.airborne) {
    p.y += climb * dt;
  } else {
    // Taxiing: follow the ground; rotate at speed with the nose up.
    p.y = ground + 1.5;
    if (p.speed > 58 && p.pitch > 0.06) {
      p.airborne = true;
      p.y += 1;
    }
  }
  p.propAngle += dt * (4 + p.throttle * 26);

  // Fuel burns with the throttle; an empty tank means a glide, then a field.
  const burn = PLANE.fuelBurnCruise + (PLANE.fuelBurnFull - PLANE.fuelBurnCruise) * p.throttle;
  p.fuel = Math.max(0, p.fuel - burn * dt);
  if (p.fuel <= 0 && p.throttle > 0) p.throttle = 0;

  // World edge: turn the plane back with a gentle nudge, never a wall.
  const edge = 2350;
  if (Math.abs(p.x) > edge || Math.abs(p.z) > edge) {
    const home = Math.atan2(-p.x, p.z); // heading back toward the centre
    p.heading += angleDiff(home, p.heading) * Math.min(1, dt * 0.8);
  }

  // Ground contact.
  const clearance = p.y - ground;
  if (clearance <= 1.5) {
    const strip = STRIPS.find((s) => stripProgress(s, p.x, p.z).inside);
    const descent = -climb;
    const aligned = strip ? Math.abs(angleDiff(p.heading, (strip.heading * Math.PI) / 180)) < 0.26 : false;
    const gentle = descent < 9 && Math.abs(p.pitch) < 0.18 && Math.abs(p.roll) < 0.25;
    if (strip && p.speed < 46 && aligned && gentle && p.airborne) {
      // A landing: wheels on the strip.
      p.landed = true;
      p.y = ground + 1.5;
      p.speed = Math.max(0, p.speed - 30 * dt);
      return 'landed';
    }
    if (!p.airborne && p.speed < 12) {
      // Still parked on the strip: taxiing is fine, nothing happens.
      p.y = ground + 1.5;
      return '';
    }
    if (clearance <= 0.5) {
      p.crashed = true;
      p.crashReason = ground <= 1.5 ? 'Ditched in the sea' : 'Flew into terrain';
      return 'crashed';
    }
  }
  return '';
}

/** The plane's low-poly mesh in local space: nose +x, wings span z, up +y. */
export function planeMesh() {
  const cream = '#f6ead2';
  const red = '#d8442e';
  const orange = '#ff8c2e';
  const dark = '#33302e';
  const glass = '#7ec8e8';
  // Each face: vertices + colour. Faces are drawn far-to-near by the renderer.
  return [
    // Fuselage: tapered box, nose at x=+7.
    { v: [[7, 0.4, 0], [3, 1.1, -1.1], [3, 1.1, 1.1]], c: cream },
    { v: [[7, 0.4, 0], [-5, 0.9, -0.9], [3, 1.1, -1.1]], c: cream },
    { v: [[7, 0.4, 0], [3, 1.1, 1.1], [-5, 0.9, 0.9]], c: cream },
    { v: [[-5, 0.9, -0.9], [-5, 0.9, 0.9], [3, 1.1, 1.1]], c: red },
    { v: [[-5, 0.9, -0.9], [3, 1.1, -1.1], [3, 1.1, 1.1]], c: cream },
    { v: [[7, 0.4, 0], [3, -0.6, 1.1], [3, -0.6, -1.1]], c: orange },
    { v: [[7, 0.4, 0], [-5, -0.5, 0.9], [3, -0.6, 1.1]], c: cream },
    { v: [[7, 0.4, 0], [3, -0.6, -1.1], [-5, -0.5, -0.9]], c: cream },
    { v: [[-5, -0.5, -0.9], [-5, -0.5, 0.9], [3, -0.6, 1.1]], c: cream },
    { v: [[-5, -0.5, -0.9], [3, -0.6, -1.1], [3, -0.6, 1.1]], c: red },
    // Tail cone + fin.
    { v: [[-5, 0.9, -0.9], [-7.5, 1.6, 0], [-5, 0.9, 0.9]], c: red },
    { v: [[-5, -0.5, -0.9], [-7.5, 1.6, 0], [-5, 0.9, -0.9]], c: red },
    { v: [[-5, 0.9, 0.9], [-7.5, 1.6, 0], [-5, -0.5, 0.9]], c: red },
    { v: [[-5, -0.5, 0.9], [-7.5, 1.6, 0], [-5, -0.5, -0.9]], c: dark },
    // Wings: high wing over the cabin.
    { v: [[2.5, 1.2, -9], [0.5, 1.2, -9], [0.5, 1.2, 9]], c: cream },
    { v: [[2.5, 1.2, -9], [0.5, 1.2, 9], [2.5, 1.2, 9]], c: cream },
    { v: [[2.5, 1.2, -9], [2.5, 1.2, 9], [0.5, 1.2, 9]], c: red },
    // Tailplane.
    { v: [[-6.5, 1.1, -3.2], [-5.2, 1.1, -3.2], [-5.2, 1.1, 3.2]], c: cream },
    { v: [[-6.5, 1.1, -3.2], [-5.2, 1.1, 3.2], [-6.5, 1.1, 3.2]], c: cream },
    // Windshield.
    { v: [[3.4, 1.15, -0.8], [4.6, 0.7, -0.7], [4.6, 0.7, 0.7]], c: glass },
    { v: [[3.4, 1.15, -0.8], [4.6, 0.7, 0.7], [3.4, 1.15, 0.8]], c: glass },
    // Propeller hub.
    { v: [[7.4, 0.4, -0.5], [7.4, 0.4, 0.5], [7.4, 1.1, 0]], c: dark },
    { v: [[7.4, 0.4, 0.5], [7.4, 0.4, -0.5], [7.4, -0.3, 0]], c: dark },
    // Fixed landing gear: two struts and wheels under the belly, plus a tail
    // wheel. The wheels reach y=-1.4, just touching the ground when parked
    // (the plane sits 1.5 above the strip).
    { v: [[1.6, -0.5, -0.75], [1.6, -0.5, -0.95], [1.6, -1.3, -0.95], [1.6, -1.3, -0.75]], c: dark },
    { v: [[1.6, -0.5, 0.95], [1.6, -0.5, 0.75], [1.6, -1.3, 0.75], [1.6, -1.3, 0.95]], c: dark },
    { v: [[1.9, -1.4, -1.15], [1.3, -1.4, -1.15], [1.3, -1.4, -0.75], [1.9, -1.4, -0.75]], c: dark },
    { v: [[1.9, -1.4, 0.75], [1.3, -1.4, 0.75], [1.3, -1.4, 1.15], [1.9, -1.4, 1.15]], c: dark },
    { v: [[-6.2, -0.4, -0.15], [-6.2, -0.4, 0.15], [-6.2, -1.1, 0.15], [-6.2, -1.1, -0.15]], c: dark },
  ];
}

/** Propeller blades as two thin quads spinning in the y/z plane at the nose. */
export function propBlades(angle) {
  const s = Math.sin(angle);
  const c = Math.cos(angle);
  const tip1 = [7.5, 0.4 + 2.6 * c, 2.6 * s];
  const tip2 = [7.5, 0.4 - 2.6 * c, -2.6 * s];
  const hub = [7.5, 0.4, 0];
  return [
    { v: [hub, tip1, [7.5, 0.4 + 2.6 * c * 0.92, 2.6 * s * 0.92 + 0.35]], c: 'rgba(40,36,34,0.55)' },
    { v: [hub, tip2, [7.5, 0.4 - 2.6 * c * 0.92, -2.6 * s * 0.92 - 0.35]], c: 'rgba(40,36,34,0.55)' },
  ];
}
