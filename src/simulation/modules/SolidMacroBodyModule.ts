// src/simulation/modules/SolidMacroBodyModule.ts
import { getPhaseBoundariesC } from '@/lib/thermodynamics';
import { ATM_IN_PA } from '@/lib/units';
import { BOX_HALF_SIZE, type SimulationState } from '../SimulationState';

export class SolidMacroBodyModule {
  private readonly state: SimulationState;

  constructor(state: SimulationState) {
    this.state = state;
  }

  public step(): void {
    const props = this.state.material.properties;
    if (!props) return;

    const dt = this.state.clock.deltaSeconds;
    if (dt <= 0) return;

    const bounds = getPhaseBoundariesC(this.state.material, this.state.pressurePa / ATM_IN_PA);
    const count = this.state.activeCount;

    let solidSum = 0;
    let bottomLiquidSum = 0;
    let bottomCount = 0;

    for (let i = 0; i < count; i++) {
      const phi = this.state.phaseValue[i];
      const isSolid = bounds.sublimatesDirectly
        ? Math.max(0, 1 - phi * 0.5)
        : Math.max(0, 1 - phi);
      solidSum += isSolid;
      if (!bounds.sublimatesDirectly && this.state.posY[i] < this.state.solidCenterY - 0.15) {
        bottomLiquidSum += Math.max(0, 1 - Math.abs(phi - 1));
        bottomCount++;
      }
    }

    const avgSolid = solidSum / count;
    if (avgSolid < 0.08) {
      this.state.solidVelX = 0;
      this.state.solidVelY = 0;
      this.state.solidVelZ = 0;
      return;
    }

    if (this.state.dropProgress < 1) {
      this.state.dropProgress = Math.min(1, this.state.dropProgress + dt * 2.4);
    }

    const meltLubrication = bottomCount > 0 ? bottomLiquidSum / bottomCount : 0;
    const effectiveFriction = props.staticFriction * (1 - meltLubrication * 0.75);

    const gNormal = Math.abs(this.state.gravityLocalY);
    const gTangX = this.state.gravityLocalX;
    const gTangZ = this.state.gravityLocalZ;
    const gTangMag = Math.hypot(gTangX, gTangZ);

    this.state.solidVelY += this.state.gravityLocalY * dt;

    const maxStaticAccel = effectiveFriction * gNormal;
    if (gTangMag > maxStaticAccel) {
      const excessRatio = (gTangMag - maxStaticAccel) / gTangMag;
      this.state.solidVelX += gTangX * excessRatio * dt * 1.4;
      this.state.solidVelZ += gTangZ * excessRatio * dt * 1.4;
    } else {
      const damp = Math.max(0, 1 - dt * 10);
      this.state.solidVelX *= damp;
      this.state.solidVelZ *= damp;
    }

    this.state.solidCenterX += this.state.solidVelX * dt;
    this.state.solidCenterY += this.state.solidVelY * dt;
    this.state.solidCenterZ += this.state.solidVelZ * dt;

    const tangentialSpeed = Math.hypot(this.state.solidVelX, this.state.solidVelZ);
    if (tangentialSpeed > 0.005) {
      this.state.solidSpinZ -= this.state.solidVelX * dt * 1.2;
      this.state.solidSpinX += this.state.solidVelZ * dt * 1.2;
    }

    const blockRadius = 0.44 * Math.cbrt(Math.max(0.15, avgSolid));
    const limit = BOX_HALF_SIZE - blockRadius;

    if (this.state.solidCenterX < -limit) {
      this.state.solidCenterX = -limit;
      this.state.solidVelX = Math.max(0, -this.state.solidVelX * 0.15);
    } else if (this.state.solidCenterX > limit) {
      this.state.solidCenterX = limit;
      this.state.solidVelX = Math.min(0, -this.state.solidVelX * 0.15);
    }

    if (this.state.solidCenterY < -limit) {
      this.state.solidCenterY = -limit;
      this.state.solidVelY = Math.max(0, -this.state.solidVelY * 0.1);
    } else if (this.state.solidCenterY > limit) {
      this.state.solidCenterY = limit;
      this.state.solidVelY = Math.min(0, -this.state.solidVelY * 0.1);
    }

    if (this.state.solidCenterZ < -limit) {
      this.state.solidCenterZ = -limit;
      this.state.solidVelZ = Math.max(0, -this.state.solidVelZ * 0.15);
    } else if (this.state.solidCenterZ > limit) {
      this.state.solidCenterZ = limit;
      this.state.solidVelZ = Math.min(0, -this.state.solidVelZ * 0.15);
    }
  }
}