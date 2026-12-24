// Une fiche d'exercice + un instant = une posture complète du corps et de la charge.
import * as THREE from 'three';
import { V } from './corps.js';

const rad = THREE.MathUtils.degToRad, borne = THREE.MathUtils.clamp;
export const fluide = (t) => t * t * t * (t * (6 * t - 15) + 10); // vitesse et accélération nulles aux deux bouts
/** Valeur d'un réglage : nombre fixe, [départ, arrivée] ou [départ, milieu, arrivée]. */
export const val = (v, p, defaut = 0) => {
  if (v === undefined || v === null) return defaut;
  if (!Array.isArray(v)) return v;
  if (v.length === 2) return v[0] + (v[1] - v[0]) * p;
  return v[0] * (1 - p) * (1 - 2 * p) + v[1] * 4 * p * (1 - p) + v[2] * p * (2 * p - 1);
};
export const duree = (f) => f.tempo.depart + f.tempo.aller + f.tempo.arrivee + f.tempo.retour;
/** Instant x (0..1 du cycle) -> avancée p (0 départ, 1 arrivée), phase en cours et force de l'effort. */
export function phase(f, x) {
  const T = f.tempo; let t = (((x % 1) + 1) % 1) * duree(f);
  const monte = f.effort === 'aller';
  if (t < T.depart) return { p: 0, nom: 'depart', intensite: 0.45 };
  t -= T.depart; if (t < T.aller) return { p: fluide(t / T.aller), nom: 'aller', intensite: 0.45 + (monte ? 0.55 : 0.3) * Math.sin(Math.PI * t / T.aller) };
  t -= T.aller; if (t < T.arrivee) return { p: 1, nom: 'arrivee', intensite: 0.45 };
  t -= T.arrivee; return { p: 1 - fluide(Math.min(1, t / T.retour)), nom: 'retour', intensite: 0.45 + (monte ? 0.3 : 0.55) * Math.sin(Math.PI * Math.min(1, t / T.retour)) };
}

const repere = (dir, axe) => { const x = dir.clone().normalize(), y = axe.clone().addScaledVector(x, -axe.dot(x)).normalize(); return new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3().crossVectors(x, y)); };
const quat = (dR, aR, d, a) => new THREE.Quaternion().setFromRotationMatrix(repere(d, a).multiply(repere(dR, aR).invert()));
const axeA = (axe, a) => new THREE.Quaternion().setFromAxisAngle(axe, a);
const X = V(1, 0, 0), Y = V(0, 1, 0), croix = (a, b) => new THREE.Vector3().crossVectors(a, b);
export const COTES = [['.L', 1], ['.R', -1]];
const fond = (a = {}, b) => { if (!b) return a; const r = { ...a }; for (const [k, x] of Object.entries(b)) r[k] = x && typeof x === 'object' && !Array.isArray(x) ? { ...a[k], ...x } : x; return r; };
/** Réglages d'un côté. Le bloc « droite » d'une fiche ne change que le côté droit : ses mains, jambes et muscles remplacent ceux
 *  de la fiche ; inverse : le côté droit fait le geste à contretemps (alterné) ; mainLibre : la main droite ne tient rien. */
export const cote = (f, c) => { const d = (c === '.R' && f.droite) || {}; return { mains: fond(f.mains, d.mains), jambes: fond(f.jambes, d.jambes), muscles: d.muscles || f.muscles, inverse: !!d.inverse, tient: !d.mainLibre }; };
const PRISE = [0.082, 0.031]; // centre de la barre dans la main : le long de la paume, devant la paume (m)

