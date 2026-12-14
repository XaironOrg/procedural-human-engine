// Corps : lecture de corps.bin.gz, squelette et maillage. Fonctionne dans le navigateur et dans Node (tests).
import * as THREE from 'three';

export const V = (x, y, z) => new THREE.Vector3(x, y, z);

export async function lire(octets) {
  const b = await new Response(new Blob([octets]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const l = new DataView(b).getUint32(0, true), j = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, l)));
  let o = 4 + l; const { n, t } = j;
  const prend = (T, k) => { const a = new T(b, o, k); o += Math.ceil(a.byteLength / 4) * 4; return a; };
  const index = prend(Uint32Array, t), p = prend(Int16Array, n * 3), travers = prend(Int16Array, n), si = prend(Uint8Array, n * 4), sw = prend(Uint8Array, n * 4), zone = prend(Uint8Array, n), bord = prend(Uint8Array, n);
  const P = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) P[i * 3 + c] = p[i * 3 + c] / 16000 + (c === 1 ? 0.93 : 0);
  return { n, zones: j.muscles, os: j.os, index, P, travers, si, sw, zone, bord };
}

export class Corps {
  constructor(d, materiau = new THREE.MeshBasicMaterial()) {
    this.d = d; this.os = {}; this.R0 = {};
    const g = new THREE.BufferGeometry();
    this.M = new Float32Array(d.n * 4);
    for (let i = 0; i < d.n; i++) this.M.set(d.zone[i] === 255 ? [0, -0.003, 0, 0] : [0, (d.bord[i] - 24) / 8000, d.travers[i] / 10000, 1], i * 4);
    g.setAttribute('position', new THREE.BufferAttribute(d.P, 3)); g.setAttribute('aM', new THREE.BufferAttribute(this.M, 4));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(d.si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(d.sw, 4, true)); g.setIndex(new THREE.BufferAttribute(d.index, 1));
    this.mesh = new THREE.SkinnedMesh(g, materiau);
    this.B = d.os.map(([nom, , x, y, z]) => { const q = new THREE.Bone(); q.name = nom; this.os[nom] = q; this.R0[nom] = V(x, y, z); return q; });
    d.os.forEach(([nom, pa], i) => { const q = this.B[i]; q.position.copy(this.R0[nom]); if (pa >= 0) { q.position.sub(this.R0[d.os[pa][0]]); this.B[pa].add(q); } else this.mesh.add(q); });
    this.mesh.updateMatrixWorld(true); this.mesh.bind(new THREE.Skeleton(this.B)); this.mesh.frustumCulled = false;
  }
  /** Colore les zones : { zone: activation 0..1 }, la seconde pour le côté droit du corps (x négatif) si elle diffère. */
  colore(act, droite = act) {
    const a = this.d.zones.map((z) => act[z] || 0), b = this.d.zones.map((z) => droite[z] || 0), P = this.d.P;
    for (let i = 0; i < this.d.n; i++) if (this.d.zone[i] !== 255) this.M[i * 4] = (P[i * 3] < 0 ? b : a)[this.d.zone[i]];
    this.mesh.geometry.attributes.aM.needsUpdate = true;
  }
  pos(nom) { return this.os[nom].getWorldPosition(V(0, 0, 0)); }
  /** Point de la surface après déformation (calcul sur processeur, pour les contrôles). */
  sommet(i, m) {
    const { P, si, sw } = this.d, p = V(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]), r = V(0, 0, 0), q = V(0, 0, 0);
    for (let k = 0; k < 4; k++) { const w = sw[i * 4 + k] / 255; if (w) r.addScaledVector(q.copy(p).applyMatrix4(m[si[i * 4 + k]]), w); }
    return r;
  }
  matrices() { return this.B.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, this.mesh.skeleton.boneInverses[i])); }
}
