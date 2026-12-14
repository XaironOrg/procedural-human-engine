// Garde des tests : échoue si la sortie de `node --test` (rapport spec ou TAP) ne compte aucun test, ou un test
// sauté, à faire, en échec ou annulé.
// Usage : node ci/garde-tests.mjs <sortie-des-tests.txt>
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const CHAMPS = ['tests', 'pass', 'fail', 'cancelled', 'skipped', 'todo'];

export function verdict(sortie) {
  const n = {};
  for (const champ of CHAMPS) {
    // Le résumé final (« ℹ tests 47 » en spec, « # tests 47 » en TAP) est en début de ligne et vient en dernier ;
    // les résumés indentés des sous-tests ne comptent pas.
    const valeurs = [...sortie.matchAll(new RegExp(`^(?:ℹ|#) ${champ} (\\d+)$`, 'gm'))];
    if (!valeurs.length) return { ok: false, message: `résumé incomplet : « ${champ} » absent` };
    n[champ] = Number(valeurs.at(-1)[1]);
  }
  const message = CHAMPS.map((champ) => `${n[champ]} ${champ}`).join(', ');
  const ok = n.tests > 0 && n.pass === n.tests && n.fail + n.cancelled + n.skipped + n.todo === 0;
  return { ok, message };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  let sortie;
  try {
    sortie = readFileSync(process.argv[2], 'utf8');
  } catch (erreur) {
    console.log(`::error::garde des tests : rapport illisible : ${erreur.message}`);
    process.exit(1);
  }
  const { ok, message } = verdict(sortie);
  console.log(`${ok ? '' : '::error::'}garde des tests : ${message}`);
  process.exit(ok ? 0 : 1);
}
