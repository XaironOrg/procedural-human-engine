// Les outils offerts à un LLM ou à une application : nom, description, paramètres. Une seule liste pour MCP et HTTP.
import * as A from './api.mjs';
const T = (description) => ({ type: 'string', description }), N = (description) => ({ type: 'number', description }), O = (properties = {}, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const cle = T('clé de la fiche'), changements = { type: 'object', description: '{ "chemin": valeur }, par exemple { "charge.kg": 60, "bassin.y": [1, 0.6] }. null retire.' };
export const OUTILS = {
  guide: { description: 'Mode d’emploi court : gestes, positions, muscles, matériel. À lire une fois au début. Sujets : exercice, machine (dessiner une machine), reglages (bornes).', schema: O({ sujet: { type: 'string', enum: ['exercice', 'machine', 'reglages'] } }), fn: A.guide },
  chercher: { description: 'Cherche dans le catalogue de 697 exercices et les fiches de l’atelier, par texte, muscle ou geste.', schema: O({ texte: T('mots, français ou anglais'), muscle: T('groupe musculaire'), geste: T('famille de mouvement'), limite: N('12 par défaut, 50 au plus') }), fn: A.chercher },
  lire: { description: 'Contrôle et réglages d’une fiche, ou pièces d’une machine.', schema: O({ cle, complet: { type: 'boolean' } }, ['cle']), fn: A.lire },
  creer: { description: 'Crée un brouillon à partir du catalogue (id), d’un modèle (clé) ou d’un geste avec une position. Renvoie le contrôle : articulations, contacts, efforts, travail, muscles.', schema: O({ catalogue: N('identifiant du catalogue'), cle: T('clé voulue'), nom: T('nom affiché'), geste: T('geste, voir guide'), position: T('position, voir guide'), modele: T('clé d’une fiche à copier'), changements }), fn: A.creer },
  modifier: { description: 'Change quelques réglages d’une fiche, puis la contrôle. Le résultat va dans les brouillons.', schema: O({ cle, changements }, ['cle', 'changements']), fn: A.modifier },
  ajuster: { description: 'Répare une fiche par calcul, sans IA : cherche de petits changements qui suppriment les erreurs. Peut d’abord appliquer des changements, qui seront gardés.', schema: O({ cle, changements, garder: { type: 'array', items: { type: 'string' }, description: 'chemins à ne pas toucher' }, secondes: N('20 par défaut, 45 au plus') }, ['cle']), fn: A.ajuster },
  machine: { description: 'Enregistre une machine décrite par ses pièces (voir guide sujet machine). Contrôle aussitôt les fiches qui l’utilisent.', schema: O({ cle: T('clé de la machine'), nom: T('nom affiché'), pieces: { type: 'array', items: { type: 'object' } } }, ['cle', 'nom', 'pieces']), fn: A.machine },
  voir: { description: 'Image du geste : départ, milieu, arrivée. Coûte peu ; à utiliser une fois la fiche sans erreur.', schema: O({ cle, azimut: N('0 face, 90 côté, 180 dos'), hauteur: N('degrés') }, ['cle']), fn: A.voir },
  valider: { description: 'Passe un brouillon dans les exercices terminés. Refusé s’il reste une erreur.', schema: O({ cle }, ['cle']), fn: A.valider },
};
/** Lance un outil. Renvoie { texte } ou { png } ; une faute d’utilisation lève A.Faute avec un message clair. */
export function lance(nom, args = {}) {
  if (!Object.hasOwn(OUTILS, nom)) throw new A.Faute(`Outil inconnu. Choix : ${Object.keys(OUTILS).join(', ')}`); const { schema, fn } = OUTILS[nom]; if (!args || typeof args !== 'object' || Array.isArray(args)) throw new A.Faute('Paramètres : un objet');
  for (const k of schema.required) if (args[k] === undefined) throw new A.Faute(`Il manque « ${k} »`);
  for (const [k, v] of Object.entries(args)) {
    const s = Object.hasOwn(schema.properties, k) && schema.properties[k]; if (!s) throw new A.Faute(`Paramètre inconnu « ${k} ». Choix : ${Object.keys(schema.properties).join(', ')}`);
    const t = Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v; if (t !== s.type || (t === 'number' && !Number.isFinite(v)) || (s.items && v.some((x) => typeof x !== s.items.type))) throw new A.Faute(`« ${k} » : ${s.type} attendu`); if (s.enum && !s.enum.includes(v)) throw new A.Faute(`« ${k} » : ${s.enum.join(', ')}`);
  }
  const r = fn(args); return typeof r === 'string' ? { texte: r } : { png: r.png };
}
export { Faute } from './api.mjs';
