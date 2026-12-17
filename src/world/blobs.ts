import { CanvasTexture, Color, InstancedMesh, MeshBasicMaterial, PlaneGeometry } from 'three';

/**
 * Soft round shadows under people, for scenes without a shadow map (the hero, NexPatch plan
 * 043, D298): one instanced quad per person, one draw call, one small texture.
 */
export function blobShadows(max: number) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
  // Shadow is darkness; the material's colour stays black, the alpha makes it soft.
  g.addColorStop(0, 'rgba(0,0,0,1)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.45)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const geo = new PlaneGeometry(1.1, 1.1);
  geo.rotateX(-Math.PI / 2);
  const mat = new MeshBasicMaterial({ map: new CanvasTexture(c), color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false });
  const mesh = new InstancedMesh(geo, mat, max);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  return mesh;
}

/**
 * The hero's monitors (plan 043, D298): the desks come built ahead of time, so each working
 * agent's screen is one instance of a glowing quad in its state's colour; one draw call.
 */
export function screenGlow(max: number) {
  const geo = new PlaneGeometry(0.6, 0.375);
  // Transparent at full opacity: the same shader as the status rings (D297).
  const mat = new MeshBasicMaterial({ toneMapped: false, transparent: true });
  return withColours(new InstancedMesh(geo, mat, max));
}

/**
 * An instanced mesh with its colour buffer from the start: three.js makes it on the first
 * setColorAt, after the shaders were compiled, and would compile a second shader then.
 */
export function withColours(mesh: InstancedMesh) {
  mesh.setColorAt(0, new Color(1, 1, 1));
  mesh.count = 0;
  mesh.frustumCulled = false;
  return mesh;
}
