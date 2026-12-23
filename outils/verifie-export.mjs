// Vérifie une séquence d'images exportée : numéros 0 à N-1, durée, dimensions, fichiers entiers, boucle fermée.
import { openSync, closeSync, fstatSync, lstatSync, readdirSync, readFileSync, constants } from 'node:fs'; import { join } from 'node:path'; import { inflateSync, crc32 } from 'node:zlib';
import { plan, nomImage } from '../moteur/sequence.js'; import { verifieMp4 } from '../moteur/video.js';

const SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex'), CANAUX = { 2: 3, 6: 4 };
/** Réglages de départ : la couture entre deux répétitions peut changer l'image d'au plus 10 % de l'écart du geste entier, ou de 0,1 niveau de couleur sur 255. */
const COUTURE = 0.1, BRUIT = 0.1;
export const secondes = (s) => `${String(+s.toFixed(3)).replace('.', ',')} s`;

/** Lit un fichier ordinaire, sans jamais suivre un lien symbolique. */
export function lisFichier(chemin) {
  if (lstatSync(chemin).isSymbolicLink()) throw new Error('lien symbolique refusé');
  const fd = openSync(chemin, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK); try { if (!fstatSync(fd).isFile()) throw new Error('ce n’est pas un fichier'); return readFileSync(fd); } finally { closeSync(fd); }
}

/** PNG 8 bits, RVB ou RVBA, non entrelacé : ce qu'écrit un navigateur. `attendu` évite de décompresser une image d'une autre taille. */
export function lisPng(b, attendu) {
  if (!b.subarray(0, 8).equals(SIGNATURE)) throw new Error('ce n’est pas un PNG'); let w, h, c, fin = false, i = 8; const morceaux = [];
  while (!fin) {
    if (i + 12 > b.length) throw new Error('fichier tronqué'); const n = b.readUInt32BE(i), nom = b.toString('latin1', i + 4, i + 8); if (i + 12 + n > b.length) throw new Error('fichier tronqué');
    if (crc32(b.subarray(i + 4, i + 8 + n)) !== b.readUInt32BE(i + 8 + n)) throw new Error('données abîmées'); const d = b.subarray(i + 8, i + 8 + n); i += 12 + n;
    if (i === 20 + n) { if (nom !== 'IHDR' || n !== 13) throw new Error('en-tête absent'); w = d.readUInt32BE(0); h = d.readUInt32BE(4); c = CANAUX[d[9]]; if (!c || d[8] !== 8 || d[10] || d[11] || d[12]) throw new Error('type de PNG non pris en charge'); if (attendu && (w !== attendu.w || h !== attendu.h)) throw new Error(`${w} × ${h} au lieu de ${attendu.w} × ${attendu.h}`); }
    if (nom === 'IDAT') morceaux.push(d); fin = nom === 'IEND';
  }
  if (i !== b.length) throw new Error('données en trop après l’image');
  const ligne = w * c, taille = h * (ligne + 1); let l; try { l = inflateSync(Buffer.concat(morceaux), { maxOutputLength: taille }); } catch { throw new Error('données abîmées'); } if (l.length !== taille) throw new Error('image incomplète');
  const pixels = new Uint8Array(h * ligne);
  for (let y = 0; y < h; y++) {
    const s = y * (ligne + 1), o = y * ligne, f = l[s]; if (f > 4) throw new Error('données abîmées'); if (!f) { pixels.set(l.subarray(s + 1, s + 1 + ligne), o); continue; }
    for (let x = 0; x < ligne; x++) {
      const a = x < c ? 0 : pixels[o + x - c], u = y ? pixels[o + x - ligne] : 0; let p = f === 1 ? a : f === 2 ? u : (a + u) >> 1;
      if (f === 4) { const d = x < c || !y ? 0 : pixels[o + x - ligne - c], pa = Math.abs(u - d), pu = Math.abs(a - d), pd = Math.abs(a + u - 2 * d); p = pa <= pu && pa <= pd ? a : pu <= pd ? u : d; }
      pixels[o + x] = l[s + 1 + x] + p;
    }
  }
  return { w, h, canaux: c, pixels };
}
/** Écart moyen entre deux images, en niveaux de couleur (0 à 255), transparence ignorée. */
function ecart(a, b) { let t = 0; const n = a.w * a.h; for (let i = 0, p = 0, q = 0; i < n; i++, p += a.canaux, q += b.canaux) t += Math.abs(a.pixels[p] - b.pixels[q]) + Math.abs(a.pixels[p + 1] - b.pixels[q + 1]) + Math.abs(a.pixels[p + 2] - b.pixels[q + 2]); return t / (n * 3); }

const liste = (l) => l.slice(0, 10).join(', ') + (l.length > 10 ? `… (${l.length} en tout)` : '');
/** reglages : ceux de `plan`. Renvoie { fautes, images, duree } ; fautes est vide si tout va bien. */
export function verifieSequence(dossier, reglages) {
  const p = plan(reglages), fautes = []; let noms;
  try { const s = lstatSync(dossier); if (s.isSymbolicLink()) throw new Error('Dossier refusé : lien symbolique'); if (!s.isDirectory()) throw new Error('Dossier attendu'); noms = new Set(readdirSync(dossier)); } catch (e) { return { fautes: [e.code === 'ENOENT' ? 'Dossier introuvable' : e.message], images: 0, duree: 0 }; }
  const attendus = Array.from({ length: p.images }, (_, i) => nomImage(i)), manque = attendus.filter((n) => !noms.has(n)), connus = new Set(attendus), trop = [...noms].filter((n) => !connus.has(n)).sort();
  const images = [...noms].filter((n) => /^image-\d{6,}\.png$/.test(n)).length, duree = images / p.ips;
  if (manque.length) fautes.push(`Image manquante : ${liste(manque)}`); if (trop.length) fautes.push(`Fichier hors séquence : ${liste(trop)}`); if (images !== p.images) fautes.push(`Durée de ${secondes(duree)} au lieu de ${secondes(p.duree)} (${images} images au lieu de ${p.images})`);
  let premiere, avant, geste = 0; const coutures = []; // l'ampleur du geste se mesure sur la première répétition
  for (let i = 0; i < p.images; i++) {
    if (!noms.has(attendus[i])) { avant = undefined; continue; } let image; try { image = lisPng(lisFichier(join(dossier, attendus[i])), p); } catch (e) { fautes.push(`${attendus[i]} : ${e.message}`); avant = undefined; continue; }
    if (!i) premiere = image; if (premiere && i < p.parCycle) geste = Math.max(geste, ecart(premiere, image)); if (i && i % p.parCycle === 0 && avant) coutures.push([i - 1, i, ecart(avant, image)]); avant = image;
  }
  if (premiere && avant) coutures.push([p.images - 1, 0, ecart(avant, premiere)]);
  for (const [a, b, e] of coutures) if (e > Math.max(BRUIT, COUTURE * geste)) fautes.push(`Boucle cassée entre ${nomImage(a)} et ${nomImage(b)} : écart de ${e.toFixed(2)} pour un geste de ${geste.toFixed(2)}`);
  return { fautes, images, duree };
}
/** Même réponse pour un film déjà assemblé. La boucle ne se contrôle que sur les images. */
export function verifieFilm(chemin, reglages) { const p = plan(reglages); let fautes; try { fautes = verifieMp4(lisFichier(chemin), p); } catch (e) { fautes = [e.code === 'ENOENT' ? 'Fichier introuvable' : e.message]; } return { fautes, images: p.images, duree: p.duree }; }
