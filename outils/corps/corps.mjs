// Corps MakeHuman (CC0) : morphs, tête lissée, subdivision, squelette réduit.
import fs from 'node:fs';
const D = new URL('../../telecharge/makehuman/', import.meta.url).pathname;
const lit = (f) => fs.readFileSync(D + f, 'utf8');
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(...a), mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = (a) => mul(a, 1 / (len(a) || 1));
export const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const P = []; let faces = [], g = '';
for (const l of lit('base.obj').split('\n')) {
  if (l.startsWith('v ')) P.push(l.slice(2).trim().split(/\s+/).map(Number));
  else if (l.startsWith('g ')) g = l.slice(2).trim();
  else if (l.startsWith('f ') && g === 'body') faces.push(l.slice(2).trim().split(/\s+/).map((a) => parseInt(a) - 1));
}
const T = {
  'caucasian-male-young': 1, 'universal-male-young-maxmuscle-averageweight': 0.8, 'universal-male-young-maxmuscle-minweight': 0.25,
  'male-young-maxmuscle-averageweight-idealproportions': 0.7, 'torso-muscle-pectoral-incr': 0.5, 'torso-muscle-dorsi-incr': 0.5, 'torso-vshape-incr': 0.35, 'neck-scale-horiz-incr': 0.3,
  'male-young-maxmuscle-averageweight-maxheight': 0.15,
};
for (const c of ['l', 'r']) Object.assign(T, { [`${c}-lowerarm-muscle-incr`]: 0.5, [`${c}-lowerleg-muscle-incr`]: 0.5, [`${c}-upperarm-muscle-incr`]: 0.5, [`${c}-upperarm-shoulder-muscle-incr`]: 0.5, [`${c}-upperleg-muscle-incr`]: 0.4 });
for (const [f, w] of Object.entries(T)) for (const l of lit(f + '.target').split('\n')) {
  if (!l || l[0] === '#') continue; const [i, x, y, z] = l.trim().split(/\s+/).map(Number); const p = P[i]; p[0] += x * w; p[1] += y * w; p[2] += z * w;
}
let bas = 1e9; for (let i = 0; i < 13380; i++) bas = Math.min(bas, P[i][1]);
for (const p of P) { p[1] -= bas; p[0] *= 0.1; p[1] *= 0.1; p[2] *= 0.1; }

/* Articulations */
const sk = JSON.parse(lit('default.mhskel')), J = {};
for (const [n, ix] of Object.entries(sk.joints)) J[n] = mul(ix.reduce((a, i) => add(a, P[i]), [0, 0, 0]), 1 / ix.length);
const tete = (b) => J[b + '____head'], queue = (b) => J[b + '____tail'];

/* Os gardés ; tout le reste est fondu dans le parent gardé le plus proche */
const garde = new Set(['root', 'spine05', 'spine03', 'spine02', 'spine01', 'neck01', 'head']);
for (const c of ['.L', '.R']) { for (const b of ['clavicle', 'shoulder01', 'upperarm01', 'upperarm02', 'lowerarm01', 'lowerarm02', 'wrist', 'upperleg01', 'upperleg02', 'lowerleg01', 'lowerleg02', 'foot', 'toe1-1']) garde.add(b + c); for (let d = 1; d < 6; d++) for (let k = 1; k < 4; k++) garde.add(`finger${d}-${k}${c}`); }
const vers = (b) => { while (!garde.has(b)) { if (/^toe/.test(b)) b = 'toe1-1' + b.slice(-2); else b = sk.bones[b].parent; } return b; };
export const os = [];
const visite = (b) => { if (garde.has(b)) { let p = sk.bones[b].parent; p = p && vers(p); os.push({ nom: b, parent: p ? os.findIndex((o) => o.nom === p) : -1, tete: tete(b), queue: queue(b) }); } for (const [n, o] of Object.entries(sk.bones)) if (o.parent === b) visite(n); };
visite('root');
const id = Object.fromEntries(os.map((o, i) => [o.nom, i]));
let W = Array.from({ length: 13380 }, () => new Map());
for (const [b, l] of Object.entries(JSON.parse(lit('default_weights.mhw')).weights)) { const k = id[vers(b)]; for (const [i, w] of l) if (i < 13380) W[i].set(k, (W[i].get(k) || 0) + w); }

