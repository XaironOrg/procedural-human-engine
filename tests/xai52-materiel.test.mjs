// Tests XAI-52 : couverture complète du matériel du catalogue (697 exercices), nouvelles machines et contrôle biomécanique.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { fiches, dossier, mouvement, verifie } from '../outils/node.mjs';
import { MATERIEL, MACHINES, CATALOGUE_MATERIEL, MATIERES, Materiel, materiaux, distances, fautePieces } from '../moteur/materiel.js';
import { forceMain } from '../moteur/biomeca.js';
import { fautes, copie, litCatalogue } from '../studio/atelier.js';

const machines = dossier('machines');
Object.assign(MACHINES, machines);

const CATALOGUE = litCatalogue(readFileSync(new URL('../catalogue/exercices.csv', import.meta.url), 'utf8'));

function baseFiche(cle, nom, materiel, extra = {}) {
  const f = copie(fiches['curl-barre']);
  Object.assign(f, { cle, nom, materiel, ...extra });
  return f;
}

function verifierSansNaN(mat, titre) {
  let nbMeshes = 0;
  mat.groupe.traverse((o) => {
    if (!o.isMesh) return;
    nbMeshes++;
    for (const v of [o.position.x, o.position.y, o.position.z, o.scale.x, o.scale.y, o.scale.z, o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w]) {
      assert.ok(Number.isFinite(v), `${titre} : valeur non finie (${v})`);
    }
  });
  assert.ok(nbMeshes >= 1, `${titre} : aucun maillage créé`);
}

test('XAI-52 : 100 % du matériel du catalogue (697 exercices) est couvert', () => {
  assert.equal(CATALOGUE.length, 697);
  const libelles = [...new Set(CATALOGUE.flatMap((e) => (e.materiel || '').split(',').map((s) => s.trim()).filter(Boolean)))];
  assert.ok(libelles.length >= 28);
  for (const libelle of libelles) {
    if (libelle === 'Poids du corps') continue;
    assert.ok(Object.hasOwn(CATALOGUE_MATERIEL, libelle), `Matériel catalogue non mappé : « ${libelle} »`);
    const cible = CATALOGUE_MATERIEL[libelle];
    const resolu = cible === 'machine' || Object.hasOwn(MATERIEL, cible) || Object.hasOwn(MACHINES, cible);
    assert.ok(resolu, `Cible moteur introuvable pour « ${libelle} » -> « ${cible} »`);
  }
});

test('XAI-52 : nouvelles matières PBR déterministes et reconnues par fautePieces', () => {
  const m = materiaux();
  for (const nom of ['elastique', 'sangle', 'ballon']) {
    assert.ok(MATIERES.includes(nom), `MATIERES ne contient pas ${nom}`);
    assert.ok(m[nom] instanceof THREE.MeshStandardMaterial, `Matériau manquant : ${nom}`);
    assert.equal(fautePieces([{ forme: 'boite', p: [0, 0.5, 0], d: [0.2, 0.2, 0.2], matiere: nom }]), '');
  }
  assert.ok(fautePieces([{ forme: 'boite', p: [0, 0.5, 0], d: [0.2, 0.2, 0.2], matiere: 'inexistante' }]));
});

test('XAI-52 : chaque type de MATERIEL se construit sans alerte, se valide et se met à jour sans NaN', () => {
  const mats = materiaux();
  for (const [type, def] of Object.entries(MATERIEL)) {
    const f = baseFiche(`test-${type}`, `Test ${type}`, [{ type }]);
    assert.deepEqual(fautes(f), [], `fautes(${type})`);
    mouvement.charge(f);
    const mat = new Materiel(f, mats);
    assert.deepEqual(mat.alertes, [], `alertes(${type})`);
    mat.prepare(mouvement);
    for (const p of [0, 0.5, 1]) {
      mat.maj(mouvement.pose(p));
      verifierSansNaN(mat, `${type}@${p}`);
    }
    // Bornes hors limites rejetées pour chaque champ réglable
    for (const [champ, [, , min, max]] of Object.entries(def.champs)) {
      const fBas = baseFiche(`test-${type}-bas`, `Test ${type}`, [{ type, [champ]: min - 1 }]);
      assert.ok(fautes(fBas).length > 0, `${type}.${champ} sous min doit être refusé`);
      const fHaut = baseFiche(`test-${type}-haut`, `Test ${type}`, [{ type, [champ]: max + 1 }]);
      assert.ok(fautes(fHaut).length > 0, `${type}.${champ} au-dessus de max doit être refusé`);
    }
  }
});

