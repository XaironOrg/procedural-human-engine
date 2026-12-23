// Compare deux planches de croquis pixel par pixel, vignette par vignette, et dit où est l'écart. Sans dépendance ni carte graphique.
import { inflateSync } from 'node:zlib';

/** Écart ignoré sur un canal de couleur (0 à 255) : une nuance que l'œil ne voit pas. */
export const TOLERANCE = 8;
/** Part de la figure (corps et matériel, fond exclu) qui peut différer dans une vignette. Réglage de départ, pas une mesure. */
export const SEUIL = 0.005;
const FOND = 233, SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

/** Lit un PNG écrit par ia/croquis.mjs (couleurs sur 8 bits, lignes sans filtre) ; tout autre fichier est refusé. */
export function lisPng(b) {
  const refuse = (raison) => { throw new Error(`PNG illisible : ${raison}`); };
  if (!b.subarray(0, 8).equals(SIGNATURE)) refuse('signature absente');
  let w = 0, h = 0, fin = false; const morceaux = [];
  for (let p = 8; p + 12 <= b.length && !fin;) {
    const n = b.readUInt32BE(p), type = b.toString('latin1', p + 4, p + 8), d = b.subarray(p + 8, p + 8 + n); p += n + 12; if (p > b.length) refuse('fichier tronqué');
    if (type === 'IHDR') { if (n !== 13 || !d.subarray(8).equals(Buffer.from([8, 2, 0, 0, 0]))) refuse('format autre que celui des croquis'); w = d.readUInt32BE(0); h = d.readUInt32BE(4); } else if (type === 'IDAT') morceaux.push(d); else if (type === 'IEND') fin = true;
  }
  if (!fin || !w || !h) refuse('fichier tronqué');
  let l; try { l = inflateSync(Buffer.concat(morceaux)); } catch (e) { refuse(e.message); }
  const pas = w * 3 + 1, rgb = new Uint8Array(w * h * 3); if (l.length !== pas * h) refuse('taille des données inattendue');
  for (let y = 0; y < h; y++) { if (l[y * pas]) refuse('lignes filtrées'); rgb.set(l.subarray(y * pas + 1, (y + 1) * pas), y * w * 3); }
  return { w, h, rgb };
}

/** Compare deux images { w, h, rgb } faites de vignettes carrées côte à côte. */
export function compare(reference, obtenu) {
  const { w, h } = reference; if (w !== obtenu.w || h !== obtenu.h) return { ok: false, vignettes: [], erreur: `dimensions différentes : référence ${w} × ${h}, obtenu ${obtenu.w} × ${obtenu.h}` };
  const A = reference.rgb, B = obtenu.rgb, estFond = (t, i) => t[i] === FOND && t[i + 1] === FOND && t[i + 2] === FOND;
  const vignettes = Array.from({ length: w / h }, (_, n) => {
    let figure = 0, silhouette = 0, couleur = 0, max = 0, x0 = h, x1 = -1, y0 = h, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) {
      const i = (y * w + n * h + x) * 3, fa = estFond(A, i), fb = estFond(B, i); if (fa && fb) continue; figure++;
      const e = Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2])); if (e <= TOLERANCE) continue;
      if (fa !== fb) silhouette++; else couleur++; max = Math.max(max, e); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    const pixels = silhouette + couleur, part = figure ? pixels / figure : 0;
    return { ok: part <= SEUIL, pixels, silhouette, couleur, figure, part, max, zone: pixels ? { x: x0, y: y0, l: x1 - x0 + 1, h: y1 - y0 + 1 } : null };
  });
  return { ok: vignettes.every((v) => v.ok), vignettes };
}

const pourcent = (x) => `${(x * 100).toFixed(2).replace('.', ',')} %`;
/** Rapport lisible : une ligne de verdict, puis une ligne par vignette qui diffère. */
export function rapport(nom, r) {
  if (r.erreur) return `NON ${nom} : ${r.erreur}`;
  const touchees = r.vignettes.map((v, n) => ({ ...v, n: n + 1 })).filter((v) => v.pixels), tete = !touchees.length ? 'identique à la référence' : r.ok ? 'écart sous le seuil' : 'écart avec la référence';
  return [`${r.ok ? 'OK ' : 'NON'} ${nom} : ${tete}`, ...touchees.map(({ n, zone: z, ...v }) => `    vignette ${n}/${r.vignettes.length} : ${v.pixels} px, ${pourcent(v.part)} de la figure (seuil ${pourcent(SEUIL)}) ; silhouette ${v.silhouette}, couleur ${v.couleur} ; écart maximal ${v.max}/255 ; zone x ${z.x} à ${z.x + z.l - 1}, y ${z.y} à ${z.y + z.h - 1}`)].join('\n');
}
