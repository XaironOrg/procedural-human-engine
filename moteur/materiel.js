// Matériel de salle : dimensions réelles, pièces mobiles et volumes servant au contrôle des collisions.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { V } from './corps.js';
import { val, cote } from './mouvement.js';

const Y = V(0, 1, 0), X = V(1, 0, 0);
/** Disques en fonte : [kg, rayon, épaisseur] (m). */
export const DISQUES = [[20, 0.225, 0.042], [10, 0.1625, 0.032], [5, 0.114, 0.026], [2.5, 0.095, 0.02], [1.25, 0.08, 0.015]];
export const BARRE = { kg: 20, longueur: 2.2, entreBagues: 1.31, tige: 0.014, manchon: 0.025 };
export function disquesPour(kg) { let r = (kg - BARRE.kg) / 2; const l = []; for (const d of DISQUES) while (r >= d[0] - 1e-6) { l.push(d); r -= d[0]; } return { liste: l, reste: Math.round(r * 100) / 100 }; }

/** Ce que l'on peut poser dans une fiche (utilisé par le studio). Chaque champ : [nom, valeur de départ, min, max, pas]. */
export const MATERIEL = {
  barre: { nom: 'Barre olympique 20 kg et disques', champs: {} },
  halteres: { nom: 'Haltères', champs: {} },
  banc: { nom: 'Banc réglable', champs: { y: ['Hauteur', 0.45, 0.35, 0.6, 0.01], z: ['Charnière (avant/arrière)', 0.05, -1, 1, 0.01], dossier: ['Longueur du dossier', 0.8, 0.4, 1.3, 0.01], assise: ['Longueur de l’assise', 0.34, 0.2, 0.6, 0.01], angle: ['Inclinaison (°)', 0, 0, 90, 1] } },
  'supports-banc': { nom: 'Supports de développé couché', champs: { z: ['Position', -0.55, -1.5, 1, 0.01], y: ['Hauteur des crochets', 1.02, 0.7, 1.4, 0.01] } },
  'barre-traction': { nom: 'Barre de traction', champs: { y: ['Hauteur', 2.25, 1.8, 2.6, 0.01], z: ['Position', 0, -1, 1, 0.01] } },
  'poulie-haute': { nom: 'Poulie haute assise', champs: { poulieY: ['Hauteur de la poulie', 2.25, 1.6, 2.5, 0.01], poulieZ: ['Position de la poulie', 0.3, -0.5, 1, 0.01], siegeY: ['Hauteur du siège', 0.5, 0.35, 0.65, 0.01], calesY: ['Hauteur des boudins', 0.7, 0.5, 0.9, 0.01], calesZ: ['Position des boudins', 0.3, 0, 0.7, 0.01] } },
  'leg-extension': { nom: 'Machine leg extension', champs: { siegeY: ['Hauteur du siège', 0.55, 0.45, 0.75, 0.01], dossierZ: ['Position du dossier', -0.1, -0.6, 0.3, 0.01], bord: ['Bord avant du siège', 0.35, 0, 0.8, 0.01], boudin: ['Hauteur du boudin au-dessus de la cheville', 0.06, 0, 0.2, 0.01] } },
  elastique: { nom: 'Élastique de résistance', champs: { x: ['Décalage latéral de l’ancre', 0, -1.5, 1.5, 0.01], y: ['Hauteur de l’ancre', 0.1, 0, 2.5, 0.01], z: ['Position de l’ancre', 0.5, -1.5, 1.5, 0.01] } },
  sangles: { nom: 'Sangles de suspension', champs: { y: ['Hauteur d’ancrage', 2.35, 1.6, 3, 0.01], z: ['Position d’ancrage', 0.4, -1.5, 1.5, 0.01], longueur: ['Longueur du brin haut', 0.55, 0.1, 1.5, 0.01] } },
  'barre-guidee': { nom: 'Barre guidée (Smith)', champs: { z: ['Position du cadre', 0.15, -1.5, 1.5, 0.01], hauteur: ['Hauteur du cadre', 2.15, 1.7, 2.5, 0.01], angle: ['Inclinaison des rails (°)', 0, -12, 12, 1] } },
  landmine: { nom: 'Support landmine et barre', champs: { x: ['Décalage latéral du pivot', 0, -1, 1, 0.01], z: ['Position du pivot au sol', -1.2, -2.5, 2.5, 0.01] } },
  poulie: { nom: 'Poulie réglable', champs: { x: ['Décalage latéral', 0, -1.5, 1.5, 0.01], y: ['Hauteur de la poulie', 1.2, 0.15, 2.4, 0.01], z: ['Position de la poulie', 1.1, -2, 2, 0.01] } },
  kettlebell: { nom: 'Kettlebell', champs: {} },
  caisson: { nom: 'Caisson', champs: { y: ['Hauteur', 0.4, 0.05, 1, 0.01], z: ['Position', 0.4, -1.5, 1.5, 0.01], largeur: ['Largeur', 0.6, 0.25, 1.2, 0.01], profondeur: ['Profondeur', 0.5, 0.25, 1.2, 0.01] } },
  disque: { nom: 'Disque de musculation', champs: {} },
  chaise: { nom: 'Chaise', champs: { y: ['Hauteur d’assise', 0.46, 0.3, 0.65, 0.01], z: ['Position', -0.05, -1.5, 1.5, 0.01] } },
  mur: { nom: 'Mur d’appui', champs: { z: ['Position du mur', -0.35, -2.5, 2.5, 0.01], largeur: ['Largeur', 2, 0.8, 4, 0.05], hauteur: ['Hauteur', 2.4, 1.2, 3, 0.05] } },
  'rack-squat': { nom: 'Rack à squat', champs: { z: ['Position des montants', 0.25, -1.5, 1.5, 0.01], y: ['Hauteur des sécurités', 0.75, 0.3, 1.6, 0.01], hauteur: ['Hauteur de la cage', 2.15, 1.7, 2.5, 0.05] } },
  'barres-paralleles': { nom: 'Barres parallèles', champs: { y: ['Hauteur des barres', 1.25, 0.8, 1.7, 0.01], ecart: ['Écartement des barres', 0.56, 0.38, 0.75, 0.01], z: ['Position', 0, -1.5, 1.5, 0.01] } },
  'swiss-ball': { nom: 'Swiss ball', champs: { r: ['Rayon du ballon', 0.32, 0.2, 0.45, 0.01], y: ['Hauteur du centre', 0.32, 0.2, 1.2, 0.01], z: ['Position', 0.3, -1.5, 1.5, 0.01] } },
  'medecine-ball': { nom: 'Médecine-ball', champs: { r: ['Rayon', 0.13, 0.08, 0.22, 0.01] } },
  baton: { nom: 'Bâton de mobilité', champs: { l: ['Longueur', 1.4, 0.6, 2, 0.05] } },
  poteau: { nom: 'Poteau d’appui', champs: { x: ['Position latérale', 0.45, -1.5, 1.5, 0.01], z: ['Position avant/arrière', 0.2, -1.5, 1.5, 0.01], hauteur: ['Hauteur', 2.2, 1.2, 2.8, 0.05] } },
  serviette: { nom: 'Serviette', champs: { y: ['Hauteur d’ancrage', 1.2, 0, 2.4, 0.01], z: ['Position', 0.6, -1.5, 1.5, 0.01] } },
  'disques-glissants': { nom: 'Disques glissants', champs: {} },
  'rouleau-massage': { nom: 'Rouleau de massage', champs: { y: ['Hauteur', 0.075, 0.04, 0.6, 0.005], z: ['Position', -0.1, -1.5, 1.5, 0.01], r: ['Rayon', 0.075, 0.04, 0.12, 0.005] } },
  'sac-a-dos': { nom: 'Sac à dos lesté', champs: {} },
  traineau: { nom: 'Traîneau de poussée / tirage', champs: { z: ['Position', 0.9, -2, 2, 0.01] } },
  'bobine-andrieu': { nom: 'Bobine Andrieu', champs: {} },
  'cordes-ondulatoires': { nom: 'Cordes ondulatoires', champs: { z: ['Position de l’ancre', 2, 0.5, 3.5, 0.05] } },
};

