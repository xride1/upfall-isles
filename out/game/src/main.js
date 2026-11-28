// main.js - bootstraps Upfall Isles: builds the seeded world, its instanced meshes, the
// scene, the player and the HUD, wires the rules together and runs the frame loop. It also
// stages the three screenshot scenes behind ?shot=start|play|end&seed=N.

import { createWorld, BLOCK } from './world.js';
import { createMesher } from './mesher.js';
import { createRender, createFlowers } from './render.js';
import { createVillagers } from './villagers.js';
import { createPlayer } from './player.js';
import { createHud } from './hud.js';
import { createAudio } from './audio.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const isShot = shot === 'start' || shot === 'play' || shot === 'end';
const requestedSeed = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isFinite(requestedSeed) && requestedSeed > 0 ? requestedSeed : 7;

const canvas = document.getElementById('game');
const audio = createAudio();
const render = createRender(canvas);
const world = createWorld(seed);
const mesher = createMesher(render.scene, world);
render.scene.add(createFlowers(world));
const villagers = createVillagers({ scene: render.scene, world });

const game = {
  running: false,
  paused: false,
  over: false,
  score: 0,
  crystals: 0,
  mined: 0,
  collected: new Set(),
  shotFlip: null,
  shotUp: null,
};

const crystalTotal = () => world.crystals.length;

let cinematic = false;

const hud = createHud({
  onStart: () => startGame(),
  onRestart: () => restartGame(),
  onResume: () => setPaused(false),
});

const player = createPlayer({
  camera: render.camera,
  world,
  mesher,
  dom: canvas,
  events: {
    onMine(block, index, wasCrystal) {
      game.mined += 1;
      game.score += 1;
      audio.mine();
      if (wasCrystal && !game.collected.has(index)) {
        game.collected.add(index);
        game.crystals = Math.min(crystalTotal(), game.crystals + 1);
        game.score += 10;
        audio.crystal();
        hud.flash('#c07bff');
        hud.banner('Crystal +10', 1200);
        if (game.crystals >= crystalTotal()) {
          window.setTimeout(() => endGame('Every crystal is yours. The isles are cleared.', true), 420);
        }
      }
      if (block === BLOCK.FLIP_PAD) audio.deny();
    },
    onPlace() {
      audio.place();
    },
    onDenied() {
      audio.deny();
    },
    onJump() {
      audio.jump();
    },
    onFlip(reason) {
      audio.flip();
      hud.flash('#c6ecff');
      hud.banner(reason === 'pad' ? 'Flip Pad!' : 'Gravity Flipped');
    },
    onVoid(reason) {
      audio.fall();
      hud.flash('#ff9c7a');
      endGame(reason, false);
    },
  },
});

player.reset();
player.setActive(false);

// ---- game flow ----

function viewModel() {
  return {
    score: game.score,
    crystals: game.crystals,
    crystalTotal: crystalTotal(),
    mined: game.mined,
    flipRemaining: game.shotFlip ?? player.getFlipRemaining(),
    up: game.shotUp ?? player.getUp(),
    selected: player.getSelected(),
    inventory: player.inventory(),
  };
}

function startGame() {
  if (game.over) return;
  if (game.running && !game.paused) return;
  audio.resume();
  hud.hideTitle();
  hud.hideGameOver();
  hud.showPause(false);
  game.running = true;
  game.paused = false;
  player.setActive(true);
  player.requestLock();
}

function setPaused(paused) {
  if (game.over || !game.running) return;
  game.paused = paused;
  player.setActive(!paused);
  hud.showPause(paused);
  if (paused) player.releaseLock();
  else player.requestLock();
}

function restartGame() {
  audio.resume();
  world.regenerate(seed);
  mesher.buildAll();
  player.reset();
  player.setActive(true);
  game.running = true;
  game.paused = false;
  game.over = false;
  game.score = 0;
  game.crystals = 0;
  game.mined = 0;
  game.collected.clear();
  game.shotFlip = null;
  game.shotUp = null;
  hud.hideGameOver();
  hud.hideTitle();
  hud.showPause(false);
  player.requestLock();
}

