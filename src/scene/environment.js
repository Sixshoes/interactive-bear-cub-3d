import * as THREE from 'three';
import { fbm3D } from '../bear/sdfSculptor.js';
import { createMossyStoneTextures } from '../bear/furTextures.js';

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeSoftShadowTex(size = 128, innerAlpha = 0.55) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.06, size / 2, size / 2, size * 0.49);
  g.addColorStop(0.0, `rgba(14, 12, 9, ${innerAlpha})`);
  g.addColorStop(0.55, `rgba(16, 13, 10, ${innerAlpha * 0.42})`);
  g.addColorStop(1.0, 'rgba(16, 13, 10, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Exact gentle sloped plateau matching the bear cub's 4 paws:
 * front paws at y = 0.0 (z ≈ +0.36), hind paws at y = -0.05 (z ≈ -0.21).
 */
function boulderSlopeY(z) {
  const t = Math.max(0, Math.min(1, (z + 0.21) / 0.57));
  return -0.05 + t * 0.05;
}

/**
 * Builds a single gracefully arching multi-leaflet woodland fern frond as one merged BufferGeometry.
 */
function buildFernFrondGeometry() {
  const positions = [];
  const normals = [];
  const indices = [];

  const pushTri = (ax, ay, az, bx, by, bz, cx, cy, cz) => {
    const base = positions.length / 3;
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    indices.push(base, base + 1, base + 2);
  };

  const rachisAt = (t) => {
    const z = t * 0.42;
    const y = Math.sin(t * Math.PI * 0.78) * 0.165 - t * t * 0.05;
    return [0, y, z];
  };

  // Slender curving central stem + 11 pairs of graceful tapering leaflets
  const pairs = 11;
  for (let i = 0; i < pairs; i++) {
    const t0 = 0.14 + (i / pairs) * 0.78;
    const t1 = Math.min(0.98, t0 + 0.068);
    const p0 = rachisAt(t0);
    const p1 = rachisAt(t1);
    const taper = Math.sin(Math.pow(i / (pairs - 1), 0.75) * Math.PI * 0.92 + 0.18);
    const span = (0.042 + taper * 0.088);
    const fwd = 0.028 + taper * 0.020;

    for (const side of [-1, 1]) {
      const tipX = side * span;
      const tipY = p0[1] + 0.012 + taper * 0.018;
      const tipZ = p0[2] + fwd;
      const midX = side * span * 0.52;
      const midY = p0[1] + 0.015;
      const midZ = p0[2] + fwd * 0.42;

      pushTri(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], midX, midY, midZ);
      pushTri(p1[0], p1[1], p1[2], tipX, tipY, tipZ, midX, midY, midZ);
    }
  }
  // Tiny curved terminal tip leaflet
  const ptA = rachisAt(0.90);
  const ptB = rachisAt(1.0);
  pushTri(-0.012, ptA[1], ptA[2], 0.012, ptA[1], ptA[2], 0, ptB[1] + 0.008, ptB[2] + 0.025);

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geom.setIndex(indices);
  return geom;
}

/**
 * Lush Botanical Woodland Knoll:
 *  - Fuller sculpted mossy granite mound with soft paw & belly contact AO
 *  - 4 velvety emerald cushion-moss pillows
 *  - Curved mossy fallen cedar log + 2 miniature forest toadstools
 *  - 28 graceful arching multi-leaflet fern fronds (InstancedMesh)
 *  - 260 slender curved meadow grass blades
 *  - 14 delicate 5-petal cream-white wood anemone wildflowers
 *  - Subtle HDR pollen / dusk glowing fireflies
 */
