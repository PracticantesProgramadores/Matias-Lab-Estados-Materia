import * as THREE from 'three';
import type { MaterialId } from '@/types/lab';

export interface GeneratedSolidMeshData {
  outerGeometry: THREE.BufferGeometry;
  fractureGeometry: THREE.BufferGeometry | null;
}

function createSeededRng(seed: number): () => number {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mergeSimpleGeometries(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVertices = 0;
  let totalIndices = 0;

  const nonIndexed = geometries.map((g) => (g.index ? g.toNonIndexed() : g));

  for (const g of nonIndexed) {
    totalVertices += g.attributes.position.count;
    totalIndices += g.attributes.position.count;
  }

  const positions = new Float32Array(totalVertices * 3);
  const normals = new Float32Array(totalVertices * 3);

  let offset = 0;
  for (const g of nonIndexed) {
    const pos = g.attributes.position.array as Float32Array;
    positions.set(pos, offset * 3);
    if (g.attributes.normal) {
      normals.set(g.attributes.normal.array as Float32Array, offset * 3);
    }
    offset += g.attributes.position.count;
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.computeVertexNormals();

  for (const g of nonIndexed) {
    g.dispose();
  }
  void totalIndices;
  return merged;
}

/**
 * Genera una geometría cúbica irregular con control específico de biselado de
 * esquinas/aristas y rugosidad superficial según el compuesto.
 */
function buildDeformedBlockGeometry(
  baseSize: number,
  segments: number,
  cornerBevel: number,
  noiseAmplitude: number,
  seed: number
): THREE.BufferGeometry {
  const rng = createSeededRng(seed);
  const phaseX = rng() * Math.PI * 2;
  const phaseY = rng() * Math.PI * 2;
  const phaseZ = rng() * Math.PI * 2;
  const freqA = 2.6 + rng() * 1.4;
  const freqB = 5.1 + rng() * 2.2;

  // Asimetría global sutil por eje para que nunca sea un cubo perfecto
  const scaleX = 0.94 + rng() * 0.12;
  const scaleY = 0.94 + rng() * 0.12;
  const scaleZ = 0.94 + rng() * 0.12;

  const geo = new THREE.BoxGeometry(baseSize, baseSize, baseSize, segments, segments, segments);
  const pos = geo.attributes.position;
  const half = baseSize / 2;

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);

    // Coordenadas normalizadas en [-1, 1]
    const nx = vx / half;
    const ny = vy / half;
    const nz = vz / half;

    // Biselado de esquinas y aristas mediante mezcla cúbica-esférica controlada
    const r2 = nx * nx + ny * ny + nz * nz;
    const radialNorm = Math.sqrt(Math.max(1e-6, r2));
    // Factor alto únicamente cerca de aristas y vértices (donde |nx|,|ny|,|nz| son altos simultáneamente)
    const edgeProximity = Math.max(0, (radialNorm - 1.0) / (Math.sqrt(3) - 1.0));
    const bevelPull = 1.0 - cornerBevel * Math.pow(edgeProximity, 1.35);

    // Perturbación orgánica multicapa irrepetible
    const wave1 =
      Math.sin(nx * freqA + phaseX) * Math.cos(ny * freqA + phaseY) +
      Math.sin(nz * freqA + phaseZ) * 0.6;
    const wave2 =
      Math.cos(nx * freqB - phaseZ) * Math.sin(nz * freqB + phaseX) * 0.45;
    const disp = 1.0 + noiseAmplitude * (wave1 * 0.65 + wave2 * 0.35);

    pos.setXYZ(
      i,
      vx * bevelPull * disp * scaleX,
      vy * bevelPull * disp * scaleY,
      vz * bevelPull * disp * scaleZ
    );
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Genera el cristal de NaCl: combinación de cubos escalonados y aristas
 * ligeramente redondeadas/irregulares, con planos internos de fractura y
 * tamaño global aleatoriamente cercano al resto de bloques (~0.84 - 0.94 u).
 */
function buildSteppedSaltCrystalGeometry(seed: number): GeneratedSolidMeshData {
  const rng = createSeededRng(seed);
  const parts: THREE.BufferGeometry[] = [];

  // Núcleo principal ligeramente irregular
  const mainBlock = buildDeformedBlockGeometry(0.66, 6, 0.08, 0.025, seed + 3);
  parts.push(mainBlock);

  // Sub-cristales cúbicos escalonados en caras y esquinas (hábito cristalino cúbico de la halita)
  const subCount = 6;
  for (let c = 0; c < subCount; c++) {
    const w = 0.34 + rng() * 0.24;
    const h = 0.32 + rng() * 0.26;
    const d = 0.34 + rng() * 0.24;
    const sub = new THREE.BoxGeometry(w, h, d, 3, 3, 3);

    const sx = (rng() > 0.5 ? 1 : -1) * (0.14 + rng() * 0.14);
    const sy = (rng() > 0.5 ? 1 : -1) * (0.12 + rng() * 0.14);
    const sz = (rng() > 0.5 ? 1 : -1) * (0.14 + rng() * 0.14);

    // Perturbación sutil en vértices para evitar perfección sintética
    const p = sub.attributes.position;
    for (let k = 0; k < p.count; k++) {
      p.setXYZ(
        k,
        p.getX(k) + sx + (rng() - 0.5) * 0.015,
        p.getY(k) + sy + (rng() - 0.5) * 0.015,
        p.getZ(k) + sz + (rng() - 0.5) * 0.015
      );
    }
    sub.computeVertexNormals();
    parts.push(sub);
  }

  const outerGeometry = mergeSimpleGeometries(parts);
  for (const p of parts) {
    p.dispose();
  }

  // Normalizar escala total para que el tamaño sea aleatoriamente cercano al resto de bloques (~0.88 u)
  outerGeometry.computeBoundingBox();
  const bbox = outerGeometry.boundingBox!;
  const sizeVec = new THREE.Vector3();
  bbox.getSize(sizeVec);
  const maxExtent = Math.max(sizeVec.x, sizeVec.y, sizeVec.z, 0.001);
  const targetSize = 0.85 + rng() * 0.09; // Entre 0.85 y 0.94 u
  const normScale = targetSize / maxExtent;

  const center = new THREE.Vector3();
  bbox.getCenter(center);
  outerGeometry.translate(-center.x, -center.y, -center.z);
  outerGeometry.scale(normScale, normScale, normScale);
  outerGeometry.computeVertexNormals();

  // Planos internos de clivaje/fractura para que la refracción capture brillos internos
  const fracturePlanes: THREE.BufferGeometry[] = [];
  for (let f = 0; f < 3; f++) {
    const plane = new THREE.PlaneGeometry(0.42 + rng() * 0.16, 0.38 + rng() * 0.16);
    plane.rotateX((rng() - 0.5) * 1.4);
    plane.rotateY((rng() - 0.5) * 1.4);
    plane.rotateZ((rng() - 0.5) * 1.4);
    plane.translate((rng() - 0.5) * 0.18, (rng() - 0.5) * 0.18, (rng() - 0.5) * 0.18);
    fracturePlanes.push(plane);
  }
  const fractureGeometry = mergeSimpleGeometries(fracturePlanes);
  for (const fp of fracturePlanes) {
    fp.dispose();
  }

  return { outerGeometry, fractureGeometry };
}

/**
 * Construye la geometría sólida procedural correspondiente a cada compuesto.
 */
export function createSolidMeshData(materialId: MaterialId, seed: number): GeneratedSolidMeshData {
  switch (materialId) {
    case 'agua':
      // Hielo: esquinas significativamente más biseladas que el resto y superficie orgánica
      return {
        outerGeometry: buildDeformedBlockGeometry(0.88, 12, 0.32, 0.032, seed),
        fractureGeometry: null,
      };
    case 'sal':
      // NaCl: cristales cúbicos escalonados con fracturas internas y tamaño cercano al resto
      return buildSteppedSaltCrystalGeometry(seed);
    case 'hierro':
      // Hierro: cubo metálico con aristas apenas biseladas e irregularidad leve
      return {
        outerGeometry: buildDeformedBlockGeometry(0.86, 8, 0.045, 0.018, seed),
        fractureGeometry: null,
      };
    case 'mercurio':
      // Mercurio sólido: cubo metálico como el hierro pero con mayor irregularidad
      return {
        outerGeometry: buildDeformedBlockGeometry(0.86, 10, 0.11, 0.042, seed),
        fractureGeometry: null,
      };
    case 'hielo-seco':
    default:
      // CO2 sólido: bloque irregular con erosión pronunciada
      return {
        outerGeometry: buildDeformedBlockGeometry(0.88, 10, 0.17, 0.072, seed),
        fractureGeometry: null,
      };
  }
}

/**
 * Geometría de fragmento irregular para parcelas que vuelven a solidificarse
 * in situ desde líquido o gas (sin recrear un cubo nuevo).
 */
export function createRefrozenChunkGeometry(seed: number): THREE.BufferGeometry {
  return buildDeformedBlockGeometry(1.0, 4, 0.22, 0.14, seed);
}

/**
 * Textura radial gaussiana suave para nubes de vapor, gas denso y halos de plasma.
 */
export function createSoftCloudTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.35, 'rgba(255, 255, 255, 0.55)');
  grad.addColorStop(0.7, 'rgba(255, 255, 255, 0.16)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}