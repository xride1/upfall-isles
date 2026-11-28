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

function createClouds() {
  const group = new THREE.Group();
  group.name = 'clouds';
  const material = new THREE.MeshLambertMaterial({
    color: 0xffe8f2,
    emissive: 0x4a3a5e,
    emissiveIntensity: 0.55,
    fog: false,
  });
  const block = new THREE.BoxGeometry(1, 1, 1);
  let seed = 20261128;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  const clouds = [];
  for (let i = 0; i < 26; i += 1) {
    const cloud = new THREE.Group();
    const puffs = 3 + Math.floor(random() * 4);
    for (let p = 0; p < puffs; p += 1) {
      const puff = new THREE.Mesh(block, material);
      puff.scale.set(8 + random() * 12, 2.4 + random() * 1.8, 6 + random() * 9);
      puff.position.set((p - puffs / 2) * 7 + random() * 4, random() * 2, random() * 5);
      cloud.add(puff);
    }
    cloud.position.set(
      -140 + random() * 320,
      96 + random() * 34,
      -140 + random() * 320,
    );
    cloud.userData.speed = 1.2 + random() * 2.4;
    group.add(cloud);
    clouds.push(cloud);
  }

  function update(dt) {
    for (const cloud of clouds) {
      cloud.position.x += cloud.userData.speed * dt;
      if (cloud.position.x > 190) cloud.position.x = -170;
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
    clouds.update(dt);
  }

  function render() {
    renderer.render(scene, camera);
  }

  return { renderer, scene, camera, sun, update, render, resize };
}
