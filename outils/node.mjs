// Charge le corps et les fiches hors navigateur (tests et contrôle en ligne de commande).
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { lire, Corps } from '../moteur/corps.js'; import { Mouvement } from '../moteur/mouvement.js'; import { Materiel, MACHINES } from '../moteur/materiel.js'; import { controle } from '../moteur/biomeca.js';
const ici = (p) => new URL('../' + p, import.meta.url);
export const corps = new Corps(await lire(readFileSync(ici('moteur/corps.bin.gz')))); export const mouvement = new Mouvement(corps);
export const dossier = (d) => Object.fromEntries((existsSync(ici(d)) ? readdirSync(ici(d)) : []).filter((n) => n.endsWith('.json')).map((n) => [n.slice(0, -5), JSON.parse(readFileSync(ici(`${d}/${n}`), 'utf8'))]));
Object.assign(MACHINES, dossier('machines'));
export const fiches = dossier('exercices');
export function verifie(f, options) { mouvement.charge(f); return controle(mouvement, new Materiel(f), f, options); }
