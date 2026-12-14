import test from 'node:test'; import assert from 'node:assert/strict';
import { fiches, dossier, verifie } from '../outils/node.mjs'; import { MACHINES, fautePieces } from '../moteur/materiel.js'; import { fautes, copie, regle, anime, lit, ecrit } from '../studio/atelier.js'; import { CARTE } from '../moteur/muscles.js'; import { mp4 } from '../moteur/video.js';
const machines = dossier('machines'); Object.assign(MACHINES, machines);

for (const f of Object.values(fiches)) test(`fiche ${f.cle} : complète et possible`, () => {
  assert.deepEqual(fautes(f), []); assert.ok(f.geste in CARTE.gestes, f.geste); assert.ok(f.position in CARTE.positions, f.position);
  const b = verifie(f); assert.deepEqual(b.controles.filter((c) => c.niveau === 'erreur').map((c) => `${c.titre} ${c.detail}`), []); assert.ok(b.travail.charge + b.travail.corps > 0);
});
test('une fiche faussée est refusée', () => { const f = copie(fiches['squat-barre']); f.bassin.y = [0.95, 0.15]; assert.equal(verifie(f).ok, false); });
test('une charge plus lourde demande plus de travail', () => { const f = copie(fiches['squat-barre']), a = verifie(f).travail.charge; f.charge.kg *= 2; const b = verifie(f).travail.charge; assert.ok(Math.abs(b / a - 2) < 0.05, `${a} puis ${b}`); });
test('machines : pièces valides, pièce inconnue refusée', () => { for (const m of Object.values(machines)) assert.ok(!fautePieces(m.pieces), m.cle); assert.ok(fautePieces([{ forme: 'nuage' }])); });
test('réglages : départ et arrivée séparés', () => { const f = copie(fiches['squat-barre']); anime(f, 'charge.kg', false, 0); regle(f, 'charge.kg', 0, 55); assert.equal(lit(f, 'charge.kg'), 55); });
test('MP4 : boîtes complètes et positions justes', () => {
  const images = [1, 2, 3].map((i) => ({ data: new Uint8Array(10 * i).fill(i), cle: i === 1 })), b = Buffer.from(mp4({ images, w: 320, h: 180, ips: 30, codec: 'avc1.42002a', description: new Uint8Array([1, 66, 0, 42]) })), l = [];
  for (let p = 0; p < b.length; p += b.readUInt32BE(p)) l.push([b.toString('latin1', p + 4, p + 8), p]); assert.deepEqual(l.map((x) => x[0]), ['ftyp', 'moov', 'mdat']);
  const s = b.indexOf('stco'); assert.equal(b.readUInt32BE(s + 12), l[2][1] + 8); assert.equal(b[l[2][1] + 8], 1);
});

test('écrire un réglage ne touche jamais aux prototypes', () => {
  const avant = Object.prototype.toString.call, f = { mains: {} };
  try { ecrit(f, 'mains.toString.call', 5); assert.equal(Object.prototype.toString.call, avant); assert.equal(f.mains.toString.call, 5); } finally { Object.prototype.toString.call = avant; }
});
