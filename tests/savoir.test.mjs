import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { CARTE, GROUPES, ACTIONS, capables, connu, gesteDe, attendus, DU_CATALOGUE } from '../moteur/muscles.js'; import { litCatalogue } from '../studio/atelier.js';
const catalogue = litCatalogue(readFileSync(new URL('../catalogue/exercices.csv', import.meta.url), 'utf8'));

test('ontologie : chaque muscle a un identifiant Uberon et des actions connues', () => {
  for (const [k, m] of Object.entries(CARTE.muscles)) { assert.match(JSON.stringify(m), /UBERON/i, k); for (const a of Object.keys(m.actions)) assert.ok(a in ACTIONS, `${k} : ${a}`); }
});
test('ontologie : chaque action a au moins un muscle moteur', () => { for (const a of Object.keys(ACTIONS)) assert.ok(capables(a).moteurs.length, a); });
test('ontologie : chaque geste donne des muscles principaux connus', () => {
  for (const g of Object.keys(CARTE.gestes).filter((k) => CARTE.gestes[k].actions.length)) { const m = attendus(g); assert.ok(m.principaux.length, g); for (const x of [...m.principaux, ...m.secondaires]) assert.ok(connu(x), `${g} : ${x}`); }
});
test('catalogue : 697 exercices uniques, muscles traduits', () => {
  assert.equal(catalogue.length, 697); assert.equal(new Set(catalogue.map((e) => e.cle)).size, 697); assert.equal(new Set(catalogue.map((e) => e.id)).size, 697);
  const inconnus = new Set(catalogue.flatMap((e) => `${e.muscles_principaux},${e.muscles_secondaires}`.split(',').map((x) => x.trim())).filter((x) => x && !DU_CATALOGUE[x])); assert.deepEqual([...inconnus], []);
});
test('catalogue : le geste est reconnu pour la plupart des exercices', (t) => { const n = catalogue.filter((e) => gesteDe(e.nom_fr, e.nom_en)).length; t.diagnostic(`${n} gestes reconnus sur 697`); assert.ok(n >= 500, `${n}`); });
test('groupes : aucune zone partagée', () => { const z = Object.values(GROUPES).flatMap((g) => g.zones); assert.equal(new Set(z).size, z.length); });
