// Tests de l'export vidéo par lots accéléré GPU : validation CLI, anti-repli logiciel, sécurité des chemins, propagation CDP et orchestration complète avec doublures.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync,
  existsSync, symlinkSync, realpathSync, readdirSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync, crc32 } from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  demande, argumentsNavigateur, envNavigateur,
  verifieMoteur, valideNomImage, creerGestionnaireSauvegarde,
  ouvreSession, exporteLot,
} from '../outils/exporte-lot.mjs';
import { nomImage } from '../moteur/sequence.js';

const T = realpathSync(mkdtempSync(join(tmpdir(), 'phe-lot-test-')));
after(() => rmSync(T, { recursive: true, force: true }));
let numero = 0;
const neuf = () => { const d = join(T, `cas-${numero++}`); mkdirSync(d); return d; };
const CLI = fileURLToPath(new URL('../outils/exporte-lot.mjs', import.meta.url));

const bloc = (nom, d) => {
  const b = Buffer.alloc(d.length + 12);
  b.writeUInt32BE(d.length);
  b.write(nom, 4, 'latin1');
  d.copy(b, 8);
  b.writeUInt32BE(crc32(b.subarray(4, d.length + 8)), d.length + 8);
  return b;
};
const enPng = (w, h, type, brut) => {
  const t = Buffer.alloc(13);
  t.writeUInt32BE(w); t.writeUInt32BE(h, 4); t[8] = 8; t[9] = type;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), bloc('IHDR', t), bloc('IDAT', deflateSync(brut, { level: 1 })), bloc('IEND', Buffer.alloc(0))]);
};
const faits = new Map();
const uni = (v, w = 1080, h = 1080) => {
  const k = `${v} ${w} ${h}`;
  if (!faits.has(k)) {
    const b = Buffer.alloc(h * (1 + w * 3), v);
    for (let y = 0; y < h; y++) b[y * (1 + w * 3)] = 0;
    faits.set(k, enPng(w, h, 2, b));
  }
  return faits.get(k);
};
const CYCLE = [0, 60, 120, 120, 60, 2];
const FICHES_TEST = {
  'exo-a': { cle: 'exo-a', tempo: { depart: 0, aller: 0.1, arrivee: 0, retour: 0.1 } },
  'exo-b': { cle: 'exo-b', tempo: { depart: 0, aller: 0.1, arrivee: 0, retour: 0.1 } },
};

function fauxFfmpeg(dossier, { w = 1080, h = 1080, ips = 30, images = 6 } = {}) {
  const f = join(dossier, 'ffmpeg-faux.mjs');
  writeFileSync(f, `#!${process.execPath}
import { writeFileSync } from 'node:fs';
import { mp4 } from ${JSON.stringify(pathToFileURL(fileURLToPath(new URL('../moteur/video.js', import.meta.url))).href)};
const a = process.argv.slice(2);
writeFileSync(a.at(-1), mp4({ images: Array.from({ length: ${images} }, (_, i) => ({ data: new Uint8Array(5), cle: !i })), w: ${w}, h: ${h}, ips: ${ips}, codec: 'avc1', description: new Uint8Array(8) }));
`, { mode: 0o755 });
  return f;
}