// Part de la masse du corps et position du centre de chaque segment (valeurs usuelles des tables de Winter).
const SEGMENTS = [['upperarm01', 'lowerarm01', 0.028, 0.436], ['lowerarm01', 'wrist', 0.016, 0.43], ['wrist', 'finger3-1', 0.006, 0.8], ['upperleg01', 'lowerleg01', 0.1, 0.433], ['lowerleg01', 'foot', 0.0465, 0.433], ['foot', 'toe1-1', 0.0145, 0.5]];
export const MASSE = 80;
/** Point d'appui d'un pied posé (z) : milieu du pied, ou avant du pied quand le talon est levé. Un pied sur la pointe porte moitié moins
 *  qu'un pied à plat (poids 1 contre 2) : en fente, le centre de gravité se place aux deux tiers vers le pied avant. */
export const appuiPied = (k) => (k.talon > 0.26 ? k.avantPied.z : k.cheville.z * 0.6 + k.avantPied.z * 0.4), poidsPied = (k) => (k.talon > 0.26 ? 1 : 2);

export class Mouvement {
  constructor(corps) {
    this.c = corps; const { R0 } = corps, e = (a, b) => R0[b].clone().sub(R0[a]); this.rep = {};
    for (const [c, s] of COTES) {
      const r = (this.rep[c] = {}); r.bras = e('upperarm01' + c, 'lowerarm01' + c); r.av = e('lowerarm01' + c, 'wrist' + c); r.pli = croix(r.bras, r.av).normalize();
      r.main = e('wrist' + c, 'finger3-1' + c).normalize(); r.paume = croix(r.main, e('finger5-1' + c, 'finger2-1' + c)).multiplyScalar(s).normalize(); r.axe = croix(r.main, r.paume).normalize();
      r.cu = e('upperleg01' + c, 'lowerleg01' + c); r.ti = e('lowerleg01' + c, 'foot' + c); r.po = [e('finger1-1' + c, 'finger1-2' + c), e('finger1-2' + c, 'finger1-3' + c)];
      r.avantPied = V(R0['toe1-1' + c].x, 0.012, R0['toe1-1' + c].z).sub(R0['foot' + c]);
      r.doigts = this.serre(c, r);
    }
    this.etat = {};
  }
  tourne(nom, axe, a) { this.c.os[nom].quaternion.setFromAxisAngle(axe, a); }
  oriente(nom, q) { const o = this.c.os[nom]; o.quaternion.copy(o.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q)); o.updateWorldMatrix(false, true); }

  /** Les doigts se ferment jusqu'à toucher une poignée de 28 mm (calculé une fois). */
  serre(c, r) {
    const { R0 } = this.c, out = [], wr = R0['wrist' + c], plan = (v) => [v.dot(r.main), v.dot(r.paume)], bar = PRISE;
    for (const [d, rayon] of [[2, 0.0085], [3, 0.0088], [4, 0.0082], [5, 0.0072]]) {
      const J = [1, 2, 3].map((i) => plan(R0[`finger${d}-${i}${c}`].clone().sub(wr))), seg = [[J[1][0] - J[0][0], J[1][1] - J[0][1]], [J[2][0] - J[1][0], J[2][1] - J[1][1]]]; seg.push(seg[1].map((v) => v * 0.95));
      let o = J[0], cumul = 0;
      for (let i = 0; i < 3; i++) {
        let a = 0, fin, prec = 9;
        for (;; a += 0.01) {
          const t = cumul + a, C = Math.cos(t), S = Math.sin(t); fin = [seg[i][0] * C - seg[i][1] * S, seg[i][0] * S + seg[i][1] * C];
          const k = borne(((bar[0] - o[0]) * fin[0] + (bar[1] - o[1]) * fin[1]) / (fin[0] ** 2 + fin[1] ** 2), 0, 1), e = Math.hypot(o[0] + fin[0] * k - bar[0], o[1] + fin[1] * k - bar[1]), proche = e < prec; prec = e;
          if (a > (i ? 1.6 : 1.35) || (a > 0.05 && proche && e < 0.011 + rayon)) break;
        }
        out.push([`finger${d}-${i + 1}${c}`, a]); cumul += a; o = [o[0] + fin[0], o[1] + fin[1]];
      }
    }
    return out;
  }

  /** Charge une fiche et résout ce qui dépend de l'équilibre (position du bassin), une fois pour tout le cycle. */
  charge(f) {
    this.f = f; this.regle = Object.fromEntries(COTES.map(([c]) => [c, cote(f, c)])); const N = 40, genou = f.jambes.mode !== 'libre' && f.jambes.genou !== undefined; // genou imposé, pied posé : la hauteur du bassin en découle
    this.sol = null; const sol = []; let dz = 0, dy = 0;
    for (let i = 0; i <= N; i++) {
      if (f.equilibre || genou || f.charge?.sur === 'bras') for (let k = 0; k < 12; k++) {
        this.calcule(i / N, dz, dy); const e = this.etat; let ez = 0, ey = 0;
        if (f.equilibre) ez = e.com.z - e.appuiZ;
        if (genou) { const r = this.rep['.L'], o = e.cotes['.L'], a = r.cu.length(), b = r.ti.length(), l = o.chevilleVoulue.distanceTo(o.hanche), haut = o.hanche.y - o.chevilleVoulue.y; ey = (l - Math.sqrt(a * a + b * b + 2 * a * b * Math.cos(rad(val(f.jambes.genou, i / N))))) * l / Math.max(0.2, haut); }
        else if (f.charge?.sur === 'bras' && f.charge.y !== undefined) ey = e.charge.y - val(f.charge.y, i / N);
        dz = borne(dz - ez, -1.5, 1.5); dy = borne(dy - ey, -1.5, 1.5); // un réglage impossible reste lisible
        if (Math.abs(ez) + Math.abs(ey) < 2e-4) break;
      }
      sol.push([dz, dy]);
    }
    this.sol = sol; return this;
  }
  pose(p) {
    const k = borne(p, 0, 1) * (this.sol.length - 1), i = Math.min(this.sol.length - 2, Math.floor(k)), u = k - i, [a, b] = [this.sol[i], this.sol[i + 1]];
    return this.calcule(p, a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u);
  }

  calcule(p, dz, dy) {
    const { f, c: C, regle: K } = this, { os, R0, mesh } = C, e = (this.etat = { p, cotes: {}, ecartMain: 0, ecartPied: 0, tient: COTES.filter(([c]) => K[c].tient).map(([c]) => c) }), B = f.bassin, v = (x, d) => val(x, p, d);
    const vc = { '.L': v, '.R': K['.R'].inverse ? (x, d) => val(x, 1 - p, d) : v }; // à contretemps, le côté droit est à l'autre bout du geste
    /* Bassin et tronc */
    const ang = rad(v(B.angle)); mesh.quaternion.setFromAxisAngle(X, ang);
    mesh.position.set(0, v(B.y) + dy, v(B.z) + dz).sub(R0.root.clone().applyQuaternion(mesh.quaternion));
    const dos = rad(v(f.dos?.flexion)); [['spine05', 0.3], ['spine03', 0.25], ['spine02', 0.25], ['spine01', 0.2]].forEach(([n, k]) => this.tourne(n, X, dos * k));
    const cou = rad(v(f.dos?.tete)); this.tourne('neck01', X, cou * 0.6); this.tourne('head', X, cou * 0.4);
    for (const [c] of COTES) for (const n of ['clavicle', 'shoulder01', 'toe1-1']) os[n + c].quaternion.identity();
    mesh.updateMatrixWorld(true);
    const J = f.jambes, libre = (c) => K[c].jambes.mode === 'libre'; for (const [c, s] of COTES) { e.cotes[c] = {}; if (libre(c)) this.jambeLibre(c, s, vc[c]); }
    if (J.ancre) { // tout le corps est porté par la pointe des pieds
      const b = e.cotes['.L'].avantPied, d = V(0, v(J.hauteur), v(J.avance)).sub(V(0, b.y, b.z)); mesh.position.add(d); mesh.updateMatrixWorld(true);
      for (const [c] of COTES) if (libre(c)) { const k = e.cotes[c]; for (const n of ['hanche', 'genou', 'cheville', 'avantPied']) k[n].add(d); }
    }
    for (const [c, s] of COTES) if (!libre(c)) this.jambePosee(c, s, vc[c]);
    /* Charge puis bras */
    const q = os.spine01.getWorldQuaternion(new THREE.Quaternion()); e.tronc = q; e.bassinQ = mesh.quaternion.clone();
    this.placeCharge(v); for (const [c, s] of COTES) this.bras(c, s, vc[c]);
    this.equilibre(v); return e;
  }

  placeCharge(v) {
    const { f, c: C, etat: e } = this, K = f.charge || {}, M = f.mains, y = v(K.y), z = v(K.z);
    if (K.sur === 'dos') { const o = C.os.spine01, r = K.appui || (K.cote === 'avant' ? [1.475, 0.09] : [1.492, -0.104]); e.charge = V(0, r[0], r[1]).sub(C.R0.spine01).applyMatrix4(o.matrixWorld); }
    else if (K.sur === 'arc') { // l'arc se resserre si la prise est trop large pour la longueur des bras
      const a = rad(v(K.angle)), q = this.rep['.L'], ep = C.pos('upperarm01.L'), L = (q.bras.length() + q.av.length()) * 0.995 + PRISE[0] * 0.95, dx = v(M.largeur) - ep.x, z0 = z + C.pos('root').z - C.R0.root.z; let r = v(K.rayon);
      const ou = () => V(0, y - r * Math.cos(a), z0 + r * Math.sin(a)); e.charge = ou(); for (let k = 0; k < 40 && r > 0.1 && Math.hypot(dx, e.charge.y - ep.y, e.charge.z - ep.z) > L; k++) { r -= 0.005; e.charge = ou(); }
    }
    else if (K.sur === 'bras') { // bras tendus : la charge pend aux épaules
      const r = this.rep['.L'], cl = C.os['clavicle.L']; cl.quaternion.setFromAxisAngle(Y, rad(v(f.dos?.omoplates))).multiply(axeA(V(0, 0, 1), -0.05)); C.os['shoulder01.L'].quaternion.setFromAxisAngle(V(0, 0, 1), -0.032); cl.updateWorldMatrix(true, true);
      const ep = C.pos('upperarm01.L'), L = (r.bras.length() + r.av.length()) * 0.9985 + PRISE[0], dx = v(M.largeur) - ep.x, d = z - ep.z; e.charge = V(0, ep.y - Math.sqrt(Math.max(0.01, L * L + PRISE[1] ** 2 - dx * dx - d * d)), z); // main dans l'axe du bras
    }
    else if (K.sur === 'bassin') e.charge = V(0, y, z).add(C.pos('root')); // décalage depuis le bassin, axes du monde
    else if (K.sur === 'tronc') e.charge = V(0, y, z + C.pos('spine01').z - C.R0.spine01.z); // suit le recul du buste
    else e.charge = V(0, y, z);
  }

  /** Articulation du milieu d'un membre à deux os. */
  plie(a, c, l1, l2, pole) {
    const ac = c.clone().sub(a), d = Math.min(ac.length(), (l1 + l2) * 0.9985); ac.normalize();
    const k = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - k * k)), n = pole.clone().addScaledVector(ac, -pole.dot(ac)).normalize();
    return { j: a.clone().addScaledVector(ac, k).addScaledVector(n, h), c: a.clone().addScaledVector(ac, d), axe: croix(n, ac).normalize() };
  }

  bras(c, s, v) {
    const { c: C, rep, f, etat: e } = this, { os } = C, r = rep[c], M = this.regle[c].mains, O = e.cotes[c], l1 = r.bras.length(), l2 = r.av.length(), qT = e.tronc, qTi = qT.clone().invert();
    const prise = rad(v(M.prise)), bas = rad(v(M.bascule)), a = V(Math.cos(prise), -s * Math.sin(prise) * Math.sin(bas), -s * Math.sin(prise) * Math.cos(bas)), P = M.coudes || {}, pole = V(s * v(P.x, 1), v(P.y, -0.5), v(P.z, 0));
    const retrait = s * rad(v(f.dos?.omoplates)), clav = os['clavicle' + c], ecr = os['shoulder01' + c];
    let hausse = 0, res, h, n, poignet, G;
    for (let tour = 0; tour < 4; tour++) {
      clav.quaternion.setFromAxisAngle(Y, retrait).multiply(axeA(V(0, 0, 1), s * hausse * 0.6)); ecr.quaternion.copy(axeA(V(0, 0, 1), s * hausse * 0.4)); clav.updateWorldMatrix(true, true);
      const ep = C.pos('upperarm01' + c); O.epaule = ep;
      if (M.mode === 'angles') { // bras réglé par ses angles : élévation, plan (0 devant, 90 côté), pli du coude
        const el = rad(v(M.elevation)), pl = rad(v(M.plan, 90)), d1 = V(s * Math.sin(el) * Math.sin(pl), -Math.cos(el), Math.sin(el) * Math.cos(pl)).applyQuaternion(M.repere === 'monde' ? new THREE.Quaternion() : qT);
        const avant = V(0, Math.sin(el) * Math.cos(pl), Math.cos(el) * Math.cos(pl) + Math.sin(pl)).applyQuaternion(qT), axe = croix(d1, avant).normalize(), d2 = d1.clone().applyAxisAngle(axe, rad(v(M.coude, 5)));
        const j = ep.clone().addScaledVector(d1, l1); res = { j, c: j.clone().addScaledVector(d2, l2), axe }; poignet = res.c; h = d2.clone();
        // l'axe de la poignée reste perpendiculaire à la main
        a.addScaledVector(h, -a.dot(h)).normalize(); n = croix(a, h); G = poignet.clone().addScaledVector(h, PRISE[0]).addScaledVector(n, PRISE[1]);
      } else if (M.mode === 'paume') {
        G = V(s * v(M.largeur), v(M.y), v(M.z)); const t = rad(v(M.tourne, 8)); h = V(-s * Math.sin(t), 0, Math.cos(t)); n = V(0, -1, 0); a.copy(croix(h, n));
        poignet = G.clone().addScaledVector(h, -0.07).addScaledVector(n, -0.032); res = this.plie(ep, poignet, l1, l2, pole);
      } else {
        const z = M.z === undefined ? e.charge.z : v(M.z), y = M.y === undefined ? e.charge.y : v(M.y); G = V(s * v(M.largeur), y, z);
        h ||= G.clone().sub(ep).normalize();
        for (let k = 0; k < 5; k++) {
          h.addScaledVector(a, -h.dot(a)).normalize(); n = croix(a, h); poignet = G.clone().addScaledVector(h, -PRISE[0]).addScaledVector(n, -PRISE[1]);
          res = this.plie(ep, poignet, l1, l2, pole); const d = res.c.clone().sub(res.j).normalize(); d.addScaledVector(a, -d.dot(a)).normalize(); h = d.applyAxisAngle(a, -rad(v(M.poignet)));
        }
        h.addScaledVector(a, -h.dot(a)).normalize(); n = croix(a, h); poignet = G.clone().addScaledVector(h, -PRISE[0]).addScaledVector(n, -PRISE[1]); res = this.plie(ep, poignet, l1, l2, pole);
      }
      // rythme de l'épaule : l'omoplate fait environ un tiers de l'élévation au-dessus du repos
      const haut = Math.asin(borne(res.j.clone().sub(ep).normalize().applyQuaternion(qTi).y, -1, 1)); hausse = borne((haut + 0.6) * 0.3, -0.08, 0.62);
    }
    e.ecartMain = Math.max(e.ecartMain, res.c.distanceTo(poignet)); Object.assign(O, { coude: res.j, poignet: res.c, prise: G, axePrise: a, main: h, paume: n, axeCoude: res.axe });
    const d1 = res.j.clone().sub(O.epaule).normalize(), d2 = res.c.clone().sub(res.j).normalize(), pli = res.axe;
    const qb = quat(r.bras, r.pli, d1, pli), sw = new THREE.Quaternion().setFromUnitVectors(r.bras.clone().normalize().applyQuaternion(qT), d1).multiply(qT);
    this.oriente('upperarm01' + c, sw.slerp(qb, 0.5)); this.oriente('upperarm02' + c, qb);
    const a1 = quat(r.av, r.pli, d2, pli), a2 = quat(r.av, r.paume, d2, n);
    this.oriente('lowerarm01' + c, a1.clone().slerp(a2, 0.35)); this.oriente('lowerarm02' + c, a1.clone().slerp(a2, 0.8));
    const qm = quat(r.main, r.paume, h, n); this.oriente('wrist' + c, qm);
    if (M.mode === 'paume') { for (const [nom] of r.doigts) os[nom].quaternion.identity(); // pouce à plat sur le sol, ouvert vers l'intérieur
      const plat = (nom, d, x, z) => this.oriente(nom, new THREE.Quaternion().setFromUnitVectors(d.clone().normalize().applyQuaternion(qm), a.clone().multiplyScalar(-s * x).addScaledVector(h, z).addScaledVector(n, 0.12).normalize()).multiply(qm));
      plat('finger1-1' + c, r.po[0], 0.75, 0.65); plat('finger1-2' + c, r.po[1], 0.55, 0.85); plat('finger1-3' + c, r.po[1], 0.5, 0.9); os['wrist' + c].updateWorldMatrix(false, true); return; }
    r.doigts.forEach(([nom, x]) => this.tourne(nom, r.axe, x)); os['wrist' + c].updateWorldMatrix(false, true);
    const vers = (nom, d, cible) => this.oriente(nom, new THREE.Quaternion().setFromUnitVectors(d.clone().normalize().applyQuaternion(qm), cible.normalize()).multiply(qm));
    const dedans = a.clone().multiplyScalar(-s), w = (x, y, z) => dedans.clone().multiplyScalar(x).addScaledVector(n, y).addScaledVector(h, z);
    vers('finger1-1' + c, r.po[0], w(0.45, 0.75, 0.35)); vers('finger1-2' + c, r.po[1], w(-0.1, 0.75, 0.75)); vers('finger1-3' + c, r.po[1], w(-0.85, 0.05, 0.5));
  }

  poseJambe(c, O, axe, qPied, orteils) {
    const r = this.rep[c], c1 = O.genou.clone().sub(O.hanche).normalize(), c2 = O.cheville.clone().sub(O.genou).normalize(), qc = quat(r.cu, X, c1, axe), qt = quat(r.ti, X, c2, axe);
    this.oriente('upperleg01' + c, qc); this.oriente('upperleg02' + c, qc); this.oriente('lowerleg01' + c, qt); this.oriente('lowerleg02' + c, qt);
    const qp = qPied || qt.clone().multiply(axeA(X, O.plante)); this.oriente('foot' + c, qp); this.tourne('toe1-1' + c, X, -orteils); this.c.os['foot' + c].updateWorldMatrix(false, true);
    O.axeGenou = axe; O.avantPied = O.cheville.clone().add(r.avantPied.clone().applyQuaternion(qp)); O.quatPied = qp;
  }
  jambeLibre(c, s, v) {
    const J = this.regle[c].jambes, r = this.rep[c], O = this.etat.cotes[c], q = this.c.mesh.quaternion, h = rad(v(J.hanche)), o = rad(v(J.ecart, 4));
    const d1 = V(s * Math.sin(o), -Math.cos(h) * Math.cos(o), Math.sin(h) * Math.cos(o)).applyQuaternion(q), axe = X.clone().addScaledVector(d1, -X.dot(d1)).normalize(), d2 = d1.clone().applyAxisAngle(axe, rad(v(J.genou)));
    O.hanche = this.c.pos('upperleg01' + c); O.genou = O.hanche.clone().addScaledVector(d1, r.cu.length()); O.cheville = O.genou.clone().addScaledVector(d2, r.ti.length()); O.plante = rad(v(J.cheville)); O.libre = true;
    this.poseJambe(c, O, axe, null, rad(v(J.orteils)));
  }
  jambePosee(c, s, v) {
    const J = this.regle[c].jambes, r = this.rep[c], O = this.etat.cotes[c], { R0 } = this.c, ouv = rad(v(J.ouverture, 10)), talon = rad(v(J.talon));
    const qy = axeA(Y, s * ouv).multiply(axeA(X, -rad(v(J.pied)))), qp = qy.clone().multiply(axeA(X, talon)), sol = V(s * v(J.ecart), v(J.hauteur), v(J.avance));
    const balle = sol.clone().add(V(r.avantPied.x, r.avantPied.y + R0['foot' + c].y, r.avantPied.z).applyQuaternion(qy)), chev = balle.clone().sub(r.avantPied.clone().applyQuaternion(qp));
    O.hanche = this.c.pos('upperleg01' + c); const g = rad(v(J.genoux, v(J.ouverture, 10))), pole = V(s * Math.sin(g), v(J.poleHaut, 0.25), Math.cos(g));
    const k = this.plie(O.hanche, chev, r.cu.length(), r.ti.length(), pole); O.genou = k.j; O.cheville = k.c; O.chevilleVoulue = chev; O.talon = talon; this.etat.ecartPied = Math.max(this.etat.ecartPied, k.c.distanceTo(chev));
    this.poseJambe(c, O, k.axe, qp, talon);
  }

  /** Centre de gravité du corps avec la charge, milieu de l'appui (avant-arrière) et étendue de l'appui sur le côté. */
  equilibre() {
    const { c: C, f, etat: e } = this, s = V(0, 0, 0); let m = 0; const ajoute = (p, k) => { s.addScaledVector(p, k); m += k; };
    const liste = (e.segments = []); e.pivotDos = C.pos('spine05');
    const seg = (nom, a, b, part, k, c) => { const p = a.clone().lerp(b, k); liste.push({ nom, c, p, m: part * MASSE }); ajoute(p, part * MASSE); };
    for (const [c] of COTES) for (const [a, b, part, k] of SEGMENTS) seg(a, C.pos(a + c), C.pos(b + c), part, k, c);
    seg('tete', C.pos('neck01'), C.pos('head').lerp(C.pos('neck01'), -0.9), 0.081, 0.6); seg('haut', C.pos('spine02'), C.pos('neck01'), 0.216, 0.45); seg('bas', C.pos('root'), C.pos('spine02'), 0.281, 0.5);
    e.comCorps = s.clone().divideScalar(m); const kg = f.charge?.kg || 0; e.kg = kg;
    const mains = e.tient.map((c) => e.cotes[c].prise); // la charge est dans les mains qui la tiennent
    if (kg && f.charge.libre !== false && (f.charge.sur === 'dos' || mains.length)) { const g = f.charge.sur === 'dos' ? e.charge : mains.length > 1 ? mains[0].clone().lerp(mains[1], 0.5) : mains[0]; ajoute(g, kg); }
    e.com = s.divideScalar(m); e.masse = m; const L = e.cotes['.L'], R = e.cotes['.R'], poses = [L, R].filter((k) => !k.libre), pieds = poses.length ? poses : [L, R];
    e.appuiZ = f.equilibre === 'mains' ? (L.prise.z + R.prise.z) / 2 : pieds.reduce((t, k) => t + poidsPied(k) * appuiPied(k), 0) / pieds.reduce((t, k) => t + poidsPied(k), 0);
    const xs = pieds.flatMap((k) => [k.cheville.x, k.avantPied.x]).concat(f.equilibre === 'mains' ? [L.prise.x, R.prise.x] : []); e.appuiX = [Math.min(...xs) - 0.05, Math.max(...xs) + 0.05];
  }
}
