import {
  computeChargeBalanceRatios,
  computeElectronCaptureAnionFraction,
  type PhaseBoundariesC,
} from '@/lib/thermodynamics';
import { BOX_HALF_SIZE, type SimulationState } from '../SimulationState';

/**
 * Duración base del plateau de calor latente bajo conducción térmica extrema (en s de simulación).
 * Garantiza un mínimo > 1,05 s por etapa (visible en > 60 fotogramas) y total <= 5,0 s
 * para vaporización completa e ionización completa en todos los compuestos.
 */
const BASE_LATENT_PLATEAU_SEC = 1.32;
const BASE_IONIZATION_RAMP_SEC = 1.38;

/**
 * Factor de conducción térmica adimensional acotado según el exceso de temperatura
 * respecto al punto de transición: ~1,0 en saltos extremos y proporcional (sin colas
 * infinitas) para cambios pequeños.
 */
function computeDidacticThermalDrive(deltaTFromBoundary: number): number {
  const absDelta = Math.abs(deltaTFromBoundary);
  return 0.28 + 0.72 * (absDelta / (absDelta + 160));
}

export class ParcelThermodynamicsModule {
  private readonly state: SimulationState;

  constructor(state: SimulationState) {
    this.state = state;
  }

  public step(bounds: PhaseBoundariesC, pressureAtm: number): void {
    const props = this.state.material.properties;
    if (!props) return;

    const dt = this.state.clock.deltaSeconds;
    if (dt <= 0) return;

    const count = this.state.activeCount;
    const pressureHeatFactor = 0.72 + 0.28 * Math.sqrt(Math.min(4, pressureAtm));

    // Difusividad térmica normalizada para escala didáctica conservando orden relativo entre compuestos
    const rawDiffusivity =
      props.thermalConductivity / Math.max(0.2, props.specificHeatFactor);
    const diffusivityRatio = Math.max(0.65, Math.min(1.55, 0.75 + rawDiffusivity * 0.35));

    const baseSensibleRate = 2.45 * diffusivityRatio * pressureHeatFactor;
    const neighborConductivity = 1.65 * diffusivityRatio;
    const linearTailFloor = 5.5 * diffusivityRatio;

    for (let i = 0; i < count; i++) {
      const px = this.state.posX[i];
      const py = this.state.posY[i];
      const pz = this.state.posZ[i];

      const distToWall =
        BOX_HALF_SIZE - Math.max(Math.abs(px), Math.abs(py), Math.abs(pz));
      const boundaryExposure = 0.62 + 0.38 * Math.exp(-Math.max(0, distToWall) * 3.0);

      const tCurr = this.state.tempC[i];
      const deltaTEnv = this.state.targetTempC - tCurr;

      let neighborDiff = 0;
      let neighborCount = 0;
      this.state.grid.forEachNeighbor(px, py, pz, (j) => {
        if (i === j) return;
        const dx = this.state.posX[j] - px;
        const dy = this.state.posY[j] - py;
        const dz = this.state.posZ[j] - pz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < 0.09) {
          neighborDiff += this.state.tempC[j] - tCurr;
          neighborCount++;
        }
      });

      const kEff = baseSensibleRate * boundaryExposure;
      const expStep = deltaTEnv * (1 - Math.exp(-kEff * dt));
      const linearStep =
        Math.abs(deltaTEnv) > 1e-4
          ? Math.sign(deltaTEnv) * Math.min(Math.abs(deltaTEnv), linearTailFloor * dt)
          : 0;

      // Evita sobrepaso mientras elimina colas asintóticas en saltos pequeños
      const envStep =
        deltaTEnv >= 0
          ? Math.min(deltaTEnv, expStep + linearStep)
          : Math.max(deltaTEnv, expStep + linearStep);

      const neighborStep =
        neighborCount > 0
          ? (neighborDiff / neighborCount) * neighborConductivity * dt
          : 0;

      this.updateParcel(i, envStep + neighborStep, dt, bounds, pressureAtm);
    }
  }

  private updateParcel(
    i: number,
    dT: number,
    dt: number,
    bounds: PhaseBoundariesC,
    pressureAtm: number
  ): void {
    const props = this.state.material.properties!;
    let t = this.state.tempC[i] + dT;
    let phi = this.state.phaseValue[i];

    // Pesos relativos de calor latente acotados para escala didáctica uniforme
    const fusionLatentWeight = Math.max(
      0.8,
      Math.min(1.22, 0.85 + props.latentHeatFusion / 80)
    );
    const vaporLatentWeight = Math.max(
      0.82,
      Math.min(1.25, 0.88 + props.latentHeatVaporization / 140)
    );

    if (bounds.sublimatesDirectly) {
      // Sublimación (Sólido -> Gas) y Deposición directa (Gas -> Sólido) sin fase líquida
      const drive = computeDidacticThermalDrive(this.state.targetTempC - bounds.sublimationC);
      const subPlateauSec = BASE_LATENT_PLATEAU_SEC * 1.12 * vaporLatentWeight;

      if (t > bounds.sublimationC && phi < 2.0) {
        const dPhi = (2.0 * drive * dt) / subPlateauSec;
        phi = Math.min(2.0, phi + dPhi);
        t = bounds.sublimationC + (t - bounds.sublimationC) * 0.14;
      } else if (t < bounds.sublimationC && phi > 0.0) {
        const isNearWall =
          BOX_HALF_SIZE -
            Math.max(
              Math.abs(this.state.posX[i]),
              Math.abs(this.state.posY[i]),
              Math.abs(this.state.posZ[i])
            ) <
          0.2;
        const wallNucleationBoost = isNearWall ? 1.15 : 0.92;
        const dPhi = (2.0 * drive * wallNucleationBoost * dt) / subPlateauSec;
        const prevPhi = phi;
        phi = Math.max(0.0, phi - dPhi);
        t = bounds.sublimationC + (t - bounds.sublimationC) * 0.14;

        // Reancla la coordenada cristalina al cruzar phi = 1,0 hacia sólido
        if (prevPhi >= 1.0 && phi < 1.0) {
          this.state.restX[i] = this.state.posX[i] - this.state.solidCenterX;
          this.state.restY[i] = this.state.posY[i] - this.state.solidCenterY;
          this.state.restZ[i] = this.state.posZ[i] - this.state.solidCenterZ;
        }
      }
    } else {
      // Régimen estándar con fase líquida (P >= P_triple)
      const meltDrive = computeDidacticThermalDrive(this.state.targetTempC - bounds.meltingC);
      const meltPlateauSec = BASE_LATENT_PLATEAU_SEC * fusionLatentWeight;

      if (t > bounds.meltingC && phi < 1.0) {
        const dPhi = (meltDrive * dt) / meltPlateauSec;
        phi = Math.min(1.0, phi + dPhi);
        t = bounds.meltingC + (t - bounds.meltingC) * 0.14;
      } else if (t < bounds.meltingC && phi > 0.0 && phi <= 1.2) {
        const crystFactor = Math.max(0.85, Math.min(1.2, 0.9 + props.crystallizationRate * 0.25));
        const dPhi = (meltDrive * crystFactor * dt) / meltPlateauSec;
        const prevPhi = phi;
        phi = Math.max(0.0, phi - dPhi);
        t = bounds.meltingC + (t - bounds.meltingC) * 0.14;

        if (prevPhi >= 0.5 && phi < 0.5) {
          this.state.restX[i] = this.state.posX[i] - this.state.solidCenterX;
          this.state.restY[i] = this.state.posY[i] - this.state.solidCenterY;
          this.state.restZ[i] = this.state.posZ[i] - this.state.solidCenterZ;
        }
      }

      const boilDrive = computeDidacticThermalDrive(this.state.targetTempC - bounds.boilingC);
      const boilPlateauSec = BASE_LATENT_PLATEAU_SEC * vaporLatentWeight;

      if (t > bounds.boilingC && phi >= 0.98 && phi < 2.0) {
        const dPhi = (boilDrive * dt) / boilPlateauSec;
        phi = Math.min(2.0, phi + dPhi);
        t = bounds.boilingC + (t - bounds.boilingC) * 0.14;
      } else if (t < bounds.boilingC && phi > 1.0 && phi <= 2.2) {
        const isNearBoundary =
          BOX_HALF_SIZE -
            Math.max(
              Math.abs(this.state.posX[i]),
              Math.abs(this.state.posY[i]),
              Math.abs(this.state.posZ[i])
            ) <
          0.22;
        const surfaceNucleation = isNearBoundary ? 1.18 : 0.92;
        const dPhi = (boilDrive * surfaceNucleation * dt) / boilPlateauSec;
        phi = Math.max(1.0, phi - dPhi);
        t = bounds.boilingC + (t - bounds.boilingC) * 0.14;
        if (isNearBoundary && phi < 1.6) {
          this.state.wallStick[i] = Math.min(1, this.state.wallStick[i] + dt * 2.5);
        }
      }
    }

    // Disociación molecular
    let targetDissociation = 0;
    if (props.molecularStructure === 'monoatomic') {
      targetDissociation = phi >= 1.75 ? Math.min(1, (phi - 1.75) / 0.25) : 0;
    } else if (t > bounds.dissociationStartC && phi >= 1.5) {
      const span = Math.max(150, bounds.dissociationFullC - bounds.dissociationStartC);
      targetDissociation = Math.min(1, (t - bounds.dissociationStartC) / span);
    }
    this.state.dissociationValue[i] +=
      (targetDissociation - this.state.dissociationValue[i]) * Math.min(1, dt * 3.5);

    // Ionización plasmática y desionización con escala temporal didáctica
    const ionDrive = computeDidacticThermalDrive(this.state.targetTempC - bounds.plasmaStartC);
    if (t >= bounds.plasmaStartC && phi >= 1.95) {
      const span = Math.max(500, bounds.plasmaFullC - bounds.plasmaStartC);
      const thermalIonCeiling = 2.0 + Math.min(1.0, (t - bounds.plasmaStartC) / span);
      const maxAdvance = (ionDrive * dt) / BASE_IONIZATION_RAMP_SEC;
      if (phi < thermalIonCeiling) {
        phi = Math.min(thermalIonCeiling, phi + maxAdvance);
      } else {
        phi = Math.max(thermalIonCeiling, phi - maxAdvance);
      }
    } else if (t < bounds.plasmaStartC && phi > 2.0) {
      const deionStep = (ionDrive * dt) / BASE_IONIZATION_RAMP_SEC;
      phi = Math.max(2.0, phi - deionStep);
    }

    // Ponderación de carga proporcional al grado de ionización y captura electrónica
    if (phi > 2.02) {
      const ionDegree = Math.max(0, Math.min(1, phi - 2.0));
      const anionProb = computeElectronCaptureAnionFraction(
        props.electronAffinityEv,
        props.maxAnionFraction,
        t,
        pressureAtm,
        bounds.plasmaStartC
      );
      const { cationRatio, anionRatio } = computeChargeBalanceRatios(ionDegree, anionProb);
      const roll = this.state.chargeAffinityRoll[i];
      if (roll < anionRatio) {
        this.state.chargeState[i] = -1;
      } else if (roll < anionRatio + cationRatio) {
        this.state.chargeState[i] = 1;
      } else {
        this.state.chargeState[i] = 0;
      }
    } else {
      this.state.chargeState[i] = 0;
    }

    this.state.tempC[i] = Math.max(-273.15, t);
    this.state.phaseValue[i] = phi;
    this.state.latentProgress[i] = phi - Math.floor(phi);
  }
}

export default ParcelThermodynamicsModule;