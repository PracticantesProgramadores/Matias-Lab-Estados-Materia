import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { NO_MATERIAL, type Material } from '@/data/materials';
import {
  AIR_MOLECULE_COUNT,
  BOX_HALF_SIZE,
  MAX_PARCEL_COUNT,
  type MatterSimulationEngine,
} from '@/simulation/MatterSimulationEngine';

interface NanoSceneProps {
  engine: MatterSimulationEngine;
  material: Material;
}

const MAX_BOND_SEGMENTS = 1600;
const MAX_COMPANION_ATOMS = MAX_PARCEL_COUNT * 2;
const MAX_TOTAL_IONS = MAX_PARCEL_COUNT + AIR_MOLECULE_COUNT;

function createChargeSignTexture(sign: '+' | '-'): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);

  ctx.strokeStyle = '#070a11';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';

  const mid = size / 2;
  const arm = 16;

  ctx.beginPath();
  ctx.moveTo(mid - arm, mid);
  ctx.lineTo(mid + arm, mid);
  if (sign === '+') {
    ctx.moveTo(mid, mid - arm);
    ctx.lineTo(mid, mid + arm);
  }
  ctx.stroke();

  ctx.strokeStyle = sign === '+' ? '#fef08a' : '#bae6fd';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(mid - arm, mid);
  ctx.lineTo(mid + arm, mid);
  if (sign === '+') {
    ctx.moveTo(mid, mid - arm);
    ctx.lineTo(mid, mid + arm);
  }
  ctx.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Vista nanoscópica conectada al motor termodinámico compartido.
 * - Representa disociación molecular progresiva en compuestos poliatómicos
 *   (H2O, CO2, NaCl) frente a vapores monoatómicos (Fe, Hg).
 * - Modela captura de electrones coherente según la afinidad electrónica de cada
 *   compuesto (ej. 0% aniones en Hg, alta presencia de Cl- en NaCl).
 * - Modela también la reacción e ionización del aire de fondo (N2 / O2).
 */
