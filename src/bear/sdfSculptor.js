import * as THREE from 'three';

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

function hash3(ix, iy, iz) {
  let n = (ix * 374761393 + iy * 668265263 + iz * 2147483647) | 0;
  n = ((n ^ (n >>> 13)) * 1274126177) | 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function noise3D(x, y, z) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);

  const n000 = hash3(ix, iy, iz);
  const n100 = hash3(ix + 1, iy, iz);
  const n010 = hash3(ix, iy + 1, iz);
  const n110 = hash3(ix + 1, iy + 1, iz);
  const n001 = hash3(ix, iy, iz + 1);
  const n101 = hash3(ix + 1, iy, iz + 1);
  const n011 = hash3(ix, iy + 1, iz + 1);
  const n111 = hash3(ix + 1, iy + 1, iz + 1);

  return mix(
    mix(mix(n000, n100, ux), mix(n010, n110, ux), uy),
    mix(mix(n001, n101, ux), mix(n011, n111, ux), uy),
    uz
  );
}

export function fbm3D(x, y, z, octaves = 3) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise3D(x * freq, y * freq, z * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return sum / norm;
}

// Single source of truth for the 13-bone quadruped bear cub skeleton
export const BEAR_BONES = [
  { name: 'pelvis', parent: -1, pos: [0, 0.42, -0.24] },
  { name: 'spine', parent: 0, pos: [0, 0.06, 0.24] },
  { name: 'neck', parent: 1, pos: [0, 0.08, 0.27] },
  { name: 'head', parent: 2, pos: [0, 0.16, 0.20] },
  { name: 'leftEar', parent: 3, pos: [0.155, 0.155, 0.005] },
  { name: 'rightEar', parent: 3, pos: [-0.155, 0.155, 0.005] },
  { name: 'leftShoulder', parent: 1, pos: [0.168, 0.02, 0.25] },
  { name: 'leftForearm', parent: 6, pos: [0.014, -0.23, -0.03] },
  { name: 'rightShoulder', parent: 1, pos: [-0.168, 0.02, 0.25] },
  { name: 'rightForearm', parent: 8, pos: [-0.014, -0.23, -0.03] },
  { name: 'leftHind', parent: 0, pos: [0.175, -0.02, -0.03] },
  { name: 'rightHind', parent: 0, pos: [-0.175, -0.02, -0.03] },
  { name: 'tail', parent: 0, pos: [0, 0.01, -0.23] },
];

// Anchor specs shared with anatomy.js for exact eye/nose/jaw/claw alignment
export const HEAD_WORLD_POS = [0, 0.72, 0.47];
export const EYE_WORLD_OFFSET = [0.086, 0.752, 0.656]; // symmetric ±x
export const EAR_HOLLOW_OFFSET = [0.164, 0.902, 0.506]; // symmetric ±x
export const NOSE_WORLD_POS = [0, 0.684, 0.798];
export const JAW_WORLD_PIVOT = [0, 0.648, 0.635];

// Precomputed toe knuckle specs shared with anatomy.js claws
export const FRONT_TOE_SPECS = [-0.064, -0.034, 0.0, 0.034, 0.064].map((ox, i) => {
  const arch = 1 - Math.abs(i - 2) * 0.28;
  return { xOff: ox, y: 0.028, z: 0.448 + arch * 0.024, yaw: ox * 3.8 };
});
export const HIND_TOE_SPECS = [-0.064, -0.034, 0.0, 0.034, 0.064].map((ox, i) => {
  const arch = 1 - Math.abs(i - 2) * 0.28;
  return { xOff: ox, y: -0.022, z: -0.095 + arch * 0.024, yaw: ox * 3.4 };
});

// ---- SDF Primitives ----
function sdSphere(px, py, pz, cx, cy, cz, r) {
  return Math.hypot(px - cx, py - cy, pz - cz) - r;
}

function sdEllipsoid(px, py, pz, cx, cy, cz, rx, ry, rz) {
  const x = px - cx;
  const y = py - cy;
  const z = pz - cz;
  const k0 = Math.hypot(x / rx, y / ry, z / rz);
  if (k0 < 1e-6) return -Math.min(rx, ry, rz);
  const k1 = Math.hypot(x / (rx * rx), y / (ry * ry), z / (rz * rz));
  return (k0 * (k0 - 1.0)) / k1;
}

