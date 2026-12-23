import * as THREE from 'three';

function createRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function periodicHash(ix, iy, period, seed) {
  const px = ((ix % period) + period) % period;
  const py = ((iy % period) + period) % period;
  let h = (px * 374761393 + py * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function periodicValueNoise(u, v, period, seed) {
  const x = u * period;
  const y = v * period;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);

  const n00 = periodicHash(ix, iy, period, seed);
  const n10 = periodicHash(ix + 1, iy, period, seed);
  const n01 = periodicHash(ix, iy + 1, period, seed);
  const n11 = periodicHash(ix + 1, iy + 1, period, seed);

  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

/**
 * Generates a seamless 512x512 RGBA DataTexture for volumetric shell fur:
 *  R: Individual hair strand height (fine overlapping Gaussian shafts + dense undercoat base)
 *  G: Organic tuft/clump mask (periodic Worley cellular clustering)
 *  B: Per-strand pigment variation
 *  A: Tip bend phase jitter
 */
export function createFurDataTexture(size = 512) {
  const data = new Uint8Array(size * size * 4);
  const rng = createRng(20261223);

  const clumpGrid = 14;
  const clumps = new Float32Array(clumpGrid * clumpGrid * 2);
  for (let gy = 0; gy < clumpGrid; gy++) {
    for (let gx = 0; gx < clumpGrid; gx++) {
      const idx = (gy * clumpGrid + gx) * 2;
      clumps[idx] = gx + 0.15 + rng() * 0.7;
      clumps[idx + 1] = gy + 0.15 + rng() * 0.7;
    }
  }

  const strandHeight = new Float32Array(size * size);
  const pigmentVar = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = y * size + x;
      const base =
        0.18 +
        0.09 * periodicValueNoise(u, v, 16, 11) +
        0.06 * periodicValueNoise(u, v, 32, 23);
      strandHeight[idx] = base;
      pigmentVar[idx] =
        0.44 +
        0.22 * periodicValueNoise(u, v, 24, 37) +
        0.18 * (rng() - 0.5);
    }
  }

  const strandCount = 30000;
  for (let i = 0; i < strandCount; i++) {
    const cx = rng() * size;
    const cy = rng() * size;
    const isGuardHair = rng() < 0.25;
    const radius = isGuardHair ? 1.15 + rng() * 0.85 : 1.35 + rng() * 1.15;
    const peak = isGuardHair ? 0.80 + rng() * 0.20 : 0.44 + rng() * 0.44;
    const tone = isGuardHair ? 0.56 + rng() * 0.44 : 0.18 + rng() * 0.60;

    const rCeil = Math.ceil(radius);
    const invR2 = 1 / (radius * radius);

    for (let dy = -rCeil; dy <= rCeil; dy++) {
      const py = ((Math.floor(cy) + dy) % size + size) % size;
      const distY = py - Math.floor(cy) - (cy - Math.floor(cy) - 0.5);
      for (let dx = -rCeil; dx <= rCeil; dx++) {
        const px = ((Math.floor(cx) + dx) % size + size) % size;
        const distX = px - Math.floor(cx) - (cx - Math.floor(cx) - 0.5);
        const d2 = (distX * distX + distY * distY) * invR2;
        if (d2 >= 1.0) continue;

        const falloff = Math.pow(1.0 - d2, isGuardHair ? 1.65 : 1.25);
        const h = peak * falloff;
        const pIdx = py * size + px;
        if (h > strandHeight[pIdx]) {
          strandHeight[pIdx] = h;
          pigmentVar[pIdx] = tone;
        }
      }
    }
  }

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const fyGrid = v * clumpGrid;
    const gy0 = Math.floor(fyGrid);

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const fxGrid = u * clumpGrid;
      const gx0 = Math.floor(fxGrid);

      let minDist = 9.0;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const ngx = ((gx0 + ox) % clumpGrid + clumpGrid) % clumpGrid;
          const ngy = ((gy0 + oy) % clumpGrid + clumpGrid) % clumpGrid;
          const ci = (ngy * clumpGrid + ngx) * 2;
          const dx = fxGrid - (gx0 + ox) - (clumps[ci] - ngx);
          const dy = fyGrid - (gy0 + oy) - (clumps[ci + 1] - ngy);
          const d = Math.hypot(dx, dy);
          if (d < minDist) minDist = d;
        }
      }

      const clumpNoise = periodicValueNoise(u, v, 28, 71);
      const clump = Math.max(0.0, Math.min(1.0, 1.08 - minDist * 0.68 + (clumpNoise - 0.5) * 0.24));
      const phase =
        0.5 * periodicValueNoise(u, v, 10, 97) +
        0.5 * periodicValueNoise(u, v, 22, 131);

      const o = (y * size + x) * 4;
      data[o] = Math.round(Math.max(0, Math.min(1, strandHeight[y * size + x])) * 255);
      data[o + 1] = Math.round(clump * 255);
      data[o + 2] = Math.round(Math.max(0, Math.min(1, pigmentVar[y * size + x])) * 255);
      data[o + 3] = Math.round(Math.max(0, Math.min(1, phase)) * 255);
    }
  }

  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.flipY = false;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Fine pebble-grain leather bump map for bear nose (rhinarium) & paw pads.
 */
