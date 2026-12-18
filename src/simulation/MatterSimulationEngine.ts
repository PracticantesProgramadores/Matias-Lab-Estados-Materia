import { NO_MATERIAL, type Material } from '@/data/materials';
import {
  computeAirDensityKgM3,
  getPhaseBoundariesC,
  type PhaseBoundariesC,
} from '@/lib/thermodynamics';
import { ATM_IN_PA } from '@/lib/units';
import type {
  BoxOrientation,
  QualityLevel,
  SimulationTelemetry,
  WallAdhesionTrace,
} from '@/types/lab';
import type { ParcelSolver } from './ParcelSolver';
import { SimulationClock, type SimulationClockSnapshot } from './SimulationClock';
import {
  AIR_MOLECULE_COUNT,
  BOX_HALF_SIZE,
  createSimulationState,
  MAX_PARCEL_COUNT,
  type SimulationState,
} from './SimulationState';
import type { RngFn } from './simulationUtils';
import { AirMoleculesModule } from './modules/AirMoleculesModule';
import { MaterialSetupModule } from './modules/MaterialSetupModule';
import { OrientationGravityModule } from './modules/OrientationGravityModule';
import { ParcelMechanicsSolver } from './modules/ParcelMechanicsSolver';
import { ParcelThermodynamicsModule } from './modules/ParcelThermodynamicsModule';
import { QualityTelemetryModule } from './modules/QualityTelemetryModule';
import { SolidMacroBodyModule } from './modules/SolidMacroBodyModule';
import { WallTracesModule } from './modules/WallTracesModule';

export { AIR_MOLECULE_COUNT, BOX_HALF_SIZE, MAX_PARCEL_COUNT };

interface MutableSolverContext {
  airDensity: number;
  bounds: PhaseBoundariesC;
}

export class MatterSimulationEngine {
  public readonly posX: Float32Array;
  public readonly posY: Float32Array;
  public readonly posZ: Float32Array;

  public readonly velX: Float32Array;
  public readonly velY: Float32Array;
  public readonly velZ: Float32Array;

  public readonly restX: Float32Array;
  public readonly restY: Float32Array;
  public readonly restZ: Float32Array;

  public readonly tempC: Float32Array;
  public readonly latentProgress: Float32Array;
  public readonly phaseValue: Float32Array;
  public readonly dissociationValue: Float32Array;
  public readonly chargeState: Int8Array;
  public readonly chargeAffinityRoll: Float32Array;
  public readonly wallStick: Float32Array;

  public readonly airPosX: Float32Array;
  public readonly airPosY: Float32Array;
  public readonly airPosZ: Float32Array;
  public readonly airVelX: Float32Array;
  public readonly airVelY: Float32Array;
  public readonly airVelZ: Float32Array;
  public readonly airIonization: Float32Array;
  public readonly airChargeState: Int8Array;

  public readonly wallTraces: WallAdhesionTrace[];

  private readonly state: SimulationState;
  private readonly orientationGravityModule: OrientationGravityModule;
  private readonly materialSetupModule: MaterialSetupModule;
  private readonly parcelThermodynamicsModule: ParcelThermodynamicsModule;
  private readonly solidMacroBodyModule: SolidMacroBodyModule;
  private readonly parcelSolver: ParcelSolver;
  private readonly wallTracesModule: WallTracesModule;
  private readonly airMoleculesModule: AirMoleculesModule;
  private readonly qualityTelemetryModule: QualityTelemetryModule;
  private readonly solverContext: MutableSolverContext;

  constructor(rng: RngFn = Math.random) {
    this.state = createSimulationState(rng);

    this.posX = this.state.posX;
    this.posY = this.state.posY;
    this.posZ = this.state.posZ;
    this.velX = this.state.velX;
    this.velY = this.state.velY;
    this.velZ = this.state.velZ;
    this.restX = this.state.restX;
    this.restY = this.state.restY;
    this.restZ = this.state.restZ;
    this.tempC = this.state.tempC;
    this.latentProgress = this.state.latentProgress;
    this.phaseValue = this.state.phaseValue;
    this.dissociationValue = this.state.dissociationValue;
    this.chargeState = this.state.chargeState;
    this.chargeAffinityRoll = this.state.chargeAffinityRoll;
    this.wallStick = this.state.wallStick;

    this.airPosX = this.state.airPosX;
    this.airPosY = this.state.airPosY;
    this.airPosZ = this.state.airPosZ;
    this.airVelX = this.state.airVelX;
    this.airVelY = this.state.airVelY;
    this.airVelZ = this.state.airVelZ;
    this.airIonization = this.state.airIonization;
    this.airChargeState = this.state.airChargeState;

    this.wallTraces = this.state.wallTraces;

    this.orientationGravityModule = new OrientationGravityModule(this.state);
    this.materialSetupModule = new MaterialSetupModule(this.state, rng);
    this.parcelThermodynamicsModule = new ParcelThermodynamicsModule(this.state);
    this.solidMacroBodyModule = new SolidMacroBodyModule(this.state);
    this.wallTracesModule = new WallTracesModule(this.state, rng);
    this.parcelSolver = new ParcelMechanicsSolver(this.wallTracesModule, rng);
    this.airMoleculesModule = new AirMoleculesModule(this.state, rng);
    this.qualityTelemetryModule = new QualityTelemetryModule(this.state, rng);

    this.solverContext = {
      airDensity: computeAirDensityKgM3(this.state.airTempC, this.state.pressurePa),
      bounds: getPhaseBoundariesC(NO_MATERIAL, 1),
    };

    this.airMoleculesModule.init();
    this.orientationGravityModule.updateGravityVector();
  }

