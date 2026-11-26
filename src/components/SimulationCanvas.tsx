import { Canvas, useFrame } from '@react-three/fiber';
import { PerspectiveCamera } from '@react-three/drei';
import { Box, Compass, Eye, RotateCcw } from 'lucide-react';
import { Suspense, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { NO_MATERIAL, type Material } from '@/data/materials';
import { MatterSimulationEngine } from '@/simulation/MatterSimulationEngine';
import type { BoxOrientation, SimulationTelemetry, ViewMode } from '@/types/lab';
import LaboratoryBox, { OverheadLamp } from './canvas/LaboratoryBox';
import MacroScene from './canvas/MacroScene';
import NanoLensOverlay from './canvas/NanoLensOverlay';
import NanoScene from './canvas/NanoScene';

interface SimulationCanvasProps {
  material: Material;
  temperatureC: number;
  pressurePa: number;
  viewMode: ViewMode;
  temperatureLabel: string;
  pressureLabel: string;
  onReset: () => void;
}

const DISTANT_CAM_POS = new THREE.Vector3(0, 1.15, 6.2);
const DISTANT_CAM_TARGET = new THREE.Vector3(0, 0.25, 0);

const ZOOMED_MACRO_CAM_POS = new THREE.Vector3(0, 0.06, 2.95);
const ZOOMED_NANO_CAM_POS = new THREE.Vector3(0, 0.02, 2.48);
const ZOOMED_CAM_TARGET = new THREE.Vector3(0, 0, 0);

const MAX_TILT_RAD = Math.PI / 4; // ±45° (90° de recorrido total)

function clampTilt(rad: number): number {
  return Math.max(-MAX_TILT_RAD, Math.min(MAX_TILT_RAD, rad));
}

function radToDeg(rad: number): number {
  return Math.round((rad * 180) / Math.PI);
}

interface SceneControllerProps {
  engine: MatterSimulationEngine;
  material: Material;
  viewMode: ViewMode;
  isZoomedIn: boolean;
  temperatureC: number;
  orientation: BoxOrientation;
  onBoxClick: () => void;
  onBoxHoverChange: (hovered: boolean) => void;
  onTelemetrySample: (telemetry: SimulationTelemetry) => void;
}

function SceneController({
  engine,
  material,
  viewMode,
  isZoomedIn,
  temperatureC,
  orientation,
  onBoxClick,
  onBoxHoverChange,
  onTelemetrySample,
}: SceneControllerProps) {
  const cameraRef = useRef<THREE.PerspectiveCamera>(null);
  const boxGroupRef = useRef<THREE.Group>(null);
  const currentLookAt = useRef(DISTANT_CAM_TARGET.clone());
  const telemetryTimerRef = useRef(0);

  useFrame((_, delta) => {
    engine.step(delta);

    telemetryTimerRef.current += delta;
    if (telemetryTimerRef.current >= 0.1) {
      telemetryTimerRef.current = 0;
      onTelemetrySample(engine.getTelemetry());
    }

    if (cameraRef.current) {
      const targetPos = !isZoomedIn
        ? DISTANT_CAM_POS
        : viewMode === 'nano'
          ? ZOOMED_NANO_CAM_POS
          : ZOOMED_MACRO_CAM_POS;
      const targetLook = isZoomedIn ? ZOOMED_CAM_TARGET : DISTANT_CAM_TARGET;
      const lerpAlpha = 1 - Math.exp(-5.5 * Math.min(0.05, delta));

      cameraRef.current.position.lerp(targetPos, lerpAlpha);
      currentLookAt.current.lerp(targetLook, lerpAlpha);
      cameraRef.current.lookAt(currentLookAt.current);
    }

    if (boxGroupRef.current) {
      const effectiveRoll = isZoomedIn ? orientation.rollZ : 0;
      const effectivePitch = isZoomedIn ? orientation.pitchX : 0;
      boxGroupRef.current.rotation.set(effectivePitch, 0, effectiveRoll);
    }
  });

  return (
    <>
      <color attach="background" args={['#070a11']} />
      <fog attach="fog" args={['#070a11', 8, 19]} />

      <PerspectiveCamera
        ref={cameraRef}
        makeDefault
        position={[DISTANT_CAM_POS.x, DISTANT_CAM_POS.y, DISTANT_CAM_POS.z]}
        fov={42}
      />

      <ambientLight intensity={isZoomedIn ? 0.34 : 0.14} color="#cbd5e1" />
      <OverheadLamp isZoomedIn={isZoomedIn} />

      {isZoomedIn && (
        <pointLight position={[0, 0.3, 2.2]} intensity={1.8} distance={5} decay={2} color="#e2e8f0" />
      )}

      <mesh position={[0, -1.25, 0]} receiveShadow>
        <cylinderGeometry args={[2.6, 2.9, 0.24, 36]} />
        <meshStandardMaterial color="#0b101b" roughness={0.85} metalness={0.2} />
      </mesh>

      <group ref={boxGroupRef}>
        <LaboratoryBox
          isZoomedIn={isZoomedIn}
          targetTempC={temperatureC}
          onBoxClick={onBoxClick}
          onBoxHoverChange={onBoxHoverChange}
        />

        {viewMode === 'macro' ? (
          <MacroScene engine={engine} material={material} />
        ) : (
          <NanoScene engine={engine} material={material} />
        )}
      </group>
    </>
  );
}

export default function SimulationCanvas({
  material,
  temperatureC,
  pressurePa,
  viewMode,
  temperatureLabel,
  pressureLabel,
  onReset,
}: SimulationCanvasProps) {
  const engineRef = useRef<MatterSimulationEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new MatterSimulationEngine();
  }

  const [isZoomedIn, setIsZoomedIn] = useState(false);
  const [isHoveringBox, setIsHoveringBox] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [orientation, setOrientation] = useState<BoxOrientation>({ rollZ: 0, pitchX: 0 });
  const [telemetry, setTelemetry] = useState<SimulationTelemetry>(() =>
    engineRef.current!.getTelemetry()
  );

  const dragStartRef = useRef<{ x: number; y: number; rollZ: number; pitchX: number } | null>(null);
  const prevMaterialIdRef = useRef<string>(material.id);

  useEffect(() => {
    engineRef.current?.setConditions(temperatureC, pressurePa);
  }, [temperatureC, pressurePa]);

  useEffect(() => {
    if (prevMaterialIdRef.current !== material.id) {
      prevMaterialIdRef.current = material.id;
      engineRef.current?.setMaterial(material, true);

      if (material.id !== NO_MATERIAL.id) {
        setIsZoomedIn(true);
      }
    }
  }, [material]);

  const canRotateBox = isZoomedIn && viewMode === 'macro';

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canRotateBox) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      rollZ: orientation.rollZ,
      pitchX: orientation.pitchX,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canRotateBox || !isDragging || !dragStartRef.current) return;

    const sensitivity = 0.0065;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;

    const nextRollZ = clampTilt(dragStartRef.current.rollZ - dx * sensitivity);
    const nextPitchX = clampTilt(dragStartRef.current.pitchX + dy * sensitivity);

    const nextOrientation = { rollZ: nextRollZ, pitchX: nextPitchX };
    setOrientation(nextOrientation);
    engineRef.current?.setOrientation(nextRollZ, nextPitchX);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDragging) {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      setIsDragging(false);
      dragStartRef.current = null;
    }
  };

  const handleLevelBox = () => {
    const resetOrientation = { rollZ: 0, pitchX: 0 };
    setOrientation(resetOrientation);
    engineRef.current?.setOrientation(0, 0);
  };

  const handleFullReset = () => {
    handleLevelBox();
    setIsZoomedIn(false);
    setIsHoveringBox(false);
    prevMaterialIdRef.current = NO_MATERIAL.id;
    engineRef.current?.setMaterial(NO_MATERIAL, false);
    onReset();
  };

  const hasMaterial = material.id !== NO_MATERIAL.id;
  const title = hasMaterial ? `Visualización 3D: ${material.label}` : 'Visualización 3D';

  const cursorClass = !isZoomedIn
    ? isHoveringBox
      ? 'cursor-pointer'
      : 'cursor-default'
    : canRotateBox
      ? isDragging
        ? 'cursor-grabbing'
        : 'cursor-grab'
      : 'cursor-default';

  const isTilted = Math.abs(orientation.rollZ) > 0.01 || Math.abs(orientation.pitchX) > 0.01;
  const isNanoLensActive = isZoomedIn && viewMode === 'nano';

  return (
    <section className="flex h-full min-h-[480px] flex-col rounded-3xl border border-ink-100 bg-white p-6 shadow-sm lg:min-h-0">
      <header className="flex flex-wrap items-center justify-between gap-3 pb-5">
        <h2 className="text-lg font-semibold text-ink-900">{title}</h2>
        <div className="flex items-center gap-5">
          <dl className="flex items-center gap-4 text-sm tabular-nums text-ink-900">
            <div className="flex items-baseline gap-1.5">
              <dt className="font-medium text-gray-500">T</dt>
              <dd className="font-semibold">{temperatureLabel}</dd>
            </div>
            <div className="flex items-baseline gap-1.5">
              <dt className="font-medium text-gray-500">P</dt>
              <dd className="font-semibold">{pressureLabel}</dd>
            </div>
          </dl>
          <button
            type="button"
            onClick={handleFullReset}
            aria-label="Reiniciar simulación"
            title="Reiniciar simulación"
            className="rounded-full p-2 text-gray-600 transition-colors duration-200 hover:bg-ink-50 hover:text-ink-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-400"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </header>

      <div
        id="simulation-canvas"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`relative flex flex-1 select-none flex-col items-center justify-center overflow-hidden rounded-2xl border border-slate-800 bg-[#070a11] ${cursorClass}`}
      >
        <Suspense fallback={<div className="text-sm font-medium text-slate-400">Cargando laboratorio 3D...</div>}>
          <Canvas shadows dpr={[1, 2]} className="h-full w-full">
            <SceneController
              engine={engineRef.current}
              material={material}
              viewMode={viewMode}
              isZoomedIn={isZoomedIn}
              temperatureC={temperatureC}
              orientation={orientation}
              onBoxClick={() => setIsZoomedIn(true)}
              onBoxHoverChange={setIsHoveringBox}
              onTelemetrySample={setTelemetry}
            />
          </Canvas>
        </Suspense>

        {/* Lente óptica animada, blur exterior y leyenda nítida en escala nanoscópica */}
        <NanoLensOverlay
          active={isNanoLensActive}
          material={material}
          telemetry={telemetry}
        />

        {/* Indicador de interacción en vista lejana */}
        {!isZoomedIn && (
          <div className="pointer-events-none absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-slate-700/70 bg-slate-900/85 px-4 py-2 text-xs font-medium text-slate-200 backdrop-blur-sm">
            <Eye className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
            <span>Haz clic en la caja o selecciona un compuesto para acercar el visor</span>
          </div>
        )}

        {/* Aviso de cámara vacía una vez acercado sin compuesto seleccionado */}
        {isZoomedIn && !hasMaterial && !isNanoLensActive && (
          <div className="pointer-events-none absolute top-4 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-slate-700/70 bg-slate-900/80 px-3.5 py-1.5 text-xs font-medium text-slate-300 backdrop-blur-sm">
            <Box className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
            <span>Cámara con aire · Elige un compuesto en el panel</span>
          </div>
        )}

        {/* Telemetría de inclinación */}
        {isZoomedIn && (
          <div className="absolute bottom-3 left-3 z-20 flex items-center gap-2 rounded-full border border-slate-700/70 bg-slate-900/90 px-3 py-1.5 text-xs tabular-nums text-slate-200 backdrop-blur-sm">
            <Compass className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            <span>
              Inclinación: X {radToDeg(orientation.pitchX)}° · Z {radToDeg(orientation.rollZ)}°
            </span>
            {viewMode === 'nano' ? (
              <span className="ml-1 rounded bg-slate-800 px-1.5 py-0.5 text-[11px] text-amber-300">
                Fija en escala nano
              </span>
            ) : (
              isTilted && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleLevelBox();
                  }}
                  className="ml-1 rounded-full bg-slate-700/80 px-2 py-0.5 text-[11px] font-medium text-slate-100 transition hover:bg-slate-600"
                >
                  Nivelar
                </button>
              )
            )}
          </div>
        )}
      </div>
    </section>
  );
}