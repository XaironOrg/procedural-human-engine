// Vérificateur de séquence et assemblage : tout se passe dans un dossier temporaire, avec un faux ffmpeg.
import test, { after } from 'node:test'; import assert from 'node:assert/strict'; import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, existsSync, symlinkSync, renameSync, readdirSync, realpathSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { deflateSync, crc32 } from 'node:zlib'; import { fileURLToPath, pathToFileURL } from 'node:url';
import { verifieSequence, lisPng } from '../outils/verifie-export.mjs'; import { assemble, argumentsFfmpeg } from '../outils/exporte-video.mjs'; import { plan, nomImage } from '../moteur/sequence.js';

const T = realpathSync(mkdtempSync(join(tmpdir(), 'phe-export-'))); after(() => rmSync(T, { recursive: true, force: true })); let numero = 0;
const neuf = () => { const d = join(T, `cas-${numero++}`); mkdirSync(d); return d; }, CLI = fileURLToPath(new URL('../outils/exporte-video.mjs', import.meta.url));
const bloc = (nom, d) => { const b = Buffer.alloc(d.length + 12); b.writeUInt32BE(d.length); b.write(nom, 4, 'latin1'); d.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, d.length + 8)), d.length + 8); return b; };
const enPng = (w, h, type, brut) => { const t = Buffer.alloc(13); t.writeUInt32BE(w); t.writeUInt32BE(h, 4); t[8] = 8; t[9] = type; return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), bloc('IHDR', t), bloc('IDAT', deflateSync(brut, { level: 1 })), bloc('IEND', Buffer.alloc(0))]); };
const faits = new Map(), uni = (v, w = 1920, h = 1080) => { const k = `${v} ${w} ${h}`; if (!faits.has(k)) { const b = Buffer.alloc(h * (1 + w * 3), v); for (let y = 0; y < h; y++) b[y * (1 + w * 3)] = 0; faits.set(k, enPng(w, h, 2, b)); } return faits.get(k); };
/** Un cycle : départ sombre, arrivée claire, retour au départ. */
const CYCLE = [0, 60, 120, 120, 60, 2], O = { w: 1920, h: 1080, ips: 30, duree: 0.2 };
const suite = (valeurs = CYCLE) => { const d = join(neuf(), 'images'); mkdirSync(d); valeurs.forEach((v, i) => writeFileSync(join(d, nomImage(i)), uni(v))); return d; };
const dit = (d, o = O) => verifieSequence(d, o).fautes.join('\n');

test('PNG : les cinq filtres sont relus à l’identique', () => {
  const w = 3, h = 5, c = 3, brut = Buffer.alloc(h * (1 + w * c)), clair = Buffer.from(Array.from({ length: w * h * c }, (_, i) => (i * 37 + 11) % 256)), px = (y, x) => (x < 0 || y < 0 ? 0 : clair[y * w * c + x]);
  const paeth = (a, b, d) => { const p = a + b - d, pa = Math.abs(p - a), pb = Math.abs(p - b), pd = Math.abs(p - d); return pa <= pb && pa <= pd ? a : pb <= pd ? b : d; };
  for (let y = 0; y < h; y++) { const l = y * (1 + w * c); brut[l] = y; for (let x = 0; x < w * c; x++) { const a = px(y, x - c), b = px(y - 1, x), d = px(y - 1, x - c); brut[l + 1 + x] = px(y, x) - [0, a, b, (a + b) >> 1, paeth(a, b, d)][y]; } }
  assert.deepEqual(Buffer.from(lisPng(enPng(w, h, 2, brut)).pixels), clair);
});
test('séquence : complète et bouclée, acceptée', () => { const r = verifieSequence(suite(), O); assert.deepEqual(r.fautes, []); assert.equal(r.images, 6); assert.equal(r.duree, 0.2); });
test('séquence : plusieurs répétitions acceptées', () => { assert.equal(dit(suite([...CYCLE, ...CYCLE]), { ...O, boucles: 2 }), ''); });
test('séquence : exercice immobile accepté', () => { assert.equal(dit(suite([9, 9, 9, 9, 9, 9])), ''); });
test('séquence : image manquante au milieu, nommée', () => { const d = suite(); rmSync(join(d, nomImage(3))); assert.match(dit(d), /manquante.*image-000003\.png/); });
test('séquence : numérotation qui ne part pas de zéro', () => { const d = suite(); renameSync(join(d, nomImage(0)), join(d, nomImage(6))); const m = dit(d); assert.match(m, /manquante.*image-000000\.png/); assert.match(m, /hors séquence.*image-000006\.png/); });
test('séquence : fichier au nom inattendu', () => { const d = suite(); writeFileSync(join(d, 'image-7.png'), uni(0)); assert.match(dit(d), /hors séquence.*image-7\.png/); });
test('séquence : durée erronée, attendue et réelle affichées', () => { assert.match(dit(suite(), { ...O, duree: 0.3 }), /[Dd]urée.*0,2 s.*0,3 s/); });
test('séquence : boucle cassée', () => { assert.match(dit(suite([0, 30, 60, 90, 120, 120])), /[Bb]oucle/); });
test('séquence : boucle cassée entre deux répétitions, même si la fin rejoint le début', () => { assert.match(dit(suite([0, 30, 60, 90, 120, 120, 0, 60, 120, 120, 60, 2]), { ...O, boucles: 2 }), /[Bb]oucle/); });
test('séquence : mauvaises dimensions', () => { const d = suite(); writeFileSync(join(d, nomImage(2)), uni(120, 1280, 720)); assert.match(dit(d), /image-000002\.png.*1280 × 720/); });
test('séquence : fichier vide, tronqué, abîmé ou faux PNG', () => {
  const bon = uni(120), casse = Buffer.from(bon); casse[bon.length >> 1] ^= 255;
  for (const b of [Buffer.alloc(0), bon.subarray(0, bon.length - 9), casse, Buffer.from('pas une image'), Buffer.concat([bon, Buffer.from('suite')])]) { const d = suite(); writeFileSync(join(d, nomImage(2)), b); assert.match(dit(d), /image-000002\.png/); }
});
test('séquence : lien symbolique refusé, pour une image comme pour le dossier', () => {
  const d = suite(), l = join(d, '..', 'lien'), vraie = join(d, '..', 'vraie.png'); symlinkSync(d, l); assert.match(dit(l), /lien symbolique/);
  renameSync(join(d, nomImage(1)), vraie); symlinkSync(vraie, join(d, nomImage(1))); assert.match(dit(d), /image-000001\.png.*lien symbolique/);
});
test('séquence : dossier absent ou réglages interdits', () => { assert.match(dit(join(T, 'absent')), /introuvable/); assert.throws(() => verifieSequence(suite(), { ...O, ips: 25 }), /30 ou 60/); });

