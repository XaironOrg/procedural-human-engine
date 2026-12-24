// Tests XAI-44 (P2 + P3) : torsion épaule/poignet au squat, prise de doigts fermée, contours doux et relief musculaire actif.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fiches, mouvement, corps } from '../outils/node.mjs';
import { Materiel } from '../moteur/materiel.js';
import { controle } from '../moteur/biomeca.js';

const degRot = (q) => (2 * Math.acos(Math.min(1, Math.abs(q.w))) * 180) / Math.PI;

test('squat-barre : prise élargie, torsion d’épaule et poignet réduits', () => {
  const f = fiches['squat-barre'];
  assert.ok(f.mains.largeur >= 0.42, `Prise squat trop serrée : ${f.mains.largeur} m`);
  mouvement.charge(f);
  const bilan = controle(mouvement, new Materiel(f), f);
  assert.ok(bilan.ok, 'La fiche squat-barre doit rester valide');
  assert.ok(
    bilan.amplitudes.poignet[1] <= 27,
    `Poignet trop cassé au squat : max ${bilan.amplitudes.poignet[1].toFixed(1)}° (attendu <= 27°)`
  );
  for (const p of [0, 0.5, 1]) {
    mouvement.pose(p);
    corps.mesh.updateMatrixWorld(true);
    for (const c of ['.L', '.R']) {
      const a1 = degRot(corps.os['upperarm01' + c].quaternion);
      const a2 = degRot(corps.os['upperarm02' + c].quaternion);
      assert.ok(a1 <= 85, `p=${p} upperarm01${c} trop tordu : ${a1.toFixed(1)}° (attendu <= 85°)`);
      assert.ok(a2 <= 71, `p=${p} upperarm02${c} trop tordu : ${a2.toFixed(1)}° (attendu <= 71°)`);
    }
  }
});

test('prise de barre : les doigts 2 à 5 entourent la barre de 14 mm sans pénétration aggravée', () => {
  const attrs = corps.mesh.geometry.attributes;
  for (const cle of ['developpe-couche-barre', 'squat-barre', 'traction']) {
    const f = fiches[cle];
    mouvement.charge(f);
    const e = mouvement.pose(0.5);
    corps.mesh.updateMatrixWorld(true);
    for (const c of ['.L', '.R']) {
      const k = e.cotes[c];
      for (const d of [2, 3, 4, 5]) {
        const j2 = corps.pos(`finger${d}-2${c}`);
        const j3 = corps.pos(`finger${d}-3${c}`);
        const d2 = Math.hypot(j2.clone().sub(k.prise).dot(k.main), j2.clone().sub(k.prise).dot(k.paume));
        const d3 = Math.hypot(j3.clone().sub(k.prise).dot(k.main), j3.clone().sub(k.prise).dot(k.paume));
        const minD = Math.min(d2, d3);
        assert.ok(
          minD <= 0.028,
          `${cle} ${c} finger${d} trop éloigné de la prise : ${minD.toFixed(4)} m (attendu <= 0.028 m)`
        );
      }
    }
    if (cle !== 'traction') {
      let dedans = 0;
      const p = e.charge.clone();
      for (let i = 0; i < attrs.position.count; i++) {
        if (!/^finger[2-5]/.test(corps.B[attrs.skinIndex.getX(i)].name)) continue;
        corps.mesh.getVertexPosition(i, p).applyMatrix4(corps.mesh.matrixWorld);
        if (Math.hypot(p.y - e.charge.y, p.z - e.charge.z) < 0.014) dedans++;
      }
      assert.ok(dedans <= 900, `${cle} : trop de sommets de doigts dans la barre (${dedans} > 900)`);
    }
  }
});

test('moteur/rendu.js : contours au repos adoucis, gonflement actif renforcé, déterministe', () => {
  const src = readFileSync(new URL('../moteur/rendu.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /Math\.random/, 'Aucun aléatoire dans rendu.js');
  const mCreux = src.match(/diffuseColor\.rgb\*=1\.0-([0-9.]+)\*creux;/);
  assert.ok(mCreux, 'Assombrissement creux introuvable');
  assert.ok(Number(mCreux[1]) <= 0.18, `Contour au repos trop marqué : ${mCreux[1]} (attendu <= 0.18)`);
  const mGonfle = src.match(/\* ([0-9.]+);`\); \/\/ le muscle gonfle/);
  assert.ok(mGonfle, 'Facteur de gonflement musculaire introuvable');
  assert.ok(Number(mGonfle[1]) >= 0.0055, `Gonflement musculaire insuffisant : ${mGonfle[1]} (attendu >= 0.0055)`);
});
