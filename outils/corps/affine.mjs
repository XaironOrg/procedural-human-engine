// Découpe les triangles près des contours de muscles, pour des sillons nets sans alourdir le reste.
import { sub, add, dot, len, mul, cross, norm } from './corps.mjs';
export const normT = (P, T) => { const N = P.map(() => [0, 0, 0]); for (const [a, b, c] of T) { const n = cross(sub(P[b], P[a]), sub(P[c], P[a])); for (const i of [a, b, c]) { N[i][0] += n[0]; N[i][1] += n[1]; N[i][2] += n[2]; } } return N.map(norm); };
export function affine(m, evalue, passes = 2, min = 0.0045) {
  const P = [...m.P], W = [...m.W], N = [...m.N]; let T = m.F.flatMap(([a, b, c, d]) => len(sub(P[a], P[c])) < len(sub(P[b], P[d])) ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]]);
  const R = P.map((p, i) => evalue(p, i, W));
  for (let k = 0; k < passes; k++) {
    const ar = new Map(), cle = (a, b) => a < b ? a * 1e6 + b : b * 1e6 + a;
    for (const t of T) for (let i = 0; i < 3; i++) { const a = t[i], b = t[(i + 1) % 3], c = cle(a, b); if (ar.has(c)) continue; const l = len(sub(P[a], P[b])); if (l < min || (Math.min(R[a].near, R[b].near) > l * 0.9 && R[a].k === R[b].k)) { ar.set(c, -1); continue; }
      const q = mul(add(P[a], P[b]), 0.5), pa = add(q, N[a], -dot(sub(q, P[a]), N[a])), pb = add(q, N[b], -dot(sub(q, P[b]), N[b])); const p = add(mul(q, 0.3), add(pa, pb), 0.35);
      const w = new Map(); for (const i of [a, b]) for (const [o, v] of W[i]) w.set(o, (w.get(o) || 0) + v / 2); ar.set(c, P.length); P.push(p); W.push(w); N.push(norm(add(N[a], N[b]))); R.push(evalue(p, P.length - 1, W)); }
    const n = []; for (const t of T) { const e = [0, 1, 2].map((i) => ar.get(cle(t[i], t[(i + 1) % 3]))), c = e.filter((x) => x >= 0).length; if (!c) { n.push(t); continue; }
      if (c === 3) { n.push([t[0], e[0], e[2]], [e[0], t[1], e[1]], [e[2], e[1], t[2]], [e[0], e[1], e[2]]); continue; }
      if (c === 1) { const i = e.findIndex((x) => x >= 0); n.push([t[i], e[i], t[(i + 2) % 3]], [e[i], t[(i + 1) % 3], t[(i + 2) % 3]]); continue; }
      const i = e.findIndex((x) => x < 0), a = t[i], b = t[(i + 1) % 3], c2 = t[(i + 2) % 3], x = e[(i + 1) % 3], y = e[(i + 2) % 3]; n.push([y, x, c2], [a, b, x], [a, x, y]); }
    T = n;
  }
  return { P, W, N, T, R };
}
