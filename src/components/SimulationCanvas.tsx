import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { NO_MATERIAL, type Material } from '@/data/materials';
import { MatterSimulationEngine } from '@/simulation/MatterSimulationEngine';
import type { SimulationTelemetry, ViewMode } from '@/types/lab';
import LaboratoryBox, { OverheadLamp } from './canvas/LaboratoryBox';
import { MacroScene } from './canvas/MacroScene';
import NanoLensOverlay from './canvas/NanoLensOverlay';
import { NanoScene } from './canvas/NanoScene';

const ORIGIN_VEC = new THREE.Vector3(0, 0, 0);
const FAR_CAMERA_POS = new THREE.Vector3(0, 0.9, 4.95);
const NEAR_CAMERA_POS = new THREE.Vector3(0, 0.34, 3.18);
const ZOOM_THRESHOLD_DISTANCE = 3.65;
const ZOOMED_MAX_DISTANCE = 3.35;
const ZOOMED_MIN_DISTANCE = 2.45;

export interface SimulationCanvasProps {
  material: Material;
  temperatureC: number;
  pressurePa: number;
  viewMode: ViewMode;
  temperatureLabel: string;
  pressureLabel: string;
  onReset: () => void;
}

interface SceneControllerProps {
  engine: MatterSimulationEngine;
  viewMode: ViewMode;
  isZoomedIn: boolean;
  zoomTargetRef: React.MutableRefObject<THREE.Vector3 | null>;
  controlsRef: React.RefObject<ComponentRef<typeof OrbitControls> | null>;
  onTelemetrySample: (telemetry: SimulationTelemetry) => void;
  onZoomLocked: () => void;
  onOrientationChange: (rollZ: number, pitchX: number) => void;
}

function SceneController({
  engine,
  viewMode,
  isZoomedIn,
  zoomTargetRef,
  controlsRef,
  onTelemetrySample,
  onZoomLocked,
  onOrientationChange,
}: SceneControllerProps) {
  const { camera } = useThree();
  const telemetryAccRef = useRef(0);
  const lastViewModeRef = useRef<ViewMode>(viewMode);

  // Al entrar en vista nano, emite una muestra inmediata para la leyenda
  useEffect(() => {
    if (viewMode === 'nano' && lastViewModeRef.current !== 'nano') {
      onTelemetrySample(engine.getTelemetry());
      telemetryAccRef.current = 0;
    }
    lastViewModeRef.current = viewMode;
  }, [engine, onTelemetrySample, viewMode]);

  useFrame((_, delta) => {
    engine.step(delta);

    // Transición suave de acercamiento al hacer clic en la caja o elegir compuesto
    const target = zoomTargetRef.current;
    if (target) {
      camera.position.lerp(target, Math.min(1, delta * 6.5));
      if (controlsRef.current) {
        controlsRef.current.target.lerp(ORIGIN_VEC, Math.min(1, delta * 8));
        controlsRef.current.update();
      }
      if (camera.position.distanceTo(target) < 0.025) {
        camera.position.copy(target);
        zoomTargetRef.current = null;
        if (!isZoomedIn) {
          onZoomLocked();
        }
      }
    }

    // Una vez cruzado el umbral de acercamiento, se bloquea para no volver a alejarse
    if (!isZoomedIn && camera.position.length() <= ZOOM_THRESHOLD_DISTANCE) {
      onZoomLocked();
    }

    const orient = engine.getOrientation();
    onOrientationChange(orient.rollZ, orient.pitchX);

    // #10: Suspende muestreo periódico a 10 Hz en vista macro cuando la leyenda nano está oculta
    if (viewMode === 'nano') {
      telemetryAccRef.current += delta;
      if (telemetryAccRef.current >= 0.1) {
        telemetryAccRef.current = 0;
        onTelemetrySample(engine.getTelemetry());
      }
    }
  });

  return null;
}

