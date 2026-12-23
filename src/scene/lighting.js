import * as THREE from 'three';

export const LIGHTING_PRESETS = {
  clearing: {
    id: 'clearing',
    label: '晨林',
    themeAttr: 'clearing',
    bgTop: '#8faea9',
    bgMid: '#dfd9c5',
    bgBottom: '#aeb399',
    bgGlowStrength: 0.48,
    canopyColor: '#364f38',
    forestStrength: 1.0,
    rayStrength: 0.62,
    bokehColor: '#fff2be',
    bokehStrength: 0.68,
    dappleStrength: 0.24,
    bloomStrength: 0.16,
    keyPos: [3.2, 4.4, 3.8],
    keyColor: '#ffefd0',
    keyIntensity: 2.55,
    fillPos: [-3.4, 2.0, 2.6],
    fillColor: '#bdd2e8',
    fillIntensity: 0.94,
    rimPos: [-2.4, 2.8, -3.5],
    rimColor: '#ffda96',
    rimIntensity: 2.25,
    hemiSky: '#f0ece1',
    hemiGround: '#595c41',
    hemiIntensity: 1.08,
    exposure: 1.02,
    envIntensity: 0.78,
    fogColor: '#e2dccb',
    fogDensity: 0.036,
    moteColor: '#fff2cc',
    moteOpacity: 0.28,
    moteHdrGain: 1.15,
  },
  studio: {
    id: 'studio',
    label: '棚拍',
    themeAttr: 'studio',
    bgTop: '#ece8df',
    bgMid: '#f6f2ea',
    bgBottom: '#e2dcd0',
    bgGlowStrength: 0.08,
    canopyColor: '#e2dcd0',
    forestStrength: 0.0,
    rayStrength: 0.0,
    bokehColor: '#ffffff',
    bokehStrength: 0.0,
    dappleStrength: 0.0,
    bloomStrength: 0.09,
    keyPos: [3.8, 4.6, 3.4],
    keyColor: '#fffcf7',
    keyIntensity: 2.35,
    fillPos: [-4.0, 2.4, 2.8],
    fillColor: '#dde3ec',
    fillIntensity: 1.06,
    rimPos: [-2.2, 3.2, -3.2],
    rimColor: '#ffffff',
    rimIntensity: 1.68,
    hemiSky: '#f7f4ee',
    hemiGround: '#877f70',
    hemiIntensity: 1.14,
    exposure: 1.00,
    envIntensity: 0.86,
    fogColor: '#ede8de',
    fogDensity: 0.020,
    moteColor: '#ebe5d8',
    moteOpacity: 0.06,
    moteHdrGain: 1.0,
  },
  dusk: {
    id: 'dusk',
    label: '暮色',
    themeAttr: 'dusk',
    bgTop: '#111622',
    bgMid: '#282630',
    bgBottom: '#0e1015',
    bgGlowStrength: 0.44,
    canopyColor: '#192229',
    forestStrength: 0.94,
    rayStrength: 0.24,
    bokehColor: '#ffaa55',
    bokehStrength: 0.46,
    dappleStrength: 0.0,
    bloomStrength: 0.34,
    keyPos: [3.4, 2.3, 3.2],
    keyColor: '#ffad5e',
    keyIntensity: 2.82,
    fillPos: [-3.5, 2.6, 2.0],
    fillColor: '#5c7aa6',
    fillIntensity: 1.05,
    rimPos: [-2.6, 2.5, -3.4],
    rimColor: '#ff9642',
    rimIntensity: 2.65,
    hemiSky: '#4f5d78',
    hemiGround: '#2c2218',
    hemiIntensity: 0.92,
    exposure: 1.05,
    envIntensity: 0.58,
    fogColor: '#1c1e26',
    fogDensity: 0.044,
    moteColor: '#ffc866',
    moteOpacity: 0.56,
    moteHdrGain: 1.85,
  },
};

export const LIGHTING_ORDER = ['clearing', 'studio', 'dusk'];

