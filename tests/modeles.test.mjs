// Atelier neuf, sans fiche validée par un autre test : seuls les modèles du dépôt servent de point de départ (XAI-81).
import test, { after } from 'node:test'; import assert from 'node:assert/strict'; import { join } from 'node:path'; import { pathToFileURL } from 'node:url'; import { copieAtelier } from './atelier.mjs';
const A = copieAtelier(); after(() => A.fin());
const API = await import(pathToFileURL(join(A.d, 'ia/api.mjs')));

test('moulinets, passages d’épaules et jumping jack : creer sans réglage donne une fiche juste', () => {
  for (const id of [297, 417, 443, 423]) assert.deepEqual(API.creer({ catalogue: id, cle: `defaut-${id}` }).split('\n').filter((x) => x.startsWith('ERREUR')), [], `${id}`);
  for (const id of [297, 417, 443, 423]) assert.match(API.valider({ cle: `defaut-${id}` }), /^Validé/);
});
test('les modèles debout des gestes à trajet ne servent pas de point de départ à un autre geste', () => {
  assert.doesNotMatch(API.creer({ catalogue: 670, cle: 'planche' }).split('\n')[0], /Moulinets|Jumping/);
});