/* ---------- Assemblage ---------- */
/** Faux ffmpeg : note ses arguments, puis écrit un MP4 de `images` images, ou échoue. */
function faux(dossier, { images = 6, code = 0 } = {}) {
  const f = join(dossier, 'ffmpeg-faux.mjs'), note = join(dossier, 'appel.json');
  writeFileSync(f, `#!${process.execPath}
import { writeFileSync } from 'node:fs'; import { mp4 } from ${JSON.stringify(pathToFileURL(fileURLToPath(new URL('../moteur/video.js', import.meta.url))).href)};
const a = process.argv.slice(2); writeFileSync(${JSON.stringify(note)}, JSON.stringify({ a, cwd: process.cwd() }));
if (${code}) { console.error('panne simulée'); process.exit(${code}); }
writeFileSync(a.at(-1), mp4({ images: Array.from({ length: ${images} }, (_, i) => ({ data: new Uint8Array(5), cle: !i })), w: 1920, h: 1080, ips: 30, codec: 'avc1', description: new Uint8Array(8) }));
`, { mode: 0o755 });
  return { ffmpeg: f, appel: () => (existsSync(note) ? JSON.parse(readFileSync(note, 'utf8')) : null) };
}
const cas = (o) => { const dossier = suite(), racine = join(dossier, '..'); return { ...O, dossier, racine, sortie: join(racine, 'film.mp4'), ...faux(racine, o) }; };

