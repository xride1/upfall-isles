// main.js - bootstraps Upfall Isles: builds the seeded world, its instanced meshes, the
// scene, the player and the HUD, wires the rules together and runs the frame loop. It also
// stages the three screenshot scenes behind ?shot=start|play|end&seed=N.

import { createWorld, BLOCK } from './world.js';
import { createMesher } from './mesher.js';
import { createRender } from './render.js';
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

function facingYaw(fromX, fromZ, toX, toZ) {
  return Math.atan2(toX - fromX, toZ - fromZ);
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

  const crystal = world.crystals.find((entry) => entry.zone === 'sky') ?? world.crystals[0];
  const underside = world.skyUndersideAt(crystal.x + 2, crystal.z + 1);
  const spotX = crystal.x + 2;
  const spotZ = crystal.z + 1;
  const feetY = underside > 0 ? underside : crystal.y + 2;

  // A short timber ledge hanging under the sky island, and a block already dug out of its face.
  for (let step = 0; step < 4; step += 1) {
    placeBlock(spotX - 1 - step, feetY - 1, spotZ, BLOCK.WOOD);
    placeBlock(spotX - 1 - step, feetY - 1, spotZ - 1, BLOCK.WOOD);
  }
  placeBlock(crystal.x, crystal.y + 2, crystal.z + 2, BLOCK.AIR);
  placeBlock(crystal.x + 1, crystal.y + 2, crystal.z + 2, BLOCK.AIR);

  player.setPose({
    x: spotX + 0.5,
    y: feetY,
    z: spotZ + 0.5,
    up: -1,
    yaw: facingYaw(spotX + 0.5, spotZ + 0.5, crystal.x + 0.5, crystal.z + 0.5),
    pitch: -0.05,
  });

  // Frame the hanging crystal and the ledge from just off the island underside.
  render.camera.position.set(spotX + 5.5, feetY - 3.2, spotZ + 5.5);
  render.camera.lookAt(crystal.x + 0.5, crystal.y + 0.5, crystal.z + 0.5);

  game.score = 41;
  game.crystals = 2;
  game.mined = 21;
  game.shotFlip = 18;
  game.shotUp = -1;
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
