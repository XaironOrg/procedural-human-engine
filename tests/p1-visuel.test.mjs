// Tests de non-régression visuelle P1 (XAI-157) : contacts et occlusions bloquantes sur traction et tirage poulie basse.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { fiches, mouvement, corps } from '../outils/node.mjs';
import { Materiel, distances } from '../moteur/materiel.js';

function directionCamera({ azimut = 40, hauteur = 10 } = {}) {
  const a = THREE.MathUtils.degToRad(azimut);
  const h = THREE.MathUtils.degToRad(hauteur);
  return new THREE.Vector3(Math.sin(a) * Math.cos(h), Math.sin(h), Math.cos(a) * Math.cos(h));
}

function sommetsPied(cote) {
  const m = corps.matrices();
  const re = new RegExp(`^(foot|toe).*\\${cote}$`);
  const pts = [];
  for (let i = 0; i < corps.d.n; i++) {
    let b = 0, w = 0;
    for (let k = 0; k < 4; k++) {
      if (corps.d.sw[i * 4 + k] > w) { w = corps.d.sw[i * 4 + k]; b = corps.d.si[i * 4 + k]; }
    }
    if (re.test(corps.d.os[b][0])) pts.push(corps.sommet(i, m));
  }
  return pts;
}

test('traction : le portique de traction reste derrière le corps vu de la caméra', () => {
  const f = fiches['traction'];
  const d = directionCamera(f.camera);
  mouvement.charge(f);
  const mat = new Materiel(f);
  mat.prepare(mouvement);
  const montants = mat.solides.filter((s) => s.nom === 'un montant');
  assert.ok(montants.length >= 2, 'Les deux montants du portique doivent être présents');

  for (const p of [0, 0.5, 1]) {
    const e = mouvement.pose(p);
    corps.mesh.updateMatrixWorld(true);
    mat.maj(e);
    const projBassin = corps.pos('root').dot(d);
    const projTete = corps.pos('head').dot(d);
    for (const s of montants) {
      const projMontant = s.o.getWorldPosition(new THREE.Vector3()).dot(d);
      assert.ok(
        projBassin - projMontant > 0.10,
        `p=${p} : le montant masque le bassin (écart ${(projBassin - projMontant).toFixed(3)} m)`
      );
      assert.ok(
        projTete - projMontant > 0.10,
        `p=${p} : le montant masque la tête (écart ${(projTete - projMontant).toFixed(3)} m)`
      );
    }
  }
});

test('machine-seated-cable-row : les pieds reposent à plat sur les repose-pieds sans les traverser', () => {
  const f = fiches['machine-seated-cable-row'];
  mouvement.charge(f);
  const mat = new Materiel(f);
  mat.prepare(mouvement);
  const reposePieds = mat.solides.filter((s) => s.nom === 'le repose-pied');
  assert.equal(reposePieds.length, 2, 'Deux repose-pieds attendus');
  for (const rep of reposePieds) {
    assert.equal(rep.appui, true, 'Chaque repose-pied doit être marqué appui: true');
  }

  for (const p of [0, 0.5, 1]) {
    const e = mouvement.pose(p);
    corps.mesh.updateMatrixWorld(true);
    mat.maj(e);
    for (const c of ['.L', '.R']) {
      const k = e.cotes[c];
      const signe = c === '.L' ? 1 : -1;
      const rep = reposePieds.find((s) => Math.sign(s.o.getWorldPosition(new THREE.Vector3()).x) === signe);
      assert.ok(rep, `Repose-pied introuvable pour ${c}`);
      const pts = sommetsPied(c);
      assert.ok(pts.length > 0, `Aucun sommet de pied trouvé pour ${c}`);
      const d = distances(rep, pts).min;
      assert.ok(
        d >= -0.005 && d <= 0.015,
        `p=${p} ${c} : distance pied/repose-pied hors plage [-0.005, 0.015] m (vu ${d.toFixed(4)} m)`
      );
      const talon = pts.reduce((a, b) => (b.y < a.y ? b : a));
      const orteils = pts.reduce((a, b) => (b.z > a.z ? b : a));
      for (const [nomPt, pt] of [['talon', talon], ['orteils', orteils]]) {
        const dp = distances(rep, [pt]).min;
        assert.ok(
          dp >= -0.005 && dp <= 0.035,
          `p=${p} ${c} (${nomPt}) : appui insuffisant sur le repose-pied (vu ${dp.toFixed(4)} m)`
        );
      }
      const soleNormal = new THREE.Vector3(0, -1, 0).applyQuaternion(k.quatPied).normalize();
      const faceAvant = new THREE.Vector3(0, 0, -1).applyQuaternion(rep.o.quaternion).normalize();
      const align = soleNormal.dot(faceAvant);
      assert.ok(
        align < -0.95,
        `p=${p} ${c} : plante non parallèle au repose-pied (dot=${align.toFixed(3)})`
      );
    }
  }
});

test('machine-seated-cable-row : le support de poulie contourne la pile de poids mobile', () => {
  const f = fiches['machine-seated-cable-row'];
  const machine = f.materiel.find((m) => m.type === 'machine');
  assert.ok(machine, 'Machine attendue');
  mouvement.charge(f);
  const mat = new Materiel(f);
  mat.prepare(mouvement);
  // La pile (largeur 0,19 m, profondeur 0,10 m centrée à z=1,25) occupe x ∈ [-0.095, 0.095], z ∈ [1.20, 1.30]
  const demiX = 0.095, zMin = 1.20, zMax = 1.30, marge = 0.014;
  for (const child of mat.groupe.children) {
    if (!child.isMesh || !child.position) continue;
    // Seuls les tubes de fixation de la poulie autour de y = 0,72 sont vérifiés
    if (Math.abs(child.position.y - 0.72) > 0.02) continue;
    const g = child.geometry;
    g.computeBoundingBox();
    const box = g.boundingBox.clone().applyMatrix4(child.matrixWorld);
    if (box.max.z < zMin) continue; // barre transversale entièrement devant la pile
    if (box.min.x > demiX + marge || box.max.x < -demiX - marge) continue; // bras latéral hors de la pile
    if (box.min.z > zMax) continue;
    assert.fail(`Support de poulie interfère avec la pile : x=[${box.min.x.toFixed(3)},${box.max.x.toFixed(3)}] z=[${box.min.z.toFixed(3)},${box.max.z.toFixed(3)}]`);
  }
});

test('machine-seated-cable-row : la caméra montre le dos (dorsaux et haut du dos)', () => {
  const f = fiches['machine-seated-cable-row'];
  const cosAz = Math.cos(THREE.MathUtils.degToRad(f.camera.azimut));
  assert.ok(cosAz < -0.4, `La caméra est trop orientée vers l'avant (azimut=${f.camera.azimut}, cos=${cosAz.toFixed(3)})`);
});
