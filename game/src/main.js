// Sunset Ring Run — game loop and state machine. Title, flight, pause, crash
// and complete screens; fixed-step simulation; deterministic screenshot scenes
// via ?shot=start|play|land|end&seed=N.
import { STEP, MISSIONS, BEST_KEY } from './config.js';
import { makeRng, range } from './rng.js';
import { freshPlane, stepFlight } from './plane.js';
import { freshMission, stepMission } from './missions.js';
import { createRenderer } from './render.js';
import { drawHud, drawCockpitPanel, drawTitle, drawPause, drawEnd } from './hud.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { stageShot, autopilot } from './shots.js';

const canvas = document.getElementById('game');
const renderer = createRenderer(canvas);
const ctx = canvas.getContext('2d');
const input = createInput(canvas);
const audio = createAudio();

const params = new URLSearchParams(window.location.search);
const seed = Number(params.get('seed') || 1);
const shotName = params.get('shot') || '';
const autoMode = params.get('auto') === '1'; // ?auto=1: the autopilot flies, for testing
const rng = makeRng(seed);

// Clouds: fixed by seed, so every screenshot of a scene matches. Two layers:
// a main layer of warm sunset puffs, and a higher layer of thin pale streaks.
const clouds = [];
for (let i = 0; i < 18; i += 1) {
  clouds.push({
    x: range(rng, -2200, 2200),
    y: range(rng, 300, 520),
    z: range(rng, -2200, 2200),
    w: range(rng, 130, 280),
    h: range(rng, 32, 64),
  });
}
for (let i = 0; i < 7; i += 1) {
  clouds.push({
    x: range(rng, -2200, 2200),
    y: range(rng, 480, 580),
    z: range(rng, -2200, 2200),
    w: range(rng, 220, 420),
    h: range(rng, 14, 26),
  });
}

function loadBest() {
  try {
    return Number(window.localStorage.getItem(BEST_KEY) || 0) || 0;
  } catch (err) {
    return 0;
  }
}

function saveBest(score) {
  try {
    window.localStorage.setItem(BEST_KEY, String(score));
  } catch (err) {
    // Private mode: the best score just does not persist.
  }
}

const game = {
  screen: 'title',
  missionId: 'rings',
  plane: freshPlane(),
  mission: freshMission('rings'),
  view: 'chase',
  time: 0,
  best: loadBest(),
  titleCards: [],
  endLines: [],
  endTitle: '',
  endIsBest: false,
  crashReason: '',
};

function shotMission(name) {
  if (name === 'land') return 'delivery';
  return 'rings';
}

function startMission(missionId) {
  game.missionId = missionId;
  game.plane = freshPlane();
  game.mission = freshMission(missionId);
  game.mission.best = game.best;
  game.screen = 'play';
  game.time = 0;
  audio.init();
  audio.click();
}

function endRun(title, lines) {
  const score = game.mission.score;
  const isBest = score > game.best;
  if (isBest) {
    game.best = score;
    saveBest(score);
  }
  game.endTitle = title;
  game.endLines = lines;
  game.endIsBest = isBest;
  game.screen = title === 'CRASHED' ? 'crashed' : 'complete';
}

function handleEvent(ev) {
  if (!ev) return;
  if (ev === 'ring') audio.ring();
  if (ev === 'landed') audio.land();
  if (ev === 'crashed') {
    audio.crash();
    const p = game.plane;
    const m = game.mission;
    endRun('CRASHED', [
      p.crashReason || 'The plane came down.',
      `Score ${m.score.toLocaleString()} · ${m.ringsPassed} ring${m.ringsPassed === 1 ? '' : 's'} · ${m.landingsDone} landing${m.landingsDone === 1 ? '' : 's'}`,
      `Time ${Math.round(m.time)} s`,
    ]);
  }
  if (ev === 'complete') {
    audio.land();
    const m = game.mission;
    endRun('MISSION COMPLETE', [
      `${m.def.name} — all objectives done.`,
      `Score ${m.score.toLocaleString()} · time ${Math.round(m.time)} s`,
      `Rings ${m.ringsPassed} · landings ${m.landingsDone}`,
    ]);
  }
  if (ev === 'time-up') {
    const m = game.mission;
    endRun('CRASHED', [
      'Out of time — the sun set on the delivery.',
      `Score ${m.score.toLocaleString()} · ${m.ringsPassed} ring${m.ringsPassed === 1 ? '' : 's'}`,
      `Time ${Math.round(m.time)} s`,
    ]);
  }
}

function step(dt) {
  game.time += dt;
  if (game.screen === 'play') {
    const ctl = autoMode ? autopilot(game.plane, game.mission) : input.controls();
    const evFlight = stepFlight(game.plane, ctl, dt);
    const evMission = stepMission(game.mission, game.plane, dt);
    handleEvent(evFlight);
    handleEvent(evMission);
    audio.update(game.plane.throttle, game.plane.speed, game.plane.airborne);
  }
}

