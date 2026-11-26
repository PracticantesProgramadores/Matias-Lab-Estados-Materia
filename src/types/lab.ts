export type TemperatureUnit = 'C' | 'K' | 'F';
export type PressureUnit = 'atm' | 'Pa' | 'PSI';
export type MaterialId = 'agua' | 'hierro' | 'mercurio' | 'sal' | 'hielo-seco' | 'ninguno';
export type ViewMode = 'macro' | 'nano';
export type MatterState = 'solid' | 'liquid' | 'gas' | 'plasma';
export type QualityLevel = 'high' | 'medium' | 'low';
export type MolecularStructureType =
  | 'triatomic-bent'
  | 'triatomic-linear'
  | 'diatomic-ionic'
  | 'monoatomic';

export interface PhaseRatioState {
  primaryState: MatterState;
  solidRatio: number;
  liquidRatio: number;
  gasRatio: number;
  plasmaRatio: number;
  temperatureK: number;
  pressureAtm: number;
  incandescenceColor: string | null;
  incandescenceIntensity: number;
}

export interface BoxOrientation {
  /** Inclinación lateral (alabeo) en radianes, acotada a [-PI/4, PI/4] */
  rollZ: number;
  /** Inclinación frontal/trasera (cabeceo) en radianes, acotada a [-PI/4, PI/4] */
  pitchX: number;
}

export interface WallAdhesionTrace {
  x: number;
  y: number;
  z: number;
  normalX: number;
  normalY: number;
  normalZ: number;
  radius: number;
  solidFraction: number;
  temperatureC: number;
  incandescenceColor: string | null;
  incandescenceIntensity: number;
}

export interface SimulationTelemetry extends PhaseRatioState {
  averageTempC: number;
  airDensityKgM3: number;
  gasDensityKgM3: number;
  ionizationFraction: number;
  dissociationFraction: number;
  cationRatio: number;
  anionRatio: number;
  freeElectronRatio: number;
  airIonizationFraction: number;
  activeParcelCount: number;
  hasDroppedIn: boolean;
}