import { useLayoutEffect, useRef, type ReactNode } from 'react';
import * as THREE from 'three';

/** Put on a group's `userData` to keep everything inside it out of the merged scenery (it moves). */
export const DYNAMIC = { dynamic: true };

interface Bucket {
  material: THREE.Material;
  cast: boolean;
  receive: boolean;
  parts: { geometry: THREE.BufferGeometry; matrix: THREE.Matrix4; start: number; count: number }[];
}

/** Join the bucket's pieces into one geometry. */
function merge({ parts }: Bucket) {
  let verts = 0;
  let indices = 0;
  for (const p of parts) {
    verts += p.geometry.attributes.position.count;
    indices += p.count;
  }
  const position = new Float32Array(verts * 3);
  const normal = new Float32Array(verts * 3);
  const uv = new Float32Array(verts * 2);
  const index = new Uint32Array(indices);
  const v = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  let vo = 0;
  let io = 0;
  for (const { geometry, matrix, start, count } of parts) {
    const { position: P, normal: N, uv: U } = geometry.attributes;
    nm.getNormalMatrix(matrix);
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(matrix).toArray(position, (vo + i) * 3);
      v.fromBufferAttribute(N, i).applyNormalMatrix(nm).toArray(normal, (vo + i) * 3);
      if (U) {
        uv[(vo + i) * 2] = U.getX(i);
        uv[(vo + i) * 2 + 1] = U.getY(i);
      }
    }
    // A mirrored piece needs its triangles wound the other way round.
    const flip = matrix.determinant() < 0;
    for (let i = 0; i < count; i++) {
      const k = flip ? i - (i % 3) + (2 - (i % 3)) : i;
      index[io + i] = vo + (geometry.index ? geometry.index.getX(start + k) : start + k);
    }
    vo += P.count;
    io += count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeBoundingSphere();
  return g;
}

/**
 * Draws everything inside that never moves on its own as one mesh per material. The world is built from
 * hundreds of small boxes and blobs, and issuing each one separately (twice, with shadows)
 * was what made drives stutter. The originals stay in the scene, hidden, so clicking a
 * building or platform still works. Skipped: anything under a `userData={DYNAMIC}` group,
 * instanced meshes (already one draw) and see-through materials (they need sorting).
 */
export function StaticBatch({ children }: { children: ReactNode }) {
  const source = useRef<THREE.Group>(null!);
  const target = useRef<THREE.Group>(null!);

  useLayoutEffect(() => {
    const root = source.current;
    const out = target.current;
    const buckets = new Map<string, Bucket>();
    const hidden: THREE.Mesh[] = [];
    root.updateWorldMatrix(true, true);
    // Relative to this batch, so it can also sit inside something that moves (the car).
    const toLocal = root.matrixWorld.clone().invert();

    const visit = (o: THREE.Object3D) => {
      if (o.userData.dynamic) return;
      o.children.forEach(visit);
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || (o as THREE.InstancedMesh).isInstancedMesh || !mesh.geometry.attributes.normal) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      if (mats.some((m) => m.transparent || (m as THREE.MeshStandardMaterial).vertexColors)) return;
      const g = mesh.geometry;
      const total = g.index ? g.index.count : g.attributes.position.count;
      const matrix = mesh.matrixWorld.clone().premultiply(toLocal);
      const ranges = Array.isArray(mesh.material) ? g.groups : [{ start: 0, count: total, materialIndex: 0 }];
      for (const r of ranges) {
        const material = mats[r.materialIndex ?? 0];
        const key = `${material.uuid}|${mesh.castShadow}|${mesh.receiveShadow}`;
        let b = buckets.get(key);
        if (!b) buckets.set(key, (b = { material, cast: mesh.castShadow, receive: mesh.receiveShadow, parts: [] }));
        b.parts.push({ geometry: g, matrix, start: r.start, count: Math.min(r.count, total - r.start) });
      }
      hidden.push(mesh);
    };
    visit(root);

    for (const b of buckets.values()) {
      const mesh = new THREE.Mesh(merge(b), b.material);
      mesh.castShadow = b.cast;
      mesh.receiveShadow = b.receive;
      mesh.matrixAutoUpdate = false;
      mesh.raycast = () => {}; // the hidden originals answer clicks
      out.add(mesh);
    }
    for (const m of hidden) {
      m.visible = false;
      m.matrixAutoUpdate = false;
    }
    return () => {
      for (const m of hidden) {
        m.visible = true;
        m.matrixAutoUpdate = true;
      }
      for (const m of [...out.children] as THREE.Mesh[]) m.geometry.dispose();
      out.clear();
    };
  }, []);

  return (
    <>
      <group ref={source}>{children}</group>
      <group ref={target} />
    </>
  );
}
