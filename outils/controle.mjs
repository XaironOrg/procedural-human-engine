// node outils/controle.mjs [fiche…] : contrôle les fiches et affiche ce qui ne va pas.
import { fiches, verifie } from './node.mjs';
const v = process.argv.includes('-v'), noms = process.argv.slice(2).filter((a) => a !== '-v'); let faux = 0;
for (const [n, f] of Object.entries(fiches)) { if (noms.length && !noms.includes(n)) continue; const r = verifie(f); if (!r.ok) faux++;
  console.log(`${r.ok ? 'OK ' : 'NON'} ${f.nom}`); for (const c of r.controles) if (v || !c.ok) console.log(`    ${c.niveau.padEnd(9)} ${c.titre} : ${c.detail}`);
  console.log('    effort    ' + r.efforts.slice(0, 8).map((x) => `${x.groupe} ${Math.round(x.valeur * 100)}${x.maintien ? ' (maintien)' : ''}`).join(', '));
  if (v) console.log(`    actions   ${Object.entries(r.actions).map(([a, d]) => `${a} ${d}°`).join(', ')}\n    travail   ${JSON.stringify(r.travail)}\n    propose   ${JSON.stringify(r.muscles)}`); }
process.exitCode = faux ? 1 : 0;
