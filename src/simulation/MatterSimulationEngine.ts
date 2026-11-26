import { NO_MATERIAL, type Material } from '@/data/materials';
import {
  computeAirDensityKgM3,
  computeAirIonizationState,
  computeBlackbodyEmission,
  computeElectronCaptureAnionFraction,
  computeGasDensityKgM3,
  getPhaseBoundariesC,
} from '@/lib/thermodynamics';
import { ATM_IN_PA, DEFAULT_PRESSURE_PA, DEFAULT_TEMPERATURE_C } from '@/lib/units';
import type {
  BoxOrientation,
  MatterState,
  QualityLevel,
  SimulationTelemetry,
  WallAdhesionTrace,
} from '@/types/lab';
import { SpatialHashGrid } from './SpatialHashGrid';

export const BOX_HALF_SIZE = 0.96; // Límites internos de la caja [-0.96, 0.96]^3
export const MAX_PARCEL_COUNT = 512; // Malla máxima 8x8x8
export const AIR_MOLECULE_COUNT = 28; // Moléculas de aire (N2/O2) visibles en escala nano
const MAX_WALL_TRACES = 120;
const MAX_ORIENTATION_RAD = Math.PI / 4; // Límite de ±45° en cada eje

const QUALITY_COUNTS: Record<QualityLevel, number> = {
  high: 512,   // 8x8x8
  medium: 343, // 7x7x7
  low: 216,    // 6x6x6
};

function clampAngle(rad: number): number {
  return Math.max(-MAX_ORIENTATION_RAD, Math.min(MAX_ORIENTATION_RAD, rad));
}

