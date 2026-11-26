/**
 * Cuadrícula espacial 3D basada en arreglos tipados (Int32Array).
 * Permite encontrar parcelas vecinas en O(N) dentro del volumen cerrado de la caja
 * sin generar asignaciones de objetos en el bucle de renderizado.
 */
export class SpatialHashGrid {
  private readonly dim: number;
  private readonly totalCells: number;
  private readonly halfExtent: number;
  private readonly cellSize: number;
  private readonly head: Int32Array;
  private readonly next: Int32Array;

  constructor(dim: number, halfExtent: number, maxItems: number) {
    this.dim = dim;
    this.totalCells = dim * dim * dim;
    this.halfExtent = halfExtent;
    this.cellSize = (halfExtent * 2) / dim;
    this.head = new Int32Array(this.totalCells);
    this.next = new Int32Array(maxItems);
  }

  public clear(): void {
    this.head.fill(-1);
  }

  private getCellIndex(x: number, y: number, z: number): number {
    const ix = Math.max(0, Math.min(this.dim - 1, Math.floor((x + this.halfExtent) / this.cellSize)));
    const iy = Math.max(0, Math.min(this.dim - 1, Math.floor((y + this.halfExtent) / this.cellSize)));
    const iz = Math.max(0, Math.min(this.dim - 1, Math.floor((z + this.halfExtent) / this.cellSize)));
    return (ix * this.dim + iy) * this.dim + iz;
  }

  public insert(index: number, x: number, y: number, z: number): void {
    const cell = this.getCellIndex(x, y, z);
    this.next[index] = this.head[cell];
    this.head[cell] = index;
  }

  /**
   * Itera sobre todas las partículas en la celda de (x, y, z) y sus 26 celdas vecinas.
   */
  public forEachNeighbor(
    x: number,
    y: number,
    z: number,
    callback: (neighborIndex: number) => void
  ): void {
    const cx = Math.max(0, Math.min(this.dim - 1, Math.floor((x + this.halfExtent) / this.cellSize)));
    const cy = Math.max(0, Math.min(this.dim - 1, Math.floor((y + this.halfExtent) / this.cellSize)));
    const cz = Math.max(0, Math.min(this.dim - 1, Math.floor((z + this.halfExtent) / this.cellSize)));

    const minX = Math.max(0, cx - 1);
    const maxX = Math.min(this.dim - 1, cx + 1);
    const minY = Math.max(0, cy - 1);
    const maxY = Math.min(this.dim - 1, cy + 1);
    const minZ = Math.max(0, cz - 1);
    const maxZ = Math.min(this.dim - 1, cz + 1);

    for (let ix = minX; ix <= maxX; ix++) {
      for (let iy = minY; iy <= maxY; iy++) {
        const base = (ix * this.dim + iy) * this.dim;
        for (let iz = minZ; iz <= maxZ; iz++) {
          let current = this.head[base + iz];
          while (current !== -1) {
            callback(current);
            current = this.next[current];
          }
        }
      }
    }
  }
}