function sdCapsule(px, py, pz, ax, ay, az, bx, by, bz, r) {
  const pax = px - ax;
  const pay = py - ay;
  const paz = pz - az;
  const bax = bx - ax;
  const bay = by - ay;
  const baz = bz - az;
  const h = clamp((pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz), 0, 1);
  return Math.hypot(pax - bax * h, pay - bay * h, paz - baz * h) - r;
}

function sdRoundCone(px, py, pz, ax, ay, az, bx, by, bz, r1, r2) {
  const bax = bx - ax;
  const bay = by - ay;
  const baz = bz - az;
  const l2 = bax * bax + bay * bay + baz * baz;
  const rr = r1 - r2;
  const a2 = l2 - rr * rr;
  const il2 = 1.0 / l2;

  const pax = px - ax;
  const pay = py - ay;
  const paz = pz - az;
  const y = pax * bax + pay * bay + paz * baz;
  const z = y - l2;
  const x2 = (pax * l2 - bax * y) ** 2 + (pay * l2 - bay * y) ** 2 + (paz * l2 - baz * y) ** 2;
  const y2 = y * y * l2;
  const z2 = z * z * l2;

  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
  if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
  return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}

function smin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0.0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

function smax(a, b, k) {
  return -smin(-a, -b, k);
}

/**
 * Exact continuous 3D Signed Distance Field of an adorable, realistic 6-month-old bear cub
 * in a sturdy alert quadruped stance (+Y up, +Z forward, bilateral symmetry across X = 0).
 */