export function createLeatherBumpTexture(size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = createRng(99173);

  ctx.fillStyle = '#404040';
  ctx.fillRect(0, 0, size, size);

  const drawPebble = (cx, cy, r, val) => {
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        const px = cx + ox * size;
        const py = cy + oy * size;
        if (px < -r * 2 || px > size + r * 2 || py < -r * 2 || py > size + r * 2) continue;
        const grad = ctx.createRadialGradient(px, py, r * 0.1, px, py, r);
        grad.addColorStop(0, `rgb(${val}, ${val}, ${val})`);
        grad.addColorStop(0.7, `rgb(${Math.round(val * 0.72)}, ${Math.round(val * 0.72)}, ${Math.round(val * 0.72)})`);
        grad.addColorStop(1, 'rgba(30, 30, 30, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };

  for (let i = 0; i < 1600; i++) {
    drawPebble(rng() * size, rng() * size, 3.0 + rng() * 3.8, 155 + Math.round(rng() * 90));
  }
  for (let i = 0; i < 900; i++) {
    drawPebble(rng() * size, rng() * size, 1.5 + rng() * 1.8, 120 + Math.round(rng() * 70));
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Deep warm soulful bear cub iris: rich dark espresso mahogany + soft inner chestnut glow
 * + large gentle velvety pupil (NO staring bright yellow owl ring or white sclera!).
 */
export function createBearIrisTexture(irisHex = '#4e2a11', size = 512) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size * 0.5;
  const cy = size * 0.5;
  const baseColor = new THREE.Color(irisHex);
  const darker = baseColor.clone().multiplyScalar(0.32);
  const warmer = baseColor.clone().lerp(new THREE.Color('#8f5425'), 0.32);
  const rng = createRng(441122);

  // Dark espresso-black sclera margin
  const scleraGrad = ctx.createRadialGradient(cx, cy, size * 0.20, cx, cy, size * 0.5);
  scleraGrad.addColorStop(0.0, '#140c08');
  scleraGrad.addColorStop(0.8, '#1e130c');
  scleraGrad.addColorStop(1.0, '#0d0805');
  ctx.fillStyle = scleraGrad;
  ctx.fillRect(0, 0, size, size);

  const irisR = size * 0.44;
  const pupilR = size * 0.215;

  // Clearly visible luminous warm chestnut-amber iris gradient
  const irisGrad = ctx.createRadialGradient(cx, cy, pupilR * 0.85, cx, cy, irisR);
  irisGrad.addColorStop(0.0, `#${warmer.clone().lerp(new THREE.Color('#d69244'), 0.42).getHexString()}`);
  irisGrad.addColorStop(0.42, `#${baseColor.getHexString()}`);
  irisGrad.addColorStop(0.86, `#${darker.getHexString()}`);
  irisGrad.addColorStop(1.0, '#120a06');
  ctx.fillStyle = irisGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, irisR, 0, Math.PI * 2);
  ctx.fill();

  // Subtle radial iris fibers
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, irisR * 0.96, 0, Math.PI * 2);
  ctx.clip();

  for (let i = 0; i < 200; i++) {
    const angle = (i / 200) * Math.PI * 2 + (rng() - 0.5) * 0.03;
    const inner = pupilR * (0.95 + rng() * 0.14);
    const outer = irisR * (0.76 + rng() * 0.22);
    const col = rng() > 0.45 ? warmer : darker;
    ctx.strokeStyle = `rgba(${Math.round(col.r * 255)}, ${Math.round(col.g * 255)}, ${Math.round(col.b * 255)}, ${(0.16 + rng() * 0.26).toFixed(3)})`;
    ctx.lineWidth = 0.9 + rng() * 1.9;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
    ctx.lineTo(cx + Math.cos(angle) * outer, cy + Math.sin(angle) * outer);
    ctx.stroke();
  }

  // Luminous golden caustic bounce along lower-inner iris
  const causticGrad = ctx.createRadialGradient(
    cx - irisR * 0.20,
    cy + irisR * 0.34,
    irisR * 0.06,
    cx - irisR * 0.12,
    cy + irisR * 0.30,
    irisR * 0.68
  );
  causticGrad.addColorStop(0, 'rgba(245, 185, 95, 0.65)');
  causticGrad.addColorStop(0.55, 'rgba(218, 145, 58, 0.28)');
  causticGrad.addColorStop(1, 'rgba(218, 145, 58, 0.0)');
  ctx.fillStyle = causticGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, irisR, 0, Math.PI * 2);
  ctx.fill();

  // Crisp centered velvety black pupil
  const pupilGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, pupilR);
  pupilGrad.addColorStop(0, '#020203');
  pupilGrad.addColorStop(0.86, '#050404');
  pupilGrad.addColorStop(1, 'rgba(6, 4, 3, 0.0)');
  ctx.fillStyle = pupilGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, pupilR * 1.03, 0, Math.PI * 2);
  ctx.fill();

  // Crisp dark limbal ring
  const limbal = ctx.createRadialGradient(cx, cy, irisR * 0.84, cx, cy, irisR);
  limbal.addColorStop(0, 'rgba(18, 10, 6, 0)');
  limbal.addColorStop(1, 'rgba(14, 8, 5, 0.88)');
  ctx.fillStyle = limbal;
  ctx.beginPath();
  ctx.arc(cx, cy, irisR, 0, Math.PI * 2);
  ctx.fill();

  // Gentler upper lid occlusion shadow so warm chestnut ring reads clearly
  const shadowGrad = ctx.createLinearGradient(0, cy - irisR, 0, cy + irisR * 0.08);
  shadowGrad.addColorStop(0, 'rgba(0, 0, 0, 0.42)');
  shadowGrad.addColorStop(0.45, 'rgba(0, 0, 0, 0.10)');
  shadowGrad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = shadowGrad;
  ctx.fillRect(0, 0, size, size);

  ctx.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Rich dark forest granite + lush deep olive/emerald moss patches (fixes pale pastel clay rock!).
 */
