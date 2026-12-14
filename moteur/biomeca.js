// Contrôle d'une fiche : géométrie, articulations, contacts, équilibre, puis effort musculaire estimé.
// Modèle volontairement simple : corps immobile à chaque instant (pas d'élan), un seul sujet de 80 kg.
// Les repères d'effort FORCE sont des réglages de départ, pas des mesures : ils servent à classer les muscles entre eux.
import * as THREE from 'three';
import { V } from './corps.js';
import { COTES, MASSE } from './mouvement.js';
import { distances } from './materiel.js';
import { GROUPES, DU_CATALOGUE } from './muscles.js';

const G = 9.81, deg = THREE.MathUtils.radToDeg, croix = (a, b) => new THREE.Vector3().crossVectors(a, b), angle = (a, b) => deg(a.angleTo(b));
export const LIMITES = { genou: ['Genou', -2, 150], coude: ['Coude', -2, 150], hanche: ['Hanche', -25, 128], cheville: ['Cheville', -50, 40], poignet: ['Poignet', 0, 40], epaule: ['Épaule', 0, 180], dos: ['Dos', -30, 45] };
/** Couple de référence par groupe, pour un côté (N·m). Réglage à affiner avec des mesures publiées. */
export const FORCE = { pectoraux: 110, 'epaules-avant': 85, 'epaules-cote': 60, 'epaules-arriere': 50, dorsaux: 120, biceps: 80, triceps: 80, quadriceps: 260, fessiers: 230, ischios: 170, mollets: 170, tibial: 50, 'flechisseurs-hanche': 130, lombaires: 380, abdos: 220 };
// Point d'où chaque muscle tire le bras, vu de l'épaule (m) : vers l'extérieur, vers le haut, vers l'avant.
const EPAULE = { pectoraux: [-0.07, -0.05, 0.13], 'epaules-avant': [-0.01, 0.08, 0.06], 'epaules-cote': [0.03, 0.09, 0], 'epaules-arriere': [-0.04, 0.03, -0.09], dorsaux: [-0.14, -0.26, -0.1] };

export function angles(e, f) {
  const o = {}; for (const [c] of COTES) {
    const k = e.cotes[c], cu = k.genou.clone().sub(k.hanche), ti = k.cheville.clone().sub(k.genou), br = k.coude.clone().sub(k.epaule), av = k.poignet.clone().sub(k.coude), qb = e.bassinQ.clone().invert();
    const u = cu.clone().applyQuaternion(qb), pied = V(0, 0, 1).applyQuaternion(k.quatPied);
    o[c] = { genou: angle(cu, ti), coude: angle(br, av), hanche: deg(Math.atan2(u.z, -u.y)), cheville: 90 - angle(ti.clone().negate(), pied), poignet: angle(av, k.main), epaule: angle(br, V(0, -1, 0).applyQuaternion(e.tronc)) };
  } return o;
}

/** Force exercée sur chaque main (N), selon ce que l'on tient. */
function forceMain(e, f, mat) {
  const r = f.charge?.resistance || 'poids', L = e.cotes['.L'];
  if (r === 'corps') { if (f.jambes.ancre) { const zp = L.avantPied.z, zm = L.prise.z; return () => V(0, MASSE * G * (e.com.z - zp) / (zm - zp) / 2, 0); } return () => V(0, MASSE * G / 2, 0); }
  if (r === 'cable' && mat?.cablePoint) { const d = mat.cablePoint.clone().sub(e.charge).normalize().multiplyScalar((e.kg * G) / 2); return () => d; }
  if (r === 'tibia' || f.charge?.sur === 'dos') return () => V(0, 0, 0);
  return () => V(0, (-e.kg * G) / 2, 0);
}

/** Répartit un couple d'épaule entre les muscles capables de le produire (moindre fatigue, forces positives). */
function repartit(M, d1, qT, s) {
  const noms = Object.keys(EPAULE), p = d1.clone().multiplyScalar(0.12), B = noms.map((n) => { const [x, y, z] = EPAULE[n]; const o = V(s * x, y, z).applyQuaternion(qT); return croix(p, o.sub(p).normalize()).divideScalar(0.045); });
  const cap = noms.map((n) => FORCE[n]), a = noms.map(() => 0), cible = M.clone().addScaledVector(d1, -M.dot(d1)); // la rotation du bras sur lui-même revient à la coiffe
  for (let it = 0; it < 250; it++) for (let i = 0; i < a.length; i++) { const v = B[i].clone().multiplyScalar(cap[i]), r = cible.clone(); for (let j = 0; j < a.length; j++) if (j !== i) r.addScaledVector(B[j], -a[j] * cap[j]); a[i] = Math.max(0, r.dot(v) / (v.lengthSq() + 60)); }
  return Object.fromEntries(noms.map((n, i) => [n, a[i]]));
}

