// Tout exercice du catalogue a un geste, et ce geste se vérifie ou le dit (XAI-80).
import test, { after } from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { join } from 'node:path'; import { pathToFileURL } from 'node:url'; import { copieAtelier } from './atelier.mjs';
import { CARTE, gesteDe } from '../moteur/muscles.js';
const A = copieAtelier(); after(() => A.fin());
const API = await import(pathToFileURL(join(A.d, 'ia/api.mjs')));
const { verifie } = await import(pathToFileURL(join(A.d, 'outils/node.mjs')));
const { litCatalogue } = await import(pathToFileURL(join(A.d, 'studio/atelier.js')));
const CATALOGUE = litCatalogue(readFileSync(join(A.d, 'catalogue/exercices.csv'), 'utf8'));
const geste = (e) => gesteDe(e.nom_fr, e.nom_en), de = (id) => geste(CATALOGUE.find((e) => e.id === id));

/** Exercices dont le mouvement ne se mesure pas aujourd'hui, chacun avec sa raison. */
const NON_MESURES = {
  299: 'relevé turc : enchaînement d’appuis, pas un seul geste', 474: 'relevé turc : enchaînement d’appuis, pas un seul geste', 577: 'relevé turc : enchaînement d’appuis, pas un seul geste',
  320: 'le cou n’est pas mesuré', 520: 'le cou n’est pas mesuré',
  413: 'les rotations de hanche ne sont pas mesurées', 485: 'les rotations de hanche ne sont pas mesurées',
  450: 'la rotation de l’avant-bras n’est pas mesurée', 458: 'la charge tourne autour de la tête, sans angle mesuré', 489: 'la charge tourne autour de la tête, sans angle mesuré',
  534: 'le pied libre se déplace dans des directions libres', 574: 'la rotation de cheville n’est pas mesurée',
};
const CARDIO = [207, 209, 212, 224, 229, 230, 251, 252, 253, 254, 273, 275, 288, 289, 293, 294, 296, 297, 305, 340, 341, 342, 343, 344, 349, 365, 381, 384, 386, 387, 388, 390, 394, 397, 400, 579, 610];

test('catalogue : aucun exercice sans geste', () => {
  assert.deepEqual(CATALOGUE.filter((e) => !geste(e)).map((e) => `${e.id} ${e.nom_fr}`), []);
});
test('catalogue : les mouvements non mesurés sont une liste d’exceptions, chacune avec sa raison', () => {
  assert.deepEqual(CATALOGUE.filter((e) => geste(e) === 'non-mesure').map((e) => e.id).sort((a, b) => a - b), Object.keys(NON_MESURES).map(Number));
});
test('cardio : natation, course, rameur, vélo, escaliers, cordes et machines ont un geste cardio ou un saut', () => {
  for (const id of CARDIO) assert.match(de(id), /^(cardio-|saut$)/, `${id}`);
});
test('familles : quelques repères', () => {
  for (const [id, g] of [[394, 'cardio-jambes'], [568, 'cardio-jambes'], [275, 'cardio-bras'], [230, 'cardio-nage'], [340, 'cardio-rameur'], [57, 'saut'], [618, 'maintien'], [426, 'flexion-cheville'], [580, 'mobilite-dos'], [523, 'retraction-omoplates'], [68, 'poussee-horizontale'], [504, 'tirage-vertical'], [401, 'squat'], [176, 'charniere-hanche']]) assert.equal(de(id), g, `${id}`);
});

const creer = (o) => API.creer(o).split('\n'), erreurs = (l) => l.filter((x) => x.startsWith('ERREUR')).join('\n');
const MOUVEMENT = /ERREUR Le mouvement est bien celui du geste/;