export function evaluateBearSDF(x, y, z) {
  const ax = Math.abs(x); // exploit bilateral symmetry cleanly!

  // 1. Plump sturdy bear trunk & spine
  let d = sdRoundCone(x, y, z, 0, 0.43, -0.30, 0, 0.50, 0.24, 0.24, 0.232);
  // Soft rounded cub belly sag
  d = smin(d, sdEllipsoid(x, y, z, 0, 0.375, -0.02, 0.258, 0.215, 0.295), 0.13);
  // Broad muscular shoulder hump & wide chest
  d = smin(d, sdEllipsoid(x, y, z, 0, 0.545, 0.22, 0.245, 0.232, 0.225), 0.125);
  // Subtle dorsal shoulder hump signature of Ursus cubs
  d = smin(d, sdEllipsoid(x, y, z, 0, 0.625, 0.18, 0.165, 0.105, 0.145), 0.10);
  // Rounded rump / haunches
  d = smin(d, sdEllipsoid(x, y, z, 0, 0.43, -0.30, 0.258, 0.235, 0.245), 0.13);
  // Cute fluffy rounded tail nub (slightly prouder for charming side profile)
  d = smin(d, sdSphere(x, y, z, 0, 0.44, -0.548, 0.072), 0.036);

  // 2. Thick continuous neck ruff (eliminates floating helmet crease completely!)
  d = smin(d, sdRoundCone(x, y, z, 0, 0.535, 0.24, 0, 0.685, 0.445, 0.205, 0.175), 0.11);
  // Gentle chest/throat transition underneath chin
  d = smin(d, sdEllipsoid(x, y, z, 0, 0.585, 0.385, 0.145, 0.112, 0.125), 0.085);

  // 3. Adorable plush round bear cub head
  d = smin(d, sdEllipsoid(x, y, z, 0, 0.745, 0.495, 0.212, 0.194, 0.202), 0.082);
  // Soft full cheek jowls (round, NOT flat flaring triangles!)
  d = smin(d, sdEllipsoid(ax, y, z, 0.108, 0.688, 0.522, 0.118, 0.106, 0.118), 0.080);
  // Soft rounded cub forehead & gentle brow bridge
  d = smin(d, sdEllipsoid(x, y, z, 0, 0.808, 0.578, 0.138, 0.092, 0.098), 0.072);

  // 4. Short, broad, soft, blunt bear cub muzzle (fixes pointy anteater snout!)
  d = smin(d, sdRoundCone(x, y, z, 0, 0.722, 0.582, 0, 0.688, 0.725, 0.092, 0.074), 0.064);
  d = smin(d, sdEllipsoid(x, y, z, 0, 0.682, 0.735, 0.088, 0.062, 0.068), 0.052);
  // Soft plump upper-lip whisker cushions (muzzle pads)
  d = smin(d, sdEllipsoid(ax, y, z, 0.036, 0.665, 0.750, 0.044, 0.035, 0.042), 0.030);
  // Gentle chin beneath muzzle so closed profile is 100% smooth & adorable with zero corner holes
  d = smin(d, sdEllipsoid(x, y, z, 0, 0.630, 0.695, 0.068, 0.034, 0.068), 0.036);

  // 5. Seamless rounded cupped cub ears perched slightly high & wide
  // Rotate ear coordinates slightly outward & forward for natural expressive framing
  const ex = ax - 0.165;
  const ey = y - 0.905;
  const ez = z - 0.478;
  const cosR = Math.cos(0.42);
  const sinR = Math.sin(0.42);
  const erx = ex * cosR - ey * sinR;
  const ery = ex * sinR + ey * cosR;
  const earSolid = sdEllipsoid(erx, ery, ez, 0, 0, 0, 0.074, 0.082, 0.036);
  d = smin(d, earSolid, 0.034);

  // 6. Front legs — sturdy continuous tapered columns blended seamlessly into shoulders
  const fUpper = sdRoundCone(ax, y, z, 0.168, 0.505, 0.250, 0.180, 0.265, 0.225, 0.118, 0.094);
  const fLower = sdRoundCone(ax, y, z, 0.180, 0.265, 0.225, 0.172, 0.065, 0.295, 0.095, 0.084);
  let frontLeg = smin(fUpper, fLower, 0.078);
  // Broad plantigrade front paw
  let frontPaw = sdEllipsoid(ax, y, z, 0.172, 0.046, 0.362, 0.090, 0.050, 0.112);
  // 5 sculpted furry toe knuckles emerging along front paw arc
  for (const t of FRONT_TOE_SPECS) {
    frontPaw = smin(frontPaw, sdSphere(ax, y, z, 0.172 + t.xOff, t.y, t.z - 0.015, 0.028), 0.018);
  }
  frontLeg = smin(frontLeg, frontPaw, 0.052);
  // Flatten sole softly onto crest of mossy boulder (y = 0.0)
  frontLeg = smax(frontLeg, -(y - 0.002), 0.025);
  d = smin(d, frontLeg, 0.105);

  // 7. Hind legs — plump seated haunch/thigh flowing smoothly into hock & broad hind paw
  const hUpper = sdRoundCone(ax, y, z, 0.172, 0.405, -0.275, 0.194, 0.215, -0.190, 0.136, 0.102);
  const hLower = sdRoundCone(ax, y, z, 0.194, 0.215, -0.190, 0.192, 0.025, -0.305, 0.100, 0.084);
  let hindLeg = smin(hUpper, hLower, 0.078);
  let hindPaw = sdEllipsoid(ax, y, z, 0.192, -0.004, -0.205, 0.092, 0.052, 0.142);
  for (const t of HIND_TOE_SPECS) {
    hindPaw = smin(hindPaw, sdSphere(ax, y, z, 0.192 + t.xOff, t.y, t.z - 0.015, 0.028), 0.018);
  }
  hindLeg = smin(hindLeg, hindPaw, 0.052);
  // Flatten hind sole cleanly onto gentle rock slope (y = -0.05)
  hindLeg = smax(hindLeg, -(y + 0.048), 0.018);
  d = smin(d, hindLeg, 0.112);

  // 8. Smooth subtractions (soft orbital eye sockets & ear hollows — NO dark mouth slot pits!)
  const eyeSocket = sdSphere(ax, y, z, EYE_WORLD_OFFSET[0], EYE_WORLD_OFFSET[1], EYE_WORLD_OFFSET[2] + 0.004, 0.030);
  d = smax(d, -eyeSocket, 0.024);

  const earHollow = sdEllipsoid(erx, ery - 0.005, ez - 0.032, 0, 0, 0, 0.044, 0.052, 0.032);
  d = smax(d, -earHollow, 0.016);

  return d;
}

/**
 * Newton-projects any world point onto the exact zero-isosurface (+ outward offset)
 * so facial details like lip curves hug the sculpted snout with zero floating or gaps.
 */
export function projectToBearSurface(x, y, z, offset = 0.0022) {
  let px = x;
  let py = y;
  let pz = z;
  const g = [0, 0, 0];
  for (let i = 0; i < 4; i++) {
    const d = evaluateBearSDF(px, py, pz) - offset;
    computeGradient(px, py, pz, g);
    px -= g[0] * d;
    py -= g[1] * d;
    pz -= g[2] * d;
  }
  return [px, py, pz];
}

function computeGradient(x, y, z, out) {
  const e = 0.0022;
  const dx = evaluateBearSDF(x + e, y, z) - evaluateBearSDF(x - e, y, z);
  const dy = evaluateBearSDF(x, y + e, z) - evaluateBearSDF(x, y - e, z);
  const dz = evaluateBearSDF(x, y, z + e) - evaluateBearSDF(x, y, z - e);
  const len = Math.hypot(dx, dy, dz) || 1;
  out[0] = dx / len;
  out[1] = dy / len;
  out[2] = dz / len;
}

