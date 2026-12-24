// Contrôle d'une fiche : géométrie, articulations, contacts, équilibre, puis effort musculaire estimé.
// Modèle volontairement simple : corps immobile à chaque instant (pas d'élan), un seul sujet de 80 kg.
// Les repères d'effort FORCE sont des réglages de départ, pas des mesures : ils servent à classer les muscles entre eux.
import * as THREE from 'three';
import { V } from './corps.js';
import { COTES, MASSE, val, cote, appuiPied, poidsPied } from './mouvement.js';
import { distances, ciblePrise } from './materiel.js';
import { GROUPES, DU_CATALOGUE, CARTE, ACTIONS, capables, groupeDe, simple } from './muscles.js';

const G = 9.81, deg = THREE.MathUtils.radToDeg, croix = (a, b) => new THREE.Vector3().crossVectors(a, b), angle = (a, b) => deg(a.angleTo(b));
export const LIMITES = Object.fromEntries(Object.entries(CARTE.articulations).filter(([, a]) => a.limites).map(([k, a]) => [k, [a.nom, ...a.limites]]));
/** Couple de référence par groupe, pour un côté (N·m). Réglage à affiner avec des mesures publiées. */
export const FORCE = Object.fromEntries(Object.entries(CARTE.muscles).filter(([, m]) => m.force).map(([k, m]) => [k, m.force]));
// Point d'où chaque muscle tire le bras, vu de l'épaule (m) : vers l'extérieur, vers le haut, vers l'avant.
const EPAULE = { pectoraux: [-0.07, -0.05, 0.13], 'epaules-avant': [-0.01, 0.08, 0.06], 'epaules-cote': [0.03, 0.09, 0], 'epaules-arriere': [-0.04, 0.03, -0.09], dorsaux: [-0.14, -0.26, -0.1] };

export function angles(e, f) {
  const o = {}; for (const [c] of COTES) {
    const k = e.cotes[c], cu = k.genou.clone().sub(k.hanche), ti = k.cheville.clone().sub(k.genou), br = k.coude.clone().sub(k.epaule), av = k.poignet.clone().sub(k.coude), qb = e.bassinQ.clone().invert();
    const u = cu.clone().applyQuaternion(qb), pied = V(0, 0, 1).applyQuaternion(k.quatPied);
    o[c] = { genou: angle(cu, ti), coude: angle(br, av), hanche: deg(Math.atan2(u.z, -u.y)), cheville: 90 - angle(ti.clone().negate(), pied), poignet: angle(av, k.main), epaule: angle(br, V(0, -1, 0).applyQuaternion(e.tronc)) };
  } return o;
}

/** Force exercée sur une main (N) selon ce que l'on tient : (côté) -> vecteur. Une main libre ne reçoit rien, celles qui tiennent se partagent la charge. */
export function forceMain(e, f, mat) {
  const r = f.charge?.resistance || 'poids', L = e.cotes['.L'], n = e.tient.length, seule = (F) => (c) => (e.tient.includes(c) ? F(c) : V(0, 0, 0));
  if (r === 'corps') { if (f.jambes.ancre) { const zp = L.avantPied.z, zm = L.prise.z; return seule(() => V(0, MASSE * G * (e.com.z - zp) / (zm - zp) / n, 0)); } return seule(() => V(0, MASSE * G / n, 0)); }
  if (r === 'cable' && mat?.cablePoint) return seule((c) => { const origine = f.charge?.sur === 'mains' ? (mat.cableCommun ? ciblePrise(e, f) : e.cotes[c].prise) : e.charge, v = mat.cablePoint.clone().sub(origine); return v.lengthSq() > 1e-8 ? v.normalize().multiplyScalar((e.kg * G) / n) : V(0, 0, 0); });
  if (r === 'direction') { const [y, z] = f.charge.direction || [-1, 0], d = V(0, y, z).normalize().multiplyScalar((e.kg * G) / n); return seule(() => d); } // machine : sens dans lequel la poignée repousse les mains
  if (r.startsWith('tibia') || r === 'pieds' || r === 'bassin' || f.charge?.sur === 'dos') return () => V(0, 0, 0);
  return seule(() => V(0, (-e.kg * G) / n, 0));
}
/** Décalage avant-arrière des appuis (m) à partir duquel la répartition se fait entièrement par levier. */
export const DECALAGE_FENTE = 0.3;
/** Part du poids portée par chaque pied et point d'appui. Pieds côte à côte : partage selon l'appui (pied à plat 2, sur la
 *  pointe 1), sous le centre de gravité. Pieds décalés (fente) : levier entre leurs points d'appui. Entre les deux, passage
 *  progressif selon le décalage, pour que la répartition ne saute pas quand les appuis sont presque au même niveau. */
export function partPieds(e) {
  const L = e.cotes['.L'], R = e.cotes['.R'], z = e.com.z, a = appuiPied(L), b = appuiPied(R);
  const t = THREE.MathUtils.smoothstep(Math.abs(a - b), 0, DECALAGE_FENTE), w0 = poidsPied(L) / (poidsPied(L) + poidsPied(R));
  const w = t === 0 ? w0 : w0 * (1 - t) + THREE.MathUtils.clamp((z - b) / (a - b), 0, 1) * t;
  return { '.L': [w, z * (1 - t) + a * t], '.R': [1 - w, z * (1 - t) + b * t] };
}