test('demande : valide options, sélection de fiches et refuse les entrées dangereuses', () => {
  const racine = neuf();
  const ok1 = demande(['--sortie', 'clips', '--format', '1080x1080', '--ips', '30', '--boucles', '1', '--gpu', 'vulkan', 'exo-a'], { racine, fichesDisponibles: FICHES_TEST });
  assert.equal(ok1.w, 1080);
  assert.equal(ok1.h, 1080);
  assert.equal(ok1.ips, 30);
  assert.equal(ok1.boucles, 1);
  assert.equal(ok1.gpu, 'vulkan');
  assert.deepEqual(ok1.cles, ['exo-a']);
  assert.equal(ok1.sortie, join(racine, 'clips'));

  const okTous = demande(['--sortie', 'tous', '--gpu', 'cpu'], { racine, fichesDisponibles: FICHES_TEST });
  assert.deepEqual(okTous.cles, ['exo-a', 'exo-b']);
  assert.equal(okTous.gpu, 'cpu');

  assert.throws(() => demande([], { racine, fichesDisponibles: FICHES_TEST }), /sortie/i);
  assert.throws(() => demande(['--sortie', 'x', '--format', '123x456'], { racine, fichesDisponibles: FICHES_TEST }), /dimensions|format/i);
  assert.throws(() => demande(['--sortie', 'x', '--gpu', 'inconnu'], { racine, fichesDisponibles: FICHES_TEST }), /gpu/i);
  assert.throws(() => demande(['--sortie', 'x', '--ips', '25'], { racine, fichesDisponibles: FICHES_TEST }), /30 ou 60/);
  assert.throws(() => demande(['--sortie', 'x', 'introuvable'], { racine, fichesDisponibles: FICHES_TEST }), /inconnue/i);
  assert.throws(() => demande(['--sortie', '../hors'], { racine, fichesDisponibles: FICHES_TEST }), /hors du dossier/i);

  const cible = neuf(), lien = join(racine, 'lien');
  symlinkSync(cible, lien);
  assert.throws(() => demande(['--sortie', 'lien'], { racine, fichesDisponibles: FICHES_TEST }), /lien symbolique/i);
  for (const badRacine of [lien, `${lien}/`, `${lien}/.`]) {
    assert.throws(() => demande(['--sortie', 'clips'], { racine: badRacine, fichesDisponibles: FICHES_TEST }), /racine invalide|lien symbolique/i);
  }
});

test('demande : refuse --icd et --dist hors racine ou traversant un lien symbolique', () => {
  const racine = neuf();
  const icdDir = neuf();
  const reelIcd = join(icdDir, 'reel');
  mkdirSync(reelIcd);
  writeFileSync(join(reelIcd, 'gpu.json'), '{}');
  symlinkSync(reelIcd, join(icdDir, 'lien-parent'));

  assert.equal(demande(['--sortie', 'clips', '--icd', join(reelIcd, 'gpu.json')], { racine, fichesDisponibles: FICHES_TEST, dossiersIcd: [icdDir] }).icd, join(reelIcd, 'gpu.json'));
  assert.throws(() => demande(['--sortie', 'clips', '--icd', join(icdDir, 'lien-parent', 'gpu.json')], { racine, fichesDisponibles: FICHES_TEST, dossiersIcd: [icdDir] }), /lien symbolique/i);
  assert.throws(() => demande(['--sortie', 'clips', '--icd', join(racine, 'autre.json')], { racine, fichesDisponibles: FICHES_TEST, dossiersIcd: [icdDir] }), /hors des dossiers autorisés/i);

  const sousDist = join(racine, 'sous');
  mkdirSync(sousDist);
  writeFileSync(join(sousDist, 'index.html'), '<html></html>');
  symlinkSync(sousDist, join(racine, 'lien-dist'));
  assert.equal(demande(['--sortie', 'clips', '--dist', 'sous/index.html'], { racine, fichesDisponibles: FICHES_TEST }).dist, join(sousDist, 'index.html'));
  assert.throws(() => demande(['--sortie', 'clips', '--dist', '../hors.html'], { racine, fichesDisponibles: FICHES_TEST }), /hors des dossiers autorisés/i);
  assert.throws(() => demande(['--sortie', 'clips', '--dist', 'lien-dist/index.html'], { racine, fichesDisponibles: FICHES_TEST }), /lien symbolique/i);
  assert.throws(() => demande(['--sortie', 'clips', '--dist', 'sous'], { racine, fichesDisponibles: FICHES_TEST }), /fichier ordinaire/i);
  assert.throws(() => demande(['--sortie', 'clips', '--navigateur='], { racine, fichesDisponibles: FICHES_TEST }), /navigateur.*vide/i);
  assert.throws(() => demande(['--sortie', 'clips', '--icd', join(icdDir, 'lien-parent', 'gpu.json')], { racine, fichesDisponibles: FICHES_TEST, dossiersIcd: [join(icdDir, 'lien-parent')] }), /racine invalide|lien symbolique/i);
});

