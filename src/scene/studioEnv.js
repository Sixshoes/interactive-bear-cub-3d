import * as THREE from 'three';

/**
 * Generates a procedural studio/skylight PMREM environment map with boosted HDR catchlight panels
 * so the bear's convex cornea domes show crisp, liquid twin catchlights!
 */
export function buildProceduralEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#272926');

  // Soft warm canopy skylight dome
  const skyPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(11, 11),
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff5e4').multiplyScalar(2.1) })
  );
  skyPanel.position.set(2.0, 8.0, 2.2);
  skyPanel.lookAt(0, 0, 0);
  envScene.add(skyPanel);

  // Primary bright upper-right sky softbox window (crisp hero eye catchlight!)
  const keyWindow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.6, 4.2),
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#fffaf0').multiplyScalar(4.8) })
  );
  keyWindow.position.set(5.4, 4.6, 5.2);
  keyWindow.lookAt(0, 0, 0);
  envScene.add(keyWindow);

  // Secondary smaller lower-left warm bounce card (twin lively cornea glint!)
  const fillBounce = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 2.2),
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe7c7').multiplyScalar(1.6) })
  );
  fillBounce.position.set(-5.2, 1.4, 4.4);
  fillBounce.lookAt(0, 0, 0);
  envScene.add(fillBounce);

  // Cool forest side ambient fill
  const coolCard = new THREE.Mesh(
    new THREE.PlaneGeometry(7, 5),
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#c2d6ec').multiplyScalar(1.25) })
  );
  coolCard.position.set(-6.2, 3.0, -0.5);
  coolCard.lookAt(0, 0, 0);
  envScene.add(coolCard);

  // Warm mossy ground bounce
  const groundBounce = new THREE.Mesh(
    new THREE.PlaneGeometry(16, 16),
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#4f523b').multiplyScalar(0.9) })
  );
  groundBounce.position.set(0, -4.5, 0);
  groundBounce.rotation.x = -Math.PI / 2;
  envScene.add(groundBounce);

  // Warm golden backlight rim strip
  const rimStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(7, 3.8),
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffdea6').multiplyScalar(2.8) })
  );
  rimStrip.position.set(-3.8, 4.2, -6.4);
  rimStrip.lookAt(0, 0, 0);
  envScene.add(rimStrip);

  const envRT = pmrem.fromScene(envScene, 0.032);
  pmrem.dispose();
  return envRT.texture;
}

/**
 * Dreamy 85mm f/1.4 atmospheric cyclorama dome (outputs pure LINEAR HDR radiance for EffectComposer + OutputPass).
 * - Clearing / Dusk: layered misty pine silhouettes + diagonal volumetric sunbeams + luminous aperture bokeh discs
 * - Studio: clean museum-grade warm archival paper sweep with soft radial gallery light falloff
 */
