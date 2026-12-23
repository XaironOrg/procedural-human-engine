// Export vidéo reproductible : séquence à pas fixe, réglages stricts, fichier MP4 contrôlé. Sans navigateur ni GPU : le rendu et l'encodeur sont des doublures.
import test from 'node:test'; import assert from 'node:assert/strict'; import { Scene, PerspectiveCamera } from 'three';
import { plan, nomImage } from '../moteur/sequence.js'; import { mp4, verifieMp4, exporte, exporteImages } from '../moteur/video.js'; import { occlusion } from '../moteur/occlusion.js';

const HD = { w: 1920, h: 1080, ips: 30, duree: 4 };

for (const ips of [30, 60]) test(`plan : 1080p à ${ips} images par seconde accepté`, () => { const p = plan({ ...HD, ips }); assert.equal(p.images, 4 * ips); assert.equal(p.duree, 4); });
test('plan : les trois formats du studio sont acceptés', () => { for (const [w, h] of [[1920, 1080], [1080, 1920], [1080, 1080]]) assert.equal(plan({ ...HD, w, h }).w, w); });
test('plan : dimensions impaires refusées, avec la raison', () => { for (const [w, h] of [[1921, 1080], [1920, 1081]]) assert.throws(() => plan({ ...HD, w, h }), /paires/); });
test('plan : autre format refusé', () => { for (const [w, h] of [[1280, 720], [0, 0], [-1920, 1080], ['1920', 1080], [1920.5, 1080], [NaN, 1080], [undefined, 1080]]) assert.throws(() => plan({ ...HD, w, h }), /[Ff]ormat|[Dd]imensions/); });
test('plan : cadence autre que 30 ou 60 refusée', () => { for (const ips of [0, -30, 24, 25, 29.97, 59.94, 120, '30', NaN, Infinity, undefined]) assert.throws(() => plan({ ...HD, ips }), /30 ou 60/); });
test('plan : durée nulle, négative ou non finie refusée', () => { for (const duree of [0, -1, NaN, Infinity, '4', undefined, null]) assert.throws(() => plan({ ...HD, duree }), /[Dd]urée/); });
test('plan : durée trop courte pour deux images refusée', () => { assert.throws(() => plan({ ...HD, duree: 0.03 }), /deux images/); });
test('plan : nombre de répétitions entier et positif', () => { for (const boucles of [0, -1, 1.5, '2', NaN, Infinity]) assert.throws(() => plan({ ...HD, boucles }), /[Rr]épétitions/); });
test('plan : la durée réelle est à moins d’une demi-image de la durée demandée, par répétition', () => { const p = plan({ ...HD, duree: 3.337, boucles: 3 }); assert.equal(p.parCycle, 100); assert.equal(p.images, 300); assert.equal(p.duree, 10); });
test('plan : pas fixe, sans dérive après une heure', () => {
  const p = plan({ ...HD, ips: 30, boucles: 900 }); assert.equal(p.horodatage(p.images), 3600e6);
  for (const i of [0, 1, 2, 53999, 107999]) assert.ok(Math.abs(p.horodatage(i) - (i * 1e6) / 30) <= 0.5);
});
test('plan : chaque répétition reprend exactement les mêmes instants, sans doubler la première image', () => {
  const p = plan({ ...HD, boucles: 2 }); for (let i = 0; i < p.parCycle; i++) { assert.equal(p.instant(i), i / p.parCycle); assert.equal(p.instant(i + p.parCycle), p.instant(i)); } assert.ok(p.instant(p.parCycle - 1) < 1);
});
test('nom des images : numéro à six chiffres', () => { assert.equal(nomImage(0), 'image-000000.png'); assert.equal(nomImage(12345), 'image-012345.png'); });

test('rendu : le bruit de l’ombrage de contact est le même à chaque ouverture', () => { const [a, b] = [0, 1].map(() => occlusion(new Scene(), new PerspectiveCamera())).map((o) => o.pdMaterial.uniforms.tNoise.value.image.data); assert.ok(Buffer.from(a).equals(b)); assert.ok(new Set(a).size > 100); });