test('argumentsNavigateur et envNavigateur : Vulkan NVIDIA vs repli CPU', () => {
  const argsGpu = argumentsNavigateur('vulkan', '/tmp/profil');
  assert.ok(argsGpu.includes('--use-gl=angle'));
  assert.ok(argsGpu.includes('--use-angle=vulkan'));
  assert.ok(argsGpu.includes('--enable-features=Vulkan'));
  assert.ok(!argsGpu.some((a) => a.includes('swiftshader')));

  const envGpu = envNavigateur('vulkan', { PATH: '/usr/bin' }, '/usr/share/vulkan/icd.d/nvidia_icd.json');
  assert.equal(envGpu.VK_ICD_FILENAMES, '/usr/share/vulkan/icd.d/nvidia_icd.json');
  assert.equal(envGpu.PATH, '/usr/bin');

  const argsCpu = argumentsNavigateur('cpu', '/tmp/profil');
  assert.ok(argsCpu.includes('--use-angle=swiftshader-webgl'));
  assert.ok(argsCpu.includes('--enable-unsafe-swiftshader'));

  const envCpu = envNavigateur('cpu', { PATH: '/usr/bin', VK_ICD_FILENAMES: '/ancien.json' });
  assert.equal(envCpu.VK_ICD_FILENAMES, undefined);
});

test('verifieMoteur : refuse tout repli logiciel et tout moteur générique en mode vulkan', () => {
  assert.doesNotThrow(() => verifieMoteur('ANGLE (NVIDIA, Vulkan 1.3.277 (NVIDIA NVIDIA GeForce GTX 1050 (0x00001C8D)), NVIDIA)', 'vulkan'));
  for (const faux of [
    'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)))',
    'ANGLE (Mesa, Vulkan 1.3 (lavapipe))',
    'ANGLE (Unknown, Vulkan 1.3, Unknown)',
    'Vulkan',
    'llvmpipe (LLVM 19.1.0, 256 bits)',
    'softpipe',
    'WebKit WebGL',
    'UNKNOWN',
    '',
  ]) {
    assert.throws(() => verifieMoteur(faux, 'vulkan'), /logiciel|indétectable|indéterminé/i);
  }
  assert.doesNotThrow(() => verifieMoteur('ANGLE (Google, SwiftShader)', 'cpu'));
});

test('valideNomImage : accepte uniquement image-000000.png..image-999999.png', () => {
  assert.equal(valideNomImage('image-000000.png'), true);
  assert.equal(valideNomImage('image-000127.png'), true);
  assert.equal(valideNomImage('image-999999.png'), true);
  for (const bad of ['../image-000000.png', 'image-1.png', 'image-0000000.png', 'autre.png', '', 'image-000000.png.bak', 'image-000000.png\n']) {
    assert.equal(valideNomImage(bad), false, `devrait refuser ${bad}`);
  }
});