  public getClock(): SimulationClock {
    return this.state.clock;
  }

  public getClockSnapshot(): SimulationClockSnapshot {
    return this.state.clock.getSnapshot();
  }

  public getSimulationTime(): number {
    return this.state.clock.elapsedSeconds;
  }

  public setTimeScale(scale: number): void {
    this.state.clock.setTimeScale(scale);
  }

  public getTimeScale(): number {
    return this.state.clock.timeScale;
  }

  public get airTempC(): number {
    return this.state.airTempC;
  }

  public get solidCenterX(): number {
    return this.state.solidCenterX;
  }
  public set solidCenterX(v: number) {
    this.state.solidCenterX = v;
  }

  public get solidCenterY(): number {
    return this.state.solidCenterY;
  }
  public set solidCenterY(v: number) {
    this.state.solidCenterY = v;
  }

  public get solidCenterZ(): number {
    return this.state.solidCenterZ;
  }
  public set solidCenterZ(v: number) {
    this.state.solidCenterZ = v;
  }

  public get solidVelX(): number {
    return this.state.solidVelX;
  }
  public set solidVelX(v: number) {
    this.state.solidVelX = v;
  }

  public get solidVelY(): number {
    return this.state.solidVelY;
  }
  public set solidVelY(v: number) {
    this.state.solidVelY = v;
  }

  public get solidVelZ(): number {
    return this.state.solidVelZ;
  }
  public set solidVelZ(v: number) {
    this.state.solidVelZ = v;
  }

  public get solidSpinX(): number {
    return this.state.solidSpinX;
  }
  public set solidSpinX(v: number) {
    this.state.solidSpinX = v;
  }

  public get solidSpinZ(): number {
    return this.state.solidSpinZ;
  }
  public set solidSpinZ(v: number) {
    this.state.solidSpinZ = v;
  }

  public get shapeSeed(): number {
    return this.state.shapeSeed;
  }
  public set shapeSeed(v: number) {
    this.state.shapeSeed = v;
  }

  public get dropProgress(): number {
    return this.state.dropProgress;
  }
  public set dropProgress(v: number) {
    this.state.dropProgress = v;
  }

  public setOrientation(rollZ: number, pitchX: number): void {
    this.orientationGravityModule.setOrientation(rollZ, pitchX, true);
  }

  public getOrientation(): BoxOrientation {
    return this.orientationGravityModule.getOrientation();
  }

  public levelOrientation(): void {
    this.orientationGravityModule.startLeveling();
  }

  public isLeveling(): boolean {
    return this.orientationGravityModule.isLeveling();
  }

  public setPaused(paused: boolean): void {
    this.state.isPaused = paused;
    this.state.clock.setPaused(paused);
  }

  public isPaused(): boolean {
    return this.state.isPaused;
  }

  public setConditions(tempC: number, pressurePa: number): void {
    this.state.targetTempC = tempC;
    this.state.pressurePa = Math.max(0.01 * ATM_IN_PA, pressurePa);
  }

  public setQuality(level: QualityLevel): void {
    this.qualityTelemetryModule.setQuality(level);
  }

  public getQuality(): QualityLevel {
    return this.qualityTelemetryModule.getQuality();
  }

  public getActiveCount(): number {
    return this.qualityTelemetryModule.getActiveCount();
  }

  public getMaterial(): Material {
    return this.materialSetupModule.getMaterial();
  }

  public setMaterial(material: Material, withDropAnimation = true): void {
    this.materialSetupModule.setMaterial(material, withDropAnimation);
  }

  public step(deltaSeconds: number): void {
    const clampedDelta = Math.min(0.05, Math.max(0, deltaSeconds));

    // La animación suave de nivelación opera incluso si la simulación está en pausa
    this.orientationGravityModule.stepLeveling(clampedDelta);

    this.state.clock.advance(clampedDelta, () => {
      this.integrateStep();
    });
  }

  private integrateStep(): void {
    // 1. Cinética, temperatura gradual e ionización del aire consumiendo state.clock
    this.airMoleculesModule.step();

    if (this.state.material.id === NO_MATERIAL.id || !this.state.material.properties) {
      return;
    }

    const count = this.state.activeCount;
    const pressureAtm = this.state.pressurePa / ATM_IN_PA;
    const bounds = getPhaseBoundariesC(this.state.material, pressureAtm);
    const airDensity = computeAirDensityKgM3(this.state.airTempC, this.state.pressurePa);

    // 2. Reconstruir tabla espacial una vez por subpaso
    this.state.grid.clear();
    for (let i = 0; i < count; i++) {
      this.state.grid.insert(i, this.state.posX[i], this.state.posY[i], this.state.posZ[i]);
    }

    // 3. Transferencia de calor, cambio de fase continuo (phi), disociación e ionización
    this.parcelThermodynamicsModule.step(bounds, pressureAtm);

    // 4. Dinámica rígida del cuerpo sólido
    this.solidMacroBodyModule.step();

    // 5. Mecánica de parcelas por régimen (sólido / líquido / gas-plasma)
    this.solverContext.airDensity = airDensity;
    this.solverContext.bounds = bounds;
    this.parcelSolver.step(this.state, this.solverContext, this.state.clock.deltaSeconds);

    // 6. Enfriamiento, cristalización y evaporación de marcas líquidas adheridas a paredes
    this.wallTracesModule.step();
  }

  public getTelemetry(): SimulationTelemetry {
    return this.qualityTelemetryModule.getTelemetry();
  }
}