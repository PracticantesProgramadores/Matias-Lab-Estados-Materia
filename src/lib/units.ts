import type { PressureUnit, TemperatureUnit } from '@/types/lab';

export interface Range {
  min: number;
  max: number;
}

export const ATM_IN_PA = 101325;
const PA_PER_PSI = 6894.757;

export const DEFAULT_TEMPERATURE_C = 20;
export const DEFAULT_PRESSURE_PA = ATM_IN_PA;

export const TEMPERATURE_RANGE_C: Range = { min: -273.15, max: 373.15 };
// Reducido de 160000 °C a 25000 °C para conservar resolución didáctica y cubrir el 100% de plasma en todos los compuestos
export const EXTENDED_TEMPERATURE_RANGE_C: Range = { min: -273.15, max: 25000 };
// Rango de presión adaptado de 0.01 atm a 10 atm
export const PRESSURE_RANGE_PA: Range = { min: 0.01 * ATM_IN_PA, max: 10 * ATM_IN_PA };
export const SIMULATOR_TEMPERATURE_RANGE_C: Range = { min: -273.15, max: 120.15 };
export const SIMULATOR_PRESSURE_RANGE_PA: Range = { min: 0.01 * ATM_IN_PA, max: ATM_IN_PA };

export const TEMPERATURE_DECIMALS = 2;
export const PRESSURE_DECIMALS: Record<PressureUnit, number> = { Pa: 0, atm: 3, PSI: 2 };

const TEMPERATURE_SYMBOLS: Record<TemperatureUnit, string> = { C: '°C', K: 'K', F: '°F' };

export const TEMPERATURE_UNIT_OPTIONS: { value: TemperatureUnit; label: string }[] = [
  { value: 'C', label: '°C' },
  { value: 'K', label: 'K' },
  { value: 'F', label: '°F' },
];

export const PRESSURE_UNIT_OPTIONS: { value: PressureUnit; label: string }[] = [
  { value: 'atm', label: 'atm' },
  { value: 'Pa', label: 'Pa' },
  { value: 'PSI', label: 'PSI' },
];

export const TEMPERATURE_SCALE_NAMES: Record<TemperatureUnit, string> = {
  C: 'Celsius',
  K: 'Kelvin',
  F: 'Fahrenheit',
};

export const PRESSURE_SCALE_NAMES: Record<PressureUnit, string> = {
  atm: 'Atmósferas',
  Pa: 'Pascales',
  PSI: 'Libras por pulgada²',
};

export function clampTo(value: number, range: Range): number {
  return Math.min(range.max, Math.max(range.min, value));
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function temperatureInUnit(celsius: number, unit: TemperatureUnit): number {
  switch (unit) {
    case 'K':
      return celsius + 273.15;
    case 'F':
      return celsius * 1.8 + 32;
    case 'C':
      return celsius;
  }
}

export function pressureInUnit(pa: number, unit: PressureUnit): number {
  switch (unit) {
    case 'atm':
      return pa / ATM_IN_PA;
    case 'PSI':
      return pa / PA_PER_PSI;
    case 'Pa':
      return pa;
  }
}

export function temperatureFromInput(value: number, unit: TemperatureUnit, range: Range): number {
  const rounded = roundTo(value, TEMPERATURE_DECIMALS);
  switch (unit) {
    case 'K':
      return clampTo(rounded - 273.15, range);
    case 'F':
      return clampTo((rounded - 32) / 1.8, range);
    case 'C':
      return clampTo(rounded, range);
  }
}

export function pressureFromInput(value: number, unit: PressureUnit): number {
  const rounded = roundTo(value, PRESSURE_DECIMALS[unit]);
  switch (unit) {
    case 'atm':
      return clampTo(rounded * ATM_IN_PA, PRESSURE_RANGE_PA);
    case 'PSI':
      return clampTo(rounded * PA_PER_PSI, PRESSURE_RANGE_PA);
    case 'Pa':
      return clampTo(rounded, PRESSURE_RANGE_PA);
  }
}

function formatNumber(value: number, decimals: number): string {
  return new Intl.NumberFormat('es-ES', { maximumFractionDigits: decimals }).format(value);
}

export function toInputText(value: number, decimals: number): string {
  return new Intl.NumberFormat('es-ES', { useGrouping: false, maximumFractionDigits: decimals }).format(value);
}

export function formatTemperature(celsius: number, unit: TemperatureUnit): string {
  return `${formatNumber(temperatureInUnit(celsius, unit), TEMPERATURE_DECIMALS)} ${TEMPERATURE_SYMBOLS[unit]}`;
}

export function formatPressure(pa: number, unit: PressureUnit): string {
  return `${formatNumber(pressureInUnit(pa, unit), PRESSURE_DECIMALS[unit])} ${unit}`;
}