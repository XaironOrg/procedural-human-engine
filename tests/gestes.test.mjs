// Tout exercice du catalogue a un geste, et ce geste se vérifie ou le dit (XAI-80).
import test, { after } from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { join } from 'node:path'; import { pathToFileURL } from 'node:url'; import { copieAtelier } from './atelier.mjs';
import { CARTE, gesteDe } from '../moteur/muscles.js';
import { MESUREES } from '../moteur/biomeca.js';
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
  176: 'charnière mêlée d’inclinaison et de rotation, bras tenu en l’air', 476: 'charnière mêlée d’inclinaison et de rotation, bras tenu en l’air',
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
  for (const [id, g] of [[394, 'cardio-jambes'], [568, 'cardio-jambes'], [275, 'cardio-bras'], [230, 'cardio-nage'], [340, 'cardio-rameur'], [57, 'saut'], [618, 'maintien'], [426, 'flexion-cheville'], [580, 'mobilite-dos'], [523, 'retraction-omoplates'], [68, 'poussee-horizontale'], [504, 'tirage-vertical'], [401, 'squat'], [176, 'non-mesure'], [297, 'cardio-jumping-jack'], [365, 'cardio-ski'], [417, 'moulinet-bras'], [656, 'pike']]) assert.equal(de(id), g, `${id}`);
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

/* ---------- Relecture de la PR 7 : fiches justes refusées, fiches fausses acceptées ---------- */
// Debout, immobile, sans matériel ni charge : chaque cas ne change que ce qu'il veut montrer.
const debout = (cle, catalogue, ch = {}) => creer({ catalogue, modele: 'curl-halteres', cle, changements: { materiel: [], 'charge.kg': 0, equilibre: false, 'jambes.mode': 'libre', 'jambes.hanche': 0, 'jambes.genou': 0, 'jambes.cheville': 0, 'jambes.ecart': 4, 'bassin.y': 1.1, 'bassin.angle': 0, 'dos.tete': 0, 'mains.elevation': 8, 'mains.plan': 0, 'mains.coude': 10, 'mains.prise': 90, ...ch } });
const valide = (cle, catalogue, ch) => { assert.equal(erreurs(debout(cle, catalogue, ch)), '', cle); assert.match(API.valider({ cle }), /^Validé/); };
const refuse = (cle, catalogue, ch) => assert.match(erreurs(debout(cle, catalogue, ch)), MOUVEMENT, cle);

test('maintien à une main ou sur une jambe : le nom n’exige pas des côtés qui bougent différemment', () => {
  valide('disques', 330, { 'droite.mainLibre': true });
  valide('une-jambe', 533, { 'droite.jambes.genou': 90 });
});
test('jumping jack : bras et jambes s’écartent, un squat copié est refusé', () => {
  valide('jack', 297, { 'jambes.ecart': [4, 25], 'mains.elevation': [10, 160], 'mains.plan': 90 });
  assert.match(erreurs(creer({ catalogue: 297, modele: 'squat-barre', cle: 'jack-squat' })), MOUVEMENT);
  refuse('jack-bras-seuls', 297, { 'mains.elevation': [10, 160], 'mains.plan': 90 });
});
test('moulinets et passages d’épaules : jugés sur tout le trajet', () => {
  valide('moulinets', 417, { 'mains.elevation': [10, 180, 10] });
  for (const id of [443, 423]) valide(`passage-${id}`, id, { 'mains.elevation': [40, 180, -40] });
  refuse('moulinets-immobiles', 417, {});
});
test('pike : la flexion des hanches compte', () => {
  valide('pike', 656, { 'jambes.hanche': [0, 90] });
});
test('ski-ergomètre : bras tirés vers le bas, un développé couché est refusé', () => {
  valide('ski', 365, { 'mains.elevation': [150, 10] });
  assert.match(erreurs(creer({ catalogue: 365, modele: 'developpe-couche-barre', cle: 'ski-couche' })), MOUVEMENT);
});
test('maintien : des hanches qui s’écartent ou une tête qui bouge se voient', () => {
  valide('tenu-droit', 618, { 'mains.elevation': 170 });
  refuse('tenu-ecart', 618, { 'mains.elevation': 170, 'jambes.ecart': [4, 35] });
  refuse('tenu-tete', 618, { 'mains.elevation': 170, 'dos.tete': [-30, 30] });
});
test('power pull à un bras : le nom n’a pas à le dire', () => {
  valide('power-pull', 657, { 'mains.elevation': [80, 10], 'mains.coude': [10, 110], 'droite.mainLibre': true, 'droite.mains.elevation': 8, 'droite.mains.coude': 10 });
});
test('saut : un leg extension, sans hanche ni cheville, est refusé', () => {
  assert.match(erreurs(creer({ catalogue: 57, modele: 'leg-extension', cle: 'saut-genoux' })), MOUVEMENT);
});
test('mouvement non vérifié : le nombre d’entrées est figé, un nouveau nom rangé là se voit', () => {
  const n = {};
  for (const e of CATALOGUE) { const k = geste(e), g = CARTE.gestes[k]; if (!g.maintien && !g.trajet && (k === 'gainage' || !g.actions.some((a) => MESUREES.has(a)))) n[k] = (n[k] || 0) + 1; }
  assert.deepEqual(n, { etirement: 14, 'rotation-buste': 15, gainage: 17, 'non-mesure': 14, haussement: 9, 'abduction-hanche': 8, poignets: 6, 'inclinaison-buste': 5, 'rotation-epaule': 5, 'adduction-hanche': 2 }); // 95 entrées
});

