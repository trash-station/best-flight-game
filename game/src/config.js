// Sunset Ring Run — every tuning number, colour and world fact in one place.
// The game is a prop-plane flight over a tropical archipelago at sunset: three
// islands, a volcano, twelve glowing rings, three missions, fuel and damage.
export const STEP = 1 / 60; // fixed simulation step, seconds
export const WORLD = { half: 2400, oceanY: 0 };

export const PLANE = {
  maxSpeed: 123, // world units per second (~240 knots)
  cruiseSpeed: 78,
  minSpeed: 28, // below this the wing stalls
  accel: 26, // speed gained per second at full throttle
  drag: 0.35, // speed lost per second with throttle closed
  turnRate: 0.62, // radians per second at full bank
  pitchRate: 0.55,
  maxPitch: 0.6,
  maxBank: 0.9,
  climbFactor: 0.9,
  fuelBurnCruise: 0.24, // fuel per second at 60% throttle
  fuelBurnFull: 0.55,
  fuelTank: 100,
};

export const PALETTE = {
  skyTop: '#241640',
  skyMid: '#6e2a5c',
  skyLow: '#ff7e3d',
  horizon: '#ffc46b',
  sunCore: '#ffe9a8',
  sunGlow: '#ff9a3d',
  oceanDeep: '#123a5c',
  oceanShallow: '#2e7f9e',
  oceanGlint: '#ffb35c',
  sand: '#e8cf96',
  grass: '#4f9e4d',
  jungle: '#2c7a3f',
  terrace: '#7fae4e',
  rock: '#7d6a5c',
  volcanoRock: '#4a3a3a',
  crater: '#c94f2e',
  cloud: 'rgba(255, 214, 178, 0.85)',
  cloudWarm: 'rgba(255, 178, 138, 0.9)',
  cloudHigh: 'rgba(255, 226, 205, 0.7)',
  haze: 'rgba(255, 176, 122, 0.30)',
  smoke: 'rgba(216, 192, 204, 0.5)',
  craterGlow: '#ff7a2e',
  palmTrunk: '#6b4a2f',
  palmLeaf: '#2c7a3f',
  palmLeafLight: '#4f9e4d',
  houseWall: '#f2e3c2',
  houseRoof: '#c94f2e',
  boatHull: '#7a3b22',
  boatSail: '#f6ead2',
  ring: '#ffd23d',
  ringNext: '#3df2c8',
  ringDone: '#7dff9a',
  planeCream: '#f6ead2',
  planeRed: '#d8442e',
  planeOrange: '#ff8c2e',
  planeDark: '#33302e',
  hudText: '#ffffff',
  hudAmber: '#ffb347',
  hudGreen: '#7dff9a',
  hudRed: '#ff5a4e',
  panel: 'rgba(16, 14, 32, 0.62)',
};

// Islands: gaussian bumps. heightAt() sums them, so the terrain is one smooth
// function the physics, the renderer and the landing strips all share.
export const ISLANDS = [
  { name: 'Pulau Kelapa', x: -1000, z: -800, radius: 650, height: 130, kind: 'palm' },
  { name: 'Gunung Api', x: 900, z: -700, radius: 760, height: 430, kind: 'volcano' },
  { name: 'Pulau Sawah', x: -100, z: 1000, radius: 700, height: 200, kind: 'terrace' },
  { name: 'Pulau Karang', x: 1650, z: 950, radius: 260, height: 62, kind: 'rock' },
  { name: 'Pulau Lumba', x: -1750, z: 950, radius: 300, height: 84, kind: 'palm' },
];

// Airstrips: flat packed-earth runways on the islands. A landing counts when the
// plane is slow, level, aligned with the strip and sinking gently over it.
export const STRIPS = [
  { name: 'Kelapa Main', island: 'Pulau Kelapa', x: -1000, z: -800, heading: 90, length: 520, width: 42 },
  { name: 'Sawah Strip', island: 'Pulau Sawah', x: -100, z: 1000, heading: 0, length: 460, width: 38 },
  { name: 'Api Base', island: 'Gunung Api', x: 900, z: 120, heading: 270, length: 480, width: 40 },
];

// The ring course: twelve rings loop the archipelago and finish over the main strip.
export const RINGS = [
  { x: -1000, z: -800, y: 190, r: 26 },
  { x: -1450, z: -250, y: 230, r: 26 },
  { x: -650, z: 350, y: 210, r: 24 },
  { x: -100, z: 1000, y: 250, r: 26 },
  { x: 850, z: 950, y: 270, r: 24 },
  { x: 1500, z: 250, y: 230, r: 26 },
  { x: 900, z: -700, y: 400, r: 30 },
  { x: 150, z: -1150, y: 250, r: 24 },
  { x: -850, z: -1450, y: 210, r: 26 },
  { x: -1650, z: -850, y: 190, r: 24 },
  { x: -1250, z: 100, y: 210, r: 26 },
  { x: -450, z: -450, y: 230, r: 26 },
];

// Missions: three different goals over the same world.
export const MISSIONS = [
  {
    id: 'rings',
    name: 'RING RUN',
    tag: '12 rings before the tank runs dry',
    rings: 12,
    landings: 0,
    timeLimit: 0,
    fuel: 100,
    blurb: 'Thread all twelve sunset rings. Mind the volcano — it is taller than it looks.',
  },
  {
    id: 'hop',
    name: 'ISLAND HOP',
    tag: 'Land on all three strips, in order',
    rings: 0,
    landings: 3,
    timeLimit: 0,
    fuel: 100,
    blurb: 'Touch down on Kelapa, Sawah, then Api Base. Slow, level, aligned — or it is a crash.',
  },
  {
    id: 'delivery',
    name: 'SUNSET DELIVERY',
    tag: '6 rings, then land before dark — 240 s',
    rings: 6,
    landings: 1,
    timeLimit: 240,
    fuel: 100,
    blurb: 'Six rings, then put her down on Kelapa Main before the sun goes out.',
  },
];

export const SCORE = {
  ring: 100,
  landing: 500,
  timeBonusPerSecond: 5,
  perfectLandingBonus: 150,
};

export const SUN = { azimuthDeg: 262, elevationDeg: 7.5 }; // low in the west
export const BEST_KEY = 'sunset-ring-run.best';
export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
