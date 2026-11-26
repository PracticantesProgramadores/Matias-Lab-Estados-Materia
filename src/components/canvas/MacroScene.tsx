import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { NO_MATERIAL, type Material } from '@/data/materials';
import { computeBlackbodyEmission, computePlasmaSpectralEmission } from '@/lib/thermodynamics';
import { ATM_IN_PA } from '@/lib/units';
import {
  BOX_HALF_SIZE,
  MAX_PARCEL_COUNT,
  type MatterSimulationEngine,
} from '@/simulation/MatterSimulationEngine';
import {
  createRefrozenChunkGeometry,
  createSoftCloudTexture,
  createSolidMeshData,
} from './ProceduralSolids';

interface MacroSceneProps {
  engine: MatterSimulationEngine;
  material: Material;
}

const MAX_WALL_TRACES = 120;

const GAS_VERTEX_SHADER = /* glsl */ `
  attribute float aAlpha;
  attribute float aSize;
  attribute vec3 aColor;
  varying float vAlpha;
  varying vec3 vColor;

  void main() {
    vAlpha = aAlpha;
    vColor = aColor;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * (280.0 / max(0.5, -mvPosition.z));
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const GAS_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uMap;
  varying float vAlpha;
  varying vec3 vColor;

  void main() {
    if (vAlpha <= 0.002) discard;
    vec4 tex = texture2D(uMap, gl_PointCoord);
    float alpha = tex.a * vAlpha;
    if (alpha <= 0.002) discard;
    gl_FragColor = vec4(vColor, alpha);
  }
`;

/**
 * Vista macroscópica del laboratorio termodinámico.
 * Renderiza la evolución local de cada compuesto:
 * - Bloque sólido procedural único que se funde/sublima progresivamente sin recrearse al enfriar.
 * - Solidificación in situ sobre el líquido asentado o en paredes/techo.
 * - Fluido cohesivo con viscosidad, refracción y rastros metálicos adheridos (Fe y Hg).
 * - Gases diferenciados por densidad respecto al aire y concentración.
 * - Plasma espectral gobernado por longitud de onda y ensanchamiento por presión.
 * - Radiación de cuerpo negro continua solo en fases condensadas visibles.
 */