test('XAI-52 : les 8 machines JSON sont valides et sans NaN', () => {
  const cles = Object.keys(MACHINES).sort();
  for (const attendue of ['banc-travers', 'developpe-assis', 'leg-curl-assis', 'pec-deck', 'poulie-basse-assise', 'presse-cuisses', 'rameur', 'velo']) {
    assert.ok(cles.includes(attendue), `Machine manquante : ${attendue}`);
  }
  const mats = materiaux();
  for (const [cle, machine] of Object.entries(MACHINES)) {
    assert.equal(fautePieces(machine.pieces), '', `fautePieces(${cle})`);
    const f = baseFiche(`test-machine-${cle}`, machine.nom, [{ type: 'machine', cle }]);
    assert.deepEqual(fautes(f), [], `fautes(machine:${cle})`);
    mouvement.charge(f);
    const mat = new Materiel(f, mats);
    assert.deepEqual(mat.alertes, [], `alertes(machine:${cle})`);
    mat.prepare(mouvement);
    for (const p of [0, 0.5, 1]) {
      mat.maj(mouvement.pose(p));
      verifierSansNaN(mat, `machine:${cle}@${p}`);
    }
  }
});

test('XAI-52 : SDF sphere pour swiss-ball et medecine-ball', () => {
  const f = baseFiche('test-ballon', 'Test ballon', [{ type: 'swiss-ball', r: 0.3, y: 0.3, z: 0.5 }]);
  const mat = new Materiel(f);
  const s = mat.solides.find((x) => x.forme === 'sphere');
  assert.ok(s, 'solide sphere attendu pour swiss-ball');
  mat.groupe.updateMatrixWorld(true);
  assert.ok(Math.abs(distances(s, [new THREE.Vector3(0, 0.3, 0.5)]).min - (-0.3)) < 1e-6);
  assert.ok(Math.abs(distances(s, [new THREE.Vector3(0, 0.6, 0.5)]).min) < 1e-6);
  assert.ok(Math.abs(distances(s, [new THREE.Vector3(0, 0.8, 0.5)]).min - 0.2) < 1e-6);

  const fMb = baseFiche('test-mb', 'Test medecine-ball', [{ type: 'medecine-ball', r: 0.14 }]);
  mouvement.charge(fMb);
  const mMb = new Materiel(fMb);
  mMb.prepare(mouvement);
  const smb = mMb.solides.find((x) => x.forme === 'sphere');
  assert.ok(smb, 'solide sphere attendu pour medecine-ball');
  const c = mouvement.pose(0).charge;
  assert.ok(Math.abs(distances(smb, [c]).min - (-0.14)) < 1e-6);
  assert.ok(Math.abs(distances(smb, [c.clone().add(new THREE.Vector3(0, 0.14, 0))]).min) < 1e-6);
});

test('XAI-52 : solides jamais mis à l’échelle et matières historiques préservées', () => {
  const mats = materiaux();
  assert.equal(mats.mousse.roughness, 0.78);
  assert.equal(mats.cadre.metalness, 0.35);
  assert.equal(mats.caoutchouc.roughness, 0.85);
  assert.equal(mats.acier.metalness, 0.88);
  assert.equal(mats.fonte.roughness, 0.68);
  assert.equal(mats.cable.roughness, 0.55);
  for (const type of Object.keys(MATERIEL)) {
    const f = baseFiche(`scale-${type}`, `Scale ${type}`, [{ type }]);
    mouvement.charge(f);
    const mat = new Materiel(f, mats);
    mat.prepare(mouvement);
    for (const s of mat.solides) {
      assert.equal(s.o.scale.x, 1, `${type} ${s.nom} scale.x`);
      assert.equal(s.o.scale.y, 1, `${type} ${s.nom} scale.y`);
      assert.equal(s.o.scale.z, 1, `${type} ${s.nom} scale.z`);
    }
  }
});

