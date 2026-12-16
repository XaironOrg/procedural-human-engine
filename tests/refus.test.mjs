// Refus à la validation : numéro de catalogue perdu ou changé, geste hors sujet (XAI-75).
import test, { after } from 'node:test'; import assert from 'node:assert/strict'; import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'; import { join } from 'node:path'; import { pathToFileURL } from 'node:url'; import { copieAtelier } from './atelier.mjs';
const A = copieAtelier(); after(() => A.fin());
const API = await import(pathToFileURL(join(A.d, 'ia/api.mjs')));
const { brouillon, litCatalogue } = await import(pathToFileURL(join(A.d, 'studio/atelier.js')));
const CATALOGUE = litCatalogue(readFileSync(join(A.d, 'catalogue/exercices.csv'), 'utf8'));
const json = (p) => JSON.parse(readFileSync(join(A.d, p), 'utf8'));
const refus = (cle, message) => assert.throws(() => API.valider({ cle }), { message });

test('geste qui contredit le nom du catalogue : refusé', () => {
  API.creer({ modele: 'souleve-de-terre', cle: 'hors-sujet', nom: 'Hors sujet', changements: { catalogue: 180 } }); // 180 : développé à la machine
  refus('hors-sujet', /^Refusé : le geste « charniere-hanche » contredit l’exercice 180 du catalogue .*« poussee-horizontale ».*\.$/);
  assert.ok(!existsSync(join(A.d, 'exercices/hors-sujet.json')));
});
test('numéro absent du catalogue : refusé', () => {
  API.creer({ modele: 'curl-halteres', cle: 'inconnu', nom: 'Inconnu', changements: { catalogue: 99999 } });
  refus('inconnu', /^Refusé : l’exercice 99999 est absent du catalogue\.$/);
});
test('créée depuis le catalogue puis privée de son numéro : refusée', () => {
  API.creer({ catalogue: 94, cle: 'sans-numero', changements: { catalogue: null } });
  refus('sans-numero', /^Refusé : la fiche vient de l’exercice 94 du catalogue et son numéro a disparu.*\.$/);
  API.creer({ catalogue: 94, cle: 'retire' }); API.modifier({ cle: 'retire', changements: { catalogue: null } });
  refus('retire', /numéro a disparu/);
});
test('numéro changé en cours de route : refusé, puis accepté une fois remis', () => {
  API.creer({ catalogue: 94, cle: 'change' }); API.modifier({ cle: 'change', changements: { catalogue: 107 } });
  refus('change', /^Refusé : la fiche vient de l’exercice 94 du catalogue et porte maintenant le numéro 107.*\.$/);
  API.modifier({ cle: 'change', changements: { catalogue: 94 } });
  assert.match(API.valider({ cle: 'change' }), /^Validé/);
  assert.equal(json('exercices/change.json').catalogue, 94); assert.ok(!('origine' in json('exercices/change.json')));
});
test('le studio qui enregistre sans le numéro ne l’efface pas en silence', () => {
  API.creer({ catalogue: 94, cle: 'studio' }); const f = json('brouillons/studio.json'); delete f.catalogue; delete f.origine;
  API.depose(f); refus('studio', /numéro a disparu/);
});
test('fiche terminée reprise puis privée de son numéro : refusée', () => {
  API.modifier({ cle: 'curl-marteau', changements: { catalogue: null } });
  assert.throws(() => API.valider({ cle: 'curl-marteau' }), { message: /vient de l’exercice 107 .*numéro a disparu/ });
  assert.equal(json('exercices/curl-marteau.json').catalogue, 107);
});
test('recréer sous la même clé ne fait pas oublier l’exercice du catalogue', () => {
  API.creer({ catalogue: 94, cle: 'remplace' });
  assert.throws(() => API.creer({ modele: 'curl-halteres', cle: 'remplace', nom: 'Remplace' }), { message: /^Refusé : « remplace » vient de l’exercice 94 du catalogue.*\.$/ });
  assert.throws(() => API.creer({ catalogue: 107, cle: 'remplace' }), { message: /vient de l’exercice 94 / });
  assert.equal(json('brouillons/remplace.json').catalogue, 94);
  API.creer({ catalogue: 94, cle: 'remplace' }); assert.match(API.valider({ cle: 'remplace' }), /^Validé/);
});
test('brouillon bâti par le studio puis privé de son numéro : refusé', () => {
  const liste = API.etat().exercices, f = brouillon(CATALOGUE.find((e) => e.id === 319), liste, CATALOGUE);
  API.depose(f); API.modifier({ cle: f.cle, changements: { catalogue: null } });
  refus(f.cle, /vient de l’exercice 319 .*numéro a disparu/);
});
test('le studio ne peut pas changer le numéro d’une fiche terminée', () => {
  API.depose({ ...json('exercices/curl-halteres.json'), catalogue: 107, origine: 107 });
  refus('curl-halteres', /vient de l’exercice 94 .*porte maintenant le numéro 107/);
  assert.equal(json('exercices/curl-halteres.json').catalogue, 94); API.efface({ cle: 'curl-halteres' });
});
test('les fiches terminées passent toujours la validation', () => {
  const l = Object.values(API.etat().exercices).filter((f) => !['change', 'hors-sujet'].includes(f.cle)); assert.ok(l.length >= 25, `${l.length}`);
  mkdirSync(join(A.d, 'brouillons'), { recursive: true });
  for (const f of l) { writeFileSync(join(A.d, `brouillons/${f.cle}.json`), JSON.stringify({ ...f, etat: 'brouillon' })); assert.match(API.valider({ cle: f.cle }), /^Validé/, f.cle); }
});
test('création sans catalogue : comme avant', () => {
  API.creer({ modele: 'curl-halteres', cle: 'libre-modele', nom: 'Libre modèle' });
  API.creer({ geste: 'poussee-verticale', position: 'debout', cle: 'libre-geste', nom: 'Libre geste' });
  for (const cle of ['libre-modele', 'libre-geste']) {
    const f = json(`brouillons/${cle}.json`); assert.ok(!('catalogue' in f) && !('origine' in f), cle);
    assert.match(API.valider({ cle }), /^Validé/, cle);
  }
});
