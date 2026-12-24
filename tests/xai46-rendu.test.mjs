// Tests XAI-46 (P4 + P5a) : matériaux PBR satinés, ombre de contact resserrée, éclairage équilibré et cadrage 1:1 / 16:9 sans rognage.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { fiches, mouvement, corps } from '../outils/node.mjs';
import { Materiel, materiaux } from '../moteur/materiel.js';
import { Rendu } from '../moteur/rendu.js';

const PILOTES = [
  'developpe-couche-barre',
  'squat-barre',
  'traction',
  'alternating-hammer-curl',
  'machine-seated-cable-row',
];

const rgb = (mat) => mat.color.getRGB({}, THREE.SRGBColorSpace);

test('materiaux PBR : fonte et mousse satinées sombres, métal contrasté', () => {
  const m = materiaux();
  assert.ok(m.fonte.roughness >= 0.6, `fonte trop lisse : ${m.fonte.roughness}`);
  assert.ok(m.fonte.metalness >= 0.15, `fonte trop mate : ${m.fonte.metalness}`);
  assert.ok(rgb(m.fonte).r < 0.22, `fonte trop claire (sRGB r=${rgb(m.fonte).r.toFixed(3)})`);

  assert.ok(m.mousse.roughness >= 0.72, `mousse trop brillante : ${m.mousse.roughness}`);
  assert.ok(rgb(m.mousse).r < 0.26, `mousse trop claire (sRGB r=${rgb(m.mousse).r.toFixed(3)})`);

  assert.ok(m.cadre.metalness >= 0.3, `cadre trop plastique : ${m.cadre.metalness}`);
  assert.ok(m.acier.metalness >= 0.85, `acier pas assez métallique : ${m.acier.metalness}`);
  assert.ok(m.acier.roughness <= 0.28, `acier trop rugueux : ${m.acier.roughness}`);
  assert.ok(m.caoutchouc.roughness >= 0.82, `caoutchouc trop brillant : ${m.caoutchouc.roughness}`);
});