test('XAI-52 : comportements dynamiques clés (elastique, sangles, barre-guidee, landmine, poulie, kettlebell, traineau)', () => {
  // Élastique : cablePoint défini + poignées tenues
  const fEl = baseFiche('dyn-elastique', 'Curl à l’élastique', [{ type: 'elastique', x: 0.1, y: 0.05, z: 0.35 }]);
  fEl.charge.resistance = 'cable';
  mouvement.charge(fEl);
  const mEl = new Materiel(fEl);
  assert.deepEqual(mEl.cablePoint.toArray(), [0.1, 0.05, 0.35]);
  assert.ok(mEl.solides.some((s) => s.tenu));

  // Sangles en mode mains (deux poignées) et en mode paume (attachées aux chevilles, longueur stable)
  const fSaMains = baseFiche('dyn-sangles-m', 'Rowing sangles', [{ type: 'sangles', y: 2.3, z: 0.4, longueur: 0.5 }]);
  mouvement.charge(fSaMains);
  const mSaMains = new Materiel(fSaMains);
  mSaMains.prepare(mouvement);
  assert.equal(mSaMains.solides.filter((s) => s.tenu).length, 2);

  const fSaPieds = copie(fiches['pompe']);
  fSaPieds.cle = 'dyn-sangles-p';
  fSaPieds.materiel = [{ type: 'sangles', y: 2.3, z: -0.9, longueur: 0.5 }];
  mouvement.charge(fSaPieds);
  const mSaPieds = new Materiel(fSaPieds);
  mSaPieds.prepare(mouvement);
  assert.equal(mSaPieds.solides.filter((s) => s.tenu).length, 0);
  const lSangles0 = mSaPieds.groupe.children.filter((o) => o.material === mSaPieds.m.sangle).map((o) => o.scale.x);
  mSaPieds.maj(mouvement.pose(1));
  const lSangles1 = mSaPieds.groupe.children.filter((o) => o.material === mSaPieds.m.sangle).map((o) => o.scale.x);
  assert.equal(lSangles0.length, 3);
  assert.ok(Math.abs(lSangles0[0] - 0.5) < 1e-6);
  for (let i = 0; i < lSangles0.length; i++) assert.ok(Math.abs(lSangles1[i] - lSangles0[i]) < 0.05, `sangle ${i} variée`);

  // Barre guidée : disques chargés, alerte si charge impossible, barre verrouillée sur l'axe des rails
  const fBg = copie(fiches['squat-barre']);
  fBg.materiel = [{ type: 'barre-guidee', z: 0.1, hauteur: 2.15, angle: 7 }];
  mouvement.charge(fBg);
  const mBg = new Materiel(fBg);
  assert.deepEqual(mBg.alertes, []);
  assert.ok(mBg.solides.some((s) => s.nom === 'un disque'));
  // Continuité géométrique : la tige atteint les bagues intérieures des manchons (±0.73 m)
  const solBarre = mBg.solides.find((s) => s.nom === 'la barre');
  assert.ok(solBarre.l >= 0.73, `tige trop courte pour joindre la bague : ${solBarre.l}`);
  mBg.prepare(mouvement);
  const aRad = THREE.MathUtils.degToRad(7), pRail = new THREE.Vector3(0, 0.08, 0.1), dirRail = new THREE.Vector3(0, Math.cos(aRad), Math.sin(aRad)).normalize();
  const grpBarre = mBg.solides.find((s) => s.nom === 'la barre').o.parent;
  for (const p of [0, 0.5, 1]) {
    mBg.maj(mouvement.pose(p));
    const rel = grpBarre.position.clone().sub(pRail);
    const ecart = rel.clone().addScaledVector(dirRail, -rel.dot(dirRail)).length();
    assert.ok(ecart < 1e-6, `barre-guidee hors rail à p=${p} : ${ecart}`);
  }

  const fBgBad = copie(fBg);
  fBgBad.charge.kg = 21;
  assert.equal(new Materiel(fBgBad).alertes.length, 1);

  const fBgLight = copie(fBg);
  fBgLight.charge.kg = 15;
  assert.equal(new Materiel(fBgLight).alertes.length, 0);

  // Landmine : bilatéral et unilatéral, tige ajustée au pivot et charge totale sur 1 côté (30 kg = barre 20 + disque 10)
  const fLm = baseFiche('dyn-landmine', 'Rowing landmine', [{ type: 'landmine', x: 0, z: 1.4 }]);
  fLm.charge = { ...fLm.charge, kg: 30 };
  mouvement.charge(fLm);
  const mLm = new Materiel(fLm);
  mLm.prepare(mouvement);
  mLm.maj(mouvement.pose(1));
  verifierSansNaN(mLm, 'landmine-bilateral');
  assert.equal(mLm.solides.filter((s) => s.nom === 'un disque').length, 1, '30 kg landmine = 1 seul disque de 10 kg');
  const gLm = mLm.solides.find((s) => s.nom === 'un disque').o.parent;
  const tigeLm = gLm.children.find((o) => o.material === mLm.m.acier && o.scale.x !== 1);
  assert.ok(tigeLm, 'tige redimensionnée au pivot');
  assert.ok(Math.abs(tigeLm.position.x - tigeLm.scale.x / 2) < 1e-6, 'la tige démarre exactement au pivot (0,0,0)');

  const fLmUni = copie(fLm);
  fLmUni.droite = { mainLibre: true, mains: { mode: 'angles', elevation: 10, plan: 90, coude: 15, prise: 90 } };
  mouvement.charge(fLmUni);
  const mLmUni = new Materiel(fLmUni);
  mLmUni.prepare(mouvement);
  verifierSansNaN(mLmUni, 'landmine-unilateral');

  // Poulie réglable : cablePoint exact et montée effective des plaques lors de la course
  const fPo = baseFiche('dyn-poulie', 'Curl poulie', [{ type: 'poulie', x: 0.2, y: 0.3, z: 1.0 }]);
  fPo.charge.resistance = 'cable';
  fPo.charge.y = [0.6, 1.4];
  mouvement.charge(fPo);
  const mPo = new Materiel(fPo);
  assert.deepEqual(mPo.cablePoint.toArray(), [0.2, 0.3, 1.0]);
  mPo.prepare(mouvement);
  const plaques = mPo.groupe.children.flatMap((c) => c.children).filter((o) => o.material === mPo.m.fonte);
  const y0 = Math.max(...plaques.map((o) => o.position.y));
  const ePo1 = mouvement.pose(1);
  mPo.maj(ePo1);
  const y1 = Math.max(...plaques.map((o) => o.position.y));
  assert.ok(ePo1.course > 0.1, `course attendue > 0.1 m, vu ${ePo1.course}`);
  assert.ok(y1 > y0 + 0.1, `la plaque supérieure doit monter (y0=${y0}, y1=${y1})`);

  // Kettlebell simple (1 sphère) et double sur mains (2 sphères)
  const fKb1 = baseFiche('dyn-kb1', 'Swing kettlebell', [{ type: 'kettlebell' }], { charge: { sur: 'libre', kg: 16, y: [0.5, 1.1], z: [0.2, 0.45] } });
  const mKb1 = new Materiel(fKb1);
  assert.equal(mKb1.solides.filter((s) => s.forme === 'sphere').length, 1);

  const fKb2 = copie(fiches['curl-halteres']);
  fKb2.materiel = [{ type: 'kettlebell' }];
  const mKb2 = new Materiel(fKb2);
  assert.equal(mKb2.solides.filter((s) => s.forme === 'sphere').length, 2);

  // Traîneau : respecte la position initiale z configurée
  const fTr = baseFiche('dyn-traineau', 'Poussée traîneau', [{ type: 'traineau', z: 1.35 }]);
  mouvement.charge(fTr);
  const mTr = new Materiel(fTr);
  mTr.prepare(mouvement);
  const gTr = mTr.groupe.children.find((o) => o.isGroup);
  assert.ok(Math.abs(gTr.position.z - 1.35) < 1e-6, `traineau z initial attendu 1.35, vu ${gTr.position.z}`);

  // Force câble unilatérale (sur: 'mains') : tire vers l'ancre basse depuis la prise réelle (pas l'origine)
  for (const type of ['elastique', 'poulie']) {
    const fUni = copie(fiches['curl-halteres']);
    fUni.materiel = [{ type, x: 0.3, y: 0.15, z: 0.25 }];
    fUni.charge = { ...fUni.charge, resistance: 'cable' };
    fUni.droite = { mainLibre: true };
    mouvement.charge(fUni);
    const mUni = new Materiel(fUni);
    mUni.prepare(mouvement);
    const e1 = mouvement.pose(1);
    const fm = forceMain(e1, fUni, mUni);
    const fL = fm('.L'), fR = fm('.R');
    assert.ok(fL.y < 0, `${type} unilatéral : la force doit tirer vers le bas depuis prise.y=${e1.cotes['.L'].prise.y}, vu F.y=${fL.y}`);
    assert.equal(fR.lengthSq(), 0, `${type} unilatéral : la main droite libre ne reçoit aucune force`);
  }

  // Prise bilatérale (sur: 'mains') : poulie et landmine suivent le milieu des deux prises (pas l'origine)
  for (const type of ['poulie', 'landmine']) {
    const fBi = copie(fiches['curl-halteres']);
    fBi.materiel = [{ type, x: 0, z: 1.4, ...(type === 'poulie' ? { y: 0.2 } : {}) }];
    fBi.charge = { ...fBi.charge, kg: 30, ...(type === 'poulie' ? { resistance: 'cable' } : {}) };
    mouvement.charge(fBi);
    const mBi = new Materiel(fBi);
    mBi.prepare(mouvement);
    const e1 = mouvement.pose(1);
    mBi.maj(e1);
    const attendu = e1.cotes['.L'].prise.clone().lerp(e1.cotes['.R'].prise, 0.5);
    const poignee = mBi.solides.find((s) => s.tenu);
    assert.ok(poignee, `${type} bilatéral : poignée tenue introuvable`);
    assert.ok(poignee.o.position.distanceTo(attendu) < 1e-6, `${type} bilatéral : poignée écartée du milieu des prises`);
  }

  // Force résultante d'une poulie à câble central en bilatéral (30 kg => 294,3 N) vs élastique deux brins
  const fPoBi = copie(fiches['curl-halteres']);
  fPoBi.materiel = [{ type: 'poulie', x: 0, y: 1.51, z: 0.35 }];
  fPoBi.charge = { ...fPoBi.charge, kg: 30, resistance: 'cable' };
  mouvement.charge(fPoBi);
  const mPoBi = new Materiel(fPoBi);
  mPoBi.prepare(mouvement);
  const ePoBi = mouvement.pose(1);
  mPoBi.maj(ePoBi);
  const FPo = forceMain(ePoBi, fPoBi, mPoBi);
  assert.ok(Math.abs(FPo('.L').add(FPo('.R')).length() - 30 * 9.81) < 1e-4, 'poulie bilatérale : force résultante doit valoir 30 * 9.81 N');
  assert.ok(FPo('.L').distanceTo(FPo('.R')) < 1e-6, 'poulie bilatérale : direction commune aux deux mains');

  const fElBi = copie(fiches['curl-halteres']);
  fElBi.materiel = [{ type: 'elastique', x: 0, y: 1.51, z: 0.35 }];
  fElBi.charge = { ...fElBi.charge, kg: 30, resistance: 'cable' };
  mouvement.charge(fElBi);
  const mElBi = new Materiel(fElBi);
  mElBi.prepare(mouvement);
  const eElBi = mouvement.pose(1);
  const FEl = forceMain(eElBi, fElBi, mElBi);
  assert.ok(FEl('.L').x < 0 && FEl('.R').x > 0, 'élastique deux brins : composantes latérales opposées vers l’ancre centrale');
});

