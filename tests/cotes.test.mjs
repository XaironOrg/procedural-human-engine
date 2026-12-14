// Exercices à un seul côté (XAI-50) : fente, alterné, un bras. Chaque côté est calculé pour de vrai, et le nom doit le dire.
import test from 'node:test'; import assert from 'node:assert/strict';
import { fiches, verifie, mouvement, corps } from '../outils/node.mjs'; import { copie, fautes, regleDe, sansEffet } from '../studio/atelier.js';
import { Materiel } from '../moteur/materiel.js'; import { angles, efforts, partPieds } from '../moteur/biomeca.js'; import { cote } from '../moteur/mouvement.js'; import { activation, GROUPES } from '../moteur/muscles.js';
const FENTE = 'barbell-split-squat', ALTERNE = 'alternating-hammer-curl', UN_BRAS = 'dumbbell-standing-single-arm-curl';
const erreurs = (b) => b.controles.filter((c) => c.niveau === 'erreur').map((c) => `${c.titre} : ${c.detail}`);
const nom = (b, ok) => b.controles.some((c) => c.titre === 'Le nom est respecté' && c.ok === ok);
const essai = (cle, nouveau, fn) => { const f = copie(fiches[cle]); if (nouveau) f.nom = nouveau; fn?.(f); return verifie(f); };
const instant = (f, p) => { mouvement.charge(f); const e = mouvement.pose(p), pc = {}; efforts(e, f, null, pc); return { e, A: angles(e, f), pc }; };

for (const cle of [FENTE, ALTERNE, UN_BRAS]) test(`${cle} : réglée par côté, sans erreur, nom vérifié`, () => {
  const f = fiches[cle]; assert.ok(f?.droite, 'bloc droite'); const b = verifie(f); assert.deepEqual(erreurs(b), []); assert.ok(nom(b, true), 'la règle du nom s’applique'); assert.ok(b.travail.total > 0);
});

test('fente : pieds décalés, les deux genoux plient, le pied avant porte les deux tiers', () => {
  const f = fiches[FENTE], { e, A, pc } = instant(f, 1), [w, z] = partPieds(e)['.L'], [w2] = partPieds(e)['.R'];
  assert.ok(e.cotes['.L'].cheville.z - e.cotes['.R'].cheville.z > 0.35); assert.ok(A['.L'].genou > 70 && A['.R'].genou > 70, JSON.stringify([A['.L'].genou, A['.R'].genou]));
  assert.ok(Math.abs(w - 2 / 3) < 0.02, `${w}`); assert.equal(w + w2, 1); assert.ok(z > e.com.z + 0.1, 'appui du pied avant devant le centre de gravité');
  assert.ok(pc['.L'].fessiers > 0.3 && !(pc['.R'].fessiers > 0.05), 'fessiers : jambe avant seulement'); assert.ok(pc['.R']['flechisseurs-hanche'] > 0.5 && !(pc['.L']['flechisseurs-hanche'] > 0.05), 'hanche arrière retenue');
});
test('alterné : le bras droit est à l’autre bout du geste, et chaque bras compte son travail', () => {
  const f = fiches[ALTERNE], a = instant(f, 0).A, b = instant(f, 1).A; assert.ok(Math.abs(a['.R'].coude - b['.L'].coude) < 1e-6 && Math.abs(b['.R'].coude - a['.L'].coude) < 1e-6);
  assert.ok(b['.L'].coude - a['.L'].coude > 90); const sans = essai(ALTERNE, null, (g) => delete g.droite); assert.ok(verifie(f).travail.charge > 0.8 * sans.travail.charge);
});
test('un bras : un seul haltère, toute la charge dans une main, bras droit au repos', () => {
  const f = fiches[UN_BRAS], n = (g) => new Materiel(g).solides.filter((s) => s.nom === 'un haltère').length, deux = copie(f); delete deux.droite; deux.charge.kg = 2 * f.charge.kg;
  assert.equal(n(f), n(deux) / 2); const un = instant(f, 0.5).pc, ref = instant(deux, 0.5).pc;
  assert.ok(un['.L'].biceps > 0.3 && !(un['.R'].biceps > 0.02), JSON.stringify([un['.L'].biceps, un['.R'].biceps])); assert.ok(Math.abs(un['.L'].biceps - ref['.L'].biceps) < 1e-6);
});
test('un bras : les muscles colorés suivent chaque côté', () => {
  const f = fiches[UN_BRAS], z = corps.d.zones.indexOf(GROUPES.biceps.zones[0]); let g = -1, d = -1; for (let i = 0; i < corps.d.n && (g < 0 || d < 0); i++) if (corps.d.zone[i] === z) { if (corps.d.P[i * 3] > 0) g = i; else d = i; }
  corps.colore(activation(f.muscles), activation(cote(f, '.R').muscles)); assert.equal(corps.M[g * 4], 1); assert.equal(corps.M[d * 4], 0); corps.colore(activation(f.muscles));
  const b = essai(UN_BRAS, null, (h) => delete h.droite.muscles); assert.ok(b.controles.some((c) => c.titre === 'Biceps en rouge sans raison (côté droit)'), 'le biceps droit ne travaille pas');
});

