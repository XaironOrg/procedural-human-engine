// Charge le corps et les fiches hors navigateur (tests et contrôle en ligne de commande).
import { readFileSync, readdirSync } from 'node:fs';
import { lire, Corps } from '../moteur/corps.js'; import { Mouvement } from '../moteur/mouvement.js'; import { Materiel } from '../moteur/materiel.js'; import { controle } from '../moteur/biomeca.js';
const ici = (p) => new URL('../' + p, import.meta.url);
export const corps = new Corps(await lire(readFileSync(ici('moteur/corps.bin.gz')))); export const mouvement = new Mouvement(corps);
export const fiches = Object.fromEntries(readdirSync(ici('exercices')).filter((n) => n.endsWith('.json')).map((n) => [n.slice(0, -5), JSON.parse(readFileSync(ici('exercices/' + n), 'utf8'))]));
export function verifie(f) { mouvement.charge(f); return controle(mouvement, new Materiel(f)); }
