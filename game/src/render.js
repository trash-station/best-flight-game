// Renderer: a small software 3D engine on a 2D canvas. No libraries, no
// images — sky, sea, terrain, rings, clouds and the plane are all drawn from
// the world data, so every screenshot is a real frame of the game.
import { PALETTE, RINGS, STRIPS, SUN, ISLANDS } from './config.js';
import { groundColor, heightAt, buildTerrainMesh, islandNameAt } from './terrain.js';
import { planeMesh, propBlades } from './plane.js';
import { makeRng, range } from './rng.js';

const TAU = Math.PI * 2;

function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function shade(hex, f) {
  const [r, g, b] = hexRgb(hex);
  const cl = (v) => Math.max(0, Math.min(255, Math.round(v * f)));
  return `rgb(${cl(r)},${cl(g)},${cl(b)})`;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const CX = W / 2;
  const CY = H / 2;
  const FOCAL = (H / 2) / Math.tan((68 * Math.PI) / 360); // 68 deg vertical fov
  const NEAR = 1.5;

  const terrain = buildTerrainMesh(100);

  // Sun direction (unit vector pointing toward the sun).
  const sunAz = (SUN.azimuthDeg * Math.PI) / 180;
  const sunEl = (SUN.elevationDeg * Math.PI) / 180;
  const sunDir = {
    x: Math.sin(sunAz) * Math.cos(sunEl),
    y: Math.sin(sunEl),
    z: -Math.cos(sunAz) * Math.cos(sunEl),
  };

  // Fixed-seed decorations (mulberry32, one seed for the whole world): palms
  // on the beaches, houses by the main strip, boats on the water, smoke over
  // the volcano crater and sun glitter on the sea. Same seed = same world,
  // so every screenshot is reproducible.
  const decoRng = makeRng(20261126);
  const palms = [];
  for (const isl of ISLANDS) {
    const count = isl.kind === 'palm' ? 9 : isl.kind === 'terrace' ? 5 : 3;
    for (let i = 0; i < count; i += 1) {
      const ang = decoRng() * TAU;
      const rad = isl.radius * (0.55 + decoRng() * 0.4);
      const x = isl.x + Math.cos(ang) * rad;
      const z = isl.z + Math.sin(ang) * rad;
      const h = heightAt(x, z);
      if (h < 3 || h > 16) continue;
      if (islandNameAt(x, z) !== isl.name) continue;
      palms.push({ x, y: h, z, s: 0.8 + decoRng() * 0.5, lean: (decoRng() - 0.5) * 0.5 });
    }
  }
  const houses = [];
  for (let i = 0; i < 6; i += 1) {
    const x = -1000 + (decoRng() - 0.5) * 420;
    const z = -800 + 120 + decoRng() * 260;
    const h = heightAt(x, z);
    if (h < 4) continue;
    houses.push({ x, y: h, z, s: 0.8 + decoRng() * 0.6, rot: decoRng() * TAU });
  }
  const boats = [];
  for (let i = 0; i < 7; i += 1) {
    const x = range(decoRng, -2000, 2000);
    const z = range(decoRng, -2000, 2000);
    if (heightAt(x, z) > 0) continue;
    boats.push({ x, z, s: 0.8 + decoRng() * 0.7, heading: decoRng() * TAU });
  }
  // Sun glitter: bright sparkles on the water along the sun's azimuth.
  const glitter = [];
  for (let i = 0; i < 48; i += 1) {
    glitter.push({
      x: sunDir.x * range(decoRng, 200, 2200) + range(decoRng, -260, 260),
      z: sunDir.z * range(decoRng, 200, 2200) + range(decoRng, -260, 260),
      len: range(decoRng, 30, 90),
      a: range(decoRng, 0.08, 0.34),
    });
  }
  // Volcano smoke: soft puffs stacked above the crater, drifting with time.
  const volcano = ISLANDS.find((i) => i.kind === 'volcano');
  const smoke = [];
  for (let i = 0; i < 7; i += 1) {
    smoke.push({
      dx: range(decoRng, -40, 40),
      dz: range(decoRng, -40, 40),
      rise: 60 + i * 46,
      r: 26 + i * 9,
      a: 0.5 - i * 0.055,
    });
  }

  // Camera basis from yaw (heading) and pitch.
  function cameraBasis(yaw, pitch) {
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    return {
      fwd: { x: Math.sin(yaw) * cp, y: sp, z: -Math.cos(yaw) * cp },
      right: { x: Math.cos(yaw), y: 0, z: Math.sin(yaw) },
      up: { x: -Math.sin(yaw) * sp, y: cp, z: Math.cos(yaw) * sp },
    };
  }

  function project(p, cam, basis) {
    const dx = p.x - cam.x;
    const dy = p.y - cam.y;
    const dz = p.z - cam.z;
    const xc = dx * basis.right.x + dy * basis.right.y + dz * basis.right.z;
    const yc = dx * basis.up.x + dy * basis.up.y + dz * basis.up.z;
    const zc = dx * basis.fwd.x + dy * basis.fwd.y + dz * basis.fwd.z;
    if (zc < NEAR) return null;
    return { x: CX + (xc / zc) * FOCAL, y: CY - (yc / zc) * FOCAL, d: zc };
  }

  function drawSky(cam, basis) {
    // Layered sunset gradient: deep violet overhead, magenta, ember orange,
    // then a warm gold band at the horizon.
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#1c1038');
    g.addColorStop(0.28, PALETTE.skyTop);
    g.addColorStop(0.48, PALETTE.skyMid);
    g.addColorStop(0.66, '#c94a54');
    g.addColorStop(0.8, PALETTE.skyLow);
    g.addColorStop(0.93, '#ffb35c');
    g.addColorStop(1, PALETTE.horizon);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // Sun: a far point in the sun's direction.
    const sunPoint = { x: cam.x + sunDir.x * 3000, y: cam.y + sunDir.y * 3000, z: cam.z + sunDir.z * 3000 };
    const s = project(sunPoint, cam, basis);
    if (s) {
      // Wide outer halo, then the tighter inner glow, then the disc.
      const halo = ctx.createRadialGradient(s.x, s.y, 10, s.x, s.y, 330);
      halo.addColorStop(0, 'rgba(255, 190, 110, 0.5)');
      halo.addColorStop(0.5, 'rgba(255, 150, 70, 0.22)');
      halo.addColorStop(1, 'rgba(255, 150, 70, 0)');
      ctx.fillStyle = halo;
      ctx.fillRect(s.x - 340, s.y - 340, 680, 680);
      const glow = ctx.createRadialGradient(s.x, s.y, 4, s.x, s.y, 190);
      glow.addColorStop(0, 'rgba(255, 233, 168, 0.95)');
      glow.addColorStop(0.25, 'rgba(255, 154, 61, 0.55)');
      glow.addColorStop(1, 'rgba(255, 154, 61, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(s.x - 200, s.y - 200, 400, 400);
      ctx.fillStyle = PALETTE.sunCore;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 34, 0, TAU);
      ctx.fill();
    }
    // Horizon haze: a soft warm band where sky meets sea, so distant islands
    // melt into the sunset instead of ending on a hard line.
    const hz = project({ x: cam.x + basis.fwd.x * 2400, y: 0, z: cam.z + basis.fwd.z * 2400 }, cam, basis);
    if (hz && hz.y > -60 && hz.y < H + 60) {
      const haze = ctx.createLinearGradient(0, hz.y - 70, 0, hz.y + 70);
      haze.addColorStop(0, 'rgba(255, 176, 122, 0)');
      haze.addColorStop(0.5, PALETTE.haze);
      haze.addColorStop(1, 'rgba(255, 176, 122, 0)');
      ctx.fillStyle = haze;
      ctx.fillRect(0, hz.y - 70, W, 140);
    }
  }

  function drawOcean(cam, basis, time) {
    // One big quad at sea level, shaded by a vertical gradient.
    const half = 2400;
    const corners = [
      { x: -half, y: 0, z: -half },
      { x: half, y: 0, z: -half },
      { x: half, y: 0, z: half },
      { x: -half, y: 0, z: half },
    ];
    const pts = corners.map((c) => project(c, cam, basis));
    if (pts.some((p) => p === null)) {
      // Camera near the water: fall back to a gradient below the horizon.
      const g = ctx.createLinearGradient(0, CY, 0, H);
      g.addColorStop(0, PALETTE.oceanShallow);
      g.addColorStop(1, PALETTE.oceanDeep);
      ctx.fillStyle = g;
      ctx.fillRect(0, CY, W, H - CY);
      return;
    }
    const g = ctx.createLinearGradient(0, Math.min(...pts.map((p) => p.y)), 0, H);
    g.addColorStop(0, PALETTE.oceanShallow);
    g.addColorStop(1, PALETTE.oceanDeep);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < 4; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    ctx.fill();
    // Sun glint: a bright streak on the water under the sun.
    const sunPoint = { x: cam.x + sunDir.x * 3000, y: 0, z: cam.z + sunDir.z * 3000 };
    const s = project(sunPoint, cam, basis);
    if (s && s.y < H) {
      const glint = ctx.createLinearGradient(s.x, s.y, s.x, H);
      glint.addColorStop(0, 'rgba(255, 179, 92, 0.5)');
      glint.addColorStop(1, 'rgba(255, 179, 92, 0)');
      ctx.fillStyle = glint;
      ctx.beginPath();
      ctx.moveTo(s.x - 26, s.y);
      ctx.lineTo(s.x + 26, s.y);
      ctx.lineTo(s.x + 90, H);
      ctx.lineTo(s.x - 90, H);
      ctx.closePath();
      ctx.fill();
    }
    // Wave shimmer: short bright dashes drifting with time.
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 26; i += 1) {
      const wx = -2200 + ((i * 397 + time * 12) % 4400);
      const wz = -2200 + ((i * 911) % 4400);
      const a = project({ x: wx, y: 0.6, z: wz }, cam, basis);
      const b = project({ x: wx + 60, y: 0.6, z: wz }, cam, basis);
      if (a && b) {
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
    // Sun glitter: fixed-seed sparkles on the water along the sun's path,
    // brighter and denser near the sun, fading with distance.
    for (const sp of glitter) {
      const a = project({ x: sp.x, y: 0.6, z: sp.z }, cam, basis);
      const b = project({ x: sp.x + sp.len, y: 0.6, z: sp.z }, cam, basis);
      if (!a || !b) continue;
      ctx.strokeStyle = `rgba(255, 196, 110, ${sp.a})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }

  function terrainShade(a, b, c) {
    // Lambert shading from the quad's normal against the sun.
    const ux = b.x - a.x;
    const uy = b.h - a.h;
    const uz = b.z - a.z;
    const vx = c.x - a.x;
    const vy = c.h - a.h;
    const vz = c.z - a.z;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    const dot = Math.max(0, nx * sunDir.x + ny * sunDir.y + nz * sunDir.z);
    return 0.62 + 0.5 * dot;
  }

  function drawTerrain(items, cam, basis) {
    for (const q of terrain) {
      const pa = project({ x: q.a.x, y: q.a.h, z: q.a.z }, cam, basis);
      const pb = project({ x: q.b.x, y: q.b.h, z: q.b.z }, cam, basis);
      const pc = project({ x: q.c.x, y: q.c.h, z: q.c.z }, cam, basis);
      const pd = project({ x: q.d.x, y: q.d.h, z: q.d.z }, cam, basis);
      if (!pa || !pb || !pc || !pd) continue;
      const depth = (pa.d + pb.d + pc.d + pd.d) / 4;
      items.push({
        depth,
        fn() {
          const f = terrainShade(q.a, q.b, q.c) * (q.jitter || 1);
          ctx.fillStyle = shade(q.color, f);
          ctx.beginPath();
          ctx.moveTo(pa.x, pa.y);
          ctx.lineTo(pb.x, pb.y);
          ctx.lineTo(pc.x, pc.y);
          ctx.lineTo(pd.x, pd.y);
          ctx.closePath();
          ctx.fill();
        },
      });
    }
  }

  function drawStrips(items, cam, basis) {
    for (const s of STRIPS) {
      const rad = (s.heading * Math.PI) / 180;
      const fx = Math.sin(rad);
      const fz = -Math.cos(rad);
      const rx = Math.cos(rad);
      const rz = Math.sin(rad);
      const hl = s.length / 2;
      const hw = s.width / 2;
      const corners = [
        { x: s.x - fx * hl - rx * hw, z: s.z - fz * hl - rz * hw },
        { x: s.x + fx * hl - rx * hw, z: s.z + fz * hl - rz * hw },
        { x: s.x + fx * hl + rx * hw, z: s.z + fz * hl + rz * hw },
        { x: s.x - fx * hl + rx * hw, z: s.z - fz * hl + rz * hw },
      ].map((c) => ({ ...c, y: heightAt(c.x, c.z) + 0.8 }));
      const pts = corners.map((c) => project(c, cam, basis));
      if (pts.some((p) => p === null)) continue;
      const depth = pts.reduce((sum, p) => sum + p.d, 0) / 4;
      items.push({
        depth,
        fn() {
          ctx.fillStyle = '#5a4a3c';
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (let i = 1; i < 4; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
          ctx.closePath();
          ctx.fill();
          // Centre dashes.
          ctx.strokeStyle = '#f6ead2';
          ctx.lineWidth = 3;
          for (let t = -0.4; t <= 0.4; t += 0.2) {
            const a = project({ x: s.x + fx * hl * t, y: heightAt(s.x + fx * hl * t, s.z + fz * hl * t) + 1, z: s.z + fz * hl * t }, cam, basis);
            const b = project({ x: s.x + fx * hl * (t + 0.1), y: heightAt(s.x + fx * hl * (t + 0.1), s.z + fz * hl * (t + 0.1)) + 1, z: s.z + fz * hl * (t + 0.1) }, cam, basis);
            if (a && b) {
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(b.x, b.y);
              ctx.stroke();
            }
          }
        },
      });
    }
  }

  function ringPoints(ring, segments = 22) {
    const pts = [];
    for (let i = 0; i <= segments; i += 1) {
      const t = (i / segments) * TAU;
      pts.push({ x: ring.x + Math.cos(t) * ring.r, y: ring.y + Math.sin(t) * ring.r, z: ring.z });
    }
    return pts;
  }

  function drawRings(items, cam, basis, mission, time) {
    RINGS.forEach((ring, i) => {
      const passed = mission.ringsPassed > i;
      const next = mission.ringsPassed === i && mission.def.rings > 0;
      const depth = project({ x: ring.x, y: ring.y, z: ring.z }, cam, basis);
      if (!depth) return;
      items.push({
        depth: depth.d,
        fn() {
          const pts = ringPoints(ring).map((p) => project(p, cam, basis)).filter(Boolean);
          if (pts.length < 4) return;
          const color = passed ? PALETTE.ringDone : next ? PALETTE.ringNext : PALETTE.ring;
          // The next ring breathes gently (a slow sine pulse): it draws the
          // eye without changing anything about the course.
          const pulse = next ? 0.5 + 0.5 * Math.sin(time * 2.2) : 0;
          ctx.save();
          ctx.strokeStyle = color;
          ctx.globalAlpha = passed ? 0.45 : next ? 0.9 + pulse * 0.1 : 0.85;
          ctx.lineWidth = next ? 7 + pulse * 2 : 5;
          ctx.shadowColor = color;
          ctx.shadowBlur = next ? 22 + pulse * 10 : 12;
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (let j = 1; j < pts.length; j += 1) ctx.lineTo(pts[j].x, pts[j].y);
          ctx.closePath();
          ctx.stroke();
          ctx.restore();
        },
      });
    });
  }

  function drawClouds(items, cam, basis, clouds) {
    for (const c of clouds) {
      const p = project({ x: c.x, y: c.y, z: c.z }, cam, basis);
      if (!p) continue;
      const scale = FOCAL / p.d;
      items.push({
        depth: p.d,
        fn() {
          const w = c.w * scale;
          const h = c.h * scale;
          if (w < 4) return;
          // Low clouds catch the sunset (warm pink-orange); high thin ones
          // stay pale. The tint is a function of altitude, not of time.
          const warm = Math.max(0, Math.min(1, (430 - c.y) / 160));
          const base = warm > 0.5 ? PALETTE.cloudWarm : PALETTE.cloud;
          const edge = warm > 0.5 ? 'rgba(255, 178, 138, 0)' : 'rgba(255, 214, 178, 0)';
          // A cluster of soft puffs, not one flat disc.
          ctx.fillStyle = base;
          for (const [ox, oy, ow, oh] of [[0, 0, 1, 1], [-0.45, 0.18, 0.62, 0.7], [0.42, 0.14, 0.66, 0.72], [0.05, -0.28, 0.55, 0.6]]) {
            const g = ctx.createRadialGradient(p.x + ox * w, p.y + oy * h, 1, p.x + ox * w, p.y + oy * h, w * ow);
            g.addColorStop(0, base);
            g.addColorStop(1, edge);
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.ellipse(p.x + ox * w, p.y + oy * h, w * ow, h * oh, 0, 0, TAU);
            ctx.fill();
          }
        },
      });
    }
  }

  function drawDecorations(items, cam, basis, time) {
    // Palms: a leaning trunk and five fronds, drawn billboard-style at the
    // projected spot, scaled by distance.
    for (const palm of palms) {
      const p = project({ x: palm.x, y: palm.y, z: palm.z }, cam, basis);
      if (!p) continue;
      const scale = FOCAL / p.d;
      items.push({
        depth: p.d,
        fn() {
          const h = 34 * palm.s * scale;
          if (h < 2) return;
          const w = 2.2 * scale;
          const topX = p.x + palm.lean * h;
          const topY = p.y - h;
          ctx.strokeStyle = PALETTE.palmTrunk;
          ctx.lineWidth = Math.max(1, w);
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(topX, topY);
          ctx.stroke();
          ctx.strokeStyle = PALETTE.palmLeaf;
          ctx.lineWidth = Math.max(1, w * 0.9);
          for (let f = 0; f < 5; f += 1) {
            const ang = (-0.15 - f * 0.32) * Math.PI + palm.lean * 0.4;
            const fx = topX + Math.cos(ang) * h * 0.55;
            const fy = topY + Math.sin(ang) * h * 0.55 + h * 0.16;
            ctx.beginPath();
            ctx.moveTo(topX, topY);
            ctx.quadraticCurveTo(topX + Math.cos(ang) * h * 0.3, topY + Math.sin(ang) * h * 0.3 - h * 0.1, fx, fy);
            ctx.stroke();
          }
          ctx.fillStyle = PALETTE.palmLeafLight;
          ctx.beginPath();
          ctx.arc(topX, topY, Math.max(1.5, h * 0.08), 0, TAU);
          ctx.fill();
        },
      });
    }
    // Houses by the main strip: a wall rectangle and a roof triangle.
    for (const house of houses) {
      const p = project({ x: house.x, y: house.y, z: house.z }, cam, basis);
      if (!p) continue;
      const scale = FOCAL / p.d;
      items.push({
        depth: p.d,
        fn() {
          const w = 26 * house.s * scale;
          const h = 16 * house.s * scale;
          if (w < 2) return;
          ctx.fillStyle = PALETTE.houseWall;
          ctx.fillRect(p.x - w / 2, p.y - h, w, h);
          ctx.fillStyle = PALETTE.houseRoof;
          ctx.beginPath();
          ctx.moveTo(p.x - w / 2 - 2, p.y - h);
          ctx.lineTo(p.x, p.y - h - h * 0.7);
          ctx.lineTo(p.x + w / 2 + 2, p.y - h);
          ctx.closePath();
          ctx.fill();
        },
      });
    }
    // Boats: a hull and a small sail, bobbing gently with time.
    for (const boat of boats) {
      const bob = Math.sin(time * 0.8 + boat.heading) * 0.8;
      const p = project({ x: boat.x, y: bob, z: boat.z }, cam, basis);
      if (!p) continue;
      const scale = FOCAL / p.d;
      items.push({
        depth: p.d,
        fn() {
          const w = 22 * boat.s * scale;
          const h = 8 * boat.s * scale;
          if (w < 2) return;
          ctx.fillStyle = PALETTE.boatHull;
          ctx.beginPath();
          ctx.moveTo(p.x - w / 2, p.y - h);
          ctx.lineTo(p.x + w / 2, p.y - h);
          ctx.lineTo(p.x + w * 0.32, p.y);
          ctx.lineTo(p.x - w * 0.32, p.y);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = PALETTE.boatSail;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y - h);
          ctx.lineTo(p.x, p.y - h - h * 2.4);
          ctx.lineTo(p.x + w * 0.4, p.y - h);
          ctx.closePath();
          ctx.fill();
        },
      });
    }
    // Volcano smoke: soft puffs rising over the crater, drifting with time;
    // and a hot orange glow in the crater itself.
    if (volcano) {
      const craterY = heightAt(volcano.x, volcano.z);
      for (const puff of smoke) {
        const px = volcano.x + puff.dx + time * 1.5;
        const py = craterY + puff.rise + Math.sin(time * 0.3 + puff.rise) * 4;
        const pz = volcano.z + puff.dz;
        const p = project({ x: px, y: py, z: pz }, cam, basis);
        if (!p) continue;
        const scale = FOCAL / p.d;
        items.push({
          depth: p.d,
          fn() {
            const r = puff.r * scale;
            if (r < 2) return;
            const g = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, r);
            g.addColorStop(0, `rgba(216, 192, 204, ${puff.a})`);
            g.addColorStop(1, 'rgba(216, 192, 204, 0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(p.x, p.y, r, 0, TAU);
            ctx.fill();
          },
        });
      }
      const glowP = project({ x: volcano.x, y: craterY + 4, z: volcano.z }, cam, basis);
      if (glowP) {
        items.push({
          depth: glowP.d,
          fn() {
            const scale = FOCAL / glowP.d;
            const r = 46 * scale;
            if (r < 2) return;
            const g = ctx.createRadialGradient(glowP.x, glowP.y, 1, glowP.x, glowP.y, r);
            g.addColorStop(0, 'rgba(255, 122, 46, 0.85)');
            g.addColorStop(0.5, 'rgba(255, 90, 40, 0.35)');
            g.addColorStop(1, 'rgba(255, 90, 40, 0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(glowP.x, glowP.y, r, 0, TAU);
            ctx.fill();
          },
        });
      }
    }
  }

  function drawBirds(items, cam, basis, time) {
    for (let i = 0; i < 8; i += 1) {
      const cx = -1200 + i * 320;
      const cz = -400 + ((i * 733) % 1600);
      const ang = time * 0.12 + i * 0.8;
      const bx = cx + Math.cos(ang) * 160;
      const bz = cz + Math.sin(ang) * 160;
      const by = 260 + Math.sin(time * 0.5 + i) * 12;
      const p = project({ x: bx, y: by, z: bz }, cam, basis);
      if (!p) continue;
      const flap = Math.sin(time * 6 + i * 2) * 4;
      items.push({
        depth: p.d,
        fn() {
          ctx.strokeStyle = 'rgba(40, 30, 40, 0.8)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(p.x - 7, p.y - flap);
          ctx.lineTo(p.x, p.y);
          ctx.lineTo(p.x + 7, p.y - flap);
          ctx.stroke();
        },
      });
    }
  }

  // Rotate a local point by roll (x-axis), pitch (z-axis), yaw (heading).
  function planeToWorld(local, p) {
    const [lx, ly, lz] = local;
    const cr = Math.cos(p.roll);
    const sr = Math.sin(p.roll);
    const y1 = ly * cr - lz * sr;
    const z1 = ly * sr + lz * cr;
    const cp = Math.cos(p.pitch);
    const sp = Math.sin(p.pitch);
    const x2 = lx * cp - y1 * sp;
    const y2 = lx * sp + y1 * cp;
    const sh = Math.sin(p.heading);
    const ch = Math.cos(p.heading);
    return {
      x: p.x + x2 * sh + z1 * ch,
      y: p.y + y2,
      z: p.z - x2 * ch + z1 * sh,
    };
  }

  function drawPlane(cam, basis, p) {
    const faces = [...planeMesh(), ...propBlades(p.propAngle)];
    const drawn = [];
    for (const face of faces) {
      const world = face.v.map((v) => planeToWorld(v, p));
      const pts = world.map((w) => project(w, cam, basis));
      if (pts.some((q) => q === null)) continue;
      const depth = pts.reduce((sum, q) => sum + q.d, 0) / pts.length;
      drawn.push({ depth, pts, color: face.c });
    }
    drawn.sort((a, b) => b.depth - a.depth);
    for (const f of drawn) {
      ctx.fillStyle = f.color;
      ctx.beginPath();
      ctx.moveTo(f.pts[0].x, f.pts[0].y);
      for (let i = 1; i < f.pts.length; i += 1) ctx.lineTo(f.pts[i].x, f.pts[i].y);
      ctx.closePath();
      ctx.fill();
    }
    // Soft ground shadow: a dark ellipse on the ground under the plane. It
    // grows larger and fainter the higher the plane flies, and tightens to a
    // crisp patch when parked on the strip.
    const groundY = heightAt(p.x, p.z);
    const alt = Math.max(0, p.y - groundY);
    const sh = project({ x: p.x, y: groundY + 0.6, z: p.z }, cam, basis);
    if (sh) {
      const scale = FOCAL / sh.d;
      const rw = Math.max(2, 9 * scale * (1 + alt * 0.004));
      const rh = Math.max(1.5, rw * 0.32);
      const alpha = Math.max(0.06, 0.34 - alt * 0.0011);
      const g = ctx.createRadialGradient(sh.x, sh.y, 1, sh.x, sh.y, rw);
      g.addColorStop(0, `rgba(20, 12, 24, ${alpha})`);
      g.addColorStop(1, 'rgba(20, 12, 24, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(sh.x, sh.y, rw, rh, 0, 0, TAU);
      ctx.fill();
    }
    // Propeller blur: when the engine is running, a translucent disc at the
    // nose reads as a spinning prop instead of two frozen blades.
    if (p.throttle > 0.15) {
      const hub = planeToWorld([7.5, 0.4, 0], p);
      const tip = planeToWorld([7.5, 0.4 + 2.6, 0], p);
      const hp = project(hub, cam, basis);
      const tp = project(tip, cam, basis);
      if (hp && tp) {
        const r = Math.hypot(tp.x - hp.x, tp.y - hp.y);
        if (r > 2) {
          const g = ctx.createRadialGradient(hp.x, hp.y, r * 0.1, hp.x, hp.y, r);
          g.addColorStop(0, 'rgba(40, 36, 34, 0.10)');
          g.addColorStop(0.75, `rgba(40, 36, 34, ${0.1 + p.throttle * 0.14})`);
          g.addColorStop(1, 'rgba(40, 36, 34, 0.02)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(hp.x, hp.y, r, 0, TAU);
          ctx.fill();
        }
      }
    }
  }

  function chaseCamera(p) {
    const fwd = { x: Math.sin(p.heading), z: -Math.cos(p.heading) };
    return {
      pos: { x: p.x - fwd.x * 30, y: p.y + 8, z: p.z - fwd.z * 30 },
      yaw: p.heading,
      pitch: -0.1 + p.pitch * 0.25,
    };
  }

  function cockpitCamera(p) {
    const fwd = { x: Math.sin(p.heading), z: -Math.cos(p.heading) };
    return {
      pos: { x: p.x + fwd.x * 2.5, y: p.y + 1.6, z: p.z + fwd.z * 2.5 },
      yaw: p.heading,
      pitch: p.pitch * 0.6,
    };
  }

  /** Draw the whole 3D world for one frame. `view` is 'chase' or 'cockpit';
   *  `camOverride` (a { pos, yaw, pitch }) replaces the chase camera, e.g. for
   *  the title screen's wide establishing shot. */
  function drawWorld(p, mission, clouds, time, view, camOverride) {
    const camDef = camOverride || (view === 'cockpit' ? cockpitCamera(p) : chaseCamera(p));
    const basis = cameraBasis(camDef.yaw, camDef.pitch);
    const cam = camDef.pos;
    drawSky(cam, basis);
    drawOcean(cam, basis, time);
    const items = [];
    drawTerrain(items, cam, basis);
    drawStrips(items, cam, basis);
    drawRings(items, cam, basis, mission, time);
    drawClouds(items, cam, basis, clouds);
    drawDecorations(items, cam, basis, time);
    drawBirds(items, cam, basis, time);
    items.sort((a, b) => b.depth - a.depth);
    for (const item of items) item.fn();
    if (view !== 'cockpit') drawPlane(cam, basis, p);
    return { cam, basis };
  }

  return { drawWorld, project, chaseCamera, cockpitCamera, W, H, CX, CY, FOCAL };
}
