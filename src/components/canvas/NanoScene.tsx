import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { NO_MATERIAL } from '@/data/materials';
import { initInstancedMeshColors } from '@/lib/threeUtils';
import {
  AIR_MOLECULE_COUNT,
  BOX_HALF_SIZE,
  MAX_PARCEL_COUNT,
  type MatterSimulationEngine,
} from '@/simulation/MatterSimulationEngine';

const MAX_COMPANION_ATOMS = MAX_PARCEL_COUNT * 2;
const MAX_AIR_ATOMS = AIR_MOLECULE_COUNT * 2;

interface NanoSceneProps {
  engine: MatterSimulationEngine;
}

function clampBound(v: number, limit: number): number {
  return Math.max(-limit, Math.min(limit, v));
}

export function NanoScene({ engine }: NanoSceneProps) {
  const moleculesRef = useRef<THREE.InstancedMesh>(null);
  const companionAtomsRef = useRef<THREE.InstancedMesh>(null);
  const airRef = useRef<THREE.InstancedMesh>(null);

  // #1: Inicializa instanceColor antes del primer frame en todos los InstancedMesh nanoscópicos
  useLayoutEffect(() => {
    initInstancedMeshColors(moleculesRef.current, MAX_PARCEL_COUNT);
    initInstancedMeshColors(companionAtomsRef.current, MAX_COMPANION_ATOMS);
    initInstancedMeshColors(airRef.current, MAX_AIR_ATOMS);
  }, []);

  const scratch = useMemo(
    () => ({
      dummy: new THREE.Object3D(),
      baseColor: new THREE.Color(),
      companionColor: new THREE.Color(),
      cationColor: new THREE.Color('#ff6b4a'),
      anionColor: new THREE.Color('#47c8ff'),
      airNeutralColor: new THREE.Color('#8ea8c3'),
      airCationColor: new THREE.Color('#ff8e53'),
      airAnionColor: new THREE.Color('#5ce1e6'),
    }),
    []
  );

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const {
      dummy,
      baseColor,
      companionColor,
      cationColor,
      anionColor,
      airNeutralColor,
      airCationColor,
      airAnionColor,
    } = scratch;

    const bound = BOX_HALF_SIZE - 0.036;

    // 1. Moléculas del aire de fondo (N2 / O2)
    if (airRef.current) {
      let airIdx = 0;
      for (let a = 0; a < AIR_MOLECULE_COUNT; a++) {
        const ax = engine.airPosX[a];
        const ay = engine.airPosY[a];
        const az = engine.airPosZ[a];
        const charge = engine.airChargeState[a];
        const angle = t * 2.1 + a * 0.73;
        const bondOffset = 0.014;
        const dx = Math.cos(angle) * bondOffset;
        const dz = Math.sin(angle) * bondOffset;

        for (let k = -1; k <= 1; k += 2) {
          dummy.position.set(
            clampBound(ax + dx * k, bound),
            clampBound(ay, bound),
            clampBound(az + dz * k, bound)
          );
          dummy.scale.setScalar(0.015);
          dummy.updateMatrix();
          airRef.current.setMatrixAt(airIdx, dummy.matrix);

          if (charge === 1) {
            airRef.current.setColorAt(airIdx, airCationColor);
          } else if (charge === -1) {
            airRef.current.setColorAt(airIdx, airAnionColor);
          } else {
            airRef.current.setColorAt(airIdx, airNeutralColor);
          }
          airIdx++;
        }
      }
      airRef.current.count = airIdx;
      airRef.current.instanceMatrix.needsUpdate = true;
      if (airRef.current.instanceColor) {
        airRef.current.instanceColor.needsUpdate = true;
      }
    }

    const mat = engine.getMaterial();
    const props = mat.properties;

    if (mat.id === NO_MATERIAL.id || !props) {
      if (moleculesRef.current) moleculesRef.current.count = 0;
      if (companionAtomsRef.current) companionAtomsRef.current.count = 0;
      return;
    }

    const count = engine.getActiveCount();
    const structure = props.molecularStructure;
    baseColor.set(props.nanoMoleculeColor);
    companionColor.set(props.nanoCompanionColor);
    cationColor.set(props.nanoCationColor);
    anionColor.set(props.nanoAnionColor);

    let compIdx = 0;

    for (let i = 0; i < count; i++) {
      const px = clampBound(engine.posX[i], bound);
      const py = clampBound(engine.posY[i], bound);
      const pz = clampBound(engine.posZ[i], bound);
      const dissoc = engine.dissociationValue[i];
      const charge = engine.chargeState[i];

      if (moleculesRef.current) {
        dummy.position.set(px, py, pz);
        dummy.scale.setScalar(structure === 'monoatomic' ? 0.026 : 0.022);
        dummy.updateMatrix();
        moleculesRef.current.setMatrixAt(i, dummy.matrix);

        if (charge === 1) {
          moleculesRef.current.setColorAt(i, cationColor);
        } else if (charge === -1) {
          moleculesRef.current.setColorAt(i, anionColor);
        } else {
          moleculesRef.current.setColorAt(i, baseColor);
        }
      }

      if (companionAtomsRef.current && structure !== 'monoatomic') {
        const spin = t * 1.4 + i * 0.41;
        const drift = 0.02 + dissoc * 0.075;

        if (structure === 'ionic-lattice') {
          const rx = Math.cos(spin) * drift;
          const rz = Math.sin(spin) * drift;
          dummy.position.set(
            clampBound(px + rx, bound),
            py,
            clampBound(pz + rz, bound)
          );
          dummy.scale.setScalar(0.021);
          dummy.updateMatrix();
          companionAtomsRef.current.setMatrixAt(compIdx, dummy.matrix);
          companionAtomsRef.current.setColorAt(compIdx, companionColor);
          compIdx++;
        } else if (structure === 'triatomic-bent' || structure === 'triatomic-linear') {
          const halfAngle = structure === 'triatomic-bent' ? 0.91 : Math.PI * 0.5;
          for (let side = -1; side <= 1; side += 2) {
            const a = spin + side * halfAngle;
            const rx = Math.cos(a) * drift;
            const ry = Math.sin(a) * drift * 0.65;
            dummy.position.set(
              clampBound(px + rx, bound),
              clampBound(py + ry, bound),
              pz
            );
            dummy.scale.setScalar(0.015);
            dummy.updateMatrix();
            companionAtomsRef.current.setMatrixAt(compIdx, dummy.matrix);
            companionAtomsRef.current.setColorAt(compIdx, companionColor);
            compIdx++;
          }
        }
      }
    }

    if (moleculesRef.current) {
      moleculesRef.current.count = count;
      moleculesRef.current.instanceMatrix.needsUpdate = true;
      if (moleculesRef.current.instanceColor) {
        moleculesRef.current.instanceColor.needsUpdate = true;
      }
    }

    if (companionAtomsRef.current) {
      companionAtomsRef.current.count = compIdx;
      companionAtomsRef.current.instanceMatrix.needsUpdate = true;
      if (companionAtomsRef.current.instanceColor) {
        companionAtomsRef.current.instanceColor.needsUpdate = true;
      }
    }
  });

  return (
    <group>
      <instancedMesh
        ref={moleculesRef}
        args={[undefined, undefined, MAX_PARCEL_COUNT]}
        frustumCulled={false}
      >
        <sphereGeometry args={[1, 14, 14]} />
        <meshStandardMaterial roughness={0.25} metalness={0.2} />
      </instancedMesh>

      <instancedMesh
        ref={companionAtomsRef}
        args={[undefined, undefined, MAX_COMPANION_ATOMS]}
        frustumCulled={false}
      >
        <sphereGeometry args={[1, 12, 12]} />
        <meshStandardMaterial roughness={0.3} metalness={0.15} />
      </instancedMesh>

      <instancedMesh
        ref={airRef}
        args={[undefined, undefined, MAX_AIR_ATOMS]}
        frustumCulled={false}
      >
        <sphereGeometry args={[1, 10, 10]} />
        <meshStandardMaterial transparent opacity={0.42} roughness={0.4} />
      </instancedMesh>
    </group>
  );
}

export default NanoScene;