/** Effort relatif de chaque groupe à l'instant courant (1 = couple de référence). */
export function efforts(e, f, mat) {
  const out = {}, plus = (k, v) => { out[k] = Math.max(out[k] || 0, v); }, Fm = forceMain(e, f, mat), seg = e.segments, P = (m) => V(0, -m * G, 0), soutenu = f.appuiDos, rigide = f.mains.mode === 'prise' || f.mains.mode === 'paume';
  for (const [c, s] of COTES) {
    const k = e.cotes[c], fm = Fm(), poids = (noms, o) => { const M = V(0, 0, 0); for (const n of noms) { const q = seg.find((x) => x.nom === n && x.c === c); M.add(croix(q.p.clone().sub(o), P(q.m))); } return M; };
    const pc = poids(['lowerarm01', 'wrist'], k.coude), pe = poids(['upperarm01', 'lowerarm01', 'wrist'], k.epaule), rc = k.prise.clone().sub(k.coude), re = k.prise.clone().sub(k.epaule), d1 = k.coude.clone().sub(k.epaule).normalize(); let bon = null;
    // sur une barre rigide les mains peuvent aussi pousser ou tirer sur le côté sans rien déplacer : on garde la solution la moins coûteuse
    for (const u of rigide ? [-0.4, -0.3, -0.2, -0.1, 0, 0.1, 0.2, 0.3, 0.4] : [0]) {
      const F = fm.clone(); F.x += s * u * fm.length(); const ext = pc.clone().add(croix(rc, F)).dot(k.axeCoude), r = repartit(pe.clone().add(croix(re, F)).negate(), d1, e.tronc, s); if (ext > 0) r.triceps = ext / FORCE.triceps; else r.biceps = -ext / FORCE.biceps;
      const cout = Object.values(r).reduce((t, v) => t + v * v, 0); if (!bon || cout < bon.cout) bon = { cout, r };
    }
    for (const [n, v] of Object.entries(bon.r)) plus(n, v);
    // jambes : on remonte depuis le sol (ou depuis le boudin de la machine)
    let R = null, pt = null; const J = f.jambes;
    if (f.charge?.resistance === 'tibia') { const t = k.cheville.clone().sub(k.genou).normalize(); R = croix(t, k.axeGenou).multiplyScalar(1).normalize(); R.multiplyScalar(-(e.kg * G) / 2); pt = k.genou.clone().lerp(k.cheville, 0.85); if (croix(pt.clone().sub(k.genou), R).dot(k.axeGenou) < 0) R.negate(); }
    else if (J.mode !== 'libre') { if (J.ancre) { const zp = k.avantPied.z, zm = k.prise.z; R = V(0, (MASSE * G * (zm - e.com.z)) / (zm - zp) / 2, 0); pt = k.avantPied; } else if (f.equilibre === true || f.equilibre === 'pieds') { R = V(0, ((e.masse || MASSE) * G) / 2, 0); pt = V(k.cheville.x * 0.6 + k.avantPied.x * 0.4, 0, e.com.z); } }
    const moment = (noms, o) => { const M = poids(noms, o); if (R) M.add(croix(pt.clone().sub(o), R)); return M; }, ax = k.axeGenou;
    const Mg = moment(['lowerleg01', 'foot'], k.genou).dot(ax), Mh = moment(['upperleg01', 'lowerleg01', 'foot'], k.hanche).dot(ax), Ma = moment(['foot'], k.cheville).dot(ax), pli = angle(k.genou.clone().sub(k.hanche), k.cheville.clone().sub(k.genou));
    // sens de ax : tourner le tibia dans ce sens plie le genou ; tourner la cuisse dans ce sens étend la hanche
    let ischio = 0;
    if (!R && !(f.charge?.resistance === 'tibia')) { if (J.mode === 'libre') { if (Mg > 0) plus('quadriceps', Mg / FORCE.quadriceps); else plus('ischios', -Mg / FORCE.ischios); if (Mh > 0) plus('flechisseurs-hanche', Mh / FORCE['flechisseurs-hanche']); } continue; }
    if (f.charge?.resistance === 'tibia') { plus('quadriceps', Math.max(0, Mg) / FORCE.quadriceps); continue; }
    if (Mh < 0) { const part = THREE.MathUtils.lerp(0.5, 0.2, THREE.MathUtils.clamp((pli - 20) / 80, 0, 1)); ischio = -Mh * part; plus('ischios', ischio / FORCE.ischios); plus('fessiers', (-Mh * (1 - part)) / FORCE.fessiers); } else plus('flechisseurs-hanche', Mh / FORCE['flechisseurs-hanche']);
    const quad = Mg + ischio * 0.5; if (quad > 0) plus('quadriceps', quad / FORCE.quadriceps); else plus('ischios', -quad / FORCE.ischios); if (Ma < 0) plus('mollets', -Ma / FORCE.mollets); else plus('tibial', Ma / FORCE.tibial);
  }
  if (!soutenu) { // bas du dos : tout ce qui est au-dessus, avec la charge
    const o = e.pivotDos, M = V(0, 0, 0); for (const q of seg) if (['upperarm01', 'lowerarm01', 'wrist', 'tete', 'haut'].includes(q.nom)) M.add(croix(q.p.clone().sub(o), P(q.m)));
    for (const [c] of COTES) M.add(croix(e.cotes[c].prise.clone().sub(o), Fm())); if (f.charge?.sur === 'dos') M.add(croix(e.charge.clone().sub(o), P(e.kg)));
    const x = M.x; if (x > 0) plus('lombaires', x / FORCE.lombaires); else plus('abdos', -x / FORCE.abdos);
  }
  return out;
}

