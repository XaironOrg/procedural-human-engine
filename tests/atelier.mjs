// Copie jetable de l'atelier : les essais n'écrivent jamais dans les vraies fiches.
import { cpSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { fileURLToPath } from 'node:url';
export const RACINE = fileURLToPath(new URL('..', import.meta.url));
export function copieAtelier() {
  const d = mkdtempSync(join(tmpdir(), 'phe-')); for (const n of ['catalogue', 'exercices', 'ia', 'machines', 'moteur', 'outils', 'savoir', 'studio', 'package.json']) cpSync(join(RACINE, n), join(d, n), { recursive: true });
  symlinkSync(join(RACINE, 'node_modules'), join(d, 'node_modules')); return { d, fin: () => rmSync(d, { recursive: true, force: true }) };
}
