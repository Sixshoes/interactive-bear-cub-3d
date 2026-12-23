import * as THREE from 'three';
import {
  HEAD_WORLD_POS,
  EYE_WORLD_OFFSET,
  NOSE_WORLD_POS,
  FRONT_TOE_SPECS,
  HIND_TOE_SPECS,
  projectToBearSurface,
} from './sdfSculptor.js';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Helper to create a smooth tapered TubeGeometry along a 3D curve.
 */
function buildTaperedTube(curve, tubularSegs, radialSegs, rStart, rEnd) {
  const geom = new THREE.TubeGeometry(curve, tubularSegs, 1.0, radialSegs, false);
  const pos = geom.getAttribute('position');
  const ringStride = radialSegs + 1;
  const cPt = new THREE.Vector3();
  const pt = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const ring = Math.floor(i / ringStride);
    const t = clamp(ring / tubularSegs, 0, 1);
    curve.getPointAt(t, cPt);
    pt.fromBufferAttribute(pos, i);
    const r = mix(rStart, rEnd, Math.pow(t, 0.9));
    pt.sub(cPt).multiplyScalar(r).add(cPt);
    pos.setXYZ(i, pt.x, pt.y, pt.z);
  }
  geom.computeVertexNormals();
  return geom;
}

/**
 * Adorable clean rounded open-mouth pouch (dark velvety cavity + soft pink rounded tongue,
 * ZERO spiky vampire fangs!) mounted directly against the projected front lower muzzle.
 */
export function buildLowerJawAssembly(species) {
  const jawGroup = new THREE.Group();
  jawGroup.name = 'OpenMouthPouch';

  const anchorW = projectToBearSurface(0, 0.642, 0.84, 0.0018);
  const restPos = new THREE.Vector3(
    anchorW[0] - HEAD_WORLD_POS[0],
    anchorW[1] - HEAD_WORLD_POS[1],
    anchorW[2] - HEAD_WORLD_POS[2]
  );
  jawGroup.position.copy(restPos);
  jawGroup.rotation.x = 0.22;

  // Cute rounded dark velvet oral opening
  const cavityMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#260e12'),
    roughness: 0.82,
    metalness: 0.0,
  });
  const cavityGeom = new THREE.SphereGeometry(0.032, 22, 16);
  cavityGeom.scale(1.06, 0.78, 0.52);
  const cavity = new THREE.Mesh(cavityGeom, cavityMat);
  cavity.position.set(0, -0.003, -0.003);
  jawGroup.add(cavity);

  // Soft thin dark framing lip rim around opening
  const lipRimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#2a1514'),
    roughness: 0.72,
  });
  const lipRimGeom = new THREE.TorusGeometry(0.029, 0.0032, 10, 28);
  lipRimGeom.scale(1.08, 0.82, 0.65);
  const lipRim = new THREE.Mesh(lipRimGeom, lipRimMat);
  lipRim.position.set(0, -0.003, 0.006);
  jawGroup.add(lipRim);

  // Plump rounded wet pink bear cub tongue curling softly forward inside
  const tongueMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#d16e74'),
    roughness: 0.34,
    metalness: 0.0,
    clearcoat: 0.38,
    clearcoatRoughness: 0.26,
  });
  const tongueGeom = new THREE.SphereGeometry(0.021, 20, 14);
  tongueGeom.scale(0.95, 0.42, 1.18);
  const tongue = new THREE.Mesh(tongueGeom, tongueMat);
  tongue.position.set(0, -0.015, 0.010);
  tongue.rotation.x = 0.28;
  jawGroup.add(tongue);

  // Suppress unused warning on species parameter while keeping signature consistent
  void species;
  jawGroup.visible = false;
  return { group: jawGroup, restPos, tongueMat, tongue };
}

/**
 * Sleeker damp-leather heart-shield bear rhinarium (nose) + surface-projected sweet curved lip line!
 */
