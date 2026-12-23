import * as THREE from 'three';
import { SPECIES_PRESETS } from './species.js';
import { createFurDataTexture, createLeatherBumpTexture, createBearIrisTexture } from './furTextures.js';
import { createFurShellGeometry, createFurMaterials } from './furShader.js';
import {
  BEAR_BONES,
  HEAD_WORLD_POS,
  buildSculptedBearGeometry,
} from './sdfSculptor.js';
import {
  buildLowerJawAssembly,
  buildNoseAssembly,
  buildEyeAssembly,
  buildWhiskersGroup,
  buildPawDetails,
} from './anatomy.js';

const ACTION_LABELS = {
  idle: '好奇張望',
  petting: '舒服享受',
  wave: '揮手打招呼',
  sniff: '嗅聞探索',
  feed: '追蹤野莓',
  chew: '嚼嚼野莓',
  yawn: '伸懶腰打哈欠',
  shake: '抖抖身上毛',
};

export class BearCub {
  constructor(initialSpeciesId, lightingUniforms, callbacks = {}) {
    this.root = new THREE.Group();
    this.root.name = 'BearCubRoot';
    this.hitMeshes = [];
    this.callbacks = callbacks;

    this.speciesId = initialSpeciesId;
    const species = SPECIES_PRESETS[initialSpeciesId];

    // Procedural high-detail textures
    this.furDataTex = createFurDataTexture(512);
    this.leatherTex = createLeatherBumpTexture(256);
    this.irisTexCache = new Map();
    const irisTex = this._getIrisTexture(species.irisHex);

    // Build unified seamless SDF bear mesh + 24 extruded GPU-skinned fur shells
    const baseGeom = buildSculptedBearGeometry();
    const shellGeom = createFurShellGeometry(baseGeom, 24);
    this.furMats = createFurMaterials(this.furDataTex, species, lightingUniforms);

    // Create 13-bone Skeleton hierarchy from single source of truth BEAR_BONES
    this.bones = [];
    this.boneMap = {};
    this.boneWorldBind = [];
    this.boneRestRot = [];

    for (let i = 0; i < BEAR_BONES.length; i++) {
      const def = BEAR_BONES[i];
      const bone = new THREE.Bone();
      bone.name = def.name;
      bone.position.set(def.pos[0], def.pos[1], def.pos[2]);
      this.bones.push(bone);
      this.boneMap[def.name] = bone;
      this.boneRestRot.push(new THREE.Euler(0, 0, 0));

      if (def.parent === -1) {
        this.root.add(bone);
        this.boneWorldBind.push([def.pos[0], def.pos[1], def.pos[2]]);
      } else {
        this.bones[def.parent].add(bone);
        const pw = this.boneWorldBind[def.parent];
        this.boneWorldBind.push([
          pw[0] + def.pos[0],
          pw[1] + def.pos[1],
          pw[2] + def.pos[2],
        ]);
      }
    }

    this.skeleton = new THREE.Skeleton(this.bones);

    // Both solid shadow-casting undercoat and volumetric fur shells bind to the exact same skeleton!
    this.undercoatMesh = new THREE.SkinnedMesh(baseGeom, this.furMats.undercoatMat);
    this.undercoatMesh.name = 'BearUndercoatSkinned';
    this.undercoatMesh.castShadow = true;
    this.undercoatMesh.receiveShadow = false;
    this.undercoatMesh.frustumCulled = false;

    this.furShellMesh = new THREE.SkinnedMesh(shellGeom, this.furMats.shellMat);
    this.furShellMesh.name = 'BearFurShellsSkinned';
    this.furShellMesh.castShadow = false;
    this.furShellMesh.receiveShadow = false;
    this.furShellMesh.frustumCulled = false;

    this.root.add(this.undercoatMesh);
    this.root.add(this.furShellMesh);
    this.root.updateMatrixWorld(true);

    this.undercoatMesh.bind(this.skeleton);
    this.furShellMesh.bind(this.skeleton);

    // Mount precision facial details directly onto `head` bone
    this.headBone = this.boneMap.head;
    this.neckBone = this.boneMap.neck;
    this.spineBone = this.boneMap.spine;
    this.pelvisBone = this.boneMap.pelvis;
    this.headGroup = this.headBone; // alias for gaze plane calculation in main.js

    this.jaw = buildLowerJawAssembly(species);
    this.headBone.add(this.jaw.group);

    this.nose = buildNoseAssembly(this.leatherTex, species);
    this.headBone.add(this.nose.group);

    this.leftEye = buildEyeAssembly(1, irisTex, species);
    this.rightEye = buildEyeAssembly(-1, irisTex, species);
    this.headBone.add(this.leftEye.root);
    this.headBone.add(this.rightEye.root);

    this.whiskers = buildWhiskersGroup(species);
    this.headBone.add(this.whiskers.group);

    // Shared paw leather/keratin materials & details on all 4 limb bones
    this.padMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(species.padColor),
      roughness: 0.72,
      metalness: 0.0,
      bumpMap: this.leatherTex,
      bumpScale: 0.005,
    });
    this.clawMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(species.clawColor),
      roughness: 0.38,
      metalness: 0.03,
      clearcoat: 0.35,
      clearcoatRoughness: 0.36,
    });

    this.boneMap.leftForearm.add(
      buildPawDetails(1, false, this.boneWorldBind[7], this.padMat, this.clawMat)
    );
    this.boneMap.rightForearm.add(
      buildPawDetails(-1, false, this.boneWorldBind[9], this.padMat, this.clawMat)
    );
    this.boneMap.leftHind.add(
      buildPawDetails(1, true, this.boneWorldBind[10], this.padMat, this.clawMat)
    );
    this.boneMap.rightHind.add(
      buildPawDetails(-1, true, this.boneWorldBind[11], this.padMat, this.clawMat)
    );

    // Invisible low-poly bone-attached hit colliders for accurate petting & zone taps
    this._mountHitCollider(this.boneMap.head, [0, 0.02, 0.06], 0.23, 'head');
    this._mountHitCollider(this.boneMap.head, [0, -0.036, 0.32], 0.085, 'nose');
    this._mountHitCollider(this.boneMap.leftEar, [0, 0.02, 0], 0.095, 'leftEar');
    this._mountHitCollider(this.boneMap.rightEar, [0, 0.02, 0], 0.095, 'rightEar');
    this._mountHitCollider(this.boneMap.spine, [0, -0.04, -0.04], 0.28, 'belly');
    this._mountHitCollider(this.boneMap.pelvis, [0, 0.02, -0.08], 0.27, 'back');
    this._mountHitCollider(this.boneMap.leftForearm, [0, -0.14, 0.08], 0.14, 'leftPaw');
    this._mountHitCollider(this.boneMap.rightForearm, [0, -0.14, 0.08], 0.14, 'rightPaw');

    // Animation state
    this.action = 'idle';
    this.actionTimer = 0;
    this.actionDuration = 0;
    this.affinity = 0;
    this.statusLabel = ACTION_LABELS.idle;

    this.headYaw = 0;
    this.headPitch = 0;
    this.headRoll = 0;
    this.eyeYaw = 0;
    this.eyePitch = 0;

    this.blinkTimer = 2.6;
    this.blinkProgress = 0;
    this.isBlinking = false;
    this.pendingDoubleBlink = false;

    this.petStrength = 0;
    this.petTargetStrength = 0;
    this.petPoint = new THREE.Vector3(0, 0.5, 0.25);
    this.petDir = new THREE.Vector3(1, 0, 0);
    this.petActiveTimer = 0;

    this.earFlickL = 0;
    this.earFlickR = 0;
    this.recoilTimer = 0;
    this.bellyWiggleTimer = 0;
    this.shakeBurstFired = false;

    this.targetSpecies = species;
    this._scratchLocal = new THREE.Vector3();
    this._mouthAnchor = new THREE.Vector3(
      0,
      0.66 - HEAD_WORLD_POS[1],
      0.77 - HEAD_WORLD_POS[2]
    );

    // Pre-allocated temp colors for smooth species morphing
    this._cRoot = new THREE.Color();
    this._cMid = new THREE.Color();
    this._cTip = new THREE.Color();
    this._cMuzzle = new THREE.Color();
    this._cAccent = new THREE.Color();
    this._cChest = new THREE.Color();
    this._cInnerEar = new THREE.Color();
    this._cRimTint = new THREE.Color();
    this._cNose = new THREE.Color();
    this._cClaw = new THREE.Color();
    this._cPad = new THREE.Color();
    this._cLid = new THREE.Color();
    this._cTongue = new THREE.Color();
    this._cWhisker = new THREE.Color();
  }

  _mountHitCollider(bone, localPos, radius, zone) {
    const geom = new THREE.SphereGeometry(radius, 10, 8);
    const mat = new THREE.MeshBasicMaterial({ visible: false });
    const m = new THREE.Mesh(geom, mat);
    m.position.set(localPos[0], localPos[1], localPos[2]);
    m.userData.zone = zone;
    bone.add(m);
    this.hitMeshes.push(m);
  }

  _getIrisTexture(hex) {
    if (!this.irisTexCache.has(hex)) {
      this.irisTexCache.set(hex, createBearIrisTexture(hex, 512));
    }
    return this.irisTexCache.get(hex);
  }

  setSpecies(id) {
    if (!SPECIES_PRESETS[id] || id === this.speciesId) return;
    this.speciesId = id;
    this.targetSpecies = SPECIES_PRESETS[id];

    const newIris = this._getIrisTexture(this.targetSpecies.irisHex);
    this.leftEye.eyeballMat.map = newIris;
    this.leftEye.eyeballMat.needsUpdate = true;
    this.rightEye.eyeballMat.map = newIris;
    this.rightEye.eyeballMat.needsUpdate = true;

    this.earFlickL = 1.0;
    this.earFlickR = 0.85;
  }

  getMouthWorldPosition(outVec) {
    this.headBone.updateMatrixWorld(true);
    return outVec.copy(this._mouthAnchor).applyMatrix4(this.headBone.matrixWorld);
  }

  applyPet(worldPoint, strokeDir, zone) {
    this.petPoint.copy(worldPoint);
    if (strokeDir.lengthSq() > 1e-6) {
      this.petDir.lerp(strokeDir.clone().normalize(), 0.45).normalize();
    }
    this.petTargetStrength = 1.0;
    this.petActiveTimer = 0.30;
    this.affinity = Math.min(100, this.affinity + 0.38);

    if (this.action === 'idle') {
      this.statusLabel = ACTION_LABELS.petting;
    }
    void zone;
  }

  triggerAction(name) {
    this.actionTimer = 0;
    this.shakeBurstFired = false;

    if (name === 'wave') {
      this.action = 'wave';
      this.actionDuration = 2.65;
      this.affinity = Math.min(100, this.affinity + 5);
    } else if (name === 'sniff') {
      this.action = 'sniff';
      this.actionDuration = 2.1;
      if (this.callbacks.onSound) this.callbacks.onSound('sniff');
    } else if (name === 'feed') {
      this.action = 'feed';
      this.actionDuration = 2.4;
      this.affinity = Math.min(100, this.affinity + 8);
    } else if (name === 'yawn') {
      this.action = 'yawn';
      this.actionDuration = 2.75;
      if (this.callbacks.onSound) this.callbacks.onSound('yawn');
    } else if (name === 'shake') {
      this.action = 'shake';
      this.actionDuration = 1.45;
      if (this.callbacks.onSound) this.callbacks.onSound('shake');
    }

    this.statusLabel = ACTION_LABELS[this.action] || ACTION_LABELS.idle;
  }

  onBerryCaught() {
    this.action = 'chew';
    this.actionTimer = 0;
    this.actionDuration = 1.9;
    this.statusLabel = ACTION_LABELS.chew;
    this.affinity = Math.min(100, this.affinity + 10);
    if (this.callbacks.onSound) this.callbacks.onSound('munch');
  }

  triggerZoneTap(zone) {
    this.affinity = Math.min(100, this.affinity + 2.5);
    if (zone === 'nose') {
      this.recoilTimer = 0.65;
      this.triggerAction('sniff');
    } else if (zone === 'leftEar') {
      this.earFlickL = 1.0;
    } else if (zone === 'rightEar') {
      this.earFlickR = 1.0;
    } else if (zone === 'rightPaw' || zone === 'leftPaw') {
      this.triggerAction('wave');
    } else if (zone === 'belly' || zone === 'back') {
      this.bellyWiggleTimer = 0.9;
      this.earFlickL = 0.55;
      this.earFlickR = 0.55;
    } else if (zone === 'head') {
      this.isBlinking = true;
      this.blinkProgress = 0;
      this.earFlickL = 0.65;
      this.earFlickR = 0.65;
    }
  }

  getStatus() {
    return {
      speciesId: this.speciesId,
      action: this.action,
      statusLabel: this.statusLabel,
      affinity: Math.round(this.affinity),
    };
  }

  _updateSpeciesMorph(dt) {
    const s = this.targetSpecies;
    const u = this.furMats.shared;
    const k = 1 - Math.exp(-7.5 * dt);

    u.uRootColor.value.lerp(this._cRoot.set(s.rootColor), k);
    u.uMidColor.value.lerp(this._cMid.set(s.midColor), k);
    u.uTipColor.value.lerp(this._cTip.set(s.tipColor), k);
    u.uMuzzleColor.value.lerp(this._cMuzzle.set(s.muzzleColor), k);
    u.uAccentCoatColor.value.lerp(this._cAccent.set(s.accentCoatColor), k);
    u.uChestMarkColor.value.lerp(this._cChest.set(s.chestMarkColor), k);
    u.uInnerEarColor.value.lerp(this._cInnerEar.set(s.innerEarColor), k);
    u.uRimScatterTint.value.lerp(this._cRimTint.set(s.rimScatterTint), k);
    u.uChestMarkStrength.value = THREE.MathUtils.lerp(u.uChestMarkStrength.value, s.chestMarkStrength, k);
    u.uFurLengthScale.value = THREE.MathUtils.lerp(u.uFurLengthScale.value, s.furLengthScale, k);
    u.uFurSheenStrength.value = THREE.MathUtils.lerp(u.uFurSheenStrength.value, s.furSheenStrength, k);

    this.nose.noseMat.color.lerp(this._cNose.set(s.noseColor), k);
    this.clawMat.color.lerp(this._cClaw.set(s.clawColor), k);
    this.padMat.color.lerp(this._cPad.set(s.padColor), k);
    this.leftEye.lidMat.color.lerp(this._cLid.set(s.eyelidColor), k);
    this.rightEye.lidMat.color.lerp(this._cLid.set(s.eyelidColor), k);
    this.jaw.tongueMat.color.lerp(this._cTongue.set(s.tongueColor), k);
    this.whiskers.mat.color.lerp(this._cWhisker.set(s.whiskerColor), k);
  }

  update(dt, elapsed, pointerWorldPos, activeBerryPos) {
    this._updateSpeciesMorph(dt);

    const u = this.furMats.shared;
    u.uTime.value = elapsed;

    // Smooth petting decay
    if (this.petActiveTimer > 0) {
      this.petActiveTimer -= dt;
    } else {
      this.petTargetStrength = 0;
      if (this.action === 'idle' && this.statusLabel === ACTION_LABELS.petting) {
        this.statusLabel = ACTION_LABELS.idle;
      }
    }
    this.petStrength = THREE.MathUtils.lerp(this.petStrength, this.petTargetStrength, 1 - Math.exp(-9.0 * dt));
    u.uPetPoint.value.copy(this.petPoint);
    u.uPetDir.value.copy(this.petDir);
    u.uPetStrength.value = this.petStrength;

    this.earFlickL = Math.max(0, this.earFlickL - dt * 2.8);
    this.earFlickR = Math.max(0, this.earFlickR - dt * 2.8);
    this.recoilTimer = Math.max(0, this.recoilTimer - dt);
    this.bellyWiggleTimer = Math.max(0, this.bellyWiggleTimer - dt);

    // Calm living breathing
    const breathFreq = this.petStrength > 0.2 ? 1.5 : 1.95;
    const breath = Math.sin(elapsed * breathFreq);
    const breathAmp = this.petStrength > 0.2 ? 0.024 : 0.016;

    // Bone targets
    let pelvisX = 0, pelvisY = 0.42, pelvisPitch = 0, pelvisRoll = 0;
    let spineYaw = 0, spinePitch = breath * 0.016, spineRoll = 0;
    let neckPitch = 0;
    let extraHeadYaw = 0, extraHeadPitch = 0, extraHeadRoll = 0;
    let jawOpen = 0;
    let extraLidClose = 0;
    let noseTwitch = 0;
    let earPitch = 0;
    let shakeStrength = 0, shakePhase = 0;

    let rShX = 0, rShZ = 0, rFoX = 0, rFoZ = 0;
    let lShX = 0, lShZ = 0, lFoX = 0;
    let tailWag = Math.sin(elapsed * 1.8) * 0.08;

    // Live pointer / berry eye & head gaze tracking
    const gazeWorld = activeBerryPos || pointerWorldPos;
    let targetHeadYaw = 0;
    let targetHeadPitch = -0.02 + Math.sin(elapsed * 0.52) * 0.024;
    let targetEyeYaw = 0;
    let targetEyePitch = 0;

    if (gazeWorld) {
      this._scratchLocal.copy(gazeWorld);
      this.neckBone.worldToLocal(this._scratchLocal);
      const dx = this._scratchLocal.x;
      const dy = this._scratchLocal.y - 0.14;
      const dz = Math.max(0.28, this._scratchLocal.z);
      const yaw = Math.atan2(dx, dz);
      const pitch = -Math.atan2(dy, Math.hypot(dx, dz));
      const mult = activeBerryPos ? 1.1 : 0.78;
      targetHeadYaw = THREE.MathUtils.clamp(yaw * mult, -0.46, 0.46);
      targetHeadPitch = THREE.MathUtils.clamp(pitch * mult, -0.24, 0.28);
      targetEyeYaw = THREE.MathUtils.clamp(yaw * 0.55 - this.headYaw * 0.45, -0.28, 0.28);
      targetEyePitch = THREE.MathUtils.clamp(pitch * 0.55 - this.headPitch * 0.45, -0.20, 0.20);
    }

    // Petting bliss reaction
    if (this.petStrength > 0.05) {
      extraLidClose = Math.max(extraLidClose, this.petStrength * 0.68);
      extraHeadRoll += Math.sin(elapsed * 2.1) * 0.07 + 0.09 * this.petStrength;
      extraHeadPitch += 0.07 * this.petStrength;
      earPitch -= 0.16 * this.petStrength;
      tailWag += Math.sin(elapsed * 6.5) * 0.22 * this.petStrength;
    }

    if (this.bellyWiggleTimer > 0) {
      const w = Math.sin(this.bellyWiggleTimer * 18.0) * this.bellyWiggleTimer;
      spineRoll += w * 0.08;
      extraHeadRoll -= w * 0.07;
      tailWag += w * 0.4;
    }

    if (this.recoilTimer > 0) {
      const r = Math.sin((this.recoilTimer / 0.65) * Math.PI);
      extraHeadPitch -= r * 0.13;
      noseTwitch += r * 0.012;
    }

    // Action state machine
    if (this.action !== 'idle') {
      this.actionTimer += dt;
      const t = this.actionTimer;
      const d = Math.max(0.01, this.actionDuration);
      const p = THREE.MathUtils.clamp(t / d, 0, 1);

      if (this.action === 'wave') {
        const lift = THREE.MathUtils.smoothstep(p, 0.0, 0.22) * (1 - THREE.MathUtils.smoothstep(p, 0.78, 1.0));
        const osc = Math.sin(t * 9.5) * lift;
        // Shift weight gently to left side while raising chunky front-right paw warmly!
        pelvisX += lift * 0.035;
        pelvisRoll -= lift * 0.05;
        spineYaw -= lift * 0.10;
        rShX = -1.24 * lift;
        rShZ = -0.38 * lift;
        rFoX = -0.44 * lift;
        rFoZ = -0.06 * lift + osc * 0.28;
        extraHeadRoll += lift * 0.16;
        extraHeadYaw -= lift * 0.08;
        extraLidClose = Math.max(extraLidClose, lift * 0.22);
        tailWag += Math.sin(t * 7.5) * 0.24 * lift;
      } else if (this.action === 'sniff') {
        const env = THREE.MathUtils.smoothstep(p, 0.0, 0.18) * (1 - THREE.MathUtils.smoothstep(p, 0.82, 1.0));
        neckPitch += env * 0.16;
        extraHeadPitch -= env * 0.14;
        extraHeadYaw += Math.sin(t * 4.8) * 0.18 * env;
        earPitch += env * 0.22;
        noseTwitch += (Math.sin(t * 28.0) * 0.5 + 0.5) * 0.012 * env;
      } else if (this.action === 'feed') {
        const env = THREE.MathUtils.smoothstep(p, 0.0, 0.20) * (1 - THREE.MathUtils.smoothstep(p, 0.86, 1.0));
        neckPitch += env * 0.10;
        extraHeadPitch -= env * 0.08;
        jawOpen = env * 0.34;
        earPitch += env * 0.16;
      } else if (this.action === 'chew') {
        const env = 1 - THREE.MathUtils.smoothstep(p, 0.82, 1.0);
        jawOpen = (Math.max(0, Math.sin(t * 14.5)) * 0.22 + 0.08) * env;
        extraHeadPitch += Math.sin(t * 7.2) * 0.055 * env;
        extraLidClose = Math.max(extraLidClose, 0.38 * env);
        tailWag += Math.sin(t * 9.0) * 0.25 * env;
      } else if (this.action === 'yawn') {
        // Classic adorable bear cub stretch & wide yawn!
        const openEnv = THREE.MathUtils.smoothstep(p, 0.14, 0.42) * (1 - THREE.MathUtils.smoothstep(p, 0.68, 0.96));
        const stretchEnv = THREE.MathUtils.smoothstep(p, 0.05, 0.38) * (1 - THREE.MathUtils.smoothstep(p, 0.74, 1.0));
        pelvisY -= stretchEnv * 0.032;
        pelvisPitch += stretchEnv * 0.08;
        spinePitch += stretchEnv * 0.08;
        lShX = -0.22 * stretchEnv;
        rShX = -0.22 * stretchEnv;
        jawOpen = openEnv * 0.52;
        extraHeadPitch -= openEnv * 0.26;
        extraLidClose = Math.max(extraLidClose, openEnv * 0.96);
        earPitch -= openEnv * 0.20;
      } else if (this.action === 'shake') {
        const env = Math.sin(p * Math.PI);
        shakeStrength = env;
        shakePhase = t * 44.0;
        pelvisRoll += Math.sin(t * 34.0) * 0.07 * env;
        spineRoll += Math.sin(t * 36.0 - 0.3) * 0.11 * env;
        spineYaw += Math.sin(t * 36.0 - 0.25) * 0.10 * env;
        extraHeadRoll += Math.sin(t * 38.0 - 0.85) * 0.28 * env;
        extraHeadYaw += Math.sin(t * 38.0 - 0.7) * 0.24 * env;
        extraLidClose = Math.max(extraLidClose, 0.80 * env);
        earPitch += Math.sin(t * 42.0 - 1.1) * 0.32 * env;
        if (p > 0.22 && !this.shakeBurstFired) {
          this.shakeBurstFired = true;
          if (this.callbacks.onShakeDust) this.callbacks.onShakeDust();
        }
      }

      if (this.actionTimer >= this.actionDuration) {
        this.action = 'idle';
        this.actionTimer = 0;
        this.statusLabel = this.petStrength > 0.2 ? ACTION_LABELS.petting : ACTION_LABELS.idle;
      }
    }

    u.uShakeStrength.value = shakeStrength;
    u.uShakePhase.value = shakePhase;

    // Smooth head & eye tracking
    const headK = 1 - Math.exp(-5.0 * dt);
    const eyeK = 1 - Math.exp(-14.0 * dt);
    this.headYaw = THREE.MathUtils.lerp(this.headYaw, targetHeadYaw + extraHeadYaw, headK);
    this.headPitch = THREE.MathUtils.lerp(this.headPitch, targetHeadPitch + extraHeadPitch, headK);
    this.headRoll = THREE.MathUtils.lerp(this.headRoll, extraHeadRoll, headK);

    this.eyeYaw = THREE.MathUtils.lerp(this.eyeYaw, targetEyeYaw, eyeK);
    this.eyePitch = THREE.MathUtils.lerp(this.eyePitch, targetEyePitch, eyeK);

    // Apply bone poses smoothly
    const bodyK = 1 - Math.exp(-7.5 * dt);
    this.pelvisBone.position.x = THREE.MathUtils.lerp(this.pelvisBone.position.x, pelvisX, bodyK);
    this.pelvisBone.position.y = THREE.MathUtils.lerp(this.pelvisBone.position.y, pelvisY + breath * 0.004, bodyK);
    this.pelvisBone.rotation.x = THREE.MathUtils.lerp(this.pelvisBone.rotation.x, pelvisPitch, bodyK);
    this.pelvisBone.rotation.z = THREE.MathUtils.lerp(this.pelvisBone.rotation.z, pelvisRoll, bodyK);

    this.spineBone.scale.set(
      1 + breath * breathAmp,
      1 + breath * breathAmp * 0.45,
      1 + breath * breathAmp * 0.25
    );
    this.spineBone.rotation.y = THREE.MathUtils.lerp(
      this.spineBone.rotation.y,
      this.headYaw * 0.14 + spineYaw,
      bodyK
    );
    this.spineBone.rotation.x = THREE.MathUtils.lerp(this.spineBone.rotation.x, spinePitch, bodyK);
    this.spineBone.rotation.z = THREE.MathUtils.lerp(this.spineBone.rotation.z, spineRoll, bodyK);

    this.neckBone.rotation.set(
      this.headPitch * 0.36 + neckPitch,
      this.headYaw * 0.38,
      this.headRoll * 0.30
    );
    this.headBone.rotation.set(
      this.headPitch * 0.64,
      this.headYaw * 0.62,
      this.headRoll * 0.70
    );

    // Limb blending
    const limbK = 1 - Math.exp(-9.5 * dt);
    const rs = this.boneMap.rightShoulder;
    const rf = this.boneMap.rightForearm;
    const ls = this.boneMap.leftShoulder;
    const lf = this.boneMap.leftForearm;
    rs.rotation.x = THREE.MathUtils.lerp(rs.rotation.x, rShX, limbK);
    rs.rotation.z = THREE.MathUtils.lerp(rs.rotation.z, rShZ, limbK);
    rf.rotation.x = THREE.MathUtils.lerp(rf.rotation.x, rFoX, limbK);
    rf.rotation.z = THREE.MathUtils.lerp(rf.rotation.z, rFoZ, limbK);
    ls.rotation.x = THREE.MathUtils.lerp(ls.rotation.x, lShX, limbK);
    ls.rotation.z = THREE.MathUtils.lerp(ls.rotation.z, lShZ, limbK);
    lf.rotation.x = THREE.MathUtils.lerp(lf.rotation.x, lFoX, limbK);

    // Tail wag
    this.boneMap.tail.rotation.y = THREE.MathUtils.lerp(this.boneMap.tail.rotation.y, tailWag, bodyK);

    // Ears
    const earIdleL = Math.sin(elapsed * 0.85) * 0.025;
    const earIdleR = Math.sin(elapsed * 0.85 + 1.2) * 0.025;
    const flickL = Math.sin(this.earFlickL * Math.PI * 3.0) * 0.22 * this.earFlickL;
    const flickR = Math.sin(this.earFlickR * Math.PI * 3.0) * 0.22 * this.earFlickR;
    this.boneMap.leftEar.rotation.x = earPitch + earIdleL + flickL;
    this.boneMap.rightEar.rotation.x = earPitch + earIdleR + flickR;

    // Subtle nose sniff wiggle
    this.nose.group.scale.set(1 + noseTwitch * 4.2, 1 - noseTwitch * 2.8, 1 + noseTwitch * 2.8);

    // Clean rounded open-mouth pouch on yawn/feed/chew (ZERO spiky fangs or chin slit!)
    const showJaw = jawOpen > 0.02;
    this.jaw.group.visible = showJaw;
    if (showJaw) {
      const openFactor = THREE.MathUtils.clamp(jawOpen / 0.52, 0, 1);
      this.jaw.group.scale.set(
        0.55 + 0.45 * openFactor,
        0.05 + 0.95 * openFactor,
        0.70 + 0.30 * openFactor
      );
      this.jaw.tongue.position.z = 0.008 + openFactor * 0.010;
      this.nose.mouthLineGroup.visible = openFactor < 0.25;
    } else {
      this.nose.mouthLineGroup.visible = true;
    }

    // Irregular natural blinking
    if (!this.isBlinking) {
      this.blinkTimer -= dt;
      if (this.blinkTimer <= 0) {
        this.isBlinking = true;
        this.blinkProgress = 0;
        this.pendingDoubleBlink = Math.random() < 0.22;
      }
    } else {
      this.blinkProgress += dt / 0.16;
      if (this.blinkProgress >= 1.0) {
        this.isBlinking = false;
        this.blinkProgress = 0;
        this.blinkTimer = this.pendingDoubleBlink ? 0.12 : 2.6 + Math.random() * 3.2;
        this.pendingDoubleBlink = false;
      }
    }

    const blinkAmount = this.isBlinking ? Math.sin(this.blinkProgress * Math.PI) : 0;
    const lidClose = THREE.MathUtils.clamp(Math.max(blinkAmount, extraLidClose), 0, 1);
    const showLids = lidClose >= 0.03;

    for (const [eye, side] of [[this.leftEye, 1], [this.rightEye, -1]]) {
      eye.eyeballPivot.rotation.set(this.eyePitch, this.eyeYaw + side * 0.015, 0);
      eye.upperLid.visible = showLids;
      eye.lowerLid.visible = showLids;
      eye.glintMain.visible = lidClose < 0.55;
      eye.glintSub.visible = lidClose < 0.55;
      if (showLids) {
        eye.upperLid.rotation.x = THREE.MathUtils.lerp(eye.openUpper, eye.closedUpper, lidClose);
        eye.lowerLid.rotation.x = THREE.MathUtils.lerp(eye.openLower, eye.closedLower, lidClose * 0.72);
      }
    }
  }
}
