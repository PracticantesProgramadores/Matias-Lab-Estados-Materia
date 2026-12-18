import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { NO_MATERIAL } from '@/data/materials';
import { computeBlackbodyEmission } from '@/lib/thermodynamics';
import { initInstancedMeshColors } from '@/lib/threeUtils';
import {
  BOX_HALF_SIZE,
  MAX_PARCEL_COUNT,
  type MatterSimulationEngine,
} from '@/simulation/MatterSimulationEngine';
import { createSolidMeshData } from './ProceduralSolids';

const MAX_WALL_TRACES = 120;

interface MacroSceneProps {
  engine: MatterSimulationEngine;
}

export function MacroScene({ engine }: MacroSceneProps) {
  const primarySolidGroupRef = useRef<THREE.Group>(null);
  const primarySolidRef = useRef<THREE.Mesh>(null);
  const fractureSolidRef = useRef<THREE.Mesh>(null);
  const liquidMeshRef = useRef<THREE.InstancedMesh>(null);
  const gasMeshRef = useRef<THREE.InstancedMesh>(null);
  const plasmaMeshRef = useRef<THREE.Mesh>(null);
  const tracesMeshRef = useRef<THREE.InstancedMesh>(null);

  const material = engine.getMaterial();
  const shapeSeed = engine.shapeSeed;

  const solidMeshData = useMemo(
    () => createSolidMeshData(material.id, shapeSeed),
    [material.id, shapeSeed]
  );

  useLayoutEffect(() => {
    return () => {
      solidMeshData.outerGeometry.dispose();
      solidMeshData.fractureGeometry?.dispose();
    };
  }, [solidMeshData]);

  // #1: Inicializa instanceColor antes del primer frame para que WebGL compile USE_INSTANCING_COLOR
  useLayoutEffect(() => {
    initInstancedMeshColors(liquidMeshRef.current, MAX_PARCEL_COUNT);
    initInstancedMeshColors(gasMeshRef.current, MAX_PARCEL_COUNT);
    initInstancedMeshColors(tracesMeshRef.current, MAX_WALL_TRACES);
  }, []);

  // #5: Objetos reutilizables preasignados fuera de useFrame
  const scratch = useMemo(
    () => ({
      dummy: new THREE.Object3D(),
      upVec: new THREE.Vector3(0, 1, 0),
      normalVec: new THREE.Vector3(),
      colorSolid: new THREE.Color(),
      colorLiquid: new THREE.Color(),
      colorGas: new THREE.Color(),
      colorPlasma: new THREE.Color(),
      colorBlackbody: new THREE.Color(),
      colorWork: new THREE.Color(),
    }),
    []
  );

  useFrame(() => {
    const mat = engine.getMaterial();
    const props = mat.properties;

    if (mat.id === NO_MATERIAL.id || !props) {
      if (primarySolidGroupRef.current) primarySolidGroupRef.current.visible = false;
      if (liquidMeshRef.current) liquidMeshRef.current.count = 0;
      if (gasMeshRef.current) gasMeshRef.current.count = 0;
      if (plasmaMeshRef.current) plasmaMeshRef.current.visible = false;
      if (tracesMeshRef.current) tracesMeshRef.current.count = 0;
      return;
    }

    const count = engine.getActiveCount();
    const {
      dummy,
      upVec,
      normalVec,
      colorSolid,
      colorLiquid,
      colorGas,
      colorPlasma,
      colorBlackbody,
      colorWork,
    } = scratch;

    colorSolid.set(props.colorSolid);
    colorLiquid.set(props.colorLiquid);
    colorGas.set(props.colorGas);
    colorPlasma.set(props.colorPlasma);

    let solidSum = 0;
    let solidTempSum = 0;
    let solidSamples = 0;
    let plasmaSum = 0;

    let liquidIdx = 0;
    let gasIdx = 0;

    for (let i = 0; i < count; i++) {
      const phi = engine.phaseValue[i];
      const tLocal = engine.tempC[i];
      const px = engine.posX[i];
      const py = engine.posY[i];
      const pz = engine.posZ[i];

      if (phi < 0.5) {
        const w = 1 - phi * 2;
        solidSum += w;
        solidTempSum += tLocal * w;
        solidSamples += w;
      } else if (phi < 1.5) {
        if (liquidMeshRef.current) {
          dummy.position.set(px, py, pz);
          dummy.rotation.set(0, 0, 0);
          const spread = 1 + engine.wallStick[i] * 0.35;
          const flatten = 1 - engine.wallStick[i] * 0.25;
          dummy.scale.set(0.068 * spread, 0.068 * flatten, 0.068 * spread);
          dummy.updateMatrix();
          liquidMeshRef.current.setMatrixAt(liquidIdx, dummy.matrix);

          colorWork.copy(colorLiquid);
          const bb = computeBlackbodyEmission(tLocal);
          if (bb) {
            colorBlackbody.set(bb.color);
            colorWork.lerp(colorBlackbody, Math.min(1, bb.intensity * 0.75));
          }
          liquidMeshRef.current.setColorAt(liquidIdx, colorWork);
          liquidIdx++;
        }
      } else {
        if (phi > 2.05) {
          plasmaSum += Math.min(1, phi - 2.0);
        }
        if (gasMeshRef.current) {
          dummy.position.set(px, py, pz);
          dummy.rotation.set(0, 0, 0);
          const s = phi > 2.05 ? 0.085 : 0.072;
          dummy.scale.set(s, s, s);
          dummy.updateMatrix();
          gasMeshRef.current.setMatrixAt(gasIdx, dummy.matrix);

          colorWork.copy(colorGas);
          if (phi > 2.0) {
            colorWork.lerp(colorPlasma, Math.min(1, phi - 2.0));
          }
          gasMeshRef.current.setColorAt(gasIdx, colorWork);
          gasIdx++;
        }
      }
    }

    const solidFraction = solidSum / count;
    if (primarySolidGroupRef.current && primarySolidRef.current) {
      if (solidFraction > 0.06) {
        primarySolidGroupRef.current.visible = true;
        primarySolidGroupRef.current.position.set(
          engine.solidCenterX,
          engine.solidCenterY,
          engine.solidCenterZ
        );
        primarySolidGroupRef.current.rotation.set(engine.solidSpinX, 0, engine.solidSpinZ);
        const blockScale = Math.cbrt(solidFraction);
        primarySolidGroupRef.current.scale.set(blockScale, blockScale, blockScale);

        const solidMat = primarySolidRef.current.material as THREE.MeshPhysicalMaterial;
        solidMat.color.copy(colorSolid);
        solidMat.roughness = props.roughnessSolid;
        solidMat.metalness = props.metalnessSolid;

        const avgSolidTemp = solidSamples > 0 ? solidTempSum / solidSamples : 20;
        const bb = computeBlackbodyEmission(avgSolidTemp);
        if (bb) {
          solidMat.emissive.set(bb.color);
          solidMat.emissiveIntensity = bb.intensity;
        } else {
          solidMat.emissive.setRGB(0, 0, 0);
          solidMat.emissiveIntensity = 0;
        }
      } else {
        primarySolidGroupRef.current.visible = false;
      }
    }

    if (liquidMeshRef.current) {
      liquidMeshRef.current.count = liquidIdx;
      liquidMeshRef.current.instanceMatrix.needsUpdate = true;
      const liqMat = liquidMeshRef.current.material as THREE.MeshPhysicalMaterial;
      liqMat.opacity = props.opacityLiquid;
      liqMat.metalness = props.metalnessSolid * 0.7;
      if (liquidMeshRef.current.instanceColor) {
        liquidMeshRef.current.instanceColor.needsUpdate = true;
      }
    }

    if (gasMeshRef.current) {
      gasMeshRef.current.count = gasIdx;
      gasMeshRef.current.instanceMatrix.needsUpdate = true;
      if (gasMeshRef.current.instanceColor) {
        gasMeshRef.current.instanceColor.needsUpdate = true;
      }
    }

    const plasmaFraction = plasmaSum / count;
    if (plasmaMeshRef.current) {
      if (plasmaFraction > 0.03) {
        plasmaMeshRef.current.visible = true;
        const plasmaMat = plasmaMeshRef.current.material as THREE.MeshBasicMaterial;
        plasmaMat.color.copy(colorPlasma);
        plasmaMat.opacity = Math.min(0.65, plasmaFraction * 0.65);
        const s = 0.75 + plasmaFraction * 0.65;
        plasmaMeshRef.current.scale.set(s, s, s);
      } else {
        plasmaMeshRef.current.visible = false;
      }
    }

    if (tracesMeshRef.current) {
      const traceCount = Math.min(MAX_WALL_TRACES, engine.wallTraces.length);
      for (let t = 0; t < traceCount; t++) {
        const tr = engine.wallTraces[t];
        dummy.position.set(
          THREE.MathUtils.clamp(tr.x, -BOX_HALF_SIZE, BOX_HALF_SIZE),
          THREE.MathUtils.clamp(tr.y, -BOX_HALF_SIZE, BOX_HALF_SIZE),
          THREE.MathUtils.clamp(tr.z, -BOX_HALF_SIZE, BOX_HALF_SIZE)
        );
        normalVec.set(tr.normalX, tr.normalY, tr.normalZ).normalize();
        dummy.quaternion.setFromUnitVectors(upVec, normalVec);
        dummy.scale.set(tr.radius, 0.008, tr.radius);
        dummy.updateMatrix();
        tracesMeshRef.current.setMatrixAt(t, dummy.matrix);

        colorWork.copy(colorLiquid).lerp(colorSolid, tr.solidFraction);
        if (tr.incandescenceColor && tr.incandescenceIntensity > 0) {
          colorBlackbody.set(tr.incandescenceColor);
          colorWork.lerp(colorBlackbody, Math.min(1, tr.incandescenceIntensity * 0.8));
        }
        tracesMeshRef.current.setColorAt(t, colorWork);
      }
      tracesMeshRef.current.count = traceCount;
      tracesMeshRef.current.instanceMatrix.needsUpdate = true;
      if (tracesMeshRef.current.instanceColor) {
        tracesMeshRef.current.instanceColor.needsUpdate = true;
      }
    }
  });

  return (
    <group>
      <group ref={primarySolidGroupRef}>
        <mesh
          ref={primarySolidRef}
          geometry={solidMeshData.outerGeometry}
          castShadow
          receiveShadow
        >
          <meshPhysicalMaterial roughness={0.3} metalness={0.1} />
        </mesh>
        {solidMeshData.fractureGeometry && (
          <mesh ref={fractureSolidRef} geometry={solidMeshData.fractureGeometry}>
            <meshPhysicalMaterial
              color="#ffffff"
              transparent
              opacity={0.32}
              roughness={0.12}
              metalness={0.1}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
        )}
      </group>

      <instancedMesh
        ref={liquidMeshRef}
        args={[undefined, undefined, MAX_PARCEL_COUNT]}
        frustumCulled={false}
      >
        <sphereGeometry args={[1, 14, 14]} />
        <meshPhysicalMaterial transparent opacity={0.8} roughness={0.14} />
      </instancedMesh>

      <instancedMesh
        ref={gasMeshRef}
        args={[undefined, undefined, MAX_PARCEL_COUNT]}
        frustumCulled={false}
      >
        <sphereGeometry args={[1, 10, 10]} />
        <meshBasicMaterial transparent opacity={0.26} depthWrite={false} />
      </instancedMesh>

      <mesh ref={plasmaMeshRef} visible={false}>
        <sphereGeometry args={[0.55, 24, 24]} />
        <meshBasicMaterial
          transparent
          opacity={0.4}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      <instancedMesh
        ref={tracesMeshRef}
        args={[undefined, undefined, MAX_WALL_TRACES]}
        frustumCulled={false}
      >
        <cylinderGeometry args={[1, 1, 1, 12]} />
        <meshStandardMaterial roughness={0.32} metalness={0.75} />
      </instancedMesh>
    </group>
  );
}

export default MacroScene;