export function buildNoseAssembly(leatherTex, species) {
  const noseGroup = new THREE.Group();
  noseGroup.name = 'NoseAssembly';
  noseGroup.position.set(
    NOSE_WORLD_POS[0] - HEAD_WORLD_POS[0],
    NOSE_WORLD_POS[1] - HEAD_WORLD_POS[1],
    NOSE_WORLD_POS[2] - HEAD_WORLD_POS[2]
  );

  const geom = new THREE.SphereGeometry(1, 36, 28);
  const pos = geom.getAttribute('position');

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const uy = pos.getY(i);
    const uz = pos.getZ(i);

    let x = ux * 0.043;
    let y = uy * 0.028;
    let z = uz * 0.024;

    const topWiden = smoothstep(-0.45, 0.60, uy);
    x *= mix(0.62, 1.12, topWiden);
    if (uy > 0.2 && uz > 0.0) {
      y = mix(y, 0.025, smoothstep(0.2, 0.9, uy) * 0.35);
    }

    if (uz > 0.0) {
      const groove = Math.exp(-Math.pow(ux / 0.08, 2)) * smoothstep(0.45, -0.75, uy) * smoothstep(0.0, 0.8, uz);
      z -= 0.005 * groove;
    }

    if (uz > 0.20) {
      for (const side of [-1, 1]) {
        const nx = (ux - side * 0.42) / 0.21;
        const ny = (uy - 0.08 + Math.max(0, side * ux - 0.32) * 0.85) / 0.16;
        const nd2 = nx * nx + ny * ny;
        if (nd2 < 1.0) {
          z -= (1.0 - nd2) * 0.013;
        }
      }
    }

    pos.setXYZ(i, x, y, z);
  }
  geom.computeVertexNormals();

  const noseMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(species.noseColor),
    roughness: 0.27,
    metalness: 0.01,
    clearcoat: 0.58,
    clearcoatRoughness: 0.22,
    bumpMap: leatherTex,
    bumpScale: 0.004,
    envMapIntensity: 1.45,
  });

  const noseMesh = new THREE.Mesh(geom, noseMat);
  noseMesh.castShadow = true;
  noseGroup.add(noseMesh);

  // Surface-projected delicate philtrum & sweet gentle bear cub smile curve (ZERO dots or holes!)
  const mouthLineGroup = new THREE.Group();
  mouthLineGroup.name = 'ClosedMouthLine';
  const lipMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#221510'),
    roughness: 0.72,
  });

  const toLocal = (wx, wy, wz) => {
    const p = projectToBearSurface(wx, wy, wz, 0.0024);
    return new THREE.Vector3(
      p[0] - NOSE_WORLD_POS[0],
      p[1] - NOSE_WORLD_POS[1],
      p[2] - NOSE_WORLD_POS[2]
    );
  };

  // Vertical philtrum from bottom center of nose down to mouth apex
  const philtrumPts = [
    toLocal(0, 0.668, 0.84),
    toLocal(0, 0.660, 0.84),
    toLocal(0, 0.654, 0.84),
    toLocal(0, 0.648, 0.84),
  ];
  mouthLineGroup.add(
    new THREE.Mesh(
      buildTaperedTube(new THREE.CatmullRomCurve3(philtrumPts), 10, 6, 0.0020, 0.0024),
      lipMat
    )
  );

  // Symmetrical soft curving bear cub smile hugging the exact snout surface
  for (const side of [-1, 1]) {
    const lipPts = [
      toLocal(0.0, 0.648, 0.84),
      toLocal(side * 0.011, 0.644, 0.84),
      toLocal(side * 0.022, 0.642, 0.84),
      toLocal(side * 0.034, 0.644, 0.82),
      toLocal(side * 0.044, 0.649, 0.80),
    ];
    mouthLineGroup.add(
      new THREE.Mesh(
        buildTaperedTube(new THREE.CatmullRomCurve3(lipPts), 14, 6, 0.0024, 0.0009),
        lipMat
      )
    );
  }

  noseGroup.add(mouthLineGroup);
  return { group: noseGroup, noseMesh, noseMat, mouthLineGroup };
}

/**
 * Clean, round, warm sparkling bear cub eye assembly:
 *  - ZERO bulky torus rim or jagged notch above eye!
 *  - Wafer-thin recessed waterline tucked safely inside socket
 *  - Twin crisp pinned cornea catchlight sparkles for instant soulful warmth
 *  - Smooth eyelids hidden cleanly when eyes are open (`visible = false` in bearRig)
 */