function gaussianRandom(): number {
  const u1 = Math.max(1e-6, Math.random());
  const u2 = Math.random();
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

/**
 * Motor físico único y compartido entre las vistas macroscópica y nanoscópica.
 * Modela conservación estricta de la materia, aire reactivo en la caja, gravedad
 * relativa a la inclinación, conducción térmica por capas con calor latente,
 * disociación molecular progresiva y captura electrónica por afinidad electrónica.
 */
export class MatterSimulationEngine {
  public readonly posX = new Float32Array(MAX_PARCEL_COUNT);
  public readonly posY = new Float32Array(MAX_PARCEL_COUNT);
  public readonly posZ = new Float32Array(MAX_PARCEL_COUNT);

  public readonly velX = new Float32Array(MAX_PARCEL_COUNT);
  public readonly velY = new Float32Array(MAX_PARCEL_COUNT);
  public readonly velZ = new Float32Array(MAX_PARCEL_COUNT);

  public readonly restX = new Float32Array(MAX_PARCEL_COUNT);
  public readonly restY = new Float32Array(MAX_PARCEL_COUNT);
  public readonly restZ = new Float32Array(MAX_PARCEL_COUNT);

  public readonly tempC = new Float32Array(MAX_PARCEL_COUNT);
  public readonly latentProgress = new Float32Array(MAX_PARCEL_COUNT);
  /**
   * Estado de fase continuo:
   * 0.0 = Sólido puro
   * 1.0 = Líquido puro
   * 2.0 = Gas puro
   * 3.0 = Plasma puro
   */
  public readonly phaseValue = new Float32Array(MAX_PARCEL_COUNT);
  /** Grado local de disociación molecular [0 = enlazada, 1 = completamente disociada] */
  public readonly dissociationValue = new Float32Array(MAX_PARCEL_COUNT);
  /** Carga neta en estado plasmático: 0 = neutra, 1 = catión (+), -1 = anión (-) */
  public readonly chargeState = new Int8Array(MAX_PARCEL_COUNT);
  /** Semilla determinista individual [0, 1) para muestreo de afinidad electrónica */
  public readonly chargeAffinityRoll = new Float32Array(MAX_PARCEL_COUNT);
  public readonly wallStick = new Float32Array(MAX_PARCEL_COUNT);

  // Buffers para moléculas de aire (N2 / O2) reactivas a temperatura y presión
  public readonly airPosX = new Float32Array(AIR_MOLECULE_COUNT);
  public readonly airPosY = new Float32Array(AIR_MOLECULE_COUNT);
  public readonly airPosZ = new Float32Array(AIR_MOLECULE_COUNT);
  public readonly airVelX = new Float32Array(AIR_MOLECULE_COUNT);
  public readonly airVelY = new Float32Array(AIR_MOLECULE_COUNT);
  public readonly airVelZ = new Float32Array(AIR_MOLECULE_COUNT);
  public readonly airIonization = new Float32Array(AIR_MOLECULE_COUNT);
  public readonly airChargeState = new Int8Array(AIR_MOLECULE_COUNT);
  private readonly airAffinityRoll = new Float32Array(AIR_MOLECULE_COUNT);

  public readonly wallTraces: WallAdhesionTrace[] = [];

  private readonly grid: SpatialHashGrid;

  private material: Material = NO_MATERIAL;
  private targetTempC: number = DEFAULT_TEMPERATURE_C;
  private pressurePa: number = DEFAULT_PRESSURE_PA;
  private quality: QualityLevel = 'high';
  private activeCount: number = QUALITY_COUNTS.high;

  private orientation: BoxOrientation = { rollZ: 0, pitchX: 0 };
  private gravityLocalX = 0;
  private gravityLocalY = -9.81;
  private gravityLocalZ = 0;

  public solidCenterX = 0;
  public solidCenterY = -0.5;
  public solidCenterZ = 0;
  public solidVelX = 0;
  public solidVelY = 0;
  public solidVelZ = 0;
  public solidSpinX = 0;
  public solidSpinZ = 0;
  public shapeSeed = 1;
  public dropProgress = 1;

  private accumulator = 0;
  private traceSpawnTimer = 0;

  constructor() {
    this.grid = new SpatialHashGrid(8, BOX_HALF_SIZE, MAX_PARCEL_COUNT);
    for (let i = 0; i < MAX_PARCEL_COUNT; i++) {
      this.chargeAffinityRoll[i] = Math.random();
    }
    this.initAirMolecules();
    this.updateGravityVector();
  }

  private initAirMolecules(): void {
    for (let i = 0; i < AIR_MOLECULE_COUNT; i++) {
      this.airPosX[i] = (Math.random() * 2 - 1) * (BOX_HALF_SIZE - 0.08);
      this.airPosY[i] = (Math.random() * 2 - 1) * (BOX_HALF_SIZE - 0.08);
      this.airPosZ[i] = (Math.random() * 2 - 1) * (BOX_HALF_SIZE - 0.08);
      this.airVelX[i] = gaussianRandom() * 0.9;
      this.airVelY[i] = gaussianRandom() * 0.9;
      this.airVelZ[i] = gaussianRandom() * 0.9;
      this.airIonization[i] = 0;
      this.airChargeState[i] = 0;
      this.airAffinityRoll[i] = Math.random();
    }
  }

  private updateGravityVector(): void {
    const g = 9.81;
    const { rollZ, pitchX } = this.orientation;
    const sinR = Math.sin(rollZ);
    const cosR = Math.cos(rollZ);
    const sinP = Math.sin(pitchX);
    const cosP = Math.cos(pitchX);

    this.gravityLocalX = -g * sinR * cosP;
    this.gravityLocalY = -g * cosR * cosP;
    this.gravityLocalZ = g * sinP;
  }

  public setOrientation(rollZ: number, pitchX: number): void {
    this.orientation.rollZ = clampAngle(rollZ);
    this.orientation.pitchX = clampAngle(pitchX);
    this.updateGravityVector();
  }

  public getOrientation(): BoxOrientation {
    return { ...this.orientation };
  }

  public setConditions(tempC: number, pressurePa: number): void {
    this.targetTempC = tempC;
    this.pressurePa = Math.max(0.01 * ATM_IN_PA, pressurePa);
  }

  public setQuality(level: QualityLevel): void {
    if (this.quality === level) return;
    const prevCount = this.activeCount;
    const nextCount = QUALITY_COUNTS[level];
    this.quality = level;

    if (nextCount > prevCount) {
      for (let i = prevCount; i < nextCount; i++) {
        const src = i % prevCount;
        this.posX[i] = this.posX[src] + (Math.random() - 0.5) * 0.04;
        this.posY[i] = this.posY[src] + (Math.random() - 0.5) * 0.04;
        this.posZ[i] = this.posZ[src] + (Math.random() - 0.5) * 0.04;
        this.velX[i] = this.velX[src];
        this.velY[i] = this.velY[src];
        this.velZ[i] = this.velZ[src];
        this.restX[i] = this.restX[src];
        this.restY[i] = this.restY[src];
        this.restZ[i] = this.restZ[src];
        this.tempC[i] = this.tempC[src];
        this.latentProgress[i] = this.latentProgress[src];
        this.phaseValue[i] = this.phaseValue[src];
        this.dissociationValue[i] = this.dissociationValue[src];
        this.chargeState[i] = this.chargeState[src];
        this.wallStick[i] = this.wallStick[src];
      }
    }
    this.activeCount = nextCount;
  }

  public getQuality(): QualityLevel {
    return this.quality;
  }

  public getActiveCount(): number {
    return this.activeCount;
  }

  public getMaterial(): Material {
    return this.material;
  }

  public setMaterial(material: Material, withDropAnimation = true): void {
    this.material = material;
    this.wallTraces.length = 0;
    this.shapeSeed = Math.floor(Math.random() * 100000) + 1;
    this.solidSpinX = 0;
    this.solidSpinZ = 0;

    if (material.id === NO_MATERIAL.id || !material.properties) {
      return;
    }

    const props = material.properties;
    const pressureAtm = this.pressurePa / ATM_IN_PA;
    const bounds = getPhaseBoundariesC(material, pressureAtm);

    let initialPhase = 0;
    if (this.targetTempC >= bounds.plasmaStartC) {
      const span = Math.max(500, bounds.plasmaFullC - bounds.plasmaStartC);
      initialPhase = 2 + Math.min(1, (this.targetTempC - bounds.plasmaStartC) / span);
    } else if (bounds.sublimatesDirectly) {
      initialPhase = this.targetTempC > bounds.sublimationC ? 2 : 0;
    } else if (this.targetTempC > bounds.boilingC) {
      initialPhase = 2;
    } else if (this.targetTempC > bounds.meltingC) {
      initialPhase = 1;
    } else {
      initialPhase = 0;
    }

    const initialDissociation =
      props.molecularStructure === 'monoatomic'
        ? initialPhase >= 1.8
          ? 1
          : 0
        : this.targetTempC <= bounds.dissociationStartC
          ? 0
          : Math.min(
              1,
              (this.targetTempC - bounds.dissociationStartC) /
                Math.max(100, bounds.dissociationFullC - bounds.dissociationStartC)
            );

    const anionFraction =
      initialPhase > 2.05
        ? computeElectronCaptureAnionFraction(
            props.electronAffinityEv,
            props.maxAnionFraction,
            this.targetTempC,
            pressureAtm,
            bounds.plasmaStartC
          )
        : 0;

    const side = Math.round(Math.cbrt(MAX_PARCEL_COUNT)); // 8
    const spacing = 0.115;
    const halfSpan = ((side - 1) * spacing) / 2;

    this.dropProgress = initialPhase < 0.5 && withDropAnimation ? 0 : 1;
    const startCenterY =
      initialPhase < 0.5 ? (withDropAnimation ? 0.35 : -BOX_HALF_SIZE + halfSpan + 0.06) : -0.35;

    this.solidCenterX = 0;
    this.solidCenterY = startCenterY;
    this.solidCenterZ = 0;
    this.solidVelX = 0;
    this.solidVelY = 0;
    this.solidVelZ = 0;

    let idx = 0;
    for (let ix = 0; ix < side; ix++) {
      for (let iy = 0; iy < side; iy++) {
        for (let iz = 0; iz < side; iz++) {
          if (idx >= MAX_PARCEL_COUNT) break;

          const rx = ix * spacing - halfSpan;
          const ry = iy * spacing - halfSpan;
          const rz = iz * spacing - halfSpan;

          this.restX[idx] = rx;
          this.restY[idx] = ry;
          this.restZ[idx] = rz;

          if (initialPhase < 0.5) {
            const jitter = material.id === 'hielo-seco' ? 0.022 : 0.01;
            this.posX[idx] = this.solidCenterX + rx + (Math.random() - 0.5) * jitter;
            this.posY[idx] = this.solidCenterY + ry + (Math.random() - 0.5) * jitter;
            this.posZ[idx] = this.solidCenterZ + rz + (Math.random() - 0.5) * jitter;
            this.velX[idx] = 0;
            this.velY[idx] = 0;
            this.velZ[idx] = 0;
          } else if (initialPhase < 1.5) {
            this.posX[idx] = (Math.random() * 2 - 1) * 0.65;
            this.posY[idx] = -BOX_HALF_SIZE + 0.08 + Math.random() * 0.45;
            this.posZ[idx] = (Math.random() * 2 - 1) * 0.65;
            this.velX[idx] = (Math.random() - 0.5) * 0.15;
            this.velY[idx] = (Math.random() - 0.5) * 0.1;
            this.velZ[idx] = (Math.random() - 0.5) * 0.15;
          } else {
            this.posX[idx] = (Math.random() * 2 - 1) * (BOX_HALF_SIZE - 0.1);
            this.posY[idx] = (Math.random() * 2 - 1) * (BOX_HALF_SIZE - 0.1);
            this.posZ[idx] = (Math.random() * 2 - 1) * (BOX_HALF_SIZE - 0.1);
            this.velX[idx] = gaussianRandom() * 0.8;
            this.velY[idx] = gaussianRandom() * 0.8;
            this.velZ[idx] = gaussianRandom() * 0.8;
          }

          this.tempC[idx] = this.targetTempC + (Math.random() - 0.5) * 1.5;
          this.phaseValue[idx] = initialPhase;
          this.dissociationValue[idx] = initialDissociation;
          this.latentProgress[idx] = initialPhase >= 2 ? Math.max(0, initialPhase - 2) : 0;
          this.wallStick[idx] = 0;

          if (initialPhase > 2.08) {
            this.chargeState[idx] = this.chargeAffinityRoll[idx] < anionFraction ? -1 : 1;
          } else {
            this.chargeState[idx] = 0;
          }

          idx++;
        }
      }
    }
  }

  public step(deltaSeconds: number): void {
    const clampedDelta = Math.min(0.05, Math.max(0, deltaSeconds));
    const fixedDt = 1 / 60;
    this.accumulator += clampedDelta;

    let steps = 0;
    while (this.accumulator >= fixedDt && steps < 3) {
      this.integrateStep(fixedDt);
      this.accumulator -= fixedDt;
      steps++;
    }
  }

  private integrateStep(dt: number): void {
    this.stepAirMolecules(dt);

    if (this.material.id === NO_MATERIAL.id || !this.material.properties) {
      return;
    }

    const props = this.material.properties;
    const count = this.activeCount;
    const pressureAtm = this.pressurePa / ATM_IN_PA;
    const bounds = getPhaseBoundariesC(this.material, pressureAtm);
    const airDensity = computeAirDensityKgM3(this.targetTempC, this.pressurePa);

    this.grid.clear();
    for (let i = 0; i < count; i++) {
      this.grid.insert(i, this.posX[i], this.posY[i], this.posZ[i]);
    }

    const pressureHeatFactor = 0.65 + 0.35 * Math.sqrt(pressureAtm);
    const wallHeatTransferRate = props.thermalConductivity * 1.45 * pressureHeatFactor;
    const neighborConductivity = props.thermalConductivity * 2.2;

    for (let i = 0; i < count; i++) {
      const px = this.posX[i];
      const py = this.posY[i];
      const pz = this.posZ[i];

      const distToWall =
        BOX_HALF_SIZE - Math.max(Math.abs(px), Math.abs(py), Math.abs(pz));
      const boundaryExposure = 0.35 + 0.65 * Math.exp(-Math.max(0, distToWall) * 3.2);

      const tCurr = this.tempC[i];
      const deltaTEnv = this.targetTempC - tCurr;

      let neighborDiff = 0;
      let neighborCount = 0;
      this.grid.forEachNeighbor(px, py, pz, (j) => {
        if (i === j) return;
        const dx = this.posX[j] - px;
        const dy = this.posY[j] - py;
        const dz = this.posZ[j] - pz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < 0.09) {
          neighborDiff += this.tempC[j] - tCurr;
          neighborCount++;
        }
      });

      const dT =
        (deltaTEnv * wallHeatTransferRate * boundaryExposure +
          (neighborCount > 0 ? (neighborDiff / neighborCount) * neighborConductivity : 0)) *
        (dt / props.specificHeatFactor);

      this.updateParcelThermodynamics(i, dT, dt, bounds, pressureAtm);
    }

    this.stepSolidMacroBody(dt);
    this.stepParcelsMechanics(dt, airDensity, bounds);
    this.updateWallTraces(dt);
  }

  private updateParcelThermodynamics(
    i: number,
    dT: number,
    dt: number,
    bounds: ReturnType<typeof getPhaseBoundariesC>,
    pressureAtm: number
  ): void {
    const props = this.material.properties!;
    let t = this.tempC[i] + dT;
    let phi = this.phaseValue[i];

    const thermalDrive = Math.min(8.0, Math.abs(this.targetTempC - t) / 18 + 0.35);

    if (bounds.sublimatesDirectly) {
      if (t > bounds.sublimationC && phi < 2.0) {
        const latentRate = (thermalDrive * dt) / props.latentHeatVaporization;
        phi = Math.min(2.0, phi + latentRate * 2.0);
        t = bounds.sublimationC + (t - bounds.sublimationC) * 0.25;
      } else if (t < bounds.sublimationC && phi > 0.0) {
        const isNearWall =
          BOX_HALF_SIZE - Math.max(Math.abs(this.posX[i]), Math.abs(this.posY[i]), Math.abs(this.posZ[i])) < 0.18;
        const wallBoost = isNearWall ? 1.8 : 0.9;
        const latentRate = (thermalDrive * wallBoost * dt) / props.latentHeatVaporization;
        const prevPhi = phi;
        phi = Math.max(0.0, phi - latentRate * 2.0);
        if (prevPhi >= 0.5 && phi < 0.5) {
          this.restX[i] = this.posX[i] - this.solidCenterX;
          this.restY[i] = this.posY[i] - this.solidCenterY;
          this.restZ[i] = this.posZ[i] - this.solidCenterZ;
        }
      }
    } else {
      if (t > bounds.meltingC && phi < 1.0) {
        const latentRate = (thermalDrive * dt) / props.latentHeatFusion;
        phi = Math.min(1.0, phi + latentRate);
        t = bounds.meltingC + (t - bounds.meltingC) * 0.3;
      } else if (t < bounds.meltingC && phi > 0.0 && phi <= 1.2) {
        const latentRate = (thermalDrive * props.crystallizationRate * dt) / props.latentHeatFusion;
        const prevPhi = phi;
        phi = Math.max(0.0, phi - latentRate);
        t = bounds.meltingC + (t - bounds.meltingC) * 0.35;
        if (prevPhi >= 0.5 && phi < 0.5) {
          this.restX[i] = this.posX[i] - this.solidCenterX;
          this.restY[i] = this.posY[i] - this.solidCenterY;
          this.restZ[i] = this.posZ[i] - this.solidCenterZ;
        }
      }

      if (t > bounds.boilingC && phi >= 0.95 && phi < 2.0) {
        const latentRate = (thermalDrive * dt) / props.latentHeatVaporization;
        phi = Math.min(2.0, phi + latentRate);
        t = bounds.boilingC + (t - bounds.boilingC) * 0.3;
      } else if (t < bounds.boilingC && phi > 1.0 && phi <= 2.2) {
        const isNearBoundary =
          BOX_HALF_SIZE - Math.max(Math.abs(this.posX[i]), Math.abs(this.posY[i]), Math.abs(this.posZ[i])) < 0.2;
        const surfaceNucleation = isNearBoundary ? 2.1 : 0.85;
        const latentRate = (thermalDrive * surfaceNucleation * dt) / props.latentHeatVaporization;
        phi = Math.max(1.0, phi - latentRate);
        if (isNearBoundary && phi < 1.6) {
          this.wallStick[i] = Math.min(1, this.wallStick[i] + dt * 2.5);
        }
      }
    }

    // Disociación térmica progresiva antes y durante la ionización
    let targetDissociation = 0;
    if (props.molecularStructure === 'monoatomic') {
      targetDissociation = phi >= 1.75 ? Math.min(1, (phi - 1.75) / 0.25) : 0;
    } else if (t > bounds.dissociationStartC && phi >= 1.5) {
      const span = Math.max(150, bounds.dissociationFullC - bounds.dissociationStartC);
      targetDissociation = Math.min(1, (t - bounds.dissociationStartC) / span);
    }
    this.dissociationValue[i] += (targetDissociation - this.dissociationValue[i]) * Math.min(1, dt * 3.0);

    // Ionización progresiva (Gas <-> Plasma) y captura electrónica por afinidad electrónica
    if (t >= bounds.plasmaStartC && phi >= 1.9) {
      const span = Math.max(500, bounds.plasmaFullC - bounds.plasmaStartC);
      const targetIonization = 2.0 + Math.min(1.0, (t - bounds.plasmaStartC) / span);
      phi += (targetIonization - phi) * Math.min(1, dt * 3.5);
    } else if (t < bounds.plasmaStartC && phi > 2.0) {
      phi = Math.max(2.0, phi - dt * 3.0);
    }

    if (phi > 2.08) {
      const anionProb = computeElectronCaptureAnionFraction(
        props.electronAffinityEv,
        props.maxAnionFraction,
        t,
        pressureAtm,
        bounds.plasmaStartC
      );
      this.chargeState[i] = this.chargeAffinityRoll[i] < anionProb ? -1 : 1;
    } else {
      this.chargeState[i] = 0;
    }

    this.tempC[i] = Math.max(-273.15, t);
    this.phaseValue[i] = phi;
    this.latentProgress[i] = phi - Math.floor(phi);
  }

  private stepSolidMacroBody(dt: number): void {
    const props = this.material.properties!;
    const count = this.activeCount;

    let solidSum = 0;
    let bottomLiquidSum = 0;
    let bottomCount = 0;

    for (let i = 0; i < count; i++) {
      const isSolid = Math.max(0, 1 - this.phaseValue[i]);
      solidSum += isSolid;
      if (this.posY[i] < this.solidCenterY - 0.15) {
        bottomLiquidSum += Math.max(0, 1 - Math.abs(this.phaseValue[i] - 1));
        bottomCount++;
      }
    }

    const avgSolid = solidSum / count;
    if (avgSolid < 0.08) return;

    if (this.dropProgress < 1) {
      this.dropProgress = Math.min(1, this.dropProgress + dt * 2.4);
    }

    const meltLubrication = bottomCount > 0 ? bottomLiquidSum / bottomCount : 0;
    const effectiveFriction = props.staticFriction * (1 - meltLubrication * 0.75);

    const gNormal = Math.abs(this.gravityLocalY);
    const gTangX = this.gravityLocalX;
    const gTangZ = this.gravityLocalZ;
    const gTangMag = Math.hypot(gTangX, gTangZ);

    this.solidVelY += this.gravityLocalY * dt;

    const maxStaticAccel = effectiveFriction * gNormal;
    if (gTangMag > maxStaticAccel) {
      const excessRatio = (gTangMag - maxStaticAccel) / gTangMag;
      this.solidVelX += gTangX * excessRatio * dt * 1.4;
      this.solidVelZ += gTangZ * excessRatio * dt * 1.4;
    } else {
      const damp = Math.max(0, 1 - dt * 10);
      this.solidVelX *= damp;
      this.solidVelZ *= damp;
    }

    this.solidCenterX += this.solidVelX * dt;
    this.solidCenterY += this.solidVelY * dt;
    this.solidCenterZ += this.solidVelZ * dt;

    this.solidSpinZ -= this.solidVelX * dt * 1.2;
    this.solidSpinX += this.solidVelZ * dt * 1.2;

    const blockRadius = 0.44 * Math.cbrt(Math.max(0.15, avgSolid));
    const limit = BOX_HALF_SIZE - blockRadius;

    if (this.solidCenterX < -limit) {
      this.solidCenterX = -limit;
      this.solidVelX = Math.max(0, -this.solidVelX * 0.15);
    } else if (this.solidCenterX > limit) {
      this.solidCenterX = limit;
      this.solidVelX = Math.min(0, -this.solidVelX * 0.15);
    }

    if (this.solidCenterY < -limit) {
      this.solidCenterY = -limit;
      this.solidVelY = Math.max(0, -this.solidVelY * 0.1);
    } else if (this.solidCenterY > limit) {
      this.solidCenterY = limit;
      this.solidVelY = Math.min(0, -this.solidVelY * 0.1);
    }

    if (this.solidCenterZ < -limit) {
      this.solidCenterZ = -limit;
      this.solidVelZ = Math.max(0, -this.solidVelZ * 0.15);
    } else if (this.solidCenterZ > limit) {
      this.solidCenterZ = limit;
      this.solidVelZ = Math.min(0, -this.solidVelZ * 0.15);
    }
  }

  private stepParcelsMechanics(
    dt: number,
    airDensity: number,
    bounds: ReturnType<typeof getPhaseBoundariesC>
  ): void {
    const props = this.material.properties!;
    const count = this.activeCount;
    const pressureAtm = this.pressurePa / ATM_IN_PA;
    const tempSpan = Math.max(10, bounds.boilingC - bounds.meltingC);

    for (let i = 0; i < count; i++) {
      const phi = this.phaseValue[i];
      const tLocal = this.tempC[i];
      let px = this.posX[i];
      let py = this.posY[i];
      let pz = this.posZ[i];
      let vx = this.velX[i];
      let vy = this.velY[i];
      let vz = this.velZ[i];

      const tempK = Math.max(1, tLocal + 273.15);
      const thermalNoiseScale = Math.max(0.018, Math.sqrt(tempK / 300) * 0.045);

      if (phi < 0.5) {
        const cosX = Math.cos(this.solidSpinX);
        const sinX = Math.sin(this.solidSpinX);
        const cosZ = Math.cos(this.solidSpinZ);
        const sinZ = Math.sin(this.solidSpinZ);

        const rx = this.restX[i];
        const ry = this.restY[i];
        const rz = this.restZ[i];

        const y1 = ry * cosX - rz * sinX;
        const z1 = ry * sinX + rz * cosX;
        const x2 = rx * cosZ - y1 * sinZ;
        const y2 = rx * sinZ + y1 * cosZ;

        const targetX = this.solidCenterX + x2;
        const targetY = this.solidCenterY + y2;
        const targetZ = this.solidCenterZ + z1;

        const springK = 28.0 * (1 - phi);
        vx = (targetX - px) * springK + gaussianRandom() * thermalNoiseScale * 0.45;
        vy = (targetY - py) * springK + gaussianRandom() * thermalNoiseScale * 0.45;
        vz = (targetZ - pz) * springK + gaussianRandom() * thermalNoiseScale * 0.45;

        this.wallStick[i] = Math.max(0, this.wallStick[i] - dt * 0.5);
      } else if (phi < 1.5) {
        const liquidMaturity = Math.max(0, Math.min(1, (tLocal - bounds.meltingC) / tempSpan));
        const dynamicViscosity = props.liquidViscosity * (1.8 - 0.8 * liquidMaturity);

        let pressX = 0;
        let pressY = 0;
        let pressZ = 0;
        let viscX = 0;
        let viscY = 0;
        let viscZ = 0;

        this.grid.forEachNeighbor(px, py, pz, (j) => {
          if (i === j || this.phaseValue[j] >= 1.6) return;
          const dx = px - this.posX[j];
          const dy = py - this.posY[j];
          const dz = pz - this.posZ[j];
          const dist = Math.hypot(dx, dy, dz);
          const h = 0.16;
          if (dist > 1e-4 && dist < h) {
            const w = 1 - dist / h;
            const repulse = w * w * 18.0;
            pressX += (dx / dist) * repulse;
            pressY += (dy / dist) * repulse;
            pressZ += (dz / dist) * repulse;

            const viscWeight = w * dynamicViscosity * 6.5;
            viscX += (this.velX[j] - vx) * viscWeight;
            viscY += (this.velY[j] - vy) * viscWeight;
            viscZ += (this.velZ[j] - vz) * viscWeight;
          }
        });

        const stickDamp = 1 - this.wallStick[i] * 0.85;
        vx += (this.gravityLocalX * 0.65 * stickDamp + pressX + viscX + gaussianRandom() * thermalNoiseScale * 0.85) * dt;
        vy += (this.gravityLocalY * 0.65 * stickDamp + pressY + viscY + gaussianRandom() * thermalNoiseScale * 0.85) * dt;
        vz += (this.gravityLocalZ * 0.65 * stickDamp + pressZ + viscZ + gaussianRandom() * thermalNoiseScale * 0.85) * dt;

        const fluidDrag = Math.max(0.75, 1 - (0.8 + dynamicViscosity * 4.5) * dt);
        vx *= fluidDrag;
        vy *= fluidDrag;
        vz *= fluidDrag;

        if (this.wallStick[i] > 0) {
          this.wallStick[i] = Math.max(0, this.wallStick[i] - dt * (0.28 / Math.max(0.2, props.wallWetting)));
        }
      } else {
        const isPlasma = phi > 2.15;
        const ionization = Math.max(0, Math.min(1, phi - 2.0));

        // Al disociarse en fragmentos más ligeros, la masa molar efectiva disminuye
        const effectiveMolarMass =
          props.molarMassKgMol / (1 + this.dissociationValue[i] * 0.45);
        const gasDensity = computeGasDensityKgM3(effectiveMolarMass, tLocal, this.pressurePa);
        const buoyancyRatio = Math.max(-2.5, Math.min(2.5, 1 - airDensity / Math.max(0.01, gasDensity)));

        const buoyancyScale = isPlasma ? 0.04 : 0.35;
        const accelX = this.gravityLocalX * buoyancyRatio * buoyancyScale;
        const accelY = this.gravityLocalY * buoyancyRatio * buoyancyScale;
        const accelZ = this.gravityLocalZ * buoyancyRatio * buoyancyScale;

        const diffusionKick =
          (0.65 + Math.sqrt(tempK / 273.15) * 0.55 + ionization * 1.75) /
          (0.6 + 0.4 * Math.sqrt(pressureAtm));

        vx += (accelX + gaussianRandom() * diffusionKick * 2.2) * dt;
        vy += (accelY + gaussianRandom() * diffusionKick * 2.2) * dt;
        vz += (accelZ + gaussianRandom() * diffusionKick * 2.2) * dt;

        // Colisión elástica con moléculas de aire cercanas
        for (let a = 0; a < AIR_MOLECULE_COUNT; a++) {
          const dx = px - this.airPosX[a];
          const dy = py - this.airPosY[a];
          const dz = pz - this.airPosZ[a];
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > 1e-6 && d2 < 0.0085) {
            const dist = Math.sqrt(d2);
            const nx = dx / dist;
            const ny = dy / dist;
            const nz = dz / dist;
            const impulse = 0.45;
            vx += nx * impulse;
            vy += ny * impulse;
            vz += nz * impulse;
            this.airVelX[a] -= nx * impulse;
            this.airVelY[a] -= ny * impulse;
            this.airVelZ[a] -= nz * impulse;
          }
        }

        if (isPlasma) {
          vx -= px * ionization * 1.4 * dt;
          vy -= py * ionization * 1.4 * dt;
          vz -= pz * ionization * 1.4 * dt;
        }

        const gasDrag = Math.max(0.82, 1 - (0.45 + 0.25 * pressureAtm) * dt);
        vx *= gasDrag;
        vy *= gasDrag;
        vz *= gasDrag;
        this.wallStick[i] = 0;
      }

      px += vx * dt;
      py += vy * dt;
      pz += vz * dt;

      const margin = 0.04;
      const bound = BOX_HALF_SIZE - margin;
      const restitution = phi >= 1.5 ? 0.92 : 0.12;

      if (px < -bound) {
        px = -bound;
        vx = Math.abs(vx) * restitution;
        this.maybeSpawnWallTrace(i, -BOX_HALF_SIZE, py, pz, 1, 0, 0, dt);
      } else if (px > bound) {
        px = bound;
        vx = -Math.abs(vx) * restitution;
        this.maybeSpawnWallTrace(i, BOX_HALF_SIZE, py, pz, -1, 0, 0, dt);
      }

      if (py < -bound) {
        py = -bound;
        vy = Math.abs(vy) * restitution;
        this.maybeSpawnWallTrace(i, px, -BOX_HALF_SIZE, pz, 0, 1, 0, dt);
      } else if (py > bound) {
        py = bound;
        vy = -Math.abs(vy) * restitution;
        this.maybeSpawnWallTrace(i, px, BOX_HALF_SIZE, pz, 0, -1, 0, dt);
      }

      if (pz < -bound) {
        pz = -bound;
        vz = Math.abs(vz) * restitution;
        this.maybeSpawnWallTrace(i, px, py, -BOX_HALF_SIZE, 0, 0, 1, dt);
      } else if (pz > bound) {
        pz = bound;
        vz = -Math.abs(vz) * restitution;
        this.maybeSpawnWallTrace(i, px, py, BOX_HALF_SIZE, 0, 0, -1, dt);
      }

      this.posX[i] = px;
      this.posY[i] = py;
      this.posZ[i] = pz;
      this.velX[i] = vx;
      this.velY[i] = vy;
      this.velZ[i] = vz;
    }
  }

  private maybeSpawnWallTrace(
    parcelIdx: number,
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    dt: number
  ): void {
    const props = this.material.properties;
    if (!props || props.wallWetting < 0.6) return;

    const phi = this.phaseValue[parcelIdx];
    if (phi < 0.65 || phi > 1.35) return;

    const speed = Math.hypot(this.velX[parcelIdx], this.velY[parcelIdx], this.velZ[parcelIdx]);
    if (speed < 0.12) return;

    this.traceSpawnTimer += dt;
    if (this.traceSpawnTimer < 0.04) return;
    this.traceSpawnTimer = 0;

    if (this.wallTraces.length >= MAX_WALL_TRACES) {
      this.wallTraces.shift();
    }

    const t = this.tempC[parcelIdx];
    const bb = computeBlackbodyEmission(t);

    this.wallTraces.push({
      x: x + nx * 0.008,
      y: y + ny * 0.008,
      z: z + nz * 0.008,
      normalX: nx,
      normalY: ny,
      normalZ: nz,
      radius: 0.045 + Math.random() * 0.035,
      solidFraction: 0,
      temperatureC: t,
      incandescenceColor: bb ? bb.color : null,
      incandescenceIntensity: bb ? bb.intensity : 0,
    });
  }

  private updateWallTraces(dt: number): void {
    const props = this.material.properties;
    if (!props || this.wallTraces.length === 0) return;

    const bounds = getPhaseBoundariesC(this.material, this.pressurePa / ATM_IN_PA);

    for (let i = this.wallTraces.length - 1; i >= 0; i--) {
      const tr = this.wallTraces[i];
      tr.temperatureC += (this.targetTempC - tr.temperatureC) * Math.min(1, dt * props.thermalConductivity * 1.8);

      if (tr.temperatureC < bounds.meltingC) {
        tr.solidFraction = Math.min(1, tr.solidFraction + dt * props.crystallizationRate);
      } else {
        tr.solidFraction = Math.max(0, tr.solidFraction - dt * 0.8);
      }

      const bb = computeBlackbodyEmission(tr.temperatureC);
      tr.incandescenceColor = bb ? bb.color : null;
      tr.incandescenceIntensity = bb ? bb.intensity : 0;
    }
  }

  /**
   * Actualiza la cinética, ionización y captura de electrones (O-) de las
   * moléculas del aire de fondo (N2 / O2) dentro de la caja.
   */
  private stepAirMolecules(dt: number): void {
    const pressureAtm = this.pressurePa / ATM_IN_PA;
    const tempK = Math.max(10, this.targetTempC + 273.15);
    const airPlasma = computeAirIonizationState(this.targetTempC, pressureAtm);
    const speedScale = Math.sqrt(tempK / 293.15) * (0.85 + airPlasma.ionization * 0.75);
    const bound = BOX_HALF_SIZE - 0.05;

    for (let i = 0; i < AIR_MOLECULE_COUNT; i++) {
      this.airIonization[i] += (airPlasma.ionization - this.airIonization[i]) * Math.min(1, dt * 3.0);

      if (this.airIonization[i] > 0.12) {
        this.airChargeState[i] = this.airAffinityRoll[i] < airPlasma.anionFraction ? -1 : 1;
      } else {
        this.airChargeState[i] = 0;
      }

      this.airVelX[i] += gaussianRandom() * speedScale * dt;
      this.airVelY[i] += gaussianRandom() * speedScale * dt;
      this.airVelZ[i] += gaussianRandom() * speedScale * dt;

      const vMag = Math.hypot(this.airVelX[i], this.airVelY[i], this.airVelZ[i]);
      const maxV = speedScale * 1.85;
      if (vMag > maxV) {
        const s = maxV / vMag;
        this.airVelX[i] *= s;
        this.airVelY[i] *= s;
        this.airVelZ[i] *= s;
      }

      this.airPosX[i] += this.airVelX[i] * dt;
      this.airPosY[i] += this.airVelY[i] * dt;
      this.airPosZ[i] += this.airVelZ[i] * dt;

      if (this.airPosX[i] < -bound) {
        this.airPosX[i] = -bound;
        this.airVelX[i] = Math.abs(this.airVelX[i]);
      } else if (this.airPosX[i] > bound) {
        this.airPosX[i] = bound;
        this.airVelX[i] = -Math.abs(this.airVelX[i]);
      }

      if (this.airPosY[i] < -bound) {
        this.airPosY[i] = -bound;
        this.airVelY[i] = Math.abs(this.airVelY[i]);
      } else if (this.airPosY[i] > bound) {
        this.airPosY[i] = bound;
        this.airVelY[i] = -Math.abs(this.airVelY[i]);
      }

      if (this.airPosZ[i] < -bound) {
        this.airPosZ[i] = -bound;
        this.airVelZ[i] = Math.abs(this.airVelZ[i]);
      } else if (this.airPosZ[i] > bound) {
        this.airPosZ[i] = bound;
        this.airVelZ[i] = -Math.abs(this.airVelZ[i]);
      }
    }
  }

  public getTelemetry(): SimulationTelemetry {
    const pressureAtm = this.pressurePa / ATM_IN_PA;
    const airDensityKgM3 = computeAirDensityKgM3(this.targetTempC, this.pressurePa);

    let airIonAcc = 0;
    for (let a = 0; a < AIR_MOLECULE_COUNT; a++) {
      airIonAcc += this.airIonization[a];
    }
    const airIonizationFraction = airIonAcc / AIR_MOLECULE_COUNT;

    if (this.material.id === NO_MATERIAL.id || !this.material.properties) {
      return {
        primaryState: airIonizationFraction > 0.35 ? 'plasma' : 'gas',
        solidRatio: 0,
        liquidRatio: 0,
        gasRatio: 1 - airIonizationFraction,
        plasmaRatio: airIonizationFraction,
        temperatureK: this.targetTempC + 273.15,
        pressureAtm,
        incandescenceColor: null,
        incandescenceIntensity: 0,
        averageTempC: this.targetTempC,
        airDensityKgM3,
        gasDensityKgM3: airDensityKgM3,
        ionizationFraction: airIonizationFraction,
        dissociationFraction: airIonizationFraction,
        cationRatio: airIonizationFraction * 0.88,
        anionRatio: airIonizationFraction * 0.12,
        freeElectronRatio: airIonizationFraction * 0.76,
        airIonizationFraction,
        activeParcelCount: 0,
        hasDroppedIn: true,
      };
    }

    const count = this.activeCount;
    let solidAcc = 0;
    let liquidAcc = 0;
    let gasAcc = 0;
    let plasmaAcc = 0;
    let tempAcc = 0;
    let dissocAcc = 0;
    let cationCount = 0;
    let anionCount = 0;

    for (let i = 0; i < count; i++) {
      const phi = this.phaseValue[i];
      tempAcc += this.tempC[i];
      dissocAcc += this.dissociationValue[i];

      if (this.chargeState[i] === 1) cationCount++;
      else if (this.chargeState[i] === -1) anionCount++;

      if (phi <= 1.0) {
        solidAcc += 1 - phi;
        liquidAcc += phi;
      } else if (phi <= 2.0) {
        liquidAcc += 2 - phi;
        gasAcc += phi - 1;
      } else {
        gasAcc += 3 - phi;
        plasmaAcc += phi - 2;
      }
    }

    const solidRatio = solidAcc / count;
    const liquidRatio = liquidAcc / count;
    const gasRatio = gasAcc / count;
    const plasmaRatio = plasmaAcc / count;
    const averageTempC = tempAcc / count;
    const dissociationFraction = dissocAcc / count;
    const cationRatio = cationCount / count;
    const anionRatio = anionCount / count;
    // Conservación de carga: cada anión captura un electrón liberado por un catión
    const freeElectronRatio = Math.max(0, cationRatio - anionRatio);

    let primaryState: MatterState = 'solid';
    let maxRatio = solidRatio;
    if (liquidRatio > maxRatio) {
      maxRatio = liquidRatio;
      primaryState = 'liquid';
    }
    if (gasRatio > maxRatio) {
      maxRatio = gasRatio;
      primaryState = 'gas';
    }
    if (plasmaRatio > maxRatio) {
      primaryState = 'plasma';
    }

    const condensedFraction = solidRatio + liquidRatio;
    const bb = condensedFraction > 0.05 ? computeBlackbodyEmission(averageTempC) : null;
    const gasDensityKgM3 = computeGasDensityKgM3(
      this.material.properties.molarMassKgMol,
      averageTempC,
      this.pressurePa
    );

    return {
      primaryState,
      solidRatio,
      liquidRatio,
      gasRatio,
      plasmaRatio,
      temperatureK: averageTempC + 273.15,
      pressureAtm,
      incandescenceColor: bb ? bb.color : null,
      incandescenceIntensity: bb ? bb.intensity * condensedFraction : 0,
      averageTempC,
      airDensityKgM3,
      gasDensityKgM3,
      ionizationFraction: plasmaRatio,
      dissociationFraction,
      cationRatio,
      anionRatio,
      freeElectronRatio,
      airIonizationFraction,
      activeParcelCount: count,
      hasDroppedIn: this.dropProgress >= 0.99,
    };
  }
}