/** Répartit un couple d'épaule entre les muscles capables de le produire (moindre fatigue, forces positives). */
function repartit(M, d1, qT, s) {
  const noms = Object.keys(EPAULE), p = d1.clone().multiplyScalar(0.12), B = noms.map((n) => { const [x, y, z] = EPAULE[n]; const o = V(s * x, y, z).applyQuaternion(qT); return croix(p, o.sub(p).normalize()).divideScalar(0.045); });
  const cap = noms.map((n) => FORCE[n]), a = noms.map(() => 0), cible = M.clone().addScaledVector(d1, -M.dot(d1)); // la rotation du bras sur lui-même revient à la coiffe
  for (let it = 0; it < 250; it++) for (let i = 0; i < a.length; i++) { const v = B[i].clone().multiplyScalar(cap[i]), r = cible.clone(); for (let j = 0; j < a.length; j++) if (j !== i) r.addScaledVector(B[j], -a[j] * cap[j]); a[i] = Math.max(0, r.dot(v) / (v.lengthSq() + 60)); }
  return Object.fromEntries(noms.map((n, i) => [n, a[i]]));
}

const C0 = (seg) => seg.find((x) => x.nom === 'haut').p; // le haut du dos, là où il s'appuie
/** Effort relatif de chaque groupe à l'instant courant (1 = couple de référence), le plus fort des deux côtés ; `parCote` reçoit celui de chaque côté. */
export function efforts(e, f, mat, parCote = {}) {
  const out = {}, plus = (k, v, c) => { out[k] = Math.max(out[k] || 0, v); for (const x of c ? [c] : ['.L', '.R']) { const o = (parCote[x] ||= {}); o[k] = Math.max(o[k] || 0, v); } }, Fm = forceMain(e, f, mat), seg = e.segments, P = (m) => V(0, -m * G, 0), soutenu = f.appuiDos, part = partPieds(e);
  for (const [c, s] of COTES) {
    const K = cote(f, c), rigide = K.mains.mode === 'prise' || K.mains.mode === 'paume', k = e.cotes[c], fm = Fm(c), poids = (noms, o) => { const M = V(0, 0, 0); for (const n of noms) { const q = seg.find((x) => x.nom === n && x.c === c); M.add(croix(q.p.clone().sub(o), P(q.m))); } return M; };
    const pc = poids(['lowerarm01', 'wrist'], k.coude), pe = poids(['upperarm01', 'lowerarm01', 'wrist'], k.epaule), rc = k.prise.clone().sub(k.coude), re = k.prise.clone().sub(k.epaule), d1 = k.coude.clone().sub(k.epaule).normalize(); let bon = null;
    // sur une barre rigide les mains peuvent aussi pousser ou tirer sur le côté sans rien déplacer : on garde la solution la moins coûteuse
    for (const u of rigide ? [-0.4, -0.3, -0.2, -0.1, 0, 0.1, 0.2, 0.3, 0.4] : [0]) {
      const F = fm.clone(); F.x += s * u * fm.length(); const ext = pc.clone().add(croix(rc, F)).dot(k.axeCoude), r = repartit(pe.clone().add(croix(re, F)).negate(), d1, e.tronc, s); if (ext > 0) r.triceps = ext / FORCE.triceps; else r.biceps = -ext / FORCE.biceps;
      const cout = Object.values(r).reduce((t, v) => t + v * v, 0); if (!bon || cout < bon.cout) bon = { cout, r };
    }
    for (const [n, v] of Object.entries(bon.r)) plus(n, v, c);
    // jambes : on remonte depuis le sol (ou depuis le boudin de la machine)
    let R = null, pt = null; const J = K.jambes;
    const tib = f.charge?.resistance === 'tibia' ? 1 : f.charge?.resistance === 'tibia-arriere' ? -1 : 0;
    if (f.charge?.resistance === 'pieds') { R = V(0, 1, 0).applyQuaternion(k.quatPied).multiplyScalar((e.kg * G * Math.sin(THREE.MathUtils.degToRad(f.charge.pente ?? 90))) / 2); pt = k.cheville.clone().lerp(k.avantPied, 0.4); } // plateau poussé par les pieds
    else if (f.charge?.resistance === 'bassin') { // corps en pont entre le haut du dos et les pieds
      const zd = C0(seg).z, zp = k.cheville.z * 0.6 + k.avantPied.z * 0.4; pt = V(k.cheville.x, 0, zp); R = V(0, (G * (MASSE * (e.comCorps.z - zd) + e.kg * (e.charge.z - zd))) / (zp - zd) / 2, 0);
    }
    else if (tib) { const t = k.cheville.clone().sub(k.genou).normalize(); R = croix(t, k.axeGenou).multiplyScalar(1).normalize(); R.multiplyScalar(-(e.kg * G) / 2); pt = k.genou.clone().lerp(k.cheville, 0.85); if (croix(pt.clone().sub(k.genou), R).dot(k.axeGenou) * tib < 0) R.negate(); }
    else if (J.mode !== 'libre') { if (J.ancre) { const zp = k.avantPied.z, zm = k.prise.z; R = V(0, (MASSE * G * (zm - e.com.z)) / (zm - zp) / 2, 0); pt = k.avantPied; } else if (f.equilibre === true || f.equilibre === 'pieds') { const [w, z] = part[c]; R = V(0, ((e.masse || MASSE) * G) * w, 0); pt = V(k.cheville.x * 0.6 + k.avantPied.x * 0.4, 0, z); } }
    const moment = (noms, o) => { const M = poids(noms, o); if (R) M.add(croix(pt.clone().sub(o), R)); return M; }, ax = k.axeGenou;
    const Mg = moment(['lowerleg01', 'foot'], k.genou).dot(ax), Mh = moment(['upperleg01', 'lowerleg01', 'foot'], k.hanche).dot(ax), Ma = moment(['foot'], k.cheville).dot(ax), pli = angle(k.genou.clone().sub(k.hanche), k.cheville.clone().sub(k.genou));
    // sens de ax : tourner le tibia dans ce sens plie le genou ; tourner la cuisse dans ce sens étend la hanche
    let ischio = 0;
    if (!R) { if (J.mode === 'libre') { if (Mg > 0) plus('quadriceps', Mg / FORCE.quadriceps, c); else plus('ischios', -Mg / FORCE.ischios, c); if (Mh > 0) plus('flechisseurs-hanche', Mh / FORCE['flechisseurs-hanche'], c); } continue; }
    if (tib) { plus(Mg > 0 ? 'quadriceps' : 'ischios', Math.abs(Mg) / FORCE[Mg > 0 ? 'quadriceps' : 'ischios'], c); continue; }
    if (Mh < 0) { const part = THREE.MathUtils.lerp(0.5, 0.2, THREE.MathUtils.clamp((pli - 20) / 80, 0, 1)); ischio = -Mh * part; plus('ischios', ischio / FORCE.ischios, c); plus('fessiers', (-Mh * (1 - part)) / FORCE.fessiers, c); } else plus('flechisseurs-hanche', Mh / FORCE['flechisseurs-hanche'], c);
    const quad = Mg + ischio * 0.5; if (quad > 0) plus('quadriceps', quad / FORCE.quadriceps, c); else plus('ischios', -quad / FORCE.ischios, c); if (Ma < 0) plus('mollets', -Ma / FORCE.mollets, c); else plus('tibial', Ma / FORCE.tibial, c);
  }
  if (!soutenu) { // bas du dos : tout ce qui est au-dessus, avec la charge
    const o = e.pivotDos, M = V(0, 0, 0); for (const q of seg) if (['upperarm01', 'lowerarm01', 'wrist', 'tete', 'haut'].includes(q.nom)) M.add(croix(q.p.clone().sub(o), P(q.m)));
    for (const [c] of COTES) M.add(croix(e.cotes[c].prise.clone().sub(o), Fm(c))); if (f.charge?.sur === 'dos') M.add(croix(e.charge.clone().sub(o), P(e.kg)));
    const x = M.x; if (x > 0) plus('lombaires', x / FORCE.lombaires); else plus('abdos', -x / FORCE.abdos);
  }
  return out;
}