export function buildCycloramaDome(initialPreset) {
  const geom = new THREE.SphereGeometry(28, 40, 28);
  const uniforms = {
    uTime: { value: 0 },
    uTopColor: { value: new THREE.Color(initialPreset.bgTop) },
    uMidColor: { value: new THREE.Color(initialPreset.bgMid) },
    uBottomColor: { value: new THREE.Color(initialPreset.bgBottom) },
    uGlowColor: { value: new THREE.Color(initialPreset.rimColor) },
    uGlowStrength: { value: initialPreset.bgGlowStrength },
    uCanopyColor: { value: new THREE.Color(initialPreset.canopyColor) },
    uForestStrength: { value: initialPreset.forestStrength },
    uRayStrength: { value: initialPreset.rayStrength },
    uBokehColor: { value: new THREE.Color(initialPreset.bokehColor) },
    uBokehStrength: { value: initialPreset.bokehStrength },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uBottomColor;
      uniform vec3 uGlowColor;
      uniform float uGlowStrength;
      uniform vec3 uCanopyColor;
      uniform float uForestStrength;
      uniform float uRayStrength;
      uniform vec3 uBokehColor;
      uniform float uBokehStrength;
      varying vec3 vDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(234.34, 435.345));
        p += dot(p, p + 34.23);
        return fract(p.x * p.y);
      }

      float softBokeh(vec2 uv, vec2 center, float radius) {
        float d = length(uv - center);
        // Subtle bright rim like a real 85mm f/1.4 camera lens bokeh disc!
        float disc = smoothstep(radius, radius * 0.62, d);
        float ring = smoothstep(radius * 0.98, radius * 0.78, d) * smoothstep(radius * 0.45, radius * 0.72, d) * 0.35;
        return clamp(disc * 0.72 + ring, 0.0, 1.0);
      }

      void main() {
        vec3 d = normalize(vDir);
        float y = d.y;
        float az = atan(d.x, d.z); // -PI..PI

        // 1. Base atmospheric sky-to-ground gradient
        vec3 col = y > 0.0
          ? mix(uMidColor, uTopColor, smoothstep(0.0, 0.62, y))
          : mix(uMidColor, uBottomColor, smoothstep(0.0, -0.52, y));

        // 2. Soft sunlit gallery/forest halo behind bear
        vec3 sunDir = normalize(vec3(-0.46, 0.34, -0.82));
        float halo = pow(max(0.0, dot(d, sunDir)), 4.6);
        col += uGlowColor * halo * uGlowStrength;

        // 3. Soft radial studio sweep glow when forest is off (museum archival paper feel)
        float studioMask = 1.0 - smoothstep(0.0, 0.5, uForestStrength);
        if (studioMask > 0.01) {
          float centerGlow = exp(-pow(length(vec2(d.x * 1.1, d.y - 0.14)), 2.0) * 1.8);
          col = mix(col, col * (0.94 + 0.12 * centerGlow), studioMask);
        }

        // 4. Misty layered pine/canopy silhouettes dissolved into horizon fog
        if (uForestStrength > 0.005) {
          // Far softly blurred tree line
          float farProfile = 0.16
            + sin(az * 7.0 + 0.4) * 0.055
            + sin(az * 15.0 + 2.1) * 0.032
            + cos(az * 27.0 - 0.8) * 0.018;
          float farMask = smoothstep(farProfile + 0.08, farProfile - 0.05, y)
                        * smoothstep(-0.22, -0.02, y);
          col = mix(col, mix(uMidColor, uCanopyColor, 0.48), farMask * 0.72 * uForestStrength);

          // Mid-ground soft conifer crowns & distant vertical trunk ghosts
          float midProfile = 0.09
            + pow(abs(sin(az * 10.5 + 1.2)), 1.6) * 0.12
            + sin(az * 23.0 - 1.4) * 0.025;
          float midMask = smoothstep(midProfile + 0.055, midProfile - 0.035, y)
                        * smoothstep(-0.24, -0.04, y);
          // Vertical soft trunk hints
          float trunks = smoothstep(0.92, 0.99, abs(sin(az * 9.0 + 0.6))) * smoothstep(0.32, 0.02, y) * smoothstep(-0.20, -0.02, y);
          col = mix(col, mix(uMidColor, uCanopyColor, 0.74), max(midMask * 0.64, trunks * 0.32) * uForestStrength);

          // Misty horizon veil blending base of trees cleanly into ground bounce
          float mist = exp(-pow((y + 0.02) / 0.13, 2.0));
          col = mix(col, mix(uMidColor, uGlowColor, 0.22), mist * 0.34 * uForestStrength);
        }

        // 5. Diagonal volumetric golden sunbeams / god-rays slanting from upper-left rear
        if (uRayStrength > 0.005) {
          float slant = az * 1.4 + y * 2.25;
          float rayEnv = smoothstep(-0.10, 0.28, y) * smoothstep(0.85, 0.18, y);
          float backBias = smoothstep(0.2, -0.85, d.z);
          float r1 = pow(max(0.0, sin(slant * 2.1 + 0.5 + sin(uTime * 0.18) * 0.08)), 6.0);
          float r2 = pow(max(0.0, sin(slant * 3.4 - 1.2 - cos(uTime * 0.14) * 0.06)), 8.0);
          float r3 = pow(max(0.0, cos(slant * 1.6 + 2.3)), 5.0);
          float beams = (r1 * 0.55 + r2 * 0.35 + r3 * 0.30) * rayEnv * (0.35 + 0.65 * backBias);
          col += uGlowColor * beams * uRayStrength;
        }

        // 6. Dreamy 85mm f/1.4 circular aperture bokeh orbs drifting gently behind cub
        if (uBokehStrength > 0.005) {
          vec2 uv = vec2(az * 0.45, y);
          float bokehSum = 0.0;
          for (int i = 0; i < 14; i++) {
            float fi = float(i);
            float sx = (hash21(vec2(fi, 3.7)) - 0.5) * 2.4;
            float sy = 0.01 + hash21(vec2(fi, 9.2)) * 0.42;
            float sr = 0.022 + hash21(vec2(fi, 14.1)) * 0.046;
            vec2 drift = vec2(
              sin(uTime * (0.14 + hash21(vec2(fi, 1.3)) * 0.14) + fi) * 0.032,
              cos(uTime * (0.12 + hash21(vec2(fi, 5.1)) * 0.12) + fi * 1.7) * 0.018
            );
            float fade = 0.42 + 0.58 * hash21(vec2(fi, 21.4));
            bokehSum += softBokeh(uv, vec2(sx, sy) + drift, sr) * fade;
          }
          // Subtle HDR luminance (> 1.0) lets UnrealBloomPass create creamy circular lens halation!
          col += uBokehColor * min(bokehSum, 1.45) * uBokehStrength;
        }

        // Pure linear HDR output — OutputPass performs ACES Filmic tone mapping & sRGB encode ONCE!
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const dome = new THREE.Mesh(geom, mat);
  dome.name = 'CycloramaDome';
  dome.renderOrder = -10;
  return { dome, uniforms };
}
