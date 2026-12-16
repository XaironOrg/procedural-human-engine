// Tout exercice du catalogue a un geste, et ce geste se vérifie ou le dit (XAI-80).
import test, { after } from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { join } from 'node:path'; import { pathToFileURL } from 'node:url'; import { copieAtelier } from './atelier.mjs';
import { CARTE, gesteDe } from '../moteur/muscles.js';
const A = copieAtelier(); after(() => A.fin());
const API = await import(pathToFileURL(join(A.d, 'ia/api.mjs')));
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
  for (const [catalogue, modele] of [[394, 'leg-extension'], [209, 'squat-barre'], [275, 'developpe-couche-barre'], [340, 'machine-seated-cable-row']]) assert.match(erreurs(creer({ catalogue, modele, cle: `copie-${catalogue}` })), MOUVEMENT, `${catalogue}`);
});
test('jambes en alternance : le mouvement cardio est reconnu, le nom n’a pas à l’annoncer', () => {
  const l = erreurs(creer({ catalogue: 394, modele: 'curl-halteres', cle: 'foulee', changements: { 'jambes.mode': 'libre', 'jambes.hanche': [10, 70], 'jambes.genou': [20, 100], 'jambes.cheville': 0, 'jambes.ecart': 4, 'bassin.y': 1.1, 'droite.inverse': true, equilibre: false, 'mains.coude': 20, 'mains.elevation': 8 } }));
  assert.doesNotMatch(l, MOUVEMENT); assert.doesNotMatch(l, /Le nom est respecté/);
});
test('maintien : tenir passe, bouger est refusé', () => {
  assert.doesNotMatch(erreurs(creer({ catalogue: 618, modele: 'developpe-epaules-barre', cle: 'tenu', changements: { 'charge.y': 2.1, 'charge.z': 0, 'mains.coudes': { x: 0.6, y: -1, z: 0.2 }, 'mains.poignet': -4, 'bassin.angle': -2, 'dos.flexion': -3 } })), MOUVEMENT);
  assert.match(erreurs(creer({ catalogue: 618, modele: 'developpe-epaules-barre', cle: 'bouge' })), MOUVEMENT);
});
test('geste sans mesure possible : jamais un silence', () => {
  const l = creer({ catalogue: 485, cle: 'cercles' });
  assert.match(l.join('\n'), /attention Mouvement non vérifié/); assert.match(l.join('\n'), /mouvement non vérifié\)/);
  for (const [k, g] of Object.entries(CARTE.gestes)) if (!g.actions.length && !g.maintien) assert.ok(g.raison, `${k} : raison absente`);
});