export function createMossyStoneTextures(size = 512) {
  const colorCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  colorCanvas.width = bumpCanvas.width = roughCanvas.width = size;
  colorCanvas.height = bumpCanvas.height = roughCanvas.height = size;

  const cCtx = colorCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');

  const cImg = cCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n1 = periodicValueNoise(u, v, 5, 17);
      const n2 = periodicValueNoise(u, v, 12, 43);
      const n3 = periodicValueNoise(u, v, 28, 89);
      const n4 = periodicValueNoise(u, v, 64, 151);

      const fbm = n1 * 0.44 + n2 * 0.28 + n3 * 0.18 + n4 * 0.10;
      const mossRaw = n1 * 0.56 + n2 * 0.28 + n3 * 0.16;
      const mossMask = Math.max(0, Math.min(1, (mossRaw - 0.44) * 3.6));

      // Rich damp woodland slate granite
      const sr = 62 + fbm * 42 + (n4 - 0.5) * 20;
      const sg = 61 + fbm * 39 + (n4 - 0.5) * 18;
      const sb = 56 + fbm * 34 + (n4 - 0.5) * 16;

      // Lush deep forest olive-moss
      const mr = 44 + n3 * 28 + (n4 - 0.5) * 14;
      const mg = 68 + n2 * 36 + n3 * 16;
      const mb = 32 + n3 * 16;

      const r = sr * (1 - mossMask) + mr * mossMask;
      const g = sg * (1 - mossMask) + mg * mossMask;
      const b = sb * (1 - mossMask) + mb * mossMask;

      const bump = Math.round(Math.max(0, Math.min(255, (fbm * 0.62 + n4 * 0.38) * 255 + mossMask * 38)));
      const rough = Math.round(Math.max(140, Math.min(252, 188 + (1 - fbm) * 36 + mossMask * 42)));

      const i = (y * size + x) * 4;
      cImg.data[i] = Math.max(0, Math.min(255, r));
      cImg.data[i + 1] = Math.max(0, Math.min(255, g));
      cImg.data[i + 2] = Math.max(0, Math.min(255, b));
      cImg.data[i + 3] = 255;

      bImg.data[i] = bImg.data[i + 1] = bImg.data[i + 2] = bump;
      bImg.data[i + 3] = 255;

      rImg.data[i] = rImg.data[i + 1] = rImg.data[i + 2] = rough;
      rImg.data[i + 3] = 255;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const makeTex = (canvas, isColor) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 8;
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    map: makeTex(colorCanvas, true),
    bumpMap: makeTex(bumpCanvas, false),
    roughnessMap: makeTex(roughCanvas, false),
  };
}