test('creerGestionnaireSauvegarde : base64 strict, propagation immédiate et abandon si rejet CDP impossible', async () => {
  const acks = [], rejets = [], erreurs = [], abandons = [];
  const dir = neuf();
  const gere = creerGestionnaireSauvegarde({
    obtenirDossier: () => dir,
    envoyerAck: (id, n) => acks.push([id, n]),
    envoyerRejet: (id, msg) => rejets.push([id, msg]),
    onErreur: (e) => erreurs.push(e.message),
    abandonner: (e) => abandons.push(e.message),
  });

  // Cas nominal
  const b64 = Buffer.from('png').toString('base64');
  gere(JSON.stringify({ reqId: 1, name: 'image-000000.png', b64 }));
  assert.equal(acks.length, 1);
  assert.equal(rejets.length, 0);

  // Nom invalide -> rejet immédiat
  gere(JSON.stringify({ reqId: 2, name: '../pirate.png', b64 }));
  assert.equal(rejets.length, 1);
  assert.equal(rejets[0][0], 2);
  assert.match(rejets[0][1], /refusé/i);

  // base64 invalide (cG5n!) ou vide -> rejet immédiat sans écriture ni ack
  gere(JSON.stringify({ reqId: 3, name: 'image-000001.png', b64: '' }));
  gere(JSON.stringify({ reqId: 4, name: 'image-000001.png', b64: 'cG5n!' }));
  assert.equal(rejets.length, 3);
  assert.equal(acks.length, 1);

  // JSON malformé et reqId invalide -> abandon immédiat côté hôte
  gere('{json casse');
  gere(JSON.stringify({ reqId: 0, name: 'image-000001.png', b64 }));
  assert.equal(abandons.length, 2);

  // Échec d'écriture -> rejet immédiat
  const gereFail = creerGestionnaireSauvegarde({
    obtenirDossier: () => dir,
    envoyerAck: () => assert.fail('ne doit pas acquitter'),
    envoyerRejet: (id, msg) => rejets.push([id, msg]),
    ecrire: () => { throw new Error('disque plein'); },
    abandonner: (e) => abandons.push(e.message),
  });
  gereFail(JSON.stringify({ reqId: 5, name: 'image-000002.png', b64 }));
  assert.equal(rejets.length, 4);
  assert.deepEqual(rejets[3], [5, 'disque plein']);

  // Échec de l'envoi de __pheRejet ou __pheAck -> abandon immédiat
  const gereCdpKo = creerGestionnaireSauvegarde({
    obtenirDossier: () => dir,
    envoyerAck: () => Promise.reject(new Error('ack ko')),
    envoyerRejet: () => Promise.reject(new Error('rejet ko')),
    abandonner: (e) => abandons.push(e.message),
  });
  gereCdpKo(JSON.stringify({ reqId: 6, name: 'image-000003.png', b64 }));
  gereCdpKo(JSON.stringify({ reqId: 7, name: '../ko.png', b64 }));

  // exceptionDetails retournée sur __pheAck / __pheReject -> abandon immédiat
  const gereExc = creerGestionnaireSauvegarde({
    obtenirDossier: () => dir,
    envoyerAck: () => Promise.resolve({ exceptionDetails: { text: 'Uncaught' } }),
    envoyerRejet: () => Promise.resolve({ exceptionDetails: { text: 'Uncaught' } }),
    abandonner: (e) => abandons.push(e.message),
  });
  gereExc(JSON.stringify({ reqId: 8, name: 'image-000004.png', b64 }));
  gereExc(JSON.stringify({ reqId: 9, name: '../exc.png', b64 }));
  await new Promise((r) => setImmediate(r));
  assert.equal(abandons.length, 6);
  assert.ok(erreurs.length >= 4);
});

test('ouvreSession : refuse un dist symbolique et nettoie le profil si le binaire navigateur ne peut pas être exécuté', async () => {
  const racine = neuf(), tmpBase = join(racine, 'tmp');
  mkdirSync(tmpBase);
  const dist = join(racine, 'index.html');
  writeFileSync(dist, '<html></html>');
  const distLien = join(racine, 'lien.html');
  symlinkSync(dist, distLien);
  const fauxNav = join(racine, 'nav-non-exec');
  writeFileSync(fauxNav, '#!/bin/sh\nexit 0\n', { mode: 0o644 });

  await assert.rejects(
    () => ouvreSession({ gpu: 'cpu', navigateur: fauxNav, dist: distLien, racine, tmpBase }),
    /lien symbolique/i
  );
  await assert.rejects(
    () => ouvreSession({ gpu: 'cpu', navigateur: fauxNav, dist, racine, tmpBase }),
    /Impossible de lancer Chromium/i
  );
  assert.deepEqual(readdirSync(tmpBase), [], 'Le profil Chromium temporaire doit être supprimé');
});