function computeVolumetricAO(x, y, z, nx, ny, nz) {
  let occ = 0;
  let sca = 1.0;
  const steps = [0.026, 0.058, 0.105, 0.175];
  for (let i = 0; i < steps.length; i++) {
    const h = steps[i];
    const d = evaluateBearSDF(x + nx * h, y + ny * h, z + nz * h);
    occ += Math.max(0, h - d) * sca;
    sca *= 0.62;
  }
  return clamp(1.0 - 2.35 * occ, 0.30, 1.0);
}

/**
 * Standard Surface Nets extraction over a tight 3D grid with outward gradient-verified winding,
 * Taubin non-shrinking smoothing, and exact isosurface projection.
 */
function extractSurfaceNets(nx, ny, nz, minX, maxX, minY, maxY, minZ, maxZ) {
  const sx = (maxX - minX) / (nx - 1);
  const sy = (maxY - minY) / (ny - 1);
  const sz = (maxZ - minZ) / (nz - 1);

  const strideY = nx;
  const strideZ = nx * ny;
  const field = new Float32Array(nx * ny * nz);

  for (let k = 0; k < nz; k++) {
    const z = minZ + k * sz;
    for (let j = 0; j < ny; j++) {
      const y = minY + j * sy;
      const base = k * strideZ + j * strideY;
      for (let i = 0; i < nx; i++) {
        field[base + i] = evaluateBearSDF(minX + i * sx, y, z);
      }
    }
  }

  const cnx = nx - 1;
  const cny = ny - 1;
  const cnz = nz - 1;
  const cellVert = new Int32Array(cnx * cny * cnz).fill(-1);
  const positions = [];

  const cornerOffsets = [
    [0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0],
    [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1],
  ];
  const cubeEdges = [
    [0, 1], [2, 3], [4, 5], [6, 7],
    [0, 2], [1, 3], [4, 6], [5, 7],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  const cv = new Float32Array(8);

  // 1. Place one vertex per sign-changing cell at average edge zero-crossing
  for (let k = 0; k < cnz; k++) {
    for (let j = 0; j < cny; j++) {
      for (let i = 0; i < cnx; i++) {
        let mask = 0;
        for (let c = 0; c < 8; c++) {
          const [ox, oy, oz] = cornerOffsets[c];
          const val = field[(k + oz) * strideZ + (j + oy) * strideY + (i + ox)];
          cv[c] = val;
          if (val < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;

        let ax = 0, ay = 0, az = 0, count = 0;
        for (let e = 0; e < 12; e++) {
          const [a, b] = cubeEdges[e];
          const va = cv[a];
          const vb = cv[b];
          if ((va < 0) === (vb < 0)) continue;
          const t = clamp(va / (va - vb), 0, 1);
          const oa = cornerOffsets[a];
          const ob = cornerOffsets[b];
          ax += mix(oa[0], ob[0], t);
          ay += mix(oa[1], ob[1], t);
          az += mix(oa[2], ob[2], t);
          count++;
        }

        const vIdx = positions.length / 3;
        cellVert[k * cnx * cny + j * cnx + i] = vIdx;
        positions.push(
          minX + (i + ax / count) * sx,
          minY + (j + ay / count) * sy,
          minZ + (k + az / count) * sz
        );
      }
    }
  }

  // 2. Emit quads across every interior sign-changing grid edge
  const getCV = (i, j, k) => cellVert[k * cnx * cny + j * cnx + i];
  const indices = [];
  const grad = [0, 0, 0];

  const emitQuad = (v0, v1, v2, v3) => {
    if (v0 < 0 || v1 < 0 || v2 < 0 || v3 < 0) return;
    // Verify outward winding directly against analytical SDF gradient at quad center
    const p0x = positions[v0 * 3], p0y = positions[v0 * 3 + 1], p0z = positions[v0 * 3 + 2];
    const p1x = positions[v1 * 3], p1y = positions[v1 * 3 + 1], p1z = positions[v1 * 3 + 2];
    const p2x = positions[v2 * 3], p2y = positions[v2 * 3 + 1], p2z = positions[v2 * 3 + 2];
    const p3x = positions[v3 * 3], p3y = positions[v3 * 3 + 1], p3z = positions[v3 * 3 + 2];

    const ux = p1x - p0x, uy = p1y - p0y, uz = p1z - p0z;
    const vx = p2x - p0x, vy = p2y - p0y, vz = p2z - p0z;
    const fnx = uy * vz - uz * vy;
    const fny = uz * vx - ux * vz;
    const fnz = ux * vy - uy * vx;

    const cx = (p0x + p1x + p2x + p3x) * 0.25;
    const cy = (p0y + p1y + p2y + p3y) * 0.25;
    const cz = (p0z + p1z + p2z + p3z) * 0.25;
    computeGradient(cx, cy, cz, grad);

    if (fnx * grad[0] + fny * grad[1] + fnz * grad[2] >= 0) {
      indices.push(v0, v1, v2, v0, v2, v3);
    } else {
      indices.push(v0, v2, v1, v0, v3, v2);
    }
  };

  for (let k = 1; k < nz - 1; k++) {
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const s0 = field[k * strideZ + j * strideY + i] < 0;

        // X-edge
        if (s0 !== (field[k * strideZ + j * strideY + (i + 1)] < 0)) {
          emitQuad(
            getCV(i, j - 1, k - 1),
            getCV(i, j, k - 1),
            getCV(i, j, k),
            getCV(i, j - 1, k)
          );
        }
        // Y-edge
        if (s0 !== (field[k * strideZ + (j + 1) * strideY + i] < 0)) {
          emitQuad(
            getCV(i - 1, j, k - 1),
            getCV(i - 1, j, k),
            getCV(i, j, k),
            getCV(i, j, k - 1)
          );
        }
        // Z-edge
        if (s0 !== (field[(k + 1) * strideZ + j * strideY + i] < 0)) {
          emitQuad(
            getCV(i - 1, j - 1, k),
            getCV(i, j - 1, k),
            getCV(i, j, k),
            getCV(i - 1, j, k)
          );
        }
      }
    }
  }

  const vCount = positions.length / 3;
  const posArr = new Float32Array(positions);

  // 3. Build vertex neighbor adjacency for Taubin non-shrinking smoothing
  const neighbors = Array.from({ length: vCount }, () => []);
  const pushEdge = (a, b) => {
    if (!neighbors[a].includes(b)) neighbors[a].push(b);
    if (!neighbors[b].includes(a)) neighbors[b].push(a);
  };
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2];
    pushEdge(a, b);
    pushEdge(b, c);
    pushEdge(c, a);
  }

  const tmp = new Float32Array(posArr.length);
  const smoothStep = (factor) => {
    for (let v = 0; v < vCount; v++) {
      const nb = neighbors[v];
      if (nb.length === 0) {
        tmp[v * 3] = posArr[v * 3];
        tmp[v * 3 + 1] = posArr[v * 3 + 1];
        tmp[v * 3 + 2] = posArr[v * 3 + 2];
        continue;
      }
      let sxv = 0, syv = 0, szv = 0;
      for (let m = 0; m < nb.length; m++) {
        const u = nb[m] * 3;
        sxv += posArr[u];
        syv += posArr[u + 1];
        szv += posArr[u + 2];
      }
      const inv = 1 / nb.length;
      const ox = posArr[v * 3];
      const oy = posArr[v * 3 + 1];
      const oz = posArr[v * 3 + 2];
      tmp[v * 3] = ox + (sxv * inv - ox) * factor;
      tmp[v * 3 + 1] = oy + (syv * inv - oy) * factor;
      tmp[v * 3 + 2] = oz + (szv * inv - oz) * factor;
    }
    posArr.set(tmp);
  };

  // 3 iterations of Taubin smoothing (removes voxel stair-stepping without shrinking!)
  for (let iter = 0; iter < 3; iter++) {
    smoothStep(0.45);
    smoothStep(-0.47);
  }

  // 2 passes projecting vertices cleanly onto exact zero-isosurface f(p) = 0
  for (let iter = 0; iter < 2; iter++) {
    for (let v = 0; v < vCount; v++) {
      const x = posArr[v * 3];
      const y = posArr[v * 3 + 1];
      const z = posArr[v * 3 + 2];
      const d = evaluateBearSDF(x, y, z);
      computeGradient(x, y, z, grad);
      const step = clamp(d, -0.015, 0.015);
      posArr[v * 3] = x - grad[0] * step;
      posArr[v * 3 + 1] = y - grad[1] * step;
      posArr[v * 3 + 2] = z - grad[2] * step;
    }
  }

  return { positions: posArr, indices: new Uint32Array(indices), vCount };
}