test('un modèle de musculation copié sur un effort cardio est refusé', () => {
  for (const [catalogue, modele] of [[394, 'leg-extension'], [209, 'squat-barre'], [275, 'developpe-couche-barre'], [340, 'machine-seated-cable-row'], [340, 'squat-barre']]) assert.match(erreurs(creer({ catalogue, modele, cle: `copie-${catalogue}` })), MOUVEMENT, `${catalogue}`);
});
// Jambes libres, sans matériel ni charge : seul le mouvement est jugé.
const foulee = (cle, ch = {}, catalogue = 394) => creer({ catalogue, modele: 'curl-halteres', cle, changements: { materiel: [], 'charge.kg': 0, 'jambes.mode': 'libre', 'jambes.hanche': [10, 70], 'jambes.genou': [20, 100], 'jambes.cheville': 0, 'jambes.ecart': 4, 'bassin.y': 1.1, 'droite.inverse': true, equilibre: false, 'mains.coude': 20, 'mains.elevation': 8, ...ch } });
test('jambes en alternance : la fiche se valide, le nom n’a pas à l’annoncer', () => {
  assert.equal(erreurs(foulee('foulee')), ''); assert.match(API.valider({ cle: 'foulee' }), /^Validé/);
});
test('alternance fictive : deux côtés qui plient ensemble avec un décalage, refusé', () => {
  assert.match(erreurs(foulee('synchrone', { 'droite.inverse': false, 'jambes.hanche': [10, 50], 'droite.jambes.hanche': [40, 80], 'jambes.genou': [20, 60], 'droite.jambes.genou': [50, 90] })), MOUVEMENT);
});
test('alternance : une hanche figée de travers reste une asymétrie à annoncer', () => {
  assert.match(erreurs(foulee('hanches-fixes', { 'jambes.genou': [20, 60], 'jambes.hanche': 10, 'droite.jambes.hanche': 45 })), /Le nom est respecté/);
});
test('alternance trop petite : le défaut diminue en s’en approchant, ajuster peut avancer', () => {
  const defaut = (cle, h) => { foulee(cle, { 'jambes.hanche': [10, h], 'jambes.genou': [20, 35] }); return verifie(JSON.parse(readFileSync(join(A.d, `brouillons/${cle}.json`), 'utf8'))).controles.find((c) => c.titre === 'Le mouvement est bien celui du geste').ecart; };
  assert.ok(defaut('loin', 25) > defaut('pres', 30));
});
test('alternance vue sur le bras entier : un bras devant pendant que l’autre est derrière', () => {
  const l = erreurs(creer({ catalogue: 275, modele: 'curl-halteres', cle: 'bras', changements: { materiel: [], 'charge.kg': 0, 'droite.inverse': true, 'mains.elevation': [-45, 72], 'mains.plan': 0, 'mains.coude': 20 } }));
  assert.doesNotMatch(l, MOUVEMENT); assert.doesNotMatch(l, /Le nom est respecté/);
});
test('course alternée des hanches seules, genoux fixes : acceptée', () => {
  const l = erreurs(foulee('hanches', { 'jambes.hanche': [-15, 45], 'jambes.genou': 8 })); assert.doesNotMatch(l, MOUVEMENT); assert.doesNotMatch(l, /Le nom est respecté/);
});
test('rameur : un coude à peine plié n’est pas un tirage', () => {
  assert.match(erreurs(foulee('rame-sans-bras', { 'droite.inverse': false, 'jambes.hanche': [70, 10], 'jambes.genou': [100, 20], 'mains.coude': [10, 25] }, 340)), MOUVEMENT);
});
test('maintien : tenir passe, bouger est refusé', () => {
  assert.doesNotMatch(erreurs(creer({ catalogue: 618, modele: 'developpe-epaules-barre', cle: 'tenu', changements: { 'charge.y': 2.1, 'charge.z': 0, 'mains.coudes': { x: 0.6, y: -1, z: 0.2 }, 'mains.poignet': -4, 'bassin.angle': -2, 'dos.flexion': -3 } })), MOUVEMENT);
  assert.match(erreurs(creer({ catalogue: 618, modele: 'developpe-epaules-barre', cle: 'bouge' })), MOUVEMENT);
  assert.match(erreurs(foulee('aller-retour', { 'droite.inverse': false, 'jambes.hanche': [10, 70, 10], 'jambes.genou': [20, 100, 20], 'mains.coude': 20, 'mains.elevation': 8, 'mains.plan': 30, 'mains.prise': 90 }, 618)), MOUVEMENT);
  assert.match(erreurs(creer({ catalogue: 618, modele: 'developpe-epaules-barre', cle: 'omoplates', changements: { 'charge.y': 2.1, 'charge.z': 0, 'mains.coudes': { x: 0.6, y: -1, z: 0.2 }, 'mains.poignet': -4, 'bassin.angle': -2, 'dos.flexion': -3, 'dos.omoplates': [0, 20, 0] } })), MOUVEMENT);
});
test('geste sans mesure possible : jamais un silence', () => {
  const l = creer({ catalogue: 485, modele: 'curl-halteres', cle: 'cercles' });
  assert.match(l.join('\n'), /attention Mouvement non vérifié/); assert.match(l.join('\n'), /mouvement non vérifié\)/);
  for (const [k, g] of Object.entries(CARTE.gestes)) if (!g.actions.length && !g.maintien) assert.ok(g.raison, `${k} : raison absente`);
});
