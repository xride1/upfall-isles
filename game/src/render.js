// render.js - the scene the isles hang in: renderer, camera, a dawn sky dome, sun and fill
// light with shadows, and slow clouds drifting past the islands.

const THREE = window.THREE;

const SKY_TOP = 0x24307a;
const SKY_MIDDLE = 0x82b8ef;
const SKY_HORIZON = 0xffd0a6;

function createSkyDome() {
  const geometry = new THREE.SphereGeometry(420, 32, 18);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(SKY_TOP) },
      middleColor: { value: new THREE.Color(SKY_MIDDLE) },
      horizonColor: { value: new THREE.Color(SKY_HORIZON) },
    },
    vertexShader: `
      varying vec3 vWorldPosition;
      void main() {
        vWorldPosition = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vWorldPosition;
      uniform vec3 topColor;
      uniform vec3 middleColor;
      uniform vec3 horizonColor;
      void main() {
        float height = normalize(vWorldPosition - cameraPosition).y;
        vec3 color = mix(horizonColor, middleColor, smoothstep(-0.04, 0.28, height));
        color = mix(color, topColor, smoothstep(0.18, 0.82, height));
        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });
  const dome = new THREE.Mesh(geometry, material);
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  dome.name = 'sky-dome';
  return dome;
}

function createSunDisc() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const glow = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  glow.addColorStop(0, 'rgba(255, 250, 232, 1)');
  glow.addColorStop(0.22, 'rgba(255, 238, 196, 0.9)');
  glow.addColorStop(0.55, 'rgba(255, 208, 150, 0.35)');
  glow.addColorStop(1, 'rgba(255, 190, 140, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(120, 120, 1);
  sprite.position.set(-150, 210, -260);
  sprite.name = 'sun-disc';
  return sprite;
}

// Three blocky birds wheel in the gap between the islands, wings flapping as they go.
function createBirds() {
  const group = new THREE.Group();
  group.name = 'birds';
  const bodyMaterial = new THREE.MeshLambertMaterial({ color: 0x2b3247, emissive: 0x0d1120 });
  const wingMaterial = new THREE.MeshLambertMaterial({ color: 0x46536f, emissive: 0x121826 });
  const birds = [];

  for (let i = 0; i < 3; i += 1) {
    const bird = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.28, 0.86), bodyMaterial);
    bird.add(body);
    const beak = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.2), wingMaterial);
    beak.position.set(0, 0.02, 0.5);
    bird.add(beak);

    const wings = [];
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.24, 0.06, 0);
      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.08, 0.42), wingMaterial);
      wing.position.set(side * 0.5, 0, 0);
      pivot.add(wing);
      bird.add(pivot);
      wings.push({ pivot, side });
    }

    bird.traverse((node) => { if (node.isMesh) node.castShadow = true; });
    group.add(bird);
    birds.push({
      bird,
      wings,
      radius: 9 + i * 3.2,
      height: 42 + i * 4.5,
      speed: 0.22 + i * 0.05,
      angle: i * 2.1,
      flap: i * 1.7,
    });
  }

  let elapsed = 0;

  function update(dt) {
    elapsed += dt;
    for (const entry of birds) {
      entry.angle += entry.speed * dt;
      const x = 24 + Math.cos(entry.angle) * entry.radius;
      const z = 24 + Math.sin(entry.angle) * entry.radius;
      const y = entry.height + Math.sin(entry.angle * 2.2) * 0.9;
      entry.bird.position.set(x, y, z);
      entry.bird.rotation.y = -entry.angle + Math.PI / 2;
      entry.bird.rotation.z = Math.sin(entry.angle * 2.2) * 0.08;
      const beat = Math.sin(elapsed * 9 + entry.flap) * 0.65;
      for (const wing of entry.wings) wing.pivot.rotation.z = -wing.side * beat;
    }
  }

  update(0);
  return { group, update };
}

// Tiny blossoms from world.flowers: a stem and two petal boxes, hanging downwards on the
// sky island because that island's grass faces the low island.
function createFlowerMesh(flower) {
  const group = new THREE.Group();
  const direction = flower.sky ? -1 : 1;
  const stemMaterial = new THREE.MeshLambertMaterial({ color: 0x4f8f4a });
  const petalMaterial = new THREE.MeshLambertMaterial({
    color: flower.color,
    emissive: flower.color,
    emissiveIntensity: 0.18,
  });
  const stem = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.3, 0.08), stemMaterial);
  stem.position.set(0, direction * 0.15, 0);
  group.add(stem);
  const bloom = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 0.3), petalMaterial);
  bloom.position.set(0, direction * 0.34, 0);
  group.add(bloom);
  const heart = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.12), petalMaterial);
  heart.position.set(0, direction * 0.44, 0);
  group.add(heart);
  group.position.set(flower.x + 0.5, flower.y + 0.5, flower.z + 0.5);
  group.rotation.y = (flower.x * 1.7 + flower.z * 2.3) % Math.PI;
  return group;
}

export function createFlowers(world) {
  const group = new THREE.Group();
  group.name = 'flowers';
  for (const flower of world.flowers ?? []) {
    const mesh = createFlowerMesh(flower);
    mesh.traverse((node) => { if (node.isMesh) node.castShadow = true; });
    group.add(mesh);
  }
  return group;
}

// Big blocky white clouds: each is a cluster of rounded puffs that drifts slowly across the
// sky. They sit in the gap between the islands and above the sky island, in a ring clear of
// both, so the isles and their crystals stay in view from the external camera.
function createClouds() {
  const group = new THREE.Group();
  group.name = 'clouds';
  const material = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    emissive: 0xcfe0f7,
    emissiveIntensity: 0.5,
    fog: false,
  });
  const block = new THREE.BoxGeometry(1, 1, 1);
  let seed = 20261128;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  // Four drifting bands: two in the gap between the isles, two above the sky island.
  const bands = [44, 57, 94, 110];
  const isleX = 24;
  const isleZ = 24;
  const clouds = [];

  for (let i = 0; i < 20; i += 1) {
    const cloud = new THREE.Group();
    const puffs = 6 + Math.floor(random() * 4);
    const width = 16 + random() * 12;
    for (let p = 0; p < puffs; p += 1) {
      const puff = new THREE.Mesh(block, material);
      const along = puffs === 1 ? 0 : p / (puffs - 1) - 0.5;
      const crown = 1 - Math.abs(along) * 2;
      const size = 7 + random() * 6;
      puff.scale.set(size, 3.2 + random() * 2.4, size * (0.72 + random() * 0.3));
      puff.position.set(
        along * width + (random() - 0.5) * 3,
        (random() - 0.5) * 2.4 + crown * 1.8,
        (random() - 0.5) * 6,
      );
      cloud.add(puff);
    }

    // A ring around the isles: never inside a column of blocks, always in open sky.
    const angle = random() * Math.PI * 2;
    const radius = 28 + random() * 26;
    cloud.position.set(
      isleX + Math.cos(angle) * radius,
      bands[i % bands.length] + (random() - 0.5) * 5,
      isleZ + Math.sin(angle) * radius,
    );
    cloud.rotation.y = (random() - 0.5) * 0.7;
    cloud.userData.speed = 0.55 + random() * 1.1;
    group.add(cloud);
    clouds.push(cloud);
  }

  function update(dt) {
    for (const cloud of clouds) {
      cloud.position.x += cloud.userData.speed * dt;
      if (cloud.position.x > 150) cloud.position.x = -100;
    }
  }

  return { group, update };
}

export function createRender(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xc6dcf0, 130, 340);

  const camera = new THREE.PerspectiveCamera(72, 1, 0.08, 900);
  camera.rotation.order = 'YXZ';
  camera.position.set(24.5, 34, 56);
  camera.lookAt(24.5, 48, 24);

  scene.add(createSkyDome());
  scene.add(createSunDisc());

  const skyLight = new THREE.HemisphereLight(0xcfe6ff, 0x2c3a54, 1.55);
  skyLight.name = 'sky-light';
  scene.add(skyLight);

  const sun = new THREE.DirectionalLight(0xffe6bb, 2.5);
  sun.name = 'sun';
  sun.position.set(58, 118, 34);
  sun.target.position.set(24, 40, 24);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -58;
  sun.shadow.camera.right = 58;
  sun.shadow.camera.top = 58;
  sun.shadow.camera.bottom = -58;
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 300;
  sun.shadow.bias = -0.0016;
  sun.shadow.normalBias = 0.05;
  scene.add(sun);
  scene.add(sun.target);

  const rim = new THREE.DirectionalLight(0x8fb6ff, 0.7);
  rim.name = 'rim-light';
  rim.position.set(-60, 40, -70);
  scene.add(rim);

  const clouds = createClouds();
  scene.add(clouds.group);

  const birds = createBirds();
  scene.add(birds.group);

  let elapsed = 0;

  function resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener('resize', resize);

  function update(dt) {
    elapsed += dt;
    clouds.update(dt);
    birds.update(dt);
  }

  function render() {
    renderer.render(scene, camera);
  }

  return { renderer, scene, camera, sun, update, render, resize, elapsed: () => elapsed };
}
