import { Box3, Frustum, Matrix4, type Camera, type Vector3 } from 'three'

// Loose octree for the measured stellar catalogue. Subdivide dense regions
// such as the solar neighborhood without allocating a sparse Galactic grid.
interface Branch {
  bounds: Box3
  children?: Branch[]
  indices?: number[]
}
export function starIndex<T extends { point: Vector3 }> (stars: T[]) {
  function split (indices: number[], depth: number): Branch {
    const bounds = new Box3()
    for (const i of indices) bounds.expandByPoint(stars[i].point)
    if (indices.length <= 48 || depth === 16) return { bounds, indices }
    const center = bounds.min.clone().lerp(bounds.max, .5)
    const groups: number[][] = Array.from({ length: 8 }, () => [])
    for (const i of indices) {
      const { x, y, z } = stars[i].point
      groups[(x > center.x ? 4 : 0) + (y > center.y ? 2 : 0) + (z > center.z ? 1 : 0)].push(i)
    }
    if (groups.some(group => group.length === indices.length)) return { bounds, indices }
    return { bounds, children: groups.filter(g => g.length).map(g => split(g, depth + 1)) }
  }
  const root = split(stars.map((_, i) => i), 0)
  const matrix = new Matrix4()
  const frustum = new Frustum()
  const candidates: number[] = []
  function visit (branch: Branch) {
    if (!frustum.intersectsBox(branch.bounds)) return
    if (branch.indices) {
      for (const i of branch.indices) {
        if (frustum.containsPoint(stars[i].point)) candidates.push(i)
      }
    } else branch.children?.forEach(visit)
  }
  return (camera: Camera, project: (item: T) => void) => {
    candidates.length = 0
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    visit(root)
    // Preserve catalogue order for label priority and overlapping hits.
    candidates.sort((a, b) => a - b)
    for (const i of candidates) project(stars[i])
  }
}
