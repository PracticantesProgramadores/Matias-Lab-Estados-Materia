import { NO_MATERIAL, type Material } from '@/data/materials';
import {
  computeChargeBalanceRatios,
  computeElectronCaptureAnionFraction,
  getPhaseBoundariesC,
} from '@/lib/thermodynamics';
import { ATM_IN_PA } from '@/lib/units';
import { BOX_HALF_SIZE, MAX_PARCEL_COUNT, type SimulationState } from '../SimulationState';
import { gaussianRandom, type RngFn } from '../simulationUtils';

/**
 * Configura el estado inicial de las parcelas, el bloque sólido y la animación
 * de caída al seleccionar o reiniciar un compuesto en la cámara.
 */
export class MaterialSetupModule {
  private readonly state: SimulationState;
  private readonly rng: RngFn;

  constructor(state: SimulationState, rng: RngFn = Math.random) {
    this.state = state;
    this.rng = rng;
  }

  public getMaterial(): Material {
    return this.state.material;
  }

  public setMaterial(material: Material, withDropAnimation = true): void {
    this.state.material = material;
    this.state.wallTraces.length = 0;
    this.state.shapeSeed = Math.floor(this.rng() * 100000) + 1;
    this.state.solidSpinX = 0;
    this.state.solidSpinZ = 0;
    this.state.airTempC = this.state.targetTempC;

    if (material.id === NO_MATERIAL.id || !material.properties) {
      return;
    }

    const props = material.properties;
    const pressureAtm = this.state.pressurePa / ATM_IN_PA;
    const bounds = getPhaseBoundariesC(material, pressureAtm);

    let initialPhase = 0;
    if (this.state.targetTempC >= bounds.plasmaStartC) {
      const span = Math.max(500, bounds.plasmaFullC - bounds.plasmaStartC);
      initialPhase = 2 + Math.min(1, (this.state.targetTempC - bounds.plasmaStartC) / span);
    } else if (bounds.sublimatesDirectly) {
      initialPhase = this.state.targetTempC > bounds.sublimationC ? 2 : 0;
    } else if (this.state.targetTempC > bounds.boilingC) {
      initialPhase = 2;
    } else if (this.state.targetTempC > bounds.meltingC) {
      initialPhase = 1;
    } else {
      initialPhase = 0;
    }

    const initialDissociation =
      props.molecularStructure === 'monoatomic'
        ? initialPhase >= 1.8
          ? 1
          : 0
        : this.state.targetTempC <= bounds.dissociationStartC
          ? 0
          : Math.min(
              1,
              (this.state.targetTempC - bounds.dissociationStartC) /
                Math.max(100, bounds.dissociationFullC - bounds.dissociationStartC)
            );

    const ionDegree = Math.max(0, Math.min(1, initialPhase - 2.0));
    const anionFraction =
      initialPhase > 2.02
        ? computeElectronCaptureAnionFraction(
            props.electronAffinityEv,
            props.maxAnionFraction,
            this.state.targetTempC,
            pressureAtm,
            bounds.plasmaStartC
          )
        : 0;
    const { cationRatio, anionRatio } = computeChargeBalanceRatios(ionDegree, anionFraction);

    const side = Math.round(Math.cbrt(MAX_PARCEL_COUNT));
    const spacing = 0.115;
    const halfSpan = ((side - 1) * spacing) / 2;

    this.state.dropProgress = initialPhase < 0.5 && withDropAnimation ? 0 : 1;
    const startCenterY =
      initialPhase < 0.5 ? (withDropAnimation ? 0.35 : -BOX_HALF_SIZE + halfSpan + 0.06) : -0.35;

    this.state.solidCenterX = 0;
    this.state.solidCenterY = startCenterY;
    this.state.solidCenterZ = 0;
    this.state.solidVelX = 0;
    this.state.solidVelY = 0;
    this.state.solidVelZ = 0;

    let idx = 0;
    for (let ix = 0; ix < side; ix++) {
      for (let iy = 0; iy < side; iy++) {
        for (let iz = 0; iz < side; iz++) {
          if (idx >= MAX_PARCEL_COUNT) break;

          const rx = ix * spacing - halfSpan;
          const ry = iy * spacing - halfSpan;
          const rz = iz * spacing - halfSpan;

          this.state.restX[idx] = rx;
          this.state.restY[idx] = ry;
          this.state.restZ[idx] = rz;

          if (initialPhase < 0.5) {
            const jitter = material.id === 'hielo-seco' ? 0.022 : 0.01;
            this.state.posX[idx] = this.state.solidCenterX + rx + (this.rng() - 0.5) * jitter;
            this.state.posY[idx] = this.state.solidCenterY + ry + (this.rng() - 0.5) * jitter;
            this.state.posZ[idx] = this.state.solidCenterZ + rz + (this.rng() - 0.5) * jitter;
            this.state.velX[idx] = 0;
            this.state.velY[idx] = 0;
            this.state.velZ[idx] = 0;
          } else if (initialPhase < 1.5) {
            this.state.posX[idx] = (this.rng() * 2 - 1) * 0.65;
            this.state.posY[idx] = -BOX_HALF_SIZE + 0.08 + this.rng() * 0.45;
            this.state.posZ[idx] = (this.rng() * 2 - 1) * 0.65;
            this.state.velX[idx] = (this.rng() - 0.5) * 0.15;
            this.state.velY[idx] = (this.rng() - 0.5) * 0.1;
            this.state.velZ[idx] = (this.rng() - 0.5) * 0.15;
          } else {
            this.state.posX[idx] = (this.rng() * 2 - 1) * (BOX_HALF_SIZE - 0.1);
            this.state.posY[idx] = (this.rng() * 2 - 1) * (BOX_HALF_SIZE - 0.1);
            this.state.posZ[idx] = (this.rng() * 2 - 1) * (BOX_HALF_SIZE - 0.1);
            this.state.velX[idx] = gaussianRandom(this.rng) * 0.8;
            this.state.velY[idx] = gaussianRandom(this.rng) * 0.8;
            this.state.velZ[idx] = gaussianRandom(this.rng) * 0.8;
          }

          this.state.tempC[idx] = this.state.targetTempC + (this.rng() - 0.5) * 1.5;
          this.state.phaseValue[idx] = initialPhase;
          this.state.dissociationValue[idx] = initialDissociation;
          this.state.latentProgress[idx] = initialPhase >= 2 ? Math.max(0, initialPhase - 2) : 0;
          this.state.wallStick[idx] = 0;

          if (initialPhase > 2.02) {
            const roll = this.state.chargeAffinityRoll[idx];
            if (roll < anionRatio) {
              this.state.chargeState[idx] = -1;
            } else if (roll < anionRatio + cationRatio) {
              this.state.chargeState[idx] = 1;
            } else {
              this.state.chargeState[idx] = 0;
            }
          } else {
            this.state.chargeState[idx] = 0;
          }

          idx++;
        }
      }
    }
  }
}