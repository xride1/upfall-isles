// world.js - the block world of Upfall Isles.
// A seeded generator builds two islands: a low island of grass, stone and ore, and an
// upside-down sky island above it whose grass face points at the ground. Crystals spawn on
// both islands and deep underground; Flip Pads sit on both walking surfaces.

export const SIZE_X = 48;
export const SIZE_Y = 128;
export const SIZE_Z = 48;
export const CENTER_X = SIZE_X / 2;
export const CENTER_Z = SIZE_Z / 2;

export const AIR = 0;

export const BLOCK = {
  AIR: 0,
  GRASS: 1,
  DIRT: 2,
  STONE: 3,
  DEEPSTONE: 4,
  WOOD: 5,
  LEAVES: 6,
  CRYSTAL: 7,
  FLIP_PAD: 8,
  ORE: 9,
};

// One entry per block id: the name the HUD and the tooltips use, its own colour, and how
// hard it glows. Every colour here is drawn for this game, not borrowed.
export const BLOCK_INFO = {
  [BLOCK.GRASS]: { name: 'Grass', color: 0x7fc86a, glow: 0 },
  [BLOCK.DIRT]: { name: 'Dirt', color: 0x8a5f3c, glow: 0 },
  [BLOCK.STONE]: { name: 'Stone', color: 0x9aa4b8, glow: 0 },
  [BLOCK.DEEPSTONE]: { name: 'Deepstone', color: 0x6a6f86, glow: 0 },
  [BLOCK.WOOD]: { name: 'Wood', color: 0xb98a56, glow: 0 },
  [BLOCK.LEAVES]: { name: 'Leaves', color: 0x3f9a6d, glow: 0 },
  [BLOCK.CRYSTAL]: { name: 'Crystal', color: 0xc07bff, glow: 0.9 },
  [BLOCK.FLIP_PAD]: { name: 'Flip Pad', color: 0x4fe3ff, glow: 0.8 },
  [BLOCK.ORE]: { name: 'Ember Ore', color: 0xffb15c, glow: 0.45 },
};

// The five blocks the hotbar offers, in key order.
export const HOTBAR_BLOCKS = [BLOCK.GRASS, BLOCK.DIRT, BLOCK.STONE, BLOCK.WOOD, BLOCK.CRYSTAL];

export function isSolid(block) {
  return block !== AIR;
}

export function indexOf(x, y, z) {
  return (y * SIZE_Z + z) * SIZE_X + x;
}

export function coordsOf(index) {
  const x = index % SIZE_X;
  const z = Math.floor(index / SIZE_X) % SIZE_Z;
  const y = Math.floor(index / (SIZE_X * SIZE_Z));
  return { x, y, z };
}

// mulberry32: a small deterministic generator, so ?seed=N rebuilds the same isles.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Smooth tiling value noise over a random lattice: the hills, the island outlines and the
// height of the sky island's underside all come from it.
function createNoise(random, cells) {
  const lattice = new Float32Array(cells * cells);
  for (let i = 0; i < lattice.length; i += 1) lattice[i] = random();
  const wrap = (v) => ((v % cells) + cells) % cells;
  const at = (i, j) => lattice[wrap(j) * cells + wrap(i)];
  const smooth = (t) => t * t * (3 - 2 * t);
  return function sample(x, y) {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const tx = smooth(x - x0);
    const ty = smooth(y - y0);
    const a = at(x0, y0);
    const b = at(x0 + 1, y0);
    const c = at(x0, y0 + 1);
    const d = at(x0 + 1, y0 + 1);
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
  };
}

function pick(list, random) {
  return list[Math.floor(random() * list.length) % list.length];
}