function titleCamera() {
  // Wide establishing shot for the title screen: the whole plane, the strip
  // and the islands behind it, instead of a close-up of the tail. Offset to
  // the side so the plane sits left of the centred controls text.
  const p = game.plane;
  const fwd = { x: Math.sin(p.heading), z: -Math.cos(p.heading) };
  return {
    pos: { x: p.x - fwd.x * 58, y: p.y + 20, z: p.z - fwd.z * 58 + 22 },
    yaw: p.heading,
    pitch: -0.15,
  };
}

function render() {
  const s = { plane: game.plane, mission: game.mission, view: game.view, time: game.time, best: game.best };
  const camOverride = game.screen === 'title' ? titleCamera() : null;
  renderer.drawWorld(game.plane, game.mission, clouds, game.time, game.view, camOverride);
  if (game.screen === 'title') {
    game.titleCards = drawTitle(ctx, renderer.W, renderer.H, game.best);
  } else if (game.screen === 'play' || game.screen === 'pause') {
    drawHud(ctx, renderer.W, renderer.H, s);
    if (game.view === 'cockpit') drawCockpitPanel(ctx, renderer.W, renderer.H, s);
    if (game.screen === 'pause') drawPause(ctx, renderer.W, renderer.H);
  } else if (game.screen === 'crashed' || game.screen === 'complete') {
    drawHud(ctx, renderer.W, renderer.H, s);
    drawEnd(ctx, renderer.W, renderer.H, game.endTitle, game.endLines, game.best, game.endIsBest);
  }
  window.SUNSET_READY = true;
}

function onKeyTitle() {
  if (input.wasPressed('1')) startMission(MISSIONS[0].id);
  else if (input.wasPressed('2')) startMission(MISSIONS[1].id);
  else if (input.wasPressed('3')) startMission(MISSIONS[2].id);
  else if (input.wasPressed('enter')) startMission(game.missionId);
}

function onClickTitle() {
  const click = input.consumeClick();
  if (!click) return;
  for (const card of game.titleCards) {
    if (click.x >= card.x && click.x <= card.x + card.w && click.y >= card.y && click.y <= card.y + card.h) {
      startMission(card.mission);
      return;
    }
  }
  audio.init();
}

function onKeyPlay() {
  if (input.wasPressed('p')) {
    game.screen = 'pause';
    audio.click();
  } else if (input.wasPressed('c')) {
    game.view = game.view === 'chase' ? 'cockpit' : 'chase';
    audio.click();
  } else if (input.wasPressed('m')) {
    audio.toggleMute();
  } else if (input.wasPressed('r')) {
    startMission(game.missionId);
  } else if (input.wasPressed('t')) {
    game.screen = 'title';
    game.plane = freshPlane();
    game.mission = freshMission(game.missionId);
  }
}

function onKeyPause() {
  if (input.wasPressed('p') || input.wasPressed('escape')) game.screen = 'play';
  else if (input.wasPressed('r')) startMission(game.missionId);
}

function onKeyEnd() {
  if (input.wasPressed('r')) startMission(game.missionId);
  else if (input.wasPressed('t')) {
    game.screen = 'title';
    game.plane = freshPlane();
    game.mission = freshMission(game.missionId);
  }
}

function handleKeys() {
  if (game.screen === 'title') {
    onKeyTitle();
    onClickTitle();
  } else if (game.screen === 'play') {
    onKeyPlay();
  } else if (game.screen === 'pause') {
    onKeyPause();
  } else {
    onKeyEnd();
  }
}

// Boot: a screenshot scene stages itself synchronously, so the first frame is
// already the shot; otherwise the title screen waits for the player. ?auto=1
// skips the title and lets the autopilot fly, for testing.
window.SUNSET_DEBUG = game;
if (shotName) {
  game.missionId = shotMission(shotName);
  game.plane = freshPlane();
  game.mission = freshMission(game.missionId);
  game.mission.best = game.best;
  game.screen = stageShot(shotName, game);
  if (game.screen === 'complete') {
    const m = game.mission;
    game.endTitle = 'MISSION COMPLETE';
    game.endLines = [
      `${m.def.name} — all objectives done.`,
      `Score ${m.score.toLocaleString()} · time ${Math.round(m.time)} s`,
      `Rings ${m.ringsPassed} · landings ${m.landingsDone}`,
    ];
    game.endIsBest = false;
  }
  render();
} else {
  if (autoMode) {
    const missionId = params.get('mission') || 'rings';
    startMission(missionId);
  }
  let last = performance.now();
  let acc = 0;
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    acc += dt;
    handleKeys();
    input.endFrame();
    while (acc >= STEP) {
      step(STEP);
      acc -= STEP;
    }
    render();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

// First user gesture unlocks audio in every browser.
window.addEventListener('pointerdown', () => audio.init(), { once: true });
window.addEventListener('keydown', () => audio.init(), { once: true });
