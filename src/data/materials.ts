import type { MaterialId, MolecularStructureType } from '@/types/lab';

export interface MaterialProperties {
  meltingPointC: number;        // Punto de fusión a 1 atm (°C)
  boilingPointC: number;        // Punto de ebullición a 1 atm (°C)
  sublimationPointC?: number;   // Punto de sublimación a 1 atm (°C)
  triplePointC: number;
  triplePointAtm: number;
  criticalPointC: number;
  criticalPointAtm: number;
  dissociationStartC: number;   // Inicio de disociación térmica molecular (°C)
  dissociationFullC: number;    // Disociación atómica completa (°C)
  plasmaThresholdC: number;     // Inicio de ionización significativa (°C)
  plasmaFullC: number;          // Ionización completa (°C)
  plasmaWavelengthNm: number;   // Longitud de onda dominante de emisión (nm)
  electronAffinityEv: number;   // Afinidad electrónica dominante de fragmentos (eV)
  maxAnionFraction: number;     // Fracción máxima de aniones por captura electrónica [0, 0.5]
  molecularStructure: MolecularStructureType;
  dissociatedSpeciesLabel: string;
  molarMassKgMol: number;       // Masa molar (kg/mol) para flotabilidad respecto al aire (0.02897)
  solidDensityKgM3: number;
  liquidDensityKgM3: number;
  specificHeatFactor: number;
  latentHeatFusion: number;
  latentHeatVaporization: number;
  liquidViscosity: number;
  wallWetting: number;
  staticFriction: number;
  crystallizationRate: number;
  colorSolid: string;
  colorLiquid: string;
  colorGas: string;
  colorPlasma: string;
  nanoMoleculeColor: string;
  nanoCompanionColor: string;
  nanoCationColor: string;
  nanoAnionColor: string;
  roughness: number;
  metalness: number;
  transmission: number;
  ior: number;
  thermalConductivity: number;
}

export interface Material {
  id: MaterialId;
  label: string;
  formula: string;
  description: string;
  properties?: MaterialProperties;
}

export const NO_MATERIAL: Material = {
  id: 'ninguno',
  label: 'Ninguno',
  formula: '',
  description: 'Aún no has elegido un compuesto. Selecciona uno para ver cómo se comporta.',
};

