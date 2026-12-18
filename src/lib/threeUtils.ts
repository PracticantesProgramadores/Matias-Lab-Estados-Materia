import * as THREE from 'three';

/**
 * Inicializa el atributo instanceColor de un InstancedMesh antes del primer render
 * para garantizar que WebGL compile el shader con soporte USE_INSTANCING_COLOR
 * incluso cuando mesh.count sea 0 en el primer frame (#1).
 */
export function initInstancedMeshColors(
  mesh: THREE.InstancedMesh | null,
  capacity: number
): void {
  if (!mesh) return;

  if (!mesh.instanceColor || mesh.instanceColor.count < capacity) {
    const colors = new Float32Array(capacity * 3);
    colors.fill(1);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(colors, 3);
  }

  mesh.instanceColor.needsUpdate = true;

  const mat = mesh.material;
  if (Array.isArray(mat)) {
    for (let i = 0; i < mat.length; i++) {
      mat[i].needsUpdate = true;
    }
  } else if (mat) {
    mat.needsUpdate = true;
  }
}