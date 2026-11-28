// villagers.js - three blocky islanders who wander the low island's grass, pause now and
// then, bob as they walk and turn back at the rim so they never step off the edge.
// Decoration only: they ignore the player and have no collision.

import { BLOCK } from './world.js';

const THREE = window.THREE;

const SHIRTS = [0xd6574f, 0x4f7fd6, 0xd6a54f];
const SKIN = 0xf0c7a2;
const TROUSERS = 0x33405c;

function makeRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function buildVillager(shirtColor) {
  const group = new THREE.Group();
  const shirt = new THREE.MeshLambertMaterial({ color: shirtColor });
  const skin = new THREE.MeshLambertMaterial({ color: SKIN });
  const trousers = new THREE.MeshLambertMaterial({ color: TROUSERS });

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.52, 0.52), skin);
  head.position.set(0, 1.42, 0);
  group.add(head);

  const eyes = new THREE.MeshLambertMaterial({ color: 0x232837 });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.1, 0.04), eyes);
    eye.position.set(side * 0.12, 1.46, 0.27);
    group.add(eye);
  }

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.66, 0.36), shirt);
  body.position.set(0, 0.86, 0);
  group.add(body);

  const limbs = {};
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.4, 1.16, 0);
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.62, 0.2), shirt);
    sleeve.position.set(0, -0.28, 0);
    arm.add(sleeve);
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.14, 0.18), skin);
    hand.position.set(0, -0.62, 0);
    arm.add(hand);
    group.add(arm);
    limbs[side < 0 ? 'leftArm' : 'rightArm'] = arm;

    const leg = new THREE.Group();
    leg.position.set(side * 0.16, 0.55, 0);
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.55, 0.24), trousers);
    thigh.position.set(0, -0.26, 0);
    leg.add(thigh);
    group.add(leg);
    limbs[side < 0 ? 'leftLeg' : 'rightLeg'] = leg;
  }

  group.traverse((node) => {
    if (node.isMesh) {
      node.castShadow = true;
      node.receiveShadow = true;
    }
  });

  return { group, ...limbs };
}

export function createVillagers({ scene, world }) {
  const root = new THREE.Group();
  root.name = 'villagers';
  scene.add(root);

  const random = makeRandom((world.seed ?? 7) ^ 0x5eed);
  const people = [];

  function columnAt(x, z) {
    const bx = Math.floor(x);
    const bz = Math.floor(z);
    const top = world.groundSurfaceAt(bx, bz);
    if (top < 0) return null;
    if (world.get(bx, top + 1, bz) !== BLOCK.AIR) return null;
    if (world.get(bx, top + 2, bz) !== BLOCK.AIR) return null;
    return top;
  }

  function spawnAround(index) {
    const baseX = world.spawn.x + (index - 1) * 5;
    const baseZ = world.spawn.z + (index % 2 === 0 ? 4 : -3);
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const x = baseX + (random() - 0.5) * 6;
      const z = baseZ + (random() - 0.5) * 6;
      const top = columnAt(x, z);
      if (top === null) continue;
      return { x, z, top };
    }
    return { x: world.spawn.x, z: world.spawn.z, top: Math.round(world.spawn.y) - 1 };
  }

  for (let index = 0; index < 3; index += 1) {
    const parts = buildVillager(SHIRTS[index % SHIRTS.length]);
    root.add(parts.group);
    const spot = spawnAround(index);
    people.push({
      ...parts,
      x: spot.x,
      z: spot.z,
      feetY: spot.top + 1,
      heading: random() * Math.PI * 2,
      speed: 0.55 + random() * 0.45,
      phase: random() * Math.PI * 2,
      idle: 0.6 + random() * 2.4,
      turnCooldown: 0,
    });
  }

  function place(index, x, z, heading, idle = 0) {
    const person = people[index % people.length];
    if (!person) return;
    const top = columnAt(x, z);
    person.x = x;
    person.z = z;
    if (top !== null) person.feetY = top + 1;
    person.heading = heading;
    person.phase = 0;
    person.idle = idle;
    person.turnCooldown = 2;
    person.group.position.set(x, person.feetY, z);
    person.group.rotation.y = heading;
  }

  function update(dt) {
    for (const person of people) {
      person.turnCooldown = Math.max(0, person.turnCooldown - dt);

      if (person.idle > 0) {
        person.idle -= dt;
        const settle = Math.sin(person.phase) * 0.06;
        person.leftArm.rotation.x = settle;
        person.rightArm.rotation.x = -settle;
        person.leftLeg.rotation.x = 0;
        person.rightLeg.rotation.x = 0;
        person.group.position.y = person.feetY + Math.sin(person.phase * 0.5) * 0.01;
      } else {
        const step = person.speed * dt;
        const nextX = person.x + Math.sin(person.heading) * step;
        const nextZ = person.z + Math.cos(person.heading) * step;
        const nextTop = columnAt(nextX, nextZ);
        const blocked = nextTop === null || Math.abs(nextTop + 1 - person.feetY) > 1;

        if (blocked) {
          // Rim, tree or step: turn back inland rather than walk off the island.
          person.heading += Math.PI + (random() - 0.5) * 0.9;
          person.idle = 0.35 + random() * 0.4;
          person.turnCooldown = 1.2;
        } else {
          person.x = nextX;
          person.z = nextZ;
          person.feetY = nextTop + 1;
          person.phase += step * 9;
          const swing = Math.sin(person.phase) * 0.55;
          person.leftArm.rotation.x = -swing;
          person.rightArm.rotation.x = swing;
          person.leftLeg.rotation.x = swing;
          person.rightLeg.rotation.x = -swing;
          const bob = Math.abs(Math.sin(person.phase)) * 0.07;
          person.group.position.set(person.x, person.feetY + bob, person.z);
          person.group.rotation.y = person.heading;
          if (person.turnCooldown <= 0 && random() < dt * 0.18) {
            person.idle = 0.9 + random() * 2.2;
            person.heading += (random() - 0.5) * 2.4;
          }
        }
      }
      person.group.position.x = person.x;
      person.group.position.z = person.z;
    }
  }

  // Settle everyone on the ground at their starting poses.
  for (const person of people) {
    person.group.position.set(person.x, person.feetY, person.z);
    person.group.rotation.y = person.heading;
  }

  return { root, update, place, people };
}
