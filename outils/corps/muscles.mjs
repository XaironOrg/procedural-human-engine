// Carte des muscles : contours posés sur la surface, par zone. Dessin original, d'après l'anatomie courante.
import { sub, add, dot, len, mul, cross, norm, ss } from './corps.mjs';
export function dessine(P, N, W, F, os, id) {
  const J = (n) => os[id[n]].tete, n = P.length;
  /* Repères des membres (côté gauche, le droit est symétrisé) */
  const membre = (a, b, e0, r) => { const x = sub(b, a), L = len(x), ax = norm(x), u = norm(add(e0, ax, -dot(e0, ax))), v = cross(ax, u); return { a, L, ax, u, v, r }; };
  const M = {
    bras: membre(J('upperarm01.L'), J('lowerarm01.L'), [0.75, 0.67, 0], 0.052),
    avant: membre(J('lowerarm01.L'), J('wrist.L'), [0.6, 0.75, 0], 0.042),
    cuisse: membre(J('upperleg01.L'), J('lowerleg01.L'), [0, 0, 1], 0.078),
    jambe: membre(J('lowerleg01.L'), J('foot.L'), [0, 0, 1], 0.052),
  };
  // angle positif : vers l'avant pour les bras, vers l'extérieur pour les jambes
  for (const [k, ref] of [['bras', [0, 0, 1]], ['avant', [-0.3, 0, 1]], ['cuisse', [1, 0, 0]], ['jambe', [1, 0, 0]]]) if (dot(M[k].v, ref) < 0) M[k].v = mul(M[k].v, -1);
  const tz = (y) => 0.0 - 0.01 * ss(1.1, 1.4, y); // axe du tronc
  const carte = {
    tronc: (p) => [Math.atan2(p[0], p[2] - tz(p[1])) * 0.14, p[1]],
    poitrine: (p) => [p[0], p[1]], // vue de face : évite les plis de la carte ronde près de l'épaule
    cou: (p) => [Math.atan2(p[0], p[2] - 0.012) * 0.065, p[1]],
  };
  for (const k in M) { const m = M[k]; carte[k] = (p) => { const d = sub(p, m.a); return [Math.atan2(dot(d, m.v), dot(d, m.u)) * m.r, dot(d, m.ax)]; }; }
  const tour = (z) => 2 * Math.PI * ({ tronc: 0.14, cou: 0.065, poitrine: 1 }[z] ?? M[z].r);
  const osZone = { tronc: /spine|clavicle|shoulder|root|upperleg01|upperarm01|neck/, poitrine: /spine|clavicle|shoulder|root|upperarm01|neck/, cou: /neck|head|spine01|clavicle/, bras: /upperarm|shoulder|clavicle|lowerarm01/, avant: /lowerarm|wrist|upperarm02/, cuisse: /upperleg|root|lowerleg01/, jambe: /lowerleg|foot|upperleg02/ };

  /* Pointage sur une vue (f face, d dos, c côté) : rayon vers la surface, puis passage dans la carte */
  const tris = []; for (const q of F) if (q.every((i) => P[i][0] > -0.02 && Math.max(...[...W[i]].filter(([b]) => !/finger|arm|wrist|leg0|foot|toe/.test(os[b].nom) || /upperarm01|upperleg01/.test(os[b].nom)).map((x) => x[1]), 0) > 0.3)) tris.push([q[0], q[1], q[2]], [q[0], q[2], q[3]]);
  const pointe = (v, a, b) => { const [h, s] = v === 'c' ? [2, 1] : [0, v === 'f' ? 1 : -1], pr = v === 'c' ? 0 : 2; let best = -9, r = null;
    for (const [i, j, k] of tris) { const A = P[i], B = P[j], C = P[k], x0 = B[h] - A[h], y0 = B[1] - A[1], x1 = C[h] - A[h], y1 = C[1] - A[1], q = x0 * y1 - x1 * y0; if (Math.abs(q) < 1e-12) continue; const X = a - A[h], Y = b - A[1], u = (X * y1 - x1 * Y) / q, w = (x0 * Y - X * y0) / q; if (u < 0 || w < 0 || u + w > 1) continue; const z = A[pr] + u * (B[pr] - A[pr]) + w * (C[pr] - A[pr]); if (z * s > best) { best = z * s; r = [0, b, 0]; r[h] = a; r[pr] = z; } }
    if (!r) { let d = 9; for (const p of P) { const e = Math.hypot(p[h] - a, p[1] - b) + (v === 'c' ? p[0] < 0 : p[2] * s < -0.05) * 1; if (e < d) { d = e; r = p; } } } return r; };

  const deg = Math.PI / 180, L = [];
  const m = (nom, zone, pts, o = {}) => {
    const z = M[zone]; let c = typeof pts[0][0] === 'string' ? pts.map(([v, a, b]) => carte[zone](pointe(v, a, b))) : pts.map(([t, a]) => [a * deg * z.r, t * z.L]);
    const pole = o.pole && (typeof o.pole[0] === 'string' ? carte[zone](pointe(...o.pole)) : [o.pole[1] * deg * z.r, o.pole[0] * z.L]);
    const g = []; for (let i = 0; i < c.length; i++) { const p0 = c[(i + c.length - 1) % c.length], p1 = c[i], p2 = c[(i + 1) % c.length], p3 = c[(i + 2) % c.length]; for (let k = 0; k < 6; k++) { const t = k / 6, f = (j) => 0.5 * (2 * p1[j] + (p2[j] - p0[j]) * t * 0.8 + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t * t * 0.8 + (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t * t * t * 0.8) + (1 - 0.8) * 0.5 * 2 * (p1[j] * 0 + 0); g.push(o.droit ? [p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t] : [hermite(p0, p1, p2, p3, t, 0), hermite(p0, p1, p2, p3, t, 1)]); } }
    L.push({ nom, zone, g, pole, h: o.h ?? 0.005, w: o.w ?? 0.016, dir: (o.dir ?? 90) * deg, c: g.reduce((a, q) => [a[0] + q[0] / g.length, a[1] + q[1] / g.length], [0, 0]), tend: o.tend });
  };
  const hermite = (a, b, c, d, t, j) => { const m1 = (c[j] - a[j]) * 0.42, m2 = (d[j] - b[j]) * 0.42, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * b[j] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * c[j] + (t3 - t2) * m2; };
  const f = (...l) => l.map((p) => ['f', ...p]), d = (...l) => l.map((p) => ['d', ...p]), c = (...l) => l.map((p) => ['c', ...p]);

  /* Épaule d'abord : elle recouvre les autres */
  m('delt-ant', 'bras', [[-0.34, 34], [-0.2, 72], [0, 92], [0.18, 80], [0.36, 48], [0.55, 10], [0.3, 24], [0, 28]], { pole: [0.75, 5], h: 0.006 });
  m('delt-lat', 'bras', [[-0.3, -27], [-0.34, 30], [0, 27], [0.3, 23], [0.56, 7], [0.3, -22], [0, -27]], { pole: [0.8, 3], h: 0.006 });
  m('delt-post', 'bras', [[-0.3, -30], [0, -28], [0.3, -23], [0.55, 3], [0.36, -48], [0.15, -82], [-0.05, -104], [-0.2, -80]], { pole: [0.75, 0], h: 0.006 });
  /* Tronc, face */
  m('pec-haut', 'poitrine', f([0.012, 1.522], [0.06, 1.532], [0.11, 1.538], [0.155, 1.53], [0.2, 1.503], [0.222, 1.485], [0.214, 1.472], [0.18, 1.476], [0.12, 1.487], [0.06, 1.497], [0.006, 1.498]), { pole: ['f', 0.235, 1.45], h: 0.006, w: 0.02 });
  m('pec-bas', 'poitrine', f([0.005, 1.494], [0.06, 1.493], [0.12, 1.483], [0.18, 1.472], [0.226, 1.452], [0.205, 1.415], [0.168, 1.378], [0.115, 1.35], [0.06, 1.345], [0.014, 1.362], [0.005, 1.42]), { pole: ['f', 0.245, 1.45], h: 0.009, w: 0.026 });
  const X = [[1.335, 1.277, 0.06, 0.066], [1.273, 1.216, 0.066, 0.066], [1.212, 1.15, 0.066, 0.064]];
  X.forEach(([a, b, l, l2], i) => m('abdo' + (i + 1), 'tronc', f([0.005, a], [0.03, a + 0.004], [l, a - 0.004], [l2, b + 0.006], [0.03, b], [0.005, b + 0.002]), { h: 0.0065, w: 0.018 }));
  m('abdo4', 'tronc', f([0.004, 1.146], [0.032, 1.146], [0.063, 1.14], [0.056, 1.08], [0.03, 1.0], [0.008, 0.96], [0.004, 1.04]), { h: 0.005, w: 0.02 });
  for (let i = 0; i < 4; i++) { const y = 1.36 - i * 0.034, z = 0.052 - i * 0.004; m('dentele' + i, 'tronc', c([z + 0.032, y - 0.022], [z + 0.012, y + 0.004], [z - 0.03, y + 0.026], [z - 0.034, y + 0.004], [z - 0.004, y - 0.016], [z + 0.022, y - 0.034]), { h: 0.005, w: 0.011, dir: 150 }); }
  m('oblique', 'tronc', [['f', 0.074, 1.312], ['f', 0.11, 1.285], ['c', 0.03, 1.235], ['c', -0.02, 1.215], ['c', -0.035, 1.15], ['c', 0.0, 1.09], ['c', 0.05, 1.07], ['f', 0.1, 1.07], ['f', 0.066, 1.08], ['f', 0.073, 1.15], ['f', 0.075, 1.23]], { h: 0.005, w: 0.022, dir: 125 });
  /* Tronc, dos */
  m('trapeze', 'tronc', d([0.003, 1.64], [0.03, 1.625], [0.055, 1.588], [0.1, 1.562], [0.16, 1.55], [0.165, 1.525], [0.1, 1.488], [0.055, 1.43], [0.025, 1.34], [0.003, 1.27], [0.002, 1.45]), { pole: ['d', 0.2, 1.53], h: 0.006, w: 0.024 });
  m('infra', 'tronc', d([0.085, 1.472], [0.13, 1.5], [0.185, 1.505], [0.2, 1.475], [0.15, 1.445], [0.1, 1.422], [0.075, 1.435]), { pole: ['d', 0.22, 1.5], h: 0.005 });
  m('teres', 'tronc', d([0.105, 1.418], [0.15, 1.44], [0.205, 1.468], [0.215, 1.435], [0.17, 1.41], [0.12, 1.39]), { pole: ['d', 0.25, 1.48], h: 0.006 });
  m('dorsal', 'tronc', [['d', 0.004, 1.262], ['d', 0.03, 1.34], ['d', 0.06, 1.405], ['d', 0.11, 1.385], ['d', 0.17, 1.405], ['d', 0.205, 1.42], ['c', 0.005, 1.39], ['c', 0.0, 1.3], ['c', -0.015, 1.225], ['d', 0.1, 1.15], ['d', 0.06, 1.115], ['d', 0.05, 1.19]], { pole: ['d', 0.24, 1.46], h: 0.007, w: 0.026 });
  m('lombaire', 'tronc', d([0.004, 1.25], [0.044, 1.19], [0.052, 1.12], [0.03, 1.06], [0.004, 1.035]), { h: 0.005, w: 0.02 });
  m('fessier', 'tronc', d([0.008, 1.05], [0.05, 1.085], [0.1, 1.075], [0.15, 1.03], [0.172, 0.965], [0.14, 0.92], [0.075, 0.912], [0.015, 0.93]), { dir: 140, h: 0.006, w: 0.03 });
  m('fessier-moyen', 'tronc', [['d', 0.07, 1.095], ['d', 0.12, 1.12], ['c', 0.02, 1.085], ['c', 0.025, 1.03], ['c', -0.01, 0.975], ['d', 0.16, 1.03], ['d', 0.11, 1.08]], { h: 0.004, w: 0.02 });
  m('sterno', 'cou', [['c', -0.028, 1.665], ['c', -0.004, 1.665], ['f', 0.045, 1.6], ['f', 0.022, 1.54], ['f', 0.008, 1.54], ['f', 0.03, 1.59]], { h: 0.004, w: 0.011 });
  /* Bras */
  m('biceps-long', 'bras', [[0.2, 88], [0.32, 58], [0.5, 46], [0.7, 48], [0.86, 66], [0.98, 88], [0.8, 90], [0.4, 90]], { h: 0.006, w: 0.016 });
  m('biceps-court', 'bras', [[0.2, 91], [0.4, 92], [0.8, 92], [0.98, 92], [0.87, 116], [0.68, 132], [0.45, 134], [0.28, 120]], { h: 0.006, w: 0.016 });
  m('brachial', 'bras', [[0.5, 20], [0.62, 42], [0.82, 56], [0.96, 72], [0.94, 38], [0.76, 14]], { h: 0.004, w: 0.012 });
  m('triceps-lat', 'bras', [[0.26, -40], [0.42, -10], [0.6, -2], [0.75, -16], [0.82, -52], [0.7, -78], [0.45, -82], [0.25, -82]], { pole: [1.15, -75], h: 0.007, w: 0.018 });
  m('triceps-long', 'bras', [[0.05, -135], [0.2, -92], [0.45, -86], [0.7, -83], [0.8, -102], [0.72, -150], [0.48, -172], [0.2, -168]], { pole: [1.2, -90], h: 0.007, w: 0.018 });
  m('triceps-med', 'bras', [[0.62, -172], [0.76, -150], [0.84, -108], [0.95, -125], [0.97, -165], [0.8, -185]], { h: 0.004, w: 0.012 });
  /* Avant-bras */
  m('brachioradial', 'avant', [[-0.14, 50], [0.0, 22], [0.2, 18], [0.42, 30], [0.65, 50], [0.5, 66], [0.22, 80], [0, 84]], { h: 0.005, w: 0.012 });
  m('extenseurs', 'avant', [[0, -8], [0.12, 14], [0.35, 20], [0.7, 34], [0.82, 12], [0.6, -8], [0.35, -22], [0.1, -30]], { h: 0.004, w: 0.012 });
  m('cubital-post', 'avant', [[0.04, -38], [0.35, -26], [0.62, -12], [0.84, -14], [0.75, -38], [0.45, -60], [0.1, -72]], { h: 0.004, w: 0.012 });
  m('flechisseurs', 'avant', [[0.02, 102], [0.25, 84], [0.5, 72], [0.8, 84], [0.8, 108], [0.45, 130], [0.08, 138]], { h: 0.004, w: 0.012 });
  m('cubital-ant', 'avant', [[0.05, 144], [0.4, 136], [0.8, 114], [0.84, 150], [0.5, 180], [0.1, 192]], { h: 0.004, w: 0.012 });
  /* Cuisse, jambe */
  m('couturier', 'cuisse', [[-0.14, 34], [0.06, 4], [0.3, -27], [0.5, -50], [0.75, -78], [1.0, -92], [1.02, -106], [0.75, -93], [0.5, -67], [0.3, -44], [0.06, -14], [-0.12, 20]], { h: 0.0035, w: 0.01 });
  m('droit-fem', 'cuisse', [[0.02, 18], [0.2, -8], [0.45, -18], [0.7, -13], [0.87, 0], [0.72, 17], [0.45, 25], [0.2, 27]], { h: 0.006, w: 0.02 });
  m('vaste-lat', 'cuisse', [[0.12, 50], [0.28, 30], [0.5, 28], [0.75, 21], [0.92, 26], [0.88, 58], [0.65, 84], [0.3, 88]], { h: 0.006, w: 0.022, pole: [1.2, 5] });
  m('vaste-med', 'cuisse', [[0.45, -23], [0.7, -16], [0.89, -8], [0.99, -28], [0.95, -62], [0.8, -70], [0.6, -50]], { h: 0.008, w: 0.02, pole: [1.15, 10] });
  m('adducteurs', 'cuisse', [[0.1, -24], [0.3, -50], [0.5, -73], [0.68, -94], [0.5, -122], [0.25, -132], [0.1, -105]], { h: 0.004, w: 0.02 });
  m('tfl', 'cuisse', [[-0.14, 46], [0.05, 34], [0.22, 62], [0.28, 86], [0.1, 98], [-0.05, 80]], { h: 0.004, w: 0.016 });
  m('biceps-fem', 'cuisse', [[0.2, 178], [0.5, 178], [0.78, 168], [1.0, 130], [0.9, 112], [0.62, 106], [0.3, 112]], { h: 0.006, w: 0.02 });
  m('semi-tend', 'cuisse', [[0.2, 182], [0.5, 182], [0.78, 192], [1.0, 236], [0.86, 252], [0.6, 236], [0.3, 228]], { h: 0.006, w: 0.02 });
  m('tibial', 'jambe', [[0.08, 24], [0.3, 10], [0.6, 6], [0.85, -2], [0.62, 28], [0.35, 42], [0.12, 44]], { h: 0.005, w: 0.013 });
  m('peroniers', 'jambe', [[0.1, 62], [0.3, 48], [0.62, 34], [0.86, 60], [0.62, 70], [0.3, 82]], { h: 0.004, w: 0.012 });
  m('jumeau-ext', 'jambe', [[-0.05, 172], [0.2, 177], [0.43, 174], [0.5, 145], [0.38, 106], [0.1, 108], [-0.03, 138]], { h: 0.007, w: 0.02 });
  m('jumeau-int', 'jambe', [[-0.05, 188], [0.2, 183], [0.46, 186], [0.56, 218], [0.42, 254], [0.1, 256], [-0.03, 222]], { h: 0.007, w: 0.02 });
  m('soleaire-ext', 'jambe', [[0.36, 98], [0.5, 138], [0.53, 172], [0.8, 178], [0.72, 115], [0.5, 80]], { h: 0.004, w: 0.014 });
  m('soleaire-int', 'jambe', [[0.43, 260], [0.58, 220], [0.5, 184], [0.8, 182], [0.72, 240], [0.5, 280]], { h: 0.004, w: 0.014 });

  /* Distance signée au contour, dans la carte */
  const dist = (g, x, y) => { let best = 1e9, ins = false; for (let i = 0, j = g.length - 1; i < g.length; j = i++) { const [ax, ay] = g[j], [bx, by] = g[i], ex = bx - ax, ey = by - ay, t = Math.min(1, Math.max(0, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1))); best = Math.min(best, Math.hypot(x - ax - ex * t, y - ay - ey * t)); if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) ins = !ins; } return ins ? best : -best; };
  const poidsZone = (i, z, PW) => { let s = 0; for (const [b, w] of PW[i]) if (osZone[z].test(os[b].nom)) s += w; return s; };
  const evalue = (p, i, PW = W) => { const q = [Math.abs(p[0]), p[1], p[2]]; let bord = 1e9, r = null;
    for (let k = 0; k < L.length; k++) { const o = L[k]; if (poidsZone(i, o.zone, PW) < 0.4 || (o.zone === 'poitrine' && q[2] < 0.01)) continue; let [x, y] = carte[o.zone](q); const T = tour(o.zone); while (x - o.c[0] > T / 2) x -= T; while (x - o.c[0] < -T / 2) x += T;
      const v = dist(o.g, x, y) + 0.005; if (v > 0) { let e = Math.min(v, bord); if (o.zone === 'tronc' || o.zone === 'poitrine') e = Math.min(e, Math.max(0, q[0] - 0.0015)); const u = o.pole ? Math.atan2(y - o.pole[1], x - o.pole[0]) * 0.11 : (x - o.c[0]) * Math.sin(o.dir) - (y - o.c[1]) * Math.cos(o.dir); r = { k, d: e, u, near: e }; break; } bord = Math.min(bord, -v); }
    return r || { k: -1, d: 0, u: 0, near: bord }; };
  return { L, evalue };
}