test('exporteLot : produit et vérifie les MP4 puis nettoie les dossiers temporaires PNG', async () => {
  const racine = neuf(), sortie = join(racine, 'clips'), tmpBase = join(racine, 'tmp');
  mkdirSync(tmpBase);
  const ffmpeg = fauxFfmpeg(racine, { w: 1080, h: 1080, ips: 30, images: 6 });
  const appeles = [];
  const res = await exporteLot({
    cles: ['exo-a', 'exo-b'],
    fiches: FICHES_TEST,
    sortie,
    racine,
    w: 1080,
    h: 1080,
    ips: 30,
    boucles: 1,
    gpu: 'vulkan',
    ffmpeg,
    tmpBase,
    rendreSequence: async (fiche, dossierPng) => {
      appeles.push(fiche.cle);
      CYCLE.forEach((v, i) => writeFileSync(join(dossierPng, nomImage(i)), uni(v)));
      return { images: CYCLE.length, duree: 0.2 };
    },
  });
  assert.deepEqual(appeles, ['exo-a', 'exo-b']);
  assert.equal(res.ok, 2);
  assert.equal(res.ignores, 0);
  assert.equal(res.echecs, 0);
  for (const cle of ['exo-a', 'exo-b']) {
    const mp4Path = join(sortie, `${cle}.mp4`);
    assert.ok(existsSync(mp4Path), `${mp4Path} doit exister`);
    assert.ok(readFileSync(mp4Path).length > 100);
  }
  assert.deepEqual(readdirSync(tmpBase), [], 'Les dossiers temporaires PNG doivent être nettoyés');
});

test('exporteLot : gère 60 ips avec plusieurs boucles', async () => {
  const racine = neuf(), sortie = join(racine, 'clips'), tmpBase = join(racine, 'tmp');
  mkdirSync(tmpBase);
  // 0.2 s × 60 ips = 12 images par cycle, × 2 boucles = 24 images
  const cycle60 = [0, 20, 40, 60, 80, 100, 120, 120, 90, 60, 30, 2];
  const ffmpeg = fauxFfmpeg(racine, { w: 1080, h: 1080, ips: 60, images: 24 });
  const res = await exporteLot({
    cles: ['exo-a'],
    fiches: FICHES_TEST,
    sortie,
    racine,
    w: 1080,
    h: 1080,
    ips: 60,
    boucles: 2,
    gpu: 'vulkan',
    ffmpeg,
    tmpBase,
    rendreSequence: async (_fiche, dossierPng) => {
      [...cycle60, ...cycle60].forEach((v, i) => writeFileSync(join(dossierPng, nomImage(i)), uni(v)));
      return { images: 24, duree: 0.4 };
    },
  });
  assert.equal(res.ok, 1);
  assert.equal(res.echecs, 0);
  assert.deepEqual(readdirSync(tmpBase), []);
});

test('exporteLot : ignorerExistants saute uniquement un fichier ordinaire, jamais un dossier ni un lien', async () => {
  const racine = neuf(), sortie = join(racine, 'clips'), tmpBase = join(racine, 'tmp');
  mkdirSync(sortie);
  mkdirSync(tmpBase);
  writeFileSync(join(sortie, 'exo-a.mp4'), Buffer.from('existant'));
  mkdirSync(join(sortie, 'exo-b.mp4')); // dossier piège, ne doit PAS être ignoré
  const cibleLien = join(racine, 'vrai.mp4');
  writeFileSync(cibleLien, Buffer.from('cible-intacte'));
  const fiches3 = { ...FICHES_TEST, 'exo-c': { cle: 'exo-c', tempo: { depart: 0, aller: 0.1, arrivee: 0, retour: 0.1 } } };
  symlinkSync(cibleLien, join(sortie, 'exo-c.mp4')); // lien symbolique piège, ne doit PAS être ignoré
  const ffmpeg = fauxFfmpeg(racine, { w: 1080, h: 1080, ips: 30, images: 6 });
  const appeles = [];
  const res = await exporteLot({
    cles: ['exo-a', 'exo-b', 'exo-c'],
    fiches: fiches3,
    sortie,
    racine,
    w: 1080,
    h: 1080,
    ips: 30,
    boucles: 1,
    gpu: 'vulkan',
    ignorerExistants: true,
    ffmpeg,
    tmpBase,
    rendreSequence: async (fiche, dossierPng) => {
      appeles.push(fiche.cle);
      CYCLE.forEach((v, i) => writeFileSync(join(dossierPng, nomImage(i)), uni(v)));
      return { images: CYCLE.length, duree: 0.2 };
    },
  });
  assert.deepEqual(appeles, ['exo-b', 'exo-c']);
  assert.equal(res.ok, 0);
  assert.equal(res.ignores, 1);
  assert.equal(res.echecs, 2);
  assert.equal(readFileSync(join(sortie, 'exo-a.mp4'), 'utf8'), 'existant');
  assert.equal(readFileSync(cibleLien, 'utf8'), 'cible-intacte');
  assert.deepEqual(readdirSync(tmpBase), []);
});