test('XAI-52 : exercices contrôlés par biomeca sans erreur (ok === true)', () => {
  const cas = [];

  // 1. Curl à l'élastique
  const el = copie(fiches['curl-barre']);
  el.cle = 'xai52-curl-elastique';
  el.nom = 'Curl à l’élastique';
  el.materiel = [{ type: 'elastique', x: 0, y: 0.05, z: 0.25 }];
  el.charge = { ...el.charge, resistance: 'cable', kg: 20 };
  cas.push(el);

  // 2. Sangles en mode mains (tirage horizontal)
  const saM = copie(fiches['curl-barre']);
  saM.cle = 'xai52-curl-sangles';
  saM.nom = 'Curl aux sangles de suspension';
  saM.materiel = [{ type: 'sangles', y: 2.35, z: 0.5, longueur: 0.55 }];
  saM.charge = { ...saM.charge, resistance: 'cable', kg: 30 };
  cas.push(saM);

  // 3. Sangles en mode paume (pompe pieds dans les sangles)
  const saP = copie(fiches['pompe']);
  saP.cle = 'xai52-pompe-sangles';
  saP.nom = 'Pompe aux sangles de suspension';
  saP.materiel = [{ type: 'sangles', y: 2.35, z: -0.9, longueur: 0.55 }];
  cas.push(saP);

  // 4. Barre guidée (squat à la barre guidée sur rails inclinés à -5° alignés sur le trajet)
  const bg = copie(fiches['squat-barre']);
  bg.cle = 'xai52-squat-guide';
  bg.nom = 'Squat à la barre guidée';
  bg.materiel = [{ type: 'barre-guidee', z: 0.15, hauteur: 2.15, angle: -5 }];
  cas.push(bg);

  // 5. Landmine (curl / tirage avec barre au pivot devant)
  const lm = copie(fiches['curl-barre']);
  lm.cle = 'xai52-landmine';
  lm.nom = 'Curl au landmine';
  lm.materiel = [{ type: 'landmine', x: 0, z: 1.4 }];
  lm.charge = { ...lm.charge, kg: 30 };
  cas.push(lm);

  // 6. Kettlebell (élévations latérales aux kettlebells : la boule pend sous la poignée)
  const kb = copie(fiches['elevations-laterales']);
  kb.cle = 'xai52-kettlebell';
  kb.nom = 'Élévations latérales aux kettlebells';
  kb.materiel = [{ type: 'kettlebell' }];
  cas.push(kb);

  // 7. Poulie réglable
  const po = copie(fiches['curl-barre']);
  po.cle = 'xai52-poulie';
  po.nom = 'Curl à la poulie basse';
  po.materiel = [{ type: 'poulie', x: 0, y: 0.25, z: 1.0 }];
  po.charge = { ...po.charge, resistance: 'cable', kg: 25 };
  cas.push(po);

  // 8. Nouvelles machines : leg-curl-assis, pec-deck, velo, rameur
  const lc = copie(fiches['leg-extension']);
  lc.cle = 'xai52-leg-curl-assis';
  lc.nom = 'Leg curl assis à la machine';
  lc.materiel = [{ type: 'machine', cle: 'leg-curl-assis' }];
  cas.push(lc);

  const pd = copie(fiches['machine-chest-press']);
  pd.cle = 'xai52-pec-deck';
  pd.nom = 'Pec deck à la machine';
  pd.materiel = [{ type: 'machine', cle: 'pec-deck' }];
  cas.push(pd);

  const ve = copie(fiches['leg-extension']);
  ve.cle = 'xai52-velo';
  ve.nom = 'Vélo ergomètre';
  ve.geste = 'gainage';
  ve.position = 'assis';
  ve.bassin = { y: 0.85, z: -0.32, angle: 28 };
  ve.mains = { mode: 'prise', largeur: 0.22, prise: 0, poignet: 0, y: 1.0, z: 0.32, coudes: { x: 0.5, y: -0.8, z: -0.2 } };
  ve.jambes = { mode: 'pose', ecart: 0.14, avance: 0.02, hauteur: 0.24, ouverture: 0, genoux: 0 };
  ve.charge = { sur: 'fixe', kg: 0, y: 1.0, z: 0.32 };
  ve.materiel = [{ type: 'machine', cle: 'velo' }];
  cas.push(ve);

  const ra = copie(fiches['machine-seated-cable-row']);
  ra.cle = 'xai52-rameur';
  ra.nom = 'Tirage horizontal sur rameur';
  ra.materiel = [{ type: 'machine', cle: 'rameur' }];
  cas.push(ra);

  for (const f of cas) {
    assert.deepEqual(fautes(f), [], `fautes(${f.cle})`);
    const b = verifie(f);
    const erreurs = b.controles.filter((c) => c.niveau === 'erreur').map((c) => `${c.titre} : ${c.detail}`);
    assert.deepEqual(erreurs, [], `${f.cle} en erreur : ${erreurs.join(' | ')}`);
    assert.equal(b.ok, true, `${f.cle} ok === true`);
  }
});