export const MATERIALS: Material[] = [
  {
    id: 'agua',
    label: 'Agua',
    formula: 'H2O',
    description: 'Compuesto de hidrógeno y oxígeno. Se congela a 0 °C y se evapora a 100 °C a presión atmosférica.',
    properties: {
      meltingPointC: 0,
      boilingPointC: 100,
      triplePointC: 0.01,
      triplePointAtm: 0.006,
      criticalPointC: 373.95,
      criticalPointAtm: 217.7,
      dissociationStartC: 2400,
      dissociationFullC: 4800,
      plasmaThresholdC: 4500,
      plasmaFullC: 11000,
      plasmaWavelengthNm: 656,
      electronAffinityEv: 1.83, // Radical OH (1.83 eV) y O atómico (1.46 eV)
      maxAnionFraction: 0.24,
      molecularStructure: 'triatomic-bent',
      dissociatedSpeciesLabel: 'H, OH, O',
      molarMassKgMol: 0.018015,
      solidDensityKgM3: 917,
      liquidDensityKgM3: 997,
      specificHeatFactor: 1.35,
      latentHeatFusion: 1.15,
      latentHeatVaporization: 1.85,
      liquidViscosity: 0.08,
      wallWetting: 0.18,
      staticFriction: 0.14,
      crystallizationRate: 1.0,
      colorSolid: '#dff4ff',
      colorLiquid: '#7dd3fc',
      colorGas: '#f1f5f9',
      colorPlasma: '#a855f7',
      nanoMoleculeColor: '#0284c7',  // Oxígeno central azul profundo
      nanoCompanionColor: '#7dd3fc', // Hidrógenos enlazados celeste claro
      nanoCationColor: '#fb7185',    // H⁺ / O⁺ coral
      nanoAnionColor: '#818cf8',     // OH⁻ / O⁻ índigo
      roughness: 0.08,
      metalness: 0.0,
      transmission: 0.92,
      ior: 1.333,
      thermalConductivity: 1.7,
    },
  },
  {
    id: 'hierro',
    label: 'Hierro',
    formula: 'Fe',
    description: 'Metal de red rígida de átomos. Se funde cerca de 1.538 °C y conduce bien el calor.',
    properties: {
      meltingPointC: 1538,
      boilingPointC: 2862,
      triplePointC: 1538,
      triplePointAtm: 0.00005,
      criticalPointC: 9227,
      criticalPointAtm: 8700,
      dissociationStartC: 2862, // Monoatómico al evaporar
      dissociationFullC: 2862,
      plasmaThresholdC: 11000,
      plasmaFullC: 18500,
      plasmaWavelengthNm: 438,
      electronAffinityEv: 0.15, // Afinidad electrónica muy baja -> casi 0% aniones
      maxAnionFraction: 0.02,
      molecularStructure: 'monoatomic',
      dissociatedSpeciesLabel: 'Fe monoatómico',
      molarMassKgMol: 0.055845,
      solidDensityKgM3: 7874,
      liquidDensityKgM3: 6980,
      specificHeatFactor: 0.95,
      latentHeatFusion: 1.1,
      latentHeatVaporization: 1.6,
      liquidViscosity: 0.78,
      wallWetting: 0.85,
      staticFriction: 0.58,
      crystallizationRate: 1.4,
      colorSolid: '#525866',
      colorLiquid: '#717888',
      colorGas: '#94a3b8',
      colorPlasma: '#6366f1',
      nanoMoleculeColor: '#f97316',
      nanoCompanionColor: '#f97316',
      nanoCationColor: '#fb923c', // Fe⁺ / Fe²⁺ ámbar
      nanoAnionColor: '#60a5fa',
      roughness: 0.34,
      metalness: 0.92,
      transmission: 0.0,
      ior: 2.5,
      thermalConductivity: 3.4,
    },
  },
  {
    id: 'mercurio',
    label: 'Mercurio',
    formula: 'Hg',
    description: 'Metal líquido a temperatura ambiente. Se congela por debajo de -38,83 °C y se evapora a 356,7 °C.',
    properties: {
      meltingPointC: -38.83,
      boilingPointC: 356.73,
      triplePointC: -38.83,
      triplePointAtm: 0.000000002,
      criticalPointC: 1477,
      criticalPointAtm: 1587,
      dissociationStartC: 356.73, // Vapor monoatómico
      dissociationFullC: 356.73,
      plasmaThresholdC: 6500,
      plasmaFullC: 13500,
      plasmaWavelengthNm: 436,
      electronAffinityEv: -0.50, // Capa 6s² cerrada: EA negativa -> 0% aniones estables
      maxAnionFraction: 0.0,
      molecularStructure: 'monoatomic',
      dissociatedSpeciesLabel: 'Hg monoatómico',
      molarMassKgMol: 0.20059,
      solidDensityKgM3: 14184,
      liquidDensityKgM3: 13534,
      specificHeatFactor: 0.75,
      latentHeatFusion: 0.7,
      latentHeatVaporization: 1.15,
      liquidViscosity: 0.26,
      wallWetting: 0.72,
      staticFriction: 0.42,
      crystallizationRate: 1.2,
      colorSolid: '#9ca3af',
      colorLiquid: '#cbd5e1',
      colorGas: '#cbd5e1',
      colorPlasma: '#38bdf8',
      nanoMoleculeColor: '#2dd4bf',
      nanoCompanionColor: '#2dd4bf',
      nanoCationColor: '#22d3ee', // Hg⁺ / Hg²⁺ cian
      nanoAnionColor: '#c084fc',
      roughness: 0.06,
      metalness: 0.97,
      transmission: 0.0,
      ior: 1.8,
      thermalConductivity: 2.6,
    },
  },
  {
    id: 'sal',
    label: 'Sal',
    formula: 'NaCl',
    description: 'Cristal iónico de sodio y cloro. Se funde a 801 °C y hierve a 1.465 °C.',
    properties: {
      meltingPointC: 801,
      boilingPointC: 1465,
      triplePointC: 801,
      triplePointAtm: 0.0005,
      criticalPointC: 3100,
      criticalPointAtm: 350,
      dissociationStartC: 2600,
      dissociationFullC: 5200,
      plasmaThresholdC: 14000,
      plasmaFullC: 21500,
      plasmaWavelengthNm: 589,
      electronAffinityEv: 3.61, // Cloro posee la mayor afinidad electrónica -> alta captura de e⁻ (Cl⁻)
      maxAnionFraction: 0.44,
      molecularStructure: 'diatomic-ionic',
      dissociatedSpeciesLabel: 'Na, Cl',
      molarMassKgMol: 0.05844,
      solidDensityKgM3: 2165,
      liquidDensityKgM3: 1556,
      specificHeatFactor: 1.05,
      latentHeatFusion: 1.0,
      latentHeatVaporization: 1.5,
      liquidViscosity: 0.32,
      wallWetting: 0.45,
      staticFriction: 0.52,
      crystallizationRate: 2.1,
      colorSolid: '#ffffff',
      colorLiquid: '#f3e8d2',
      colorGas: '#f8fafc',
      colorPlasma: '#fbbf24',
      nanoMoleculeColor: '#facc15',  // Sodio dorado
      nanoCompanionColor: '#34d399', // Cloro verde esmeralda
      nanoCationColor: '#eab308',    // Na⁺
      nanoAnionColor: '#10b981',     // Cl⁻
      roughness: 0.14,
      metalness: 0.02,
      transmission: 0.88,
      ior: 1.544,
      thermalConductivity: 2.0,
    },
  },
  {
    id: 'hielo-seco',
    label: 'Hielo Seco',
    formula: 'CO2',
    description: 'Dióxido de carbono sólido. Por debajo de 5,11 atm sublima directamente a gas denso a -78,5 °C.',
    properties: {
      meltingPointC: -56.6,
      boilingPointC: -56.6,
      sublimationPointC: -78.5,
      triplePointC: -56.6,
      triplePointAtm: 5.11,
      criticalPointC: 31.1,
      criticalPointAtm: 72.9,
      dissociationStartC: 3000,
      dissociationFullC: 5800,
      plasmaThresholdC: 5500,
      plasmaFullC: 12500,
      plasmaWavelengthNm: 483,
      electronAffinityEv: 1.46, // Oxígeno disociado (1.46 eV) forma O⁻
      maxAnionFraction: 0.20,
      molecularStructure: 'triatomic-linear',
      dissociatedSpeciesLabel: 'C, CO, O',
      molarMassKgMol: 0.04401,
      solidDensityKgM3: 1562,
      liquidDensityKgM3: 1101,
      specificHeatFactor: 0.9,
      latentHeatFusion: 0.8,
      latentHeatVaporization: 1.1,
      liquidViscosity: 0.12,
      wallWetting: 0.15,
      staticFriction: 0.36,
      crystallizationRate: 1.3,
      colorSolid: '#f8fafc',
      colorLiquid: '#e2e8f0',
      colorGas: '#f1f5f9',
      colorPlasma: '#60a5fa',
      nanoMoleculeColor: '#a78bfa',  // Carbono central violeta
      nanoCompanionColor: '#f472b6', // Oxígenos laterales rosa
      nanoCationColor: '#c084fc',    // C⁺ / CO⁺
      nanoAnionColor: '#38bdf8',     // O⁻
      roughness: 0.38,
      metalness: 0.0,
      transmission: 0.15,
      ior: 1.3,
      thermalConductivity: 2.3,
    },
  },
];