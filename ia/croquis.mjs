// Petite image de contrôle calculée sur le processeur : aucun navigateur ni carte graphique. Sert aux LLM pour vérifier un geste.
import * as THREE from 'three';
import { deflateSync } from 'node:zlib';
import { activation } from '../moteur/muscles.js';
import { cote as reglesDuCote } from '../moteur/mouvement.js';

const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = (b) => { let c = ~0; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
const bloc = (t, d) => { const o = Buffer.alloc(d.length + 12); o.writeUInt32BE(d.length); o.write(t, 4, 'latin1'); d.copy(o, 8); o.writeUInt32BE(crc(o.subarray(4, d.length + 8)), d.length + 8); return o; };
export function png(rgb, w, h) {
  const t = Buffer.alloc(13); t.writeUInt32BE(w); t.writeUInt32BE(h, 4); t.set([8, 2, 0, 0, 0], 8); const l = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) Buffer.from(rgb.buffer, rgb.byteOffset + y * w * 3, w * 3).copy(l, y * (w * 3 + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloc('IHDR', t), bloc('IDAT', deflateSync(l)), bloc('IEND', Buffer.alloc(0))]);
}
const COULEUR = { mousse: [72, 77, 83], cadre: [140, 146, 153], caoutchouc: [44, 47, 51], acier: [185, 190, 196], fonte: [60, 65, 71], cable: [25, 28, 32] };