export class LightingController {
  constructor(scene, renderer, cycloramaUniforms, initialId = 'clearing') {
    this.scene = scene;
    this.renderer = renderer;
    this.cycloramaUniforms = cycloramaUniforms;
    this.presetId = initialId;
    const p = LIGHTING_PRESETS[initialId];

    this.keyLight = new THREE.DirectionalLight(p.keyColor, p.keyIntensity);
    this.keyLight.position.set(...p.keyPos);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 1.0;
    this.keyLight.shadow.camera.far = 14.0;
    this.keyLight.shadow.camera.left = -2.2;
    this.keyLight.shadow.camera.right = 2.2;
    this.keyLight.shadow.camera.top = 2.4;
    this.keyLight.shadow.camera.bottom = -1.6;
    this.keyLight.shadow.bias = -0.00045;
    this.keyLight.shadow.normalBias = 0.022;
    this.keyLight.shadow.radius = 3.5;
    scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight(p.fillColor, p.fillIntensity);
    this.fillLight.position.set(...p.fillPos);
    scene.add(this.fillLight);

    this.rimLight = new THREE.DirectionalLight(p.rimColor, p.rimIntensity);
    this.rimLight.position.set(...p.rimPos);
    scene.add(this.rimLight);

    this.hemiLight = new THREE.HemisphereLight(p.hemiSky, p.hemiGround, p.hemiIntensity);
    scene.add(this.hemiLight);

    this.fog = new THREE.FogExp2(p.fogColor, p.fogDensity);
    scene.fog = this.fog;

    scene.environmentIntensity = p.envIntensity;
    renderer.toneMappingExposure = p.exposure;

    this.furUniforms = {
      uKeyLightDir: { value: this.keyLight.position.clone().normalize() },
      uKeyLightColor: { value: new THREE.Color(p.keyColor) },
      uKeyLightIntensity: { value: p.keyIntensity },
      uFillLightDir: { value: this.fillLight.position.clone().normalize() },
      uFillLightColor: { value: new THREE.Color(p.fillColor) },
      uFillLightIntensity: { value: p.fillIntensity },
      uRimLightDir: { value: this.rimLight.position.clone().normalize() },
      uRimLightColor: { value: new THREE.Color(p.rimColor) },
      uRimLightIntensity: { value: p.rimIntensity },
      uHemiSkyColor: { value: new THREE.Color(p.hemiSky) },
      uHemiGroundColor: { value: new THREE.Color(p.hemiGround) },
      uHemiIntensity: { value: p.hemiIntensity },
      uDappleStrength: { value: p.dappleStrength },
    };

    this.targetPreset = p;
    this._tKeyPos = new THREE.Vector3(...p.keyPos);
    this._tFillPos = new THREE.Vector3(...p.fillPos);
    this._tRimPos = new THREE.Vector3(...p.rimPos);
    this._c = new THREE.Color();
  }

  setPreset(id) {
    if (!LIGHTING_PRESETS[id]) return;
    this.presetId = id;
    const p = LIGHTING_PRESETS[id];
    this.targetPreset = p;
    this._tKeyPos.set(...p.keyPos);
    this._tFillPos.set(...p.fillPos);
    this._tRimPos.set(...p.rimPos);
    document.documentElement.dataset.theme = p.themeAttr;
  }