/* ---------- Fichier MP4 ---------- */
const film = (n, o = {}) => mp4({ images: Array.from({ length: n }, (_, i) => ({ data: new Uint8Array(10 + i).fill(i), cle: i === 0 })), w: 1920, h: 1080, ips: 30, codec: 'avc1.64002a', description: new Uint8Array(8), ...o });
const P = plan({ ...HD, duree: 0.2 }), trouve = (o, nom) => Buffer.from(o.buffer, o.byteOffset, o.length).indexOf(nom, 0, 'latin1');
test('MP4 : fichier conforme accepté', () => { assert.deepEqual(verifieMp4(film(6), P), []); });
test('MP4 : image manquante ou en trop', () => { for (const n of [5, 7]) assert.match(verifieMp4(film(n), P).join('\n'), new RegExp(`${n} images au lieu de 6`)); });
test('MP4 : mauvaise durée', () => { assert.match(verifieMp4(film(6, { ips: 60 }), P).join('\n'), /durée/i); });
test('MP4 : mauvaises dimensions', () => { assert.match(verifieMp4(film(6, { w: 1280, h: 720 }), P).join('\n'), /1280 × 720/); });
test('MP4 : pas irrégulier refusé, même à durée totale juste', () => {
  const b = film(6), i = trouve(b, 'stts'), e = new Uint8Array(24), v = new DataView(e.buffer); [2, 3, 1200, 3, 800].forEach((x, k) => v.setUint32(k * 4, x)); // 3 × 1200 + 3 × 800 = 6 × 1000
  const taille = new DataView(b.buffer).getUint32(i - 4), neuf = Buffer.concat([b.subarray(0, i + 8), e.subarray(0, 20), b.subarray(i - 4 + taille)]), ajout = 8;
  for (const nom of ['stts', 'stbl', 'minf', 'mdia', 'trak', 'moov']) { const p = neuf.indexOf(nom, 0, 'latin1') - 4; neuf.writeUInt32BE(neuf.readUInt32BE(p) + ajout, p); }
  assert.match(verifieMp4(neuf, P).join('\n'), /pas irrégulier/i);
});
test('MP4 : fichier vide, tronqué ou quelconque refusé sans planter', () => { const b = film(6); for (const x of [new Uint8Array(0), b.subarray(0, b.length - 5), b.subarray(0, 40), new TextEncoder().encode('pas une vidéo du tout')]) assert.ok(verifieMp4(x, P).length > 0); });
test('MP4 : tout octet de structure abîmé donne un verdict, jamais une boucle ni une exception', () => { const b = film(6), fin = trouve(b, 'mdat'); for (let i = 0; i < fin; i++) for (const v of [0, 255]) { const c = b.slice(); c[i] = v; assert.ok(Array.isArray(verifieMp4(c, P))); } });

/* ---------- Export complet, avec doublures du rendu et de l'encodeur ---------- */
const toile = { toBlob: (r, type) => r(new Blob(['x'], { type })) };
const doublure = (duree = 0.2) => { const vus = []; return { vus, f: { tempo: { depart: 0, aller: duree / 2, arrivee: 0, retour: duree / 2 } }, taille: (...a) => vus.push(['taille', ...a]), ombres() {}, cadre() {}, instant: (x) => vus.push(['instant', x]), dessine() {}, renderer: { domElement: toile } }; };
const instants = (r) => r.vus.filter((v) => v[0] === 'instant').map((v) => v[1]);
function navigateur(t, { perd = -1 } = {}) {
  const trames = [], avant = { VideoEncoder: globalThis.VideoEncoder, VideoFrame: globalThis.VideoFrame }; t.after(() => Object.assign(globalThis, avant));
  globalThis.VideoFrame = class { constructor(_, o) { Object.assign(this, o); trames.push(o); } close() {} };
  globalThis.VideoEncoder = class { static async isConfigSupported() { return { supported: true }; } constructor(o) { this.o = o; this.n = 0; this.encodeQueueSize = 0; this.state = 'configured'; } configure() {}
    encode(f, { keyFrame }) { const i = this.n++; if (i !== perd) this.o.output({ byteLength: 4, type: keyFrame ? 'key' : 'delta', copyTo: (d) => d.fill(i) }, i ? undefined : { decoderConfig: { description: new Uint8Array(8) } }); } async flush() {} close() { this.state = 'closed'; } };
  return trames;
}
test('export MP4 : images, instants et horodatages à pas fixe, fichier vérifié', async (t) => {
  const trames = navigateur(t), r = doublure(), x = await exporte(r, { ips: 60, boucles: 2 }), p = plan({ ...HD, ips: 60, duree: 0.2, boucles: 2 });
  assert.equal(x.images, 24); assert.deepEqual(instants(r), Array.from({ length: 24 }, (_, i) => (i % 12) / 12)); assert.deepEqual(trames.map((f) => f.timestamp), Array.from({ length: 24 }, (_, i) => p.horodatage(i)));
  for (let i = 1; i < 24; i++) assert.equal(trames[i - 1].timestamp + trames[i - 1].duration, trames[i].timestamp); assert.deepEqual(verifieMp4(new Uint8Array(await x.fichier.arrayBuffer()), p), []);
});
test('export MP4 : une image perdue par l’encodeur fait échouer l’export', async (t) => { navigateur(t, { perd: 3 }); await assert.rejects(exporte(doublure(), {}), /5 images au lieu de 6/); });
test('export MP4 : mauvais réglages refusés avant de toucher au rendu', async (t) => { navigateur(t); for (const o of [{ ips: 25 }, { w: 1921 }, { boucles: 0 }]) { const r = doublure(); await assert.rejects(exporte(r, o)); assert.deepEqual(r.vus, []); } });
test('export en images : noms continus et mêmes instants que le MP4', async () => {
  const r = doublure(), noms = [], x = await exporteImages(r, { boucles: 2, ecrit: async (nom, blob) => { assert.equal(blob.type, 'image/png'); noms.push(nom); } });
  assert.deepEqual(noms, Array.from({ length: 12 }, (_, i) => nomImage(i))); assert.deepEqual(instants(r), Array.from({ length: 12 }, (_, i) => (i % 6) / 6)); assert.deepEqual(x, { images: 12, duree: 0.2, ips: 30, boucles: 2, format: '1920x1080' });
});
test('export en images : arrêt demandé ou image vide, l’export échoue', async () => {
  await assert.rejects(exporteImages(doublure(), { arret: () => true, ecrit() {} }), /arrêté/); const r = doublure(); r.renderer = { domElement: { toBlob: (f) => f(null) } }; await assert.rejects(exporteImages(r, { ecrit() {} }), /image-000000\.png/);
});