/** Actions faites par les articulations pendant la phase d'effort, en degrés (plus de 12°). */
export function actions(a, b) { // deux instantanés { A: angles, bras: bras gauche vu du buste, dos, omoplates }
  const o = {}, met = (plus, moins, v) => { if (Math.abs(v) >= 12) o[v > 0 ? plus : moins] = Math.round(Math.abs(v)); };
  for (const j of ['genou', 'coude', 'hanche', 'cheville']) met(`${j}-flexion`, `${j}-extension`, b.A[j] - a.A[j]);
  met('buste-flexion', 'buste-extension', b.dos - a.dos); met('omoplate-protraction', 'omoplate-retraction', b.omoplates - a.omoplates);
  const t = deg(a.bras.angleTo(b.bras)), x = croix(a.bras, b.bras).normalize(); met('epaule-extension', 'epaule-flexion', t * x.x); met('epaule-abduction', 'epaule-adduction', t * x.z); met('epaule-abduction-horizontale', 'epaule-adduction-horizontale', t * x.y); return o;
}
/** Muscles proposés : effort calculé, mais un muscle n'est principal que s'il produit une action vue dans le geste (25° au moins). */
export function propose(efforts, faites) {
  const vues = Object.keys(faites).filter((a) => faites[a] >= 25 || (a.startsWith('omoplate') || a.startsWith('cheville'))), sert = (g) => vues.some((a) => CARTE.muscles[g].actions[a] >= 0.5);
  const m = efforts.filter((x) => !x.maintien && sert(x.groupe)), h = m[0]?.valeur || 0, pr = m.filter((x) => x.valeur > 0.6 * h).slice(0, 3).map((x) => x.groupe), se = efforts.filter((x) => x.valeur > (sert(x.groupe) && !x.maintien ? 0.25 : 0.6) * h).map((x) => x.groupe);
  for (const a of vues) for (const g of capables(a).moteurs) if (!FORCE[g]) se.push(g);
  return { principaux: pr, secondaires: [...new Set(se)].filter((g) => !pr.includes(g)).slice(0, 6) };
}

