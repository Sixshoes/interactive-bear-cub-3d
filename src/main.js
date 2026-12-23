import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { SPECIES_PRESETS } from './bear/species.js';
import { BearCub } from './bear/bearRig.js';
import { buildProceduralEnvironment, buildCycloramaDome } from './scene/studioEnv.js';
import { LightingController, LIGHTING_PRESETS } from './scene/lighting.js';
import { buildWoodlandStage } from './scene/environment.js';
import { BerrySystem } from './interaction/berrySystem.js';
import { WoodlandButterfly } from './interaction/butterfly.js';
import { SoundFx } from './interaction/soundFx.js';

const canvas = document.getElementById('scene-canvas');

// Renderer setup: crisp DPR, ACES Filmic tone mapping, soft PCF shadows
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();

// Flattering 3/4 wildlife portrait framing (34° FOV avoids wide-angle snout distortion)
const BASE_CAM_OFFSET = new THREE.Vector3(1.16, 0.44, 2.22);
const BASE_TARGET = new THREE.Vector3(0, 0.46, 0.14);

function getResponsiveDefaultPose() {
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  const scale = aspect < 1.0 ? Math.min(1.92, 1.02 / Math.max(0.42, aspect)) : 1.0;
  const target = BASE_TARGET.clone();
  if (aspect < 1.0) target.y = 0.44;
  const pos = target.clone().addScaledVector(BASE_CAM_OFFSET, scale);
  return { pos, target };
}

const initialPose = getResponsiveDefaultPose();
const DEFAULT_CAM_POS = initialPose.pos.clone();
const DEFAULT_TARGET = initialPose.target.clone();

const camera = new THREE.PerspectiveCamera(
  34,
  window.innerWidth / window.innerHeight,
  0.1,
  60
);
camera.position.copy(DEFAULT_CAM_POS);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(DEFAULT_TARGET);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = 1.25;
controls.maxDistance = 6.2;
controls.minPolarAngle = 0.22;
controls.maxPolarAngle = Math.PI * 0.49;
controls.enablePan = false;
controls.update();

// Procedural studio/skylight reflection map (crisp eye cornea catchlights + nose sheen)
scene.environment = buildProceduralEnvironment(renderer);

// Atmospheric gradient cyclorama backdrop + lighting presets
const initialLightingId = 'clearing';
const initialPreset = LIGHTING_PRESETS[initialLightingId];
const cyclorama = buildCycloramaDome(initialPreset);
scene.add(cyclorama.dome);

const lighting = new LightingController(scene, renderer, cyclorama.uniforms, initialLightingId);

// Mossy granite boulder, swaying grass, pebbles, sunlit floating pollen motes
const stage = buildWoodlandStage(scene, initialPreset);

// Web Audio foley synthesizer (off by default until user enables)
const soundFx = new SoundFx();

// 4x MSAA Linear HDR Post-Processing (RenderPass -> selective golden UnrealBloomPass -> OutputPass)
const renderTarget = new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, {
  type: THREE.HalfFloatType,
  samples: 4,
});
const composer = new EffectComposer(renderer, renderTarget);
composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
composer.setSize(window.innerWidth, window.innerHeight);

const renderPass = new RenderPass(scene, camera);
composer.addPass(renderPass);

const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  initialPreset.bloomStrength,
  0.65,
  0.96
);
composer.addPass(bloomPass);

const outputPass = new OutputPass();
composer.addPass(outputPass);

// Interactive wild blackberry throw system + idle fluttering woodland butterfly
const berrySystem = new BerrySystem(scene);
const butterfly = new WoodlandButterfly(scene);
const butterflyGazeVec = new THREE.Vector3();

// Sculpted volumetric-fur bear cub
const bear = new BearCub('grizzly', lighting.furUniforms, {
  onSound: (cue) => soundFx.play(cue),
  onShakeDust: () => stage.triggerShakeDust(),
});
scene.add(bear.root);

// Raycasting & pointer interaction state (petting vs clicking vs orbiting)
const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();
const gazePlane = new THREE.Plane();
const gazePoint = new THREE.Vector3();
const prevPetPoint = new THREE.Vector3();
const strokeVel = new THREE.Vector3();
const camForward = new THREE.Vector3();

let hasPointerOnScreen = false;
let isPetting = false;
let pointerDownPos = new THREE.Vector2();
let pointerDownZone = null;
let pointerMovedDist = 0;

let cameraResetActive = false;

function updatePointerNdc(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
}