export function buildWoodlandStage(scene, initialPreset) {
  const stageGroup = new THREE.Group();
  stageGroup.name = 'WoodlandStage';
  scene.add(stageGroup);

  const stoneTex = createMossyStoneTextures(512);
  const rng = createRng(7719);

  // 1. Fuller rounded mossy granite woodland knoll
  const rockGeom = new THREE.CylinderGeometry(1.22, 1.62, 0.54, 72, 20);
  const rPos = rockGeom.getAttribute('position');
  for (let i = 0; i < rPos.count; i++) {
    let x = rPos.getX(i);
    let y = rPos.getY(i); // -0.27..+0.27
    let z = rPos.getZ(i);

    const radial = Math.hypot(x, z);
    const n1 = fbm3D(x * 1.45 + 2.4, y * 1.9, z * 1.45 - 1.3, 3) - 0.5;
    const n2 = fbm3D(x * 4.2 - 1.0, y * 3.6 + 0.5, z * 4.2, 2) - 0.5;

    const rimStretch = 1.0 + n1 * 0.28 + n2 * 0.08;
    x *= rimStretch;
    z *= rimStretch * 1.05;

    if (y > 0.19) {
      const outer = Math.max(0, Math.min(1, (radial - 0.56) / 0.68));
      const baseTop = boulderSlopeY(z);
      y = baseTop - outer * 0.068 + n1 * 0.055 * outer + n2 * 0.016;
    } else {
      y = (y - 0.27) + n1 * 0.06;
    }
    rPos.setXYZ(i, x, y, z);
  }
  rockGeom.computeVertexNormals();

  const rockMat = new THREE.MeshStandardMaterial({
    map: stoneTex.map,
    bumpMap: stoneTex.bumpMap,
    bumpScale: 0.045,
    roughnessMap: stoneTex.roughnessMap,
    roughness: 0.94,
    metalness: 0.02,
  });

  const boulder = new THREE.Mesh(rockGeom, rockMat);
  boulder.name = 'MossyBoulder';
  boulder.receiveShadow = true;
  boulder.castShadow = true;
  stageGroup.add(boulder);

  // Soft paw & belly contact AO decals
  const pawAOTex = makeSoftShadowTex(128, 0.72);
  const bellyAOTex = makeSoftShadowTex(128, 0.46);
  const aoMatPaw = new THREE.MeshBasicMaterial({ map: pawAOTex, transparent: true, depthWrite: false });
  const aoMatBelly = new THREE.MeshBasicMaterial({ map: bellyAOTex, transparent: true, depthWrite: false });

  const bellyAO = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 1.28), aoMatBelly);
  bellyAO.rotation.x = -Math.PI / 2 - 0.08;
  bellyAO.position.set(0, -0.017, 0.05);
  stageGroup.add(bellyAO);

  for (const [px, py, pz, w, d] of [
    [0.172, 0.008, 0.365, 0.35, 0.39],
    [-0.172, 0.008, 0.365, 0.35, 0.39],
    [0.192, -0.042, -0.205, 0.35, 0.43],
    [-0.192, -0.042, -0.205, 0.35, 0.43],
  ]) {
    const decal = new THREE.Mesh(new THREE.PlaneGeometry(w, d), aoMatPaw);
    decal.rotation.x = -Math.PI / 2;
    decal.position.set(px, py, pz);
    stageGroup.add(decal);
  }

  // Wide subtle grounding shadow disc
  const floorDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(5.2, 5.2),
    new THREE.MeshBasicMaterial({ map: makeSoftShadowTex(256, 0.48), transparent: true, depthWrite: false })
  );
  floorDisc.rotation.x = -Math.PI / 2;
  floorDisc.position.y = -0.53;
  stageGroup.add(floorDisc);

  // 2. Four velvety emerald cushion-moss mounds framing the boulder
  const mossColors = ['#46662f', '#547338', '#3f5c2b', '#5d7c3f'];
  const mossSpecs = [
    [-0.78, 0.24, 0.26, 0.08, 0.22],
    [0.72, -0.28, 0.24, 0.075, 0.28],
    [-0.56, -0.62, 0.28, 0.09, 0.22],
    [0.58, 0.56, 0.22, 0.068, 0.19],
  ];
  mossSpecs.forEach(([mx, mz, rx, ry, rz], idx) => {
    const g = new THREE.SphereGeometry(1, 22, 14);
    const gp = g.getAttribute('position');
    for (let i = 0; i < gp.count; i++) {
      const ux = gp.getX(i), uy = gp.getY(i), uz = gp.getZ(i);
      const n = fbm3D(ux * 2.8 + idx * 3.1, uy * 2.8, uz * 2.8 - idx, 2) - 0.5;
      gp.setXYZ(i, ux * rx * (1 + n * 0.28), Math.max(-0.2, uy) * ry * (1 + n * 0.25), uz * rz * (1 + n * 0.28));
    }
    g.computeVertexNormals();
    const m = new THREE.Mesh(
      g,
      new THREE.MeshStandardMaterial({
        color: mossColors[idx],
        bumpMap: stoneTex.bumpMap,
        bumpScale: 0.065,
        roughnessMap: stoneTex.roughnessMap,
        roughness: 0.99,
        metalness: 0.0,
      })
    );
    m.position.set(mx, boulderSlopeY(mz) - 0.038, mz);
    m.receiveShadow = true;
    m.castShadow = true;
    stageGroup.add(m);
  });

  // 3. Weathered mossy fallen cedar log + 2 miniature woodland toadstools (rear-left framing)
  const logCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.84, -0.04, -0.44),
    new THREE.Vector3(-0.62, -0.035, -0.66),
    new THREE.Vector3(-0.28, -0.045, -0.84),
  ]);
  const logGeom = new THREE.TubeGeometry(logCurve, 18, 0.072, 12, false);
  const lPos = logGeom.getAttribute('position');
  for (let i = 0; i < lPos.count; i++) {
    const lx = lPos.getX(i), ly = lPos.getY(i), lz = lPos.getZ(i);
    const bark = (fbm3D(lx * 14, ly * 18, lz * 14, 2) - 0.5) * 0.016;
    lPos.setXYZ(i, lx + bark, ly + bark * 0.6, lz + bark);
  }
  logGeom.computeVertexNormals();
  const logMesh = new THREE.Mesh(
    logGeom,
    new THREE.MeshStandardMaterial({ color: '#4d3b2b', roughness: 0.96, bumpMap: stoneTex.bumpMap, bumpScale: 0.024 })
  );
  logMesh.castShadow = true;
  logMesh.receiveShadow = true;
  stageGroup.add(logMesh);

  // Miniature warm-cream/amber forest toadstools tucked beside the cedar log
  const stemMat = new THREE.MeshStandardMaterial({ color: '#e6dcc5', roughness: 0.85 });
  const capMat = new THREE.MeshStandardMaterial({ color: '#b87648', roughness: 0.68 });
  for (const [tx, tz, sc, tilt] of [[-0.64, -0.48, 1.0, 0.12], [-0.55, -0.52, 0.68, -0.18]]) {
    const mg = new THREE.Group();
    mg.position.set(tx, boulderSlopeY(tz) - 0.028, tz);
    mg.rotation.z = tilt;
    mg.scale.setScalar(sc);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.015, 0.068, 8), stemMat);
    stem.position.y = 0.032;
    stem.castShadow = true;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.038, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), capMat);
    cap.scale.set(1.0, 0.72, 1.0);
    cap.position.y = 0.058;
    cap.castShadow = true;
    mg.add(stem, cap);
    stageGroup.add(mg);
  }

  // 4. Scattered mossy granite pebbles
  const pebbleMat = new THREE.MeshStandardMaterial({ color: '#585750', roughness: 0.91 });
  for (let i = 0; i < 12; i++) {
    const angle = rng() * Math.PI * 2;
    const dist = 0.72 + rng() * 0.42;
    const px = Math.cos(angle) * dist;
    const pz = Math.sin(angle) * dist;
    const pr = 0.028 + rng() * 0.044;
    const pGeom = new THREE.SphereGeometry(pr, 10, 8);
    pGeom.scale(1.1 + rng() * 0.4, 0.44 + rng() * 0.22, 0.9 + rng() * 0.35);
    const pebble = new THREE.Mesh(pGeom, pebbleMat);
    pebble.position.set(px, boulderSlopeY(pz) - 0.032, pz);
    pebble.rotation.y = rng() * Math.PI;
    pebble.castShadow = true;
    pebble.receiveShadow = true;
    stageGroup.add(pebble);
  }

  // 5. 28 Real multi-leaflet arching woodland ferns in 5 organic clusters around perimeter!
  const fernGeom = buildFernFrondGeometry();
  const fernMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#4a6d33'),
    roughness: 0.78,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const fernCount = 28;
  const fernMesh = new THREE.InstancedMesh(fernGeom, fernMat, fernCount);
  fernMesh.receiveShadow = true;
  fernMesh.castShadow = true;

  const fernClusters = [
    [-0.86, 0.12, 6],
    [0.84, -0.18, 6],
    [-0.68, -0.62, 6],
    [0.64, -0.58, 5],
    [0.74, 0.50, 5],
  ];
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const fernData = [];
  let fi = 0;
  for (const [cx, cz, cnt] of fernClusters) {
    for (let k = 0; k < cnt && fi < fernCount; k++, fi++) {
      const fx = cx + (rng() - 0.5) * 0.20;
      const fz = cz + (rng() - 0.5) * 0.20;
      const fy = boulderSlopeY(fz) - 0.05;
      // Fan fronds outward naturally away from bear center
      const outAngle = Math.atan2(fx, fz);
      const rotY = outAngle + (rng() - 0.5) * 1.1;
      const tiltX = -0.12 + rng() * 0.28;
      const sc = 0.72 + rng() * 0.58;
      const phase = rng() * Math.PI * 2;
      fernData.push({ fx, fy, fz, rotY, tiltX, sc, phase });
      tint.setHSL(0.25 + (rng() - 0.5) * 0.04, 0.36 + rng() * 0.14, 0.26 + rng() * 0.14);
      fernMesh.setColorAt(fi, tint);
    }
  }
  if (fernMesh.instanceColor) fernMesh.instanceColor.needsUpdate = true;
  stageGroup.add(fernMesh);

  // 6. 260 Slender curved meadow grass blades tucked among ferns & moss
  const bladeGeom = new THREE.ConeGeometry(0.0085, 0.155, 4, 3);
  bladeGeom.translate(0, 0.0775, 0);
  const bPos = bladeGeom.getAttribute('position');
  for (let i = 0; i < bPos.count; i++) {
    const t = bPos.getY(i) / 0.155;
    bPos.setZ(i, bPos.getZ(i) + t * t * 0.072);
  }
  bladeGeom.computeVertexNormals();

  const grassMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#5a753d'),
    roughness: 0.85,
    side: THREE.DoubleSide,
  });
  const grassCount = 260;
  const grassMesh = new THREE.InstancedMesh(bladeGeom, grassMat, grassCount);
  grassMesh.receiveShadow = true;

  const grassData = [];
  for (let i = 0; i < grassCount; i++) {
    const clusterAngle = (i % 16) * (Math.PI * 2 / 16) + (rng() - 0.5) * 0.34;
    const isFront = Math.sin(clusterAngle) > 0.52;
    const minDist = isFront ? 0.90 : 0.68;
    const radius = minDist + rng() * 0.42;
    const x = Math.cos(clusterAngle) * radius;
    const z = Math.sin(clusterAngle) * radius * 1.03;
    const baseY = boulderSlopeY(z) - 0.052;
    const scaleY = 0.42 + rng() * 0.98;
    const rotY = rng() * Math.PI * 2;
    const tiltX = 0.22 + rng() * 0.44;
    const phase = rng() * Math.PI * 2;
    grassData.push({ x, baseY, z, scaleY, rotY, tiltX, phase });
    // Varied sage, olive & subtle sunlit golden-tip hues
    const isGoldenTip = rng() < 0.16;
    tint.setHSL(isGoldenTip ? 0.16 : 0.24 + (rng() - 0.5) * 0.05, 0.30 + rng() * 0.14, isGoldenTip ? 0.42 : 0.25 + rng() * 0.16);
    grassMesh.setColorAt(i, tint);
  }
  if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
  stageGroup.add(grassMesh);

  // 7. 14 Delicate miniature 5-petal cream-white wood anemone wildflowers
  const petalMat = new THREE.MeshStandardMaterial({ color: '#f8f4e8', roughness: 0.62, side: THREE.DoubleSide });
  const centerMat = new THREE.MeshStandardMaterial({ color: '#eab749', roughness: 0.55 });
  const stemFlowerMat = new THREE.MeshStandardMaterial({ color: '#4c6835', roughness: 0.85 });
  const petalGeom = new THREE.SphereGeometry(0.015, 8, 6);
  petalGeom.scale(0.68, 0.18, 1.38);

  const flowerAnchors = [
    [-0.76, 0.30], [-0.82, 0.22], [-0.68, 0.35], [-0.62, 0.16],
    [0.64, 0.58], [0.55, 0.62], [0.72, 0.52],
    [0.74, -0.22], [0.68, -0.34], [0.82, -0.28],
    [-0.58, -0.58], [-0.46, -0.66], [0.52, -0.62], [0.62, -0.54],
  ];
  const flowers = [];
  flowerAnchors.forEach(([fx, fz], idx) => {
    const fg = new THREE.Group();
    const h = 0.075 + rng() * 0.055;
    fg.position.set(fx, boulderSlopeY(fz) - 0.036, fz);

    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0036, h, 5), stemFlowerMat);
    stem.position.y = h * 0.5;
    fg.add(stem);

    const head = new THREE.Group();
    head.position.y = h;
    head.rotation.set(0.28 + (rng() - 0.5) * 0.35, rng() * Math.PI * 2, (rng() - 0.5) * 0.3);
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2;
      const petal = new THREE.Mesh(petalGeom, petalMat);
      petal.position.set(Math.sin(a) * 0.017, 0, Math.cos(a) * 0.017);
      petal.rotation.y = a;
      head.add(petal);
    }
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 6), centerMat);
    core.scale.y = 0.55;
    head.add(core);
    fg.add(head);

    stageGroup.add(fg);
    flowers.push({ group: fg, phase: idx * 1.13, baseTiltX: (rng() - 0.5) * 0.16 });
  });

  // 8. Atmospheric golden pollen / HDR glowing dusk fireflies
  const moteCount = 56;
  const motePositions = new Float32Array(moteCount * 3);
  const moteSeeds = new Float32Array(moteCount * 3);
  const burstVel = new Float32Array(moteCount * 3);

  for (let i = 0; i < moteCount; i++) {
    motePositions[i * 3] = (rng() - 0.5) * 3.6;
    motePositions[i * 3 + 1] = 0.10 + rng() * 1.95;
    motePositions[i * 3 + 2] = (rng() - 0.5) * 2.9;
    moteSeeds[i * 3] = rng() * Math.PI * 2;
    moteSeeds[i * 3 + 1] = 0.35 + rng() * 0.65;
    moteSeeds[i * 3 + 2] = 0.5 + rng() * 1.2;
  }

  const moteGeom = new THREE.BufferGeometry();
  moteGeom.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  moteGeom.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(moteCount).map(() => 4.2 + rng() * 8.0), 1));
  moteGeom.setAttribute('aSeed', new THREE.BufferAttribute(moteSeeds.filter((_, i) => i % 3 === 0), 1));

  const moteMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(initialPreset.moteColor) },
      uBaseOpacity: { value: initialPreset.moteOpacity },
      uHdrGain: { value: initialPreset.moteHdrGain },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aSeed;
      uniform float uPixelRatio;
      uniform float uTime;
      varying float vPulse;
      void main() {
        vPulse = 0.55 + 0.45 * sin(uTime * 1.8 + aSeed * 3.0);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * uPixelRatio * (1.8 / max(0.8, -mvPos.z)) * (0.85 + 0.25 * vPulse);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uBaseOpacity;
      uniform float uHdrGain;
      varying float vPulse;
      void main() {
        float d = length(gl_PointCoord - vec2(0.5));
        float alpha = smoothstep(0.5, 0.10, d) * uBaseOpacity * vPulse;
        if (alpha < 0.008) discard;
        gl_FragColor = vec4(uColor * uHdrGain, alpha);
      }
    `,
  });

  const motes = new THREE.Points(moteGeom, moteMat);
  motes.name = 'DustMotes';
  scene.add(motes);

  const triggerShakeDust = () => {
    for (let i = 0; i < 38; i++) {
      const idx = i % moteCount;
      const theta = rng() * Math.PI * 2;
      const phi = (rng() - 0.35) * 1.0;
      const r = 0.25 + rng() * 0.18;
      motePositions[idx * 3] = Math.cos(theta) * r;
      motePositions[idx * 3 + 1] = 0.35 + rng() * 0.55;
      motePositions[idx * 3 + 2] = Math.sin(theta) * r;
      const speed = 0.42 + rng() * 0.78;
      burstVel[idx * 3] = Math.cos(theta) * speed;
      burstVel[idx * 3 + 1] = Math.sin(phi) * speed * 0.6 + 0.14;
      burstVel[idx * 3 + 2] = Math.sin(theta) * speed;
    }
  };

  const update = (dt, elapsed) => {
    moteMat.uniforms.uTime.value = elapsed;

    // Gentle sway on arching ferns
    for (let i = 0; i < fernData.length; i++) {
      const f = fernData[i];
      const sway = Math.sin(elapsed * 1.15 + f.phase) * 0.045;
      dummy.position.set(f.fx, f.fy, f.fz);
      dummy.rotation.set(f.tiltX + sway, f.rotY, sway * 0.35);
      dummy.scale.setScalar(f.sc);
      dummy.updateMatrix();
      fernMesh.setMatrixAt(i, dummy.matrix);
    }
    fernMesh.instanceMatrix.needsUpdate = true;

    // Gentle breeze sway on meadow grass
    for (let i = 0; i < grassCount; i++) {
      const g = grassData[i];
      const sway = Math.sin(elapsed * 1.5 + g.phase) * 0.055;
      dummy.position.set(g.x, g.baseY, g.z);
      dummy.rotation.set(g.tiltX + sway, g.rotY, sway * 0.42);
      dummy.scale.set(0.9, g.scaleY, 0.9);
      dummy.updateMatrix();
      grassMesh.setMatrixAt(i, dummy.matrix);
    }
    grassMesh.instanceMatrix.needsUpdate = true;

    // Gentle bobbing on wildflowers
    for (const fl of flowers) {
      fl.group.rotation.x = fl.baseTiltX + Math.sin(elapsed * 1.6 + fl.phase) * 0.06;
      fl.group.rotation.z = Math.cos(elapsed * 1.3 + fl.phase) * 0.05;
    }

    // Drift & burst on pollen / dusk fireflies
    const posAttr = moteGeom.getAttribute('position');
    for (let i = 0; i < moteCount; i++) {
      const ix = i * 3;
      const ph = moteSeeds[ix];
      const sp = moteSeeds[ix + 1];
      motePositions[ix] += Math.sin(elapsed * 0.5 * sp + ph) * dt * 0.025 + burstVel[ix] * dt;
      motePositions[ix + 1] += Math.cos(elapsed * 0.38 * sp + ph) * dt * 0.02 + burstVel[ix + 1] * dt;
      motePositions[ix + 2] += Math.cos(elapsed * 0.44 * sp + ph * 1.3) * dt * 0.024 + burstVel[ix + 2] * dt;
      burstVel[ix] *= Math.exp(-2.8 * dt);
      burstVel[ix + 1] *= Math.exp(-2.8 * dt);
      burstVel[ix + 2] *= Math.exp(-2.8 * dt);
      if (motePositions[ix + 1] > 2.05) motePositions[ix + 1] = 0.10;
      if (motePositions[ix + 1] < 0.05) motePositions[ix + 1] = 1.9;
    }
    posAttr.needsUpdate = true;
  };

  return { stageGroup, dustMaterial: moteMat, triggerShakeDust, update };
}
