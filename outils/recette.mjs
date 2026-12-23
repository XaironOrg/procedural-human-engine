// node outils/recette.mjs [--ecrire] [fiche…] : compare les croquis de contrôle à leurs références, ou refait les références.
// Une référence est une image de ce moteur, prise à un moment donné : elle dit que rien n'a changé, pas que le geste est juste.
import { constants, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'; import { join } from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
import { croquis } from '../ia/croquis.mjs'; import { Materiel } from '../moteur/materiel.js'; import { compare, lisPng, rapport } from './compare-images.mjs'; import { fiches, mouvement } from './node.mjs';

export const REFERENCES = fileURLToPath(new URL('../tests/temoins/croquis/', import.meta.url));
/** Une fiche par famille : debout, un bras, alterné, fente, couché, au sol, suspendu, assis avec câble, machine, cardio. */
export const ECHANTILLON = ['squat-barre', 'curl-barre', 'dumbbell-standing-single-arm-curl', 'alternating-hammer-curl', 'barbell-split-squat', 'developpe-couche-barre', 'hip-thrust-barre', 'pompe', 'traction', 'tirage-poitrine', 'machine-leg-press', 'jumping-jack'];

const fichier = (cle) => join(REFERENCES, `${cle}.png`), image = (f) => { mouvement.charge(f); return croquis(mouvement, new Materiel(f), f).png; };
/** Croquis d'une fiche, en pixels. */
export const dessine = (f) => lisPng(image(f));
/** Compare une fiche à sa référence ; n'écrit jamais rien. */
export function verifieCroquis(cle) {
  const refuse = (raison) => ({ ok: false, texte: `NON ${cle} : ${raison}. Pour la refaire : npm run recette -- --ecrire ${cle}, puis regarder l'image.` });
  let octets, reference; try { octets = readFileSync(fichier(cle)); } catch (e) { if (e.code !== 'ENOENT') throw e; return refuse(`référence absente (tests/temoins/croquis/${cle}.png)`); }
  try { reference = lisPng(octets); } catch (e) { return refuse(`référence tests/temoins/croquis/${cle}.png refusée, ${e.message}`); }
  const r = compare(reference, dessine(fiches[cle])); return { ok: r.ok, texte: rapport(cle, r) };
}

class Refus extends Error {}
/** Écrit une référence sans jamais suivre un lien symbolique : rien ne doit s'écrire hors du dossier des références. */
function ecrisReference(cle, octets) {
  const nature = (chemin) => lstatSync(fileURLToPath(new URL(`../${chemin}`, import.meta.url)), { throwIfNoEntry: false }), nom = `tests/temoins/croquis/${cle}.png`;
  for (const chemin of ['tests', 'tests/temoins', 'tests/temoins/croquis', nom]) if (nature(chemin)?.isSymbolicLink()) throw new Refus(`${chemin} est un lien symbolique`);
  if (nature(nom)?.isFile() === false) throw new Refus(`${nom} n'est pas un fichier ordinaire`);
  mkdirSync(REFERENCES, { recursive: true }); const { O_WRONLY, O_CREAT, O_TRUNC, O_NOFOLLOW } = constants; writeFileSync(fichier(cle), octets, { flag: O_WRONLY | O_CREAT | O_TRUNC | O_NOFOLLOW });
}

function commande(args) {
  const ecrire = args.includes('--ecrire'), noms = args.filter((a) => a !== '--ecrire'), inconnus = noms.filter((n) => !ECHANTILLON.includes(n));
  if (inconnus.length) { console.error(`Inconnu : ${inconnus.join(', ')}. Usage : node outils/recette.mjs [--ecrire] [fiche…]. Fiches suivies : ${ECHANTILLON.join(', ')}.`); return 2; }
  const cles = noms.length ? noms : ECHANTILLON;
  if (ecrire) {
    let refus = 0; for (const cle of cles) try { ecrisReference(cle, image(fiches[cle])); console.log(`Référence écrite, à regarder avant de l'enregistrer : tests/temoins/croquis/${cle}.png`); } catch (e) { if (!(e instanceof Refus)) throw e; refus++; console.error(`NON ${cle} : écriture refusée, ${e.message}.`); }
    return refus ? 1 : 0;
  }
  let faux = 0; for (const cle of cles) { const r = verifieCroquis(cle); if (!r.ok) faux++; console.log(r.texte); }
  console.log(`${cles.length - faux} sur ${cles.length} conformes. Ce contrôle ne remplace pas la revue humaine : il compare le moteur à lui-même, sans juger le geste.`); return faux ? 1 : 0;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = commande(process.argv.slice(2));
