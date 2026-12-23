import * as THREE from 'three';

function createButterflyWingTexture(size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  // Paint delicate right-side forewing & hindwing silhouette with root at x = 0, y = 128
  ctx.save();
  ctx.beginPath();
  // Forewing graceful sweep
  ctx.moveTo(8, 126);
  ctx.bezierCurveTo(32, 34, 152, 8, 224, 48);
  ctx.bezierCurveTo(246, 62, 232, 114, 168, 128);
  // Hindwing rounded scallop
  ctx.bezierCurveTo(204, 146, 188, 220, 122, 232);
  ctx.bezierCurveTo(68, 240, 26, 198, 8, 134);
  ctx.closePath();

  // Warm honey-amber gradient fill
  const grad = ctx.createLinearGradient(12, 128, 225, 64);
  grad.addColorStop(0.0, '#6e3d18');
  grad.addColorStop(0.24, '#e6a03b');
  grad.addColorStop(0.62, '#f5c763');
  grad.addColorStop(0.88, '#3b2415');
  grad.addColorStop(1.0, '#22140c');
  ctx.fillStyle = grad;
  ctx.fill();

  // Clip inside wing for veins & ivory marginal spots
  ctx.clip();

  // Subtle dark espresso outer border band
  ctx.strokeStyle = '#24160e';
  ctx.lineWidth = 28;
  ctx.stroke();

  // Delicate dark wing veins
  ctx.strokeStyle = 'rgba(42, 24, 12, 0.72)';
  ctx.lineWidth = 3.2;
  const veins = [
    [10, 122, 215, 58],
    [10, 124, 210, 88],
    [10, 126, 185, 114],
    [10, 132, 178, 164],
    [10, 134, 146, 206],
    [10, 134, 96, 224],
  ];
  for (const [x0, y0, x1, y1] of veins) {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo((x0 + x1) * 0.5, (y0 + y1) * 0.5 - 8, x1, y1);
    ctx.stroke();
  }

  // Tiny warm-ivory marginal dots
  ctx.fillStyle = 'rgba(255, 246, 224, 0.88)';
  const spots = [
    [216, 62, 5.5], [220, 84, 5], [204, 102, 4.5],
    [176, 162, 4.8], [160, 188, 5.2], [134, 212, 4.5], [102, 222, 4],
  ];
  for (const [sx, sy, sr] of spots) {
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Interactive fluttering golden-amber woodland butterfly (~9.5cm wingspan).
 * Gently orbits near the front-right of the bear cub so its soulful eyes track it naturally when idle!
 */
export class WoodlandButterfly {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.name = 'WoodlandButterfly';
    scene.add(this.group);

    const wingTex = createButterflyWingTexture(256);
    this.wingMat = new THREE.MeshStandardMaterial({
      map: wingTex,
      transparent: true,
      alphaTest: 0.14,
      side: THREE.DoubleSide,
      roughness: 0.52,
      metalness: 0.02,
      emissive: new THREE.Color('#d9902b'),
      emissiveIntensity: 0.18,
    });

    // Tiny slender thorax body
    const bodyMat = new THREE.MeshStandardMaterial({ color: '#241812', roughness: 0.82 });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.0038, 0.024, 4, 6), bodyMat);
    body.rotation.x = Math.PI / 2;
    this.group.add(body);

    const wingGeom = new THREE.PlaneGeometry(0.048, 0.052, 2, 2);
    // Pin inner hinge edge at x = 0
    wingGeom.translate(0.024, 0, 0);

    this.rightWing = new THREE.Mesh(wingGeom, this.wingMat);
    this.rightWing.rotation.x = -Math.PI / 2;
    this.rightWing.position.set(0.002, 0.002, 0);
    this.group.add(this.rightWing);

    const leftWingGeom = wingGeom.clone();
    leftWingGeom.scale(-1, 1, 1);
    this.leftWing = new THREE.Mesh(leftWingGeom, this.wingMat);
    this.leftWing.rotation.x = -Math.PI / 2;
    this.leftWing.position.set(-0.002, 0.002, 0);
    this.group.add(this.leftWing);

    this.worldPos = new THREE.Vector3(0.45, 0.84, 0.78);
    this._prevPos = this.worldPos.clone();
    this._targetEmissive = 0.18;
    this.group.position.copy(this.worldPos);
  }

  getWorldPosition(out) {
    return out.copy(this.worldPos);
  }

  update(dt, elapsed, lightingId) {
    // Softly hide or fade low in museum studio mode so archival plate stays pristine
    const targetScale = lightingId === 'studio' ? 0.0 : 1.0;
    const nextScale = THREE.MathUtils.lerp(this.group.scale.x, targetScale, 1 - Math.exp(-5.0 * dt));
    this.group.scale.setScalar(nextScale);
    this.group.visible = nextScale > 0.04;

    // Gentle figure-8 Lissajous wander hovering charmingly to the right/above the cub's cheek (never clips nose!)
    const t = elapsed * 0.52;
    const tx = 0.50 + Math.sin(t * 1.1) * 0.22 + Math.cos(t * 0.55) * 0.07;
    const ty = 0.90 + Math.sin(t * 2.0) * 0.11 + Math.cos(t * 0.85) * 0.04;
    const tz = 0.88 + Math.cos(t * 0.8) * 0.14;

    this._prevPos.copy(this.worldPos);
    this.worldPos.set(tx, ty, tz);
    this.group.position.copy(this.worldPos);

    // Orient gracefully along flight heading with natural pitch bob
    const vx = this.worldPos.x - this._prevPos.x;
    const vz = this.worldPos.z - this._prevPos.z;
    if (vx * vx + vz * vz > 1e-8) {
      const targetYaw = Math.atan2(vx, vz);
      this.group.rotation.y = THREE.MathUtils.lerp(this.group.rotation.y, targetYaw, 0.12);
    }
    this.group.rotation.x = 0.18 + Math.sin(elapsed * 2.4) * 0.12;

    // Organic flutter cadence (rapid flapping bursts interspersed with gentle gliding!)
    const glide = Math.sin(elapsed * 1.45) > 0.62 ? 0.18 : 1.0;
    const flap = Math.sin(elapsed * 21.0) * 0.92 * glide + (1 - glide) * 0.45;
    this.rightWing.rotation.y = flap;
    this.leftWing.rotation.y = -flap;

    // Enchanted HDR golden twilight shimmer in dusk mode
    this._targetEmissive = lightingId === 'dusk' ? 1.45 : lightingId === 'clearing' ? 0.24 : 0.08;
    this.wingMat.emissiveIntensity = THREE.MathUtils.lerp(
      this.wingMat.emissiveIntensity,
      this._targetEmissive,
      1 - Math.exp(-4.0 * dt)
    );
  }
}
