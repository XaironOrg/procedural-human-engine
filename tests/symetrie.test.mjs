// Témoin : une fiche sans réglage par côté donne exactement le même résultat qu'avant XAI-50 (contrôle, squelette, croquis).
// Les empreintes ont été prises sur main (d67658c). Pour les refaire après un changement voulu : TEMOINS=ecrire npm test.
import test from 'node:test'; import assert from 'node:assert/strict'; import { createHash } from 'node:crypto'; import { readFileSync, writeFileSync } from 'node:fs';
import { fiches, mouvement, corps } from '../outils/node.mjs'; import { Materiel } from '../moteur/materiel.js'; import { controle } from '../moteur/biomeca.js'; import { croquis } from '../ia/croquis.mjs';
const FICHIER = new URL('./temoins/symetrie.json', import.meta.url), h = (x) => createHash('sha256').update(x).digest('hex');
function empreinte(f) {
  mouvement.charge(f); const bilan = h(JSON.stringify(controle(mouvement, new Materiel(f), f)));
  const os = []; for (const p of [0, 0.25, 0.5, 0.75, 1]) { const e = mouvement.pose(p); corps.mesh.updateMatrixWorld(true); os.push(...corps.B.flatMap((b) => b.matrixWorld.elements), ...e.charge.toArray()); }
  mouvement.charge(f); return { bilan, squelette: h(new Float64Array(os)), croquis: h(croquis(mouvement, new Materiel(f), f).png) };
}
if (process.env.TEMOINS === 'ecrire') writeFileSync(FICHIER, JSON.stringify(Object.fromEntries(Object.values(fiches).filter((f) => !f.droite).map((f) => [f.cle, empreinte(f)])), null, 2) + '\n');
else {
  const temoins = JSON.parse(readFileSync(FICHIER, 'utf8'));
  test('témoins : les 22 fiches d’avant sont là, sans réglage par côté', () => { assert.equal(Object.keys(temoins).length, 22); for (const cle of Object.keys(temoins)) assert.ok(fiches[cle] && !fiches[cle].droite, cle); });
  for (const cle of Object.keys(temoins)) test(`fiche ${cle} : rien ne change`, () => assert.deepEqual(empreinte(fiches[cle]), temoins[cle]));
}
