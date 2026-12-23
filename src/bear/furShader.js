import * as THREE from 'three';

/**
 * Stacks `shellCount` extruded shell layers of `baseGeom` into one merged indexed BufferGeometry.
 * Copies skinIndex & skinWeight if present so the entire shell fur volume deforms smoothly on a SkinnedMesh!
 */
export function createFurShellGeometry(baseGeom, shellCount = 18) {
  const posAttr = baseGeom.getAttribute('position');
  const normAttr = baseGeom.getAttribute('normal');
  const lenAttr = baseGeom.getAttribute('aFurLength');
  const combAttr = baseGeom.getAttribute('aFurComb');
  const zoneAttr = baseGeom.getAttribute('aZoneMask');
  const aoAttr = baseGeom.getAttribute('aBaseAO');
  const skinIdxAttr = baseGeom.getAttribute('skinIndex');
  const skinWtAttr = baseGeom.getAttribute('skinWeight');
  const baseIndex = baseGeom.getIndex();

  const hasSkin = Boolean(skinIdxAttr && skinWtAttr);
  const vCount = posAttr.count;
  const totalVerts = vCount * shellCount;
  const idxPerShell = baseIndex ? baseIndex.count : vCount;
  const totalIndices = idxPerShell * shellCount;

  const positions = new Float32Array(totalVerts * 3);
  const restPositions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const furLengths = new Float32Array(totalVerts);
  const furCombs = new Float32Array(totalVerts * 3);
  const zoneMasks = new Float32Array(totalVerts * 4);
  const baseAOs = new Float32Array(totalVerts);
  const shellHs = new Float32Array(totalVerts);
  const skinIndices = hasSkin ? new Float32Array(totalVerts * 4) : null;
  const skinWeights = hasSkin ? new Float32Array(totalVerts * 4) : null;

  const IndexArray = totalVerts > 65535 ? Uint32Array : Uint16Array;
  const indices = new IndexArray(totalIndices);

  for (let s = 0; s < shellCount; s++) {
    const linearH = (s + 1) / shellCount;
    const h = Math.pow(linearH, 1.18);
    const vOffset = s * vCount;

    positions.set(posAttr.array, vOffset * 3);
    restPositions.set(posAttr.array, vOffset * 3);
    normals.set(normAttr.array, vOffset * 3);
    furLengths.set(lenAttr.array, vOffset);
    furCombs.set(combAttr.array, vOffset * 3);
    zoneMasks.set(zoneAttr.array, vOffset * 4);
    if (aoAttr) {
      baseAOs.set(aoAttr.array, vOffset);
    } else {
      baseAOs.fill(1.0, vOffset, vOffset + vCount);
    }
    if (hasSkin) {
      skinIndices.set(skinIdxAttr.array, vOffset * 4);
      skinWeights.set(skinWtAttr.array, vOffset * 4);
    }

    shellHs.fill(h, vOffset, vOffset + vCount);

    const iOffset = s * idxPerShell;
    if (baseIndex) {
      const src = baseIndex.array;
      for (let j = 0; j < idxPerShell; j++) {
        indices[iOffset + j] = src[j] + vOffset;
      }
    } else {
      for (let j = 0; j < idxPerShell; j++) {
        indices[iOffset + j] = j + vOffset;
      }
    }
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('aRestPos', new THREE.BufferAttribute(restPositions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('aFurLength', new THREE.BufferAttribute(furLengths, 1));
  merged.setAttribute('aFurComb', new THREE.BufferAttribute(furCombs, 3));
  merged.setAttribute('aZoneMask', new THREE.BufferAttribute(zoneMasks, 4));
  merged.setAttribute('aBaseAO', new THREE.BufferAttribute(baseAOs, 1));
  merged.setAttribute('aShellH', new THREE.BufferAttribute(shellHs, 1));
  if (hasSkin) {
    merged.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndices, 4));
    merged.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeights, 4));
  }
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  merged.computeBoundingSphere();
  if (merged.boundingSphere) merged.boundingSphere.radius += 0.18;
  return merged;
}