const PAS = 41;
/** Articulation qui travaille pour chaque groupe : si elle ne bouge presque pas, le muscle maintient la position. */
const ARTICULATION = { pectoraux: 'bras', 'epaules-avant': 'bras', 'epaules-cote': 'bras', 'epaules-arriere': 'bras', dorsaux: 'bras', biceps: 'coude', triceps: 'coude', quadriceps: 'genou', fessiers: 'hanche', ischios: 'hanche', 'flechisseurs-hanche': 'hanche', mollets: 'cheville', tibial: 'cheville', lombaires: 'buste', abdos: 'buste' };
/** Contrôle complet. Renvoie { controles:[{ok,niveau,titre,detail}], efforts:{groupe:max}, angles }. */
export function controle(mv, mat, f = mv.f, { instants = 9 } = {}) {
  const c = mv.c, d = c.d, R = [], dit = (ok, titre, detail, niveau = 'erreur') => R.push({ ok, titre, detail, niveau: ok ? 'ok' : niveau }), mm = (v) => `${(v * 100).toFixed(1).replace('.', ',')} cm`;
  if (!c.echantillon) { c.echantillon = []; for (let i = 0; i < d.n; i += PAS) { let b = 0, w = 0; for (let k = 0; k < 4; k++) if (d.sw[i * 4 + k] > w) { w = d.sw[i * 4 + k]; b = d.si[i * 4 + k]; } c.echantillon.push({ i, main: /^(wrist|finger)/.test(d.os[b][0]), av: /^lowerarm/.test(d.os[b][0]) }); } }
  let main = 0, pied = 0, jambe = 0, solMin = 9, eq = 0, appuiMin = 9, appuiMax = 0; let b0, bras = 0, buste = [999, -999]; const ext = {}, pene = new Map(), contact = new Map(), eff = {};
  for (let n = 0; n < instants; n++) {
    const p = n / (instants - 1), e = mv.pose(p); c.mesh.updateMatrixWorld(true); mat.maj(e); main = Math.max(main, e.ecartMain); pied = Math.max(pied, e.ecartPied);
    const A = angles(e, f); A.dos = null; for (const k of Object.values(A)) if (k) for (const [a, v] of Object.entries(k)) { const x = (ext[a] ||= [999, -999]); x[0] = Math.min(x[0], v); x[1] = Math.max(x[1], v); }
    if (f.equilibre) eq = Math.max(eq, Math.abs(e.com.z - e.appuiZ));
    for (const [g, v] of Object.entries(efforts(e, f, mat))) eff[g] = (eff[g] || 0) + (v * v) / instants;
    const br = e.cotes['.L'].coude.clone().sub(e.cotes['.L'].epaule).applyQuaternion(e.tronc.clone().invert()).normalize(); b0 ??= br; bras = Math.max(bras, angle(b0, br)); const bu = deg(Math.atan2(V(0, 1, 0).applyQuaternion(e.tronc).z, V(0, 1, 0).applyQuaternion(e.tronc).y)); buste = [Math.min(buste[0], bu), Math.max(buste[1], bu)];
    if (['bras', 'bassin', 'arc'].includes(f.charge?.sur) && f.jambes.mode !== 'libre') for (const [a, b, r] of [['hanche', 'genou', 0.06], ['genou', 'cheville', 0.045]]) { const A0 = e.cotes['.L'][a], B0 = e.cotes['.L'][b], u = (e.charge.y - A0.y) / (B0.y - A0.y); if (u >= 0 && u <= 1) jambe = Math.max(jambe, A0.z + (B0.z - A0.z) * u + r - e.charge.z); } // la barre passe devant les jambes, jamais au travers
    const m = c.matrices(), pts = c.echantillon.map((q) => ({ ...q, p: c.sommet(q.i, m) })), tout = pts.map((q) => q.p), sans = pts.filter((q) => !q.main).map((q) => q.p); for (const q of tout) solMin = Math.min(solMin, q.y);
    for (const s of mat.solides) { const r = distances(s, s.tenu ? sans : tout); if (-r.min > s.tol && -r.min > (pene.get(s.nom)?.v || 0)) pene.set(s.nom, { v: -r.min, p, y: r.ou.y }); if (s.appui) { const k = contact.get(s.o) || { nom: s.nom, v: -9 }; k.v = Math.max(k.v, r.min); contact.set(s.o, k); } if (s.nom === 'un disque') { const y = s.o.getWorldPosition(V(0, 0, 0)).y - s.r; if (y < -0.004) pene.set('le sol (disque)', { v: -y, p }); } }
  }
  const fl = [].concat(f.dos?.flexion ?? 0); ext.dos = [Math.min(...fl), Math.max(...fl)];
  dit(main < 0.01, 'Les mains tiennent la charge', main < 0.01 ? `Écart maximal ${mm(main)}` : `Les bras sont trop courts de ${mm(main)} : rapproche la charge ou la prise`);
  if (f.jambes.mode !== 'libre') dit(pied < 0.01, 'Les pieds restent posés', pied < 0.01 ? `Écart maximal ${mm(pied)}` : `Les jambes sont trop courtes de ${mm(pied)} : baisse le bassin ou avance les pieds`);
  for (const [a, [mi, ma]] of Object.entries(ext)) { const L = a === 'poignet' && f.mains.mode === 'paume' ? ['Poignet', 0, 95] : LIMITES[a], ok = mi >= L[1] && ma <= L[2]; dit(ok, `${L[0]} dans ses limites`, `${Math.round(mi)}° à ${Math.round(ma)}° (permis ${L[1]}° à ${L[2]}°)`, a === 'poignet' ? 'attention' : 'erreur'); }
  if (f.equilibre) dit(eq < 0.015, 'Équilibre', eq < 0.015 ? 'Le poids reste au-dessus de l’appui' : `Le poids sort de ${mm(eq)}`);
  dit(solMin > -0.015, 'Rien ne traverse le sol', solMin > -0.015 ? `Point le plus bas ${mm(solMin)}` : `Le corps descend de ${mm(-solMin)} sous le sol`);
  if (['bras', 'bassin', 'arc'].includes(f.charge?.sur)) dit(jambe < 0.02, 'La barre passe devant les jambes', jambe < 0.02 ? 'Trajet libre' : `Les jambes gênent la barre de ${mm(jambe)} : recule les hanches ou plie moins les genoux`);
  dit(pene.size === 0, 'Le corps ne traverse pas le matériel', pene.size ? [...pene].map(([n, q]) => `${n} : ${mm(q.v)} à ${Math.round(q.p * 100)} % du geste`).join(' ; ') : `${mat.solides.length} pièces testées`);
  for (const k of contact.values()) dit(k.v < 0.015, `Contact avec ${k.nom}`, k.v < 0.015 ? 'Le corps reste appuyé' : `Le corps décolle de ${mm(k.v)}`, 'attention');
  for (const a of mat.alertes) dit(false, 'Matériel', a);
  const bouge = { bras, buste: f.appuiDos ? 0 : buste[1] - buste[0], coude: ext.coude[1] - ext.coude[0], genou: ext.genou[1] - ext.genou[0], hanche: ext.hanche[1] - ext.hanche[0], cheville: ext.cheville[1] - ext.cheville[0] };
  const bilan = Object.entries(eff).map(([g, v]) => ({ groupe: g, valeur: Math.sqrt(v), maintien: bouge[ARTICULATION[g]] < 15 })).sort((x, y) => y.valeur - x.valeur);
  const tri = bilan.filter((x) => !x.maintien), haut = tri[0], pr = f.muscles.principaux || [], se = f.muscles.secondaires || [];
  if (haut && haut.valeur > 0.02) {
    const noms = (l) => l.map((x) => GROUPES[x.groupe].nom.toLowerCase()).join(', '), cles = tri.filter((x) => x.valeur > 0.6 * haut.valeur), oublies = tri.filter((x) => x.valeur > 0.5 * haut.valeur && !pr.includes(x.groupe) && !se.includes(x.groupe));
    dit(pr.some((g) => cles.some((x) => x.groupe === g)), 'Muscles en rouge cohérents avec l’effort calculé', `Effort calculé le plus fort : ${noms(cles)}`, 'attention'); if (oublies.length) dit(false, 'Muscles peut-être oubliés', noms(oublies), 'attention');
  }
  return { controles: R, efforts: bilan, amplitudes: ext, ok: R.every((x) => x.niveau !== 'erreur') };
}
export const depuisCatalogue = (t) => [...new Set((t || '').split(/,\s*/).flatMap((m) => DU_CATALOGUE[m] || []))];