/** Correspondance entre les libellés du catalogue (hors « Poids du corps ») et les clés du moteur (MATERIEL, MACHINES ou 'machine'). */
export const CATALOGUE_MATERIEL = {
  Banc: 'banc',
  Barre: 'barre',
  'Barre de traction': 'barre-traction',
  'Barres parallèles': 'barres-paralleles',
  'Bobine Andrieu': 'bobine-andrieu',
  Bâton: 'baton',
  Caisson: 'caisson',
  Chaise: 'chaise',
  'Cordes ondulatoires': 'cordes-ondulatoires',
  'Disque de musculation': 'disque',
  'Disques glissants': 'disques-glissants',
  Haltères: 'halteres',
  Kettlebell: 'kettlebell',
  Machine: 'machine',
  Mur: 'mur',
  'Médecine-ball': 'medecine-ball',
  Poteau: 'poteau',
  Poulie: 'poulie',
  'Rack à squat': 'rack-squat',
  'Rouleau de massage': 'rouleau-massage',
  'Sac à dos': 'sac-a-dos',
  'Sangles de suspension': 'sangles',
  Serviette: 'serviette',
  'Support landmine': 'landmine',
  'Swiss ball': 'swiss-ball',
  Traîneau: 'traineau',
  Vélo: 'velo',
  Élastique: 'elastique',
};

/** Machines décrites par leurs pièces (dossier machines/), remplies au chargement : clé -> { cle, nom, pieces }. */
export const MACHINES = {};

function lisse(g) { // normales lissées sauf aux arêtes vives
  const P = g.attributes.position, N = g.attributes.normal, m = new Map(), k = (i) => [P.getX(i), P.getY(i), P.getZ(i)].map((v) => Math.round(v * 2e4)).join();
  for (let i = 0; i < P.count; i++) { const c = k(i); m.has(c) || m.set(c, []); m.get(c).push(i); }
  const n = []; for (let i = 0; i < P.count; i++) { const a = V(N.getX(i), N.getY(i), N.getZ(i)), s = V(0, 0, 0); for (const j of m.get(k(i))) { const b = V(N.getX(j), N.getY(j), N.getZ(j)); if (a.dot(b) > 0.8) s.add(b); } s.normalize(); n.push(s.x, s.y, s.z); }
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); return g;
}
const tourne = (profil, seg) => { const g = new THREE.LatheGeometry(profil.map(([a, b]) => new THREE.Vector2(a, b)), seg).toNonIndexed(); g.computeVertexNormals(); return lisse(g).rotateZ(Math.PI / 2); }; // axe du cylindre = x
const cylindre = (r, l, b = 0.0015, seg = 40) => tourne([[0, -l / 2], [r - b, -l / 2], [r, -l / 2 + b], [r, l / 2 - b], [r - b, l / 2], [0, l / 2]], seg);
const disque = (R, e) => { e /= 2; return tourne([[0.0255, -e], [0.04, -e], [0.044, -e + 0.003], [R * 0.4, -e * 0.62], [R * 0.8, -e * 0.62], [R * 0.86, -e], [R - 0.005, -e], [R, -e + 0.005], [R, e - 0.005], [R - 0.005, e], [R * 0.86, e], [R * 0.8, e * 0.62], [R * 0.4, e * 0.62], [0.044, e - 0.003], [0.04, e], [0.0255, e]], 80); };
/** Tend un cylindre unitaire (non solide) entre a et b en évitant toute division par zéro. */
const tend = (o, a, b) => { const d = a.distanceTo(b); if (d > 1e-4) { o.visible = true; o.position.copy(a).lerp(b, 0.5); o.scale.x = d; o.quaternion.setFromUnitVectors(X, b.clone().sub(a).divideScalar(d)); } else o.visible = false; };

