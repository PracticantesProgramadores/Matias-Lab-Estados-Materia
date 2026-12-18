// src/simulation/modules/WallTracesModule.ts
import { computeBlackbodyEmission, getPhaseBoundariesC } from '@/lib/thermodynamics';
import { ATM_IN_PA } from '@/lib/units';
import { MAX_WALL_TRACES, type SimulationState } from '../SimulationState';
import type { RngFn } from '../simulationUtils';

const MIN_TRACE_RADIUS = 0.006;

export class WallTracesModule {
  private readonly state: SimulationState;
  private readonly rng: RngFn;

  constructor(state: SimulationState, rng: RngFn = Math.random) {
    this.state = state;
    this.rng = rng;
  }

  public maybeSpawn(
    parcelIdx: number,
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    dt: number
  ): void {
    const props = this.state.material.properties;
    if (!props || props.wallWetting < 0.6) return;

    const bounds = getPhaseBoundariesC(this.state.material, this.state.pressurePa / ATM_IN_PA);
    if (bounds.sublimatesDirectly) return;

    const phi = this.state.phaseValue[parcelIdx];
    if (phi < 0.65 || phi > 1.35) return;

    const t = this.state.tempC[parcelIdx];
    if (t >= bounds.boilingC) return;

    const speed = Math.hypot(
      this.state.velX[parcelIdx],
      this.state.velY[parcelIdx],
      this.state.velZ[parcelIdx]
    );
    if (speed < 0.12) return;

    this.state.traceSpawnTimer += dt;
    if (this.state.traceSpawnTimer < 0.04) return;
    this.state.traceSpawnTimer = 0;

    if (this.state.wallTraces.length >= MAX_WALL_TRACES) {
      this.state.wallTraces.shift();
    }

    const bb = computeBlackbodyEmission(t);

    this.state.wallTraces.push({
      x: x + nx * 0.008,
      y: y + ny * 0.008,
      z: z + nz * 0.008,
      normalX: nx,
      normalY: ny,
      normalZ: nz,
      radius: 0.045 + this.rng() * 0.035,
      solidFraction: 0,
      temperatureC: t,
      incandescenceColor: bb ? bb.color : null,
      incandescenceIntensity: bb ? bb.intensity : 0,
    });
  }

  public step(): void {
    const dt = this.state.clock.deltaSeconds;
    const props = this.state.material.properties;
    if (dt <= 0 || !props || this.state.wallTraces.length === 0) return;

    const bounds = getPhaseBoundariesC(this.state.material, this.state.pressurePa / ATM_IN_PA);
    const evapThreshold = bounds.sublimatesDirectly ? bounds.sublimationC : bounds.boilingC;

    for (let i = this.state.wallTraces.length - 1; i >= 0; i--) {
      const tr = this.state.wallTraces[i];
      tr.temperatureC +=
        (this.state.targetTempC - tr.temperatureC) *
        Math.min(1, dt * props.thermalConductivity * 1.8);

      if (tr.temperatureC < bounds.meltingC) {
        tr.solidFraction = Math.min(1, tr.solidFraction + dt * props.crystallizationRate);
      } else {
        tr.solidFraction = Math.max(0, tr.solidFraction - dt * 0.8);
      }

      if (tr.temperatureC > evapThreshold) {
        const superheat = Math.max(15, tr.temperatureC - evapThreshold);
        const evapRate =
          ((superheat / 120) * props.thermalConductivity * 18) /
          Math.max(10, props.latentHeatVaporization);
        tr.radius -= evapRate * 0.035 * dt;

        if (tr.radius <= MIN_TRACE_RADIUS) {
          this.state.wallTraces.splice(i, 1);
          continue;
        }
      }

      const bb = computeBlackbodyEmission(tr.temperatureC);
      tr.incandescenceColor = bb ? bb.color : null;
      tr.incandescenceIntensity = bb ? bb.intensity : 0;
    }
  }
}