  update(dt, elapsed, dustMaterial, bloomPass) {
    const p = this.targetPreset;
    const k = 1 - Math.exp(-5.0 * dt);

    this.keyLight.position.lerp(this._tKeyPos, k);
    this.fillLight.position.lerp(this._tFillPos, k);
    this.rimLight.position.lerp(this._tRimPos, k);

    this.keyLight.color.lerp(this._c.set(p.keyColor), k);
    this.fillLight.color.lerp(this._c.set(p.fillColor), k);
    this.rimLight.color.lerp(this._c.set(p.rimColor), k);
    this.hemiLight.color.lerp(this._c.set(p.hemiSky), k);
    this.hemiLight.groundColor.lerp(this._c.set(p.hemiGround), k);

    this.keyLight.intensity = THREE.MathUtils.lerp(this.keyLight.intensity, p.keyIntensity, k);
    this.fillLight.intensity = THREE.MathUtils.lerp(this.fillLight.intensity, p.fillIntensity, k);
    this.rimLight.intensity = THREE.MathUtils.lerp(this.rimLight.intensity, p.rimIntensity, k);
    this.hemiLight.intensity = THREE.MathUtils.lerp(this.hemiLight.intensity, p.hemiIntensity, k);

    this.fog.color.lerp(this._c.set(p.fogColor), k);
    this.fog.density = THREE.MathUtils.lerp(this.fog.density, p.fogDensity, k);

    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(this.renderer.toneMappingExposure, p.exposure, k);
    this.scene.environmentIntensity = THREE.MathUtils.lerp(this.scene.environmentIntensity, p.envIntensity, k);

    // Sync dreamy forest cyclorama dome
    const cu = this.cycloramaUniforms;
    cu.uTime.value = elapsed;
    cu.uTopColor.value.lerp(this._c.set(p.bgTop), k);
    cu.uMidColor.value.lerp(this._c.set(p.bgMid), k);
    cu.uBottomColor.value.lerp(this._c.set(p.bgBottom), k);
    cu.uGlowColor.value.lerp(this._c.set(p.rimColor), k);
    cu.uGlowStrength.value = THREE.MathUtils.lerp(cu.uGlowStrength.value, p.bgGlowStrength, k);
    cu.uCanopyColor.value.lerp(this._c.set(p.canopyColor), k);
    cu.uForestStrength.value = THREE.MathUtils.lerp(cu.uForestStrength.value, p.forestStrength, k);
    cu.uRayStrength.value = THREE.MathUtils.lerp(cu.uRayStrength.value, p.rayStrength, k);
    cu.uBokehColor.value.lerp(this._c.set(p.bokehColor), k);
    cu.uBokehStrength.value = THREE.MathUtils.lerp(cu.uBokehStrength.value, p.bokehStrength, k);

    // Sync fur shader uniforms
    const fu = this.furUniforms;
    fu.uKeyLightDir.value.copy(this.keyLight.position).normalize();
    fu.uKeyLightColor.value.copy(this.keyLight.color);
    fu.uKeyLightIntensity.value = this.keyLight.intensity;
    fu.uFillLightDir.value.copy(this.fillLight.position).normalize();
    fu.uFillLightColor.value.copy(this.fillLight.color);
    fu.uFillLightIntensity.value = this.fillLight.intensity;
    fu.uRimLightDir.value.copy(this.rimLight.position).normalize();
    fu.uRimLightColor.value.copy(this.rimLight.color);
    fu.uRimLightIntensity.value = this.rimLight.intensity;
    fu.uHemiSkyColor.value.copy(this.hemiLight.color);
    fu.uHemiGroundColor.value.copy(this.hemiLight.groundColor);
    fu.uHemiIntensity.value = this.hemiLight.intensity;
    fu.uDappleStrength.value = THREE.MathUtils.lerp(fu.uDappleStrength.value, p.dappleStrength, k);

    if (dustMaterial) {
      dustMaterial.uniforms.uColor.value.lerp(this._c.set(p.moteColor), k);
      dustMaterial.uniforms.uBaseOpacity.value = THREE.MathUtils.lerp(
        dustMaterial.uniforms.uBaseOpacity.value,
        p.moteOpacity,
        k
      );
      dustMaterial.uniforms.uHdrGain.value = THREE.MathUtils.lerp(
        dustMaterial.uniforms.uHdrGain.value,
        p.moteHdrGain,
        k
      );
    }

    if (bloomPass) {
      bloomPass.strength = THREE.MathUtils.lerp(bloomPass.strength, p.bloomStrength, k);
    }
  }
}