/* ---------- Contrôle du geste : fiches fausses acceptées, fiches justes refusées (XAI-81) ---------- */
const copie = (cle, catalogue, modele, changements) => creer({ catalogue, modele, cle, changements });
const refuseCopie = (cle, catalogue, modele, ch) => assert.match(erreurs(copie(cle, catalogue, modele, ch)), MOUVEMENT, cle);
const NOM = /ERREUR Le nom est respecté/;

test('maintien à une main : tenir des deux mains est refusé', () => {
  assert.match(erreurs(debout('disques-deux', 330)), NOM);
  valide('disques-une', 330, { 'droite.mainLibre': true });
});
test('maintien sur une jambe : rester sur les deux est refusé', () => {
  assert.match(erreurs(debout('deux-jambes', 533)), NOM);
  assert.match(erreurs(debout('deux-jambes-une-main', 533, { 'droite.mainLibre': true })), NOM);
  valide('jambe-pliee', 533, { 'droite.jambes.genou': 90 });
  valide('jambe-devant', 533, { 'droite.jambes.hanche': 35 });
});
test('pike : squat, genoux à la poitrine et crunch sont refusés, jambes à peine fléchies acceptées', () => {
  refuseCopie('pike-squat', 656, 'squat-barre');
  refuse('pike-squat-debout', 656, { 'jambes.hanche': [0, 90], 'jambes.genou': [0, 90] });
  refuse('pike-genoux', 656, { 'jambes.hanche': [0, 100], 'jambes.genou': [0, 110] });
  refuse('pike-crunch', 656, { 'dos.flexion': [0, 40] });
  valide('pike-souple', 656, { 'jambes.hanche': [0, 90], 'jambes.genou': 15 });
});
test('jumping jack : un développé ou un squat bras devant sont refusés', () => {
  refuse('jack-developpe', 297, { 'jambes.ecart': [4, 25], 'mains.elevation': [40, 170], 'mains.coude': [120, 10], 'mains.plan': 90 });
  refuse('jack-squat-devant', 297, { 'jambes.ecart': [4, 25], 'jambes.hanche': [80, 0], 'jambes.genou': [90, 0], 'mains.elevation': [10, 100] });
  refuse('jack-bras-devant', 297, { 'jambes.ecart': [4, 25], 'mains.elevation': [10, 160] });
  valide('jack-souple', 297, { 'jambes.ecart': [4, 25], 'jambes.genou': [25, 5], 'mains.elevation': [10, 160], 'mains.plan': 90, 'mains.coude': 25 });
});
test('moulinets et passages d’épaules : un développé épaules copié est refusé', () => {
  for (const id of [417, 443, 423]) refuseCopie(`developpe-${id}`, id, 'developpe-epaules-barre');
  valide('grands-moulinets', 417, { 'mains.elevation': [10, 180, 10], 'mains.coude': 20 });
});
test('moulinets en petits cercles, bras à l’horizontale : acceptés ; immobiles ou passages réduits, refusés', () => {
  const petits = { 'mains.elevation': [82, 98, 82], 'mains.plan': [80, 90, 100] };
  valide('petits-cercles', 417, petits);
  refuse('horizontale-immobile', 417, { 'mains.elevation': 90, 'mains.plan': 90 });
  refuse('petits-bras-bas', 417, { 'mains.elevation': [10, 26, 10], 'mains.plan': 90 });
  refuse('petits-passages', 443, petits);
});
test('ski-ergomètre : un rowing et une élévation frontale inversée sont refusés', () => {
  refuseCopie('ski-rowing', 365, 'rowing-barre');
  refuse('ski-frontale', 365, { 'mains.elevation': [90, 10] });
  valide('ski-hanches', 365, { 'mains.elevation': [130, 10], 'mains.coude': [20, 40] });
});
test('saut : un squat est refusé, pointes de pieds ou pieds qui quittent le sol sont acceptés', () => {
  refuseCopie('saut-squat', 57, 'squat-barre');
  valide('saut-pointes', 57, { 'jambes.hanche': [60, 0], 'jambes.genou': [80, 0], 'jambes.cheville': [-15, 35] });
  valide('saut-box', 57, { 'jambes.hanche': [60, 0], 'jambes.genou': [80, 10], 'bassin.y': [0.9, 1.4] });
});
test('maintien : un balancement des jambes de 5° n’est pas un mouvement, 20 cm de corps si', () => {
  for (const id of [256, 619]) valide(`balance-${id}`, id, { 'jambes.hanche': [0, 5, 0] });
  refuse('monte', 618, { 'mains.elevation': 170, 'bassin.y': [1.1, 1.3] });
});

