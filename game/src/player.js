// player.js - the first-person body of Upfall Isles and its rules.
// Pointer-lock look, WASD walking, Space jumping, a voxel raycast for mining and placing,
// AABB collision against the blocks, and gravity that can point down or up: the clock flips
// it every 45 seconds, a Flip Pad flips it on touch, and G flips it by hand. The camera rolls
// a half turn when gravity is up, so the sky island's underside becomes the floor.

import { BLOCK, HOTBAR_BLOCKS } from './world.js';

const HEIGHT = 1.78;
const HALF_WIDTH = 0.32;
const EYE_HEIGHT = 1.62;
const WALK_SPEED = 5.6;
const GRAVITY_ACCEL = 26;
const JUMP_SPEED = 8.4;
const REACH = 6;
const LOOK_SENSITIVITY = 0.0022;
const FLIP_SECONDS = 45;
const PAD_COOLDOWN_SECONDS = 5;
const STEP = 0.12;

const STARTING_BLOCKS = [
  [BLOCK.GRASS, 12],
  [BLOCK.DIRT, 20],
  [BLOCK.STONE, 28],
  [BLOCK.WOOD, 10],
  [BLOCK.CRYSTAL, 0],
];

function clamp(value, low, high) {
  return Math.max(low, Math.min(high, value));
}

