import type { BoxOrientation } from '@/types/lab';
import type { SimulationState } from '../SimulationState';
import { clampAngle } from '../simulationUtils';

/**
 * Gestiona la orientación de la caja (acotada a ±45° en cada eje),
 * proyecta el vector de gravedad local respecto a la inclinación
 * y controla el retorno animado a (0°, 0°) mediante "Nivelar".
 */
export class OrientationGravityModule {
  private readonly state: SimulationState;

  constructor(state: SimulationState) {
    this.state = state;
  }

  public updateGravityVector(): void {
    const g = 9.81;
    const { rollZ, pitchX } = this.state.orientation;
    const sinR = Math.sin(rollZ);
    const cosR = Math.cos(rollZ);
    const sinP = Math.sin(pitchX);
    const cosP = Math.cos(pitchX);

    this.state.gravityLocalX = -g * sinR * cosP;
    this.state.gravityLocalY = -g * cosR * cosP;
    this.state.gravityLocalZ = g * sinP;
  }

  public setOrientation(rollZ: number, pitchX: number, cancelLeveling = true): void {
    if (cancelLeveling) {
      this.state.isLeveling = false;
    }
    this.state.orientation.rollZ = clampAngle(rollZ);
    this.state.orientation.pitchX = clampAngle(pitchX);
    this.updateGravityVector();
  }

  public getOrientation(): BoxOrientation {
    return { ...this.state.orientation };
  }

  public startLeveling(): void {
    const { rollZ, pitchX } = this.state.orientation;
    if (Math.hypot(rollZ, pitchX) < 1e-4) {
      this.state.orientation.rollZ = 0;
      this.state.orientation.pitchX = 0;
      this.state.isLeveling = false;
      this.updateGravityVector();
      return;
    }
    this.state.isLeveling = true;
  }

  public isLeveling(): boolean {
    return this.state.isLeveling;
  }

  public stepLeveling(dt: number): boolean {
    if (!this.state.isLeveling) return false;

    const blend = 1 - Math.exp(-6.5 * dt);
    const nextRoll = this.state.orientation.rollZ * (1 - blend);
    const nextPitch = this.state.orientation.pitchX * (1 - blend);

    if (Math.hypot(nextRoll, nextPitch) < 0.0015) {
      this.state.orientation.rollZ = 0;
      this.state.orientation.pitchX = 0;
      this.state.isLeveling = false;
    } else {
      this.state.orientation.rollZ = nextRoll;
      this.state.orientation.pitchX = nextPitch;
    }

    this.updateGravityVector();
    return true;
  }
}