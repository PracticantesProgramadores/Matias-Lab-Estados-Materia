import type { PhaseBoundariesC } from '@/lib/thermodynamics';
import type { SimulationState } from './SimulationState';

export interface ParcelSolverContext {
  readonly airDensity: number;
  readonly bounds: PhaseBoundariesC;
}

/**
 * Contrato para el solver mecánico de parcelas basado en el estado de fase continuo phi:
 * - Entradas: estado compartido (condiciones, orientación, material y buffers de parcelas/aire),
 *   contexto termodinámico del subpaso y paso de tiempo fijo dt.
 * - Salidas: mutación in situ de posX/Y/Z, velX/Y/Z, wallStick, airVelX/Y/Z y disparo de
 *   rastros de adhesión en paredes.
 */
export interface ParcelSolver {
  step(state: SimulationState, context: ParcelSolverContext, dt: number): void;
}