function pointToSegDist(px, py, pz, ax, ay, az, bx, by, bz) {
  const pax = px - ax, pay = py - ay, paz = pz - az;
  const bax = bx - ax, bay = by - ay, baz = bz - az;
  const t = clamp((pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz + 1e-6), 0, 1);
  return Math.hypot(pax - bax * t, pay - bay * t, paz - baz * t);
}

/**
 * Computes normalized top-4 bone weights for the 13-bone quadruped cub skeleton.
 */
function computeSkinWeights(x, y, z, outIndices, outWeights, vOffset) {
  const raw = new Float32Array(13);

  // Soft anatomical distance falloff per bone segment
  const dPelvis = pointToSegDist(x, y, z, 0, 0.42, -0.34, 0, 0.45, -0.10);
  raw[0] = Math.exp(-dPelvis * dPelvis * 18.0);

  const dSpine = pointToSegDist(x, y, z, 0, 0.46, -0.12, 0, 0.53, 0.25);
  raw[1] = Math.exp(-dSpine * dSpine * 18.0);

  const dNeck = pointToSegDist(x, y, z, 0, 0.54, 0.26, 0, 0.67, 0.44);
  raw[2] = Math.exp(-dNeck * dNeck * 34.0) * smoothstep(0.18, 0.34, z) * smoothstep(0.38, 0.50, y);

  const dHead = pointToSegDist(x, y, z, 0, 0.72, 0.46, 0, 0.69, 0.76);
  raw[3] = Math.exp(-dHead * dHead * 28.0) * smoothstep(0.28, 0.44, z) * smoothstep(0.50, 0.62, y);

  // Ears rigidly isolated so flicks never stretch the cranium
  if (y > 0.80 && z > 0.36 && z < 0.60) {
    if (x > 0.08) raw[4] = smoothstep(0.80, 0.86, y) * smoothstep(0.08, 0.14, x) * 4.5;
    if (x < -0.08) raw[5] = smoothstep(0.80, 0.86, y) * smoothstep(0.08, 0.14, -x) * 4.5;
  }

  // Front legs cleanly isolated to their side so waving doesn't tug torso!
  if (z > 0.04 && y < 0.60) {
    const sideFadeL = smoothstep(0.02, 0.11, x);
    const sideFadeR = smoothstep(0.02, 0.11, -x);
    const dLS = pointToSegDist(x, y, z, 0.168, 0.50, 0.25, 0.180, 0.27, 0.22);
    const dLF = pointToSegDist(x, y, z, 0.180, 0.27, 0.22, 0.172, 0.02, 0.38);
    raw[6] = Math.exp(-dLS * dLS * 42.0) * sideFadeL * smoothstep(0.18, 0.34, y) * 1.4;
    raw[7] = Math.exp(-dLF * dLF * 48.0) * sideFadeL * smoothstep(0.36, 0.18, y) * 2.2;

    const dRS = pointToSegDist(x, y, z, -0.168, 0.50, 0.25, -0.180, 0.27, 0.22);
    const dRF = pointToSegDist(x, y, z, -0.180, 0.27, 0.22, -0.172, 0.02, 0.38);
    raw[8] = Math.exp(-dRS * dRS * 42.0) * sideFadeR * smoothstep(0.18, 0.34, y) * 1.4;
    raw[9] = Math.exp(-dRF * dRF * 48.0) * sideFadeR * smoothstep(0.36, 0.18, y) * 2.2;
  }

  // Hind legs
  if (z < 0.02 && y < 0.44) {
    const dLH = pointToSegDist(x, y, z, 0.175, 0.36, -0.27, 0.192, 0.0, -0.22);
    const dRH = pointToSegDist(x, y, z, -0.175, 0.36, -0.27, -0.192, 0.0, -0.22);
    raw[10] = Math.exp(-dLH * dLH * 42.0) * smoothstep(0.03, 0.12, x) * 1.6;
    raw[11] = Math.exp(-dRH * dRH * 42.0) * smoothstep(0.03, 0.12, -x) * 1.6;
  }

  // Fluffy tail
  if (z < -0.44) {
    raw[12] = smoothstep(-0.44, -0.51, z) * 4.0;
  }

  // Ensure crisp head isolation above neck
  if (y > 0.72 && z > 0.42) {
    raw[0] = raw[1] = raw[6] = raw[7] = raw[8] = raw[9] = raw[10] = raw[11] = 0;
    raw[2] *= smoothstep(0.79, 0.68, y);
  }

  // Pick top 4 weights & normalize
  const top = [0, 1, 2, 3].map(() => ({ idx: 0, w: 0 }));
  for (let b = 0; b < 13; b++) {
    const w = raw[b];
    if (w <= top[3].w) continue;
    top[3].idx = b;
    top[3].w = w;
    for (let s = 3; s > 0 && top[s].w > top[s - 1].w; s--) {
      const tmp = top[s];
      top[s] = top[s - 1];
      top[s - 1] = tmp;
    }
  }

  let sum = top[0].w + top[1].w + top[2].w + top[3].w;
  if (sum < 1e-5) {
    top[0].idx = 1;
    top[0].w = 1;
    sum = 1;
  }

  const o = vOffset * 4;
  for (let i = 0; i < 4; i++) {
    outIndices[o + i] = top[i].idx;
    outWeights[o + i] = top[i].w / sum;
  }
}