export function createWorld(seed) {
  const voxels = new Uint8Array(SIZE_X * SIZE_Y * SIZE_Z);

  // Per-column bookkeeping, rebuilt by generate().
  const groundTop = new Int16Array(SIZE_X * SIZE_Z).fill(-1);
  const skyBottom = new Int16Array(SIZE_X * SIZE_Z).fill(-1);

  const world = {
    seed,
    spawn: { x: CENTER_X + 0.5, y: 30, z: CENTER_Z + 8.5, yaw: 0, pitch: -0.06 },
    crystals: [],
    pads: [],
    flowers: [],
    get(x, y, z) {
      if (x < 0 || x >= SIZE_X || y < 0 || y >= SIZE_Y || z < 0 || z >= SIZE_Z) return AIR;
      return voxels[indexOf(x, y, z)];
    },
    set(x, y, z, block) {
      if (x < 0 || x >= SIZE_X || y < 0 || y >= SIZE_Y || z < 0 || z >= SIZE_Z) return;
      voxels[indexOf(x, y, z)] = block;
    },
    isSolid(x, y, z) {
      return world.get(x, y, z) !== AIR;
    },
    index: indexOf,
    coords: coordsOf,
    groundSurfaceAt(x, z) {
      if (x < 0 || x >= SIZE_X || z < 0 || z >= SIZE_Z) return -1;
      return groundTop[z * SIZE_X + x];
    },
    skyUndersideAt(x, z) {
      if (x < 0 || x >= SIZE_X || z < 0 || z >= SIZE_Z) return -1;
      return skyBottom[z * SIZE_X + x];
    },
    forEachBlock(callback) {
      for (let index = 0; index < voxels.length; index += 1) {
        const block = voxels[index];
        if (block !== AIR) callback(index, block);
      }
    },
    regenerate(nextSeed) {
      generate(nextSeed ?? world.seed);
    },
  };

  function generate(nextSeed) {
    const random = mulberry32(nextSeed >>> 0);
    const edgeNoise = createNoise(random, 8);
    const hillNoise = createNoise(random, 8);
    const skyNoise = createNoise(random, 8);

    voxels.fill(AIR);
    groundTop.fill(-1);
    skyBottom.fill(-1);
    world.seed = nextSeed;
    world.crystals = [];
    world.pads = [];
    world.flowers = [];

    // ---- the low island: grass on top, dirt beneath, stone and deepstone below ----
    for (let x = 0; x < SIZE_X; x += 1) {
      for (let z = 0; z < SIZE_Z; z += 1) {
        const dx = x + 0.5 - CENTER_X;
        const dz = z + 0.5 - CENTER_Z;
        const radius = Math.hypot(dx, dz);
        const angle = Math.atan2(dz, dx);
        const rim = edgeNoise(Math.cos(angle) * 2.5 + 4, Math.sin(angle) * 2.5 + 4);
        const islandRadius = 17 + rim * 7;
        if (radius > islandRadius) continue;

        const edge = radius / islandRadius;
        const hill = hillNoise(x * 0.17, z * 0.17);
        const top = Math.round(21 + hill * 5 - edge * edge * 5);
        const thickness = Math.max(3, Math.round(12 * (1 - edge * edge * 0.9)));
        const bottom = top - thickness;
        groundTop[z * SIZE_X + x] = top;

        for (let y = bottom; y <= top; y += 1) {
          let block = BLOCK.STONE;
          if (y === top) block = BLOCK.GRASS;
          else if (y > top - 3) block = BLOCK.DIRT;
          else if (y < bottom + 3) block = BLOCK.DEEPSTONE;
          world.set(x, y, z, block);
        }
      }
    }

    // ---- the sky island: mirrored, its grass face looking down at the low island ----
    for (let x = 0; x < SIZE_X; x += 1) {
      for (let z = 0; z < SIZE_Z; z += 1) {
        const dx = x + 0.5 - CENTER_X;
        const dz = z + 0.5 - CENTER_Z;
        const radius = Math.hypot(dx, dz);
        const angle = Math.atan2(dz, dx);
        const rim = edgeNoise(Math.cos(angle) * 2.1 + 1.5, Math.sin(angle) * 2.1 + 1.5);
        const islandRadius = 13 + rim * 6;
        if (radius > islandRadius) continue;

        const edge = radius / islandRadius;
        const swell = skyNoise(x * 0.2, z * 0.2);
        const bottom = Math.round(69 + swell * 3 + edge * edge * 4);
        const thickness = Math.max(3, Math.round(9 * (1 - edge * edge * 0.85)));
        const top = bottom + thickness;
        skyBottom[z * SIZE_X + x] = bottom;

        for (let y = bottom; y <= top; y += 1) {
          let block = BLOCK.STONE;
          if (y === bottom) block = BLOCK.GRASS;
          else if (y < bottom + 3) block = BLOCK.DIRT;
          else if (y === top) block = BLOCK.DEEPSTONE;
          world.set(x, y, z, block);
        }
      }
    }

    // ---- ore veins scattered through the stone of both islands ----
    for (let vein = 0; vein < 34; vein += 1) {
      let x = Math.floor(random() * SIZE_X);
      let y = 14 + Math.floor(random() * 48);
      let z = Math.floor(random() * SIZE_Z);
      const sky = random() > 0.5;
      if (sky) y = 62 + Math.floor(random() * 14);
      for (let step = 0; step < 3 + Math.floor(random() * 3); step += 1) {
        const block = world.get(x, y, z);
        if (block === BLOCK.STONE || block === BLOCK.DEEPSTONE) world.set(x, y, z, BLOCK.ORE);
        x += Math.floor(random() * 3) - 1;
        y += Math.floor(random() * 3) - 1;
        z += Math.floor(random() * 3) - 1;
      }
    }

    // ---- trees: upright on the low island, hanging from the sky island ----
    const treeColumns = new Set();
    const clearOfSpawn = (x, z) => Math.hypot(x + 0.5 - CENTER_X, z + 0.5 - CENTER_Z) > 5;

    function plantTree(x, z, baseY, direction) {
      const trunk = 4 + Math.floor(random() * 3);
      for (let i = 1; i <= trunk; i += 1) world.set(x, baseY + direction * i, z, BLOCK.WOOD);
      const crownY = baseY + direction * (trunk + 1);
      for (let ox = -2; ox <= 2; ox += 1) {
        for (let oz = -2; oz <= 2; oz += 1) {
          for (let oy = -1; oy <= 2; oy += 1) {
            const spread = ox * ox + oz * oz * 0.9 + oy * oy * 1.4;
            if (spread > 6.4) continue;
            if (random() < 0.13) continue;
            const lx = x + ox;
            const lz = z + oz;
            const ly = crownY + direction * oy;
            if (world.get(lx, ly, lz) === AIR) world.set(lx, ly, lz, BLOCK.LEAVES);
          }
        }
      }
      treeColumns.add(z * SIZE_X + x);
    }

    let planted = 0;
    for (let attempt = 0; attempt < 500 && planted < 9; attempt += 1) {
      const angle = random() * Math.PI * 2;
      const radius = 7 + random() * 10;
      const x = Math.round(CENTER_X + Math.cos(angle) * radius);
      const z = Math.round(CENTER_Z + Math.sin(angle) * radius);
      const top = world.groundSurfaceAt(x, z);
      if (top < 0) continue;
      if (!clearOfSpawn(x, z)) continue;
      if (treeColumns.has(z * SIZE_X + x)) continue;
      plantTree(x, z, top, 1);
      planted += 1;
    }

    planted = 0;
    for (let attempt = 0; attempt < 400 && planted < 6; attempt += 1) {
      const angle = random() * Math.PI * 2;
      const radius = 5 + random() * 8;
      const x = Math.round(CENTER_X + Math.cos(angle) * radius);
      const z = Math.round(CENTER_Z + Math.sin(angle) * radius);
      const bottom = world.skyUndersideAt(x, z);
      if (bottom < 0) continue;
      if (treeColumns.has(z * SIZE_X + x)) continue;
      plantTree(x, z, bottom, -1);
      planted += 1;
    }

    // ---- crystals and Flip Pads, on both islands and underground ----
    const lowColumns = [];
    const skyColumns = [];
    for (let x = 0; x < SIZE_X; x += 1) {
      for (let z = 0; z < SIZE_Z; z += 1) {
        const slot = z * SIZE_X + x;
        if (treeColumns.has(slot)) continue;
        const dx = x + 0.5 - CENTER_X;
        const dz = z + 0.5 - CENTER_Z;
        const radius = Math.hypot(dx, dz);
        if (groundTop[slot] >= 0 && radius > 6 && radius < 16) lowColumns.push({ x, z, radius });
        if (skyBottom[slot] >= 0 && radius > 4 && radius < 13) skyColumns.push({ x, z, radius });
      }
    }
    const shuffle = (list) => {
      for (let i = list.length - 1; i > 0; i -= 1) {
        const j = Math.floor(random() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
      }
      return list;
    };
    shuffle(lowColumns);
    shuffle(skyColumns);

    function addCrystal(x, y, z, zone) {
      if (world.get(x, y, z) !== AIR) return false;
      world.set(x, y, z, BLOCK.CRYSTAL);
      world.crystals.push({ x, y, z, zone, index: indexOf(x, y, z) });
      return true;
    }

    function addPad(x, y, z) {
      world.set(x, y, z, BLOCK.FLIP_PAD);
      world.pads.push({ x, y, z, index: indexOf(x, y, z) });
    }

    const lowSurface = lowColumns.slice(0, 8);
    const skySurface = skyColumns.slice(0, 6);

    // Two crystals standing on the low island's grass.
    for (let i = 0; i < 2 && i < lowSurface.length; i += 1) {
      const column = lowSurface[i];
      const top = groundTop[column.z * SIZE_X + column.x];
      if (!addCrystal(column.x, top + 1, column.z, 'low')) {
        for (let y = top + 2; y < top + 5 && !addCrystal(column.x, y, column.z, 'low'); y += 1);
      }
    }
    // Two hanging under the sky island's grass face.
    for (let i = 0; i < 2 && i < skySurface.length; i += 1) {
      const column = skySurface[i];
      const bottom = skyBottom[column.z * SIZE_X + column.x];
      if (!addCrystal(column.x, bottom - 1, column.z, 'sky')) {
        for (let y = bottom - 2; y > bottom - 5 && !addCrystal(column.x, y, column.z, 'sky'); y -= 1);
      }
    }
    // One buried in each island, so digging pays too.
    if (lowColumns.length > 3) {
      const column = lowColumns[3];
      const top = groundTop[column.z * SIZE_X + column.x];
      for (let y = top - 3; y > top - 8; y -= 1) {
        const block = world.get(column.x, y, column.z);
        if (block === BLOCK.STONE || block === BLOCK.DEEPSTONE) {
          world.set(column.x, y, column.z, BLOCK.CRYSTAL);
          world.crystals.push({ x: column.x, y, z: column.z, zone: 'low-deep', index: indexOf(column.x, y, column.z) });
          break;
        }
      }
    }
    if (skyColumns.length > 3) {
      const column = skyColumns[3];
      const bottom = skyBottom[column.z * SIZE_X + column.x];
      for (let y = bottom + 3; y < bottom + 9; y += 1) {
        const block = world.get(column.x, y, column.z);
        if (block === BLOCK.STONE || block === BLOCK.DEEPSTONE) {
          world.set(column.x, y, column.z, BLOCK.CRYSTAL);
          world.crystals.push({ x: column.x, y, z: column.z, zone: 'sky-deep', index: indexOf(column.x, y, column.z) });
          break;
        }
      }
    }

    // Flip Pads flush with both walking surfaces.
    const padSpots = [];
    for (const column of lowSurface.slice(2, 5)) padSpots.push({ ...column, y: groundTop[column.z * SIZE_X + column.x], sky: false });
    for (const column of skySurface.slice(2, 4)) padSpots.push({ ...column, y: skyBottom[column.z * SIZE_X + column.x], sky: true });
    for (const spot of padSpots) addPad(spot.x, spot.y, spot.z);

    // ---- flowers: seeded blossoms on both islands' grass, the sky island's hanging face ----
    const flowerColors = [0xff6b81, 0xffd166, 0xc07bff, 0xf4f7ff, 0x7bd3ff];
    for (let attempt = 0; attempt < 160 && world.flowers.length < 64; attempt += 1) {
      const sky = attempt % 2 === 1;
      const x = 1 + Math.floor(random() * (SIZE_X - 2));
      const z = 1 + Math.floor(random() * (SIZE_Z - 2));
      const slot = z * SIZE_X + x;
      if (treeColumns.has(slot)) continue;
      const surface = sky ? skyBottom[slot] : groundTop[slot];
      if (surface < 0) continue;
      if (world.get(x, surface, z) !== BLOCK.GRASS) continue;
      const y = sky ? surface - 1 : surface + 1;
      if (world.get(x, y, z) !== AIR) continue;
      const color = flowerColors[Math.floor(random() * flowerColors.length)];
      world.flowers.push({ x, y, z, color, sky });
    }

    // ---- spawn: a clear patch of low-island grass, looking across the isles ----
    let best = null;
    for (let x = 0; x < SIZE_X; x += 1) {
      for (let z = 0; z < SIZE_Z; z += 1) {
        const top = groundTop[z * SIZE_X + x];
        if (top < 0) continue;
        if (treeColumns.has(z * SIZE_X + x)) continue;
        if (world.get(x, top + 1, z) !== AIR || world.get(x, top + 2, z) !== AIR) continue;
        const distance = Math.hypot(x + 0.5 - CENTER_X, (z + 0.5 - (CENTER_Z + 9)) * 1.4);
        if (!best || distance < best.distance) best = { x, z, top, distance };
      }
    }
    if (best) {
      world.spawn = {
        x: best.x + 0.5,
        y: best.top + 1,
        z: best.z + 0.5,
        yaw: 0,
        pitch: -0.06,
      };
    }
  }

  generate(seed);
  return world;
}