/* Tête : surface lissée sans traits ni oreilles */
const C = add(tete('head'), [0, 0.075, 0.022]);
const yMenton = tete('head')[1] - 0.035;
const dirs = [], N1 = 4000; for (let i = 0; i < N1; i++) { const y = 1 - 2 * (i + 0.5) / N1, r = Math.sqrt(1 - y * y), a = i * 2.399963; dirs.push([r * Math.cos(a), y, r * Math.sin(a)]); }
const tri = []; for (const f of faces) if (f.every((i) => P[i][1] > tete('head')[1] - 0.14 && Math.abs(P[i][0]) < 0.16)) tri.push([f[0], f[1], f[2]], [f[0], f[2], f[3] ?? f[2]]);
const rayon = (d) => { let best = 0; for (const [a, b, c] of tri) { const e1 = sub(P[b], P[a]), e2 = sub(P[c], P[a]), h = cross(d, e2), q = dot(e1, h); if (Math.abs(q) < 1e-12) continue; const s = sub(C, P[a]), u = dot(s, h) / q; if (u < 0 || u > 1) continue; const k = cross(s, e1), v = dot(d, k) / q; if (v < 0 || u + v > 1) continue; const t = dot(e2, k) / q; if (t > best) best = t; } return best; };
const R = dirs.map(rayon);
const Rm = dirs.map((d, i) => { const l = []; for (let j = 0; j < N1; j++) if (dot(d, dirs[j]) > 0.955) l.push(R[j]); l.sort((a, b) => a - b); return l[Math.floor(l.length * 0.45)]; }); // médiane : efface nez et oreilles
const lisse = (d) => { let s = 0, w = 0; for (let j = 0; j < N1; j++) { const c = dot(d, dirs[j]); if (c > 0.93) { const k = Math.exp((c - 1) * 110); s += k * Rm[j]; w += k; } } return s / w; };
const zone = (p) => { const av = ss(-0.03, 0.05, p[2] - C[2]); const y0 = 1.655 - 0.055 * av; return Math.abs(p[0]) > 0.16 ? 0 : ss(y0, y0 + 0.03, p[1]); };
const K = new Map(), interieur = new Set();
for (let i = 0; i < 13380; i++) {
  const p = P[i], k = zone(p); if (k <= 0) continue;
  const v = sub(p, C), d = norm(v), brut = rayon(d);
  if (brut - len(v) > 0.011 && v[2] > 0.02 && Math.abs(v[0]) < 0.055) { interieur.add(i); continue; } // bouche, narines, orbites
  K.set(i, k); P[i] = add(C, d, len(v) + (lisse(d) - len(v)) * k);
}
faces = faces.filter((f) => !f.some((i) => interieur.has(i)));
{ // trous rebouchés en éventail
  const ar = new Set(), suite = new Map(); for (const f of faces) f.forEach((a, i) => ar.add(a * 1e6 + f[(i + 1) % f.length]));
  for (const c of ar) { const a = Math.floor(c / 1e6), b = c % 1e6; if (!ar.has(b * 1e6 + a) && K.has(a)) { if (!suite.has(b)) suite.set(b, []); suite.get(b).push(a); } }
  for (const d0 of [...suite.keys()]) for (;;) { // boucles, même si elles se touchent en un sommet
    if (!suite.get(d0)?.length) break; const l = [d0]; let q = suite.get(d0).pop();
    while (q !== d0 && suite.get(q)?.length) { const k = l.indexOf(q); if (k >= 0) { bouche(l.splice(k)); } l.push(q); q = suite.get(q).pop(); }
    if (q === d0) bouche(l); }
  function bouche(l) { if (l.length < 3) return; const c = P.length; P.push(mul(l.reduce((a, i) => add(a, P[i]), [0, 0, 0]), 1 / l.length)); W[c] = new Map([[id.head, 1]]); K.set(c, 1); l.forEach((a, i) => faces.push([a, l[(i + 1) % l.length], c])); }
}
const vois = new Map(); for (const f of faces) f.forEach((a, i) => { if (K.has(a)) { if (!vois.has(a)) vois.set(a, new Set()); vois.get(a).add(f[(i + 1) % f.length]).add(f[(i + f.length - 1) % f.length]); } });
for (let t = 0; t < 120; t++) { const n = []; for (const [i, v] of vois) { let m = [0, 0, 0]; for (const j of v) m = add(m, P[j]); m = mul(m, 1 / v.size); n.push([i, add(P[i], sub(m, P[i]), 0.6 * K.get(i))]); } for (const [i, p] of n) P[i] = p; 
  if (t % 10 === 9 && t < 110) for (const [i, k] of K) if (vois.has(i) && k > 0.5) { const v = sub(P[i], C), d = norm(v); P[i] = add(C, d, len(v) + (lisse(d) - len(v)) * (k - 0.5) * 2); } }

