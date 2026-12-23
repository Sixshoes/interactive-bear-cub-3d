import * as THREE from 'three';

/**
 * Interactive glossy wild blackberry toss system with parabolic flight arc & catch particles.
 */
export class BerrySystem {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);

    // Clustered wild blackberry drupelets
    const drupeMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#281129'),
      roughness: 0.16,
      metalness: 0.02,
      clearcoat: 0.92,
      clearcoatRoughness: 0.10,
      envMapIntensity: 1.8,
    });
    const drupeGeom = new THREE.SphereGeometry(0.022, 10, 8);
    const offsets = [
      [0, 0.028, 0], [0.021, 0.015, 0.012], [-0.021, 0.015, 0.012],
      [0.021, 0.015, -0.012], [-0.021, 0.015, -0.012], [0, 0.016, 0.023],
      [0, 0.016, -0.023], [0.024, -0.008, 0], [-0.024, -0.008, 0],
      [0.013, -0.008, 0.021], [-0.013, -0.008, 0.021], [0.013, -0.008, -0.021],
      [-0.013, -0.008, -0.021], [0, -0.022, 0],
    ];
    for (const [x, y, z] of offsets) {
      const m = new THREE.Mesh(drupeGeom, drupeMat);
      m.position.set(x, y, z);
      m.castShadow = true;
      this.group.add(m);
    }

    // Small muted green calyx leaves at berry crown
    const leafMat = new THREE.MeshStandardMaterial({ color: '#456936', roughness: 0.72, side: THREE.DoubleSide });
    const leafGeom = new THREE.ConeGeometry(0.013, 0.042, 4);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const leaf = new THREE.Mesh(leafGeom, leafMat);
      leaf.position.set(Math.cos(a) * 0.018, 0.044, Math.sin(a) * 0.018);
      leaf.rotation.set(0.85, -a, 0);
      this.group.add(leaf);
    }

    // Tiny catch crumb particles
    this.crumbs = [];
    const crumbGeom = new THREE.SphereGeometry(0.009, 6, 6);
    const crumbMat = new THREE.MeshBasicMaterial({ color: '#5c2649', transparent: true, opacity: 0.9 });
    for (let i = 0; i < 10; i++) {
      const cm = new THREE.Mesh(crumbGeom, crumbMat.clone());
      cm.visible = false;
      scene.add(cm);
      this.crumbs.push({ mesh: cm, vel: new THREE.Vector3(), life: 0 });
    }

    this.active = false;
    this.t = 0;
    this.duration = 0.88;
    this.startPos = new THREE.Vector3();
    this.targetMouthFn = null;
    this.onCatch = null;
    this._endPos = new THREE.Vector3();
    this.worldPos = new THREE.Vector3();
  }

  toss(fromPos, targetMouthFn, onCatch) {
    this.active = true;
    this.t = 0;
    this.startPos.copy(fromPos);
    this.targetMouthFn = targetMouthFn;
    this.onCatch = onCatch;
    this.group.visible = true;
    this.group.position.copy(fromPos);
  }

  getActivePosition() {
    return this.active ? this.worldPos : null;
  }

  _spawnCrumbs(origin) {
    for (const c of this.crumbs) {
      c.mesh.visible = true;
      c.mesh.position.copy(origin);
      c.mesh.material.opacity = 0.9;
      c.vel.set(
        (Math.random() - 0.5) * 0.85,
        0.25 + Math.random() * 0.55,
        (Math.random() - 0.5) * 0.85
      );
      c.life = 0.55 + Math.random() * 0.25;
    }
  }

  update(dt) {
    if (this.active) {
      this.t += dt / this.duration;
      const p = Math.min(1.0, this.t);
      this.targetMouthFn(this._endPos);

      this.worldPos.lerpVectors(this.startPos, this._endPos, p);
      // Graceful parabolic toss arc
      this.worldPos.y += Math.sin(p * Math.PI) * 0.62;
      this.group.position.copy(this.worldPos);
      this.group.rotation.x += dt * 7.5;
      this.group.rotation.z += dt * 4.2;

      if (p >= 1.0) {
        this.active = false;
        this.group.visible = false;
        this._spawnCrumbs(this._endPos);
        if (this.onCatch) this.onCatch();
      }
    }

    for (const c of this.crumbs) {
      if (c.life <= 0) continue;
      c.life -= dt;
      c.vel.y -= 2.8 * dt;
      c.mesh.position.addScaledVector(c.vel, dt);
      c.mesh.material.opacity = Math.max(0, c.life * 1.4);
      if (c.life <= 0) c.mesh.visible = false;
    }
  }
}