export default function NanoScene({ engine, material }: NanoSceneProps) {
  const moleculesRef = useRef<THREE.InstancedMesh>(null);
  const companionAtomsRef = useRef<THREE.InstancedMesh>(null);
  const airRef = useRef<THREE.InstancedMesh>(null);
  const cationsSignRef = useRef<THREE.InstancedMesh>(null);
  const anionsSignRef = useRef<THREE.InstancedMesh>(null);
  const electronsRef = useRef<THREE.InstancedMesh>(null);
  const bondLinesRef = useRef<THREE.LineSegments>(null);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colorHelper = useMemo(() => new THREE.Color(), []);
  const molColor = useMemo(() => new THREE.Color(), []);
  const compColor = useMemo(() => new THREE.Color(), []);
  const cationColor = useMemo(() => new THREE.Color(), []);
  const anionColor = useMemo(() => new THREE.Color(), []);
  const airNeutralColor = useMemo(() => new THREE.Color('#94a3b8'), []);
  const airCationColor = useMemo(() => new THREE.Color('#fbbf24'), []);
  const airAnionColor = useMemo(() => new THREE.Color('#38bdf8'), []);

  const plusTexture = useMemo(() => createChargeSignTexture('+'), []);
  const minusTexture = useMemo(() => createChargeSignTexture('-'), []);

  const bondPositions = useMemo(() => new Float32Array(MAX_BOND_SEGMENTS * 6), []);

  useEffect(() => {
    return () => {
      plusTexture.dispose();
      minusTexture.dispose();
    };
  }, [plusTexture, minusTexture]);

  useFrame(({ clock, camera }) => {
    const time = clock.getElapsedTime();

    const molMesh = moleculesRef.current;
    const compMesh = companionAtomsRef.current;
    const airMesh = airRef.current;
    const plusMesh = cationsSignRef.current;
    const minusMesh = anionsSignRef.current;
    const elecMesh = electronsRef.current;
    const bonds = bondLinesRef.current;

    const maxInner = BOX_HALF_SIZE - 0.036;
    const clampBound = (v: number) => Math.max(-maxInner, Math.min(maxInner, v));

    let plusIdx = 0;
    let minusIdx = 0;
    let elecIdx = 0;

    // 1. Moléculas de aire de fondo (N2 / O2) reactivas a temperatura y presión
    if (airMesh) {
      airMesh.count = AIR_MOLECULE_COUNT;
      for (let i = 0; i < AIR_MOLECULE_COUNT; i++) {
        const ax = clampBound(engine.airPosX[i]);
        const ay = clampBound(engine.airPosY[i]);
        const az = clampBound(engine.airPosZ[i]);
        const airIon = engine.airIonization[i];
        const airCharge = engine.airChargeState[i];

        dummy.position.set(ax, ay, az);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(0.026 + airIon * 0.004);
        dummy.updateMatrix();
        airMesh.setMatrixAt(i, dummy.matrix);

        colorHelper.copy(airNeutralColor);
        if (airIon > 0.12) {
          colorHelper.lerp(airCharge === -1 ? airAnionColor : airCationColor, airIon);
        }
        airMesh.setColorAt(i, colorHelper);

        // Si el aire alcanza ionización, muestra signos +/- y electrones liberados
        if (airIon > 0.15 && airCharge !== 0) {
          const signScale = 0.04 * Math.min(1, (airIon - 0.15) / 0.35);
          dummy.position.set(clampBound(ax - 0.036), clampBound(ay + 0.032), az);
          dummy.quaternion.copy(camera.quaternion);
          dummy.scale.setScalar(signScale);
          dummy.updateMatrix();

          if (airCharge === 1 && plusMesh && plusIdx < MAX_TOTAL_IONS) {
            plusMesh.setMatrixAt(plusIdx++, dummy.matrix);
          } else if (airCharge === -1 && minusMesh && minusIdx < MAX_TOTAL_IONS) {
            minusMesh.setMatrixAt(minusIdx++, dummy.matrix);
          }

          // Solo los cationes de aire dejan electrón libre; los aniones O- capturan electrón
          if (airCharge === 1 && elecMesh && elecIdx < MAX_TOTAL_IONS) {
            const angle = time * (11.0 + (i % 5) * 1.5) + i;
            const orbitR = 0.05;
            dummy.position.set(
              clampBound(ax + Math.cos(angle) * orbitR),
              clampBound(ay + Math.sin(angle * 1.4) * orbitR),
              clampBound(az + Math.sin(angle) * orbitR)
            );
            dummy.rotation.set(0, 0, 0);
            dummy.scale.setScalar(0.013 * Math.min(1, airIon / 0.3));
            dummy.updateMatrix();
            elecMesh.setMatrixAt(elecIdx++, dummy.matrix);
          }
        }
      }
      airMesh.instanceMatrix.needsUpdate = true;
      if (airMesh.instanceColor) {
        airMesh.instanceColor.needsUpdate = true;
      }
    }

    const props = material.properties;
    if (!molMesh || material.id === NO_MATERIAL.id || !props) {
      if (molMesh) molMesh.count = 0;
      if (compMesh) compMesh.count = 0;
      if (bonds) bonds.geometry.setDrawRange(0, 0);
      if (plusMesh) {
        plusMesh.count = plusIdx;
        plusMesh.instanceMatrix.needsUpdate = true;
      }
      if (minusMesh) {
        minusMesh.count = minusIdx;
        minusMesh.instanceMatrix.needsUpdate = true;
      }
      if (elecMesh) {
        elecMesh.count = elecIdx;
        elecMesh.instanceMatrix.needsUpdate = true;
      }
      return;
    }

    const count = engine.getActiveCount();
    molMesh.count = count;

    molColor.set(props.nanoMoleculeColor);
    compColor.set(props.nanoCompanionColor);
    cationColor.set(props.nanoCationColor);
    anionColor.set(props.nanoAnionColor);

    const structure = props.molecularStructure;
    let compIdx = 0;

    // 2. Actualizar moléculas, disociación progresiva e iones del compuesto
    for (let i = 0; i < count; i++) {
      const phi = engine.phaseValue[i];
      const dissoc = engine.dissociationValue[i];
      const charge = engine.chargeState[i];

      const px = clampBound(engine.posX[i]);
      const py = clampBound(engine.posY[i]);
      const pz = clampBound(engine.posZ[i]);

      const ionization = phi > 2.0 ? Math.min(1, phi - 2.0) : 0;

      // Escala del núcleo atómico/molecular principal
      let primaryRadius = structure === 'monoatomic' ? 0.036 : 0.031;
      if (ionization > 0.05 && charge !== 0) {
        primaryRadius =
          charge === 1 ? primaryRadius + ionization * 0.005 : primaryRadius - ionization * 0.004;
      }

      dummy.position.set(px, py, pz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(primaryRadius);
      dummy.updateMatrix();
      molMesh.setMatrixAt(i, dummy.matrix);

      colorHelper.copy(molColor);
      if (ionization > 0.05 && charge !== 0) {
        colorHelper.lerp(charge === 1 ? cationColor : anionColor, ionization);
      }
      molMesh.setColorAt(i, colorHelper);

      // Átomos compañeros en compuestos poliatómicos (se separan progresivamente al disociarse)
      if (compMesh && structure !== 'monoatomic') {
        const tumble = time * (0.8 + phi * 1.4) + i * 1.37;
        const cosT = Math.cos(tumble);
        const sinT = Math.sin(tumble);

        // Al aumentar dissoc [0 -> 1], la distancia de enlace crece hasta separarse en fragmentos libres
        const bondDist = 0.028 + dissoc * 0.095;
        const freeDrift = dissoc * 0.045;

        if (structure === 'triatomic-bent' || structure === 'triatomic-linear') {
          const halfAngle = structure === 'triatomic-bent' ? (104.5 * Math.PI) / 360 : Math.PI / 2;
          const subRadius = structure === 'triatomic-bent' ? 0.018 : 0.024;

          for (let side = -1; side <= 1; side += 2) {
            if (compIdx >= MAX_COMPANION_ATOMS) break;
            const localAng = side * halfAngle;
            const lx = Math.sin(localAng) * bondDist;
            const ly = Math.cos(localAng) * bondDist;

            const rx = lx * cosT - ly * sinT + Math.sin(tumble * 1.7 + side) * freeDrift;
            const ry = lx * sinT + ly * cosT + Math.cos(tumble * 1.3 - side) * freeDrift;
            const rz = Math.sin(tumble + i + side) * (0.01 + dissoc * 0.05);

            dummy.position.set(clampBound(px + rx), clampBound(py + ry), clampBound(pz + rz));
            dummy.rotation.set(0, 0, 0);
            dummy.scale.setScalar(subRadius);
            dummy.updateMatrix();
            compMesh.setMatrixAt(compIdx, dummy.matrix);

            colorHelper.copy(compColor);
            if (ionization > 0.1 && charge !== 0) {
              colorHelper.lerp(charge === -1 ? anionColor : cationColor, ionization * 0.85);
            }
            compMesh.setColorAt(compIdx, colorHelper);
            compIdx++;
          }
        } else if (structure === 'diatomic-ionic') {
          // Par Na - Cl que se disocia en Na y Cl independientes antes de ionizarse
          if (compIdx < MAX_COMPANION_ATOMS) {
            const lx = bondDist * cosT + Math.cos(tumble * 1.5) * freeDrift;
            const ly = bondDist * sinT + Math.sin(tumble * 1.5) * freeDrift;
            const lz = Math.sin(tumble + i) * (0.012 + dissoc * 0.05);

            dummy.position.set(clampBound(px + lx), clampBound(py + ly), clampBound(pz + lz));
            dummy.rotation.set(0, 0, 0);
            dummy.scale.setScalar(0.029);
            dummy.updateMatrix();
            compMesh.setMatrixAt(compIdx, dummy.matrix);

            colorHelper.copy(compColor);
            if (ionization > 0.1 && charge === -1) {
              colorHelper.lerp(anionColor, ionization);
            }
            compMesh.setColorAt(compIdx, colorHelper);
            compIdx++;
          }
        }
      }

      // Signos '+' y '-' según la carga real determinada por afinidad electrónica
      if (ionization > 0.08 && charge !== 0) {
        const signScale = 0.048 * Math.min(1, (ionization - 0.08) / 0.35);
        dummy.position.set(clampBound(px - 0.042), clampBound(py + 0.038), pz);
        dummy.quaternion.copy(camera.quaternion);
        dummy.scale.setScalar(signScale);
        dummy.updateMatrix();

        if (charge === 1 && plusMesh && plusIdx < MAX_TOTAL_IONS) {
          plusMesh.setMatrixAt(plusIdx++, dummy.matrix);
        } else if (charge === -1 && minusMesh && minusIdx < MAX_TOTAL_IONS) {
          minusMesh.setMatrixAt(minusIdx++, dummy.matrix);
        }

        // Balance de carga: solo los cationes (+1) aportan electrón libre (e-);
        // los aniones (-1) han capturado su electrón.
        if (charge === 1 && elecMesh && elecIdx < MAX_TOTAL_IONS) {
          const orbitSpeed = 9.5 + (i % 7) * 1.4;
          const angle = time * orbitSpeed + i * 2.1;
          const orbitR = 0.055 + 0.025 * Math.sin(time * 5 + i);

          dummy.position.set(
            clampBound(px + Math.cos(angle) * orbitR),
            clampBound(py + Math.sin(angle * 1.3) * orbitR),
            clampBound(pz + Math.sin(angle) * orbitR)
          );
          dummy.rotation.set(0, 0, 0);
          dummy.scale.setScalar(0.014 * Math.min(1, ionization / 0.25));
          dummy.updateMatrix();
          elecMesh.setMatrixAt(elecIdx++, dummy.matrix);
        }
      }
    }

    molMesh.instanceMatrix.needsUpdate = true;
    if (molMesh.instanceColor) {
      molMesh.instanceColor.needsUpdate = true;
    }

    if (compMesh) {
      compMesh.count = compIdx;
      compMesh.instanceMatrix.needsUpdate = true;
      if (compMesh.instanceColor) {
        compMesh.instanceColor.needsUpdate = true;
      }
    }

    if (plusMesh) {
      plusMesh.count = plusIdx;
      plusMesh.instanceMatrix.needsUpdate = true;
    }
    if (minusMesh) {
      minusMesh.count = minusIdx;
      minusMesh.instanceMatrix.needsUpdate = true;
    }
    if (elecMesh) {
      elecMesh.count = elecIdx;
      elecMesh.instanceMatrix.needsUpdate = true;
    }

    // 3. Enlaces intermoleculares de la red cristalina en fase sólida
    if (bonds) {
      let segCount = 0;
      const maxBondDistSq = 0.165 * 0.165;

      for (let i = 0; i < count && segCount < MAX_BOND_SEGMENTS; i++) {
        if (engine.phaseValue[i] >= 0.55) continue;
        const ax = engine.posX[i];
        const ay = engine.posY[i];
        const az = engine.posZ[i];

        const neighbors = [i + 1, i + 8, i + 64];
        for (let k = 0; k < neighbors.length && segCount < MAX_BOND_SEGMENTS; k++) {
          const j = neighbors[k];
          if (j >= count || engine.phaseValue[j] >= 0.55) continue;

          const bx = engine.posX[j];
          const by = engine.posY[j];
          const bz = engine.posZ[j];

          const dx = bx - ax;
          const dy = by - ay;
          const dz = bz - az;
          if (dx * dx + dy * dy + dz * dz <= maxBondDistSq) {
            const base = segCount * 6;
            bondPositions[base] = ax;
            bondPositions[base + 1] = ay;
            bondPositions[base + 2] = az;
            bondPositions[base + 3] = bx;
            bondPositions[base + 4] = by;
            bondPositions[base + 5] = bz;
            segCount++;
          }
        }
      }

      const posAttr = bonds.geometry.attributes.position as THREE.BufferAttribute;
      posAttr.needsUpdate = true;
      bonds.geometry.setDrawRange(0, segCount * 2);
    }
  });

  return (
    <group>
      {/* Enlaces intermoleculares de la red cristalina en fase sólida */}
      <lineSegments ref={bondLinesRef} frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            args={[bondPositions, 3]}
          />
        </bufferGeometry>
        <lineBasicMaterial color="#94a3b8" transparent opacity={0.28} />
      </lineSegments>

      {/* Moléculas de aire de fondo (N2 / O2) reactivas a T y P */}
      <instancedMesh ref={airRef} args={[undefined, undefined, AIR_MOLECULE_COUNT]}>
        <sphereGeometry args={[1, 10, 8]} />
        <meshStandardMaterial transparent opacity={0.55} roughness={0.4} />
      </instancedMesh>

      {/* Núcleos principales y átomos compañeros disociables del compuesto */}
      {material.id !== NO_MATERIAL.id && (
        <>
          <instancedMesh ref={moleculesRef} args={[undefined, undefined, MAX_PARCEL_COUNT]}>
            <sphereGeometry args={[1, 14, 12]} />
            <meshStandardMaterial roughness={0.22} metalness={0.18} />
          </instancedMesh>

          <instancedMesh ref={companionAtomsRef} args={[undefined, undefined, MAX_COMPANION_ATOMS]}>
            <sphereGeometry args={[1, 10, 8]} />
            <meshStandardMaterial roughness={0.25} metalness={0.15} />
          </instancedMesh>

          {/* Signos '+' para cationes en plasma */}
          <instancedMesh ref={cationsSignRef} args={[undefined, undefined, MAX_TOTAL_IONS]}>
            <planeGeometry args={[1, 1]} />
            <meshBasicMaterial
              map={plusTexture}
              transparent
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </instancedMesh>

          {/* Signos '-' para aniones generados por captura electrónica */}
          <instancedMesh ref={anionsSignRef} args={[undefined, undefined, MAX_TOTAL_IONS]}>
            <planeGeometry args={[1, 1]} />
            <meshBasicMaterial
              map={minusTexture}
              transparent
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </instancedMesh>

          {/* Electrones libres (e-) */}
          <instancedMesh ref={electronsRef} args={[undefined, undefined, MAX_TOTAL_IONS]}>
            <sphereGeometry args={[1, 8, 8]} />
            <meshBasicMaterial color="#38bdf8" />
          </instancedMesh>
        </>
      )}
    </group>
  );
}