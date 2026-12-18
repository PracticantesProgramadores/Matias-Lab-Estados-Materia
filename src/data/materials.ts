import type { MaterialId } from '@/types/lab';

export type MolecularStructureType =
  | 'monoatomic'
  | 'diatomic'
  | 'triatomic-bent'
  | 'triatomic-linear'
  | 'ionic-lattice';

export interface MaterialProperties {
  molarMassKgMol: number;
  meltingPointC: number;
  boilingPointC: number;
  triplePointC: number;
  triplePointAtm: number;
  sublimationPointC?: number;
  criticalPointC: number;
  criticalPressureAtm?: number;
  latentHeatFusion: number;
  latentHeatVaporization: number;
  specificHeatFactor: number;
  thermalConductivity: number;
  crystallizationRate: number;
  liquidViscosity: number;
  staticFriction: number;
  wallWetting: number;
  solidDensityKgM3: number;
  liquidDensityKgM3: number;
  colorSolid: string;
  colorLiquid: string;
  colorGas: string;
  colorPlasma: string;
  opacityLiquid: number;
  roughnessSolid: number;
  metalnessSolid: number;
  molecularStructure: MolecularStructureType;
  dissociationStartC: number;
  dissociationFullC: number;
  plasmaThresholdC: number;
  plasmaFullC: number;
  electronAffinityEv: number;
  maxAnionFraction: number;
  nanoMoleculeColor: string;
  nanoCompanionColor: string;
  nanoCationColor: string;
  nanoAnionColor: string;
  dissociatedSpeciesLabel: string;
}

export interface Material {
  id: MaterialId;
  label: string;
  name: string;
  formula: string;
  category: 'empty' | 'molecular' | 'metal' | 'ionic';
  description: string;
  properties: MaterialProperties | null;
}

export const NO_MATERIAL: Material = {
  id: 'ninguno',
  label: 'Sin compuesto',
  name: 'Cámara vacía (aire)',
  formula: 'N₂ / O₂',
  category: 'empty',
  description:
    'Cámara sin muestra añadida; contiene únicamente aire atmosférico a presión y temperatura controladas.',
  properties: null,
};

