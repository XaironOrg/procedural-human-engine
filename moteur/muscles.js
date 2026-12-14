// Muscles : noms, zones du corps 3D et liens viennent de la carte des connaissances (savoir/ontologie.json).
import CARTE from '../savoir/ontologie.json' with { type: 'json' };
export { CARTE };
const muscles = Object.entries(CARTE.muscles);
export const GROUPES = Object.fromEntries(muscles.map(([k, m]) => [k, { nom: m.nom, zones: Object.keys(m.zones) }]));
/** Zones que l'on peut viser seules, quand le groupe entier serait trop large. */
export const ZONES = Object.fromEntries(muscles.flatMap(([, m]) => Object.entries(m.zones).filter(([, z]) => z.nom).map(([k, z]) => [k, z.nom])));
/** Action (« genou-extension ») -> nom simple. */
export const ACTIONS = Object.assign({}, ...Object.values(CARTE.articulations).map((a) => a.actions));
/** Muscles capables d'une action : { moteurs, aides }. */
export const capables = (action) => ({ moteurs: muscles.filter(([, m]) => m.actions[action] === 1).map(([k]) => k), aides: muscles.filter(([, m]) => m.actions[action] < 1).map(([k]) => k) });
export const DU_CATALOGUE = {
  Quadriceps: ['quadriceps'], Fessiers: ['fessiers'], 'Épaules': ['epaules-avant', 'epaules-cote', 'epaules-arriere'], Dos: ['dorsaux', 'haut-dos'], Pectoraux: ['pectoraux'],
  'Sangle abdominale': ['abdos', 'obliques'], 'Ischio-jambiers': ['ischios'], 'Trapèzes': ['trapezes'], Triceps: ['triceps'], Biceps: ['biceps'], Mollets: ['mollets'],
  'Avant-bras': ['avant-bras'], Lombaires: ['lombaires'], Adducteurs: ['adducteurs'], 'Tibial antérieur': ['tibial'], Cou: ['cou'],
};
export const connu = (k) => Object.hasOwn(GROUPES, k) || Object.hasOwn(ZONES, k);
export const nomMuscle = (k) => (Object.hasOwn(GROUPES, k) ? GROUPES[k].nom : ZONES[k] || k);
export const groupeDe = (k) => (Object.hasOwn(GROUPES, k) ? k : Object.keys(GROUPES).find((g) => GROUPES[g].zones.includes(k)));
const zonesDe = (k) => GROUPES[k]?.zones || [k];
export const PRINCIPAL = 1, SECONDAIRE = 0.3;
export function activation(m) {
  const a = {};
  for (const g of m.secondaires || []) for (const z of zonesDe(g)) a[z] = SECONDAIRE;
  for (const g of m.principaux || []) for (const z of zonesDe(g)) a[z] = PRINCIPAL;
  return a;
}
export const simple = (t) => ` ${(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
/** Geste de la carte reconnu dans un nom d'exercice (le mot le plus long gagne), ou ''. */
export function gesteDe(...noms) {
  const t = noms.map(simple).join('|'); let bon = '', n = 0;
  for (const [k, g] of Object.entries(CARTE.gestes)) for (const m of g.mots) { const s = simple(m).trimEnd(); if (s.length > n && t.includes(s)) { bon = k; n = s.length; } } return bon;
}
/** Muscles attendus pour un geste : { principaux, secondaires }. */
export function attendus(geste) {
  const a = CARTE.gestes[geste]?.actions || [], c = a.map(capables), pr = [...new Set(c.flatMap((x) => x.moteurs))]; return { principaux: pr, secondaires: [...new Set(c.flatMap((x) => x.aides))].filter((m) => !pr.includes(m)) };
}
