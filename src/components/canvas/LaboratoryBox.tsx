import { useMemo } from 'react';
import * as THREE from 'three';
import { BOX_HALF_SIZE } from '@/simulation/MatterSimulationEngine';

interface LaboratoryBoxProps {
  isZoomedIn: boolean;
  targetTempC: number;
  onBoxClick: () => void;
  onBoxHoverChange: (hovered: boolean) => void;
}

const INNER_SIZE = BOX_HALF_SIZE * 2; // 1.92
const WALL_THICKNESS = 0.06;
const OUTER_SIZE = INNER_SIZE + WALL_THICKNESS * 2; // 2.04
const FRAME_THICKNESS = 0.075;
const VISOR_OPENING = 1.48; // Apertura central del visor frontal

/**
 * Construye la textura procedural con retícula de medición calibrada para las
 * paredes interiores de la caja de experimentación.
 */
function createChamberGridTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0e1420';
  ctx.fillRect(0, 0, size, size);

  // Subdivisión fina
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  ctx.lineWidth = 1;
  const stepMinor = size / 16;
  for (let i = 0; i <= 16; i++) {
    const p = i * stepMinor;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  // Subdivisión principal
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
  ctx.lineWidth = 1.5;
  const stepMajor = size / 4;
  for (let i = 0; i <= 4; i++) {
    const p = i * stepMajor;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  // Marco perimetral sutil
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.25)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, size - 4, size - 4);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/**
 * Lámpara superior del laboratorio que ilumina tenuemente la caja desde arriba
 * en la vista inicial oscura y proyecta luz cálida hacia el interior.
 */
export function OverheadLamp({ isZoomedIn }: { isZoomedIn: boolean }) {
  return (
    <group position={[0, 3.05, 0.15]}>
      {/* Cable de suspensión */}
      <mesh position={[0, 1.2, 0]}>
        <cylinderGeometry args={[0.018, 0.018, 2.4, 12]} />
        <meshStandardMaterial color="#1e293b" roughness={0.6} metalness={0.7} />
      </mesh>

      {/* Pantalla cónica de la lámpara */}
      <mesh position={[0, 0, 0]}>
        <cylinderGeometry args={[0.16, 0.44, 0.28, 24, 1, true]} />
        <meshStandardMaterial
          color="#18202c"
          roughness={0.45}
          metalness={0.8}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Tapa superior de la pantalla */}
      <mesh position={[0, 0.14, 0]}>
        <cylinderGeometry args={[0.16, 0.16, 0.03, 24]} />
        <meshStandardMaterial color="#0f172a" roughness={0.5} metalness={0.8} />
      </mesh>

      {/* Difusor cálido visible */}
      <mesh position={[0, -0.11, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.38, 24]} />
        <meshBasicMaterial color="#fde68a" />
      </mesh>

      {/* Luz cálida tenue desde arriba */}
      <spotLight
        position={[0, -0.12, 0]}
        angle={0.52}
        penumbra={0.88}
        intensity={isZoomedIn ? 14 : 18}
        distance={11}
        decay={1.6}
        color="#ffedd5"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-bias={-0.0005}
      />
    </group>
  );
}

/**
 * Caja de contención térmica con visor central frontal y marco estructural.
 * Se renderiza en el origen local del grupo rotatorio de la simulación.
 */
