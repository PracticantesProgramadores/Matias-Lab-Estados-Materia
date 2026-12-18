import { ATM_IN_PA } from '@/lib/units';
import type { Material } from '@/data/materials';
import type { MatterState, PhaseRatioState } from '@/types/lab';

export const AIR_MOLAR_MASS_KG_MOL = 0.02897;
export const GAS_CONSTANT_R = 8.31446;
export const AIR_PLASMA_START_C = 9200;
export const AIR_PLASMA_FULL_C = 18500;
export const AIR_OXYGEN_EA_EV = 1.46;

/**
 * Fracción residual de estratificación barométrica por masa molar en equilibrio
 * isotérmico (6 % del contraste de densidad masa-molar).
 */
export const ISOTHERMAL_MOLAR_STRATIFICATION_WEIGHT = 0.06;

export interface PhaseBoundariesC {
  sublimatesDirectly: boolean;
  meltingC: number;
  boilingC: number;
  sublimationC: number;
  dissociationStartC: number;
  dissociationFullC: number;
  plasmaStartC: number;
  plasmaFullC: number;
}

export interface ChargeBalanceRatios {
  cationRatio: number;
  anionRatio: number;
  freeElectronRatio: number;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-6, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Evoluciona gradualmente una temperatura local o del aire hacia la temperatura
 * objetivo mediante relajación exponencial de primer orden.
 */
export function stepThermalRelaxation(
  currentTempC: number,
  targetTempC: number,
  ratePerSec: number,
  dt: number
): number {
  const alpha = 1 - Math.exp(-Math.max(0, ratePerSec) * Math.max(0, dt));
  return currentTempC + (targetTempC - currentTempC) * alpha;
}

/**
 * Calcula las fronteras de transición de fase y disociación térmica (en °C)
 * según la presión (atm). Para compuestos con P_triple > 1 atm (como el CO2:
 * punto triple en 5,11 atm y -56,6 °C; sublimación a 1 atm en -78,5 °C),
 * construye la curva de Clausius-Clapeyron exacta para sublimación y deposición.
 */
export function getPhaseBoundariesC(material: Material, pressureAtm: number): PhaseBoundariesC {
  const props = material.properties;
  if (!props) {
    return {
      sublimatesDirectly: false,
      meltingC: 0,
      boilingC: 100,
      sublimationC: -78.5,
      dissociationStartC: 3000,
      dissociationFullC: 5500,
      plasmaStartC: 5000,
      plasmaFullC: 12000,
    };
  }

  const clampedAtm = Math.max(0.0001, pressureAtm);
  const isCo2 = material.id === 'hielo-seco';
  const tripleP = isCo2 ? 5.11 : Math.max(0.0001, props.triplePointAtm);
  const tripleC = isCo2 ? -56.6 : props.triplePointC;
  const sublimatesDirectly = clampedAtm < tripleP;

  // Curva sólido-líquido por encima del punto triple
  const refMeltP = Math.max(1, tripleP);
  const meltSlope = material.id === 'agua' ? -0.0075 : 0.025;
  const baseMeltC = isCo2 ? tripleC : props.meltingPointC;
  const meltingC = baseMeltC + (clampedAtm - refMeltP) * meltSlope;

  // Curva líquido-vapor por encima del punto triple hasta el punto crítico
  let boilingC: number;
  if (tripleP > 1) {
    const critP = isCo2
      ? 72.8
      : Math.max(tripleP * 1.1, props.criticalPressureAtm ?? tripleP * 10);
    const critC = isCo2 ? 31.0 : props.criticalPointC;
    const boilSlope = (critC - tripleC) / Math.log(critP / tripleP);
    boilingC = Math.min(critC, tripleC + Math.log(clampedAtm / tripleP) * boilSlope);
  } else {
    boilingC = Math.min(props.criticalPointC, props.boilingPointC + Math.log(clampedAtm) * 22.5);
  }

  // Curva sólido-vapor (sublimación y deposición) mediante Clausius-Clapeyron:
  // 1 / T_K(P) = 1 / T_triple,K - slope * ln(P / P_triple)
  const tripleK = Math.max(1, tripleC + 273.15);
  let sublimationC: number;
  if (tripleP > 1.01) {
    const refSubC = isCo2 ? -78.5 : (props.sublimationPointC ?? tripleC - 21.9);
    const refSubK = Math.max(1, refSubC + 273.15);
    const invSlope = (1 / refSubK - 1 / tripleK) / Math.log(tripleP / 1.0);
    const invTK = 1 / tripleK - invSlope * Math.log(clampedAtm / tripleP);
    sublimationC = 1 / Math.max(1e-4, invTK) - 273.15;
  } else {
    sublimationC = tripleC + Math.log(clampedAtm / tripleP) * 14.0;
  }

  // Desplazamiento por presión en disociación e ionización (Le Chatelier / Saha)
  const pressureShift = Math.log10(clampedAtm) * 450;
  const dissociationStartC = props.dissociationStartC + pressureShift * 0.6;
  const dissociationFullC = props.dissociationFullC + pressureShift * 0.6;
  const plasmaStartC = props.plasmaThresholdC + pressureShift;
  const plasmaFullC = props.plasmaFullC + pressureShift;

  return {
    sublimatesDirectly,
    meltingC,
    boilingC,
    sublimationC,
    dissociationStartC,
    dissociationFullC,
    plasmaStartC,
    plasmaFullC,
  };
}

/**
 * Calcula el factor adimensional de flotabilidad de un gas frente al aire:
 * - Dominado por el contraste térmico local de densidad:
 *   rho_gas(T_local) vs rho_gas(T_aire), generando hundimiento transitorio
 *   ("efecto pseudolíquido") cuando el gas está frío respecto al aire y ascenso
 *   cuando está más caliente.
 * - Al igualarse T_local con T_aire, solo permanece una estratificación leve
 *   por masa molar (6 %) que permite la mezcla por difusión y convección.
 */
export function computeGasBuoyancyFactor(
  molarMassKgMol: number,
  localTempC: number,
  airTempC: number,
  pressurePa: number,
  dissociationFraction = 0
): number {
  const effectiveMolarMass = molarMassKgMol / (1 + Math.max(0, dissociationFraction) * 0.45);
  const rhoGasLocal = computeGasDensityKgM3(effectiveMolarMass, localTempC, pressurePa);
  const rhoGasAtAirTemp = computeGasDensityKgM3(effectiveMolarMass, airTempC, pressurePa);
  const rhoAirLocal = computeAirDensityKgM3(airTempC, pressurePa);

  // Contraste térmico local de densidad: > 0 si el gas está más frío que el aire
  const thermalContrast = 1 - rhoGasAtAirTemp / Math.max(1e-5, rhoGasLocal);

  // Contraste isotérmico por diferencia de masa molar frente al aire (atenuado al 6 %)
  const molarMassContrast = 1 - rhoAirLocal / Math.max(1e-5, rhoGasAtAirTemp);

  const combined =
    thermalContrast + ISOTHERMAL_MOLAR_STRATIFICATION_WEIGHT * molarMassContrast;

  return Math.max(-1.8, Math.min(1.8, combined));
}

export function computeElectronCaptureAnionFraction(
  electronAffinityEv: number,
  maxAnionFraction: number,
  tempC: number,
  pressureAtm: number,
  plasmaStartC: number
): number {
  if (electronAffinityEv <= 0 || maxAnionFraction <= 0) {
    return 0;
  }

  const affinityWeight = Math.min(1, Math.max(0, electronAffinityEv / 3.61));
  const pressureBoost = Math.pow(Math.max(0.05, pressureAtm), 0.22);
  const excessTemp = Math.max(0, tempC - plasmaStartC);
  const thermalDetachment = 1 / (1 + Math.pow(excessTemp / 9500, 1.4));

  const fraction =
    maxAnionFraction * (0.45 + 0.55 * affinityWeight) * pressureBoost * thermalDetachment;
  return Math.max(0, Math.min(0.48, fraction));
}

export function computeChargeBalanceRatios(
  ionizationFraction: number,
  anionCaptureFraction: number
): ChargeBalanceRatios {
  const ion = Math.max(0, Math.min(1, ionizationFraction));
  if (ion <= 1e-4) {
    return { cationRatio: 0, anionRatio: 0, freeElectronRatio: 0 };
  }

  const capture = Math.max(0, Math.min(0.48, anionCaptureFraction));
  const cationRatio = ion * (1 - capture * 0.5);
  const anionRatio = ion * capture * 0.5;
  const freeElectronRatio = Math.max(0, cationRatio - anionRatio);

  return {
    cationRatio,
    anionRatio,
    freeElectronRatio,
  };
}

export function computeAirIonizationState(
  tempC: number,
  pressureAtm: number
): { ionization: number; anionFraction: number } {
  const shift = Math.log10(Math.max(0.01, pressureAtm)) * 450;
  const startC = AIR_PLASMA_START_C + shift;
  const fullC = AIR_PLASMA_FULL_C + shift;

  if (tempC <= startC) {
    return { ionization: 0, anionFraction: 0 };
  }

  const linearIon = Math.min(1, (tempC - startC) / Math.max(500, fullC - startC));
  const ionization = smoothstep(0, 1, linearIon);
  const anionFraction = computeElectronCaptureAnionFraction(
    AIR_OXYGEN_EA_EV,
    0.16,
    tempC,
    pressureAtm,
    startC
  );

  return { ionization, anionFraction };
}

export function computeAirDensityKgM3(tempC: number, pressurePa: number): number {
  const tempK = Math.max(1, tempC + 273.15);
  const safeP = Math.max(100, pressurePa);
  return (safeP * AIR_MOLAR_MASS_KG_MOL) / (GAS_CONSTANT_R * tempK);
}

export function computeGasDensityKgM3(
  molarMassKgMol: number,
  localTempC: number,
  pressurePa: number
): number {
  const tempK = Math.max(1, localTempC + 273.15);
  const safeP = Math.max(100, pressurePa);
  return (safeP * molarMassKgMol) / (GAS_CONSTANT_R * tempK);
}

export function computePlasmaSpectralEmission(
  wavelengthNm: number,
  pressureAtm: number,
  ionizationFraction: number
): { coreHex: string; haloHex: string; intensity: number } {
  const wl = Math.max(380, Math.min(750, wavelengthNm));
  let r = 0;
  let g = 0;
  let b = 0;

  if (wl >= 380 && wl < 440) {
    r = -(wl - 440) / (440 - 380);
    g = 0;
    b = 1;
  } else if (wl >= 440 && wl < 490) {
    r = 0;
    g = (wl - 440) / (490 - 440);
    b = 1;
  } else if (wl >= 490 && wl < 510) {
    r = 0;
    g = 1;
    b = -(wl - 510) / (510 - 490);
  } else if (wl >= 510 && wl < 580) {
    r = (wl - 510) / (580 - 510);
    g = 1;
    b = 0;
  } else if (wl >= 580 && wl < 645) {
    r = 1;
    g = -(wl - 645) / (645 - 580);
    b = 0;
  } else {
    r = 1;
    g = 0;
    b = 0;
  }

  let factor = 1.0;
  if (wl < 420) {
    factor = 0.35 + (0.65 * (wl - 380)) / (420 - 380);
  } else if (wl > 700) {
    factor = 0.35 + (0.65 * (750 - wl)) / (750 - 700);
  }

  if (Math.abs(wl - 656) < 2) {
    b = 0.72;
    r = 0.95;
    g = 0.22;
    factor = 1.0;
  }

  const baseR = Math.pow(Math.max(0, r * factor), 0.8);
  const baseG = Math.pow(Math.max(0, g * factor), 0.8);
  const baseB = Math.pow(Math.max(0, b * factor), 0.8);

  const pressureNorm = Math.max(
    0,
    Math.min(1, Math.log10(Math.max(0.01, pressureAtm) / 0.01) / 3)
  );
  const coreWhiten = 0.28 + pressureNorm * 0.48;
  const haloWhiten = pressureNorm * 0.25;

  const toHex = (cR: number, cG: number, cB: number) => {
    const ir = Math.round(Math.min(255, Math.max(0, cR * 255)));
    const ig = Math.round(Math.min(255, Math.max(0, cG * 255)));
    const ib = Math.round(Math.min(255, Math.max(0, cB * 255)));
    return `#${ir.toString(16).padStart(2, '0')}${ig.toString(16).padStart(2, '0')}${ib.toString(16).padStart(2, '0')}`;
  };

  const coreHex = toHex(
    baseR + (1 - baseR) * coreWhiten,
    baseG + (1 - baseG) * coreWhiten,
    baseB + (1 - baseB) * coreWhiten
  );
  const haloHex = toHex(
    baseR + (1 - baseR) * haloWhiten,
    baseG + (1 - baseG) * haloWhiten,
    baseB + (1 - baseB) * haloWhiten
  );

  const intensity = Math.min(1.6, ionizationFraction * (0.75 + pressureNorm * 0.65));

  return { coreHex, haloHex, intensity };
}

export function computeBlackbodyEmission(tempC: number): { color: string; intensity: number } | null {
  if (tempC < 525) return null;

  const tempK = tempC + 273.15;
  const intensity = Math.min(1, Math.pow((tempC - 525) / 2600, 0.82));

  const scaledT = tempK / 100;
  let planckR: number;
  let planckG: number;
  let planckB: number;

  if (scaledT <= 66) {
    planckR = 255;
    planckG = Math.max(
      0,
      Math.min(255, 99.4708025861 * Math.log(Math.max(1, scaledT)) - 161.1195681661)
    );
  } else {
    planckR = Math.max(0, Math.min(255, 329.698727446 * Math.pow(scaledT - 60, -0.1332047592)));
    planckG = Math.max(0, Math.min(255, 288.1221695283 * Math.pow(scaledT - 60, -0.0755148492)));
  }

  if (scaledT >= 66) {
    planckB = 255;
  } else if (scaledT <= 19) {
    planckB = 0;
  } else {
    planckB = Math.max(
      0,
      Math.min(255, 138.5177312231 * Math.log(Math.max(1, scaledT - 10)) - 305.0447927307)
    );
  }

  const cherryFactor = Math.min(1, (tempC - 525) / 425);
  const draperR = 140 + 115 * cherryFactor;
  const draperG = 14 * cherryFactor * cherryFactor;
  const draperB = 0;

  const blend = smoothstep(820, 1080, tempC);
  const r = Math.round(draperR + (planckR - draperR) * blend);
  const g = Math.round(draperG + (planckG - draperG) * blend);
  const b = Math.round(draperB + (planckB - draperB) * blend);

  const hex = `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
  return { color: hex, intensity };
}

export function calculateTargetPhaseState(
  material: Material,
  tempC: number,
  pressurePa: number
): PhaseRatioState {
  const pressureAtm = Math.max(0.0001, pressurePa / ATM_IN_PA);
  const tempK = tempC + 273.15;

  if (!material.properties) {
    return {
      primaryState: 'solid',
      solidRatio: 1,
      liquidRatio: 0,
      gasRatio: 0,
      plasmaRatio: 0,
      temperatureK: tempK,
      pressureAtm,
      incandescenceColor: null,
      incandescenceIntensity: 0,
    };
  }

  const bounds = getPhaseBoundariesC(material, pressureAtm);
  let solid = 0;
  let liquid = 0;
  let gas = 0;
  let plasma = 0;
  let primary: MatterState = 'solid';

  if (tempC >= bounds.plasmaStartC) {
    primary = 'plasma';
    const span = Math.max(500, bounds.plasmaFullC - bounds.plasmaStartC);
    plasma = Math.min(1, Math.max(0.15, (tempC - bounds.plasmaStartC) / span));
    gas = 1 - plasma;
  } else if (bounds.sublimatesDirectly) {
    const halfBand = 4;
    if (tempC < bounds.sublimationC - halfBand) {
      primary = 'solid';
      solid = 1;
    } else if (tempC <= bounds.sublimationC + halfBand) {
      const f = (tempC - (bounds.sublimationC - halfBand)) / (halfBand * 2);
      solid = 1 - f;
      gas = f;
      primary = f >= 0.5 ? 'gas' : 'solid';
    } else {
      primary = 'gas';
      gas = 1;
    }
  } else {
    const meltBand = 3;
    const boilBand = 5;
    if (tempC < bounds.meltingC - meltBand) {
      primary = 'solid';
      solid = 1;
    } else if (tempC <= bounds.meltingC + meltBand) {
      const f = (tempC - (bounds.meltingC - meltBand)) / (meltBand * 2);
      solid = 1 - f;
      liquid = f;
      primary = f >= 0.5 ? 'liquid' : 'solid';
    } else if (tempC < bounds.boilingC - boilBand) {
      primary = 'liquid';
      liquid = 1;
    } else if (tempC <= bounds.boilingC + boilBand) {
      const f = (tempC - (bounds.boilingC - boilBand)) / (boilBand * 2);
      liquid = 1 - f;
      gas = f;
      primary = f >= 0.5 ? 'gas' : 'liquid';
    } else {
      primary = 'gas';
      gas = 1;
    }
  }

  const condensedFraction = solid + liquid;
  const bb = condensedFraction > 0.05 ? computeBlackbodyEmission(tempC) : null;

  return {
    primaryState: primary,
    solidRatio: solid,
    liquidRatio: liquid,
    gasRatio: gas,
    plasmaRatio: plasma,
    temperatureK: tempK,
    pressureAtm,
    incandescenceColor: bb ? bb.color : null,
    incandescenceIntensity: bb ? bb.intensity * condensedFraction : 0,
  };
}

export function lerpPhaseState(
  current: PhaseRatioState,
  target: PhaseRatioState,
  speed: number
): PhaseRatioState {
  return {
    ...target,
    solidRatio: current.solidRatio + (target.solidRatio - current.solidRatio) * speed,
    liquidRatio: current.liquidRatio + (target.liquidRatio - current.liquidRatio) * speed,
    gasRatio: current.gasRatio + (target.gasRatio - current.gasRatio) * speed,
    plasmaRatio: current.plasmaRatio + (target.plasmaRatio - current.plasmaRatio) * speed,
    incandescenceIntensity:
      current.incandescenceIntensity +
      (target.incandescenceIntensity - current.incandescenceIntensity) * speed,
  };
}

export function getThermalBackgroundColor(tempC: number): string {
  if (tempC <= 0) return '#f0f9ff';
  if (tempC <= 100) return '#f8fafc';
  if (tempC <= 1500) return '#fff7ed';
  if (tempC <= 10000) return '#fff1f2';
  return '#f5f3ff';
}

export function getPressureShake(pressurePa: number): number {
  const atm = pressurePa / ATM_IN_PA;
  return Math.pow(atm / 10.0, 2) * 0.04;
}