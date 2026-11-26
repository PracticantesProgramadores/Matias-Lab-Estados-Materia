import { computeElectronCaptureAnionFraction, type PhaseBoundariesC } from '@/lib/thermodynamics';
import { BOX_HALF_SIZE, type SimulationState } from '../SimulationState';

/**
 * Resuelve la transferencia de calor pared-parcela y entre parcelas vecinas,
 * los cambios de fase continuos (phi) con calor latente, la disociación molecular,
 * la ionización plasmática, la asignación de carga y el reanclaje al cristalizar.
 */
export class ParcelThermodynamicsModule {
  private readonly state: SimulationState;

  constructor(state: SimulationState) {
    this.state = state;
  }

  public step(dt: number, bounds: PhaseBoundariesC, pressureAtm: number): void {
    const props = this.state.material.properties;
    if (!props) return;

    const count = this.state.activeCount;
    const pressureHeatFactor = 0.65 + 0.35 * Math.sqrt(pressureAtm);
    const wallHeatTransferRate = props.thermalConductivity * 1.45 * pressureHeatFactor;
    const neighborConductivity = props.thermalConductivity * 2.2;

    for (let i = 0; i < count; i++) {
      const px = this.state.posX[i];
      const py = this.state.posY[i];
      const pz = this.state.posZ[i];

      const distToWall =
        BOX_HALF_SIZE - Math.max(Math.abs(px), Math.abs(py), Math.abs(pz));
      const boundaryExposure = 0.35 + 0.65 * Math.exp(-Math.max(0, distToWall) * 3.2);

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

      const dT =
        (deltaTEnv * wallHeatTransferRate * boundaryExposure +
          (neighborCount > 0 ? (neighborDiff / neighborCount) * neighborConductivity : 0)) *
        (dt / props.specificHeatFactor);

      this.updateParcel(i, dT, dt, bounds, pressureAtm);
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

    const thermalDrive = Math.min(8.0, Math.abs(this.state.targetTempC - t) / 18 + 0.35);

    if (bounds.sublimatesDirectly) {
      if (t > bounds.sublimationC && phi < 2.0) {
        const latentRate = (thermalDrive * dt) / props.latentHeatVaporization;
        phi = Math.min(2.0, phi + latentRate * 2.0);
        t = bounds.sublimationC + (t - bounds.sublimationC) * 0.25;
      } else if (t < bounds.sublimationC && phi > 0.0) {
        const isNearWall =
          BOX_HALF_SIZE -
            Math.max(
              Math.abs(this.state.posX[i]),
              Math.abs(this.state.posY[i]),
              Math.abs(this.state.posZ[i])
            ) <
          0.18;
        const wallBoost = isNearWall ? 1.8 : 0.9;
        const latentRate = (thermalDrive * wallBoost * dt) / props.latentHeatVaporization;
        const prevPhi = phi;
        phi = Math.max(0.0, phi - latentRate * 2.0);
        if (prevPhi >= 0.5 && phi < 0.5) {
          this.state.restX[i] = this.state.posX[i] - this.state.solidCenterX;
          this.state.restY[i] = this.state.posY[i] - this.state.solidCenterY;
          this.state.restZ[i] = this.state.posZ[i] - this.state.solidCenterZ;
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
          this.state.restX[i] = this.state.posX[i] - this.state.solidCenterX;
          this.state.restY[i] = this.state.posY[i] - this.state.solidCenterY;
          this.state.restZ[i] = this.state.posZ[i] - this.state.solidCenterZ;
        }
      }

      if (t > bounds.boilingC && phi >= 0.95 && phi < 2.0) {
        const latentRate = (thermalDrive * dt) / props.latentHeatVaporization;
        phi = Math.min(2.0, phi + latentRate);
        t = bounds.boilingC + (t - bounds.boilingC) * 0.3;
      } else if (t < bounds.boilingC && phi > 1.0 && phi <= 2.2) {
        const isNearBoundary =
          BOX_HALF_SIZE -
            Math.max(
              Math.abs(this.state.posX[i]),
              Math.abs(this.state.posY[i]),
              Math.abs(this.state.posZ[i])
            ) <
          0.2;
        const surfaceNucleation = isNearBoundary ? 2.1 : 0.85;
        const latentRate = (thermalDrive * surfaceNucleation * dt) / props.latentHeatVaporization;
        phi = Math.max(1.0, phi - latentRate);
        if (isNearBoundary && phi < 1.6) {
          this.state.wallStick[i] = Math.min(1, this.state.wallStick[i] + dt * 2.5);
        }
      }
    }

    let targetDissociation = 0;
    if (props.molecularStructure === 'monoatomic') {
      targetDissociation = phi >= 1.75 ? Math.min(1, (phi - 1.75) / 0.25) : 0;
    } else if (t > bounds.dissociationStartC && phi >= 1.5) {
      const span = Math.max(150, bounds.dissociationFullC - bounds.dissociationStartC);
      targetDissociation = Math.min(1, (t - bounds.dissociationStartC) / span);
    }
    this.state.dissociationValue[i] +=
      (targetDissociation - this.state.dissociationValue[i]) * Math.min(1, dt * 3.0);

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
      this.state.chargeState[i] = this.state.chargeAffinityRoll[i] < anionProb ? -1 : 1;
    } else {
      this.state.chargeState[i] = 0;
    }

    this.state.tempC[i] = Math.max(-273.15, t);
    this.state.phaseValue[i] = phi;
    this.state.latentProgress[i] = phi - Math.floor(phi);
  }
}