function endGame(reason, won) {
  if (game.over) return;
  game.over = true;
  game.running = false;
  player.setActive(false);
  player.releaseLock();
  if (won) audio.win();
  hud.showGameOver({ score: game.score, reason, won });
}

// ---- keys outside the player's own controls ----

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (key === 'r' && game.over) restartGame();
  if (key === 'p' && game.running && !game.over) {
    event.preventDefault();
    setPaused(!game.paused);
  }
});

document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  if (!locked && game.running && !game.paused && !game.over) setPaused(true);
});

document.addEventListener('pointerlockerror', () => {
  hud.banner('Click the world to look around', 1400);
});

// ---- screenshot staging ----

function placeBlock(x, y, z, block) {
  const previous = world.get(x, y, z);
  if (previous === block) return;
  world.set(x, y, z, block);
  mesher.onEdit(world.index(x, y, z), previous, block);
}

// The player's camera looks along (-sin yaw, -cos yaw), so aim at the opposite offset.
function facingYaw(fromX, fromZ, toX, toZ) {
  return Math.atan2(fromX - toX, fromZ - toZ);
}

function stageStart() {
  cinematic = true;
  render.camera.position.set(64, 42, 76);
  render.camera.lookAt(24, 46, 24);
  hud.showTitle();
  game.shotFlip = 45;
  game.shotUp = 1;
}

function stagePlay() {
  cinematic = true;
  hud.hideTitle();

  // A fixed external vantage clear of both islands: the ground island (x 1..43, y 17..26,
  // z 3..43) fills the lower half of frame, the sky island (x 9..39, y 70..81, z 8..40) sits
  // above it, and the sky crystals hang on the sky island's underside in plain sight. The
  // vantage is close enough to the low isle that the villagers read as people, not specks.
  const crystal = world.crystals
    .filter((entry) => entry.zone === 'low')
    .sort((a, b) => b.x - a.x)[0] ?? world.crystals[0];
  const ground = world.groundSurfaceAt(crystal.x - 4, crystal.z + 6);
  const feetY = (ground > 0 ? ground : crystal.y - 1) + 1;

  player.setPose({
    x: crystal.x - 3.5,
    y: feetY,
    z: crystal.z + 6.5,
    up: 1,
    yaw: facingYaw(crystal.x - 3.5, crystal.z + 6.5, crystal.x + 0.5, crystal.z + 0.5),
    pitch: 0.1,
  });

  render.camera.fov = 72;
  render.camera.updateProjectionMatrix();
  render.camera.position.set(64, 29, 64);
  render.camera.lookAt(24, 42, 24);

  // Two villagers wait on the near grass, front-right and front-left of the low island,
  // clear of the bottom-centre hotbar and banner, facing the camera; the third keeps
  // wandering behind them.
  villagers.place(0, 40, 32, 0.62, 999);
  villagers.place(1, 15, 39, 0.7, 999);

  game.score = 41;
  game.crystals = 2;
  game.mined = 21;
  game.shotFlip = 18;
  game.shotUp = 1;
}

function stageEnd() {
  cinematic = true;
  hud.hideTitle();
  render.camera.position.set(18, 40, 62);
  render.camera.lookAt(24, 24, 26);
  game.score = 34;
  game.crystals = 2;
  game.mined = 14;
  game.shotFlip = 31;
  game.shotUp = 1;
  hud.showGameOver({
    score: game.score,
    reason: 'You fell off the low isles and kept going.',
    won: false,
  });
}

if (isShot) {
  if (shot === 'start') stageStart();
  if (shot === 'play') stagePlay();
  if (shot === 'end') stageEnd();
} else {
  hud.showTitle();
}

// ---- frame loop ----

let lastFrame = performance.now();
let elapsed = 0;
let frames = 0;

function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000));
  lastFrame = now;
  elapsed += dt;

  render.update(dt);
  mesher.update(elapsed);
  villagers.update(dt);

  if (game.running && !game.paused && !game.over) player.update(dt);
  else if (!cinematic) player.applyCamera();

  hud.update(viewModel());
  render.render();

  frames += 1;
  if (isShot && frames === 24 && !window.__shotReady) {
    window.__shotReady = true;
    document.body.dataset.shotReady = '1';
  }
  window.requestAnimationFrame(frame);
}

window.requestAnimationFrame(frame);