export const MATERIALS: Material[] = [
  {
    id: 'agua',
    label: 'Agua',
    name: 'Agua',
    formula: 'H₂O',
    category: 'molecular',
    description:
      'Compuesto molecular polar con puentes de hidrógeno, anomalía de densidad en hielo y disociación térmica a alta temperatura.',
    properties: {
      molarMassKgMol: 0.018015,
      meltingPointC: 0.0,
      boilingPointC: 100.0,
      triplePointC: 0.01,
      triplePointAtm: 0.006,
      criticalPointC: 374.0,
      criticalPressureAtm: 217.7,
      latentHeatFusion: 6.01,
      latentHeatVaporization: 40.65,
      specificHeatFactor: 1.35,
      thermalConductivity: 0.6,
      crystallizationRate: 0.9,
      liquidViscosity: 0.16,
      staticFriction: 0.18,
      wallWetting: 0.38,
      solidDensityKgM3: 917,
      liquidDensityKgM3: 997,
      colorSolid: '#bfe6ff',
      colorLiquid: '#2c88d9',
      colorGas: '#d9f0ff',
      colorPlasma: '#d875ff',
      opacityLiquid: 0.72,
      roughnessSolid: 0.28,
      metalnessSolid: 0.05,
      molecularStructure: 'triatomic-bent',
      dissociationStartC: 2200,
      dissociationFullC: 4500,
      plasmaThresholdC: 9000,
      plasmaFullC: 16500,
      electronAffinityEv: 1.46,
      maxAnionFraction: 0.22,
      nanoMoleculeColor: '#ef4444',
      nanoCompanionColor: '#f8fafc',
      nanoCationColor: '#fb7185',
      nanoAnionColor: '#38bdf8',
      dissociatedSpeciesLabel: 'H, O, OH',
    },
  },
  {
    id: 'hierro',
    label: 'Hierro',
    name: 'Hierro',
    formula: 'Fe',
    category: 'metal',
    description:
      'Metal de transición con alta conductividad térmica, emisión incandescente visible al calentar y adhesión líquida en paredes.',
    properties: {
      molarMassKgMol: 0.055845,
      meltingPointC: 1538.0,
      boilingPointC: 2862.0,
      triplePointC: 1538.0,
      triplePointAtm: 0.0001,
      criticalPointC: 9250.0,
      criticalPressureAtm: 8500.0,
      latentHeatFusion: 13.8,
      latentHeatVaporization: 340.0,
      specificHeatFactor: 0.72,
      thermalConductivity: 1.85,
      crystallizationRate: 1.45,
      liquidViscosity: 0.58,
      staticFriction: 0.52,
      wallWetting: 0.85,
      solidDensityKgM3: 7874,
      liquidDensityKgM3: 6980,
      colorSolid: '#6c737d',
      colorLiquid: '#d95b26',
      colorGas: '#ffb469',
      colorPlasma: '#7cc4ff',
      opacityLiquid: 0.96,
      roughnessSolid: 0.36,
      metalnessSolid: 0.88,
      molecularStructure: 'monoatomic',
      dissociationStartC: 2862,
      dissociationFullC: 3200,
      plasmaThresholdC: 6800,
      plasmaFullC: 14500,
      electronAffinityEv: 0.15,
      maxAnionFraction: 0.04,
      nanoMoleculeColor: '#94a3b8',
      nanoCompanionColor: '#94a3b8',
      nanoCationColor: '#f97316',
      nanoAnionColor: '#38bdf8',
      dissociatedSpeciesLabel: 'Fe',
    },
  },
  {
    id: 'mercurio',
    label: 'Mercurio',
    name: 'Mercurio',
    formula: 'Hg',
    category: 'metal',
    description:
      'Metal líquido a temperatura ambiente de elevada densidad, alta cohesión superficial y fácil ionización en descarga.',
    properties: {
      molarMassKgMol: 0.20059,
      meltingPointC: -38.83,
      boilingPointC: 356.73,
      triplePointC: -38.83,
      triplePointAtm: 0.0001,
      criticalPointC: 1477.0,
      criticalPressureAtm: 1670.0,
      latentHeatFusion: 2.29,
      latentHeatVaporization: 59.1,
      specificHeatFactor: 0.55,
      thermalConductivity: 1.25,
      crystallizationRate: 1.2,
      liquidViscosity: 0.42,
      staticFriction: 0.35,
      wallWetting: 0.72,
      solidDensityKgM3: 14184,
      liquidDensityKgM3: 13534,
      colorSolid: '#b6bec8',
      colorLiquid: '#cfd6df',
      colorGas: '#dce6f7',
      colorPlasma: '#6ba6ff',
      opacityLiquid: 0.98,
      roughnessSolid: 0.22,
      metalnessSolid: 0.94,
      molecularStructure: 'monoatomic',
      dissociationStartC: 357,
      dissociationFullC: 600,
      plasmaThresholdC: 7200,
      plasmaFullC: 14800,
      electronAffinityEv: 0.0,
      maxAnionFraction: 0.01,
      nanoMoleculeColor: '#cbd5e1',
      nanoCompanionColor: '#cbd5e1',
      nanoCationColor: '#60a5fa',
      nanoAnionColor: '#38bdf8',
      dissociatedSpeciesLabel: 'Hg',
    },
  },
  {
    id: 'sal',
    label: 'Cloruro de sodio',
    name: 'Cloruro de sodio',
    formula: 'NaCl',
    category: 'ionic',
    description:
      'Sólido cristalino iónico de alto punto de fusión que disocia en cationes Na⁺ y aniones Cl⁻ con alta afinidad electrónica.',
    properties: {
      molarMassKgMol: 0.05844,
      meltingPointC: 801.0,
      boilingPointC: 1465.0,
      triplePointC: 801.0,
      triplePointAtm: 0.0005,
      criticalPointC: 3400.0,
      criticalPressureAtm: 350.0,
      latentHeatFusion: 28.16,
      latentHeatVaporization: 170.0,
      specificHeatFactor: 0.92,
      thermalConductivity: 0.75,
      crystallizationRate: 1.35,
      liquidViscosity: 0.48,
      staticFriction: 0.58,
      wallWetting: 0.45,
      solidDensityKgM3: 2165,
      liquidDensityKgM3: 1556,
      colorSolid: '#f2f5f8',
      colorLiquid: '#ff9d42',
      colorGas: '#ffe1a6',
      colorPlasma: '#ffae2b',
      opacityLiquid: 0.88,
      roughnessSolid: 0.34,
      metalnessSolid: 0.04,
      molecularStructure: 'ionic-lattice',
      dissociationStartC: 1450,
      dissociationFullC: 3200,
      plasmaThresholdC: 5800,
      plasmaFullC: 13200,
      electronAffinityEv: 3.61,
      maxAnionFraction: 0.46,
      nanoMoleculeColor: '#a855f7',
      nanoCompanionColor: '#22c55e',
      nanoCationColor: '#c084fc',
      nanoAnionColor: '#4ade80',
      dissociatedSpeciesLabel: 'Na⁺, Cl⁻',
    },
  },
  {
    id: 'hielo-seco',
    label: 'Hielo seco',
    name: 'Hielo seco',
    formula: 'CO₂',
    category: 'molecular',
    description:
      'Dióxido de carbono sólido que sublima directamente a 1 atm (-78,5 °C) y requiere presiones superiores a 5,11 atm para licuarse.',
    properties: {
      molarMassKgMol: 0.04401,
      meltingPointC: -56.6,
      boilingPointC: -56.6,
      triplePointC: -56.6,
      triplePointAtm: 5.11,
      sublimationPointC: -78.5,
      criticalPointC: 31.0,
      criticalPressureAtm: 72.8,
      latentHeatFusion: 8.33,
      latentHeatVaporization: 25.2,
      specificHeatFactor: 0.88,
      thermalConductivity: 0.52,
      crystallizationRate: 0.95,
      liquidViscosity: 0.14,
      staticFriction: 0.32,
      wallWetting: 0.25,
      solidDensityKgM3: 1562,
      liquidDensityKgM3: 1101,
      colorSolid: '#eef4fa',
      colorLiquid: '#8ec5eb',
      colorGas: '#d8e4f0',
      colorPlasma: '#8ab8ff',
      opacityLiquid: 0.68,
      roughnessSolid: 0.62,
      metalnessSolid: 0.02,
      molecularStructure: 'triatomic-linear',
      dissociationStartC: 2600,
      dissociationFullC: 5400,
      plasmaThresholdC: 9600,
      plasmaFullC: 17500,
      electronAffinityEv: 1.46,
      maxAnionFraction: 0.24,
      nanoMoleculeColor: '#64748b',
      nanoCompanionColor: '#ef4444',
      nanoCationColor: '#fb923c',
      nanoAnionColor: '#38bdf8',
      dissociatedSpeciesLabel: 'CO, O, C',
    },
  },
];

export function getMaterialById(id: string): Material {
  return MATERIALS.find((m) => m.id === id) ?? NO_MATERIAL;
}