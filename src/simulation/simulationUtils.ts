export type RngFn = () => number;

export const MAX_ORIENTATION_RAD = Math.PI / 4; // Límite de ±45° en cada eje

/**
 * Acota un ángulo en radianes al rango permitido [-PI/4, PI/4].
 */
export function clampAngle(rad: number): number {
  return Math.max(-MAX_ORIENTATION_RAD, Math.min(MAX_ORIENTATION_RAD, rad));
}

/**
 * Genera una muestra normal estándar N(0, 1) mediante Box-Muller
 * utilizando el generador pseudoaleatorio inyectado.
 */
export function gaussianRandom(rng: RngFn = Math.random): number {
  const u1 = Math.max(1e-6, rng());
  const u2 = rng();
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

/**
 * Crea un generador pseudoaleatorio determinista (Mulberry32) a partir de una semilla entera.
 */
export function createSeededRng(seed: number): RngFn {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}