const FUR_VERTEX_SHADER = /* glsl */ `
  #include <skinning_pars_vertex>

  attribute vec3 aRestPos;
  attribute float aFurLength;
  attribute vec3 aFurComb;
  attribute vec4 aZoneMask;
  attribute float aBaseAO;
  attribute float aShellH;

  uniform float uTime;
  uniform float uFurLengthScale;
  uniform float uShakeStrength;
  uniform float uShakePhase;
  uniform vec3 uPetPoint;
  uniform vec3 uPetDir;
  uniform float uPetStrength;
  uniform float uIsUndercoat;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vWorldComb;
  varying vec3 vRestPos;
  varying vec3 vRestNormal;
  varying vec4 vZoneMask;
  varying float vShellH;
  varying float vFurLen;
  varying float vBaseAO;
  varying float vPetAmount;

  void main() {
    float h = uIsUndercoat > 0.5 ? 0.0 : aShellH;
    float furLen = aFurLength * uFurLengthScale;

    vec3 objectNormal = normalize(normal);
    vec3 transformed = position;
    vec3 transformedComb = aFurComb;

    #ifdef USE_SKINNING
      #include <skinbase_vertex>
      #include <skinnormal_vertex>
      #include <skinning_vertex>
      transformedComb = (skinMatrix * vec4(transformedComb, 0.0)).xyz;
    #endif

    vec3 n = normalize(objectNormal);
    vec3 combRaw = transformedComb - n * dot(transformedComb, n);
    float combLen = length(combRaw);
    vec3 comb = combLen > 1e-4 ? combRaw / combLen : vec3(0.0, -1.0, 0.0);

    // Subtle living breeze sway near hair tips
    float swayWave = sin(uTime * 1.4 + aRestPos.x * 5.2 + aRestPos.y * 3.6 + aRestPos.z * 4.4);
    float swayCross = cos(uTime * 1.1 + aRestPos.z * 5.8 - aRestPos.y * 2.7);
    vec3 breeze = vec3(swayWave * 0.0026, 0.0, swayCross * 0.0022) * h * h;

    // Wet-dog shake centrifugal whip
    vec3 shakeVec = cross(vec3(0.0, 1.0, 0.0), n) * sin(uShakePhase + aRestPos.z * 5.5 + aRestPos.y * 4.5) * uShakeStrength * 0.068 * h * h;

    vec3 displaced = transformed + n * (h * furLen) + comb * (h * h * furLen * 0.72) + breeze + shakeVec;

    vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
    mat3 normalMatWorld = mat3(modelMatrix);
    vec3 worldNormal = normalize(normalMatWorld * n);
    vec3 worldComb = normalize(normalMatWorld * comb);

    // Interactive world-space petting displacement
    float petMask = 0.0;
    if (uPetStrength > 0.001 && h > 0.01) {
      float d = distance(worldPos.xyz, uPetPoint);
      petMask = smoothstep(0.28, 0.02, d) * uPetStrength;
      vec3 petTangent = uPetDir - worldNormal * dot(uPetDir, worldNormal);
      float ptLen = length(petTangent);
      vec3 pDir = ptLen > 1e-4 ? petTangent / ptLen : worldComb;
      worldPos.xyz += (-worldNormal * furLen * 0.54 * h + pDir * 0.048 * h * h) * petMask;
      worldComb = normalize(mix(worldComb, pDir, petMask * 0.78));
    }

    vWorldPos = worldPos.xyz;
    vWorldNormal = worldNormal;
    vWorldComb = worldComb;
    // Undeformed bind-pose rest coordinates keep triplanar hair strands locked rigidly to skin!
    vRestPos = aRestPos;
    vRestNormal = normalize(normal);
    vZoneMask = aZoneMask;
    vShellH = h;
    vFurLen = furLen;
    vBaseAO = aBaseAO;
    vPetAmount = petMask;

    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const FUR_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uFurTex;
  uniform float uFurScale;
  uniform float uIsUndercoat;
  uniform float uTime;
  uniform float uDappleStrength;

  uniform vec3 uRootColor;
  uniform vec3 uMidColor;
  uniform vec3 uTipColor;
  uniform vec3 uMuzzleColor;
  uniform vec3 uAccentCoatColor;
  uniform vec3 uChestMarkColor;
  uniform float uChestMarkStrength;
  uniform vec3 uInnerEarColor;
  uniform float uFurSheenStrength;
  uniform vec3 uRimScatterTint;

  uniform vec3 uKeyLightDir;
  uniform vec3 uKeyLightColor;
  uniform float uKeyLightIntensity;
  uniform vec3 uFillLightDir;
  uniform vec3 uFillLightColor;
  uniform float uFillLightIntensity;
  uniform vec3 uRimLightDir;
  uniform vec3 uRimLightColor;
  uniform float uRimLightIntensity;
  uniform vec3 uHemiSkyColor;
  uniform vec3 uHemiGroundColor;
  uniform float uHemiIntensity;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vWorldComb;
  varying vec3 vRestPos;
  varying vec3 vRestNormal;
  varying vec4 vZoneMask;
  varying float vShellH;
  varying float vFurLen;
  varying float vBaseAO;
  varying float vPetAmount;

  vec4 sampleTriplanar(sampler2D tex, vec3 p, vec3 n, float scale) {
    vec3 w = pow(abs(n), vec3(4.0));
    w /= (w.x + w.y + w.z + 1e-5);
    return texture2D(tex, p.zy * scale) * w.x
         + texture2D(tex, p.xz * scale) * w.y
         + texture2D(tex, p.xy * scale) * w.z;
  }

  void main() {
    float h = vShellH;
    float freq = mix(uFurScale * 1.48, uFurScale, smoothstep(0.012, 0.048, vFurLen));
    vec3 curlOffset = sin(vRestPos * 10.5 + vRestNormal * 3.0) * 0.010 * h;
    vec4 tex = sampleTriplanar(uFurTex, vRestPos + curlOffset, vRestNormal, freq);

    float strand = tex.r;
    float clump = tex.g;
    float pigmentVar = tex.b;
    float phase = tex.a;

    if (uIsUndercoat < 0.5) {
      float tuft = mix(0.68, 1.12, clump);
      float maxH = mix(0.18, 1.04, strand) * tuft + (phase - 0.5) * 0.08;
      maxH = mix(1.05, maxH, smoothstep(0.02, 0.16, h));
      if (vFurLen < 0.0055 && h > 0.25) discard;
      if (h > maxH) discard;
    }

    // Natural multi-stop hair pigment gradient
    vec3 coatLow = mix(uRootColor, uMidColor, smoothstep(0.0, 0.50, h));
    vec3 coatGrad = mix(coatLow, uTipColor, smoothstep(0.36, 1.0, h));

    float varTone = (pigmentVar - 0.5) * 0.40;
    vec3 albedo = coatGrad * (1.0 + varTone);
    float frostedTip = smoothstep(0.62, 1.0, h) * smoothstep(0.70, 0.96, pigmentVar);
    albedo = mix(albedo, uTipColor * 1.18, frostedTip * 0.34);
    albedo *= mix(0.84, 1.08, clump);

    // Anatomical zone blending
    float muzzleMask = clamp(vZoneMask.x, 0.0, 1.0);
    float accentMask = clamp(vZoneMask.y, 0.0, 1.0);
    float chestEdge = smoothstep(0.18, 0.82, vZoneMask.z + (clump - 0.5) * 0.22 + (strand - 0.5) * 0.12);
    float chestMask = chestEdge * uChestMarkStrength;
    float innerEarMask = clamp(vZoneMask.w, 0.0, 1.0);

    vec3 muzzleShade = mix(uMuzzleColor * 0.64, uMuzzleColor * 1.08, smoothstep(0.0, 0.85, h));
    albedo = mix(albedo, muzzleShade, muzzleMask * 0.88);
    // Subtle dark-tipped paw/ear rim richness (zero raccoon eye smudges!)
    albedo = mix(albedo, mix(uAccentCoatColor * 0.88, uAccentCoatColor * 1.12, h), accentMask * 0.32);
    vec3 chestShade = mix(uChestMarkColor * 0.72, uChestMarkColor * 1.05, smoothstep(0.0, 0.85, h));
    albedo = mix(albedo, chestShade, chestMask);
    albedo = mix(albedo, mix(uInnerEarColor * 0.75, uInnerEarColor * 1.10, h), innerEarMask * 0.76);

    // Lighting vectors
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 T = normalize(vWorldComb);
    vec3 Lkey = normalize(uKeyLightDir);
    vec3 Lfill = normalize(uFillLightDir);
    vec3 Lrim = normalize(uRimLightDir);

    // Volumetric SDF crevice AO + shell self-occlusion
    float shellAO = mix(0.28, 1.0, pow(clamp(h, 0.0, 1.0), 0.72));
    float tuftAO = mix(0.76, 1.08, smoothstep(0.1, 0.9, clump));
    float ao = shellAO * tuftAO * clamp(vBaseAO, 0.28, 1.0);

    // Wrapped diffuse simulating soft multiple scattering inside thick fur
    float ndlKey = dot(N, Lkey);
    float wrapKey = clamp((ndlKey + 0.54) / 1.54, 0.0, 1.0);
    // Subtle animated canopy dappled sunlight drifting across cub in clearing mode
    float dappleField =
      sin(vWorldPos.x * 4.4 + uTime * 0.32 + sin(vWorldPos.z * 3.1 - uTime * 0.24)) * 0.5 + 0.5;
    float dappleMask = mix(1.0, 0.76 + 0.42 * smoothstep(0.28, 0.80, dappleField), uDappleStrength);
    float directKey = pow(wrapKey, 1.12) * uKeyLightIntensity * dappleMask;

    float ndlFill = dot(N, Lfill);
    float wrapFill = clamp((ndlFill + 0.55) / 1.55, 0.0, 1.0);
    float directFill = wrapFill * uFillLightIntensity * 0.72;

    float hemiMix = N.y * 0.5 + 0.5;
    vec3 hemi = mix(uHemiGroundColor, uHemiSkyColor, hemiMix) * uHemiIntensity;

    // Dual-lobe Marschner-inspired hair sheen:
    //  R lobe: crisp neutral cuticle specular highlight
    //  TRT lobe: shifted warm internal transmission glow tinted by tip coat color
    vec3 H = normalize(Lkey + V);
    vec3 shiftedTR = normalize(T + N * (0.20 - 0.14 * h));
    vec3 shiftedTTRT = normalize(T - N * 0.22);
    float thR = dot(shiftedTR, H);
    float thTRT = dot(shiftedTTRT, H);
    float sinR = sqrt(max(0.0, 1.0 - thR * thR));
    float sinTRT = sqrt(max(0.0, 1.0 - thTRT * thTRT));
    float visMask = smoothstep(0.12, 0.92, h) * clamp(ndlKey + 0.52, 0.0, 1.0) * dappleMask;
    float lobeR = pow(sinR, 28.0) * uFurSheenStrength * 0.95 * visMask;
    float lobeTRT = pow(sinTRT, 8.5) * uFurSheenStrength * 0.72 * visMask;
    float petHighlight = vPetAmount * 0.16 * sinR * smoothstep(0.15, 0.9, h);

    // Lush backlit HDR rim fuzz halo (slight > 1.0 radiance lets UnrealBloomPass paint golden lens fuzz!)
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.55);
    float backScatter = 0.30 + 0.70 * pow(max(dot(-Lrim, V), 0.0), 1.5);
    float rimMask = fresnel * smoothstep(0.14, 0.96, h) * backScatter;
    vec3 rimCol = mix(uRimLightColor, uRimScatterTint, 0.45) * uRimLightIntensity * rimMask * 1.15;

    vec3 keyColor = albedo * uKeyLightColor * directKey * 0.74;
    vec3 fillColor = albedo * uFillLightColor * directFill * 0.48;
    vec3 ambientColor = albedo * hemi * 0.70;
    vec3 sheenColor =
      (mix(albedo, uKeyLightColor, 0.72) * (lobeR + petHighlight) +
       mix(uTipColor, uKeyLightColor, 0.38) * lobeTRT) * uKeyLightIntensity * 0.50;

    vec3 finalColor = (keyColor + fillColor + ambientColor) * ao
                    + sheenColor * (0.45 + 0.55 * vBaseAO)
                    + rimCol * (0.38 + 0.62 * vBaseAO);
    finalColor *= (1.0 - vPetAmount * 0.06);

    // Pure linear HDR output — OutputPass performs ACES Filmic tone mapping & sRGB encode ONCE!
    gl_FragColor = vec4(finalColor, 1.0);
  }
`;

