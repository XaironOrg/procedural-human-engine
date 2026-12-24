// Tests de non-régression visuelle P1 (XAI-157) : contacts et occlusions bloquantes sur traction et tirage poulie basse.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { fiches, mouvement, corps } from '../outils/node.mjs';
import { Materiel, MACHINES, distances } from '../moteur/materiel.js';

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
  const machineDef = MACHINES[f.materiel.find((m) => m.type === 'machine')?.cle];
  assert.ok(machineDef, 'Machine poulie-basse-assise introuvable');
  const poulieDef = machineDef.pieces.find((q) => q.forme === 'poulie');
  assert.ok(poulieDef, 'Poulie introuvable');
  const poulie = new THREE.Vector3(...poulieDef.p);

  const tubesFixes = [];
  for (const q of machineDef.pieces) {
    if (q.forme !== 'tube' || q.suit) continue;
    for (const s of q.miroir ? [1, -1] : [1]) {
      tubesFixes.push({
        a: new THREE.Vector3(q.a[0] * s, q.a[1], q.a[2]),
        b: new THREE.Vector3(q.b[0] * s, q.b[1], q.b[2]),
        r: q.r || 0.016,
      });
    }
  }
  const seg = new THREE.Line3();
  const proj = new THREE.Vector3();
  const reliePoulie = tubesFixes.some((t) => {
    seg.set(t.a, t.b);
    seg.closestPointToPoint(poulie, true, proj);
    return proj.distanceTo(poulie) <= t.r + 0.005;
  });
  assert.ok(reliePoulie, 'Aucun tube fixe ne relie la poulie au cadre');

  mouvement.charge(f);
  const mat = new Materiel(f);
  mat.prepare(mouvement);
  const pile = mat.groupe.children.find((o) => o.isGroup && o.children.length === 16);
  assert.ok(pile, 'Pile de 16 poids introuvable');

  const pt = new THREE.Vector3();
  const box = new THREE.Box3();
  for (let i = 0; i <= 20; i++) {
    const p = i / 20;
    const e = mouvement.pose(p);
    corps.mesh.updateMatrixWorld(true);
    mat.maj(e);
    const plaques = pile.children.map((plaque) => new THREE.Box3().setFromObject(plaque, true));
    for (const t of tubesFixes) {
      for (let k = 0; k <= 20; k++) {
        pt.lerpVectors(t.a, t.b, k / 20);
        for (const plaqueBox of plaques) {
          box.copy(plaqueBox).expandByScalar(t.r);
          assert.ok(
            !box.containsPoint(pt),
            `p=${p.toFixed(2)} : tube fixe (${t.a.toArray().map((v) => v.toFixed(3))})->(${t.b.toArray().map((v) => v.toFixed(3))}) traverse une plaque mobile au point ${pt.toArray().map((v) => v.toFixed(3))}`
          );
        }
      }
    }
  }
});

test('machine-seated-cable-row : la caméra montre le dos (dorsaux et haut du dos)', () => {
  const f = fiches['machine-seated-cable-row'];
  const cosAz = Math.cos(THREE.MathUtils.degToRad(f.camera.azimut));
  assert.ok(cosAz < -0.4, `La caméra est trop orientée vers l'avant (azimut=${f.camera.azimut}, cos=${cosAz.toFixed(3)})`);
});