test('nom : « un bras », « unilatéral » ou « alterné » avec deux côtés pareils, refusé', () => {
  for (const [cle, n] of [['curl-halteres', 'Curl debout unilatéral à l’haltère'], ['curl-halteres', 'Curl à un bras'], ['curl-marteau', 'Curl marteau alterné aux haltères'], ['squat-barre', 'Fente statique à la barre']]) assert.ok(nom(essai(cle, n), false), n);
});
test('nom : « croisé », « chaque bras » ou « fente latérale » avec deux côtés pareils, refusé ; accepté quand les côtés diffèrent', () => {
  for (const [cle, n] of [['curl-halteres', 'Curl croisé aux haltères'], ['curl-halteres', 'Curl chaque bras aux haltères'], ['squat-barre', 'Fente latérale à la barre']]) assert.ok(nom(essai(cle, n), false), n);
  for (const [cle, n] of [[ALTERNE, 'Curl marteau croisé aux haltères'], [ALTERNE, 'Curl marteau chaque bras']]) assert.ok(!nom(essai(cle, n), false), n);
});
test('nom : des côtés différents sans le dire, refusé', () => { for (const [cle, n] of [[UN_BRAS, 'Curl debout à l’haltère'], [ALTERNE, 'Curl marteau aux haltères'], [FENTE, 'Squat à la barre']]) assert.ok(nom(essai(cle, n), false), n); });
test('nom : un alterné n’est pas un exercice à un bras, ni l’inverse', () => { assert.ok(nom(essai(ALTERNE, 'Curl marteau unilatéral'), false)); assert.ok(nom(essai(UN_BRAS, 'Curl alterné'), false)); });
test('équilibre : une charge lourde tenue loin sur le côté fait tomber', () => {
  const b = essai(UN_BRAS, null, (f) => { f.charge.kg = 60; Object.assign(f.mains, { elevation: 90, plan: 90, coude: 5 }); }); assert.ok(b.controles.some((c) => c.titre === 'Équilibre' && !c.ok));
});
test('fiche : le bloc droite est contrôlé comme le reste', () => {
  const f = copie(fiches[UN_BRAS]); assert.deepEqual(fautes(f), []);
  for (const [k, v, m] of [['coude', 400, /droite\.mains\.coude/], ['inconnu', 1, /inconnu/]]) { const g = copie(f); g.droite.mains[k] = v; assert.match(fautes(g).join(), m); }
  const g = copie(f); g.droite.mainLibre = 'oui'; assert.match(fautes(g).join(), /droite\.mainLibre/); g.droite = { tete: 1 }; assert.match(fautes(g).join(), /droite\.tete/);
  g.droite = { muscles: { principaux: ['biceps', 'nuage'] } }; assert.match(fautes(g).join(), /nuage/);
  assert.equal(regleDe(f, 'droite.mains.coude').c, 'mains.coude'); const h = copie(f); h.droite.mains.poignet = 5; assert.deepEqual(sansEffet(h, ['droite.mains.coude', 'droite.mains.poignet']), ['droite.mains.poignet']);
});
/** Répartition du poids entre les pieds à p = 0, 0,5 et 1, une fois le pied droit réglé par `fn`. */
const repartition = (cle, fn) => { const f = copie(fiches[cle]); f.droite = copie(f.droite || {}); f.droite.jambes = { ...f.droite.jambes }; fn(f.droite.jambes, f.jambes); mouvement.charge(f); return [0, 0.5, 1].map((p) => { const e = mouvement.pose(p), pc = {}; efforts(e, f, null, pc); return { w: partPieds(e)['.L'][0], quad: pc['.R'].quadriceps || 0, quadG: pc['.L'].quadriceps || 0 }; }); };
test('pieds : un réglage à part sans décaler les pieds garde le poids partagé', () => {
  for (const [nom, fn] of [['écart +2 cm', (d, g) => { d.ecart = g.ecart + 0.02; }], ['ouverture +1e-9', (d) => { d.ouverture = 10 + 1e-9; }], ['ouverture +1e-4', (d) => { d.ouverture = 10 + 1e-4; }], ['avance 1e-9', (d) => { d.avance = 1e-9; }], ['avance 1e-4', (d) => { d.avance = 1e-4; }]]) for (const x of repartition('squat-barre', fn)) {
    assert.ok(Math.abs(x.w - 0.5) < 0.01, `${nom} : pied gauche ${x.w}`); assert.ok(Math.abs(x.quad - x.quadG) < 0.1 && (x.quadG < 0.3 || x.quad > 0.6), `${nom} : quadriceps ${x.quadG} / ${x.quad}`);
  }
});
test('pieds : la répartition varie sans saut quand l’écart ou le recul du pied droit change', () => {
  const pas = (nom, n, fn) => { let avant = null; for (let k = 0; k <= n; k++) { const r = repartition(...fn(k)); if (avant) r.forEach((x, i) => { assert.ok(Math.abs(x.w - avant[i].w) < 0.03 && Math.abs(x.quad - avant[i].quad) < 0.05, `${nom} ${k} : ${JSON.stringify([avant[i], x])}`); }); avant = r; } return avant; };
  pas('écart', 100, (k) => ['squat-barre', (d, g) => { d.ecart = g.ecart + k * 2e-4; }]);
  const fin = pas('fente', 120, (k) => [FENTE, (d, g) => { d.avance = g.avance - k * 0.005; }]);
  assert.ok(Math.abs(fin[2].w - 2 / 3) < 0.02, `fente : pied avant ${fin[2].w}`);
});
test('pieds : plateau, pont, boudin ou appui sur la pointe des pieds avec une jambe à part, refusé clairement', () => {
  const refuse = (b) => b.controles.some((c) => c.titre === 'Côté droit réglé à part' && c.niveau === 'erreur');
  for (const [cle, bloc] of [['machine-leg-press', { jambes: { ouverture: 25 } }], ['hip-thrust-barre', { jambes: { avance: 0.7 } }], ['leg-extension', { jambes: { genou: [95, 60] } }], ['pompe', { jambes: { cheville: 10 } }], ['pompe', { mains: { largeur: 0.4 } }]]) { assert.ok(refuse(essai(cle, null, (f) => { f.droite = bloc; })), `${cle} ${JSON.stringify(bloc)}`); assert.ok(!refuse(essai(cle)), `${cle} sans bloc droite`); }
  assert.ok(!refuse(essai('leg-extension', null, (f) => { f.droite = { mains: { coude: 40 } }; })), 'les mains ne changent rien au boudin');
});