test('exporteLot : sans ignorerExistants préserve le MP4 existant et continue le lot après échec partiel', async () => {
  const racine = neuf(), sortie = join(racine, 'clips'), tmpBase = join(racine, 'tmp');
  mkdirSync(sortie);
  mkdirSync(tmpBase);
  writeFileSync(join(sortie, 'exo-a.mp4'), Buffer.from('intact'));
  const ffmpeg = fauxFfmpeg(racine, { w: 1080, h: 1080, ips: 30, images: 6 });
  const res = await exporteLot({
    cles: ['exo-a', 'exo-b'],
    fiches: FICHES_TEST,
    sortie,
    racine,
    w: 1080,
    h: 1080,
    ips: 30,
    boucles: 1,
    gpu: 'vulkan',
    ignorerExistants: false,
    ffmpeg,
    tmpBase,
    rendreSequence: async (_fiche, dossierPng) => {
      CYCLE.forEach((v, i) => writeFileSync(join(dossierPng, nomImage(i)), uni(v)));
      return { images: CYCLE.length, duree: 0.2 };
    },
  });
  assert.equal(res.ok, 1);
  assert.equal(res.ignores, 0);
  assert.equal(res.echecs, 1);
  assert.equal(readFileSync(join(sortie, 'exo-a.mp4'), 'utf8'), 'intact');
  assert.ok(existsSync(join(sortie, 'exo-b.mp4')));
  assert.deepEqual(readdirSync(tmpBase), []);

  // Racine symbolique (même avec `/` ou `/.` final) refusée aussi dans exporteLot()
  const lienRacine = join(T, `racine-lien-${numero++}`);
  symlinkSync(racine, lienRacine);
  for (const badRacine of [lienRacine, `${lienRacine}/`, `${lienRacine}/.`]) {
    await assert.rejects(
      () => exporteLot({ cles: [], fiches: FICHES_TEST, sortie: '.', racine: badRacine }),
      /racine invalide|lien symbolique/i
    );
  }
});

test('CLI : codes retour 0 (lot déjà présent ignoré), 1 (dist absent) et 2 (arguments invalides)', () => {
  const r2a = spawnSync(process.execPath, [CLI], { encoding: 'utf8' });
  assert.equal(r2a.status, 2);
  const r2b = spawnSync(process.execPath, [CLI, '--sortie', 'clips', 'fiche-qui-nexiste-pas'], { encoding: 'utf8', cwd: neuf() });
  assert.equal(r2b.status, 2);

  const cwd0 = neuf();
  mkdirSync(join(cwd0, 'clips'));
  writeFileSync(join(cwd0, 'clips', 'developpe-couche-barre.mp4'), Buffer.from('ok'));
  const r0 = spawnSync(process.execPath, [CLI, '--sortie', 'clips', '--ignorer-existants', 'developpe-couche-barre'], { encoding: 'utf8', cwd: cwd0 });
  assert.equal(r0.status, 0);

  const cwd1 = neuf();
  const r1 = spawnSync(process.execPath, [CLI, '--sortie', 'clips', '--navigateur', join(cwd1, 'nav-absent'), 'developpe-couche-barre'], { encoding: 'utf8', cwd: cwd1 });
  assert.equal(r1.status, 1);
});

