// Logique du studio sans écran : catalogue, brouillons, modification d'un réglage. Testé dans Node.
import { val, cote } from '../moteur/mouvement.js';
import { depuisCatalogue } from '../moteur/biomeca.js';
import { CARTE, GROUPES, connu, gesteDe } from '../moteur/muscles.js';
import { MATERIEL, MACHINES, fautePieces } from '../moteur/materiel.js';
import { GESTE, CHARGE, DROITE } from './reglages.js';

export const copie = (o) => JSON.parse(JSON.stringify(o));
export function litCatalogue(texte) {
  const [tete, ...lignes] = texte.replace(/^﻿/, '').trim().split(/\r?\n/), noms = tete.split(';');
  return lignes.map((l) => Object.fromEntries(l.split(';').map((v, i) => [noms[i], v]))).map((e) => ({ ...e, id: +e.id }));
}
export const sansAccent = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export const lit = (f, chemin) => chemin.split('.').reduce((o, k) => o?.[k], f);
export function ecrit(f, chemin, v) { const c = chemin.split('.'), fin = c.pop(); let o = f; for (const k of c) o = Object.hasOwn(o, k) && o[k] != null ? o[k] : (o[k] = {}); if (v === undefined) delete o[fin]; else o[fin] = v; }
const rond = (v) => Math.round(v * 1e4) / 1e4;
/** Change un réglage dans la position montrée (0 départ, .5 milieu, 1 arrivée). */
export function regle(f, chemin, pose, v) {
  const a = lit(f, chemin); v = rond(v); if (!Array.isArray(a)) return ecrit(f, chemin, v);
  const n = [...a]; if (pose === 0) n[0] = v; else if (pose === 1) n[n.length - 1] = v; else if (n.length === 2) n.splice(1, 0, v); else n[1] = v; ecrit(f, chemin, n);
}
/** Rend un réglage mobile (départ → arrivée) ou fixe. */
export function anime(f, chemin, oui, pose, defaut = 0) { const v = rond(val(lit(f, chemin), pose, defaut)); ecrit(f, chemin, oui ? [v, v] : v); }