export function buildEyeAssembly(side, irisTex, species) {
  const eyeRoot = new THREE.Group();
  eyeRoot.name = side > 0 ? 'LeftEye' : 'RightEye';
  eyeRoot.position.set(
    side * EYE_WORLD_OFFSET[0] - HEAD_WORLD_POS[0],
    EYE_WORLD_OFFSET[1] - HEAD_WORLD_POS[1],
    EYE_WORLD_OFFSET[2] - HEAD_WORLD_POS[2] + 0.010
  );
  eyeRoot.rotation.y = side * 0.16;

  const eyeballPivot = new THREE.Group();
  eyeRoot.add(eyeballPivot);

  const eyeRadius = 0.0315;
  const ballGeom = new THREE.SphereGeometry(eyeRadius, 32, 24);
  // Front-facing planar UVs so radial iris sits dead center on +Z
  const bPos = ballGeom.getAttribute('position');
  const bUv = ballGeom.getAttribute('uv');
  for (let i = 0; i < bPos.count; i++) {
    const px = bPos.getX(i);
    const py = bPos.getY(i);
    const pz = bPos.getZ(i);
    if (pz >= -0.008) {
      bUv.setXY(i, 0.5 + (px / eyeRadius) * 0.49, 0.5 + (py / eyeRadius) * 0.49);
    } else {
      bUv.setXY(i, 0.02, 0.02);
    }
  }
  bUv.needsUpdate = true;

  const eyeballMat = new THREE.MeshPhysicalMaterial({
    map: irisTex,
    roughness: 0.04,
    metalness: 0.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.015,
    envMapIntensity: 1.45,
  });
  eyeballPivot.add(new THREE.Mesh(ballGeom, eyeballMat));

  const lidMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(species.eyelidColor),
    roughness: 0.88,
    metalness: 0.0,
  });

  // Wafer-thin recessed dark waterline tucked safely behind front hemisphere (NEVER pokes brow!)
  const waterlineGeom = new THREE.TorusGeometry(eyeRadius * 0.95, 0.0026, 10, 28);
  const waterlineMesh = new THREE.Mesh(waterlineGeom, lidMat);
  waterlineMesh.position.z = eyeRadius * 0.14;
  eyeRoot.add(waterlineMesh);

  // Twin crisp cornea catchlight sparkles pinned to eyeRoot so they always match overhead sky light!
  const glintMain = new THREE.Mesh(
    new THREE.SphereGeometry(1, 12, 10),
    new THREE.MeshBasicMaterial({ color: '#ffffff' })
  );
  glintMain.scale.set(0.0052, 0.0040, 0.0016);
  glintMain.position.set(0.0085, 0.0108, eyeRadius * 0.975);
  glintMain.rotation.z = -0.35;
  eyeRoot.add(glintMain);

  const glintSub = new THREE.Mesh(
    new THREE.SphereGeometry(1, 10, 8),
    new THREE.MeshBasicMaterial({ color: '#fff1d6' })
  );
  glintSub.scale.set(0.0024, 0.0024, 0.0012);
  glintSub.position.set(-0.008, -0.0088, eyeRadius * 0.975);
  eyeRoot.add(glintSub);

  // Smooth articulated upper & lower eyelids (hidden cleanly when fully open!)
  const upperLid = new THREE.Mesh(
    new THREE.SphereGeometry(eyeRadius * 1.055, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
    lidMat
  );
  upperLid.rotation.x = -1.25;
  upperLid.visible = false;
  eyeRoot.add(upperLid);

  const lowerLid = new THREE.Mesh(
    new THREE.SphereGeometry(eyeRadius * 1.05, 24, 10, 0, Math.PI * 2, Math.PI * 0.54, Math.PI * 0.46),
    lidMat
  );
  lowerLid.rotation.x = 0.95;
  lowerLid.visible = false;
  eyeRoot.add(lowerLid);

  return {
    root: eyeRoot,
    eyeballPivot,
    eyeballMat,
    upperLid,
    lowerLid,
    lidMat,
    glintMain,
    glintSub,
    openUpper: -1.25,
    closedUpper: 0.28,
    openLower: 0.95,
    closedLower: -0.18,
  };
}

/**
 * Ultra-fine translucent curved facial whiskers (mystacial vibrissae) anchored on muzzle pads.
 */