export default function MacroScene({ engine, material }: MacroSceneProps) {
  const primarySolidRef = useRef<THREE.Mesh>(null);
  const fractureMeshRef = useRef<THREE.Mesh>(null);
  const refrozenMeshRef = useRef<THREE.InstancedMesh>(null);
  const liquidMeshRef = useRef<THREE.InstancedMesh>(null);
  const tracesMeshRef = useRef<THREE.InstancedMesh>(null);
  const gasPointsRef = useRef<THREE.Points>(null);
  const plasmaGroupRef = useRef<THREE.Group>(null);
  const plasmaCoreRef = useRef<THREE.Mesh>(null);
  const plasmaOuterRef = useRef<THREE.Mesh>(null);
  const plasmaLightRef = useRef<THREE.PointLight>(null);

  // Seguimiento de la integridad del bloque inicial (evita que regrese como cubo tras fundirse)
  const initialBlockRemainingRef = useRef(1.0);
  const lastSeedRef = useRef<number>(-1);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const upVec = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const normalVec = useMemo(() => new THREE.Vector3(), []);
  const colorHelper = useMemo(() => new THREE.Color(), []);
  const bbColorHelper = useMemo(() => new THREE.Color(), []);

  // Geometrías procedurales regeneradas únicamente al cambiar de compuesto o semilla
  const solidMeshData = useMemo(() => {
    if (material.id === NO_MATERIAL.id) return null;
    return createSolidMeshData(material.id, engine.shapeSeed);
  }, [material.id, engine.shapeSeed]);

  const refrozenGeometry = useMemo(() => createRefrozenChunkGeometry(engine.shapeSeed + 17), [engine.shapeSeed]);
  const cloudTexture = useMemo(() => createSoftCloudTexture(), []);

  useEffect(() => {
    return () => {
      solidMeshData?.outerGeometry.dispose();
      solidMeshData?.fractureGeometry?.dispose();
    };
  }, [solidMeshData]);

  useEffect(() => {
    return () => {
      refrozenGeometry.dispose();
    };
  }, [refrozenGeometry]);

  // Buffers de atributos para gas volumétrico
  const gasBuffers = useMemo(() => {
    return {
      positions: new Float32Array(MAX_PARCEL_COUNT * 3),
      alphas: new Float32Array(MAX_PARCEL_COUNT),
      sizes: new Float32Array(MAX_PARCEL_COUNT),
      colors: new Float32Array(MAX_PARCEL_COUNT * 3),
    };
  }, []);

  const gasShaderMaterial = useMemo(() => {
    return new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: cloudTexture },
      },
      vertexShader: GAS_VERTEX_SHADER,
      fragmentShader: GAS_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
  }, [cloudTexture]);

  useEffect(() => {
    return () => {
      gasShaderMaterial.dispose();
      cloudTexture.dispose();
    };
  }, [gasShaderMaterial, cloudTexture]);

  useFrame(({ clock }) => {
    const props = material.properties;
    if (material.id === NO_MATERIAL.id || !props) return;

    // Reiniciar seguimiento de integridad si se eligió una nueva muestra
    if (lastSeedRef.current !== engine.shapeSeed) {
      lastSeedRef.current = engine.shapeSeed;
      initialBlockRemainingRef.current = 1.0;
    }

    const count = engine.getActiveCount();
    const time = clock.getElapsedTime();

    let solidParcels = 0;
    let liquidParcels = 0;
    let gasParcels = 0;
    let plasmaAcc = 0;
    let avgCondensedTemp = 0;
    let condensedCount = 0;
    let plasmaCenterX = 0;
    let plasmaCenterY = 0;
    let plasmaCenterZ = 0;
    let plasmaWeightSum = 0;

    // Primera pasada: conteo de estados locales y actualización de partículas de gas
    const gasColorBase = new THREE.Color(props.colorGas);

    for (let i = 0; i < count; i++) {
      const phi = engine.phaseValue[i];
      const tLocal = engine.tempC[i];

      if (phi < 0.5) {
        solidParcels++;
        avgCondensedTemp += tLocal;
        condensedCount++;
      } else if (phi < 1.5) {
        liquidParcels++;
        avgCondensedTemp += tLocal;
        condensedCount++;
      } else {
        gasParcels++;
      }

      if (phi > 2.05) {
        const w = Math.min(1, phi - 2.0);
        plasmaAcc += w;
        plasmaCenterX += engine.posX[i] * w;
        plasmaCenterY += engine.posY[i] * w;
        plasmaCenterZ += engine.posZ[i] * w;
        plasmaWeightSum += w;
      }

      // Actualizar buffer del gas volumétrico
      const i3 = i * 3;
      gasBuffers.positions[i3] = engine.posX[i];
      gasBuffers.positions[i3 + 1] = engine.posY[i];
      gasBuffers.positions[i3 + 2] = engine.posZ[i];

      if (phi > 1.35) {
        // Visibilidad progresiva entre líquido y gas, atenuada al ionizarse a plasma
        const gasPresence = Math.min(1, (phi - 1.35) / 0.55) * Math.max(0.15, 1 - Math.max(0, phi - 2.15));
        let compoundOpacity = 0.28;
        let pointSize = 0.42;

        if (material.id === 'agua') {
          // Vapor de agua: transparente, apenas visible
          compoundOpacity = 0.065;
          pointSize = 0.46;
        } else if (material.id === 'sal') {
          // NaCl gaseoso: casi invisible disperso, humareda clara al concentrarse
          const concentration = gasParcels / Math.max(1, count);
          compoundOpacity = 0.03 + concentration * 0.22;
          pointSize = 0.44;
        } else if (material.id === 'hielo-seco') {
          // CO2: niebla blanca densa cerca del suelo cuando está frío, más tenue al calentarse
          const warmth = Math.max(0, Math.min(1, (tLocal + 60) / 85));
          compoundOpacity = 0.46 - warmth * 0.28;
          pointSize = 0.52 - warmth * 0.1;
        } else if (material.id === 'hierro') {
          // Vapor metálico de hierro
          compoundOpacity = 0.24;
          pointSize = 0.44;
        } else if (material.id === 'mercurio') {
          // Vapor de mercurio plateado
          compoundOpacity = 0.22;
          pointSize = 0.42;
        }

        gasBuffers.alphas[i] = gasPresence * compoundOpacity;
        gasBuffers.sizes[i] = pointSize;
        gasBuffers.colors[i3] = gasColorBase.r;
        gasBuffers.colors[i3 + 1] = gasColorBase.g;
        gasBuffers.colors[i3 + 2] = gasColorBase.b;
      } else {
        gasBuffers.alphas[i] = 0;
        gasBuffers.sizes[i] = 0;
      }
    }

    if (gasPointsRef.current) {
      const geo = gasPointsRef.current.geometry;
      (geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (geo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
      (geo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
      (geo.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
      geo.setDrawRange(0, count);
    }

    const currentSolidRatio = solidParcels / count;
    // La integridad del bloque inicial solo puede decrecer al fundirse/sublimarse;
    // cualquier solidificación posterior se dibuja in situ con refrozenMeshRef.
    initialBlockRemainingRef.current = Math.min(initialBlockRemainingRef.current, currentSolidRatio);
    const blockIntegrity = initialBlockRemainingRef.current;

    // 1. Bloque sólido inicial (monolítico irregular)
    if (primarySolidRef.current) {
      if (blockIntegrity > 0.03) {
        primarySolidRef.current.visible = true;
        // Encogimiento progresivo no uniforme al fundirse/sublimarse desde el exterior
        const linearScale = Math.cbrt(blockIntegrity);
        const verticalFlatten = Math.pow(blockIntegrity, 0.42);
        primarySolidRef.current.scale.set(
          linearScale * (1 + (1 - blockIntegrity) * 0.12),
          verticalFlatten,
          linearScale * (1 + (1 - blockIntegrity) * 0.12)
        );
        primarySolidRef.current.position.set(
          engine.solidCenterX,
          engine.solidCenterY - (1 - verticalFlatten) * 0.22,
          engine.solidCenterZ
        );
        primarySolidRef.current.rotation.set(engine.solidSpinX, 0, engine.solidSpinZ);

        // Radiación de cuerpo negro en el sólido si supera 525 °C
        const mat = primarySolidRef.current.material as THREE.MeshPhysicalMaterial;
        const solidTemp = condensedCount > 0 ? avgCondensedTemp / condensedCount : engine.tempC[0];
        const bb = computeBlackbodyEmission(solidTemp);
        if (bb) {
          mat.emissive.set(bb.color);
          mat.emissiveIntensity = bb.intensity * 1.45;
        } else {
          mat.emissive.set('#000000');
          mat.emissiveIntensity = 0;
        }
      } else {
        primarySolidRef.current.visible = false;
      }
    }

    // 2. Fragmentos solidificados in situ (regresión coherente líquido->sólido y gas->sólido)
    if (refrozenMeshRef.current) {
      const refrozenMesh = refrozenMeshRef.current;
      let refrozenIdx = 0;
      const showIndividualSolids = blockIntegrity <= 0.85;

      if (showIndividualSolids) {
        for (let i = 0; i < count; i++) {
          const phi = engine.phaseValue[i];
          if (phi >= 0.55) continue;

          // Si el bloque inicial ya perdió parte de su masa, representar los núcleos congelados locales
          const localSolidness = 1 - phi / 0.55;
          const chunkScale = 0.088 * (0.55 + 0.45 * localSolidness) * (1 - blockIntegrity * 0.65);
          if (chunkScale < 0.012) continue;

          dummy.position.set(engine.posX[i], engine.posY[i], engine.posZ[i]);
          dummy.rotation.set(i * 0.7, i * 1.1, i * 0.4);
          dummy.scale.set(chunkScale * 1.15, chunkScale * 0.82, chunkScale * 1.15);
          dummy.updateMatrix();
          refrozenMesh.setMatrixAt(refrozenIdx, dummy.matrix);

          colorHelper.set(props.colorSolid);
          const bb = computeBlackbodyEmission(engine.tempC[i]);
          if (bb) {
            bbColorHelper.set(bb.color);
            colorHelper.lerp(bbColorHelper, Math.min(0.85, bb.intensity));
          }
          refrozenMesh.setColorAt(refrozenIdx, colorHelper);
          refrozenIdx++;
        }
      }

      refrozenMesh.count = refrozenIdx;
      refrozenMesh.instanceMatrix.needsUpdate = true;
      if (refrozenMesh.instanceColor) {
        refrozenMesh.instanceColor.needsUpdate = true;
      }
    }

    // 3. Fluido cohesivo (parcelas en régimen líquido)
    if (liquidMeshRef.current) {
      const liqMesh = liquidMeshRef.current;
      let liqIdx = 0;

      for (let i = 0; i < count; i++) {
        const phi = engine.phaseValue[i];
        if (phi < 0.35 || phi > 1.65) continue;

        // Peso de presencia líquida suave en las fronteras sólido-líquido y líquido-gas
        const presence =
          phi < 1.0 ? (phi - 0.35) / 0.65 : 1.0 - (phi - 1.0) / 0.65;
        const radius = 0.095 * Math.cbrt(Math.max(0.05, presence));

        dummy.position.set(engine.posX[i], engine.posY[i], engine.posZ[i]);
        dummy.rotation.set(0, 0, 0);
        // Ligeramente achatado contra el suelo/pared para continuidad visual del fluido
        dummy.scale.set(radius * 1.22, radius * 0.84, radius * 1.22);
        dummy.updateMatrix();
        liqMesh.setMatrixAt(liqIdx, dummy.matrix);

        colorHelper.set(props.colorLiquid);
        const bb = computeBlackbodyEmission(engine.tempC[i]);
        if (bb) {
          bbColorHelper.set(bb.color);
          colorHelper.lerp(bbColorHelper, Math.min(0.92, bb.intensity));
        }
        liqMesh.setColorAt(liqIdx, colorHelper);
        liqIdx++;
      }

      liqMesh.count = liqIdx;
      liqMesh.instanceMatrix.needsUpdate = true;
      if (liqMesh.instanceColor) {
        liqMesh.instanceColor.needsUpdate = true;
      }
    }

    // 4. Rastros metálicos adheridos a paredes y suelo (Hierro y Mercurio)
    if (tracesMeshRef.current) {
      const trMesh = tracesMeshRef.current;
      const traces = engine.wallTraces;
      const trCount = Math.min(MAX_WALL_TRACES, traces.length);

      for (let i = 0; i < trCount; i++) {
        const tr = traces[i];
        dummy.position.set(tr.x, tr.y, tr.z);
        normalVec.set(tr.normalX, tr.normalY, tr.normalZ);
        dummy.quaternion.setFromUnitVectors(upVec, normalVec);
        dummy.scale.set(tr.radius, 0.008, tr.radius * 1.25);
        dummy.updateMatrix();
        trMesh.setMatrixAt(i, dummy.matrix);

        colorHelper.set(props.colorLiquid).lerp(new THREE.Color(props.colorSolid), tr.solidFraction);
        if (tr.incandescenceColor && tr.incandescenceIntensity > 0.02) {
          bbColorHelper.set(tr.incandescenceColor);
          colorHelper.lerp(bbColorHelper, Math.min(0.9, tr.incandescenceIntensity));
        }
        trMesh.setColorAt(i, colorHelper);
      }

      trMesh.count = trCount;
      trMesh.instanceMatrix.needsUpdate = true;
      if (trMesh.instanceColor) {
        trMesh.instanceColor.needsUpdate = true;
      }
    }

    // 5. Plasma espectral con emisión por longitud de onda y ensanchamiento por presión
    const ionizationRatio = plasmaAcc / count;
    if (plasmaGroupRef.current && plasmaCoreRef.current && plasmaOuterRef.current && plasmaLightRef.current) {
      if (ionizationRatio > 0.02) {
        plasmaGroupRef.current.visible = true;
        const pressureAtm = engine.getTelemetry().pressureAtm;
        const spectral = computePlasmaSpectralEmission(
          props.plasmaWavelengthNm,
          pressureAtm,
          ionizationRatio
        );

        const cx = plasmaWeightSum > 0 ? plasmaCenterX / plasmaWeightSum : 0;
        const cy = plasmaWeightSum > 0 ? plasmaCenterY / plasmaWeightSum : 0;
        const cz = plasmaWeightSum > 0 ? plasmaCenterZ / plasmaWeightSum : 0;

        plasmaGroupRef.current.position.set(
          Math.max(-0.35, Math.min(0.35, cx)),
          Math.max(-0.35, Math.min(0.35, cy)),
          Math.max(-0.35, Math.min(0.35, cz))
        );

        const pulse = 1 + Math.sin(time * 18) * 0.06 + Math.cos(time * 29) * 0.04;
        const baseRadius = (0.38 + ionizationRatio * 0.46) * pulse;
        const maxRadius = BOX_HALF_SIZE * 0.88;

        plasmaCoreRef.current.scale.setScalar(Math.min(maxRadius * 0.72, baseRadius * 0.68));
        plasmaOuterRef.current.scale.setScalar(Math.min(maxRadius, baseRadius * 1.15));
        plasmaGroupRef.current.rotation.set(time * 1.7, time * 2.3, time * 1.1);

        const coreMat = plasmaCoreRef.current.material as THREE.MeshBasicMaterial;
        coreMat.color.set(spectral.coreHex);
        coreMat.opacity = Math.min(0.92, ionizationRatio * 0.85);

        const outerMat = plasmaOuterRef.current.material as THREE.MeshBasicMaterial;
        outerMat.color.set(spectral.haloHex);
        outerMat.opacity = Math.min(0.55, ionizationRatio * 0.5);

        plasmaLightRef.current.color.set(spectral.haloHex);
        plasmaLightRef.current.intensity = spectral.intensity * 6.5;
      } else {
        plasmaGroupRef.current.visible = false;
        plasmaLightRef.current.intensity = 0;
      }
    }
  });

  if (material.id === NO_MATERIAL.id || !material.properties || !solidMeshData) {
    return null;
  }

  const props = material.properties;
  const isRefractiveCrystal = material.id === 'agua' || material.id === 'sal';
  const solidBaseColor = material.id === 'sal' ? '#ffffff' : props.colorSolid;

  return (
    <group>
      {/* Bloque sólido procedural único */}
      <mesh
        ref={primarySolidRef}
        geometry={solidMeshData.outerGeometry}
        castShadow
        receiveShadow
      >
        <meshPhysicalMaterial
          color={solidBaseColor}
          roughness={props.roughness}
          metalness={props.metalness}
          transmission={props.transmission}
          ior={props.ior}
          thickness={isRefractiveCrystal ? 0.95 : 0}
          attenuationColor={material.id === 'agua' ? '#bae6fd' : '#ffffff'}
          attenuationDistance={material.id === 'agua' ? 1.8 : 6.0}
          transparent={props.transmission > 0}
          opacity={1}
        />

        {/* Planos internos de fractura/clivaje exclusivos del cristal de NaCl */}
        {solidMeshData.fractureGeometry && (
          <mesh ref={fractureMeshRef} geometry={solidMeshData.fractureGeometry}>
            <meshPhysicalMaterial
              color="#ffffff"
              roughness={0.08}
              metalness={0.1}
              transparent
              opacity={0.26}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
        )}
      </mesh>

      {/* Fragmentos solidificados in situ (regresión líquido->sólido o gas->sólido) */}
      <instancedMesh
        ref={refrozenMeshRef}
        args={[refrozenGeometry, undefined, MAX_PARCEL_COUNT]}
        castShadow
        receiveShadow
      >
        <meshPhysicalMaterial
          roughness={props.roughness * 1.15}
          metalness={props.metalness}
          transmission={props.transmission * 0.85}
          ior={props.ior}
          thickness={isRefractiveCrystal ? 0.45 : 0}
          transparent={props.transmission > 0}
        />
      </instancedMesh>

      {/* Fase líquida cohesiva */}
      <instancedMesh
        ref={liquidMeshRef}
        args={[undefined, undefined, MAX_PARCEL_COUNT]}
        receiveShadow
      >
        <sphereGeometry args={[1, 14, 12]} />
        <meshPhysicalMaterial
          roughness={Math.max(0.04, props.roughness * 0.55)}
          metalness={props.metalness}
          transmission={material.id === 'agua' ? 0.94 : props.transmission * 0.4}
          ior={props.ior}
          thickness={material.id === 'agua' ? 0.65 : 0}
          transparent={material.id === 'agua' || props.transmission > 0}
          opacity={material.id === 'agua' ? 0.92 : 1}
        />
      </instancedMesh>

      {/* Rastros metálicos adheridos a paredes/suelo (Hierro y Mercurio) */}
      <instancedMesh
        ref={tracesMeshRef}
        args={[undefined, undefined, MAX_WALL_TRACES]}
        receiveShadow
      >
        <cylinderGeometry args={[1, 1, 1, 12]} />
        <meshStandardMaterial
          roughness={props.roughness * 0.75}
          metalness={props.metalness}
        />
      </instancedMesh>

      {/* Fase gaseosa volumétrica diferenciada por densidad y concentración */}
      <points ref={gasPointsRef} material={gasShaderMaterial} frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            args={[gasBuffers.positions, 3]}
          />
          <bufferAttribute
            attach="attributes-aAlpha"
            args={[gasBuffers.alphas, 1]}
          />
          <bufferAttribute
            attach="attributes-aSize"
            args={[gasBuffers.sizes, 1]}
          />
          <bufferAttribute
            attach="attributes-aColor"
            args={[gasBuffers.colors, 3]}
          />
        </bufferGeometry>
      </points>

      {/* Plasma espectral confinado */}
      <group ref={plasmaGroupRef} visible={false}>
        <mesh ref={plasmaCoreRef}>
          <icosahedronGeometry args={[1, 3]} />
          <meshBasicMaterial
            transparent
            opacity={0.85}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
        <mesh ref={plasmaOuterRef}>
          <icosahedronGeometry args={[1, 2]} />
          <meshBasicMaterial
            transparent
            opacity={0.45}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            wireframe={false}
          />
        </mesh>
        <pointLight ref={plasmaLightRef} distance={4.5} decay={2} />
      </group>
    </group>
  );
}