function hitTestBear() {
  raycaster.setFromCamera(pointerNdc, camera);
  const hits = raycaster.intersectObjects(bear.hitMeshes, false);
  return hits.length > 0 ? hits[0] : null;
}

function updateGazeWorldPoint() {
  if (!hasPointerOnScreen) return null;
  camera.getWorldDirection(camForward);
  // Virtual vertical gaze plane ~0.85m in front of the cub's face
  const planeCenter = bear.headGroup.getWorldPosition(new THREE.Vector3()).addScaledVector(camForward, -0.85);
  gazePlane.setFromNormalAndCoplanarPoint(camForward, planeCenter);
  raycaster.setFromCamera(pointerNdc, camera);
  if (raycaster.ray.intersectPlane(gazePlane, gazePoint)) {
    return gazePoint;
  }
  return null;
}

canvas.addEventListener('pointerdown', (e) => {
  cameraResetActive = false;
  updatePointerNdc(e.clientX, e.clientY);
  pointerDownPos.set(e.clientX, e.clientY);
  pointerMovedDist = 0;

  const hit = hitTestBear();
  if (hit) {
    isPetting = true;
    pointerDownZone = hit.object.userData.zone || 'head';
    controls.enabled = false;
    prevPetPoint.copy(hit.point);
    canvas.classList.add('is-petting');
    canvas.setPointerCapture(e.pointerId);
    bear.applyPet(hit.point, strokeVel.set(0, 0, 0), pointerDownZone);
  }
});

canvas.addEventListener('pointermove', (e) => {
  hasPointerOnScreen = true;
  updatePointerNdc(e.clientX, e.clientY);

  if (isPetting) {
    pointerMovedDist += Math.hypot(
      e.clientX - pointerDownPos.x,
      e.clientY - pointerDownPos.y
    );
    pointerDownPos.set(e.clientX, e.clientY);

    const hit = hitTestBear();
    if (hit) {
      strokeVel.subVectors(hit.point, prevPetPoint);
      const speed = strokeVel.length();
      prevPetPoint.copy(hit.point);
      bear.applyPet(hit.point, strokeVel, hit.object.userData.zone || pointerDownZone);
      if (speed > 0.004) {
        soundFx.playPetRustle(speed * 18);
      }
    }
    return;
  }

  // Gentle cursor affordance when hovering directly over the bear cub
  const hoverHit = hitTestBear();
  canvas.classList.toggle('is-hover-bear', Boolean(hoverHit));
});

const endPointer = (e) => {
  if (!isPetting) return;
  if (pointerMovedDist < 10 && pointerDownZone) {
    bear.triggerZoneTap(pointerDownZone);
  }
  isPetting = false;
  pointerDownZone = null;
  controls.enabled = true;
  canvas.classList.remove('is-petting');
  try {
    canvas.releasePointerCapture(e.pointerId);
  } catch {
    // ignore if capture was already released
  }
};

canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('pointerleave', () => {
  hasPointerOnScreen = false;
});

// UI DOM References
const speciesTitleEl = document.getElementById('species-title');
const speciesLatinEl = document.getElementById('species-latin');
const speciesPlateEl = document.getElementById('species-plate');
const statusLabelEl = document.getElementById('status-label');
const affinityLabelEl = document.getElementById('affinity-label');
const soundToggleBtn = document.getElementById('sound-toggle');
const soundLabelEl = document.getElementById('sound-label');
const soundWaveOn = document.getElementById('sound-wave-on');
const soundWaveOff = document.getElementById('sound-wave-off');
const resetCamBtn = document.getElementById('reset-camera');

const speciesBtns = Array.from(document.querySelectorAll('[data-species]'));
const lightingBtns = Array.from(document.querySelectorAll('[data-lighting]'));
const actionBtns = Array.from(document.querySelectorAll('[data-action]'));

function selectSpecies(id) {
  const preset = SPECIES_PRESETS[id];
  if (!preset) return;
  bear.setSpecies(id);
  speciesTitleEl.textContent = preset.nameZh;
  speciesLatinEl.textContent = preset.latinName;
  speciesPlateEl.textContent = preset.plateCode;
  for (const btn of speciesBtns) {
    const active = btn.dataset.species === id;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  }
}

function selectLighting(id) {
  if (!LIGHTING_PRESETS[id]) return;
  lighting.setPreset(id);
  for (const btn of lightingBtns) {
    const active = btn.dataset.lighting === id;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  }
}

