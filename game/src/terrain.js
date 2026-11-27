// Terrain: one height function shared by physics, rendering and landing strips.
// Islands are gaussian bumps over a gently rolling base; the volcano is a sharp
// cone with a crater dip, and the terrace island is quantised into rice steps.
import { ISLANDS, WORLD } from './config.js';

function gauss(dx, dz, radius) {
  const d2 = (dx * dx + dz * dz) / (radius * radius);
  return Math.exp(-d2 * 1.6);
}

function rolling(x, z) {
  return (
    9 * Math.sin(x * 0.004 + 1.7) * Math.cos(z * 0.0035 - 0.6) +
    5 * Math.sin(x * 0.011 - z * 0.007) +
    3 * Math.cos(x * 0.021 + z * 0.017)
  );
}

export function islandAt(x, z) {
  for (const isl of ISLANDS) if (isl.name === islandNameAt(x, z)) return isl;
  return null;
}

export function islandNameAt(x, z) {
  let best = null;
  let bestH = 0;
  for (const isl of ISLANDS) {
    const h = gauss(x - isl.x, z - isl.z, isl.radius) * isl.height;
    if (h > bestH) {
      bestH = h;
      best = isl;
    }
  }
  return bestH > 6 ? best.name : null;
}

export function heightAt(x, z) {
  let h = -8; // sea floor
  for (const isl of ISLANDS) {
    const g = gauss(x - isl.x, z - isl.z, isl.radius);
    let bump = g * isl.height;
    if (isl.kind === 'volcano') {
      // Sharper cone: square the falloff, then carve the crater.
      bump = Math.pow(g, 1.8) * isl.height;
      const crater = Math.exp(-((x - isl.x) ** 2 + (z - isl.z) ** 2) / (170 * 170));
      bump -= crater * 90;
    }
    if (isl.kind === 'terrace') {
      // Rice terraces: quantise the slope into steps.
      bump = Math.floor(bump / 18) * 18;
    }
    h += bump;
  }
  h += rolling(x, z) * 0.4;
  // Fade the world edge into open sea so the map never ends on a cliff.
  const edge = Math.max(Math.abs(x), Math.abs(z));
  if (edge > WORLD.half - 300) {
    const t = Math.min(1, (edge - (WORLD.half - 300)) / 300);
    h = h * (1 - t) + -8 * t;
  }
  return h;
}

/** Colour of the ground at a point, by height, slope and island kind. */
export function groundColor(x, z, h) {
  const name = islandNameAt(x, z);
  if (h < 3) return '#e8cf96'; // beach sand
  if (h < 10) return '#cbb37e'; // dry sand edge
  if (name === 'Gunung Api') {
    if (h > 300) return '#4a3a3a'; // dark volcanic rock
    if (h > 210) return '#6e4a3a'; // scorched slope
    if (h > 150) return '#7d6a5c';
    return '#3d6e35';
  }
  if (name === 'Pulau Sawah') {
    if (h < 60) return '#7fae4e'; // flooded terraces, pale green
    if (h < 130) return '#5d9a48';
    return '#2c7a3f';
  }
  if (h < 60) return '#4f9e4d'; // grass
  if (h < 110) return '#3d8a44'; // meadow
  if (h < 170) return '#2c7a3f'; // jungle
  return '#7d6a5c'; // high rock
}

/** Build the terrain mesh once: a grid of quads with precomputed heights. */
export function buildTerrainMesh(cell = 100, half = WORLD.half) {
  const quads = [];
  for (let gx = -half; gx < half; gx += cell) {
    for (let gz = -half; gz < half; gz += cell) {
      const a = { x: gx, z: gz, h: heightAt(gx, gz) };
      const b = { x: gx + cell, z: gz, h: heightAt(gx + cell, gz) };
      const c = { x: gx + cell, z: gz + cell, h: heightAt(gx + cell, gz + cell) };
      const d = { x: gx, z: gz + cell, h: heightAt(gx, gz + cell) };
      // Skip open ocean quads far from any island: the sea is one flat plane.
      const nearLand = Math.max(a.h, b.h, c.h, d.h) > 2;
      const nearEdge = Math.abs(gx) > half - cell * 2 || Math.abs(gz) > half - cell * 2;
      if (!nearLand && !nearEdge) continue;
      // Deterministic per-quad shade jitter (a hash of the grid position, not
      // randomness): breaks the flat solid-colour look without changing the
      // terrain function or any screenshot seed.
      const hsh = Math.sin(gx * 12.9898 + gz * 78.233) * 43758.5453;
      const jitter = 0.93 + (hsh - Math.floor(hsh)) * 0.13;
      quads.push({ a, b, c, d, color: groundColor(gx + cell / 2, gz + cell / 2, (a.h + b.h + c.h + d.h) / 4), jitter });
    }
  }
  return quads;
}

/** Is a point over (or within `pad` of) a named strip, and how far along it? */
export function stripProgress(strip, x, z, pad = 0) {
  const rad = (strip.heading * Math.PI) / 180;
  const dx = x - strip.x;
  const dz = z - strip.z;
  // Forward is (sin h, -cos h): heading 0 = north (-z), 90 = east (+x).
  const along = dx * Math.sin(rad) - dz * Math.cos(rad);
  const across = dx * Math.cos(rad) + dz * Math.sin(rad);
  const inside = Math.abs(along) <= strip.length / 2 + pad && Math.abs(across) <= strip.width / 2 + pad;
  return { inside, along, across };
}
