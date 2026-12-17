import { BatchedMesh, Color, InstancedMesh, Mesh, MeshBasicMaterial, type Object3D } from 'three';
import { BufferAttribute, BufferGeometry } from 'three';
import { withColours } from './blobs';
import { bakedMat } from './kit';
import type { Character } from './Character';

/**
 * People as instances (NexPatch plan 043, D298): in the hero every person's moving parts are
 * drawn by one BatchedMesh and every status ring by one InstancedMesh, so a team of nine
 * costs two draw calls instead of ninety. The Character objects stay as they are (walking,
 * sitting, typing, looking); their own meshes are hidden and each frame copies their world
 * matrices into the batch.
 */
interface Member {
  character: Character;
  parts: { mesh: Mesh; geometry: number; instance: number }[];
}

const PEOPLE = 40;
const VERTICES_PER_PERSON = 7000;

export class Crowd {
  readonly batch = new BatchedMesh(PEOPLE * 12, PEOPLE * VERTICES_PER_PERSON, PEOPLE * VERTICES_PER_PERSON, bakedMat);
  readonly rings: InstancedMesh;
  private members = new Map<string, Member>();
  private c = new Color();

  constructor(ringGeometry: Mesh['geometry']) {
    this.batch.frustumCulled = false;
    this.batch.perObjectFrustumCulled = true;
    this.rings = withColours(new InstancedMesh(ringGeometry, new MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false }), PEOPLE));
    this.rings.renderOrder = 1;
    // One hidden triangle with the people's attributes, so the batch's shader is compiled with
    // the rest before the first person arrives (D297).
    const seed = new BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]] as const) seed.setAttribute(name, new BufferAttribute(new Float32Array(3 * size), size));
    this.batch.setVisibleAt(this.batch.addInstance(this.batch.addGeometry(seed)), false);
  }

  add(id: string, character: Character) {
    if (this.members.has(id) || this.members.size >= PEOPLE) return;
    const parts: Member['parts'] = [];
    character.root.traverse((o: Object3D) => {
      if (!(o instanceof Mesh) || o.material !== bakedMat || !o.userData.kit) return;
      try {
        const geometry = this.batch.addGeometry(o.geometry);
        const instance = this.batch.addInstance(geometry);
        parts.push({ mesh: o, geometry, instance });
        o.visible = false;
      } catch {
        /* the batch is full: this part draws itself */
      }
    });
    this.members.set(id, { character, parts });
  }

  remove(id: string) {
    const m = this.members.get(id);
    if (!m) return;
    for (const p of m.parts) {
      this.batch.deleteInstance(p.instance);
      this.batch.deleteGeometry(p.geometry);
    }
    this.members.delete(id);
  }

  /** Copy this frame's poses; call after the scene's world matrices are up to date. */
  update() {
    let n = 0;
    for (const { character, parts } of this.members.values()) {
      const shown = character.root.visible;
      for (const p of parts) {
        this.batch.setVisibleAt(p.instance, shown);
        if (shown) this.batch.setMatrixAt(p.instance, p.mesh.matrixWorld);
      }
      if (!shown || n >= PEOPLE) continue;
      const ring = character.ring;
      if (!ring.shown) continue;
      this.rings.setMatrixAt(n, ring.anchor.matrixWorld);
      this.rings.setColorAt(n++, this.c.copy(ring.color));
    }
    this.rings.count = n;
    this.rings.instanceMatrix.needsUpdate = true;
    if (this.rings.instanceColor) this.rings.instanceColor.needsUpdate = true;
  }
}