test('rendu et studio : ombre de contact resserrée, éclairage équilibré, marge 1.06 et déterminisme', () => {
  const renduSrc = readFileSync(new URL('../moteur/rendu.js', import.meta.url), 'utf8');
  const matSrc = readFileSync(new URL('../moteur/materiel.js', import.meta.url), 'utf8');
  const studioSrc = readFileSync(new URL('../studio/main.js', import.meta.url), 'utf8');

  assert.doesNotMatch(renduSrc, /Math\.random/, 'Aucun aléatoire dans moteur/rendu.js');
  assert.doesNotMatch(matSrc, /Math\.random/, 'Aucun aléatoire dans moteur/materiel.js');

  const mFar = renduSrc.match(/OrthographicCamera\(-T \/ 2, T \/ 2, T \/ 2, -T \/ 2, 0, ([0-9.]+)\)/);
  assert.ok(mFar, 'camSol far introuvable');
  assert.ok(Number(mFar[1]) <= 0.45, `camSol far trop profond : ${mFar[1]} (attendu <= 0.45)`);

  const mOp = renduSrc.match(/opacity: ([0-9.]+), depthWrite: false/);
  assert.ok(mOp, 'opacité planSol introuvable');
  assert.ok(Number(mOp[1]) <= 0.52, `ombre de contact trop opaque : ${mOp[1]} (attendu <= 0.52)`);

  const mPow = renduSrc.match(/pow\( 1\.0 - fragCoordZ, ([0-9.]+) \)/);
  assert.ok(mPow, 'exposant d’atténuation introuvable');
  assert.ok(Number(mPow[1]) >= 2.2, `atténuation trop étalée : ${mPow[1]} (attendu >= 2.2)`);

  const mEnv = renduSrc.match(/environmentIntensity = ([0-9.]+);/);
  assert.ok(mEnv, 'environmentIntensity introuvable');
  assert.ok(Number(mEnv[1]) >= 0.46, `environnement trop faible : ${mEnv[1]} (attendu >= 0.46)`);

  const mCle = renduSrc.match(/lampe\('#fffaf3', ([0-9.]+),/);
  assert.ok(mCle, 'intensité lampe clé introuvable');
  assert.ok(Number(mCle[1]) <= 1.8, `lampe clé trop forte : ${mCle[1]} (attendu <= 1.8)`);

  const appels = studioSrc.match(/rendu\.cadre\(E\.f\.camera, 1\.06\)/g) || [];
  assert.equal(appels.length, 2, `Attendu 2 appels rendu.cadre(E.f.camera, 1.06), trouvé ${appels.length}`);
  assert.doesNotMatch(studioSrc, /rendu\.cadre\(E\.f\.camera, 1\.1\)/, 'Ancienne marge 1.1 encore présente dans studio/main.js');
});

test('cadrage 1:1 et 16:9 : aucun rognage (maillage réel compris) et bonne occupation sur les 5 pilotes', () => {
  const attrs = corps.mesh.geometry.attributes;
  const v = new THREE.Vector3();
  for (const cle of PILOTES) {
    const f = fiches[cle];
    assert.ok(f, `Fiche introuvable : ${cle}`);
    for (const [label, aspect] of [['1:1', 1], ['16:9', 16 / 9]]) {
      const r = {
        f,
        corps,
        mouvement,
        materiel: new Materiel(f),
        centre: new THREE.Vector3(),
        cam: new THREE.PerspectiveCamera(26, aspect, 0.3, 30),
        lampes: [
          {
            decalage: new THREE.Vector3(1, 2, 1),
            position: new THREE.Vector3(),
            target: { position: new THREE.Vector3() },
            shadow: { camera: { updateProjectionMatrix() {} } },
          },
        ],
        planSol: { position: new THREE.Vector3() },
        camSol: { position: new THREE.Vector3() },
      };
      mouvement.charge(f);
      Rendu.prototype.mesure.call(r);
      Rendu.prototype.cadre.call(r, f.camera);
      r.cam.updateMatrixWorld(true);

      let pMinX = Infinity, pMaxX = -Infinity, pMinY = Infinity, pMaxY = -Infinity;
      for (const p of r.points) {
        const q = p.clone().project(r.cam);
        assert.ok(
          Math.abs(q.x) <= 0.98 && Math.abs(q.y) <= 0.98,
          `${cle} (${label}) point rogné : (${q.x.toFixed(3)}, ${q.y.toFixed(3)})`
        );
        pMinX = Math.min(pMinX, q.x);
        pMaxX = Math.max(pMaxX, q.x);
        pMinY = Math.min(pMinY, q.y);
        pMaxY = Math.max(pMaxY, q.y);
      }
      const pOcc = Math.max((pMaxX - pMinX) / 2, (pMaxY - pMinY) / 2);
      assert.ok(
        pOcc >= 0.93,
        `${cle} (${label}) cadrage points trop lâche : ${(pOcc * 100).toFixed(1)} % (attendu >= 93 %)`
      );

      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const p of [0, 0.5, 1]) {
        const e = mouvement.pose(p);
        corps.mesh.updateMatrixWorld(true);
        r.materiel.maj(e);
        for (let i = 0; i < attrs.position.count; i += 4) {
          corps.mesh.getVertexPosition(i, v).applyMatrix4(corps.mesh.matrixWorld).project(r.cam);
          assert.ok(
            Math.abs(v.x) <= 0.955 && Math.abs(v.y) <= 0.955,
            `${cle} (${label}) p=${p} sommet réel proche du bord : (${v.x.toFixed(3)}, ${v.y.toFixed(3)})`
          );
          minX = Math.min(minX, v.x);
          maxX = Math.max(maxX, v.x);
          minY = Math.min(minY, v.y);
          maxY = Math.max(maxY, v.y);
        }
        r.materiel.groupe.traverse((o) => {
          if (!o.isMesh) return;
          o.geometry.boundingBox || o.geometry.computeBoundingBox();
          const g = o.geometry.boundingBox;
          for (let i = 0; i < 8; i++) {
            v.set(i & 1 ? g.max.x : g.min.x, i & 2 ? g.max.y : g.min.y, i & 4 ? g.max.z : g.min.z)
              .applyMatrix4(o.matrixWorld)
              .project(r.cam);
            assert.ok(
              Math.abs(v.x) <= 0.955 && Math.abs(v.y) <= 0.955,
              `${cle} (${label}) p=${p} coin matériel proche du bord : (${v.x.toFixed(3)}, ${v.y.toFixed(3)})`
            );
            minX = Math.min(minX, v.x);
            maxX = Math.max(maxX, v.x);
            minY = Math.min(minY, v.y);
            maxY = Math.max(maxY, v.y);
          }
        });
      }
      const occ = Math.max((maxX - minX) / 2, (maxY - minY) / 2);
      assert.ok(
        occ >= 0.85,
        `${cle} (${label}) maillage trop petit : occupation=${(occ * 100).toFixed(1)} % (attendu >= 85 %)`
      );
    }
  }
});
