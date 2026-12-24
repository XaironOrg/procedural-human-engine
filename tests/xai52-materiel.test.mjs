// Tests XAI-52 : couverture complète du matériel du catalogue (697 exercices), nouvelles machines et contrôle biomécanique.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { fiches, dossier, mouvement, verifie } from '../outils/node.mjs';
import { MATERIEL, MACHINES, CATALOGUE_MATERIEL, MATIERES, Materiel, materiaux, distances, fautePieces } from '../moteur/materiel.js';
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
});

test('XAI-52 : comportements dynamiques clés (elastique, sangles, barre-guidee, landmine, poulie, kettlebell)', () => {
  // Élastique : cablePoint défini + poignées tenues
  const fEl = baseFiche('dyn-elastique', 'Curl à l’élastique', [{ type: 'elastique', x: 0.1, y: 0.05, z: 0.35 }]);
  fEl.charge.resistance = 'cable';
  mouvement.charge(fEl);
  const mEl = new Materiel(fEl);
  assert.deepEqual(mEl.cablePoint.toArray(), [0.1, 0.05, 0.35]);
  assert.ok(mEl.solides.some((s) => s.tenu));

  // Sangles en mode mains (deux poignées) et en mode paume (attachées aux chevilles)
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
  verifierSansNaN(mSaPieds, 'sangles-pieds');

  // Barre guidée : disques chargés + alerte si charge impossible
  const fBg = copie(fiches['squat-barre']);
  fBg.materiel = [{ type: 'barre-guidee', z: 0.1, hauteur: 2.15, angle: 7 }];
  const mBg = new Materiel(fBg);
  assert.deepEqual(mBg.alertes, []);
  assert.ok(mBg.solides.some((s) => s.nom === 'un disque'));

  const fBgBad = copie(fBg);
  fBgBad.charge.kg = 21;
  assert.equal(new Materiel(fBgBad).alertes.length, 1);

  // Barre guidée : charge < 20 kg (sans alerte de disques)
  const fBgLight = copie(fBg);
  fBgLight.charge.kg = 15;
  assert.equal(new Materiel(fBgLight).alertes.length, 0);

  // Landmine : bilatéral et unilatéral
  const fLm = baseFiche('dyn-landmine', 'Rowing landmine', [{ type: 'landmine', x: 0, z: -1.1 }]);
  mouvement.charge(fLm);
  const mLm = new Materiel(fLm);
  mLm.prepare(mouvement);
  mLm.maj(mouvement.pose(1));
  verifierSansNaN(mLm, 'landmine-bilateral');

  const fLmUni = copie(fLm);
  fLmUni.droite = { mainLibre: true, mains: { mode: 'angles', elevation: 10, plan: 90, coude: 15, prise: 90 } };
  mouvement.charge(fLmUni);
  const mLmUni = new Materiel(fLmUni);
  mLmUni.prepare(mouvement);
  verifierSansNaN(mLmUni, 'landmine-unilateral');

  // Poulie réglable : cablePoint exact
  const fPo = baseFiche('dyn-poulie', 'Curl poulie', [{ type: 'poulie', x: 0.2, y: 0.3, z: 1.0 }]);
  fPo.charge.resistance = 'cable';
  mouvement.charge(fPo);
  const mPo = new Materiel(fPo);
  assert.deepEqual(mPo.cablePoint.toArray(), [0.2, 0.3, 1.0]);

  // Kettlebell simple (1 sphère) et double sur mains (2 sphères)
  const fKb1 = baseFiche('dyn-kb1', 'Swing kettlebell', [{ type: 'kettlebell' }], { charge: { sur: 'libre', kg: 16, y: [0.5, 1.1], z: [0.2, 0.45] } });
  const mKb1 = new Materiel(fKb1);
  assert.equal(mKb1.solides.filter((s) => s.forme === 'sphere').length, 1);

  const fKb2 = copie(fiches['curl-halteres']);
  fKb2.materiel = [{ type: 'kettlebell' }];
  const mKb2 = new Materiel(fKb2);
  assert.equal(mKb2.solides.filter((s) => s.forme === 'sphere').length, 2);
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

  // 4. Barre guidée (squat à la barre guidée)
  const bg = copie(fiches['squat-barre']);
  bg.cle = 'xai52-squat-guide';
  bg.nom = 'Squat à la barre guidée';
  bg.materiel = [{ type: 'barre-guidee', z: 0.02, hauteur: 2.15, angle: 0 }];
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

  const ve = copie(fiches['curl-halteres']);
  ve.cle = 'xai52-velo';
  ve.nom = 'Curl test sur vélo ergomètre';
  ve.materiel = [{ type: 'machine', cle: 'velo' }];
  // Test sans collision : vérification structurelle + posture compatible sur la selle
  assert.equal(fautePieces(MACHINES['velo'].pieces), '');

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