const mots = (t) => new Set(sansAccent(t).split(/[^a-z]+/).filter((m) => m.length > 3).map((m) => m.replace(/s$/, '')));
const communs = (a, b) => { const A = new Set(a), B = new Set(b); let n = 0; for (const x of A) if (B.has(x)) n++; return n / Math.max(1, A.size + B.size - n); };
const liste = (t) => (t || '').split(/,\s*/).filter(Boolean);
const nomDe = (e) => mots(`${e.nom_fr} ${e.nom_en}`), rares = new WeakMap();
/** Poids d'un mot : « marteau » en dit plus long que « haltère ». */
const rarete = (catalogue) => { if (!rares.has(catalogue)) { const n = {}; for (const e of catalogue) for (const m of nomDe(e)) n[m] = (n[m] || 0) + 1; rares.set(catalogue, (m) => Math.log(catalogue.length / (n[m] || 1))); } return rares.get(catalogue); };
const semblables = (a, b, poids) => { const A = nomDe(a), B = nomDe(b); let n = 0, t = 0; for (const x of new Set([...A, ...B])) { const p = poids(x); t += p; if (A.has(x) && B.has(x)) n += p; } return n / (t || 1); };
/** Fiche terminée la plus proche d'un exercice du catalogue : elle sert de point de départ. */
export function proche(ex, fiches, catalogue) {
  // Un geste jugé sur son trajet a son propre modèle, debout : il ne sert pas de départ à un autre geste (une planche partirait debout et passerait).
  const ge = gesteDe(ex.nom_fr, ex.nom_en); let bon; for (const f of fiches.filter((x) => x.geste === ge || !CARTE.gestes[x.geste]?.trajet)) {
    const r = catalogue.find((e) => e.id === f.catalogue); if (!r) continue;
    const s = (ge && ge === f.geste ? 6 : 0) + 3 * communs(liste(ex.muscles_principaux), liste(r.muscles_principaux)) + (ex.mouvement === r.mouvement ? 2.5 : 0) + 2 * communs(liste(ex.materiel), liste(r.materiel)) + 4 * semblables(ex, r, rarete(catalogue));
    if (!bon || s > bon.s) bon = { s, f };
  } return bon?.f || fiches[0];
}
/** Brouillon : copie de la fiche proche avec les muscles et le matériel du catalogue. Le geste reste à régler. */
export function brouillon(ex, fiches, catalogue) {
  const base = proche(ex, fiches, catalogue), f = copie(base), m = liste(ex.materiel); Object.assign(f, { cle: ex.cle, catalogue: ex.id, nom: ex.nom_fr, etat: 'brouillon', base: base.nom }); const ge = gesteDe(ex.nom_fr, ex.nom_en); if (ge) f.geste = ge;
  const pr = depuisCatalogue(ex.muscles_principaux); f.muscles = { principaux: pr, secondaires: depuisCatalogue(ex.muscles_secondaires).filter((g) => !pr.includes(g)) };
  const de = f.materiel.find((x) => x.type === 'barre' || x.type === 'halteres');
  if (de && m.includes('Haltères') && de.type === 'barre') { de.type = 'halteres'; if (f.charge?.kg > 40) f.charge.kg = 32; } else if (de && m.includes('Barre') && de.type === 'halteres') { de.type = 'barre'; f.charge.kg = 30; }
  return f;
}
/** Réglages hors écran du studio, acceptés dans une fiche. */
const AUTRES = [{ c: 'jambes.poleHaut', min: -3, max: 3 }, { c: 'camera.azimut', min: -180, max: 360, fixe: true }, { c: 'camera.hauteur', min: -80, max: 89, fixe: true }];
export const REGLES = Object.fromEntries([...GESTE.flatMap((s) => s.l), ...CHARGE.l, ...DROITE.l, ...AUTRES].map((r) => [r.c + (r.c === 'jambes.ecart' ? (r.u === 'm' ? '/pose' : '/libre') : ''), r]));
/** Le côté droit vu comme une fiche : ses mains et ses jambes à la place de celles de la fiche. */
export const vueDroite = (f) => ({ ...f, ...cote(f, '.R') });
const PROPRES = /^droite\.(mains|jambes)\./; // réglages du côté droit qui reprennent ceux des deux côtés
export const regleDe = (f, c) => (PROPRES.test(c) ? regleDe(vueDroite(f), c.slice(7)) : REGLES[c === 'jambes.ecart' ? `${c}/${f.jambes?.mode === 'libre' ? 'libre' : 'pose'}` : c]);
const PIECES = { cle: 1, catalogue: 1, nom: 1, geste: 1, position: 1, etat: 1, base: 1, origine: 1, materiel: 1, muscles: 1 };
/** Explique pourquoi une valeur est refusée, ou ''. */
export function fauteValeur(f, c, v) {
  const num = (a) => Number.isFinite(a), r = regleDe(f, c);
  if (c === 'charge.direction') return Array.isArray(v) && v.length === 2 && v.every(num) && Math.hypot(...v) > 0.01 ? '' : 'charge.direction : [haut, avant], par exemple [0, -1]';
  if (c === 'charge.appui') return Array.isArray(v) && v.length === 2 && v.every(num) ? '' : 'charge.appui : [y, z]';
  if (c === 'equilibre' && ['pieds', 'mains'].includes(v)) return ''; if (!r) return `réglage inconnu : ${c}`;
  if (r.bascule) return typeof v === 'boolean' ? '' : `${c} : true ou false`;
  if (r.options) return r.options.some(([k]) => k === v) || (c === 'charge.resistance' && v === 'poids') ? '' : `${c} : ${r.options.map(([k]) => k || '« »').join(', ')}`;
  const l = Array.isArray(v) ? v : [v]; if (Array.isArray(v) && (r.fixe || v.length < 2 || v.length > 3)) return r.fixe ? `${c} : un seul nombre` : `${c} : un nombre, [départ, arrivée] ou [départ, milieu, arrivée]`;
  return l.every((x) => num(x) && x >= r.min - 1e-9 && x <= r.max + 1e-9) ? '' : `${c} : entre ${r.min} et ${r.max}`;
}
/** Toutes les fautes de forme d'une fiche (import, API, LLM). Vide si la fiche est lisible. */
export function fautes(f) {
  if (!f || typeof f !== 'object' || Array.isArray(f)) return ['Ce n’est pas une fiche d’exercice.']; const l = [], obj = (o) => o && typeof o === 'object' && !Array.isArray(o);
  for (const k of ['nom', 'cle', 'tempo', 'bassin', 'mains', 'jambes', 'muscles']) if (!f[k]) l.push(`Il manque « ${k} » dans la fiche.`);
  for (const k of ['tempo', 'bassin', 'dos', 'mains', 'jambes', 'muscles', 'charge', 'camera', 'droite']) if (f[k] !== undefined && !obj(f[k])) l.push(`« ${k} » doit être un bloc.`); if (l.length) return l;
  if (!/^[a-z0-9-]{2,60}$/.test(f.cle)) l.push('cle : lettres minuscules, chiffres et tirets'); if (typeof f.nom !== 'string' || f.nom.length > 120) l.push('nom : texte de 120 caractères au plus');
  for (const [k, t] of [['geste', 'gestes'], ['position', 'positions']]) if (f[k] && !Object.hasOwn(CARTE[t], f[k])) l.push(`${k} : ${Object.keys(CARTE[t]).join(', ')}`);
  for (const k of ['depart', 'aller', 'arrivee', 'retour']) if (f.tempo[k] === undefined) l.push(`Le rythme « ${k} » est absent.`);
  const va = (o, p) => { for (const [k, v] of Object.entries(o)) { const c = p ? `${p}.${k}` : k; if ((!p && PIECES[k]) || c === 'droite.muscles') continue; if (obj(v)) va(v, c); else { const m = fauteValeur(f, c, v); if (m) l.push(m); } } }; va(f, '');
  for (const [p, M] of [['muscles', f.muscles], ['droite.muscles', f.droite?.muscles]]) for (const k of ['principaux', 'secondaires']) { const m = M?.[k]; if (m !== undefined && !Array.isArray(m)) l.push(`${p}.${k} : une liste`); else for (const x of m || []) if (!connu(x)) l.push(`muscle inconnu « ${x} » : ${Object.keys(GROUPES).join(', ')}`); }
  if (f.materiel !== undefined && !Array.isArray(f.materiel)) l.push('materiel : une liste'); else for (const m of f.materiel || []) {
    if (m?.type === 'machine') { if (m.pieces) { const x = fautePieces(m.pieces); if (x) l.push(x); } else if (!Object.hasOwn(MACHINES, m.cle)) l.push(`machine inconnue « ${m.cle} » : ${Object.keys(MACHINES).join(', ') || 'aucune enregistrée'}`); continue; }
    if (!Object.hasOwn(MATERIEL, m?.type)) { l.push(`matériel inconnu « ${m?.type} » : ${Object.keys(MATERIEL).join(', ')}, machine`); continue; }
    for (const [k, v] of Object.entries(m)) { if (k === 'type') continue; const r = MATERIEL[m.type].champs[k]; if (!r) l.push(`${m.type}.${k} inconnu : ${Object.keys(MATERIEL[m.type].champs).join(', ') || 'aucun réglage'}`); else if (!(Number.isFinite(v) && v >= r[2] && v <= r[3])) l.push(`${m.type}.${k} : entre ${r[2]} et ${r[3]}`); }
  } return [...new Set(l)];
}
/** Écritures courtes acceptées pour le matériel : "halteres", ["barre", "banc"], ou une clé de machine. */
export const litMateriel = (m) => [].concat(m).map((x) => (typeof x !== 'string' ? x : Object.hasOwn(MACHINES, x) ? { type: 'machine', cle: x } : { type: x }));
/** Chemins changés qui ne servent à rien dans cette fiche (par exemple le pli du coude quand les mains tiennent une barre). */
export const sansEffet = (f, chemins) => chemins.filter((c) => { const r = regleDe(f, c); return r?.si && lit(f, c) !== undefined && !r.si(PROPRES.test(c) ? vueDroite(f) : f); });
const TENUS = ['barre', 'halteres', 'machine', 'poulie-haute', 'barre-traction', 'leg-extension', 'elastique', 'sangles', 'barre-guidee', 'landmine', 'poulie', 'kettlebell', 'disque', 'barres-paralleles', 'medecine-ball', 'baton', 'sac-a-dos', 'traineau', 'bobine-andrieu', 'cordes-ondulatoires'], tenus = (f) => (f.materiel || []).map((m) => m.type).filter((t) => TENUS.includes(t));
/** Fiches terminées les plus proches d'une demande, la meilleure d'abord : geste, puis matériel tenu, puis posture. */
export const modeles = (fiches, { geste, position, materiel }) => { const v = materiel && tenus({ materiel }); return fiches.map((f) => ({ f, s: (geste && f.geste === geste ? 6 : 0) + (position && f.position === position ? 2 : 0) + (v?.length && v.some((t) => tenus(f).includes(t)) ? 3 : 0) })).filter((x) => x.s).sort((a, b) => b.s - a.s); };
export const manque = (f) => fautes(f)[0] || '';
