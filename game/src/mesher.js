// mesher.js - draws the block world with one InstancedMesh per block kind.
// Every edit rebuilds just the instance buffers of the kinds it touched, so mining and
// placing stay instant while each block colour costs a single draw call.

import { BLOCK, BLOCK_INFO } from './world.js';

const THREE_GLOBALS = window.THREE;

export function createMesher(scene, world) {
  const geometry = new THREE_GLOBALS.BoxGeometry(1, 1, 1);
  const kinds = new Map();
  const dummy = new THREE_GLOBALS.Object3D();

  function kindFor(block) {
    let kind = kinds.get(block);
    if (kind) return kind;
    const info = BLOCK_INFO[block];
    const material = new THREE_GLOBALS.MeshLambertMaterial({
      color: info ? info.color : 0xffffff,
      emissive: info && info.glow > 0 ? info.color : 0x000000,
      emissiveIntensity: info ? info.glow : 0,
    });
    const mesh = new THREE_GLOBALS.InstancedMesh(geometry, material, 1024);
    mesh.instanceMatrix.setUsage(THREE_GLOBALS.DynamicDrawUsage);
    mesh.count = 0;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.name = info ? `blocks-${info.name}` : `blocks-${block}`;
    scene.add(mesh);
    kind = { block, mesh, material, positions: [], slotOf: new Map(), capacity: 1024 };
    kinds.set(block, kind);
    return kind;
  }

  function ensureCapacity(kind, needed) {
    if (needed <= kind.capacity) return;
    let capacity = kind.capacity;
    while (capacity < needed) capacity *= 2;
    scene.remove(kind.mesh);
    kind.mesh.dispose();
    const mesh = new THREE_GLOBALS.InstancedMesh(geometry, kind.material, capacity);
    mesh.instanceMatrix.setUsage(THREE_GLOBALS.DynamicDrawUsage);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.name = kind.mesh.name;
    scene.add(mesh);
    kind.mesh = mesh;
    kind.capacity = capacity;
  }

  // Rewrites every matrix of one block kind from its cached voxel indices. Only the kinds
  // an edit touched are rebuilt.
  function rebuild(block) {
    const kind = kinds.get(block);
    if (!kind) return;
    const { positions, mesh } = kind;
    ensureCapacity(kind, positions.length);
    for (let slot = 0; slot < positions.length; slot += 1) {
      const { x, y, z } = world.coords(positions[slot]);
      dummy.position.set(x + 0.5, y + 0.5, z + 0.5);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      kind.mesh.setMatrixAt(slot, dummy.matrix);
    }
    kind.mesh.count = positions.length;
    kind.mesh.instanceMatrix.needsUpdate = true;
    kind.mesh.visible = positions.length > 0;
  }

  function addVoxel(block, index) {
    if (block === BLOCK.AIR) return;
    const kind = kindFor(block);
    if (kind.slotOf.has(index)) return;
    kind.slotOf.set(index, kind.positions.length);
    kind.positions.push(index);
  }

  function removeVoxel(block, index) {
    const kind = kinds.get(block);
    if (!kind) return;
    const slot = kind.slotOf.get(index);
    if (slot === undefined) return;
    const last = kind.positions.length - 1;
    const movedIndex = kind.positions[last];
    kind.positions[slot] = movedIndex;
    kind.slotOf.set(movedIndex, slot);
    kind.positions.pop();
    kind.slotOf.delete(index);
  }

  function onEdit(index, previousBlock, nextBlock) {
    if (previousBlock === nextBlock) return;
    if (previousBlock !== BLOCK.AIR) removeVoxel(previousBlock, index);
    if (nextBlock !== BLOCK.AIR) addVoxel(nextBlock, index);
    if (previousBlock !== BLOCK.AIR) rebuild(previousBlock);
    if (nextBlock !== BLOCK.AIR) rebuild(nextBlock);
  }

  function buildAll() {
    for (const kind of kinds.values()) {
      kind.positions.length = 0;
      kind.slotOf.clear();
      kind.mesh.count = 0;
    }
    world.forEachBlock((index, block) => addVoxel(block, index));
    for (const block of kinds.keys()) rebuild(block);
  }

  // Glowing kinds breathe, so crystals and Flip Pads read as alive from across the gap.
  function update(time) {
    const crystal = kinds.get(BLOCK.CRYSTAL);
    if (crystal) crystal.material.emissiveIntensity = 0.7 + Math.sin(time * 2.1) * 0.25;
    const pad = kinds.get(BLOCK.FLIP_PAD);
    if (pad) pad.material.emissiveIntensity = 0.65 + Math.sin(time * 3.6) * 0.3;
    const ore = kinds.get(BLOCK.ORE);
    if (ore) ore.material.emissiveIntensity = 0.3 + Math.sin(time * 1.3) * 0.12;
  }

  function showKind(block) {
    const kind = kinds.get(block);
    return kind ? kind.mesh : null;
  }

  buildAll();

  return { onEdit, buildAll, update, showKind };
}
