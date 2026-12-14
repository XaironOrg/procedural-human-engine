// Boîte à outils commune : le serveur MCP, le serveur local et plus tard une application appellent ces fonctions.
// Le LLM choisit (geste, position, machine, petits changements) ; le moteur calcule, contrôle et répare sans IA.
import { readFileSync, writeFileSync, mkdirSync, rmSync, renameSync, existsSync } from 'node:fs';
import { mouvement, dossier } from '../outils/node.mjs';
import { Materiel, MACHINES, MATERIEL, FORMES, CIBLES, fautePieces } from '../moteur/materiel.js';
import { controle } from '../moteur/biomeca.js';
import { CARTE, GROUPES, ACTIONS, gesteDe, attendus, connu } from '../moteur/muscles.js';
import { copie, litCatalogue, sansAccent, lit, ecrit, brouillon, fautes, regleDe, REGLES } from '../studio/atelier.js';
import { croquis } from './croquis.mjs';

const ici = (p) => new URL('../' + p, import.meta.url), CLE = /^[a-z0-9-]{2,60}$/;
const CATALOGUE = litCatalogue(readFileSync(ici('catalogue/exercices.csv'), 'utf8'));
export class Faute extends Error {}
const non = (m) => { throw new Faute(m); };
const cleOk = (c) => (typeof c === 'string' && CLE.test(c) ? c : non('« cle » : lettres minuscules, chiffres et tirets (2 à 60)'));
/** Fiches terminées, recouvertes par les brouillons du même nom. */
export function fiches() { Object.assign(MACHINES, dossier('machines')); const o = {}; for (const f of Object.values(dossier('exercices'))) o[f.cle] = { ...f, etat: 'termine' }; for (const f of Object.values(dossier('brouillons'))) o[f.cle] = { ...f, etat: 'brouillon' }; return o; }
const prend = (cle) => { const f = fiches(); return Object.hasOwn(f, cleOk(cle)) ? f[cle] : non(`Fiche « ${cle} » absente. Utilise chercher ou creer.`); };
const ecritJson = (p, o) => { writeFileSync(ici(p + '.tmp'), texte(o) + '\n'); renameSync(ici(p + '.tmp'), ici(p)); }; // jamais de fichier à moitié écrit pour qui lit en même temps
const ecritFiche = (d, f) => { const g = copie(f); if (d === 'exercices') { delete g.etat; delete g.base; } else g.etat = 'brouillon'; mkdirSync(ici(d), { recursive: true }); ecritJson(`${d}/${f.cle}.json`, g); };
/** JSON lisible : les petites listes restent sur une ligne. */
export const texte = (o) => JSON.stringify(o, null, 2).replace(/\[\s+((?:-?[\d.e-]+,?\s*)+|(?:"[^"]*",?\s*)+)\]/g, (_, m) => `[${m.replace(/\s+/g, ' ').trim()}]`);
const verifie = (f, o) => { mouvement.charge(f); return controle(mouvement, new Materiel(f), f, o); };

/** Résumé court d'un contrôle, en français simple. */
export function resume(f, r = verifie(f)) {
  const e = r.controles.filter((c) => c.niveau === 'erreur'), a = r.controles.filter((c) => c.niveau === 'attention'), l = [`${f.nom} [${f.cle}] : ${e.length ? `${e.length} erreur(s)` : 'géométrie valide'}`];
  for (const c of e) l.push(`ERREUR ${c.titre} : ${c.detail}`); for (const c of a) l.push(`attention ${c.titre} : ${c.detail}`);
  l.push(`gestes vus : ${Object.entries(r.actions).map(([k, v]) => `${ACTIONS[k]} ${v}°`).join(', ') || 'aucun'}`);
  l.push(`effort estimé : ${r.efforts.slice(0, 6).filter((x) => x.valeur > 0.03).map((x) => `${x.groupe} ${Math.round(x.valeur * 100)}${x.maintien ? ' (maintien)' : ''}`).join(', ')}`);
  l.push(`travail estimé par répétition : ${r.travail.total} J (charge ${r.travail.charge}, corps ${r.travail.corps}), ${r.travail.puissance} W, charge ${f.charge?.kg || 0} kg`);
  l.push(`muscles affichés : ${f.muscles.principaux.join(', ')} / ${(f.muscles.secondaires || []).join(', ')} ; calculés : ${r.muscles.principaux.join(', ')} / ${r.muscles.secondaires.join(', ')}`);
  const p = (o) => Object.entries(o).map(([k, v]) => `${k} ${v.join(' ')}`).join(', '); l.push(`repères côté gauche [x côté, y haut, z devant] départ : ${p(r.reperes.depart)} ; arrivée : ${p(r.reperes.arrivee)}`); return l.join('\n');
}

export function chercher({ texte: t = '', muscle, geste, limite = 12 } = {}) {
  const f = fiches(), faits = new Map(Object.values(f).map((x) => [x.catalogue, x])), mots = sansAccent(t).split(/[^a-z0-9]+/).filter(Boolean); if (muscle && !connu(muscle)) non(`Muscle inconnu. Choix : ${Object.keys(GROUPES).join(', ')}`); if (geste && !Object.hasOwn(CARTE.gestes, geste)) non(`Geste inconnu. Choix : ${Object.keys(CARTE.gestes).join(', ')}`);
  const vise = muscle && Object.keys(CARTE.gestes).filter((g) => attendus(g).principaux.includes(muscle)), r = [];
  for (const e of CATALOGUE) { const s = sansAccent(`${e.nom_fr} ${e.nom_en} ${e.materiel} ${e.cle}`), g = gesteDe(e.nom_fr, e.nom_en); if (!mots.every((m) => s.includes(m)) || (geste && g !== geste) || (vise && !vise.includes(g))) continue; r.push({ e, g, f: faits.get(e.id) }); }
  const perso = Object.values(f).filter((x) => !x.catalogue && mots.every((m) => sansAccent(x.nom).includes(m)) && (!geste || x.geste === geste)), n = Math.min(50, Math.max(1, limite | 0)); r.sort((a, b) => !!b.f - !!a.f);
  return [`${r.length + perso.length} résultat(s)`, ...perso.map((x) => `perso | ${x.cle} | ${x.nom} | ${x.etat}`), ...r.slice(0, n).map(({ e, g, f: x }) => `${e.id} | ${x?.cle || e.cle} | ${e.nom_fr} | ${e.materiel || 'sans matériel'} | ${e.muscles_principaux} | geste ${g || '?'} | ${x ? x.etat : 'à faire'}`)].join('\n');
}

/** Mode d'emploi compact, tiré de la carte : rien n'est écrit deux fois. */
export function guide({ sujet = 'exercice' } = {}) {
  const la = fiches();
  if (sujet === 'machine') return `Une machine = { cle, nom, pieces }. Mètres, x côté, y haut, z devant ; pièces données à leur place AU DÉPART du geste. Le corps fait 1,80 m.
formes : ${Object.entries(FORMES).map(([k, v]) => `${k}(${v.join(', ')})`).join(', ')}. p = centre [x,y,z], d = dimensions [x,y,z], a/b = extrémités, r rayon, l longueur (le long de x), h hauteur, angle = bascule avant/arrière en degrés.
matiere : mousse, cadre, caoutchouc, acier, fonte. miroir:true copie la pièce de l'autre côté. appui:true = le corps doit la toucher. tenu:true = poignée (les mains peuvent la toucher). decor:true = ignorée par le contrôle.
Pièce mobile : suit = ${Object.keys(CIBLES).join(', ')} ; avec pivot:[y,z] elle tourne autour de ce point. Câble : a = poulie, cible = ce qu'il tire. pile : p, h, cible.
Machines enregistrées : ${Object.values(MACHINES).map((m) => `${m.cle} (${m.nom})`).join(', ') || 'aucune'}. Dans une fiche : materiel:[{type:'machine', cle}].
Lis d'abord les repères d'un exercice (modifier ou lire) : ils donnent la place des mains, pieds et bassin où poser les pièces.`;
  if (sujet === 'reglages') return Object.entries(REGLES).map(([, r]) => `${r.c} (${r.n}) ${r.options ? r.options.map(([k]) => k || '""').join('|') : r.bascule ? 'true|false' : `${r.min}..${r.max}${r.fixe ? ' fixe' : ''}`}`).join('\n');
  return `Ordre conseillé : chercher, creer, ajuster, voir, modifier si besoin, valider. Ne décris jamais tout le corps : pars d'un modèle et change peu de réglages.
gestes (modèles prêts) : ${Object.entries(CARTE.gestes).map(([k, g]) => { const m = Object.values(la).filter((f) => f.geste === k && f.etat === 'termine').map((f) => f.cle); return `${k}${m.length ? ` [${m.join(', ')}]` : ''}`; }).join(' ; ')}
positions : ${Object.entries(CARTE.positions).map(([k, p]) => `${k} (${p.nom})`).join(', ')}
muscles : ${Object.keys(GROUPES).join(', ')}. Portions possibles, par exemple pec-haut, triceps-long, droit-fem.
résistances : ${Object.entries(CARTE.resistances).map(([k, v]) => `${k} = ${v}`).join(' ; ')}
matériel : ${Object.keys(MATERIEL).join(', ')}, machine (${Object.keys(MACHINES).join(', ') || 'aucune'})
changements = { "chemin": valeur }. Une valeur = nombre fixe, [départ, arrivée] ou [départ, milieu, arrivée] ; null retire. Mètres et degrés, x côté, y haut, z devant. Courants : bassin.y, bassin.z, bassin.angle, mains.largeur, mains.prise (0 paumes vers le bas ou devant, 90 neutre, 180 supination), mains.bascule (avec prise 90 : poignée couchée 0, debout 90), mains.coudes.x/y/z, charge.y, charge.z, charge.kg, jambes.ecart, jambes.avance, materiel.
Autres sujets du guide : reglages (tous les chemins et bornes), machine (dessiner une machine).`;
}

export function lire({ cle, complet }) {
  if (Object.hasOwn(MACHINES, cle) && !Object.hasOwn(fiches(), cle)) return JSON.stringify(MACHINES[cle]);
  const f = prend(cle); return `${resume(f)}\n${complet ? JSON.stringify(f) : JSON.stringify({ geste: f.geste, position: f.position, bassin: f.bassin, dos: f.dos, mains: f.mains, jambes: f.jambes, charge: f.charge, materiel: f.materiel })}`;
}

function applique(f, ch = {}) {
  if (!ch || typeof ch !== 'object' || Array.isArray(ch)) non('changements : un objet { "chemin": valeur }'); const racine = ['nom', 'geste', 'position', 'materiel', 'effort', 'equilibre', 'appuiDos', 'catalogue'];
  for (const [c, v] of Object.entries(ch)) { if (/__proto__|prototype|constructor/.test(c) || (!racine.includes(c) && !/^(tempo|bassin|dos|mains|jambes|charge|muscles|camera)(\.[a-zA-Z]+){0,2}$/.test(c))) non(`réglage inconnu : ${c}`); ecrit(f, c, v === null ? undefined : copie(v)); }
  const l = fautes(f); if (l.length) non(l.slice(0, 5).join('\n')); return f;
}

/** Nouvelle fiche : d'un exercice du catalogue (id), d'un modèle (cle), ou d'un geste avec une position. */
export function creer({ catalogue, cle, nom, geste, position, modele, changements } = {}) {
  const t = fiches(), liste = Object.values(t).filter((x) => x.etat === 'termine'); let f, dit;
  if (geste && !Object.hasOwn(CARTE.gestes, geste)) non(`Geste inconnu. Choix : ${Object.keys(CARTE.gestes).join(', ')}`); if (position && !Object.hasOwn(CARTE.positions, position)) non(`Position inconnue. Choix : ${Object.keys(CARTE.positions).join(', ')}`);
  const ex = catalogue && (CATALOGUE.find((e) => e.id === +catalogue) || non(`Exercice ${catalogue} absent du catalogue`)); if (modele) prend(modele);
  const choix = modele ? t[modele] : geste || position ? liste.map((x) => ({ x, s: (x.geste === geste ? 3 : 0) + (x.position === position ? 2 : 0) })).sort((a, b) => b.s - a.s).find((x) => x.s)?.x : null;
  if (ex) { f = brouillon(ex, choix ? [choix] : liste, CATALOGUE); if (cle) f.cle = cle; if (nom) f.nom = nom; dit = `Point de départ : ${f.base}`; }
  else { if (!choix) non('Donne catalogue (id), modele (clé) ou geste. Voir guide.'); if (!nom) non('Donne un nom'); f = copie(choix); delete f.catalogue; Object.assign(f, { cle: cle || sansAccent(nom).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60), nom, base: choix.nom }); if (geste) f.geste = geste; if (position) f.position = position; dit = `Point de départ : ${choix.nom}`; }
  cleOk(f.cle); if (t[f.cle] && !(ex && t[f.cle].catalogue === ex.id && t[f.cle].etat === 'brouillon')) non(`« ${f.cle} » existe déjà (${t[f.cle].etat}) : utilise modifier, ou donne une autre cle`);
  if (f.geste && !liste.some((x) => x.geste === f.geste)) dit += `. Aucun modèle terminé pour le geste ${f.geste} : le mouvement est à régler.`;
  applique(f, changements); if (!ex && !changements?.['muscles.principaux']) f.muscles = verifie(f).muscles; ecritFiche('brouillons', f); return `${dit}\n${resume(f)}`;
}
export function modifier({ cle, changements }) { const f = applique(prend(cle), changements); ecritFiche('brouillons', f); return resume(f); }

/** Réparation sans IA : petits pas sur les réglages mobiles tant que le contrôle s'améliore. `garder` : chemins à ne pas toucher. */
export function ajuster({ cle, garder = [], secondes = 20 }) {
  const f = prend(cle), debut = copie(f), t0 = Date.now(), fin = t0 + Math.min(45, Math.max(2, +secondes || 20)) * 1000, mat = new Materiel(f), figee = f.materiel?.some((m) => m.type === 'leg-extension');
  const V = ['bassin.y', 'bassin.z', 'charge.y', 'charge.z', 'mains.largeur', 'jambes.avance', 'jambes.hauteur', 'mains.coudes.x', 'mains.coudes.y', 'mains.coudes.z', 'bassin.angle', 'jambes.ecart', 'jambes.genoux', 'jambes.hanche', 'jambes.genou', 'jambes.pied', 'mains.prise', 'mains.bascule', 'mains.poignet', 'dos.flexion', 'mains.y', 'mains.z', 'charge.rayon', 'mains.elevation', 'mains.plan', 'mains.coude'].filter((c) => lit(f, c) !== undefined && !garder.some((g) => c === g || c.startsWith(g + '.')));
  const pas0 = (c) => (regleDe(f, c).u === '°' ? 6 : regleDe(f, c).u === 'm' ? 0.04 : 0.3), clefs = V.flatMap((c) => { const v = lit(f, c); return Array.isArray(v) ? [[c, -1], ...v.map((_, i) => [c, i])] : [[c, 0]]; });
  let essais = 0; const loin = (g) => clefs.reduce((s, [c, i]) => { if (i < 0) return s; const a = [].concat(lit(g, c))[i], b = [].concat(lit(debut, c))[i]; return s + Math.abs(a - b) / pas0(c); }, 0);
  const note = (g) => { essais++; mat.f = g; mouvement.charge(g); const r = controle(mouvement, figee ? new Materiel(g) : mat, g, { instants: 4 }); return r.controles.reduce((s, c) => s + (c.niveau === 'erreur' ? 1 + c.ecart : c.niveau === 'attention' && !/Muscle|rouge/.test(c.titre) ? 0.3 + 0.2 * c.ecart : 0), 0) + 0.02 * loin(g); };
  let bon = f, s = note(f), ech = 1; const avant = s;
  const bouge = (g, [c, i], d) => { const r = regleDe(g, c), n = copie(g), v = lit(n, c), b = (x) => Math.round(Math.min(r.max, Math.max(r.min, x + d)) * 1e4) / 1e4; ecrit(n, c, Array.isArray(v) ? v.map((x, j) => (i < 0 || i === j ? b(x) : x)) : b(v)); return n; };
  while (s > 0.02 * loin(bon) + 1e-9 && ech > 0.1 && Date.now() < fin) {
    let mieux = null; for (const k of clefs) { for (const sens of [1, -1]) { if (Date.now() >= fin) break; const n = bouge(bon, k, sens * ech * pas0(k[0])), x = note(n); if (x < s - 1e-4 && (!mieux || x < mieux.x)) mieux = { x, n, k, sens }; } }
    if (!mieux) { ech /= 2; continue; } bon = mieux.n; s = mieux.x; // on prolonge dans la même direction tant que cela aide
    while (Date.now() < fin) { const n = bouge(bon, mieux.k, mieux.sens * ech * pas0(mieux.k[0])), x = note(n); if (x >= s - 1e-4) break; bon = n; s = x; }
  }
  const ch = V.filter((c) => JSON.stringify(lit(bon, c)) !== JSON.stringify(lit(debut, c))).map((c) => `${c} ${JSON.stringify(lit(debut, c))} → ${JSON.stringify(lit(bon, c))}`); if (ch.length) ecritFiche('brouillons', bon);
  return `${essais} essais en ${Math.round((Date.now() - t0) / 1000)} s, défaut ${avant.toFixed(1)} → ${s.toFixed(1)}\nchangé : ${ch.join(' ; ') || 'rien'}\n${resume(bon)}`;
}

/** Enregistre ou remplace une machine décrite par ses pièces. */
export function machine({ cle, nom, pieces }) {
  cleOk(cle); if (typeof nom !== 'string' || !nom || nom.length > 80) non('nom : texte de 80 caractères au plus'); const m = fautePieces(pieces); if (m) non(m);
  MACHINES[cle] = { cle, nom, pieces }; mkdirSync(ici('machines'), { recursive: true }); ecritJson(`machines/${cle}.json`, MACHINES[cle]);
  const u = Object.values(fiches()).filter((f) => f.materiel?.some((x) => x.type === 'machine' && x.cle === cle)); return `Machine « ${nom} » enregistrée, ${pieces.length} pièces.${u.map((f) => '\n' + resume(f)).join('')}`;
}

/** Planche de 3 poses (départ, milieu, arrivée) en PNG. */
export function voir({ cle, azimut, hauteur }) { const f = prend(cle); mouvement.charge(f); return croquis(mouvement, new Materiel(f), f, { azimut: azimut ?? f.camera?.azimut, hauteur: hauteur ?? f.camera?.hauteur }); }

/** Passe un brouillon dans les exercices terminés, seulement sans erreur. */
export function valider({ cle }) {
  const f = prend(cle); if (f.etat !== 'brouillon') return `${f.nom} est déjà terminé.`; const r = verifie(f); if (!r.ok) non(`Refusé, il reste des erreurs.\n${resume(f, r)}`);
  ecritFiche('exercices', f); if (existsSync(ici(`brouillons/${f.cle}.json`))) rmSync(ici(`brouillons/${f.cle}.json`)); return `Validé : exercices/${f.cle}.json\n${resume(f, r)}`;
}

/* ---------- Pour le studio local ---------- */
export const etat = () => ({ exercices: Object.values(dossier('exercices')), brouillons: Object.values(dossier('brouillons')), machines: Object.values(dossier('machines')) });
/** Enregistre une fiche complète venue du studio, après le même contrôle de forme. */
export function depose(f) { fiches(); const l = fautes(f); if (l.length) non(l.slice(0, 5).join('\n')); ecritFiche('brouillons', f); return { ok: true }; }
/** Retire un brouillon. Les exercices terminés ne s'effacent pas d'ici. */
export function efface({ cle } = {}) { const p = ici(`brouillons/${cleOk(cle)}.json`); if (existsSync(p)) rmSync(p); return { ok: true }; }