const PAS = 41;
/** Actions que le contrôle sait mesurer. Les autres (rotations, poignets, cuisses écartées) restent à vérifier à l'œil. */
export const MESUREES = new Set(['genou', 'coude', 'hanche', 'cheville', 'buste', 'epaule'].flatMap((a) => [`${a}-flexion`, `${a}-extension`]).concat(['omoplate-retraction', 'omoplate-protraction', 'epaule-abduction', 'epaule-adduction', 'epaule-abduction-horizontale', 'epaule-adduction-horizontale']));
/** Articulation qui travaille pour chaque groupe : si elle ne bouge presque pas, le muscle maintient la position. */
const ARTICULATION = { pectoraux: 'bras', 'epaules-avant': 'bras', 'epaules-cote': 'bras', 'epaules-arriere': 'bras', dorsaux: 'bras', biceps: 'coude', triceps: 'coude', quadriceps: 'genou', fessiers: 'hanche', ischios: 'hanche', 'flechisseurs-hanche': 'hanche', mollets: 'cheville', tibial: 'cheville', lombaires: 'buste', abdos: 'buste' };
/** Contrôle complet. Renvoie { controles:[{ok,niveau,titre,detail}], efforts:{groupe:max}, angles }. */
export function controle(mv, mat, f = mv.f, { instants = 9 } = {}) {
  const c = mv.c, d = c.d, R = [], dit = (ok, titre, detail, niveau = 'erreur', ecart = 1) => R.push({ ok, titre, detail, niveau: ok ? 'ok' : niveau, ecart: ok ? 0 : ecart }), mm = (v) => v > 0.6 ? 'plus de 60 cm' : `${(v * 100).toFixed(1).replace('.', ',')} cm`;
  if (!c.echantillon) { c.echantillon = []; for (let i = 0; i < d.n; i += PAS) { let b = 0, w = 0; for (let k = 0; k < 4; k++) if (d.sw[i * 4 + k] > w) { w = d.sw[i * 4 + k]; b = d.si[i * 4 + k]; } c.echantillon.push({ i, main: /^(wrist|finger)/.test(d.os[b][0]), av: /^lowerarm/.test(d.os[b][0]) }); } }
  let main = 0, pied = 0, jambe = 0, solMin = 9, eq = 0, tenue = 0; let avant = null; const tr = { charge: 0, corps: 0 }, vues = []; let buste = [999, -999]; let depart; const bustes = [], hauteurs = [], devant = ['bras', 'bassin', 'arc'].includes(f.charge?.sur) && f.charge.resistance !== 'bassin'; // une barre posée sur les hanches passe au-dessus des cuisses
  const ext = {}, pene = new Map(), contact = new Map(), eff = {}, K = Object.fromEntries(COTES.map(([k]) => [k, cote(f, k)])); mat.prepare(mv);
  const S = Object.fromEntries(COTES.map(([k]) => [k, { vues: [], ext: {}, eff: {}, bras: 0, b0: null }])); // chaque côté est suivi à part
  for (let n = 0; n < instants; n++) {
    const p = n / (instants - 1), e = mv.pose(p); c.mesh.updateMatrixWorld(true); mat.maj(e); main = Math.max(main, e.ecartMain); pied = Math.max(pied, e.ecartPied);
    const A = angles(e, f), G1 = e.cotes['.L'], qTi = e.tronc.clone().invert(), vue = { A: A['.L'], bras: G1.coude.clone().sub(G1.epaule).applyQuaternion(qTi).normalize(), dos: val(f.dos?.flexion, p), tete: val(f.dos?.tete, p), omoplates: val(f.dos?.omoplates, p), epaule: G1.epaule.clone(), main: G1.prise.clone(), bassin: c.pos('root'), genou: G1.genou.clone(), cheville: G1.cheville.clone() }; vues.push(vue);
    for (const [k, s] of COTES) { // le bras droit est vu en miroir, comme s'il était gauche
      const o = e.cotes[k], q = S[k], b = o.coude.clone().sub(o.epaule).applyQuaternion(qTi).normalize(); b.x *= s; q.b0 ??= b; q.bras = Math.max(q.bras, angle(q.b0, b)); q.vues.push({ A: A[k], bras: b, dos: vue.dos, omoplates: vue.omoplates, cheville: o.cheville.clone() });
      for (const [a, v] of Object.entries(A[k])) { const x = (q.ext[a] ||= [999, -999]); x[0] = Math.min(x[0], v); x[1] = Math.max(x[1], v); }
    }
    { // travail : force de la charge suivie le long de son trajet, et montée du poids du corps (allée positive = vers l'arrivée) ; un côté à contretemps compte dans son propre sens
      const r = f.charge?.resistance, Fm = forceMain(e, f, mat), pied = G1.avantPied.clone(), t = G1.cheville.clone().sub(G1.genou), an = Math.atan2(t.z, -t.y), n1 = { m: {}, fm: {}, y: e.comCorps.y, k: e.charge.y, pied: pied.sub(vue.bassin), an };
      for (const [k] of COTES) { n1.m[k] = e.cotes[k].prise.clone(); n1.fm[k] = Fm(k); }
      if (avant) { if (r === 'pieds') tr.charge += e.kg * G * Math.sin(THREE.MathUtils.degToRad(f.charge.pente ?? 90)) * (n1.pied.length() - avant.pied.length()); else if (r?.startsWith('tibia')) tr.charge += e.kg * G * 0.85 * t.length() * (n1.an - avant.an) * (r === 'tibia' ? 1 : -1); else if (f.charge?.sur === 'dos' || r === 'bassin') tr.charge += e.kg * G * (n1.k - avant.k); else if (r !== 'corps') tr.charge -= COTES.reduce((x, [k]) => x + (K[k].inverse ? -1 : 1) * n1.m[k].clone().sub(avant.m[k]).dot(avant.fm[k].clone().add(n1.fm[k]).multiplyScalar(0.5)), 0); tr.corps += MASSE * G * (n1.y - avant.y); } avant = n1; }
    A.dos = null; for (const k of Object.values(A)) if (k) for (const [a, v] of Object.entries(k)) { const x = (ext[a] ||= [999, -999]); x[0] = Math.min(x[0], v); x[1] = Math.max(x[1], v); }
    const poignees = mat.solides.filter((s) => s.tenu); if (poignees.length) for (const [c] of COTES) if (K[c].tient) tenue = Math.max(tenue, Math.min(...poignees.map((s) => distances(s, [e.cotes[c].prise]).min)));
    if (f.equilibre) eq = Math.max(eq, Math.abs(e.com.z - e.appuiZ), e.appuiX[0] - e.com.x, e.com.x - e.appuiX[1]); // sur le côté : le poids reste entre les pieds
    const pc = {}; for (const [g, v] of Object.entries(efforts(e, f, mat, pc))) eff[g] = (eff[g] || 0) + (v * v) / instants;
    for (const [k] of COTES) for (const [g, v] of Object.entries(pc[k] || {})) S[k].eff[g] = (S[k].eff[g] || 0) + (v * v) / instants;
    const bu = deg(Math.atan2(V(0, 1, 0).applyQuaternion(e.tronc).z, V(0, 1, 0).applyQuaternion(e.tronc).y)); bustes.push(bu); hauteurs.push(mv.c.pos('root').y); depart ??= { main: e.cotes['.L'].prise.clone(), epaule: e.cotes['.L'].epaule.clone(), devant: e.charge ? e.charge.clone().sub(e.cotes['.L'].epaule).applyQuaternion(e.tronc.clone().invert()).z : 0 }; buste = [Math.min(buste[0], bu), Math.max(buste[1], bu)];
    if (devant) for (const [k] of COTES) if (K[k].jambes.mode !== 'libre') for (const [a, b, r] of [['hanche', 'genou', 0.06], ['genou', 'cheville', 0.045]]) { const A0 = e.cotes[k][a], B0 = e.cotes[k][b], u = (e.charge.y - A0.y) / (B0.y - A0.y); if (u >= 0 && u <= 1) jambe = Math.max(jambe, A0.z + (B0.z - A0.z) * u + r - e.charge.z); } // la barre passe devant les jambes, jamais au travers
    const m = c.matrices(), pts = c.echantillon.map((q) => ({ ...q, p: c.sommet(q.i, m) })), tout = pts.map((q) => q.p), sans = pts.filter((q) => !q.main).map((q) => q.p); for (const q of tout) solMin = Math.min(solMin, q.y);
    for (const s of mat.solides) { const r = distances(s, s.tenu ? sans : tout); if (-r.min > s.tol && -r.min > (pene.get(s.nom)?.v || 0)) pene.set(s.nom, { v: -r.min, p, y: r.ou.y }); if (s.appui) { const k = contact.get(s.o) || { nom: s.nom, v: -9 }; k.v = Math.max(k.v, r.min); contact.set(s.o, k); } if (s.nom === 'un disque') { const y = s.o.getWorldPosition(V(0, 0, 0)).y - s.r; if (y < -0.004) pene.set('le sol (disque)', { v: -y, p }); } }
  }
  const fl = [].concat(f.dos?.flexion ?? 0); ext.dos = [Math.min(...fl), Math.max(...fl)];
  dit(main < 0.01, 'Les mains tiennent la charge', main < 0.01 ? `Écart maximal ${mm(main)}` : `Les bras sont trop courts de ${mm(main)} : rapproche la charge ou la prise`, 'erreur', main * 100);
  if (tenue > 0) dit(tenue < 0.025, 'Les mains suivent la poignée', tenue < 0.025 ? 'La poignée reste dans les mains' : `La poignée s’écarte des mains de ${mm(tenue)} : donne aux mains le même trajet que la poignée (charge.y, charge.z) ou déplace son pivot`, 'erreur', tenue * 50);
  if (COTES.some(([k]) => K[k].jambes.mode !== 'libre')) dit(pied < 0.01, 'Les pieds restent posés', pied < 0.01 ? `Écart maximal ${mm(pied)}` : `Les jambes sont trop courtes de ${mm(pied)} : baisse le bassin ou avance les pieds`, 'erreur', pied * 100);
  for (const [a, [mi, ma]] of Object.entries(ext)) { const L = a === 'poignet' && f.mains.mode === 'paume' ? ['Poignet', 0, 95] : LIMITES[a], ok = mi >= L[1] && ma <= L[2]; dit(ok, `${L[0]} dans ses limites`, `${Math.round(mi)}° à ${Math.round(ma)}° (permis ${L[1]}° à ${L[2]}°)`, a === 'poignet' ? 'attention' : 'erreur', Math.max(L[1] - mi, ma - L[2], 0) / 4); }
  if (f.equilibre) dit(eq < 0.015, 'Équilibre', eq < 0.015 ? 'Le poids reste au-dessus de l’appui' : `Le poids sort de ${mm(eq)}`, 'erreur', eq * 100);
  dit(solMin > -0.015, 'Rien ne traverse le sol', solMin > -0.015 ? `Point le plus bas ${mm(solMin)}` : `Le corps descend de ${mm(-solMin)} sous le sol`, 'erreur', -solMin * 100);
  if (devant) dit(jambe < 0.02, 'La barre passe devant les jambes', jambe < 0.02 ? 'Trajet libre' : `Les jambes gênent la barre de ${mm(jambe)} : recule les hanches ou plie moins les genoux`, 'erreur', jambe * 100);
  dit(pene.size === 0, 'Le corps ne traverse pas le matériel', pene.size ? [...pene].map(([n, q]) => `${n} : ${mm(q.v)} à ${Math.round(q.p * 100)} % du geste`).join(' ; ') : `${mat.solides.length} pièces testées`, 'erreur', [...pene.values()].reduce((t, q) => t + q.v * 100, 0));
  for (const k of contact.values()) if (f.position !== 'assis' || k.nom !== 'le dossier du banc') dit(k.v < 0.015, `Contact avec ${k.nom}`, k.v < 0.015 ? 'Le corps reste appuyé' : `Le corps décolle de ${mm(k.v)}`, 'attention', k.v * 100);
  const pont = { pieds: 'le plateau poussé par les pieds', bassin: 'le pont sur les hanches', tibia: 'le boudin poussé par les jambes', 'tibia-arriere': 'le boudin tiré par les jambes' }[f.charge?.resistance]; // ces appuis partagent encore la charge moitié-moitié entre les côtés
  if (pont && f.droite?.jambes) dit(false, 'Côté droit réglé à part', `Le moteur ne sait pas encore répartir ${pont} entre deux jambes réglées différemment : les efforts seraient faux. Retire droite.jambes.`);
  else if (f.jambes.ancre && (f.droite?.jambes || f.droite?.mains)) dit(false, 'Côté droit réglé à part', 'Le moteur ne sait pas encore répartir le corps porté entre les mains et la pointe des pieds quand les deux côtés diffèrent : les efforts seraient faux. Retire droite.mains et droite.jambes.');
  if (f.charge?.resistance === 'cable' && !mat.cablePoint) dit(false, 'Câble relié à une poulie', 'Ajoute la poulie haute, ou une machine avec une pièce « cable »');
  for (const a of mat.alertes) dit(false, 'Matériel', a);
  const bougeDe = (x, bras) => ({ bras, buste: f.appuiDos ? 0 : buste[1] - buste[0], coude: x.coude[1] - x.coude[0], genou: x.genou[1] - x.genou[0], hanche: x.hanche[1] - x.hanche[0], cheville: x.cheville[1] - x.cheville[0] });
  const bilanDe = (E, b) => Object.entries(E).map(([g, v]) => ({ groupe: g, valeur: Math.sqrt(v), maintien: b[ARTICULATION[g]] < 15 })).sort((x, y) => y.valeur - x.valeur);
  const bilan = bilanDe(eff, bougeDe(ext, Math.max(S['.L'].bras, S['.R'].bras))), monte = f.effort !== 'retour', s = monte ? 1 : -1, J = Math.round(s * (tr.charge + tr.corps));
  for (const [k] of COTES) { const v = S[k].vues, [va, vb] = monte !== K[k].inverse ? [v[0], v.at(-1)] : [v.at(-1), v[0]], q = S[k]; q.faites = actions(va, vb); q.bilan = bilanDe(q.eff, bougeDe(q.ext, q.bras)); q.pr = (K[k].muscles.principaux || []).map(groupeDe); q.se = (K[k].muscles.secondaires || []).map(groupeDe); }
  const faites = { ...S['.L'].faites }; for (const [a, v] of Object.entries(S['.R'].faites)) faites[a] = Math.max(faites[a] || 0, v);
  /** Constats sur les muscles colorés, faits pour chaque côté : dits une fois s'ils sont pareils, sinon côté par côté. */
  const deuxCotes = (fn) => { const [a, b] = COTES.map(([k]) => fn(S[k])), l = JSON.stringify(a) === JSON.stringify(b) ? a : [...a.map((x) => [x[0], `${x[1]} (côté gauche)`, ...x.slice(2)]), ...b.map((x) => [x[0], `${x[1]} (côté droit)`, ...x.slice(2)])]; for (const x of l) dit(...x); };
  deuxCotes(({ bilan: bl, pr, se }) => {
    const tri = bl.filter((x) => !x.maintien), haut = tri[0]; if (!haut || haut.valeur <= 0.02) return [];
    const noms = (l) => l.map((x) => GROUPES[x.groupe].nom.toLowerCase()).join(', '), cles = tri.filter((x) => x.valeur > 0.6 * haut.valeur), oublies = tri.filter((x) => x.valeur > 0.5 * haut.valeur && !pr.includes(x.groupe) && !se.includes(x.groupe));
    return [[pr.some((g) => cles.some((x) => x.groupe === g)), 'Muscles en rouge cohérents avec l’effort calculé', `Effort calculé le plus fort : ${noms(cles)}`, 'attention'], ...(oublies.length ? [[false, 'Muscles peut-être oubliés', noms(oublies), 'attention']] : [])];
  });
  deuxCotes(({ bilan: bl, pr, faites: fa }) => pr.filter((g) => !Object.keys(fa).some((a) => CARTE.muscles[g]?.actions[a]) && !bl.some((x) => x.groupe === g && x.valeur > 0.1)).map((g) => [false, `${GROUPES[g]?.nom || g} en rouge sans raison`, `Aucune action faite ne vient de ce muscle (vu : ${Object.keys(fa).map((a) => ACTIONS[a]).join(', ') || 'rien ne bouge'})`, 'attention']));
  // Les deux côtés comparés instant par instant : amplitude de chaque côté et plus grand écart entre eux, pour chaque articulation (°).
  const amp = (l) => Math.max(...l) - Math.min(...l), decale = (a, b) => Math.max(Math.abs(Math.min(...a) - Math.min(...b)), Math.abs(Math.max(...a) - Math.max(...b))), centre = (l) => { const m = l[0].map((_, k) => l.reduce((s, x) => s + x[k], 0) / l.length); return l.map((x) => x.map((v, k) => v - m[k])); }, cotes = ['genou', 'coude', 'hanche', 'epaule'].map((j) => { const [a, b] = COTES.map(([k]) => S[k].vues.map((x) => x.A[j])); const [u, v] = COTES.map(([k]) => centre(S[k].vues.map((x) => (j === 'epaule' ? x.bras.toArray() : [x.A[j]])))); return { j, a: amp(a), b: amp(b), ecart: Math.max(...a.map((x, i) => Math.abs(x - b[i]))), fixe: decale(a, b), contre: u.reduce((s, x, i) => s + x.reduce((t, y, k) => t + y * v[i][k], 0), 0) < 0, elan: j === 'epaule' ? Math.min(S['.L'].bras, S['.R'].bras) : Math.min(amp(a), amp(b)) }; });
  // Le mouvement contre le geste annoncé. Un geste qu'on ne sait pas mesurer le dit : jamais un silence.
  const geste = CARTE.gestes[f.geste], prevu = geste?.actions.filter((a) => MESUREES.has(a)) || [], haute = Math.max(0, ...Object.values(faites)), fort = Math.max(0, ...prevu.map((a) => faites[a] || 0));
  // Alterner, c'est partir en sens contraire avec assez d'amplitude des deux côtés : un simple décalage ne suffit pas.
  const alterne = geste?.alterne || [], manque = alterne.length ? Math.max(0, CARTE.asymetrie.angle - Math.max(...cotes.filter((x) => alterne.includes(x.j) && x.contre).map((x) => x.elan), 0)) : 0, vu = Object.entries(faites).map(([a, v]) => `${ACTIONS[a]} ${v}°`).join(', ') || 'rien ne bouge';
  const aussi = Object.keys(geste?.aussi || {}), complet = Object.entries(geste?.aussi || {}).every(([a, min]) => faites[a] >= min) && (!geste?.dont || geste.dont.some((a) => faites[a]));
  const promis = simple(f.nom || '');
  // Ce que les seules actions ne disent pas : un membre qui doit rester tendu, des bras qui partent de haut, des pieds qui quittent le sol.
  const pliees = Object.entries(geste?.tendu || {}).map(([a, max]) => ({ a, max, vu: Math.round(Math.max(...COTES.map(([k]) => S[k].ext[a][1]))) })).filter((x) => x.vu > x.max);
  const tendu = !pliees.length, raide = pliees.map((x) => `. Garde le ${x.a} sous ${x.max}° (vu ${x.vu}°)`).join(''), trop = pliees.reduce((s, x) => s + (x.vu - x.max) / 10, 0);
  if (geste?.maintien) { // tout le trajet, pas seulement le départ et l'arrivée : un aller-retour bouge aussi
    const trajet = Math.round(Math.max(haute, amp(vues.map((x) => x.dos)), amp(vues.map((x) => x.omoplates)), amp(vues.map((x) => x.tete)), ...COTES.flatMap(([k]) => [S[k].bras, ...['genou', 'coude', 'hanche', 'cheville'].map((a) => S[k].ext[a][1] - S[k].ext[a][0])])));
    // Une jambe qui s’écarte ne change aucun angle mesuré : le pied, lui, se déplace. À l’horizontale, 12 cm font environ 8° à la hanche, un
    // balancement de 5° passe. En hauteur rien ne se balance : 5 cm, c’est le corps qui monte ou descend.
    const ecarts = COTES.flatMap(([k]) => S[k].vues.map((x) => x.cheville.clone().sub(S[k].vues[0].cheville))), glisse = Math.max(...ecarts.map((d) => Math.hypot(d.x, d.z))), monter = Math.max(...ecarts.map((d) => Math.abs(d.y)));
    const tenu = trajet < 12 && glisse < 0.12 && monter < 0.05;
    dit(tenu, 'Le mouvement est bien celui du geste', `« ${geste.nom} » : rien ne doit bouger. Vu : ${tenu ? 'rien ne bouge' : `jusqu’à ${trajet}° et un pied déplacé de ${mm(glisse)} à plat, ${mm(monter)} en hauteur, pendant le geste`}`, 'erreur', 1 + trajet / 10 + (glisse + monter) * 10);
    // « Une main », « une jambe » : rien ne bouge, c’est la posture qui distingue les côtés (main libre, pied levé).
    const main = mv.etat.tient.length === 1, jambe = Math.min(...S['.L'].vues.map((x, i) => Math.abs(x.cheville.y - S['.R'].vues[i].cheville.y))) >= 0.05;
    for (const [mots, ok, quoi, regle] of [['(une|un) (main|bras)', main, 'une seule main tient', 'droite.mainLibre true'], ['(une|un) (jambe|pied)', jambe, 'un pied est levé', 'droite.jambes.genou ou droite.jambes.hanche'], ['unilateral(e|es|aux)?', main || jambe, 'un seul côté travaille', 'droite.mainLibre true, ou droite.jambes']])
      if (new RegExp(` (${mots}) `).test(promis)) dit(ok, 'Le nom est respecté', `Le nom annonce : ${quoi}. ${regle}`);
  } else if (geste?.trajet) { // un cercle revient à son départ : c’est le chemin parcouru qui compte
    const { bras, pieds = 0, cote: ouvert, petits } = geste.trajet, leve = Math.round(Math.min(S['.L'].bras, S['.R'].bras)), ecarte = amp(S['.L'].vues.map((x, i) => x.cheville.x - S['.R'].vues[i].cheville.x));
    const dehors = (x, seuil) => x.bras.x >= Math.sin(THREE.MathUtils.degToRad(seuil)), lateral = !ouvert || COTES.every(([k]) => S[k].vues.some((x) => dehors(x, ouvert)));
    // Limite : une fiche décrit une courbe de trois poses, pas une boucle. Un petit cercle y est un va-et-vient à l’horizontale : une simple pulsation des bras passe aussi.
    // Limite : les passages d’épaules (423, 443) se valident avec une élévation latérale, ni l’élastique ni le bâton ne sont exigés.
    const cercles = petits && new RegExp(` (${petits.mots}) `).test(promis) && leve >= petits.bras && COTES.every(([k]) => S[k].vues.every((x) => Math.abs(x.A.epaule - 90) <= 25 && dehors(x, 45)));
    dit((leve >= bras || cercles) && ecarte >= pieds && lateral && tendu, 'Le mouvement est bien celui du geste', `« ${geste.nom} » demande des bras qui parcourent au moins ${bras}°${ouvert ? ' en passant sur le côté' : ''}${petits ? ` (ou, pour des ${petits.mots}, de petits cercles bras à l’horizontale)` : ''}${pieds ? ` et des pieds qui s’écartent d’au moins ${mm(pieds)}` : ''}. Vu : ${leve}°${pieds ? ` et ${mm(ecarte)}` : ''}${lateral ? '' : ', bras jamais sur le côté'}${raide}`, 'erreur', 1 + Math.max(0, bras - leve) / 10 + Math.max(0, pieds - ecarte) * 10 + (lateral ? 0 : 1) + trop);
  } else if (prevu.length && f.geste !== 'gainage') {
    // Limites : le moteur compare des angles et des positions, sans élan. Un tirage vertical passe pour le ski-ergomètre, un squat sur la pointe des pieds pour un saut,
    // de même qu’une simple montée sur les pointes, debout.
    // Une réception se juge sur la flexion seule : elle ne se distingue pas d’un squat.
    const h = geste.hauteur, haut = !h || COTES.every(([k]) => S[k].ext.epaule[1] >= h.haut && S[k].ext.epaule[0] <= h.bas);
    const v = geste.envol, envol = !v || new RegExp(` (${v.sauf}) `).test(promis) || COTES.some(([k]) => S[k].ext.cheville[0] <= -v.pointe || amp(S[k].vues.map((x) => x.cheville.y)) >= v.pied);
    dit(fort >= 12 && fort >= 0.5 * haute && !manque && complet && tendu && haut && envol, 'Le mouvement est bien celui du geste', `« ${geste.nom} » demande : ${prevu.map((a) => ACTIONS[a]).join(', ')}${aussi.length ? `, avec ${aussi.map((a) => ACTIONS[a]).join(', ')}` : ''}${alterne.length ? `, les deux côtés à contretemps (${alterne.join(' ou ')}, droite.inverse)` : ''}. Vu : ${vu}${manque ? ', sans alternance' : ''}${geste.dont ? ` (il faut au moins : ${geste.dont.map((a) => ACTIONS[a]).join(' ou ')})` : ''}${raide}${haut ? '' : `. Les bras partent de haut (${h.haut}° au moins) et finissent en bas (${h.bas}° au plus)`}${envol ? '' : '. Les pieds quittent le sol (jambes.hauteur ou bassin.y) ou poussent sur la pointe (jambes.talon ou jambes.cheville)'}`, 'erreur', 1 + Math.max(0, 0.5 * haute - fort) / 10 + manque / 10 + (complet ? 0 : 1) + trop + (haut ? 0 : 1) + (envol ? 0 : 1));
  } else if (geste) dit(false, 'Mouvement non vérifié', `« ${geste.nom} » ne se mesure pas : à relire à l’œil`, 'attention', 0);
  const place = CARTE.positions[f.position]; if (place?.buste) { const [a, b] = place.buste, loin = (v) => Math.max(a - v, v - b, 0), ec = Math.min(...bustes.map(loin)); dit(ec === 0, 'La posture est bien celle annoncée', `« ${place.nom} » demande un buste entre ${a}° et ${b}° (0 droit, négatif vers l’arrière). Vu : ${Math.round(bustes[0])}° à ${Math.round(bustes.at(-1))}°. Change bassin.angle, ou pars d’un modèle de cette position`, 'erreur', 1 + ec / 10); }
  // Ce que le nom promet doit se voir : prise large, front squat, assis, incliné…
  const ecartCotes = Math.max(...cotes.map((x) => x.ecart)), piedsDecales = Math.max(...S['.L'].vues.map((x, i) => Math.abs(x.cheville.z - S['.R'].vues[i].cheville.z)));
  const D = depart, mesures = { 'ecart-mains': () => D.main.x - D.epaule.x, 'charge-devant': () => D.devant, prise: () => val(f.mains.prise ?? 0, 1), banc: () => f.materiel?.find((m) => m.type === 'banc')?.angle ?? 0, assis: () => +/^assis/.test(f.position),
    'pieds-decales': () => piedsDecales, 'ecart-cotes': () => ecartCotes, alterne: () => Math.max(...cotes.map((x) => Math.min(x.a, x.b, x.ecart))), 'un-cote': () => Math.max(...cotes.map((x) => Math.abs(x.a - x.b))) };
  for (const x of CARTE.exigences) if (!(geste?.maintien && ['un-cote', 'alterne'].includes(x.mesure)) && new RegExp(` (${x.mots}) `).test(promis) && !(x.sauf && new RegExp(x.sauf).test(promis))) { const v = mesures[x.mesure](), ec = Math.max((x.min ?? -1e9) - v, v - (x.max ?? 1e9), 0); dit(ec <= 1e-6, 'Le nom est respecté', `Le nom annonce : ${x.dit}. ${x.regle}`, 'erreur', 1 + Math.min(1, ec)); }
  const U = CARTE.asymetrie, enPhase = (x) => !(alterne.includes(x.j) && x.contre), inegal = Math.max(...cotes.map((x) => (enPhase(x) ? x.ecart : x.fixe) / U.angle), (cotes.every((x) => !['genou', 'hanche'].includes(x.j) || enPhase(x) || x.elan < U.angle) ? piedsDecales : decale(...COTES.map(([k]) => S[k].vues.map((x) => x.cheville.z)))) / U.pieds); // et l'inverse : des côtés différents doivent être annoncés par le nom
  if (inegal >= 1 && !new RegExp(` (${U.mots}) `).test(promis)) dit(false, 'Le nom est respecté', `${U.dit} (jusqu’à ${Math.round(ecartCotes)}° d’écart entre les côtés, pieds décalés de ${mm(piedsDecales)}). ${U.regle}`, 'erreur', Math.min(2, inegal));
  if (place?.hauteur) { const [a, b] = place.hauteur, ec = Math.min(...hauteurs.map((v) => Math.max(a - v, v - b, 0))); dit(ec === 0, 'Le bassin est à la hauteur annoncée', `« ${place.nom} » demande un bassin entre ${a} et ${b} m du sol à un moment du geste. Vu : ${hauteurs[0].toFixed(2)} à ${hauteurs.at(-1).toFixed(2)} m. Redonne la position avec modifier, elle place le corps`, 'erreur', 1 + ec * 10); }
  const n2 = (v) => [v.x, v.y, v.z].map((x) => Math.round(x * 100) / 100), rep = (v) => Object.fromEntries(['epaule', 'main', 'bassin', 'genou', 'cheville'].map((k) => [k, n2(v[k])]));
  const travail = { charge: Math.round(s * tr.charge), corps: Math.round(s * tr.corps), total: J, puissance: Math.round(J / (monte ? f.tempo.aller : f.tempo.retour)) };
  return { actions: faites, travail, muscles: propose(bilan, faites), reperes: { depart: rep(vues[0]), arrivee: rep(vues.at(-1)) }, controles: R, efforts: bilan, amplitudes: ext, ok: R.every((x) => x.niveau !== 'erreur') };
}
export const depuisCatalogue = (t) => [...new Set((t || '').split(/,\s*/).flatMap((m) => DU_CATALOGUE[m] || []))];