export default function LaboratoryBox({
  isZoomedIn,
  targetTempC,
  onBoxClick,
  onBoxHoverChange,
}: LaboratoryBoxProps) {
  const chamberTexture = useMemo(() => createChamberGridTexture(), []);

  // Tinte emissivo sutil en los bordes térmicos según la temperatura aplicada
  const thermalRimColor = useMemo(() => {
    if (targetTempC < -20) return '#38bdf8';
    if (targetTempC < 120) return '#334155';
    if (targetTempC < 900) return '#d97706';
    if (targetTempC < 4000) return '#ea580c';
    return '#818cf8';
  }, [targetTempC]);

  const thermalRimIntensity = useMemo(() => {
    if (targetTempC < -20) return Math.min(0.45, Math.abs(targetTempC + 20) / 400);
    if (targetTempC <= 120) return 0.05;
    return Math.min(0.65, (targetTempC - 120) / 3500);
  }, [targetTempC]);

  const halfOuter = OUTER_SIZE / 2;
  const halfInner = BOX_HALF_SIZE;
  const sideBandWidth = (OUTER_SIZE - VISOR_OPENING) / 2;
  const visorOffset = VISOR_OPENING / 2 + sideBandWidth / 2;

  // Posiciones de los 12 pilares estructurales del marco
  const frameBars = useMemo(() => {
    const o = halfOuter;
    const f = FRAME_THICKNESS;
    const len = OUTER_SIZE + f;
    return [
      // 4 verticales
      { pos: [-o, 0, -o] as [number, number, number], size: [f, len, f] as [number, number, number] },
      { pos: [o, 0, -o] as [number, number, number], size: [f, len, f] as [number, number, number] },
      { pos: [-o, 0, o] as [number, number, number], size: [f, len, f] as [number, number, number] },
      { pos: [o, 0, o] as [number, number, number], size: [f, len, f] as [number, number, number] },
      // 4 horizontales X
      { pos: [0, -o, -o] as [number, number, number], size: [len, f, f] as [number, number, number] },
      { pos: [0, o, -o] as [number, number, number], size: [len, f, f] as [number, number, number] },
      { pos: [0, -o, o] as [number, number, number], size: [len, f, f] as [number, number, number] },
      { pos: [0, o, o] as [number, number, number], size: [len, f, f] as [number, number, number] },
      // 4 horizontales Z
      { pos: [-o, -o, 0] as [number, number, number], size: [f, f, len] as [number, number, number] },
      { pos: [o, -o, 0] as [number, number, number], size: [f, f, len] as [number, number, number] },
      { pos: [-o, o, 0] as [number, number, number], size: [f, f, len] as [number, number, number] },
      { pos: [o, o, 0] as [number, number, number], size: [f, f, len] as [number, number, number] },
    ];
  }, [halfOuter]);

  return (
    <group
      onClick={(e) => {
        if (!isZoomedIn) {
          e.stopPropagation();
          onBoxClick();
        }
      }}
      onPointerOver={(e) => {
        if (!isZoomedIn) {
          e.stopPropagation();
          onBoxHoverChange(true);
        }
      }}
      onPointerOut={() => {
        onBoxHoverChange(false);
      }}
    >
      {/* Volumen de impacto invisible para facilitar el clic en la vista lejana */}
      {!isZoomedIn && (
        <mesh>
          <boxGeometry args={[OUTER_SIZE + 0.15, OUTER_SIZE + 0.15, OUTER_SIZE + 0.15]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}

      {/* Marco estructural metálico oscuro */}
      {frameBars.map((bar, idx) => (
        <mesh key={idx} position={bar.pos} castShadow receiveShadow>
          <boxGeometry args={bar.size} />
          <meshStandardMaterial color="#1e293b" roughness={0.35} metalness={0.82} />
        </mesh>
      ))}

      {/* Pared trasera calibrada */}
      <mesh position={[0, 0, -halfInner - WALL_THICKNESS / 2]} receiveShadow>
        <boxGeometry args={[INNER_SIZE, INNER_SIZE, WALL_THICKNESS]} />
        <meshStandardMaterial
          map={chamberTexture}
          roughness={0.65}
          metalness={0.2}
          emissive={thermalRimColor}
          emissiveIntensity={thermalRimIntensity * 0.4}
        />
      </mesh>

      {/* Suelo interior calibrado */}
      <mesh position={[0, -halfInner - WALL_THICKNESS / 2, 0]} receiveShadow>
        <boxGeometry args={[INNER_SIZE, WALL_THICKNESS, INNER_SIZE]} />
        <meshStandardMaterial
          map={chamberTexture}
          roughness={0.6}
          metalness={0.25}
          emissive={thermalRimColor}
          emissiveIntensity={thermalRimIntensity * 0.45}
        />
      </mesh>

      {/* Techo interior translucido/oscuro que recibe luz de la lámpara superior */}
      <mesh position={[0, halfInner + WALL_THICKNESS / 2, 0]} receiveShadow>
        <boxGeometry args={[INNER_SIZE, WALL_THICKNESS, INNER_SIZE]} />
        <meshPhysicalMaterial
          color="#1e293b"
          roughness={0.25}
          metalness={0.15}
          transparent
          opacity={0.72}
          depthWrite={false}
          emissive={thermalRimColor}
          emissiveIntensity={thermalRimIntensity * 0.35}
        />
      </mesh>

      {/* Pared lateral izquierda (vidrio templado oscuro con retícula tenue) */}
      <mesh position={[-halfInner - WALL_THICKNESS / 2, 0, 0]} receiveShadow>
        <boxGeometry args={[WALL_THICKNESS, INNER_SIZE, INNER_SIZE]} />
        <meshPhysicalMaterial
          map={chamberTexture}
          color="#1e293b"
          roughness={0.2}
          metalness={0.1}
          transparent
          opacity={0.48}
          depthWrite={false}
        />
      </mesh>

      {/* Pared lateral derecha (vidrio templado oscuro con retícula tenue) */}
      <mesh position={[halfInner + WALL_THICKNESS / 2, 0, 0]} receiveShadow>
        <boxGeometry args={[WALL_THICKNESS, INNER_SIZE, INNER_SIZE]} />
        <meshPhysicalMaterial
          map={chamberTexture}
          color="#1e293b"
          roughness={0.2}
          metalness={0.1}
          transparent
          opacity={0.48}
          depthWrite={false}
        />
      </mesh>

      {/* Cara frontal blindada alrededor del visor central */}
      <group position={[0, 0, halfInner + WALL_THICKNESS / 2]}>
        {/* Franja superior del visor */}
        <mesh position={[0, visorOffset, 0]} castShadow receiveShadow>
          <boxGeometry args={[OUTER_SIZE, sideBandWidth, WALL_THICKNESS]} />
          <meshStandardMaterial color="#111827" roughness={0.42} metalness={0.78} />
        </mesh>

        {/* Franja inferior del visor */}
        <mesh position={[0, -visorOffset, 0]} castShadow receiveShadow>
          <boxGeometry args={[OUTER_SIZE, sideBandWidth, WALL_THICKNESS]} />
          <meshStandardMaterial color="#111827" roughness={0.42} metalness={0.78} />
        </mesh>

        {/* Franja izquierda del visor */}
        <mesh position={[-visorOffset, 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[sideBandWidth, VISOR_OPENING, WALL_THICKNESS]} />
          <meshStandardMaterial color="#111827" roughness={0.42} metalness={0.78} />
        </mesh>

        {/* Franja derecha del visor */}
        <mesh position={[visorOffset, 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[sideBandWidth, VISOR_OPENING, WALL_THICKNESS]} />
          <meshStandardMaterial color="#111827" roughness={0.42} metalness={0.78} />
        </mesh>

        {/* Bisel metálico interior del visor central */}
        <mesh position={[0, VISOR_OPENING / 2, 0.008]}>
          <boxGeometry args={[VISOR_OPENING + 0.04, 0.028, WALL_THICKNESS + 0.015]} />
          <meshStandardMaterial
            color="#475569"
            roughness={0.3}
            metalness={0.85}
            emissive={thermalRimColor}
            emissiveIntensity={thermalRimIntensity * 0.5}
          />
        </mesh>
        <mesh position={[0, -VISOR_OPENING / 2, 0.008]}>
          <boxGeometry args={[VISOR_OPENING + 0.04, 0.028, WALL_THICKNESS + 0.015]} />
          <meshStandardMaterial
            color="#475569"
            roughness={0.3}
            metalness={0.85}
            emissive={thermalRimColor}
            emissiveIntensity={thermalRimIntensity * 0.5}
          />
        </mesh>
        <mesh position={[-VISOR_OPENING / 2, 0, 0.008]}>
          <boxGeometry args={[0.028, VISOR_OPENING + 0.04, WALL_THICKNESS + 0.015]} />
          <meshStandardMaterial
            color="#475569"
            roughness={0.3}
            metalness={0.85}
            emissive={thermalRimColor}
            emissiveIntensity={thermalRimIntensity * 0.5}
          />
        </mesh>
        <mesh position={[VISOR_OPENING / 2, 0, 0.008]}>
          <boxGeometry args={[0.028, VISOR_OPENING + 0.04, WALL_THICKNESS + 0.015]} />
          <meshStandardMaterial
            color="#475569"
            roughness={0.3}
            metalness={0.85}
            emissive={thermalRimColor}
            emissiveIntensity={thermalRimIntensity * 0.5}
          />
        </mesh>

        {/* Cristal óptico del visor (ultra claro y sin bloqueo de profundidad) */}
        <mesh raycast={() => null}>
          <planeGeometry args={[VISOR_OPENING, VISOR_OPENING]} />
          <meshPhysicalMaterial
            color="#e2e8f0"
            roughness={0.06}
            metalness={0.05}
            transparent
            opacity={isZoomedIn ? 0.07 : 0.18}
            depthWrite={false}
          />
        </mesh>
      </group>
    </group>
  );
}