test('demande : validation stricte de --parallele (1..16, défaut 1)', () => {
  const rDef = demande(['--sortie', 'clips', 'exo-a'], { racine: neuf(), fichesDisponibles: FICHES_TEST });
  assert.equal(rDef.parallele, 1);
  const r4 = demande(['--sortie', 'clips', '--parallele', '4', 'exo-a'], { racine: neuf(), fichesDisponibles: FICHES_TEST });
  assert.equal(r4.parallele, 4);
  for (const mauvais of ['0', '-2', '17', 'abc', '2.5']) {
    assert.throws(
      () => demande(['--sortie', 'clips', '--parallele', mauvais, 'exo-a'], { racine: neuf(), fichesDisponibles: FICHES_TEST }),
      /--parallele/i
    );
  }
});

test('exporteLot : exécute plusieurs ouvriers en parallèle sans doublon ni omission et nettoie tout', async () => {
  const racine = neuf(), sortie = join(racine, 'clips'), tmpBase = join(racine, 'tmp');
  mkdirSync(sortie);
  mkdirSync(tmpBase);
  const fiches = {
    ...FICHES_TEST,
    'exo-c': { cle: 'exo-c', tempo: { depart: 0, aller: 0.1, arrivee: 0, retour: 0.1 } },
    'exo-d': { cle: 'exo-d', tempo: { depart: 0, aller: 0.1, arrivee: 0, retour: 0.1 } },
  };
  const ffmpeg = fauxFfmpeg(racine, { w: 1080, h: 1080, ips: 30, images: 6 });
  let actifs = 0;
  let picActifs = 0;
  const vus = [];
  const res = await exporteLot({
    cles: ['exo-a', 'exo-b', 'exo-c', 'exo-d'],
    fiches,
    sortie,
    racine,
    w: 1080,
    h: 1080,
    ips: 30,
    boucles: 1,
    gpu: 'vulkan',
    parallele: 2,
    ffmpeg,
    tmpBase,
    rendreSequence: async (fiche, dossierPng) => {
      actifs++;
      picActifs = Math.max(picActifs, actifs);
      vus.push(fiche.cle);
      try {
        await new Promise((r) => setTimeout(r, 40));
        CYCLE.forEach((v, i) => writeFileSync(join(dossierPng, nomImage(i)), uni(v)));
        return { images: CYCLE.length, duree: 0.2 };
      } finally {
        actifs--;
      }
    },
  });
  assert.equal(res.ok, 4);
  assert.equal(res.ignores, 0);
  assert.equal(res.echecs, 0);
  assert.equal(picActifs, 2);
  assert.deepEqual([...vus].sort(), ['exo-a', 'exo-b', 'exo-c', 'exo-d']);
  assert.deepEqual(readdirSync(tmpBase), []);
});

test('exporteLot : échec au démarrage du 2e Chromium n’exécute aucune fiche et ferme la 1re session', async () => {
  const racine = neuf(), sortie = join(racine, 'clips');
  mkdirSync(sortie);
  let appelsOuvrir = 0;
  let fermetures = 0;
  let rendus = 0;
  await assert.rejects(
    () => exporteLot({
      cles: ['exo-a', 'exo-b'],
      fiches: FICHES_TEST,
      sortie,
      racine,
      parallele: 2,
      ouvrirSessionImpl: async () => {
        appelsOuvrir++;
        if (appelsOuvrir === 2) throw new Error('échec démarrage 2e Chromium');
        return {
          rendreSequence: async () => { rendus++; },
          fermer: async () => { fermetures++; },
        };
      },
    }),
    /2e Chromium/
  );
  assert.equal(rendus, 0);
  assert.equal(fermetures, 1);
});
