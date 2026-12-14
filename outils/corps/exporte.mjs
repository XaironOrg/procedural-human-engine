// Produit corps.bin.gz : maillage, poids, muscles, squelette.
import { brut, subdivise, normales, os, id, add, len, sub } from './corps.mjs';
import { dessine } from './muscles.mjs';
import { affine } from './affine.mjs';
import fs from 'node:fs'; import zlib from 'node:zlib';
const m0 = subdivise(brut.P, brut.W, brut.F); m0.N = normales(m0.P, m0.F);
const { L, evalue } = dessine(m0.P, m0.N, m0.W, m0.F, os, id);
const { P, N, T, R, W } = affine(m0, evalue);
const prof = (d, w) => Math.sqrt(1 - (1 - Math.min(1, d / w)) ** 2);
let H = P.map((p, i) => R[i].k < 0 ? 0 : L[R[i].k].h * prof(R[i].d, L[R[i].k].w));
const V = P.map(() => new Set()); for (const t of T) for (let i = 0; i < 3; i++) V[t[i]].add(t[(i + 1) % 3]).add(t[(i + 2) % 3]);
for (let k = 0; k < 2; k++) H = H.map((h, i) => { let s = 0; for (const j of V[i]) s += H[j]; return h * 0.5 + 0.5 * s / V[i].size; });
const Q = P.map((p, i) => add(p, N[i], H[i]));
// Au bord : distance négative dehors et numéro du muscle voisin, pour un contour net au rendu
const K = R.map((r) => r.k), D = R.map((r) => r.k < 0 ? -r.near : r.d);
for (let t = 0; t < 2; t++) { const C = [...K]; for (let i = 0; i < K.length; i++) if (C[i] < 0) { let b = 1e9; for (const j of V[i]) if (C[j] >= 0 && len(sub(P[i], P[j])) < b) { b = len(sub(P[i], P[j])); K[i] = C[j]; } } }
const n = Q.length, E = 1 / 16000;
const pos = new Int16Array(n * 3), si = new Uint8Array(n * 4), sw = new Uint8Array(n * 4), mk = new Uint8Array(n), md = new Uint8Array(n), mu = new Int16Array(n);
Q.forEach((p, i) => { for (let j = 0; j < 3; j++) pos[i * 3 + j] = Math.round((p[j] - (j === 1 ? 0.93 : 0)) / E);
  const w = [...W[i]].sort((a, b) => b[1] - a[1]).slice(0, 4), s = w.reduce((a, x) => a + x[1], 0); let r = 255; w.forEach(([b, x], j) => { const v = Math.round(x / s * 255); si[i * 4 + j] = b; sw[i * 4 + j] = v; r -= v; }); sw[i * 4] += r;
  mk[i] = K[i] < 0 ? 255 : K[i]; md[i] = K[i] < 0 ? 0 : Math.max(0, Math.min(255, Math.round(D[i] * 8000) + 24)); mu[i] = Math.round(Math.max(-3, Math.min(3, R[i].k < 0 && K[i] >= 0 ? R[[...V[i]].find((j) => R[j].k === K[i]) ?? i].u : R[i].u)) * 10000); });
const ix = new Uint32Array(T.flat());
const ray = (x0, x1, y0, y1, s) => { let b = -9; for (const p of Q) if (p[0] > x0 && p[0] < x1 && p[1] > y0 && p[1] < y1) b = Math.max(b, p[2] * s); return b * s; };
console.log('dos', ray(-.14, .14, 1.35, 1.5, -1), 'bassin', ray(-.14, .14, .93, 1.1, -1), 'tete', ray(-.1, .1, 1.7, 1.85, -1), 'torse 1.37', ray(-.1, .1, 1.35, 1.39, 1), '1.33', ray(-.1, .1, 1.31, 1.34, 1));
const j = Buffer.from(JSON.stringify({ n, t: ix.length, muscles: L.map((l) => l.nom), os: os.map((o) => [o.nom, o.parent, ...o.tete.map((x) => +x.toFixed(5))]) }));
const pad = Buffer.alloc((4 - (j.length % 4)) % 4, 32), l = Buffer.alloc(4); l.writeUInt32LE(j.length + pad.length);
const b = (a) => Buffer.from(a.buffer); const al = (x) => Buffer.concat([x, Buffer.alloc((4 - (x.length % 4)) % 4)]);
const z = zlib.gzipSync(Buffer.concat([l, j, pad, ...[ix, pos, mu, si, sw, mk, md].map((a) => al(b(a)))]), { level: 9 });
fs.writeFileSync(new URL('../corps.bin.gz', import.meta.url), z); console.log(n, ix.length / 3, (z.length / 1e6).toFixed(2) + ' Mo');
