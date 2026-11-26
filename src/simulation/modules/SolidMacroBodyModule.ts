import { BOX_HALF_SIZE, type SimulationState } from '../SimulationState';

/**
 * Integra la dinámica rígida del bloque sólido macroscópico:
 * animación de caída inicial, lubricación por fusión basal, fricción
 * estática/cinética en plano inclinado, rotación por rodadura y
 * colisión contra las 6 paredes interiores de la caja.
 */
export class SolidMacroBodyModule {
  private readonly state: SimulationState;

  constructor(state: SimulationState) {
    this.state = state;
  }

  public step(dt: number): void {
    const props = this.state.material.properties;
    if (!props) return;

    const count = this.state.activeCount;

    let solidSum = 0;
    let bottomLiquidSum = 0;
    let bottomCount = 0;

    for (let i = 0; i < count; i++) {
      const isSolid = Math.max(0, 1 - this.state.phaseValue[i]);
      solidSum += isSolid;
      if (this.state.posY[i] < this.state.solidCenterY - 0.15) {
        bottomLiquidSum += Math.max(0, 1 - Math.abs(this.state.phaseValue[i] - 1));
        bottomCount++;
      }
    }

    const avgSolid = solidSum / count;
    if (avgSolid < 0.08) return;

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

    this.state.solidSpinZ -= this.state.solidVelX * dt * 1.2;
    this.state.solidSpinX += this.state.solidVelZ * dt * 1.2;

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