export function SimulationCanvas({
  material,
  temperatureC,
  pressurePa,
  viewMode,
  temperatureLabel,
  pressureLabel,
  onReset,
}: SimulationCanvasProps) {
  const engine = useMemo(() => new MatterSimulationEngine(), []);
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const zoomTargetRef = useRef<THREE.Vector3 | null>(null);
  const isDraggingBoxRef = useRef(false);
  const dragStartRef = useRef<{ x: number; y: number; rollZ: number; pitchX: number }>({
    x: 0,
    y: 0,
    rollZ: 0,
    pitchX: 0,
  });

  const [telemetry, setTelemetry] = useState<SimulationTelemetry>(() => engine.getTelemetry());
  const [isPaused, setIsPaused] = useState<boolean>(() => engine.isPaused());
  const [isZoomedIn, setIsZoomedIn] = useState(false);
  const [isBoxHovered, setIsBoxHovered] = useState(false);
  const [orientation, setOrientation] = useState(() => engine.getOrientation());

  const triggerZoomIn = useCallback(() => {
    if (!isZoomedIn && !zoomTargetRef.current) {
      zoomTargetRef.current = NEAR_CAMERA_POS.clone();
    }
  }, [isZoomedIn]);

  const handleZoomLocked = useCallback(() => {
    setIsZoomedIn(true);
  }, []);

  // Sincronización de condiciones y compuesto con el motor único compartido
  useEffect(() => {
    engine.setConditions(temperatureC, pressurePa);
  }, [engine, temperatureC, pressurePa]);

  useEffect(() => {
    if (engine.getMaterial().id !== material.id) {
      engine.setMaterial(material, true);
      if (viewMode === 'nano') {
        setTelemetry(engine.getTelemetry());
      }
    }
    if (material.id !== NO_MATERIAL.id) {
      triggerZoomIn();
    }
  }, [engine, material, triggerZoomIn, viewMode]);

  useEffect(() => {
    document.body.style.cursor =
      !isZoomedIn && isBoxHovered && viewMode === 'macro' ? 'pointer' : 'auto';
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, [isBoxHovered, isZoomedIn, viewMode]);

  const handleTogglePause = useCallback(() => {
    const next = !engine.isPaused();
    engine.setPaused(next);
    setIsPaused(next);
  }, [engine]);

  const handleLevel = useCallback(() => {
    if (!isZoomedIn || viewMode === 'nano') return;
    engine.levelOrientation();
  }, [engine, isZoomedIn, viewMode]);

  const handleOrientationSync = useCallback((rollZ: number, pitchX: number) => {
    setOrientation((prev) =>
      Math.abs(prev.rollZ - rollZ) < 1e-4 && Math.abs(prev.pitchX - pitchX) < 1e-4
        ? prev
        : { rollZ, pitchX }
    );
  }, []);

  const canRotateBox = isZoomedIn && viewMode === 'macro';
  const isAlreadyLeveled = Math.hypot(orientation.rollZ, orientation.pitchX) < 0.002;
  const canLevel = canRotateBox && !isAlreadyLeveled;

  const handleChamberPointerDown = useCallback(
    (e: THREE.Event & { stopPropagation: () => void; clientX?: number; clientY?: number }) => {
      if (!canRotateBox) return;
      e.stopPropagation();
      isDraggingBoxRef.current = true;
      if (controlsRef.current) {
        controlsRef.current.enabled = false;
      }
      const current = engine.getOrientation();
      dragStartRef.current = {
        x: e.clientX ?? 0,
        y: e.clientY ?? 0,
        rollZ: current.rollZ,
        pitchX: current.pitchX,
      };
      // Cancelar animación de nivelación al rotar manualmente (B7)
      engine.setOrientation(current.rollZ, current.pitchX);
    },
    [canRotateBox, engine]
  );

  useEffect(() => {
    const onPointerMove = (ev: PointerEvent) => {
      if (!isDraggingBoxRef.current) return;
      const dx = ev.clientX - dragStartRef.current.x;
      const dy = ev.clientY - dragStartRef.current.y;
      const sensitivity = 0.0075;
      const nextRoll = dragStartRef.current.rollZ - dx * sensitivity;
      const nextPitch = dragStartRef.current.pitchX + dy * sensitivity;
      engine.setOrientation(nextRoll, nextPitch);
    };

    const onPointerUp = () => {
      if (!isDraggingBoxRef.current) return;
      isDraggingBoxRef.current = false;
      if (controlsRef.current) {
        controlsRef.current.enabled = true;
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [engine]);

  const rollDeg = Math.round((orientation.rollZ * 180) / Math.PI);
  const pitchDeg = Math.round((orientation.pitchX * 180) / Math.PI);

  return (
    <div className="relative h-full w-full min-h-[460px] select-none overflow-hidden rounded-2xl border border-slate-800/80 bg-[#050810] shadow-inner">
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{
          position: [FAR_CAMERA_POS.x, FAR_CAMERA_POS.y, FAR_CAMERA_POS.z],
          fov: 40,
          near: 0.1,
          far: 45,
        }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
      >
        <color attach="background" args={['#050810']} />
        <ambientLight intensity={0.28} />
        <directionalLight position={[2.5, 4.5, 3.5]} intensity={0.85} castShadow />
        <pointLight position={[-2.5, -1.8, -2.5]} intensity={0.25} />

        <OverheadLamp isZoomedIn={isZoomedIn} />

        <SceneController
          engine={engine}
          viewMode={viewMode}
          isZoomedIn={isZoomedIn}
          zoomTargetRef={zoomTargetRef}
          controlsRef={controlsRef}
          onTelemetrySample={setTelemetry}
          onZoomLocked={handleZoomLocked}
          onOrientationChange={handleOrientationSync}
        />

        <group
          rotation={[orientation.pitchX, 0, orientation.rollZ]}
          onPointerDown={handleChamberPointerDown}
        >
          <LaboratoryBox
            isZoomedIn={isZoomedIn}
            targetTempC={temperatureC}
            onBoxClick={triggerZoomIn}
            onBoxHoverChange={setIsBoxHovered}
          />

          {viewMode === 'macro' ? (
            <MacroScene engine={engine} />
          ) : (
            <NanoScene engine={engine} />
          )}
        </group>

        <OrbitControls
          ref={controlsRef}
          enablePan={false}
          minDistance={ZOOMED_MIN_DISTANCE}
          maxDistance={isZoomedIn ? ZOOMED_MAX_DISTANCE : 6.2}
          enableRotate={viewMode === 'macro'}
          onStart={() => {
            if (isZoomedIn) {
              zoomTargetRef.current = null;
            }
          }}
        />
      </Canvas>

      {/* HUD superior izquierdo: lectura de condiciones y botón de vaciado */}
      <div className="pointer-events-none absolute top-3 left-3 z-20 flex flex-wrap items-center gap-2">
        <div className="rounded-xl border border-slate-700/75 bg-slate-950/80 px-3 py-1.5 text-xs text-slate-200 backdrop-blur-md">
          <span className="font-semibold text-slate-100">{material.name}</span>
          <span className="mx-1.5 text-slate-500">·</span>
          <span className="font-mono text-sky-300">{temperatureLabel}</span>
          <span className="mx-1.5 text-slate-500">·</span>
          <span className="font-mono text-amber-300">{pressureLabel}</span>
        </div>

        {material.id !== NO_MATERIAL.id && (
          <button
            type="button"
            onClick={onReset}
            className="pointer-events-auto rounded-xl border border-slate-700/80 bg-slate-900/85 px-2.5 py-1.5 text-xs font-medium text-slate-200 backdrop-blur-md transition hover:border-rose-400/60 hover:text-rose-200"
          >
            Vaciar cámara
          </button>
        )}
      </div>

      {/* Superposición óptica de vista nano */}
      <NanoLensOverlay
        active={viewMode === 'nano'}
        material={material}
        telemetry={telemetry}
      />

      {/* B7: Controles de inclinación y botón Nivelar */}
      <div className="pointer-events-auto absolute bottom-4 left-4 z-30 flex items-center gap-2 rounded-lg border border-slate-700/70 bg-slate-950/85 px-3 py-1.5 text-xs text-slate-200 backdrop-blur-sm">
        <span className="font-mono text-[11px] text-slate-400">
          X: {pitchDeg}° · Z: {rollDeg}°
        </span>
        <button
          type="button"
          onClick={handleLevel}
          disabled={!canLevel}
          title={
            !canRotateBox
              ? 'Nivelar disponible solo en vista cercana macro'
              : 'Restaurar inclinación de la caja a 0°'
          }
          className="rounded border border-slate-600/80 bg-slate-800/90 px-2.5 py-1 font-medium text-slate-100 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Nivelar
        </button>
      </div>

      {/* B6: Botón de pausa/reproducción estilo YouTube en esquina inferior derecha */}
      <button
        type="button"
        onClick={handleTogglePause}
        aria-label={isPaused ? 'Reanudar simulación' : 'Pausar simulación'}
        aria-pressed={isPaused}
        title={isPaused ? 'Reanudar' : 'Pausar'}
        className="pointer-events-auto absolute bottom-4 right-4 z-30 flex h-10 w-10 items-center justify-center rounded-full border border-slate-600/80 bg-slate-950/90 text-slate-100 shadow-lg backdrop-blur-sm transition hover:border-sky-400/70 hover:bg-slate-900 active:scale-95"
      >
        {isPaused ? (
          <svg
            viewBox="0 0 24 24"
            className="h-5 w-5 translate-x-[1px] fill-current"
            aria-hidden="true"
          >
            <path d="M8 5v14l11-7z" />
          </svg>
        ) : (
          <svg
            viewBox="0 0 24 24"
            className="h-5 w-5 fill-current"
            aria-hidden="true"
          >
            <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />
          </svg>
        )}
      </button>
    </div>
  );
}

export default SimulationCanvas;