export const materiaux = () => {
  const m = (color, roughness, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  return { mousse: m('#3c4046', 0.78), cadre: m('#727880', 0.46, 0.35), caoutchouc: m('#26292d', 0.85), acier: m('#c8ccd0', 0.26, 0.88), fonte: m('#32363b', 0.68, 0.22), cable: m('#1f2328', 0.55, 0.15), elastique: m('#2c6b9e', 0.78), sangle: m('#c9971e', 0.82), ballon: m('#3a6e7c', 0.65) };
};

const milieu = (k) => (e) => e.cotes['.L'][k].clone().lerp(e.cotes['.R'][k], 0.5);
export const ciblePrise = (e, f) => (e.tient.length === 1 ? e.cotes[e.tient[0]].prise : f.charge?.sur === 'mains' && e.tient.length >= 2 ? milieu('prise')(e) : e.charge);
/** Ce qu'une pièce de machine peut suivre. */
export const CIBLES = { charge: (e) => e.charge.clone(), mains: milieu('prise'), coudes: milieu('coude'), pieds: milieu('avantPied'), chevilles: milieu('cheville'), genoux: milieu('genou') };
export const FORMES = { boite: ['p', 'd'], coussin: ['p', 'd'], tube: ['a', 'b'], rouleau: ['p'], disque: ['p'], poulie: ['p'], pile: ['p'], cable: ['a'] };
export const MATIERES = ['mousse', 'cadre', 'caoutchouc', 'acier', 'fonte', 'cable', 'elastique', 'sangle', 'ballon'];
const CHAMPS = ['forme', 'nom', 'matiere', 'p', 'd', 'a', 'b', 'r', 'l', 'h', 'angle', 'miroir', 'appui', 'tenu', 'decor', 'suit', 'pivot', 'cible'];
/** Première faute trouvée dans une liste de pièces, ou '' si tout est lisible. */
export function fautePieces(pieces) {
  if (!Array.isArray(pieces) || !pieces.length) return 'aucune pièce'; if (pieces.length > 80) return '80 pièces au maximum';
  const trois = (a) => Array.isArray(a) && a.length === 3 && a.every((v) => Number.isFinite(v) && Math.abs(v) <= 4);
  for (const [i, q] of pieces.entries()) {
    const ou = `pièce ${i + 1}`; if (!q || typeof q !== 'object' || !Object.hasOwn(FORMES, q.forme)) return `${ou} : forme inconnue (${Object.keys(FORMES).join(', ')})`;
    for (const k of Object.keys(q)) if (!CHAMPS.includes(k)) return `${ou} : champ inconnu « ${k} »`;
    for (const k of FORMES[q.forme]) if (!trois(q[k])) return `${ou} (${q.forme}) : « ${k} » doit être [x, y, z] en mètres`;
    if (q.d && q.d.some((v) => v < 0.004)) return `${ou} : dimensions trop petites`; for (const k of ['r', 'l', 'h']) if (q[k] !== undefined && !(q[k] > 0.002 && q[k] <= 4)) return `${ou} : « ${k} » doit être entre 0,002 et 4 m`;
    if (q.angle !== undefined && !Number.isFinite(q.angle)) return `${ou} : « angle » doit être un nombre de degrés`; if (q.matiere && !MATIERES.includes(q.matiere)) return `${ou} : matière inconnue (${MATIERES.join(', ')})`;
    for (const k of ['suit', 'cible']) if (q[k] && !Object.hasOwn(CIBLES, q[k])) return `${ou} : « ${k} » vaut ${Object.keys(CIBLES).join(', ')}`; if (q.pivot && !(Array.isArray(q.pivot) && q.pivot.length === 2 && q.pivot.every(Number.isFinite))) return `${ou} : « pivot » doit être [y, z]`;
  } return '';
}

export class Materiel {
  constructor(fiche, mats = materiaux()) {
    this.f = fiche; this.m = mats; this.groupe = new THREE.Group(); this.solides = []; this.mobiles = []; this.alertes = []; this.depart = {};
    for (const o of fiche.materiel || []) { if (o.type === 'machine') { this.machine(o); continue; } const c = {}; for (const [k, v] of Object.entries(MATERIEL[o.type]?.champs || {})) c[k] = o[k] ?? v[1]; const fn = this[o.type]; if (MATERIEL[o.type] && fn) fn.call(this, c); else this.alertes.push(`Matériel inconnu : ${o.type}`); }
  }
  piece(geo, mat, pos, parent = this.groupe) { const o = new THREE.Mesh(geo, this.m[mat]); o.position.copy(pos); o.castShadow = o.receiveShadow = true; parent.add(o); return o; }
  /** Boîte arrondie ; `nom` la rend solide pour le contrôle, `appui` exige que le corps la touche. */
  boite(d, mat, pos, { parent, nom, appui, tol = mat === 'mousse' ? 0.035 : 0.015, r = 0.006, rx = 0 } = {}) {
    const o = this.piece(new RoundedBoxGeometry(...d, 4, Math.min(r, Math.min(...d) / 2.05)), mat, pos, parent); o.rotation.x = rx; if (nom) this.solides.push({ o, forme: 'boite', d: d.map((v) => v / 2), nom, appui, tol }); return o;
  }
  rond(r, l, mat, pos, { parent, nom, appui, tol = mat === 'mousse' ? 0.035 : 0.015, b, tenu } = {}) {
    const o = this.piece(cylindre(r, l, b), mat, pos, parent); if (nom) this.solides.push({ o, forme: 'cylindre', r, l: l / 2, nom, appui, tol, tenu }); return o;
  }
  boule(r, mat, pos, { parent, nom, appui, tol = 0.025, tenu } = {}) {
    const o = this.piece(new THREE.SphereGeometry(r, 24, 18), mat, pos, parent); if (nom) this.solides.push({ o, forme: 'sphere', r, nom, appui, tol, tenu }); return o;
  }
  tube(a, b, r, mat, opt) { const o = this.rond(r, a.distanceTo(b), mat, a.clone().lerp(b, 0.5), opt); o.quaternion.setFromUnitVectors(X, b.clone().sub(a).normalize()); return o; }
  pied(x, z) { this.boite([0.066, 0.022, 0.05], 'caoutchouc', V(x, 0.011, z), { r: 0.004 }); }

  barre() {
    const g = new THREE.Group(), kg = this.f.charge?.kg || BARRE.kg, { liste, reste } = disquesPour(kg); this.groupe.add(g); if (reste) this.alertes.push(`${kg} kg : impossible à charger avec des disques standard (reste ${reste} kg par côté)`);
    const dos = this.f.charge?.sur === 'dos', o = { parent: g, nom: 'la barre', tenu: true, tol: dos ? 0.03 : 0.015 }; this.rond(BARRE.tige, 1.36, 'acier', V(0, 0, 0), o);
    for (const s of [-1, 1]) {
      this.rond(0.038, 0.018, 'acier', V(s * 0.664, 0, 0), { parent: g, b: 0.004 }); this.rond(BARRE.manchon, 0.425, 'acier', V(s * 0.8875, 0, 0), { parent: g });
      let x = 0.675; for (const [, R, e] of liste) { const d = this.piece(disque(R, e), 'fonte', V(s * (x + e / 2), 0, 0), g); this.solides.push({ o: d, forme: 'cylindre', r: R, l: e / 2, nom: 'un disque', tol: 0.005 }); x += e + 0.001; }
      if (liste.length) this.rond(0.036, 0.026, 'cadre', V(s * (x + 0.014), 0, 0), { parent: g, b: 0.004 });
    }
    this.mobiles.push((e) => g.position.copy(e.charge));
  }
  halteres() {
    const kg = (this.f.charge?.kg || 16) / 2, tete = Math.max(0.3, (kg - 0.7) / 2), r = Math.cbrt(tete / 6200 / (1.1 * Math.PI)), l = 1.1 * r;
    for (const [c, s] of [['.L', 1], ['.R', -1]]) {
      if (!cote(this.f, c).tient) continue; // main libre : pas d'haltère
      const g = new THREE.Group(); this.groupe.add(g); this.rond(0.014, 0.15, 'acier', V(0, 0, 0), { parent: g, nom: 'un haltère', tenu: true });
      for (const t of [-1, 1]) { this.rond(0.024, 0.012, 'acier', V(t * 0.068, 0, 0), { parent: g, b: 0.003 }); this.rond(r, l, 'fonte', V(t * (0.073 + l / 2), 0, 0), { parent: g, b: 0.006, nom: 'un haltère', tol: 0.02, tenu: true }); }
      this.mobiles.push((e) => { const k = e.cotes[c]; g.position.copy(k.prise); g.quaternion.setFromUnitVectors(X, k.axePrise.clone().multiplyScalar(s)); });
    }
  }
  banc({ y, z, dossier, assise, angle }) {
    const a = THREE.MathUtils.degToRad(angle), E = 0.062, L = 0.3;
    this.boite([L, E, assise], 'mousse', V(0, y - E / 2, z + assise / 2 + 0.004), { r: 0.024, nom: 'l’assise du banc', appui: true }); this.boite([0.27, 0.014, assise - 0.03], 'cadre', V(0, y - 0.068, z + assise / 2));
    const g = new THREE.Group(); g.position.set(0, y, z); g.rotation.x = a; this.groupe.add(g);
    this.boite([L, E, dossier], 'mousse', V(0, -E / 2, -dossier / 2 - 0.004), { parent: g, r: 0.024, nom: 'le dossier du banc', appui: true }); this.boite([0.27, 0.014, dossier - 0.04], 'cadre', V(0, -0.068, -dossier / 2), { parent: g });
    const z0 = z - 0.62, z1 = z + assise - 0.1, yc = y - 0.104;
    this.boite([0.06, 0.06, z1 - z0 + 0.06], 'cadre', V(0, yc, (z0 + z1) / 2)); for (const q of [z0, z1]) { this.boite([0.06, yc - 0.03, 0.06], 'cadre', V(0, yc / 2 + 0.02, q)); this.boite([0.46, 0.05, 0.06], 'cadre', V(0, 0.037, q), { nom: 'le pied du banc' }); for (const s of [-1, 1]) this.pied(s * 0.2, q); }
    if (angle > 5) { const t = V(0, -0.07, -dossier * 0.6).applyAxisAngle(X, a).add(V(0, y, z)); this.tube(V(0, yc, Math.max(z0, t.z - 0.05)), t, 0.016, 'acier'); }
  }
  'supports-banc'({ z, y }) {
    this.boite([1.12, 0.06, 0.06], 'cadre', V(0, 0.346, z));
    for (const s of [-1, 1]) { const x = s * 0.53; this.boite([0.06, y + 0.12, 0.06], 'cadre', V(x, (y + 0.12) / 2 + 0.02, z), { nom: 'les supports' }); this.boite([0.06, 0.05, 0.52], 'cadre', V(x, 0.037, z + 0.08)); for (const q of [-0.16, 0.32]) this.pied(x, z + q); this.boite([0.03, 0.02, 0.1], 'cadre', V(x, y, z + 0.075)); this.boite([0.03, 0.065, 0.016], 'cadre', V(x, y + 0.025, z + 0.122)); }
  }
  'barre-traction'({ y, z }) {
    const zz = z + 0.75; this.tube(V(-0.62, y, z), V(0.62, y, z), 0.014, 'acier', { nom: 'la barre de traction', tenu: true });
    for (const s of [-1, 1]) { const x = s * 0.62; this.boite([0.07, y + 0.1, 0.07], 'cadre', V(x, (y + 0.1) / 2 + 0.02, zz), { nom: 'un montant' }); this.boite([0.05, 0.05, 0.8], 'cadre', V(x, y, z + 0.38)); this.boite([0.07, 0.05, 1.1], 'cadre', V(x, 0.037, zz - 0.2)); this.pied(x, zz + 0.3); this.pied(x, zz - 0.7); }
    this.boite([1.24, 0.07, 0.07], 'cadre', V(0, y + 0.06, zz));
  }
  pile(x, z, h, n, pris) { // pile de poids guidée : les plaques choisies montent avec le câble
    const e = 0.028, g = new THREE.Group(); this.groupe.add(g); g.position.set(x, 0.12, z);
    for (let i = 0; i < n; i++) { const haut = i >= n - pris; const o = this.boite([0.19, e - 0.004, 0.1], 'fonte', V(0, (i + 0.5) * e, 0), { parent: g, r: 0.003 }); if (haut) this.mobiles.push((et) => { o.position.y = (i + 0.5) * e + (et.course || 0); }); }
    for (const s of [-1, 1]) this.tube(V(x + s * 0.07, 0.1, z), V(x + s * 0.07, h, z), 0.008, 'acier');
  }
  'poulie-haute'({ poulieY, poulieZ, siegeY, calesY, calesZ }) {
    const zt = poulieZ + 0.62, kg = this.f.charge?.kg || 50, haut = poulieY + 0.1;
    this.boite([0.34, 0.06, 0.3], 'mousse', V(0, siegeY - 0.03, 0), { r: 0.024, nom: 'le siège', appui: true }); this.boite([0.06, siegeY - 0.09, 0.06], 'cadre', V(0, (siegeY - 0.06) / 2, 0)); this.boite([0.07, 0.05, zt + 0.3], 'cadre', V(0, 0.037, zt / 2 - 0.1), { nom: 'le rail au sol' }); this.boite([0.6, 0.05, 0.07], 'cadre', V(0, 0.037, -0.22)); this.boite([0.6, 0.05, 0.07], 'cadre', V(0, 0.037, zt));
    this.boite([0.07, calesY + 0.1, 0.05], 'cadre', V(0, (calesY + 0.1) / 2, calesZ + 0.17)); this.boite([0.05, 0.05, 0.17], 'cadre', V(0, calesY + 0.065, calesZ + 0.085)); this.tube(V(-0.27, calesY + 0.065, calesZ), V(0.27, calesY + 0.065, calesZ), 0.014, 'acier'); for (const s of [-1, 1]) this.rond(0.055, 0.2, 'mousse', V(s * 0.16, calesY + 0.065, calesZ), { nom: 'les boudins de cuisses', appui: true, b: 0.015 });
    for (const s of [-1, 1]) this.boite([0.05, haut, 0.06], 'cadre', V(s * 0.16, haut / 2 + 0.03, zt), { nom: 'un montant' });
    this.boite([0.38, 0.06, 0.07], 'cadre', V(0, haut, zt)); this.boite([0.06, 0.06, zt - poulieZ + 0.1], 'cadre', V(0, haut, (zt + poulieZ) / 2)); this.rond(0.05, 0.022, 'caoutchouc', V(0, poulieY, poulieZ - 0.05)); this.rond(0.05, 0.022, 'caoutchouc', V(0, poulieY, zt - 0.02));
    this.pile(0, zt, haut, 16, Math.max(1, Math.min(16, Math.round(kg / 5)))); this.tube(V(0, poulieY + 0.05, poulieZ - 0.05), V(0, poulieY + 0.05, zt), 0.003, 'cable');
    // barre large coudée : partie droite au centre, poignées légèrement tombantes
    const g = new THREE.Group(); this.groupe.add(g); this.tube(V(-0.3, 0, 0), V(0.3, 0, 0), 0.014, 'acier', { parent: g, nom: 'la barre', tenu: true }); for (const s of [-1, 1]) this.tube(V(s * 0.3, 0, 0), V(s * 0.6, -0.0, 0), 0.0145, 'caoutchouc', { parent: g, nom: 'la barre', tenu: true });
    this.tube(V(0, 0, 0), V(0, 0.07, 0), 0.008, 'acier', { parent: g });
    const cable = this.piece(cylindre(0.003, 1), 'cable', V(0, 0, 0)), p0 = V(0, poulieY, poulieZ - 0.1), cpile = this.piece(cylindre(0.003, 1), 'cable', V(0, 0, 0));
    this.cablePoint = p0; this.mobiles.unshift((e) => { const a = e.charge.clone(), dir = p0.clone().sub(a).normalize(); g.position.copy(a); g.quaternion.setFromUnitVectors(Y, V(0, dir.y, dir.z).normalize()); a.addScaledVector(dir, 0.07); this.depart.cable ??= a.distanceTo(p0); e.course = Math.max(0, a.distanceTo(p0) - this.depart.cable); tend(cable, a, p0); tend(cpile, V(0, 0.12 + 16 * 0.028 + e.course, zt), V(0, poulieY, zt)); });
  }
  'leg-extension'({ siegeY, dossierZ, bord, boudin }) {
    const zs = (dossierZ + bord) / 2, l = bord - dossierZ, kg = this.f.charge?.kg || 40;
    this.boite([0.42, 0.075, l], 'mousse', V(0, siegeY - 0.0375, zs), { r: 0.03, nom: 'le siège', appui: true }); this.boite([0.36, 0.03, l - 0.04], 'cadre', V(0, siegeY - 0.09, zs));
    const a = THREE.MathUtils.degToRad(-12); this.boite([0.4, 0.66, 0.07], 'mousse', V(0, siegeY + 0.36, dossierZ - 0.035 - 0.075), { r: 0.03, nom: 'le dossier', appui: true, rx: a });
    for (const z of [dossierZ + 0.02, bord - 0.12]) { this.boite([0.07, siegeY - 0.12, 0.07], 'cadre', V(0, (siegeY - 0.1) / 2, z)); } this.boite([0.62, 0.05, 0.07], 'cadre', V(0, 0.037, bord - 0.12)); this.boite([0.07, 0.05, l + 0.5], 'cadre', V(0, 0.037, zs - 0.25)); this.boite([0.07, 0.5, 0.05], 'cadre', V(0, siegeY + 0.1, dossierZ - 0.16));
    for (const s of [-1, 1]) { const x = s * 0.29, z = val(this.f.mains.z, 0), y = val(this.f.mains.y, 0); this.tube(V(x, y, z - 0.09), V(x, y, z + 0.09), 0.014, 'caoutchouc', { nom: 'une poignée', tenu: true }); this.tube(V(x, y, z - 0.08), V(s * 0.17, siegeY - 0.09, z - 0.08), 0.013, 'acier'); }
    const zp = dossierZ - 0.5, xp = -0.1; for (const s of [-1, 1]) this.boite([0.05, 1.35, 0.06], 'cadre', V(xp + s * 0.14, 0.7, zp)); this.boite([0.33, 0.06, 0.06], 'cadre', V(xp, 1.38, zp)); this.boite([0.4, 0.05, 0.3], 'cadre', V(xp, 0.037, zp)); this.pile(xp, zp, 1.36, 16, Math.max(1, Math.min(16, Math.round(kg / 5))));
    // bras mobile : son axe est celui du genou, le boudin reste devant le tibia
    const bras = new THREE.Group(); this.groupe.add(bras); const R = 0.05, roul = this.rond(R, 0.36, 'mousse', V(0, 0, 0), { parent: bras, nom: 'le boudin', appui: true, b: 0.014 }), barreau = this.piece(cylindre(0.013, 0.62), 'acier', V(-0.06, 0, 0), bras), levier = this.boite([0.03, 1, 0.05], 'cadre', V(-0.35, 0, 0), { parent: bras }), axe = this.piece(cylindre(0.06, 0.05), 'cadre', V(-0.35, 0, 0), bras), moyeu = this.piece(cylindre(0.035, 0.2), 'acier', V(-0.3, 0, 0), bras); this.boite([0.2, 0.06, 0.06], 'cadre', V(-0.25, siegeY - 0.11, bord - 0.12));
    this.mobiles.push((e) => { const k = e.cotes['.L'], g = k.genou, t = k.cheville.clone().sub(g).setX(0), lg = t.length(); t.normalize(); const n = V(0, t.z, -t.y).multiplyScalar(-1); if (n.z < 0 && t.y < -0.2) n.negate(); if (t.y >= -0.2 && n.y < 0) n.negate();
      const d = lg - boudin, m = V(0, g.y, g.z), c = m.clone().addScaledVector(t, d).addScaledVector(n, R + 0.045); roul.position.copy(c); barreau.position.set(-0.06, c.y, c.z); axe.position.set(-0.35, m.y, m.z); moyeu.position.set(-0.32, m.y, m.z);
      const v = c.clone().sub(m); levier.position.set(-0.35, (c.y + m.y) / 2, (c.z + m.z) / 2); levier.scale.y = v.length() + 0.04; levier.rotation.x = Math.atan2(v.z, v.y); const an = Math.atan2(t.z, -t.y); this.depart.tibia ??= an; e.course = Math.max(0, an - this.depart.tibia) * 0.2; });
  }
  elastique({ x, y, z }) {
    const p0 = V(x, y, z); this.cablePoint ??= p0;
    this.rond(0.035, 0.025, 'acier', p0, { b: 0.005 });
    const mains = ['.L', '.R'].filter((c) => cote(this.f, c).tient);
    const attacheMains = this.f.mains.mode !== 'paume' && mains.length > 0;
    const cibles = attacheMains ? mains : ['.L', '.R'];
    const brins = cibles.map((c) => ({ c, brin: this.piece(cylindre(0.008, 1), 'elastique', V(0, 0, 0)), poignee: this.rond(0.014, 0.12, 'caoutchouc', V(0, 0, 0), { nom: attacheMains ? 'la poignée de l’élastique' : 'la sangle de cheville de l’élastique', tenu: attacheMains, tol: 0.025 }) }));
    this.mobiles.push((e) => {
      for (const { c, brin, poignee } of brins) {
        const k = e.cotes[c], pt = attacheMains ? k.prise : k.cheville;
        poignee.position.copy(pt);
        if (attacheMains) poignee.quaternion.setFromUnitVectors(X, k.axePrise.clone().normalize());
        tend(brin, p0, pt);
      }
    });
  }
  sangles({ y, z, longueur }) {
    const p0 = V(0, y, z); this.cablePoint ??= p0;
    this.rond(0.04, 0.03, 'acier', p0, { b: 0.005 });
    const brinHaut = this.piece(cylindre(0.014, 1), 'sangle', V(0, 0, 0));
    const boucle = this.rond(0.026, 0.02, 'acier', p0, { b: 0.004 });
    const mains = ['.L', '.R'].filter((c) => cote(this.f, c).tient);
    const attacheMains = this.f.mains.mode !== 'paume' && mains.length > 0;
    const cibles = attacheMains ? mains : ['.L', '.R'];
    const brins = cibles.map((c) => ({ c, brin: this.piece(cylindre(0.011, 1), 'sangle', V(0, 0, 0)), poignee: this.rond(0.015, 0.13, 'caoutchouc', V(0, 0, 0), { nom: attacheMains ? 'une poignée de sangle' : 'un étrier de pied', tenu: attacheMains, tol: 0.025 }) }));
    this.mobiles.push((e) => {
      const mid = V(0, 0, 0);
      for (const { c } of brins) mid.add(attacheMains ? e.cotes[c].prise : e.cotes[c].cheville);
      mid.divideScalar(brins.length);
      const vers = mid.clone().sub(p0), dist = vers.length();
      const l = dist > longueur + 0.05 ? longueur : Math.max(0.05, dist * 0.45);
      const pSplit = dist > 1e-4 ? p0.clone().addScaledVector(vers.divideScalar(dist), l) : p0.clone().add(V(0, -l, 0));
      boucle.position.copy(pSplit);
      tend(brinHaut, p0, pSplit);
      for (const { c, brin, poignee } of brins) {
        const k = e.cotes[c], pt = attacheMains ? k.prise : k.cheville;
        poignee.position.copy(pt);
        if (attacheMains) poignee.quaternion.setFromUnitVectors(X, k.axePrise.clone().normalize());
        tend(brin, pSplit, pt);
      }
    });
  }
  'barre-guidee'({ z, hauteur, angle }) {
    const a = THREE.MathUtils.degToRad(angle), dy = Math.sin(a) * hauteur, dz = Math.cos(a) * hauteur;
    const pRail = V(0, 0.08, z), dirRail = V(0, Math.cos(a), Math.sin(a)).normalize();
    const kg = this.f.charge?.kg || BARRE.kg, { liste, reste } = disquesPour(kg);
    if (kg >= BARRE.kg && reste) this.alertes.push(`${kg} kg : impossible à charger avec des disques standard (reste ${reste} kg par côté)`);
    for (const s of [-1, 1]) {
      const x = s * 0.72, xr = s * 0.64;
      this.boite([0.07, 0.05, 1.15], 'cadre', V(x, 0.037, z));
      this.pied(x, z - 0.5); this.pied(x, z + 0.5);
      this.boite([0.06, hauteur, 0.06], 'cadre', V(x, hauteur / 2 + 0.03, z - 0.35));
      this.boite([0.06, 0.06, 0.65], 'cadre', V(x, hauteur + 0.03, z - 0.05));
      this.tube(V(xr, 0.08, z), V(xr, 0.08 + dz, z + dy), 0.015, 'acier');
    }
    this.boite([1.51, 0.06, 0.07], 'cadre', V(0, hauteur + 0.03, z - 0.35));
    this.boite([1.51, 0.06, 0.07], 'cadre', V(0, hauteur + 0.03, z + 0.25));
    const g = new THREE.Group(); this.groupe.add(g);
    const dos = this.f.charge?.sur === 'dos';
    this.rond(BARRE.tige, 1.48, 'acier', V(0, 0, 0), { parent: g, nom: 'la barre', tenu: true, tol: dos ? 0.03 : 0.015 });
    for (const s of [-1, 1]) {
      this.boite([0.07, 0.14, 0.07], 'cadre', V(s * 0.64, 0, 0), { parent: g, r: 0.008 });
      this.rond(0.032, 0.02, 'acier', V(s * 0.74, 0, 0), { parent: g, b: 0.004 });
      this.rond(BARRE.manchon, 0.38, 'acier', V(s * 0.94, 0, 0), { parent: g });
      let x = 0.76; for (const [, R, e] of liste) { const d = this.piece(disque(R, e), 'fonte', V(s * (x + e / 2), 0, 0), g); this.solides.push({ o: d, forme: 'cylindre', r: R, l: e / 2, nom: 'un disque', tol: 0.005 }); x += e + 0.001; }
      if (liste.length) this.rond(0.036, 0.026, 'cadre', V(s * (x + 0.014), 0, 0), { parent: g, b: 0.004 });
    }
    this.mobiles.push((e) => {
      const s = THREE.MathUtils.clamp(e.charge.clone().sub(pRail).dot(dirRail), 0, hauteur);
      g.position.copy(pRail).addScaledVector(dirRail, s);
    });
  }
  landmine({ x, z }) {
    const p0 = V(x, 0.06, z), kg = this.f.charge?.kg || BARRE.kg;
    // Un seul côté est chargé sur un landmine : l'excédent au-dessus de la barre (20 kg) va entièrement côté poignée.
    const { liste, reste } = disquesPour(BARRE.kg + 2 * Math.max(0, kg - BARRE.kg));
    if (kg >= BARRE.kg && reste) this.alertes.push(`${kg} kg : impossible à charger sur un landmine avec des disques standard (reste ${reste} kg)`);
    this.boite([0.36, 0.04, 0.36], 'cadre', V(x, 0.02, z));
    this.rond(0.038, 0.09, 'acier', V(x, 0.06, z), { b: 0.005 });
    const g = new THREE.Group(); this.groupe.add(g);
    const L = BARRE.longueur;
    const tige = this.piece(cylindre(BARRE.tige, 1), 'acier', V(0, 0, 0), g);
    const manchon = this.rond(BARRE.manchon, 0.38, 'acier', V(L - 0.19, 0, 0), { parent: g });
    const uneMain = ['.L', '.R'].filter((c) => cote(this.f, c).tient).length === 1;
    const largPoignee = uneMain ? 0.16 : Math.max(0.56, Math.abs(val(this.f.mains.largeur, 0, 0.22)) * 2 + 0.16);
    const poignee = this.rond(0.018, largPoignee, 'caoutchouc', V(0, 0, 0), { nom: 'la barre', tenu: true, tol: 0.02 });
    const disques = [];
    for (const [, R, e] of liste) {
      const d = this.piece(disque(R, e), 'fonte', V(L - 0.25, 0, 0), g);
      this.solides.push({ o: d, forme: 'cylindre', r: R, l: e / 2, nom: 'un disque', tol: 0.01 });
      disques.push({ d, e });
    }
    this.mobiles.push((e) => {
      const cible = ciblePrise(e, this.f);
      const v = cible.clone().sub(p0), dist = v.length();
      if (dist < 1e-4) return;
      g.position.copy(p0);
      g.quaternion.setFromUnitVectors(X, v.divideScalar(dist));
      const long = Math.max(0.6, dist);
      const lTige = Math.max(0.22, long - 0.38);
      tend(tige, V(0, 0, 0), V(lTige, 0, 0));
      manchon.position.set(long - 0.19, 0, 0);
      poignee.position.copy(cible);
      if (e.tient.length === 1) poignee.quaternion.setFromUnitVectors(X, e.cotes[e.tient[0]].axePrise.clone().normalize());
      else poignee.quaternion.identity();
      let xd = long - 0.14;
      for (const { d, e: ep } of disques) { d.position.set(xd - ep / 2, 0, 0); xd -= ep + 0.001; }
    });
  }
  poulie({ x, y, z }) {
    const p0 = V(x, y, z), kg = this.f.charge?.kg || 30, haut = Math.max(y + 0.15, 2.15), zt = z + (z >= 0 ? 0.22 : -0.22);
    this.cablePoint = p0; this.cableCommun = true;
    this.boite([0.45, 0.05, 0.55], 'cadre', V(x, 0.037, (z + zt) / 2));
    this.boite([0.06, haut, 0.06], 'cadre', V(x, haut / 2 + 0.03, zt));
    this.boite([0.06, 0.06, Math.abs(zt - z) + 0.08], 'cadre', V(x, y, (z + zt) / 2));
    this.rond(0.05, 0.022, 'caoutchouc', p0);
    this.pile(x, zt, haut, 16, Math.max(1, Math.min(16, Math.round(kg / 5))));
    const cable = this.piece(cylindre(0.003, 1), 'cable', V(0, 0, 0));
    const uneMain = ['.L', '.R'].filter((c) => cote(this.f, c).tient).length === 1;
    const largPoignee = uneMain ? 0.14 : Math.max(0.56, Math.abs(val(this.f.mains.largeur, 0, 0.22)) * 2 + 0.16);
    const poignee = this.rond(0.014, largPoignee, 'caoutchouc', V(0, 0, 0), { nom: 'la poignée', tenu: true, tol: 0.02 });
    this.mobiles.unshift((e) => {
      const cible = ciblePrise(e, this.f);
      poignee.position.copy(cible);
      if (e.tient.length === 1) poignee.quaternion.setFromUnitVectors(X, e.cotes[e.tient[0]].axePrise.clone().normalize());
      else poignee.quaternion.identity();
      this.depart.cable ??= cible.distanceTo(p0);
      e.course = Math.max(0, cible.distanceTo(p0) - this.depart.cable);
      tend(cable, p0, cible);
    });
  }
  kettlebell() {
    const surMains = this.f.charge?.sur === 'mains';
    const cibles = surMains ? ['.L', '.R'].filter((c) => cote(this.f, c).tient) : [null];
    const kg = (this.f.charge?.kg || 16) / Math.max(1, cibles.length);
    const r = THREE.MathUtils.clamp(Math.cbrt(Math.max(1, kg) / 7200 / (4 / 3 * Math.PI)), 0.065, 0.13);
    for (const c of cibles) {
      const g = new THREE.Group(); this.groupe.add(g);
      this.rond(0.015, 0.14, 'acier', V(0, 0, 0), { parent: g, nom: 'une kettlebell', tenu: true, tol: 0.02 });
      for (const s of [-1, 1]) this.tube(V(s * 0.065, 0, 0), V(s * 0.055, -r * 0.65, 0), 0.014, 'fonte', { parent: g });
      this.boule(r, 'fonte', V(0, -r * 1.15, 0), { parent: g, nom: 'une kettlebell', tol: 0.025, tenu: true });
      this.mobiles.push((e) => {
        if (c) {
          const k = e.cotes[c], ax = k.axePrise.clone().multiplyScalar(c === '.L' ? 1 : -1);
          const horiz = V(ax.x, 0, ax.z);
          g.position.copy(k.prise);
          g.quaternion.setFromUnitVectors(X, horiz.lengthSq() > 1e-4 ? horiz.normalize() : X);
        } else g.position.copy(e.charge);
      });
    }
  }
  caisson({ y, z, largeur, profondeur }) {
    this.boite([largeur, Math.max(0.03, y - 0.02), profondeur], 'cadre', V(0, (y - 0.02) / 2, z), { nom: 'le caisson', tol: 0.025, appui: false });
    this.boite([largeur + 0.01, 0.02, profondeur + 0.01], 'caoutchouc', V(0, y - 0.01, z), { r: 0.004 });
  }
  disque() {
    const kg = this.f.charge?.kg || 10;
    const [, R, e] = DISQUES.reduce((m, d) => (Math.abs(d[0] - kg) < Math.abs(m[0] - kg) ? d : m), DISQUES[0]);
    const g = new THREE.Group(); this.groupe.add(g);
    const o = this.piece(disque(R, e), 'fonte', V(0, 0, 0), g);
    o.rotation.y = Math.PI / 2;
    this.solides.push({ o, forme: 'cylindre', r: R, l: e / 2, nom: 'le disque', tol: 0.025, tenu: true });
    this.mobiles.push((et) => g.position.copy(et.charge));
  }
  chaise({ y, z }) {
    this.boite([0.42, 0.04, 0.42], 'cadre', V(0, y - 0.02, z), { nom: 'l’assise de la chaise' });
    this.boite([0.42, 0.46, 0.035], 'cadre', V(0, y + 0.25, z - 0.19));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) this.boite([0.035, y - 0.04, 0.035], 'cadre', V(sx * 0.18, (y - 0.04) / 2, z + sz * 0.18));
  }
  mur({ z, largeur, hauteur }) {
    const e = 0.08, s = z <= 0 ? -1 : 1;
    this.boite([largeur, hauteur, e], 'cadre', V(0, hauteur / 2, z + s * (e / 2)), { nom: 'le mur', tol: 0.025 });
  }
  'rack-squat'({ z, y, hauteur }) {
    const x = 0.6, z0 = z - 0.45, z1 = z + 0.45;
    for (const sx of [-1, 1]) {
      this.boite([0.06, 0.05, 1.1], 'cadre', V(sx * x, 0.037, z));
      for (const q of [z0, z1]) { this.boite([0.06, hauteur, 0.06], 'cadre', V(sx * x, hauteur / 2 + 0.03, q)); this.pied(sx * x, q); }
      this.boite([0.06, 0.06, 0.96], 'cadre', V(sx * x, hauteur + 0.03, z));
      this.boite([0.04, 0.04, 0.92], 'acier', V(sx * x, y, z));
    }
    this.boite([1.26, 0.06, 0.06], 'cadre', V(0, hauteur + 0.03, z0));
    this.boite([1.26, 0.06, 0.06], 'cadre', V(0, hauteur + 0.03, z1));
  }
  'barres-paralleles'({ y, ecart, z }) {
    for (const s of [-1, 1]) {
      const x = s * (ecart / 2);
      this.tube(V(x, y, z - 0.45), V(x, y, z + 0.45), 0.018, 'acier', { nom: 'les barres parallèles', tenu: true });
      this.boite([0.06, 0.05, 1.05], 'cadre', V(x, 0.037, z));
      for (const dz of [-0.38, 0.38]) { this.boite([0.05, y - 0.04, 0.05], 'cadre', V(x, y / 2 + 0.01, z + dz)); this.pied(x, z + dz); }
    }
    this.boite([ecart + 0.06, 0.05, 0.06], 'cadre', V(0, 0.037, z - 0.45));
  }
  'swiss-ball'({ r, y, z }) {
    this.boule(r, 'ballon', V(0, y, z), { nom: 'le swiss ball', tol: 0.04 });
  }
  'medecine-ball'({ r }) {
    const o = this.boule(r, 'caoutchouc', V(0, r, 0), { nom: 'le médecine-ball', tenu: true, tol: 0.03 });
    this.mobiles.push((e) => o.position.copy(e.charge));
  }
  baton({ l }) {
    const o = this.rond(0.014, l, 'cadre', V(0, 1, 0), { nom: 'le bâton', tenu: true });
    this.mobiles.push((e) => {
      const L = e.cotes['.L'].prise, R = e.cotes['.R'].prise, v = L.clone().sub(R), d = v.length();
      if (d > 1e-4) { o.position.copy(L).lerp(R, 0.5); o.quaternion.setFromUnitVectors(X, v.divideScalar(d)); }
      else { o.position.copy(e.charge); o.quaternion.identity(); }
    });
  }
  poteau({ x, z, hauteur }) {
    this.boite([0.28, 0.04, 0.28], 'cadre', V(x, 0.02, z));
    this.boite([0.08, hauteur, 0.08], 'acier', V(x, hauteur / 2 + 0.02, z), { nom: 'le poteau' });
  }
  serviette({ y, z }) {
    if (y <= 0.05) { this.boite([0.36, 0.02, 0.6], 'mousse', V(0, 0.01, z), { r: 0.008 }); return; }
    const p0 = V(0, y, z); this.cablePoint ??= p0;
    this.rond(0.025, 0.08, 'acier', p0, { b: 0.004 });
    const bande = this.piece(cylindre(0.018, 1), 'mousse', V(0, 0, 0));
    this.mobiles.push((e) => tend(bande, p0, e.charge));
  }
  'disques-glissants'() {
    for (const c of ['.L', '.R']) {
      const p = this.rond(0.09, 0.01, 'caoutchouc', V(0, 0.005, 0), { b: 0.002 });
      p.rotation.z = Math.PI / 2;
      this.mobiles.push((e) => { const a = e.cotes[c].avantPied; p.position.set(a.x, 0.005, a.z); });
    }
  }
  'rouleau-massage'({ y, z, r }) {
    this.rond(r, 0.45, 'mousse', V(0, y, z), { nom: 'le rouleau de massage', tol: 0.035, b: 0.01 });
  }
  'sac-a-dos'() {
    const g = new THREE.Group(); this.groupe.add(g);
    this.boite([0.3, 0.42, 0.16], 'caoutchouc', V(0, -0.18, 0), { parent: g, nom: 'le sac à dos', tenu: true, tol: 0.03, r: 0.04 });
    this.tube(V(-0.08, 0, 0), V(0.08, 0, 0), 0.016, 'sangle', { parent: g, nom: 'le sac à dos', tenu: true });
    this.mobiles.push((e) => g.position.copy(e.charge));
  }
  traineau({ z }) {
    const g = new THREE.Group(); this.groupe.add(g); g.position.set(0, 0, z);
    for (const s of [-1, 1]) {
      this.boite([0.09, 0.03, 0.95], 'acier', V(s * 0.25, 0.015, 0), { parent: g });
      this.tube(V(s * 0.2, 0.06, -0.25), V(s * 0.2, 0.98, -0.25), 0.022, 'cadre', { parent: g, nom: 'le traîneau', tenu: true });
    }
    this.boite([0.6, 0.04, 0.72], 'cadre', V(0, 0.05, 0), { parent: g });
    this.tube(V(0, 0.07, 0.12), V(0, 0.55, 0.12), 0.024, 'acier', { parent: g });
    const d = this.piece(disque(0.225, 0.042), 'fonte', V(0, 0.095, 0.12), g); d.rotation.z = Math.PI / 2;
    this.mobiles.push((e) => {
      this.depart.traineauZ ??= e.charge.z;
      g.position.z = z + (e.charge.z - this.depart.traineauZ);
    });
  }
  'bobine-andrieu'() {
    const barre = this.rond(0.018, 0.34, 'cadre', V(0, 1.2, 0.3), { nom: 'la bobine Andrieu', tenu: true });
    const corde = this.piece(cylindre(0.004, 1), 'cable', V(0, 0, 0));
    const poids = this.piece(disque(0.114, 0.026), 'fonte', V(0, 0.4, 0.3));
    poids.rotation.z = Math.PI / 2;
    this.mobiles.push((e) => {
      barre.position.copy(e.charge);
      const bas = V(e.charge.x, Math.max(0.12, e.charge.y - 0.65), e.charge.z);
      poids.position.copy(bas);
      tend(corde, e.charge, bas);
    });
  }
  'cordes-ondulatoires'({ z }) {
    const p0 = V(0, 0.04, z);
    this.boite([0.22, 0.04, 0.16], 'cadre', V(0, 0.02, z));
    this.rond(0.03, 0.04, 'acier', p0, { b: 0.005 });
    const brins = ['.L', '.R'].map((c) => ({ c, corde: this.piece(cylindre(0.02, 1), 'cable', V(0, 0, 0)), poignee: this.rond(0.022, 0.14, 'caoutchouc', V(0, 0, 0), { nom: 'la poignée de corde', tenu: true, tol: 0.025 }) }));
    this.mobiles.push((e) => {
      for (const { c, corde, poignee } of brins) {
        const k = e.cotes[c];
        poignee.position.copy(k.prise);
        poignee.quaternion.setFromUnitVectors(X, k.axePrise.clone().normalize());
        tend(corde, p0, k.prise);
      }
    });
  }
  /** Machine décrite par ses pièces, toutes données à leur place au départ du geste (mètres, x côté, y haut, z devant).
   *  `suit` déplace une pièce avec une partie du corps ou la charge ; avec `pivot`, elle tourne autour de ce point au lieu de glisser. */
  machine({ cle, nom, pieces }) {
    if (cle && !pieces) { const m = Object.hasOwn(MACHINES, cle) && MACHINES[cle]; if (!m) { this.alertes.push(`Machine inconnue : ${cle}`); return; } ({ nom, pieces } = m); } nom ||= 'la machine';
    const faute = fautePieces(pieces); if (faute) { this.alertes.push(`${nom} : ${faute}`); return; }
    pieces.forEach((q, i) => {
      const n = q.nom || nom, pos = q.p ? V(...q.p) : null, mat = q.matiere || (q.forme === 'coussin' || q.forme === 'rouleau' ? 'mousse' : 'cadre'); let g = this.groupe;
      if (q.suit) { const cle = `${q.suit}/${q.pivot || ''}`, id = 'g' + i + cle, piv = q.pivot && V(0, ...q.pivot); g = new THREE.Group(); this.groupe.add(g);
        this.mobiles.push((e) => { const c = CIBLES[q.suit](e), c0 = (this.depart[id] ??= c.clone()); if (!piv) return void g.position.copy(c).sub(c0).setX(0); const a = Math.atan2(c0.z - piv.z, c0.y - piv.y), b = Math.atan2(c.z - piv.z, c.y - piv.y); g.rotation.x = b - a; g.position.copy(piv).sub(piv.clone().applyAxisAngle(X, b - a)); }); }
      const opt = { parent: g, nom: q.decor ? undefined : n, appui: q.appui, tenu: q.tenu };
      for (const s of q.miroir ? [1, -1] : [1]) {
        const en = (a) => V(a[0] * s, a[1], a[2]);
        if (q.forme === 'boite' || q.forme === 'coussin') this.boite(q.d, mat, en(q.p), { ...opt, rx: THREE.MathUtils.degToRad(q.angle || 0), r: q.forme === 'coussin' ? 0.028 : 0.006 });
        else if (q.forme === 'tube') this.tube(en(q.a), en(q.b), q.r || 0.016, q.matiere || 'acier', opt);
        else if (q.forme === 'rouleau') this.rond(q.r || 0.05, q.l || 0.2, mat, en(q.p), { ...opt, b: 0.012 });
        else if (q.forme === 'disque') { const o = this.piece(disque(q.r || 0.225, q.l || 0.042), 'fonte', en(q.p), g); this.solides.push({ o, forme: 'cylindre', r: q.r || 0.225, l: (q.l || 0.042) / 2, nom: n, tol: 0.005 }); }
        else if (q.forme === 'poulie') this.rond(q.r || 0.05, 0.022, 'caoutchouc', en(q.p), { parent: g });
      }
      if (q.forme === 'pile') { const c = CIBLES[q.cible || 'charge'], k = 'pile' + i, h = q.h || 1.5; this.mobiles.push((e) => { const x = c(e); e.course = Math.min(h - 0.65, x.distanceTo((this.depart[k] ??= x.clone()))); }); this.pile(pos.x, pos.z, h, 16, Math.max(1, Math.min(16, Math.round((this.f.charge?.kg || 40) / 5)))); }
      if (q.forme === 'cable') { const o = this.piece(cylindre(0.003, 1), 'cable', V(0, 0, 0)), a = V(...q.a); this.cablePoint ??= a; this.mobiles.push((e) => tend(o, a, CIBLES[q.cible || 'charge'](e))); }
    });
  }
  /** À appeler quand la fiche change : retient la position de départ des pièces mobiles. */
  prepare(mv) { this.depart = {}; const e = mv.pose(0); mv.c.mesh.updateMatrixWorld(true); this.maj(e); }
  maj(etat) { for (const m of this.mobiles) m(etat); this.groupe.updateMatrixWorld(true); }
}
/** Distance signée d'un point (m, négative = dedans) à un volume. */
const inv = new THREE.Matrix4(), q = V(0, 0, 0);
export function distances(solide, points) {
  inv.copy(solide.o.matrixWorld).invert(); let min = 9, ou = null;
  for (const p of points) { q.copy(p).applyMatrix4(inv); let d; if (solide.forme === 'sphere') d = q.length() - solide.r; else if (solide.forme === 'boite') { const a = Math.abs(q.x) - solide.d[0], b = Math.abs(q.y) - solide.d[1], c = Math.abs(q.z) - solide.d[2]; d = Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(0, Math.max(a, b, c)); } else { const a = Math.abs(q.x) - solide.l, b = Math.hypot(q.y, q.z) - solide.r; d = Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(0, Math.max(a, b)); } if (d < min) { min = d; ou = p; } }
  return { min, ou };
}
