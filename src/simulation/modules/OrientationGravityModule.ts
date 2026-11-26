import type { BoxOrientation } from '@/types/lab';
import type { SimulationState } from '../SimulationState';
import { clampAngle } from '../simulationUtils';

/**
 * Gestiona la orientación de la caja (acotada a ±45° en cada eje)
 * y proyecta el vector de gravedad local respecto a la inclinación.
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

  public setOrientation(rollZ: number, pitchX: number): void {
    this.state.orientation.rollZ = clampAngle(rollZ);
    this.state.orientation.pitchX = clampAngle(pitchX);
    this.updateGravityVector();
  }

  public getOrientation(): BoxOrientation {
    return { ...this.state.orientation };
  }
}