export function createFurUniformSet(furDataTex, species, lightingUniforms) {
  return {
    uFurTex: { value: furDataTex },
    uFurScale: { value: 16.0 },
    uTime: { value: 0 },
    uFurLengthScale: { value: species.furLengthScale },
    uShakeStrength: { value: 0 },
    uShakePhase: { value: 0 },
    uPetPoint: { value: new THREE.Vector3(0, -10, 0) },
    uPetDir: { value: new THREE.Vector3(1, 0, 0) },
    uPetStrength: { value: 0 },

    uRootColor: { value: new THREE.Color(species.rootColor) },
    uMidColor: { value: new THREE.Color(species.midColor) },
    uTipColor: { value: new THREE.Color(species.tipColor) },
    uMuzzleColor: { value: new THREE.Color(species.muzzleColor) },
    uAccentCoatColor: { value: new THREE.Color(species.accentCoatColor) },
    uChestMarkColor: { value: new THREE.Color(species.chestMarkColor) },
    uChestMarkStrength: { value: species.chestMarkStrength },
    uInnerEarColor: { value: new THREE.Color(species.innerEarColor) },
    uFurSheenStrength: { value: species.furSheenStrength },
    uRimScatterTint: { value: new THREE.Color(species.rimScatterTint) },

    uKeyLightDir: lightingUniforms.uKeyLightDir,
    uKeyLightColor: lightingUniforms.uKeyLightColor,
    uKeyLightIntensity: lightingUniforms.uKeyLightIntensity,
    uFillLightDir: lightingUniforms.uFillLightDir,
    uFillLightColor: lightingUniforms.uFillLightColor,
    uFillLightIntensity: lightingUniforms.uFillLightIntensity,
    uRimLightDir: lightingUniforms.uRimLightDir,
    uRimLightColor: lightingUniforms.uRimLightColor,
    uRimLightIntensity: lightingUniforms.uRimLightIntensity,
    uHemiSkyColor: lightingUniforms.uHemiSkyColor,
    uHemiGroundColor: lightingUniforms.uHemiGroundColor,
    uHemiIntensity: lightingUniforms.uHemiIntensity,
    uDappleStrength: lightingUniforms.uDappleStrength,
  };
}

export function createFurMaterials(furDataTex, species, lightingUniforms) {
  const shared = createFurUniformSet(furDataTex, species, lightingUniforms);

  const shellMat = new THREE.ShaderMaterial({
    uniforms: {
      ...shared,
      uIsUndercoat: { value: 0.0 },
    },
    vertexShader: FUR_VERTEX_SHADER,
    fragmentShader: FUR_FRAGMENT_SHADER,
    side: THREE.FrontSide,
    depthWrite: true,
    transparent: false,
  });

  const undercoatMat = new THREE.ShaderMaterial({
    uniforms: {
      ...shared,
      uIsUndercoat: { value: 1.0 },
    },
    vertexShader: FUR_VERTEX_SHADER,
    fragmentShader: FUR_FRAGMENT_SHADER,
    side: THREE.FrontSide,
    depthWrite: true,
    transparent: false,
  });

  return { shared, shellMat, undercoatMat };
}
