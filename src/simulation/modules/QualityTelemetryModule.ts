import { NO_MATERIAL } from '@/data/materials';
import {
  computeAirDensityKgM3,
  computeAirIonizationState,
  computeBlackbodyEmission,
  computeChargeBalanceRatios,
  computeGasDensityKgM3,
  getPhaseBoundariesC,
} from '@/lib/thermodynamics';
import { ATM_IN_PA } from '@/lib/units';
import type { MatterState, QualityLevel, SimulationTelemetry } from '@/types/lab';
import {
  AIR_MOLECULE_COUNT,
  PARCEL_BUFFER_KEYS,
  QUALITY_COUNTS,
  type SimulationState,
} from '../SimulationState';
import type { RngFn } from '../simulationUtils';

export class QualityTelemetryModule {
  private readonly state: SimulationState;
  private readonly rng: RngFn;

  constructor(state: SimulationState, rng: RngFn = Math.random) {
    this.state = state;
    this.rng = rng;
  }

  public setQuality(level: QualityLevel): void {
    if (this.state.quality === level) return;
    const prevCount = this.state.activeCount;
    const nextCount = QUALITY_COUNTS[level];
    this.state.quality = level;

    if (nextCount > prevCount) {
      for (let i = prevCount; i < nextCount; i++) {
        const src = i % prevCount;
        for (const key of PARCEL_BUFFER_KEYS) {
          if (key === 'posX' || key === 'posY' || key === 'posZ') {
            this.state[key][i] = this.state[key][src] + (this.rng() - 0.5) * 0.04;
          } else {
            this.state[key][i] = this.state[key][src];
          }
        }
      }
    }
    this.state.activeCount = nextCount;
  }

  public getQuality(): QualityLevel {
    return this.state.quality;
  }

  public getActiveCount(): number {
    return this.state.activeCount;
  }

  public getTelemetry(): SimulationTelemetry {
    const pressureAtm = this.state.pressurePa / ATM_IN_PA;
    const airTempC = this.state.airTempC;
    const airDensityKgM3 = computeAirDensityKgM3(airTempC, this.state.pressurePa);

    let airIonAcc = 0;
    for (let a = 0; a < AIR_MOLECULE_COUNT; a++) {
      airIonAcc += this.state.airIonization[a];
    }
    const airIonizationFraction = airIonAcc / AIR_MOLECULE_COUNT;

    if (this.state.material.id === NO_MATERIAL.id || !this.state.material.properties) {
      const airPlasma = computeAirIonizationState(airTempC, pressureAtm);
      const airCharges = computeChargeBalanceRatios(
        airIonizationFraction,
        airPlasma.anionFraction
      );
      return {
        primaryState: airIonizationFraction > 0.35 ? 'plasma' : 'gas',
        solidRatio: 0,
        liquidRatio: 0,
        gasRatio: 1 - airIonizationFraction,
        plasmaRatio: airIonizationFraction,
        temperatureK: airTempC + 273.15,
        pressureAtm,
        incandescenceColor: null,
        incandescenceIntensity: 0,
        averageTempC: airTempC,
        airDensityKgM3,
        gasDensityKgM3: airDensityKgM3,
        ionizationFraction: airIonizationFraction,
        dissociationFraction: airIonizationFraction,
        cationRatio: airCharges.cationRatio,
        anionRatio: airCharges.anionRatio,
        freeElectronRatio: airCharges.freeElectronRatio,
        airIonizationFraction,
        activeParcelCount: 0,
        hasDroppedIn: true,
      };
    }

    const bounds = getPhaseBoundariesC(this.state.material, pressureAtm);
    const count = this.state.activeCount;
    let solidAcc = 0;
    let liquidAcc = 0;
    let gasAcc = 0;
    let plasmaAcc = 0;
    let tempAcc = 0;
    let dissocAcc = 0;
    let cationCount = 0;
    let anionCount = 0;

    for (let i = 0; i < count; i++) {
      const phi = this.state.phaseValue[i];
      tempAcc += this.state.tempC[i];
      dissocAcc += this.state.dissociationValue[i];

      if (this.state.chargeState[i] === 1) cationCount++;
      else if (this.state.chargeState[i] === -1) anionCount++;

      if (bounds.sublimatesDirectly) {
        // Por debajo del punto triple (P < 5,11 atm en CO2) no existe fase líquida
        if (phi <= 2.0) {
          solidAcc += 1 - phi * 0.5;
          gasAcc += phi * 0.5;
        } else {
          gasAcc += 3 - phi;
          plasmaAcc += phi - 2;
        }
      } else if (phi <= 1.0) {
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
      this.state.material.properties.molarMassKgMol,
      averageTempC,
      this.state.pressurePa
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
      hasDroppedIn: this.state.dropProgress >= 0.99,
    };
  }
}