/* Subdivision de Catmull-Clark (surface lisse), poids moyennés */
export function subdivise(P, W, F) {
  const n = P.length, nP = [], nW = [], ar = new Map(), vF = Array.from({ length: n }, () => [0, 0, 0, 0]), vE = Array.from({ length: n }, () => [0, 0, 0, 0]), bord = new Map();
  const mW = (l) => { const m = new Map(); for (const [i, k] of l) for (const [b, w] of W[i]) m.set(b, (m.get(b) || 0) + w * k); return m; };
  const fp = F.map((f) => mul(f.reduce((a, i) => add(a, P[i]), [0, 0, 0]), 1 / f.length));
  F.forEach((f, k) => f.forEach((a, i) => { const b = f[(i + 1) % f.length], c = a < b ? a * 1e6 + b : b * 1e6 + a; if (!ar.has(c)) ar.set(c, { a, b, f: [] }); ar.get(c).f.push(k); const v = vF[a]; v[0] += fp[k][0]; v[1] += fp[k][1]; v[2] += fp[k][2]; v[3]++; }));
  for (const e of ar.values()) { const m = mul(add(P[e.a], P[e.b]), 0.5); for (const v of [e.a, e.b]) { const s = vE[v]; s[0] += m[0]; s[1] += m[1]; s[2] += m[2]; s[3]++; if (e.f.length === 1) { if (!bord.has(v)) bord.set(v, []); bord.get(v).push(m); } } }
  for (let i = 0; i < n; i++) { const c = vF[i][3]; let q = P[i]; if (bord.has(i)) { const b = bord.get(i); if (b.length === 2) q = add(mul(P[i], 0.5), add(b[0], b[1]), 0.25); } else if (c > 2) { const f = mul(vF[i], 1 / c), e = mul(vE[i], 1 / vE[i][3]); q = mul(add(add(f, e, 2), P[i], c - 3), 1 / c); } nP.push(q); nW.push(W[i]); }
  for (const e of ar.values()) { e.i = nP.length; nP.push(e.f.length === 2 ? mul(add(add(P[e.a], P[e.b]), add(fp[e.f[0]], fp[e.f[1]])), 0.25) : mul(add(P[e.a], P[e.b]), 0.5)); nW.push(mW([[e.a, 0.5], [e.b, 0.5]])); }
  const nF = []; F.forEach((f, k) => { const c = nP.length; nP.push(fp[k]); nW.push(mW(f.map((i) => [i, 1 / f.length]))); f.forEach((a, i) => { const b = f[(i + 1) % f.length], z = f[(i + f.length - 1) % f.length]; const E = (x, y) => ar.get(x < y ? x * 1e6 + y : y * 1e6 + x).i; nF.push([a, E(a, b), c, E(z, a)]); }); });
  return { P: nP, W: nW, F: nF };
}
export function compacte({ P, W, F }) { const m = new Map(), p = [], w = []; const f = F.map((q) => q.map((i) => { if (!m.has(i)) { m.set(i, p.length); p.push(P[i]); w.push(W[i]); } return m.get(i); })); return { P: p, W: w, F: f }; }
export function normales(P, F) { const N = P.map(() => [0, 0, 0]); for (const f of F) { const n = cross(sub(P[f[2]], P[f[0]]), sub(P[f[3]], P[f[1]])); for (const i of f) { N[i][0] += n[0]; N[i][1] += n[1]; N[i][2] += n[2]; } } return N.map(norm); }
export const brut = compacte({ P, W, F: faces });
export { id };
