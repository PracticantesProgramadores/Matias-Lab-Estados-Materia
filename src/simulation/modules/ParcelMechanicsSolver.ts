import { computeGasBuoyancyFactor } from '@/lib/thermodynamics';
import { ATM_IN_PA } from '@/lib/units';
import type { ParcelSolver, ParcelSolverContext } from '../ParcelSolver';
import { AIR_MOLECULE_COUNT, BOX_HALF_SIZE, type SimulationState } from '../SimulationState';
import { gaussianRandom, type RngFn } from '../simulationUtils';
import type { WallTracesModule } from './WallTracesModule';

/**
 * Implementación del contrato ParcelSolver para la dinámica de parcelas:
 * - Sólido (phi < 0.5, o phi < 1.0 si sublima directamente): red cristalina rígida.
 * - Líquido (!sublimatesDirectly && 0.5 <= phi < 1.5): solver de líquido cohesivo intacto.
 * - Gas / Plasma: flotabilidad por contraste térmico local frente al aire, efecto
 *   pseudolíquido transitorio en gases fríos y mezcla convectiva-difusiva volumétrica.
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

    const { bounds } = context;
    const count = state.activeCount;
    const pressureAtm = state.pressurePa / ATM_IN_PA;
    const tempSpan = Math.max(10, bounds.boilingC - bounds.meltingC);
    const simTime = state.clock.elapsedSeconds;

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

      const isSolidRegime = bounds.sublimatesDirectly ? phi < 1.0 : phi < 0.5;
      const isLiquidRegime = !bounds.sublimatesDirectly && phi >= 0.5 && phi < 1.5;

      if (isSolidRegime) {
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

        const solidCoherence = bounds.sublimatesDirectly ? 1 - phi : 1 - phi * 2;
        const springK = 28.0 * Math.max(0.25, solidCoherence);
        vx = (targetX - px) * springK + gaussianRandom(this.rng) * thermalNoiseScale * 0.45;
        vy = (targetY - py) * springK + gaussianRandom(this.rng) * thermalNoiseScale * 0.45;
        vz = (targetZ - pz) * springK + gaussianRandom(this.rng) * thermalNoiseScale * 0.45;

        state.wallStick[i] = Math.max(0, state.wallStick[i] - dt * 0.5);
      } else if (isLiquidRegime) {
        // Solver de líquido intacto (sin cambios respecto al Paso 4.3)
        const liquidMaturity = Math.max(0, Math.min(1, (tLocal - bounds.meltingC) / tempSpan));
        const dynamicViscosity = props.liquidViscosity * (1.8 - 0.8 * liquidMaturity);
        const cohesionGain = (0.35 + props.wallWetting * 0.9) * (1 - 0.35 * liquidMaturity);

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
          const hOuter = 0.24;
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
          } else if (dist >= h && dist < hOuter) {
            const wCoh = 1 - (dist - h) / (hOuter - h);
            const attract = wCoh * cohesionGain * 3.2;
            pressX -= (dx / dist) * attract;
            pressY -= (dy / dist) * attract;
            pressZ -= (dz / dist) * attract;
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
        // Régimen Gas / Plasma: flotabilidad térmica local + mezcla convectiva y difusión volumétrica
        const isPlasma = phi > 2.15;
        const ionization = Math.max(0, Math.min(1, phi - 2.0));

        // Perfil térmico vertical leve dentro de la cámara (paredes inferiores ligeramente más frías al sublimar)
        const verticalAirOffsetC = (state.targetTempC - state.airTempC) * 0.15 * py;
        const localAirTempC = state.airTempC + verticalAirOffsetC;

        const buoyancyFactor = computeGasBuoyancyFactor(
          props.molarMassKgMol,
          tLocal,
          localAirTempC,
          state.pressurePa,
          state.dissociationValue[i]
        );

        // Cuando el gas está más frío que el aire (ej. CO2 recién sublimado), buoyancyFactor > 0
        // genera descenso transitorio ("pseudolíquido"); al igualarse T_local con T_aire, cae a ~0.
        const buoyancyScale = isPlasma ? 0.03 : 0.42;
        const accelX = state.gravityLocalX * buoyancyFactor * buoyancyScale;
        const accelY = state.gravityLocalY * buoyancyFactor * buoyancyScale;
        const accelZ = state.gravityLocalZ * buoyancyFactor * buoyancyScale;

        // Celdas convectivas toroidales suaves que mezclan todo el volumen cuando el gas se templa
        const thermalEquilibrium =
          1 / (1 + Math.abs(tLocal - localAirTempC) / 35);
        const eddyStrength = (0.55 + Math.sqrt(tempK / 293.15) * 0.45) * thermalEquilibrium;
        const phaseAngle = simTime * 1.15 + (i % 7) * 0.9;
        const eddyX = Math.sin(Math.PI * py + phaseAngle) * Math.cos(Math.PI * pz) * eddyStrength;
        const eddyY = Math.cos(Math.PI * px + phaseAngle * 0.8) * Math.sin(Math.PI * pz) * eddyStrength;
        const eddyZ = Math.sin(Math.PI * px) * Math.cos(Math.PI * py + phaseAngle * 1.1) * eddyStrength;

        // Piso mínimo de difusión fickiana para evitar aplastamiento en el suelo a alta presión
        const diffusionKick =
          Math.max(0.55, (0.75 + Math.sqrt(tempK / 273.15) * 0.65) / (0.65 + 0.35 * Math.sqrt(pressureAtm))) +
          ionization * 1.75;

        vx += (accelX + eddyX + gaussianRandom(this.rng) * diffusionKick * 2.4) * dt;
        vy += (accelY + eddyY + gaussianRandom(this.rng) * diffusionKick * 2.4) * dt;
        vz += (accelZ + eddyZ + gaussianRandom(this.rng) * diffusionKick * 2.4) * dt;

        // Repulsión suave entre parcelas gaseosas para mantener ocupación homogénea del volumen
        state.grid.forEachNeighbor(px, py, pz, (j) => {
          if (i === j || state.phaseValue[j] < 1.0) return;
          const dx = px - state.posX[j];
          const dy = py - state.posY[j];
          const dz = pz - state.posZ[j];
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > 1e-6 && d2 < 0.025) {
            const dist = Math.sqrt(d2);
            const push = (1 - dist / 0.158) * 1.8 * dt;
            vx += (dx / dist) * push;
            vy += (dy / dist) * push;
            vz += (dz / dist) * push;
          }
        });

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

        const gasDrag = Math.max(0.84, 1 - (0.55 + 0.18 * Math.min(8, pressureAtm)) * dt);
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
      const restitution = isLiquidRegime ? 0.12 : 0.92;
      const isLiquidWallWetting = isLiquidRegime && props.wallWetting >= 0.45;
      let hitWall = false;

      if (px < -bound) {
        px = -bound;
        vx = Math.abs(vx) * restitution;
        hitWall = true;
        if (isLiquidRegime) {
          this.wallTracesModule.maybeSpawn(i, -BOX_HALF_SIZE, py, pz, 1, 0, 0, dt);
        }
      } else if (px > bound) {
        px = bound;
        vx = -Math.abs(vx) * restitution;
        hitWall = true;
        if (isLiquidRegime) {
          this.wallTracesModule.maybeSpawn(i, BOX_HALF_SIZE, py, pz, -1, 0, 0, dt);
        }
      }

      if (py < -bound) {
        py = -bound;
        vy = Math.abs(vy) * restitution;
        hitWall = true;
        if (isLiquidRegime) {
          this.wallTracesModule.maybeSpawn(i, px, -BOX_HALF_SIZE, pz, 0, 1, 0, dt);
        }
      } else if (py > bound) {
        py = bound;
        vy = -Math.abs(vy) * restitution;
        hitWall = true;
        if (isLiquidRegime) {
          this.wallTracesModule.maybeSpawn(i, px, BOX_HALF_SIZE, pz, 0, -1, 0, dt);
        }
      }

      if (pz < -bound) {
        pz = -bound;
        vz = Math.abs(vz) * restitution;
        hitWall = true;
        if (isLiquidRegime) {
          this.wallTracesModule.maybeSpawn(i, px, py, -BOX_HALF_SIZE, 0, 0, 1, dt);
        }
      } else if (pz > bound) {
        pz = bound;
        vz = -Math.abs(vz) * restitution;
        hitWall = true;
        if (isLiquidRegime) {
          this.wallTracesModule.maybeSpawn(i, px, py, BOX_HALF_SIZE, 0, 0, -1, dt);
        }
      }

      if (hitWall && isLiquidWallWetting) {
        state.wallStick[i] = Math.min(1, state.wallStick[i] + props.wallWetting * 0.25);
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