/** Planche PNG : une vignette par position du geste (0 départ … 1 arrivée). */
export function croquis(mv, mat, f, { poses = [0, 0.5, 1], azimut = f.camera?.azimut ?? 40, hauteur = f.camera?.hauteur ?? 10, cote = 320 } = {}) {
  const c = mv.c, d = c.d, act = activation(f.muscles), actD = activation(reglesDuCote(f, '.R').muscles), actZone = d.zones.map((z) => act[z] || 0), actDroite = d.zones.map((z) => actD[z] || 0), a = THREE.MathUtils.degToRad(azimut), h = THREE.MathUtils.degToRad(hauteur);
  const vers = [Math.sin(a) * Math.cos(h), Math.sin(h), Math.cos(a) * Math.cos(h)], dr = [Math.cos(a), 0, -Math.sin(a)], ht = [-Math.sin(a) * Math.sin(h), Math.cos(h), -Math.cos(a) * Math.sin(h)];
  const proj = (x, y, z, o, i) => { o[i] = x * dr[0] + z * dr[2]; o[i + 1] = x * ht[0] + y * ht[1] + z * ht[2]; o[i + 2] = x * vers[0] + y * vers[1] + z * vers[2]; };
  const noms = new Map(Object.entries(mat.m).map(([k, m]) => [m, COULEUR[k]])), b = [9, -9, 9, -9]; mat.prepare(mv);
  const scenes = poses.map((p) => {
    const e = mv.pose(p); c.mesh.updateMatrixWorld(true); mat.maj(e); const M = c.matrices().map((m) => m.elements), P = new Float32Array(d.n * 3), objets = [];
    for (let i = 0; i < d.n; i++) { let x = 0, y = 0, z = 0; const u = d.P[i * 3], v = d.P[i * 3 + 1], w = d.P[i * 3 + 2]; for (let k = 0; k < 4; k++) { const q = d.sw[i * 4 + k] / 255; if (!q) continue; const m = M[d.si[i * 4 + k]]; x += q * (m[0] * u + m[4] * v + m[8] * w + m[12]); y += q * (m[1] * u + m[5] * v + m[9] * w + m[13]); z += q * (m[2] * u + m[6] * v + m[10] * w + m[14]); } proj(x, y, z, P, i * 3); }
    objets.push({ P, index: d.index, corps: true });
    mat.groupe.traverse((o) => { if (!o.isMesh) return; const g = o.geometry.attributes.position, Q = new Float32Array(g.count * 3), q = new THREE.Vector3(); for (let i = 0; i < g.count; i++) { q.fromBufferAttribute(g, i).applyMatrix4(o.matrixWorld); proj(q.x, q.y, q.z, Q, i * 3); } objets.push({ P: Q, index: o.geometry.index?.array, rgb: noms.get(o.material) || [120, 120, 120] }); });
    for (const o of objets) for (let i = 0; i < o.P.length; i += 3) { if (o.P[i] < b[0]) b[0] = o.P[i]; if (o.P[i] > b[1]) b[1] = o.P[i]; if (o.P[i + 1] < b[2]) b[2] = o.P[i + 1]; if (o.P[i + 1] > b[3]) b[3] = o.P[i + 1]; } return objets;
  });
  const S = cote * 2, ech = (S * 0.94) / Math.max(b[1] - b[0], b[3] - b[2]), cx = (b[0] + b[1]) / 2, cy = (b[2] + b[3]) / 2, W = cote * poses.length, fin = new Uint8Array(W * cote * 3), L = [0.42, 0.66, 0.62];
  scenes.forEach((objets, n) => {
    const Z = new Float32Array(S * S).fill(-99), I = new Uint8Array(S * S * 3).fill(233);
    for (const o of objets) {
      const { P, index } = o, t = index ? index.length : P.length / 3;
      for (let k = 0; k < t; k += 3) {
        const i = (index ? index[k] : k) * 3, j = (index ? index[k + 1] : k + 1) * 3, l = (index ? index[k + 2] : k + 2) * 3;
        const x0 = (P[i] - cx) * ech + S / 2, y0 = S / 2 - (P[i + 1] - cy) * ech, x1 = (P[j] - cx) * ech + S / 2, y1 = S / 2 - (P[j + 1] - cy) * ech, x2 = (P[l] - cx) * ech + S / 2, y2 = S / 2 - (P[l + 1] - cy) * ech, aire = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0); if (aire >= 0) continue; // face arrière
        const ux = P[j] - P[i], uy = P[j + 1] - P[i + 1], uz = P[j + 2] - P[i + 2], vx = P[l] - P[i], vy = P[l + 1] - P[i + 1], vz = P[l + 2] - P[i + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, nn = Math.hypot(nx, ny, nz) || 1;
        let lum = 0.5 + 0.55 * Math.max(0, (nx * L[0] + ny * L[1] + nz * L[2]) / nn), rgb = o.rgb;
        if (o.corps) { const s = i / 3, z = d.zone[s], v = z === 255 ? 0 : (d.P[i] < 0 ? actDroite : actZone)[z]; rgb = v > 0.5 ? [226, 28, 26] : v > 0 ? [232, 138, 122] : [186, 190, 194]; if (z === 255 || d.bord[s] < 40) lum *= 0.8; }
        const c0 = Math.min(255, rgb[0] * lum), c1 = Math.min(255, rgb[1] * lum), c2 = Math.min(255, rgb[2] * lum);
        const xa = Math.max(0, Math.floor(Math.min(x0, x1, x2))), xb = Math.min(S - 1, Math.ceil(Math.max(x0, x1, x2))), ya = Math.max(0, Math.floor(Math.min(y0, y1, y2))), yb = Math.min(S - 1, Math.ceil(Math.max(y0, y1, y2)));
        for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
          const px = x + 0.5, py = y + 0.5, w1 = ((px - x0) * (y2 - y0) - (x2 - x0) * (py - y0)) / aire, w2 = ((x1 - x0) * (py - y0) - (px - x0) * (y1 - y0)) / aire; if (w1 < 0 || w2 < 0 || w1 + w2 > 1) continue;
          const z = P[i + 2] + w1 * uz + w2 * vz, q = y * S + x; if (z <= Z[q]) continue; Z[q] = z; I[q * 3] = c0; I[q * 3 + 1] = c1; I[q * 3 + 2] = c2;
        }
      }
    }
    for (let y = 0; y < cote; y++) for (let x = 0; x < cote; x++) for (let k = 0; k < 3; k++) { const q = (y * 2 * S + x * 2) * 3 + k; fin[(y * W + n * cote + x) * 3 + k] = (I[q] + I[q + 3] + I[q + S * 3] + I[q + S * 3 + 3]) / 4; }
  });
  return { png: png(fin, W, cote), w: W, h: cote };
}
