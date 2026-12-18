// src/simulation/modules/AirMoleculesModule.ts
import {
  computeAirIonizationState,
  computeChargeBalanceRatios,
  stepThermalRelaxation,
} from '@/lib/thermodynamics';
import { ATM_IN_PA } from '@/lib/units';
import { AIR_MOLECULE_COUNT, BOX_HALF_SIZE, type SimulationState } from '../SimulationState';
import { gaussianRandom, type RngFn } from '../simulationUtils';

export class AirMoleculesModule {
  private readonly state: SimulationState;
  private readonly rng: RngFn;

  constructor(state: SimulationState, rng: RngFn = Math.random) {
    this.state = state;
    this.rng = rng;
  }

  public init(): void {
    for (let i = 0; i < AIR_MOLECULE_COUNT; i++) {
      this.state.airPosX[i] = (this.rng() * 2 - 1) * (BOX_HALF_SIZE - 0.08);
      this.state.airPosY[i] = (this.rng() * 2 - 1) * (BOX_HALF_SIZE - 0.08);
      this.state.airPosZ[i] = (this.rng() * 2 - 1) * (BOX_HALF_SIZE - 0.08);
      this.state.airVelX[i] = gaussianRandom(this.rng) * 0.9;
      this.state.airVelY[i] = gaussianRandom(this.rng) * 0.9;
      this.state.airVelZ[i] = gaussianRandom(this.rng) * 0.9;
      this.state.airIonization[i] = 0;
      this.state.airChargeState[i] = 0;
      this.state.airAffinityRoll[i] = this.rng();
    }
  }

  public step(): void {
    const dt = this.state.clock.deltaSeconds;
    if (dt <= 0) return;

    const pressureAtm = this.state.pressurePa / ATM_IN_PA;
    const airRelaxRate = 1.65 + 0.45 * Math.sqrt(Math.max(0.01, pressureAtm));
    this.state.airTempC = stepThermalRelaxation(
      this.state.airTempC,
      this.state.targetTempC,
      airRelaxRate,
      dt
    );

    const tempK = Math.max(10, this.state.airTempC + 273.15);
    const airPlasma = computeAirIonizationState(this.state.airTempC, pressureAtm);
    const speedScale = Math.sqrt(tempK / 293.15) * (0.85 + airPlasma.ionization * 0.75);
    const bound = BOX_HALF_SIZE - 0.05;

    for (let i = 0; i < AIR_MOLECULE_COUNT; i++) {
      this.state.airIonization[i] +=
        (airPlasma.ionization - this.state.airIonization[i]) * Math.min(1, dt * 3.0);

      const ion = this.state.airIonization[i];
      if (ion > 0.03) {
        const { cationRatio, anionRatio } = computeChargeBalanceRatios(
          ion,
          airPlasma.anionFraction
        );
        const roll = this.state.airAffinityRoll[i];
        if (roll < anionRatio) {
          this.state.airChargeState[i] = -1;
        } else if (roll < anionRatio + cationRatio) {
          this.state.airChargeState[i] = 1;
        } else {
          this.state.airChargeState[i] = 0;
        }
      } else {
        this.state.airChargeState[i] = 0;
      }

      this.state.airVelX[i] += gaussianRandom(this.rng) * speedScale * dt;
      this.state.airVelY[i] += gaussianRandom(this.rng) * speedScale * dt;
      this.state.airVelZ[i] += gaussianRandom(this.rng) * speedScale * dt;

      const vMag = Math.hypot(
        this.state.airVelX[i],
        this.state.airVelY[i],
        this.state.airVelZ[i]
      );
      const maxV = speedScale * 1.85;
      if (vMag > maxV) {
        const s = maxV / vMag;
        this.state.airVelX[i] *= s;
        this.state.airVelY[i] *= s;
        this.state.airVelZ[i] *= s;
      }

      this.state.airPosX[i] += this.state.airVelX[i] * dt;
      this.state.airPosY[i] += this.state.airVelY[i] * dt;
      this.state.airPosZ[i] += this.state.airVelZ[i] * dt;

      if (this.state.airPosX[i] < -bound) {
        this.state.airPosX[i] = -bound;
        this.state.airVelX[i] = Math.abs(this.state.airVelX[i]);
      } else if (this.state.airPosX[i] > bound) {
        this.state.airPosX[i] = bound;
        this.state.airVelX[i] = -Math.abs(this.state.airVelX[i]);
      }

      if (this.state.airPosY[i] < -bound) {
        this.state.airPosY[i] = -bound;
        this.state.airVelY[i] = Math.abs(this.state.airVelY[i]);
      } else if (this.state.airPosY[i] > bound) {
        this.state.airPosY[i] = bound;
        this.state.airVelY[i] = -Math.abs(this.state.airVelY[i]);
      }

      if (this.state.airPosZ[i] < -bound) {
        this.state.airPosZ[i] = -bound;
        this.state.airVelZ[i] = Math.abs(this.state.airVelZ[i]);
      } else if (this.state.airPosZ[i] > bound) {
        this.state.airPosZ[i] = bound;
        this.state.airVelZ[i] = -Math.abs(this.state.airVelZ[i]);
      }
    }
  }
}