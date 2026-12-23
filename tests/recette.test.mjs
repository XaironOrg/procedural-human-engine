// Recette visuelle : les croquis de contrôle sont comparés, pixel par pixel, aux références de tests/temoins/croquis/.
// Elle attrape un changement d'image ; elle ne dit pas que le geste est juste et ne remplace pas la revue humaine.
import test, { after } from 'node:test'; import assert from 'node:assert/strict'; import { spawnSync } from 'node:child_process'; import { existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs'; import { join } from 'node:path';
import { png } from '../ia/croquis.mjs'; import { fiches } from '../outils/node.mjs'; import { copieAtelier } from './atelier.mjs';
import { compare, lisPng, rapport, SEUIL, TOLERANCE } from '../outils/compare-images.mjs'; import { dessine, ECHANTILLON, REFERENCES, verifieCroquis } from '../outils/recette.mjs';

const FOND = 233, COTE = 80;
/** Deux vignettes de 80 px ; dans chacune, une figure grise de 40 × 50 px (2 000 px). */
function planche() { const w = COTE * 2, i = { w, h: COTE, rgb: new Uint8Array(w * COTE * 3).fill(FOND) }; for (const n of [0, 1]) peint(i, n * COTE + 20, 15, 40, 50, [120, 120, 120]); return i; }
function peint(i, x0, y0, l, h, c) { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + l; x++) i.rgb.set(c, (y * i.w + x) * 3); return i; }

test('images identiques : vert, aucun écart', () => {
  const r = compare(planche(), planche()); assert.equal(r.ok, true); assert.deepEqual(r.vignettes.map((v) => [v.pixels, v.figure]), [[0, 2000], [0, 2000]]);
});
test('écart injecté : rouge, avec la vignette, la zone et les mesures', () => {
  const r = compare(planche(), peint(planche(), COTE + 60, 30, 10, 6, [10, 120, 120])), [a, b] = r.vignettes; assert.equal(r.ok, false); assert.equal(a.ok, true); assert.equal(b.ok, false);
  assert.deepEqual({ pixels: b.pixels, silhouette: b.silhouette, couleur: b.couleur, figure: b.figure, max: b.max, zone: b.zone }, { pixels: 60, silhouette: 60, couleur: 0, figure: 2060, max: 223, zone: { x: 60, y: 30, l: 10, h: 6 } });
  const t = rapport('essai', r); assert.match(t, /^NON essai/); assert.match(t, /vignette 2\/2/); assert.match(t, /60 px/); assert.match(t, /2,91 %/); assert.match(t, /seuil 0,50 %/); assert.match(t, /silhouette 60/); assert.match(t, /x 60 à 69, y 30 à 35/); assert.doesNotMatch(t, /vignette 1\/2/);
});
test('figure effacée : la partie manquante compte aussi', () => { const r = compare(planche(), peint(planche(), 20, 15, 40, 50, [FOND, FOND, FOND])); assert.equal(r.ok, false); assert.equal(r.vignettes[0].part, 1); });
test('le seuil est dépassé strictement, vignette par vignette', () => {
  const limite = 2000 * SEUIL, ecart = (n) => compare(planche(), peint(planche(), 20, 15, n, 1, [0, 0, 0]));
  assert.equal(ecart(limite).ok, true); assert.equal(ecart(limite).vignettes[0].pixels, limite); assert.match(rapport('essai', ecart(limite)), /^OK .*sous le seuil/); assert.equal(ecart(limite + 1).ok, false);
});
test('la tolérance ignore un écart de couleur invisible, pas au-delà', () => {
  const teinte = (d) => compare(planche(), peint(planche(), 20, 15, 40, 50, [120, 120 + d, 120])); assert.equal(teinte(TOLERANCE).vignettes[0].pixels, 0); const v = teinte(TOLERANCE + 1).vignettes[0]; assert.equal(v.couleur, 2000); assert.equal(v.silhouette, 0); assert.equal(v.ok, false);
});
test('dimensions différentes : refus clair', () => { const r = compare(planche(), { w: 80, h: 80, rgb: new Uint8Array(80 * 80 * 3) }); assert.equal(r.ok, false); assert.match(rapport('essai', r), /dimensions différentes : référence 160 × 80, obtenu 80 × 80/); });
test('PNG : aller-retour exact, fichier abîmé refusé', () => {
  const i = peint(planche(), 3, 4, 5, 6, [1, 2, 3]), b = png(i.rgb, i.w, i.h), lu = lisPng(b); assert.deepEqual([lu.w, lu.h], [i.w, i.h]); assert.ok(Buffer.from(lu.rgb).equals(Buffer.from(i.rgb)));
  const palette = Buffer.from(b); palette[25] = 3; for (const mauvais of [Buffer.from('bonjour'), Buffer.alloc(0), b.subarray(0, b.length - 40), palette]) assert.throws(() => lisPng(mauvais), /PNG illisible/);
});

