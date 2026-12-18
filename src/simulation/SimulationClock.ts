export interface SimulationClockSnapshot {
  elapsedSeconds: number;
  deltaSeconds: number;
  timeScale: number;
  isPaused: boolean;
  tickCount: number;
}

/**
 * Reloj único de simulación con soporte de pausa, factor de escala temporal
 * y paso fijo determinista para todos los módulos físicos y escenas 3D.
 */
export class SimulationClock {
  public elapsedSeconds = 0;
  public deltaSeconds = 0;
  public timeScale = 1.0;
  public isPaused = false;
  public tickCount = 0;

  private accumulator = 0;

  public setPaused(paused: boolean): void {
    this.isPaused = paused;
    if (paused) {
      this.accumulator = 0;
      this.deltaSeconds = 0;
    }
  }

  public setTimeScale(scale: number): void {
    if (!Number.isFinite(scale)) return;
    this.timeScale = Math.max(0.1, Math.min(10.0, scale));
  }

  public reset(): void {
    this.elapsedSeconds = 0;
    this.deltaSeconds = 0;
    this.tickCount = 0;
    this.accumulator = 0;
  }

  /**
   * Acumula tiempo escalado y ejecuta subpasos fijos invocado por el motor.
   */
  public advance(
    wallDeltaSeconds: number,
    onSubstep: (fixedDt: number) => void,
    fixedDt = 1 / 60,
    maxSubsteps = 6
  ): number {
    if (this.isPaused) {
      this.accumulator = 0;
      this.deltaSeconds = 0;
      return 0;
    }

    const clampedWall = Math.min(0.05, Math.max(0, wallDeltaSeconds));
    this.accumulator += clampedWall * this.timeScale;

    let steps = 0;
    while (this.accumulator >= fixedDt && steps < maxSubsteps) {
      this.elapsedSeconds += fixedDt;
      this.deltaSeconds = fixedDt;
      this.tickCount += 1;
      onSubstep(fixedDt);
      this.accumulator -= fixedDt;
      steps += 1;
    }

    if (steps === 0) {
      this.deltaSeconds = 0;
    }

    return steps;
  }

  public getSnapshot(): SimulationClockSnapshot {
    return {
      elapsedSeconds: this.elapsedSeconds,
      deltaSeconds: this.deltaSeconds,
      timeScale: this.timeScale,
      isPaused: this.isPaused,
      tickCount: this.tickCount,
    };
  }
}