/**
 * Generates the unified seamless bear cub BufferGeometry complete with analytical normals,
 * volumetric SDF AO, species zone masks, grooming combs, and 13-bone skin weights.
 */
export function buildSculptedBearGeometry() {
  const { positions, indices, vCount } = extractSurfaceNets(
    46, 58, 72,
    -0.42, 0.42,
    -0.11, 1.04,
    -0.62, 0.85
  );

  const normals = new Float32Array(vCount * 3);
  const furLengths = new Float32Array(vCount);
  const furCombs = new Float32Array(vCount * 3);
  const zoneMasks = new Float32Array(vCount * 4);
  const baseAOs = new Float32Array(vCount);
  const skinIndices = new Float32Array(vCount * 4);
  const skinWeights = new Float32Array(vCount * 4);

  const grad = [0, 0, 0];

  for (let v = 0; v < vCount; v++) {
    const x = positions[v * 3];
    const y = positions[v * 3 + 1];
    const z = positions[v * 3 + 2];
    const ax = Math.abs(x);

    computeGradient(x, y, z, grad);
    normals[v * 3] = grad[0];
    normals[v * 3 + 1] = grad[1];
    normals[v * 3 + 2] = grad[2];

    // True 3D volumetric SDF ambient occlusion
    baseAOs[v] = computeVolumetricAO(x, y, z, grad[0], grad[1], grad[2]);

    // Distances to facial landmarks
    const dEye = Math.hypot(ax - EYE_WORLD_OFFSET[0], y - EYE_WORLD_OFFSET[1], z - EYE_WORLD_OFFSET[2]);
    const dEarHollow = Math.hypot(ax - EAR_HOLLOW_OFFSET[0], y - EAR_HOLLOW_OFFSET[1], z - EAR_HOLLOW_OFFSET[2]);
    const dNose = Math.hypot(x, y - NOSE_WORLD_POS[1], z - (NOSE_WORLD_POS[2] - 0.015));

    // Fur length map: lush plush coat on neck ruff, cheeks, shoulders, haunches & belly;
    // velvety short coat on snout & paws; bare inside eyes, nose tip & soles
    let len = 0.056;
    const ruffBoost = Math.exp(-Math.pow((z - 0.32) / 0.22, 2)) * smoothstep(0.45, 0.72, y) * 0.022;
    const cheekBoost =
      Math.exp(-Math.pow((ax - 0.16) / 0.08, 2)) *
      Math.exp(-Math.pow((y - 0.70) / 0.09, 2)) *
      Math.exp(-Math.pow((z - 0.50) / 0.12, 2)) *
      0.022;
    const earRimBoost = smoothstep(0.84, 0.96, y) * smoothstep(0.42, 0.50, z) * 0.010;
    const bellyBoost = smoothstep(0.32, 0.14, y) * smoothstep(-0.30, 0.25, z) * 0.012;
    len += ruffBoost + cheekBoost + earRimBoost + bellyBoost;

    // Shorter velvety muzzle & paw fur
    const snoutShort = smoothstep(0.61, 0.74, z) * smoothstep(0.55, 0.68, y);
    len = mix(len, 0.013, snoutShort * 0.88);
    const pawShort = smoothstep(0.16, 0.04, y);
    len = mix(len, 0.022, pawShort * 0.78);

    // Inner ear velvet
    const earInnerMask = smoothstep(0.068, 0.024, dEarHollow) * smoothstep(0.45, 0.52, z);
    len = mix(len, 0.009, earInnerMask * 0.82);

    // Clear eye sockets, wet nose attachment, lip curve seam, and flat ground paw soles cleanly
    len *= mix(0.05, 1.0, smoothstep(0.032, 0.070, dEye));
    len *= mix(0.05, 1.0, smoothstep(0.026, 0.068, dNose));
    // Smoothly trim stray hairs right along the delicate front smile curve
    if (z > 0.742 && ax < 0.058 && y > 0.634 && y < 0.672) {
      const lipBand = smoothstep(0.018, 0.004, Math.abs(y - 0.650)) * smoothstep(0.058, 0.036, ax);
      len = mix(len, 0.004, lipBand * 0.85);
    }
    if (z > 0.0) {
      len *= mix(0.08, 1.0, smoothstep(0.0, 0.028, y));
    } else {
      len *= mix(0.08, 1.0, smoothstep(-0.05, -0.020, y));
    }
    furLengths[v] = Math.max(0.002, len);

    // Grooming comb vector: backward along spine, downward on flanks/belly/legs, radiating back from muzzle
    let cx = x * 0.28;
    let cy = -0.68;
    let cz = -0.68;
    if (z > 0.42 && y > 0.58) {
      cx = x * 0.92;
      cy = -0.22 + smoothstep(0.72, 0.90, y) * 0.35;
      cz = -0.82;
    } else if (y < 0.34) {
      cx = x * 0.20;
      cy = -0.94;
      cz = z > 0.22 ? 0.16 : -0.22;
    }
    const cLen = Math.hypot(cx, cy, cz) || 1;
    furCombs[v * 3] = cx / cLen;
    furCombs[v * 3 + 1] = cy / cLen;
    furCombs[v * 3 + 2] = cz / cLen;

    // Zone masks:
    //  x: Feathered warm-fawn muzzle coat
    const mNoise = (fbm3D(x * 16, y * 16, z * 16, 2) - 0.5) * 0.045;
    const muzzleRad = Math.hypot(x * 1.15, (y - 0.678) * 1.38);
    const muzzleMask =
      smoothstep(0.615, 0.725, z + mNoise) *
      smoothstep(0.145, 0.052, muzzleRad + mNoise * 0.45) *
      smoothstep(0.57, 0.64, y) *
      smoothstep(0.036, 0.068, dEye);

    //  y: Subtle natural dark-tipped limb & ear rim shading (ZERO raccoon eye patches!)
    const pawDark = smoothstep(0.24, 0.02, y) * 0.42;
    const earEdgeDark = smoothstep(0.84, 0.98, y) * smoothstep(0.40, 0.54, z) * 0.28;
    const subtleAccent = clamp(Math.max(pawDark, earEdgeDark), 0, 0.55);

    //  z: Formosan Black Bear creamy-white V-shaped chest crescent
    let chestV = 0;
    if (z > 0.24 && y > 0.20 && y < 0.59) {
      const vArmY = 0.305 + Math.pow(ax / 0.165, 1.15) * 0.175;
      const distArm = Math.abs(y - vArmY);
      const halfWidth = mix(0.044, 0.024, smoothstep(0.0, 0.15, ax));
      const span = smoothstep(0.20, 0.11, ax) * smoothstep(0.22, 0.28, y) * smoothstep(0.56, 0.48, y);
      const edgeNoise = (fbm3D(x * 18, y * 18, z * 18, 2) - 0.5) * 0.018;
      chestV =
        smoothstep(halfWidth + 0.022, halfWidth * 0.42, distArm + edgeNoise) *
        span *
        smoothstep(0.26, 0.41, z);
    }

    const zo = v * 4;
    zoneMasks[zo] = muzzleMask;
    zoneMasks[zo + 1] = subtleAccent;
    zoneMasks[zo + 2] = chestV;
    zoneMasks[zo + 3] = earInnerMask;

    computeSkinWeights(x, y, z, skinIndices, skinWeights, v);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('aRestPos', new THREE.BufferAttribute(positions.slice(), 3));
  geom.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geom.setAttribute('aFurLength', new THREE.BufferAttribute(furLengths, 1));
  geom.setAttribute('aFurComb', new THREE.BufferAttribute(furCombs, 3));
  geom.setAttribute('aZoneMask', new THREE.BufferAttribute(zoneMasks, 4));
  geom.setAttribute('aBaseAO', new THREE.BufferAttribute(baseAOs, 1));
  geom.setAttribute('aShellH', new THREE.BufferAttribute(new Float32Array(vCount), 1));
  geom.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndices, 4));
  geom.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeights, 4));
  geom.setIndex(new THREE.BufferAttribute(indices, 1));
  geom.computeBoundingSphere();
  if (geom.boundingSphere) geom.boundingSphere.radius += 0.16;

  return geom;
}