test('échantillon : fiches existantes, une référence chacune, rien en trop', () => { for (const cle of ECHANTILLON) assert.ok(fiches[cle], cle); assert.deepEqual(readdirSync(REFERENCES).sort(), ECHANTILLON.map((c) => `${c}.png`).sort()); });
for (const cle of ECHANTILLON) test(`croquis ${cle} : conforme à sa référence`, () => { const r = verifieCroquis(cle); assert.ok(r.ok, r.texte); });
test('geste déplacé de quelques degrés : rouge, la silhouette change', () => {
  const f = structuredClone(fiches['curl-barre']); f.charge.angle[1] -= 5; const r = compare(lisPng(readFileSync(join(REFERENCES, 'curl-barre.png'))), dessine(f)); assert.equal(r.ok, false); assert.ok(r.vignettes.at(-1).silhouette > 0);
});
test('muscle décoloré : rouge, la silhouette ne change pas', () => {
  const f = structuredClone(fiches['curl-barre']); f.muscles = { principaux: [], secondaires: [] }; const r = compare(lisPng(readFileSync(join(REFERENCES, 'curl-barre.png'))), dessine(f)); assert.equal(r.ok, false); assert.ok(r.vignettes.every((v) => v.silhouette === 0)); assert.ok(r.vignettes.some((v) => v.couleur > 0));
});

const A = copieAtelier(); after(() => A.fin());
const cli = (...a) => { const r = spawnSync(process.execPath, ['outils/recette.mjs', ...a], { cwd: A.d, encoding: 'utf8', timeout: 60000 }); return { code: r.status, t: r.stdout + r.stderr }; };
test('commande : référence absente refusée sans rien écrire, puis écrite sur demande, puis écart signalé', () => {
  const ref = join(A.d, 'tests/temoins/croquis/curl-barre.png'); let r = cli('curl-barre');
  assert.equal(r.code, 1); assert.match(r.t, /NON curl-barre : référence absente/); assert.match(r.t, /--ecrire curl-barre/); assert.equal(existsSync(ref), false);
  r = cli('--ecrire', 'curl-barre'); assert.equal(r.code, 0, r.t); assert.deepEqual(readdirSync(join(A.d, 'tests/temoins/croquis')), ['curl-barre.png']); assert.match(r.t, /à regarder/);
  r = cli('curl-barre'); assert.equal(r.code, 0, r.t); assert.match(r.t, /OK {2}curl-barre/); assert.match(r.t, /ne remplace pas la revue humaine/);
  const i = lisPng(readFileSync(ref)); writeFileSync(ref, png(peint(i, 100, 100, 30, 30, [0, 0, 255]).rgb, i.w, i.h)); r = cli('curl-barre'); assert.equal(r.code, 1); assert.match(r.t, /NON curl-barre[\s\S]*vignette 1\/3/);
  writeFileSync(ref, 'abîmé'); r = cli('curl-barre'); assert.equal(r.code, 1); assert.match(r.t, /NON curl-barre : référence .*PNG illisible/);
});
test('commande : fiche hors échantillon ou option inconnue refusée', () => { for (const a of ['inconnu', '../../etc/passwd', '--ecrir']) { const r = cli(a); assert.equal(r.code, 2, r.t); assert.ok(r.t.includes(a), r.t); } });
/** Essai dans une copie jetable : la commande d'écriture doit refuser, sans trace d'erreur interne. */
function refuseEcriture(prepare, motif) {
  const B = copieAtelier(); try {
    const verifie = prepare(B.d), r = spawnSync(process.execPath, ['outils/recette.mjs', '--ecrire', 'pompe'], { cwd: B.d, encoding: 'utf8', timeout: 60000 }), t = r.stdout + r.stderr; verifie(); assert.equal(r.status, 1, t); assert.match(t, motif); assert.doesNotMatch(t, /Référence écrite|\n\s+at /);
  } finally { B.fin(); }
}
test('écriture : une référence qui est un lien symbolique est refusée, la cible externe reste vide', () => refuseEcriture((d) => {
  const cible = join(d, 'cible_externe'), refs = join(d, 'tests/temoins/croquis'); mkdirSync(refs, { recursive: true }); writeFileSync(cible, ''); symlinkSync(cible, join(refs, 'pompe.png')); return () => assert.equal(readFileSync(cible).length, 0);
}, /NON pompe : écriture refusée, tests\/temoins\/croquis\/pompe\.png est un lien symbolique/));
test('écriture : un dossier de références, ou un dossier parent, qui est un lien symbolique est refusé', () => { for (const lien of ['tests/temoins/croquis', 'tests/temoins', 'tests']) refuseEcriture((d) => {
  const cible = join(d, 'dossier_externe'); mkdirSync(cible); mkdirSync(join(d, lien, '..'), { recursive: true }); symlinkSync(cible, join(d, lien)); return () => assert.deepEqual(readdirSync(cible), []);
}, new RegExp(`écriture refusée, ${lien} est un lien symbolique`)); });
test('écriture : une référence qui n’est pas un fichier ordinaire est refusée', () => refuseEcriture((d) => { const p = join(d, 'tests/temoins/croquis/pompe.png'); mkdirSync(p, { recursive: true }); return () => assert.deepEqual(readdirSync(p), []); }, /n'est pas un fichier ordinaire/));