test('ffmpeg : cadence, nombre d’images et format fixés, sans passer par un shell', () => {
  const a = argumentsFfmpeg(plan({ ...O, ips: 60 }), '/tmp/x.mp4'), suit = (n) => a[a.indexOf(n) + 1]; assert.equal(suit('-framerate'), '60'); assert.equal(suit('-frames:v'), '12'); assert.equal(suit('-pix_fmt'), 'yuv420p'); assert.equal(suit('-i'), 'image-%06d.png'); assert.equal(a.at(-1), '/tmp/x.mp4'); assert.ok(a.includes('-nostdin'));
});
test('assemblage : film créé et vérifié', async () => { const c = cas(), r = await assemble(c); assert.equal(r.images, 6); assert.equal(r.sortie, c.sortie); assert.ok(readFileSync(c.sortie).length > 100); assert.equal(c.appel().cwd, c.dossier); });
test('assemblage : un nom piégé reste un simple nom', async () => { const c = cas(), nom = '$(touch pirate);`touch pirate` & x.mp4'; c.sortie = join(c.racine, nom); await assemble(c); assert.ok(existsSync(c.sortie)); for (const d of [c.racine, c.dossier]) assert.ok(!readdirSync(d).includes('pirate')); });
test('assemblage : séquence fausse, ffmpeg n’est pas lancé', async () => { const c = cas(); rmSync(join(c.dossier, nomImage(2))); await assert.rejects(assemble(c), /manquante/); assert.equal(c.appel(), null); assert.ok(!existsSync(c.sortie)); });
test('assemblage : sortie en lien symbolique refusée, cible intacte', async () => {
  for (const contenu of ['précieux', null]) { const c = cas(), cible = join(c.racine, 'cible'); if (contenu) writeFileSync(cible, contenu); symlinkSync(cible, c.sortie); await assert.rejects(assemble(c), /lien symbolique/); assert.equal(c.appel(), null); if (contenu) assert.equal(readFileSync(cible, 'utf8'), contenu); else assert.ok(!existsSync(cible)); }
});
test('assemblage : lien posé pendant l’encodage, jamais suivi', async () => {
  const c = cas(), cible = join(c.racine, 'cible'); writeFileSync(c.ffmpeg, readFileSync(c.ffmpeg, 'utf8') + `import { symlinkSync } from 'node:fs'; symlinkSync(${JSON.stringify(cible)}, ${JSON.stringify(c.sortie)});\n`); await assert.rejects(assemble(c), /existe déjà|lien symbolique/); assert.ok(c.appel()); assert.ok(!existsSync(cible));
});
for (const [par, suite] of [['un lien symbolique', 'symlinkSync(dehors, parent)'], ['un autre dossier', 'mkdirSync(parent)'], ['un lien vers le même dossier déplacé', 'symlinkSync(parent + "-parti", parent)']]) test(`assemblage : dossier de sortie remplacé par ${par} pendant l’encodage, rien n’est déposé`, async () => {
  const c = cas(), parent = join(c.racine, 'films'), dehors = neuf(); mkdirSync(parent); c.sortie = join(parent, 'film.mp4');
  writeFileSync(c.ffmpeg, readFileSync(c.ffmpeg, 'utf8') + `import { symlinkSync, mkdirSync, renameSync } from 'node:fs'; const parent = ${JSON.stringify(parent)}, dehors = ${JSON.stringify(dehors)}; renameSync(parent, parent + '-parti'); ${suite};\n`);
  await assert.rejects(assemble(c), /lien symbolique|remplacé/); assert.ok(c.appel()); for (const d of [dehors, parent, parent + '-parti']) assert.deepEqual(readdirSync(d), []);
});
test('assemblage : sortie hors du dossier autorisé refusée', async () => {
  const c = cas(), dehors = neuf(); for (const sortie of [join(dehors, 'film.mp4'), '../film.mp4', join(c.racine, '..', 'film.mp4')]) await assert.rejects(assemble({ ...c, sortie }), /hors du dossier/);
  symlinkSync(dehors, join(c.racine, 'pont')); await assert.rejects(assemble({ ...c, sortie: join(c.racine, 'pont', 'film.mp4') }), /hors du dossier|lien symbolique/); assert.equal(c.appel(), null); assert.deepEqual(readdirSync(dehors), []);
});
test('assemblage : jamais d’écrasement, et extension .mp4 exigée', async () => { const c = cas(); writeFileSync(c.sortie, 'ancien'); await assert.rejects(assemble(c), /existe déjà/); assert.equal(readFileSync(c.sortie, 'utf8'), 'ancien'); await assert.rejects(assemble({ ...c, sortie: join(c.racine, 'film.sh') }), /\.mp4/); });
test('assemblage : ffmpeg en panne, absent, ou film incomplet : aucune sortie', async () => {
  let c = cas({ code: 3 }); await assert.rejects(assemble(c), /code 3[^]*panne simulée/); assert.ok(!existsSync(c.sortie));
  c = cas({ images: 5 }); await assert.rejects(assemble(c), /5 images au lieu de 6/); assert.ok(!existsSync(c.sortie));
  c = cas(); await assert.rejects(assemble({ ...c, ffmpeg: join(c.racine, 'absent') }), /introuvable/); assert.ok(!existsSync(c.sortie));
});

/* ---------- Ligne de commande ---------- */
const lance = (cwd, ...a) => spawnSync(process.execPath, [CLI, ...a], { cwd, encoding: 'utf8' });
test('commande : assembler puis vérifier le film et la séquence', () => {
  const c = cas(); let r = lance(c.racine, 'assembler', 'images', '--sortie', 'film.mp4', '--duree', '0.2', '--ffmpeg', c.ffmpeg); assert.equal(r.status, 0, r.stderr);
  for (const quoi of ['images', 'film.mp4']) { r = lance(c.racine, 'verifier', quoi, '--duree', '0.2'); assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /6 images/); }
});
test('commande : code 1 si l’export est faux, code 2 si la demande est mal écrite', () => {
  const c = cas(); assert.equal(lance(c.racine, 'verifier', 'images', '--duree', '1').status, 1);
  for (const a of [[], ['oups', 'images', '--duree', '1'], ['verifier', 'images'], ['verifier', '--duree', '1'], ['verifier', 'images', '--duree', '1', '--ips', '25'], ['verifier', 'images', '--duree', '1', '--format', '1921x1080'], ['verifier', 'images', '--duree', '1', '--inconnu'], ['assembler', 'images', '--duree', '0.2']]) { const r = lance(c.racine, ...a); assert.equal(r.status, 2, a.join(' ')); assert.doesNotMatch(r.stderr, /at .*\.mjs/); }
});
test('commande : format à deux dimensions exactement', () => {
  const c = cas(); for (const f of ['1920x1080x999', '1920x1080x', 'x1920x1080', '1920x1080.0', ' 1920x1080', '1920', '']) { const r = lance(c.racine, 'verifier', 'images', '--duree', '0.2', `--format=${f}`); assert.equal(r.status, 2, f); assert.match(r.stderr, /[Ff]ormat/); }
});