export function buildWhiskersGroup(species) {
  const group = new THREE.Group();
  group.name = 'Whiskers';
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(species.whiskerColor),
    roughness: 0.48,
    transparent: true,
    opacity: 0.42,
  });

  const cx = -HEAD_WORLD_POS[0];
  const cy = -HEAD_WORLD_POS[1];
  const cz = -HEAD_WORLD_POS[2];

  for (const side of [-1, 1]) {
    const specs = [
      [0.052, 0.668, 0.758, 0.082, -0.014, -0.016],
      [0.058, 0.658, 0.748, 0.098, -0.022, -0.026],
      [0.056, 0.648, 0.738, 0.086, -0.032, -0.028],
      [0.050, 0.674, 0.764, 0.064, -0.008, -0.010],
      [0.052, 0.654, 0.752, 0.072, -0.028, -0.018],
    ];
    for (const [x0, y0, z0, len, droop, sweep] of specs) {
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(side * x0 + cx, y0 + cy, z0 + cz),
        new THREE.Vector3(side * (x0 + len * 0.55) + cx, y0 + droop * 0.35 + cy, z0 + sweep * 0.4 + cz),
        new THREE.Vector3(side * (x0 + len) + cx, y0 + droop + cy, z0 + sweep + cz)
      );
      group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 8, 0.0009, 5, false), mat));
    }
  }

  return { group, mat };
}

/**
 * Thick curved tapered keratin claw emerging gently downward from inside a sculpted furry toe knuckle.
 */
function buildClawGeometry(length = 0.038, baseRadius = 0.0095) {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, -0.008),
    new THREE.Vector3(0, 0.002, length * 0.42),
    new THREE.Vector3(0, -0.016, length),
  ]);
  const geom = new THREE.TubeGeometry(curve, 8, baseRadius, 7, false);
  const pos = geom.getAttribute('position');
  const pt = new THREE.Vector3();
  const cPt = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const ringIdx = Math.floor(i / 8);
    const t = clamp(ringIdx / 8, 0, 1);
    curve.getPointAt(t, cPt);
    pt.fromBufferAttribute(pos, i);
    const scale = mix(1.0, 0.16, Math.pow(t, 0.85));
    pt.sub(cPt).multiplyScalar(scale).add(cPt);
    pos.setXYZ(i, pt.x, pt.y, pt.z);
  }
  geom.computeVertexNormals();
  return geom;
}

/**
 * Attaches realistic curved claws & flush pebbled paw pads directly onto a limb bone.
 */
export function buildPawDetails(side, isHind, boneWorldPos, padMat, clawMat) {
  const group = new THREE.Group();
  const specs = isHind ? HIND_TOE_SPECS : FRONT_TOE_SPECS;
  const pawCenterX = side * (isHind ? 0.192 : 0.172);
  const pawCenterZ = isHind ? -0.205 : 0.362;
  const soleY = isHind ? -0.044 : 0.004;

  const clawGeom = buildClawGeometry(isHind ? 0.032 : 0.039, isHind ? 0.008 : 0.0095);

  for (const t of specs) {
    const claw = new THREE.Mesh(clawGeom, clawMat);
    claw.position.set(
      pawCenterX + side * t.xOff - boneWorldPos[0],
      t.y - 0.004 - boneWorldPos[1],
      t.z - 0.008 - boneWorldPos[2]
    );
    claw.rotation.y = side * t.yaw * 0.45;
    claw.rotation.x = 0.24;
    claw.castShadow = true;
    group.add(claw);

    const tp = new THREE.Mesh(new THREE.SphereGeometry(0.017, 10, 8), padMat);
    tp.scale.set(0.95, 0.24, 1.15);
    tp.position.set(
      pawCenterX + side * t.xOff - boneWorldPos[0],
      soleY - boneWorldPos[1],
      t.z - 0.022 - boneWorldPos[2]
    );
    group.add(tp);
  }

  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.052, 16, 10), padMat);
  palm.scale.set(1.04, 0.15, isHind ? 1.18 : 0.78);
  palm.position.set(
    pawCenterX - boneWorldPos[0],
    soleY - boneWorldPos[1],
    pawCenterZ - (isHind ? 0.015 : 0.014) - boneWorldPos[2]
  );
  group.add(palm);

  return group;
}