function triggerBearAction(actionName) {
  if (actionName === 'feed') {
    if (berrySystem.active) return;
    bear.triggerAction('feed');
    // Toss wild blackberry from slightly off lower-front-right near camera
    const launchPos = new THREE.Vector3(0.75, 0.42, 1.55);
    berrySystem.toss(
      launchPos,
      (out) => bear.getMouthWorldPosition(out),
      () => bear.onBerryCaught()
    );
  } else {
    bear.triggerAction(actionName);
  }

  for (const btn of actionBtns) {
    btn.classList.toggle('is-active', btn.dataset.action === actionName);
  }
}

function resetCameraView() {
  const next = getResponsiveDefaultPose();
  DEFAULT_CAM_POS.copy(next.pos);
  DEFAULT_TARGET.copy(next.target);
  cameraResetActive = true;
}

// Wire button click handlers
for (const btn of speciesBtns) {
  btn.addEventListener('click', () => selectSpecies(btn.dataset.species));
}
for (const btn of lightingBtns) {
  btn.addEventListener('click', () => selectLighting(btn.dataset.lighting));
}
for (const btn of actionBtns) {
  btn.addEventListener('click', () => triggerBearAction(btn.dataset.action));
}

soundToggleBtn.addEventListener('click', () => {
  const on = soundFx.toggle();
  soundToggleBtn.setAttribute('aria-pressed', String(on));
  soundLabelEl.textContent = on ? '音效 開' : '音效 關';
  soundWaveOn.style.display = on ? '' : 'none';
  soundWaveOff.style.display = on ? 'none' : '';
});

resetCamBtn.addEventListener('click', resetCameraView);

// Keyboard shortcuts: 1-5 actions, R reset view
window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
  const map = { '1': 'wave', '2': 'sniff', '3': 'feed', '4': 'yawn', '5': 'shake' };
  if (map[e.key]) {
    triggerBearAction(map[e.key]);
  } else if (e.key === 'r' || e.key === 'R') {
    resetCameraView();
  }
});

// Resize handler (dynamically reframes portrait mobile viewports cleanly)
window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  bloomPass.setSize(w, h);
  stage.dustMaterial.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
  const next = getResponsiveDefaultPose();
  DEFAULT_CAM_POS.copy(next.pos);
  DEFAULT_TARGET.copy(next.target);
  cameraResetActive = true;
});

// Subtle verification/inspection hook (matches exact UI actions)
window.__bearApp = {
  setSpecies: selectSpecies,
  setLighting: selectLighting,
  triggerAction: triggerBearAction,
  setCamera: (pos, target) => {
    cameraResetActive = false;
    camera.position.set(pos[0], pos[1], pos[2]);
    controls.target.set(target[0], target[1], target[2]);
    controls.update();
  },
  resetCamera: resetCameraView,
  getStatus: () => bear.getStatus(),
};

// Render loop
const clock = new THREE.Clock();
let lastStatusText = '';
let lastAffinityStr = '';
let lastActiveAction = 'idle';

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, clock.getDelta());
  const elapsed = clock.elapsedTime;

  if (cameraResetActive) {
    const k = 1 - Math.exp(-6.5 * dt);
    camera.position.lerp(DEFAULT_CAM_POS, k);
    controls.target.lerp(DEFAULT_TARGET, k);
    if (
      camera.position.distanceTo(DEFAULT_CAM_POS) < 0.01 &&
      controls.target.distanceTo(DEFAULT_TARGET) < 0.01
    ) {
      cameraResetActive = false;
    }
  }

  controls.update();
  lighting.update(dt, elapsed, stage.dustMaterial, bloomPass);
  stage.update(dt, elapsed);
  butterfly.update(dt, elapsed, lighting.presetId);
  berrySystem.update(dt);

  const pointerGaze = updateGazeWorldPoint();
  const idleButterflyGaze =
    lighting.presetId !== 'studio' ? butterfly.getWorldPosition(butterflyGazeVec) : null;
  const gazeTarget = pointerGaze || idleButterflyGaze;
  bear.update(dt, elapsed, gazeTarget, berrySystem.getActivePosition());

  // Lightweight DOM telemetry updates only when values change
  const st = bear.getStatus();
  if (st.statusLabel !== lastStatusText) {
    lastStatusText = st.statusLabel;
    statusLabelEl.textContent = st.statusLabel;
  }
  const affStr = `${String(st.affinity).padStart(2, '0')}%`;
  if (affStr !== lastAffinityStr) {
    lastAffinityStr = affStr;
    affinityLabelEl.textContent = affStr;
  }
  if (st.action !== lastActiveAction) {
    lastActiveAction = st.action;
    if (st.action === 'idle') {
      for (const btn of actionBtns) btn.classList.remove('is-active');
    }
  }

  composer.render();
}

animate();
