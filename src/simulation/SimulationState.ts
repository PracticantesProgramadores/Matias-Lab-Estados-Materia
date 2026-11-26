import { NO_MATERIAL, type Material } from '@/data/materials';
import { DEFAULT_PRESSURE_PA, DEFAULT_TEMPERATURE_C } from '@/lib/units';
import type { BoxOrientation, QualityLevel, WallAdhesionTrace } from '@/types/lab';
import { SpatialHashGrid } from './SpatialHashGrid';
import type { RngFn } from './simulationUtils';

export const BOX_HALF_SIZE = 0.96; // Límites internos de la caja [-0.96, 0.96]^3
export const MAX_PARCEL_COUNT = 512; // Malla máxima 8x8x8
export const AIR_MOLECULE_COUNT = 28; // Moléculas de aire (N2/O2) visibles en escala nano
export const MAX_WALL_TRACES = 120;

export const QUALITY_COUNTS: Record<QualityLevel, number> = {
  high: 512,   // 8x8x8
  medium: 343, // 7x7x7
  low: 216,    // 6x6x6
};

/**
 * Lista única y exhaustiva de todos los arreglos tipados por parcela que deben
 * copiarse al expandir el número de parcelas activas en setQuality().
 */
export const PARCEL_BUFFER_KEYS = [
  'posX',
  'posY',
  'posZ',
  'velX',
  'velY',
  'velZ',
  'restX',
  'restY',
  'restZ',
  'tempC',
  'latentProgress',
  'phaseValue',
  'dissociationValue',
  'chargeState',
  'wallStick',
] as const;

export type ParcelBufferKey = (typeof PARCEL_BUFFER_KEYS)[number];

/**
 * Estado compartido del motor físico.
 * Las referencias a los arreglos tipados y a wallTraces son readonly:
 * nunca se reasignan, únicamente se mutan in situ para preservar los enlaces con las escenas 3D.
 */
export interface SimulationState {
  readonly posX: Float32Array;
  readonly posY: Float32Array;
  readonly posZ: Float32Array;

  readonly velX: Float32Array;
  readonly velY: Float32Array;
  readonly velZ: Float32Array;

  readonly restX: Float32Array;
  readonly restY: Float32Array;
  readonly restZ: Float32Array;

  readonly tempC: Float32Array;
  readonly latentProgress: Float32Array;
  readonly phaseValue: Float32Array;
  readonly dissociationValue: Float32Array;
  readonly chargeState: Int8Array;
  readonly chargeAffinityRoll: Float32Array;
  readonly wallStick: Float32Array;

  readonly airPosX: Float32Array;
  readonly airPosY: Float32Array;
  readonly airPosZ: Float32Array;
  readonly airVelX: Float32Array;
  readonly airVelY: Float32Array;
  readonly airVelZ: Float32Array;
  readonly airIonization: Float32Array;
  readonly airChargeState: Int8Array;
  readonly airAffinityRoll: Float32Array;

  readonly wallTraces: WallAdhesionTrace[];
  readonly grid: SpatialHashGrid;

  material: Material;
  targetTempC: number;
  pressurePa: number;
  quality: QualityLevel;
  activeCount: number;

  orientation: BoxOrientation;
  gravityLocalX: number;
  gravityLocalY: number;
  gravityLocalZ: number;

  solidCenterX: number;
  solidCenterY: number;
  solidCenterZ: number;
  solidVelX: number;
  solidVelY: number;
  solidVelZ: number;
  solidSpinX: number;
  solidSpinZ: number;
  shapeSeed: number;
  dropProgress: number;

  traceSpawnTimer: number;
}

export function createSimulationState(rng: RngFn = Math.random): SimulationState {
  const chargeAffinityRoll = new Float32Array(MAX_PARCEL_COUNT);
  for (let i = 0; i < MAX_PARCEL_COUNT; i++) {
    chargeAffinityRoll[i] = rng();
  }

  return {
    posX: new Float32Array(MAX_PARCEL_COUNT),
    posY: new Float32Array(MAX_PARCEL_COUNT),
    posZ: new Float32Array(MAX_PARCEL_COUNT),

    velX: new Float32Array(MAX_PARCEL_COUNT),
    velY: new Float32Array(MAX_PARCEL_COUNT),
    velZ: new Float32Array(MAX_PARCEL_COUNT),

    restX: new Float32Array(MAX_PARCEL_COUNT),
    restY: new Float32Array(MAX_PARCEL_COUNT),
    restZ: new Float32Array(MAX_PARCEL_COUNT),

    tempC: new Float32Array(MAX_PARCEL_COUNT),
    latentProgress: new Float32Array(MAX_PARCEL_COUNT),
    phaseValue: new Float32Array(MAX_PARCEL_COUNT),
    dissociationValue: new Float32Array(MAX_PARCEL_COUNT),
    chargeState: new Int8Array(MAX_PARCEL_COUNT),
    chargeAffinityRoll,
    wallStick: new Float32Array(MAX_PARCEL_COUNT),

    airPosX: new Float32Array(AIR_MOLECULE_COUNT),
    airPosY: new Float32Array(AIR_MOLECULE_COUNT),
    airPosZ: new Float32Array(AIR_MOLECULE_COUNT),
    airVelX: new Float32Array(AIR_MOLECULE_COUNT),
    airVelY: new Float32Array(AIR_MOLECULE_COUNT),
    airVelZ: new Float32Array(AIR_MOLECULE_COUNT),
    airIonization: new Float32Array(AIR_MOLECULE_COUNT),
    airChargeState: new Int8Array(AIR_MOLECULE_COUNT),
    airAffinityRoll: new Float32Array(AIR_MOLECULE_COUNT),

    wallTraces: [],
    grid: new SpatialHashGrid(8, BOX_HALF_SIZE, MAX_PARCEL_COUNT),

    material: NO_MATERIAL,
    targetTempC: DEFAULT_TEMPERATURE_C,
    pressurePa: DEFAULT_PRESSURE_PA,
    quality: 'high',
    activeCount: QUALITY_COUNTS.high,

    orientation: { rollZ: 0, pitchX: 0 },
    gravityLocalX: 0,
    gravityLocalY: -9.81,
    gravityLocalZ: 0,

    solidCenterX: 0,
    solidCenterY: -0.5,
    solidCenterZ: 0,
    solidVelX: 0,
    solidVelY: 0,
    solidVelZ: 0,
    solidSpinX: 0,
    solidSpinZ: 0,
    shapeSeed: 1,
    dropProgress: 1,

    traceSpawnTimer: 0,
  };
}