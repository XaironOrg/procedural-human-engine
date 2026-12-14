// Logique du studio sans écran : catalogue, brouillons, modification d'un réglage. Testé dans Node.
import { val } from '../moteur/mouvement.js';
import { depuisCatalogue } from '../moteur/biomeca.js';

export const copie = (o) => JSON.parse(JSON.stringify(o));
export function litCatalogue(texte) {
  const [tete, ...lignes] = texte.replace(/^﻿/, '').trim().split(/\r?\n/), noms = tete.split(';');
  return lignes.map((l) => Object.fromEntries(l.split(';').map((v, i) => [noms[i], v]))).map((e) => ({ ...e, id: +e.id }));
}
export const sansAccent = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export const lit = (f, chemin) => chemin.split('.').reduce((o, k) => o?.[k], f);
export function ecrit(f, chemin, v) { const c = chemin.split('.'), fin = c.pop(); let o = f; for (const k of c) o = o[k] ??= {}; if (v === undefined) delete o[fin]; else o[fin] = v; }
const rond = (v) => Math.round(v * 1e4) / 1e4;
/** Change un réglage dans la position montrée (0 départ, .5 milieu, 1 arrivée). */
export function regle(f, chemin, pose, v) {
  const a = lit(f, chemin); v = rond(v); if (!Array.isArray(a)) return ecrit(f, chemin, v);
  const n = [...a]; if (pose === 0) n[0] = v; else if (pose === 1) n[n.length - 1] = v; else if (n.length === 2) n.splice(1, 0, v); else n[1] = v; ecrit(f, chemin, n);
}
/** Rend un réglage mobile (départ → arrivée) ou fixe. */
export function anime(f, chemin, oui, pose, defaut = 0) { const v = rond(val(lit(f, chemin), pose, defaut)); ecrit(f, chemin, oui ? [v, v] : v); }

const mots = (t) => new Set(sansAccent(t).split(/[^a-z]+/).filter((m) => m.length > 3));
const communs = (a, b) => { const A = new Set(a), B = new Set(b); let n = 0; for (const x of A) if (B.has(x)) n++; return n / Math.max(1, A.size + B.size - n); };
const liste = (t) => (t || '').split(/,\s*/).filter(Boolean);
/** Fiche terminée la plus proche d'un exercice du catalogue : elle sert de point de départ. */
export function proche(ex, fiches, catalogue) {
  let bon; for (const f of fiches) {
    const r = catalogue.find((e) => e.id === f.catalogue); if (!r) continue;
    const s = 3 * communs(liste(ex.muscles_principaux), liste(r.muscles_principaux)) + (ex.mouvement === r.mouvement ? 2.5 : 0) + 2 * communs(liste(ex.materiel), liste(r.materiel)) + 4 * communs(mots(`${ex.nom_fr} ${ex.nom_en}`), mots(`${r.nom_fr} ${r.nom_en}`));
    if (!bon || s > bon.s) bon = { s, f };
  } return bon.f;
}
/** Brouillon : copie de la fiche proche avec les muscles et le matériel du catalogue. Le geste reste à régler. */
export function brouillon(ex, fiches, catalogue) {
  const base = proche(ex, fiches, catalogue), f = copie(base), m = liste(ex.materiel); Object.assign(f, { cle: ex.cle, catalogue: ex.id, nom: ex.nom_fr, etat: 'brouillon', base: base.nom });
  const pr = depuisCatalogue(ex.muscles_principaux); f.muscles = { principaux: pr, secondaires: depuisCatalogue(ex.muscles_secondaires).filter((g) => !pr.includes(g)) };
  const de = f.materiel.find((x) => x.type === 'barre' || x.type === 'halteres');
  if (de && m.includes('Haltères') && de.type === 'barre') { de.type = 'halteres'; if (f.charge?.kg > 40) f.charge.kg = 32; } else if (de && m.includes('Barre') && de.type === 'halteres') { de.type = 'barre'; f.charge.kg = 30; }
  return f;
}
/** Une fiche importée doit avoir ces blocs, sinon on refuse avec une explication. */
export function manque(f) {
  if (!f || typeof f !== 'object') return 'Ce fichier n’est pas une fiche d’exercice.';
  for (const k of ['nom', 'cle', 'tempo', 'bassin', 'mains', 'jambes', 'muscles']) if (!f[k]) return `Il manque « ${k} » dans la fiche.`;
  for (const k of ['depart', 'aller', 'arrivee', 'retour']) if (!(f.tempo[k] >= 0)) return `Le rythme « ${k} » est absent ou faux.`;
  return '';
}
