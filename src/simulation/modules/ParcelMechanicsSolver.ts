import { computeGasDensityKgM3 } from '@/lib/thermodynamics';
import { ATM_IN_PA } from '@/lib/units';
import type { ParcelSolver, ParcelSolverContext } from '../ParcelSolver';
import { AIR_MOLECULE_COUNT, BOX_HALF_SIZE, type SimulationState } from '../SimulationState';
import { gaussianRandom, type RngFn } from '../simulationUtils';
import type { WallTracesModule } from './WallTracesModule';

/**
 * Implementación del contrato ParcelSolver para la dinámica de parcelas:
 * - phi < 0.5: red cristalina acoplada al cuerpo sólido con vibración térmica.
 * - 0.5 <= phi < 1.5: fluido cohesivo con repulsión local, viscosidad y adhesión a pared.
 * - phi >= 1.5: gas/plasma con flotabilidad, difusión, confinamiento y colisiones con aire.
 */
export class ParcelMechanicsSolver implements ParcelSolver {
  private readonly wallTracesModule: WallTracesModule;
  private readonly rng: RngFn;

  constructor(wallTracesModule: WallTracesModule, rng: RngFn = Math.random) {
    this.wallTracesModule = wallTracesModule;
    this.rng = rng;
  }

  public step(state: SimulationState, context: ParcelSolverContext, dt: number): void {
    const props = state.material.properties;
    if (!props) return;

    const { airDensity, bounds } = context;
    const count = state.activeCount;
    const pressureAtm = state.pressurePa / ATM_IN_PA;
    const tempSpan = Math.max(10, bounds.boilingC - bounds.meltingC);

    for (let i = 0; i < count; i++) {
      const phi = state.phaseValue[i];
      const tLocal = state.tempC[i];
      let px = state.posX[i];
      let py = state.posY[i];
      let pz = state.posZ[i];
      let vx = state.velX[i];
      let vy = state.velY[i];
      let vz = state.velZ[i];

      const tempK = Math.max(1, tLocal + 273.15);
      const thermalNoiseScale = Math.max(0.018, Math.sqrt(tempK / 300) * 0.045);

      if (phi < 0.5) {
        const cosX = Math.cos(state.solidSpinX);
        const sinX = Math.sin(state.solidSpinX);
        const cosZ = Math.cos(state.solidSpinZ);
        const sinZ = Math.sin(state.solidSpinZ);

        const rx = state.restX[i];
        const ry = state.restY[i];
        const rz = state.restZ[i];

        const y1 = ry * cosX - rz * sinX;
        const z1 = ry * sinX + rz * cosX;
        const x2 = rx * cosZ - y1 * sinZ;
        const y2 = rx * sinZ + y1 * cosZ;

        const targetX = state.solidCenterX + x2;
        const targetY = state.solidCenterY + y2;
        const targetZ = state.solidCenterZ + z1;

        const springK = 28.0 * (1 - phi);
        vx = (targetX - px) * springK + gaussianRandom(this.rng) * thermalNoiseScale * 0.45;
        vy = (targetY - py) * springK + gaussianRandom(this.rng) * thermalNoiseScale * 0.45;
        vz = (targetZ - pz) * springK + gaussianRandom(this.rng) * thermalNoiseScale * 0.45;

        state.wallStick[i] = Math.max(0, state.wallStick[i] - dt * 0.5);
      } else if (phi < 1.5) {
        const liquidMaturity = Math.max(0, Math.min(1, (tLocal - bounds.meltingC) / tempSpan));
        const dynamicViscosity = props.liquidViscosity * (1.8 - 0.8 * liquidMaturity);

        let pressX = 0;
        let pressY = 0;
        let pressZ = 0;
        let viscX = 0;
        let viscY = 0;
        let viscZ = 0;

        state.grid.forEachNeighbor(px, py, pz, (j) => {
          if (i === j || state.phaseValue[j] >= 1.6) return;
          const dx = px - state.posX[j];
          const dy = py - state.posY[j];
          const dz = pz - state.posZ[j];
          const dist = Math.hypot(dx, dy, dz);
          const h = 0.16;
          if (dist > 1e-4 && dist < h) {
            const w = 1 - dist / h;
            const repulse = w * w * 18.0;
            pressX += (dx / dist) * repulse;
            pressY += (dy / dist) * repulse;
            pressZ += (dz / dist) * repulse;

            const viscWeight = w * dynamicViscosity * 6.5;
            viscX += (state.velX[j] - vx) * viscWeight;
            viscY += (state.velY[j] - vy) * viscWeight;
            viscZ += (state.velZ[j] - vz) * viscWeight;
          }
        });

        const stickDamp = 1 - state.wallStick[i] * 0.85;
        vx +=
          (state.gravityLocalX * 0.65 * stickDamp +
            pressX +
            viscX +
            gaussianRandom(this.rng) * thermalNoiseScale * 0.85) *
          dt;
        vy +=
          (state.gravityLocalY * 0.65 * stickDamp +
            pressY +
            viscY +
            gaussianRandom(this.rng) * thermalNoiseScale * 0.85) *
          dt;
        vz +=
          (state.gravityLocalZ * 0.65 * stickDamp +
            pressZ +
            viscZ +
            gaussianRandom(this.rng) * thermalNoiseScale * 0.85) *
          dt;

        const fluidDrag = Math.max(0.75, 1 - (0.8 + dynamicViscosity * 4.5) * dt);
        vx *= fluidDrag;
        vy *= fluidDrag;
        vz *= fluidDrag;

        if (state.wallStick[i] > 0) {
          state.wallStick[i] = Math.max(
            0,
            state.wallStick[i] - dt * (0.28 / Math.max(0.2, props.wallWetting))
          );
        }
      } else {
        const isPlasma = phi > 2.15;
        const ionization = Math.max(0, Math.min(1, phi - 2.0));

        const effectiveMolarMass =
          props.molarMassKgMol / (1 + state.dissociationValue[i] * 0.45);
        const gasDensity = computeGasDensityKgM3(effectiveMolarMass, tLocal, state.pressurePa);
        const buoyancyRatio = Math.max(
          -2.5,
          Math.min(2.5, 1 - airDensity / Math.max(0.01, gasDensity))
        );

        const buoyancyScale = isPlasma ? 0.04 : 0.35;
        const accelX = state.gravityLocalX * buoyancyRatio * buoyancyScale;
        const accelY = state.gravityLocalY * buoyancyRatio * buoyancyScale;
        const accelZ = state.gravityLocalZ * buoyancyRatio * buoyancyScale;

        const diffusionKick =
          (0.65 + Math.sqrt(tempK / 273.15) * 0.55 + ionization * 1.75) /
          (0.6 + 0.4 * Math.sqrt(pressureAtm));

        vx += (accelX + gaussianRandom(this.rng) * diffusionKick * 2.2) * dt;
        vy += (accelY + gaussianRandom(this.rng) * diffusionKick * 2.2) * dt;
        vz += (accelZ + gaussianRandom(this.rng) * diffusionKick * 2.2) * dt;

        for (let a = 0; a < AIR_MOLECULE_COUNT; a++) {
          const dx = px - state.airPosX[a];
          const dy = py - state.airPosY[a];
          const dz = pz - state.airPosZ[a];
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > 1e-6 && d2 < 0.0085) {
            const dist = Math.sqrt(d2);
            const nx = dx / dist;
            const ny = dy / dist;
            const nz = dz / dist;
            const impulse = 0.45;
            vx += nx * impulse;
            vy += ny * impulse;
            vz += nz * impulse;
            state.airVelX[a] -= nx * impulse;
            state.airVelY[a] -= ny * impulse;
            state.airVelZ[a] -= nz * impulse;
          }
        }

        if (isPlasma) {
          vx -= px * ionization * 1.4 * dt;
          vy -= py * ionization * 1.4 * dt;
          vz -= pz * ionization * 1.4 * dt;
        }

        const gasDrag = Math.max(0.82, 1 - (0.45 + 0.25 * pressureAtm) * dt);
        vx *= gasDrag;
        vy *= gasDrag;
        vz *= gasDrag;
        state.wallStick[i] = 0;
      }

      px += vx * dt;
      py += vy * dt;
      pz += vz * dt;

      const margin = 0.04;
      const bound = BOX_HALF_SIZE - margin;
      const restitution = phi >= 1.5 ? 0.92 : 0.12;

      if (px < -bound) {
        px = -bound;
        vx = Math.abs(vx) * restitution;
        this.wallTracesModule.maybeSpawn(i, -BOX_HALF_SIZE, py, pz, 1, 0, 0, dt);
      } else if (px > bound) {
        px = bound;
        vx = -Math.abs(vx) * restitution;
        this.wallTracesModule.maybeSpawn(i, BOX_HALF_SIZE, py, pz, -1, 0, 0, dt);
      }

      if (py < -bound) {
        py = -bound;
        vy = Math.abs(vy) * restitution;
        this.wallTracesModule.maybeSpawn(i, px, -BOX_HALF_SIZE, pz, 0, 1, 0, dt);
      } else if (py > bound) {
        py = bound;
        vy = -Math.abs(vy) * restitution;
        this.wallTracesModule.maybeSpawn(i, px, BOX_HALF_SIZE, pz, 0, -1, 0, dt);
      }

      if (pz < -bound) {
        pz = -bound;
        vz = Math.abs(vz) * restitution;
        this.wallTracesModule.maybeSpawn(i, px, py, -BOX_HALF_SIZE, 0, 0, 1, dt);
      } else if (pz > bound) {
        pz = bound;
        vz = -Math.abs(vz) * restitution;
        this.wallTracesModule.maybeSpawn(i, px, py, BOX_HALF_SIZE, 0, 0, -1, dt);
      }

      state.posX[i] = px;
      state.posY[i] = py;
      state.posZ[i] = pz;
      state.velX[i] = vx;
      state.velY[i] = vy;
      state.velZ[i] = vz;
    }
  }
}