export function createPlayer({ camera, world, mesher, dom, events }) {
  const position = new THREE.Vector3();
  const velocity = new THREE.Vector3();
  const keys = new Set();
  const inventory = new Map();

  const state = {
    yaw: 0,
    pitch: -0.06,
    up: 1,
    grounded: false,
    jumpQueued: false,
    flipTimer: FLIP_SECONDS,
    padCooldown: 0,
    selected: 0,
    active: false,
    locked: false,
    dead: false,
  };

  function blockInventory() {
    return HOTBAR_BLOCKS.map((block) => ({ block, count: inventory.get(block) ?? 0 }));
  }

  function reset() {
    const spawn = world.spawn;
    position.set(spawn.x, spawn.y, spawn.z);
    velocity.set(0, 0, 0);
    state.yaw = spawn.yaw ?? 0;
    state.pitch = spawn.pitch ?? -0.06;
    state.up = 1;
    state.grounded = false;
    state.jumpQueued = false;
    state.flipTimer = FLIP_SECONDS;
    state.padCooldown = 0;
    state.selected = 0;
    state.dead = false;
    inventory.clear();
    for (const [block, count] of STARTING_BLOCKS) inventory.set(block, count);
    keys.clear();
    applyCamera();
  }

  // ---- collision ----

  function collidesBox(x, y, z) {
    const yLow = state.up > 0 ? y : y - HEIGHT;
    const yHigh = state.up > 0 ? y + HEIGHT : y;
    const xLow = Math.floor(x - HALF_WIDTH);
    const xHigh = Math.floor(x + HALF_WIDTH - 1e-4);
    const zLow = Math.floor(z - HALF_WIDTH);
    const zHigh = Math.floor(z + HALF_WIDTH - 1e-4);
    const bLow = Math.floor(yLow);
    const bHigh = Math.floor(yHigh - 1e-4);
    for (let bx = xLow; bx <= xHigh; bx += 1) {
      for (let bz = zLow; bz <= zHigh; bz += 1) {
        for (let by = bLow; by <= bHigh; by += 1) {
          if (world.get(bx, by, bz) !== BLOCK.AIR) return true;
        }
      }
    }
    return false;
  }

  function moveAxis(axis, amount) {
    if (amount === 0) return;
    const before = position[axis];
    position[axis] += amount;
    if (!collidesBox(position.x, position.y, position.z)) return;
    position[axis] = before;
    if (axis === 'y') {
      if (amount * state.up < 0) state.grounded = true;
      velocity.y = 0;
    } else {
      velocity[axis] = 0;
    }
  }

  function moveWithCollisions(dt) {
    const distance = Math.hypot(velocity.x * dt, velocity.y * dt, velocity.z * dt);
    const steps = Math.max(1, Math.ceil(distance / STEP));
    const slice = dt / steps;
    for (let i = 0; i < steps; i += 1) {
      moveAxis('y', velocity.y * slice);
      moveAxis('x', velocity.x * slice);
      moveAxis('z', velocity.z * slice);
    }
    if (collidesBox(position.x, position.y - state.up * 0.05, position.z)) state.grounded = true;
  }

  // ---- camera ----

  function applyCamera() {
    camera.position.set(position.x, position.y + state.up * EYE_HEIGHT, position.z);
    camera.rotation.set(state.pitch, state.yaw, state.up > 0 ? 0 : Math.PI);
  }

  // ---- voxel raycast (Amanatides & Woo) ----

  function raycastVoxel(maxDistance = REACH) {
    const origin = camera.position.clone();
    const direction = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
    let x = Math.floor(origin.x);
    let y = Math.floor(origin.y);
    let z = Math.floor(origin.z);
    const stepX = direction.x >= 0 ? 1 : -1;
    const stepY = direction.y >= 0 ? 1 : -1;
    const stepZ = direction.z >= 0 ? 1 : -1;
    const deltaX = direction.x === 0 ? Infinity : Math.abs(1 / direction.x);
    const deltaY = direction.y === 0 ? Infinity : Math.abs(1 / direction.y);
    const deltaZ = direction.z === 0 ? Infinity : Math.abs(1 / direction.z);
    let maxX = direction.x === 0 ? Infinity : (stepX > 0 ? x + 1 - origin.x : origin.x - x) / Math.abs(direction.x);
    let maxY = direction.y === 0 ? Infinity : (stepY > 0 ? y + 1 - origin.y : origin.y - y) / Math.abs(direction.y);
    let maxZ = direction.z === 0 ? Infinity : (stepZ > 0 ? z + 1 - origin.z : origin.z - z) / Math.abs(direction.z);
    let normalX = 0;
    let normalY = 0;
    let normalZ = 0;
    let distance = 0;

    for (let guard = 0; guard < 80; guard += 1) {
      if (distance > maxDistance) return null;
      if (world.get(x, y, z) !== BLOCK.AIR) {
        return { x, y, z, normalX, normalY, normalZ, distance };
      }
      if (maxX < maxY && maxX < maxZ) {
        x += stepX;
        distance = maxX;
        maxX += deltaX;
        normalX = -stepX;
        normalY = 0;
        normalZ = 0;
      } else if (maxY < maxZ) {
        y += stepY;
        distance = maxY;
        maxY += deltaY;
        normalX = 0;
        normalY = -stepY;
        normalZ = 0;
      } else {
        z += stepZ;
        distance = maxZ;
        maxZ += deltaZ;
        normalX = 0;
        normalY = 0;
        normalZ = -stepZ;
      }
    }
    return null;
  }

  // ---- mining and building ----

  function mine() {
    if (!state.active || state.dead) return;
    const hit = raycastVoxel();
    if (!hit) return;
    const block = world.get(hit.x, hit.y, hit.z);
    if (block === BLOCK.AIR) return;
    const index = world.index(hit.x, hit.y, hit.z);
    const wasCrystal = world.crystals.some((crystal) => crystal.index === index);
    world.set(hit.x, hit.y, hit.z, BLOCK.AIR);
    mesher.onEdit(index, block, BLOCK.AIR);
    inventory.set(block, (inventory.get(block) ?? 0) + 1);
    if (world.pads.some((pad) => pad.index === index)) {
      world.pads = world.pads.filter((pad) => pad.index !== index);
    }
    events.onMine?.(block, index, wasCrystal);
  }

  function blockWouldTrapPlayer(x, y, z) {
    const yLow = state.up > 0 ? position.y : position.y - HEIGHT;
    const yHigh = state.up > 0 ? position.y + HEIGHT : position.y;
    return (
      x + 1 > position.x - HALF_WIDTH &&
      x < position.x + HALF_WIDTH &&
      z + 1 > position.z - HALF_WIDTH &&
      z < position.z + HALF_WIDTH &&
      y + 1 > yLow &&
      y < yHigh
    );
  }

  function place() {
    if (!state.active || state.dead) return;
    const block = HOTBAR_BLOCKS[state.selected];
    if ((inventory.get(block) ?? 0) <= 0) {
      events.onDenied?.();
      return;
    }
    const hit = raycastVoxel();
    if (!hit) return;
    const x = hit.x + hit.normalX;
    const y = hit.y + hit.normalY;
    const z = hit.z + hit.normalZ;
    if (world.get(x, y, z) !== BLOCK.AIR) return;
    if (blockWouldTrapPlayer(x, y, z)) return;
    world.set(x, y, z, block);
    mesher.onEdit(world.index(x, y, z), BLOCK.AIR, block);
    inventory.set(block, (inventory.get(block) ?? 0) - 1);
    events.onPlace?.(block);
  }

  // ---- gravity ----

  function flip(reason) {
    if (state.dead) return;
    state.up *= -1;
    position.y += state.up < 0 ? HEIGHT : -HEIGHT;
    velocity.y = 0;
    state.grounded = false;
    state.flipTimer = FLIP_SECONDS;
    events.onFlip?.(reason);
  }

  function touchingFlipPad() {
    const yLow = state.up > 0 ? position.y - 0.28 : position.y - HEIGHT - 0.02;
    const yHigh = state.up > 0 ? position.y + HEIGHT + 0.02 : position.y + 0.28;
    const xLow = Math.floor(position.x - HALF_WIDTH);
    const xHigh = Math.floor(position.x + HALF_WIDTH);
    const zLow = Math.floor(position.z - HALF_WIDTH);
    const zHigh = Math.floor(position.z + HALF_WIDTH);
    const bLow = Math.floor(yLow);
    const bHigh = Math.floor(yHigh);
    for (let bx = xLow; bx <= xHigh; bx += 1) {
      for (let bz = zLow; bz <= zHigh; bz += 1) {
        for (let by = bLow; by <= bHigh; by += 1) {
          if (world.get(bx, by, bz) === BLOCK.FLIP_PAD) return true;
        }
      }
    }
    return false;
  }

  function checkVoid() {
    if (position.y < -40) {
      state.dead = true;
      state.active = false;
      events.onVoid?.('You fell off the low isles and kept going.');
    } else if (position.y > 120) {
      state.dead = true;
      state.active = false;
      events.onVoid?.('You fell up past the sky island and kept going.');
    }
  }

  // ---- per-frame update ----

  function update(dt) {
    if (!state.active || state.dead) {
      applyCamera();
      return;
    }

    if (state.padCooldown > 0) state.padCooldown -= dt;
    state.flipTimer -= dt;
    if (state.flipTimer <= 0) flip('clock');

    const forwardInput = (keys.has('w') ? 1 : 0) - (keys.has('s') ? 1 : 0);
    const strafeInput = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0);
    const sin = Math.sin(state.yaw);
    const cos = Math.cos(state.yaw);
    const forwardX = -sin;
    const forwardZ = -cos;
    const rightSign = state.up > 0 ? 1 : -1;
    let wishX = forwardX * forwardInput + cos * rightSign * strafeInput;
    let wishZ = forwardZ * forwardInput + -sin * rightSign * strafeInput;
    const wishLength = Math.hypot(wishX, wishZ);
    if (wishLength > 0) {
      wishX = (wishX / wishLength) * WALK_SPEED;
      wishZ = (wishZ / wishLength) * WALK_SPEED;
    }
    const control = state.grounded ? 16 : 5.5;
    const blend = Math.min(1, control * dt);
    velocity.x += (wishX - velocity.x) * blend;
    velocity.z += (wishZ - velocity.z) * blend;

    if (state.jumpQueued) {
      if (state.grounded) {
        velocity.y = state.up * JUMP_SPEED;
        state.grounded = false;
        events.onJump?.();
      }
      state.jumpQueued = false;
    }

    velocity.y -= state.up * GRAVITY_ACCEL * dt;
    moveWithCollisions(dt);

    if (state.padCooldown <= 0 && touchingFlipPad()) {
      state.padCooldown = PAD_COOLDOWN_SECONDS;
      flip('pad');
    }

    checkVoid();
    applyCamera();
  }

  // ---- input ----

  function onKeyDown(event) {
    const key = event.key.toLowerCase();
    if (['w', 'a', 's', 'd'].includes(key)) keys.add(key);
    if (key === ' ') {
      event.preventDefault();
      if (!event.repeat) state.jumpQueued = true;
    }
    if (key >= '1' && key <= '5') state.selected = Number(key) - 1;
    if (key === 'g' && !event.repeat) {
      if (state.active && !state.dead) flip('manual');
    }
  }

  function onKeyUp(event) {
    keys.delete(event.key.toLowerCase());
  }

  function onMouseMove(event) {
    if (!state.locked) return;
    const yawSign = state.up > 0 ? -1 : 1;
    state.yaw += yawSign * event.movementX * LOOK_SENSITIVITY;
    state.pitch = clamp(state.pitch - event.movementY * LOOK_SENSITIVITY, -1.54, 1.54);
  }

  function onMouseDown(event) {
    if (!state.locked || !state.active) return;
    if (event.button === 0) mine();
    else if (event.button === 2) place();
  }

  function onWheel(event) {
    if (!state.active) return;
    state.selected = (state.selected + (event.deltaY > 0 ? 1 : -1) + HOTBAR_BLOCKS.length) % HOTBAR_BLOCKS.length;
  }

  function onContextMenu(event) {
    event.preventDefault();
  }

  function onPointerLockChange() {
    state.locked = document.pointerLockElement === dom;
    events.onLockChange?.(state.locked);
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  document.addEventListener('mousemove', onMouseMove);
  document.addEventListener('mousedown', onMouseDown);
  document.addEventListener('pointerlockchange', onPointerLockChange);
  dom.addEventListener('wheel', onWheel, { passive: true });
  dom.addEventListener('contextmenu', onContextMenu);

  return {
    update,
    applyCamera,
    reset,
    flip,
    mine,
    place,
    setActive(active) {
      state.active = active;
      if (!active) keys.clear();
    },
    requestLock() {
      if (document.pointerLockElement !== dom) {
        const request = dom.requestPointerLock();
        if (request && typeof request.catch === 'function') request.catch(() => {});
      }
    },
    releaseLock() {
      if (document.pointerLockElement === dom) document.exitPointerLock();
    },
    isLocked() {
      return state.locked;
    },
    setPose(pose) {
      if (pose.x !== undefined) position.x = pose.x;
      if (pose.y !== undefined) position.y = pose.y;
      if (pose.z !== undefined) position.z = pose.z;
      if (pose.yaw !== undefined) state.yaw = pose.yaw;
      if (pose.pitch !== undefined) state.pitch = pose.pitch;
      if (pose.up !== undefined) state.up = pose.up;
      velocity.set(0, 0, 0);
      applyCamera();
    },
    getPosition() {
      return position;
    },
    getUp() {
      return state.up;
    },
    getFlipRemaining() {
      return state.flipTimer;
    },
    getSelected() {
      return state.selected;
    },
    isGrounded() {
      return state.grounded;
    },
    inventory: blockInventory,
    hasBlock(block) {
      return (inventory.get(block) ?? 0) > 0;
    },
    give(block, count) {
      inventory.set(block, (inventory.get(block) ?? 0) + count);
    },
  };
}