/* ---------- Relecture de la PR 8 : branches sans test, tolérance en hauteur, réglages près des seuils ---------- */
test('ski-ergomètre : des bras qui ne finissent pas en bas sont refusés', () => {
  refuse('ski-reste-haut', 365, { 'mains.elevation': [170, 90] });
});
test('saut : la seule pointe de pied suffit, sans que les pieds montent', () => {
  valide('saut-pointe-seule', 57, { 'jambes.hanche': [30, 0], 'jambes.genou': [40, 0], 'jambes.cheville': [0, 35] });
});
test('maintien : un corps qui monte de 11 cm est refusé, la tolérance ne vaut qu’à l’horizontale', () => {
  for (const id of [618, 619]) refuse(`monte-11-${id}`, id, { 'mains.elevation': 170, 'bassin.y': [1.1, 1.21] });
});
test('réglages justes près des seuils : pike genou à 28°, jumping jack coude à 40°', () => {
  valide('pike-28', 656, { 'jambes.hanche': [0, 90], 'jambes.genou': 28 });
  valide('jack-40', 297, { 'jambes.ecart': [4, 25], 'mains.elevation': [10, 160], 'mains.plan': 90, 'mains.coude': 40 });
});

/* ---------- Seuil de 12 cm à plat sur les maintiens (XAI-82) ---------- */
// Le bassin glisse avec tout le corps : aucun angle ne change et rien ne monte. Seul le seuil à plat peut donc refuser ces fiches,
// aucun autre contrôle ne les attrape : le message, comparé en entier, et l’absence d’autre erreur le prouvent.
test('maintien : un pied qui glisse de 20 cm à plat est refusé par le seul seuil horizontal', () => {
  for (const id of [618, 619]) for (const [sens, z] of [['aller', [0, 0.2]], ['aller-retour', [0, 0.2, 0]]]) {
    const l = erreurs(debout(`glisse-${sens}-${id}`, id, { 'mains.elevation': 170, 'bassin.z': z }));
    assert.match(l, MOUVEMENT, `${id} ${sens}`); assert.match(l, /jusqu’à 0° et un pied déplacé de 20,0 cm à plat, 0,0 cm en hauteur/); assert.equal(l.split('\n').length, 1, l);
  }
});
test('maintien : le seuil à plat est entre 11 et 13 cm, un balancement de 5° reste accepté', () => {
  for (const id of [618, 619]) {
    valide(`glisse-11-${id}`, id, { 'mains.elevation': 170, 'bassin.z': [0, 0.11] });
    refuse(`glisse-13-${id}`, id, { 'mains.elevation': 170, 'bassin.z': [0, 0.13] });
    valide(`balance-5-${id}`, id, { 'mains.elevation': 170, 'jambes.hanche': [0, 5, 0] });
  }
});
