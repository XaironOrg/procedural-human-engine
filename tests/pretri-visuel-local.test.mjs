import assert from 'node:assert/strict';
import http from 'node:http';
import { linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { extraireImagesCles, pretriVisuelLot, validerUrlLocale } from '../outils/pretri-visuel-local.mjs';

function nouveauDossier() {
  return mkdtempSync(join(tmpdir(), 'phe-pretri-'));
}

test('validerUrlLocale : accepte uniquement loopback et câble direct privé (refuse *.ts.net étranger)', () => {
  for (const ok of [
    'http://127.0.0.1:18040/v1/chat/completions',
    'http://localhost:8481/v1/chat/completions',
    'http://10.77.0.1:8481/v1/chat/completions',
    'http://[::1]:18040/v1/chat/completions',
  ]) {
    assert.equal(validerUrlLocale(ok), ok);
  }
  for (const ko of [
    'https://exemple.autre-tailnet.ts.net/v1/chat/completions',
    'https://api.openai.com/v1/chat/completions',
    'https://generativelanguage.googleapis.com/v1',
    'http://8.8.8.8:8000/v1',
    'http://user:pass@127.0.0.1:18040/v1',
    'ftp://127.0.0.1/test',
  ]) {
    assert.throws(() => validerUrlLocale(ko), /URL.*interdit|non locale|identifiants/i);
  }
});

test('pretriVisuelLot : appelle un serveur VLM local simulé et écrit le rapport JSON', async () => {
  const dir = nouveauDossier();
  const videosDir = join(dir, 'videos');
  mkdirSync(videosDir);
  writeFileSync(join(videosDir, 'exo-ok.mp4'), Buffer.from('fake-mp4-ok'));
  writeFileSync(join(videosDir, 'exo-doute.mp4'), Buffer.from('fake-mp4-doute'));
  const rapport = join(dir, 'rapport.json');

  const serve = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const estDoute = body.includes('exo-doute');
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        choices: [{
          message: {
            content: JSON.stringify({
              verdict: estDoute ? 'a_verifier' : 'ok',
              anomalies: estDoute ? ['amplitude_incomplete'] : [],
            }),
          },
        }],
      }));
    });
  });
  await new Promise((r) => serve.listen(0, '127.0.0.1', r));
  const { port } = serve.address();

  try {
    const res = await pretriVisuelLot({
      dossierVideos: videosDir,
      rapport,
      urlVlm: `http://127.0.0.1:${port}/v1/chat/completions`,
      extracteur: async (_video, outDir) => {
        const chemins = ['debut.png', 'milieu.png', 'fin.png'].map((n) => {
          const p = join(outDir, n);
          writeFileSync(p, Buffer.from('png'));
          return p;
        });
        return chemins;
      },
    });
    assert.equal(res.total, 2);
    assert.equal(res.ok, 1);
    assert.equal(res.a_verifier, 1);
    assert.equal(res.erreurs, 0);
    const json = JSON.parse(readFileSync(rapport, 'utf8'));
    assert.equal(json.items.length, 2);
    assert.equal(json.items.find((x) => x.cle === 'exo-ok').verdict, 'ok');
    assert.equal(json.items.find((x) => x.cle === 'exo-doute').verdict, 'a_verifier');
  } finally {
    serve.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('extraireImagesCles : refuse un fichier inexistant', async () => {
  const dir = nouveauDossier();
  try {
    await assert.rejects(() => extraireImagesCles(join(dir, 'absent.mp4'), dir), /introuvable/i);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('pretriVisuelLot : refuse un chemin rapport contenant ".." après un lien symbolique', async () => {
  const dir = nouveauDossier();
  const videosDir = join(dir, 'videos');
  const ailleurs = join(dir, 'ailleurs', 'sous');
  mkdirSync(videosDir, { recursive: true });
  mkdirSync(ailleurs, { recursive: true });
  symlinkSync(ailleurs, join(dir, 'lien'));
  try {
    await assert.rejects(
      () => pretriVisuelLot({ dossierVideos: videosDir, rapport: `${dir}/lien/../rapport.json` }),
      /\.\./
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('pretriVisuelLot : refuse un rapport qui écrase le dossier ou une vidéo source', async () => {
  const dir = nouveauDossier();
  const videosDir = join(dir, 'videos');
  mkdirSync(videosDir);
  const video = join(videosDir, 'source.mp4');
  writeFileSync(video, 'VIDEO_INTACTE', 'utf8');
  try {
    await assert.rejects(
      () => pretriVisuelLot({ dossierVideos: videosDir, rapport: video }),
      /vidéos sources/i
    );
    await assert.rejects(
      () => pretriVisuelLot({ dossierVideos: videosDir, rapport: join(videosDir, 'rapport.json') }),
      /vidéos sources/i
    );
    assert.equal(readFileSync(video, 'utf8'), 'VIDEO_INTACTE');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('pretriVisuelLot : refuse ..clip.mp4, parent symlink et lien physique vers une vidéo source', async () => {
  const dir = nouveauDossier();
  const videosDir = join(dir, 'videos');
  mkdirSync(videosDir);
  const dotClip = join(videosDir, '..clip.mp4');
  writeFileSync(dotClip, 'DOT_INTACT', 'utf8');
  const hlRapport = join(dir, 'rapport-hl.json');
  linkSync(dotClip, hlRapport);
  try {
    await assert.rejects(
      () => pretriVisuelLot({ dossierVideos: videosDir, rapport: dotClip }),
      /vidéos sources/i
    );
    await assert.rejects(
      () => pretriVisuelLot({ dossierVideos: videosDir, rapport: hlRapport }),
      /lien physique/i
    );
    assert.equal(readFileSync(dotClip, 'utf8'), 'DOT_INTACT');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('pretriVisuelLot : refuse ".." dans --videos (après un lien symbolique)', async () => {
  const dir = nouveauDossier();
  const cible = join(dir, 'cible');
  const sous = join(cible, 'sous');
  mkdirSync(sous, { recursive: true });
  const video = join(cible, 'clip.mp4');
  writeFileSync(video, 'VIDEO_DOTDOT', 'utf8');
  symlinkSync(sous, join(dir, 'lien'));
  try {
    await assert.rejects(
      () => pretriVisuelLot({ dossierVideos: `${dir}/lien/..`, rapport: video }),
      /\.\./
    );
    assert.equal(readFileSync(video, 'utf8'), 'VIDEO_DOTDOT');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('pretriVisuelLot : refuse les liens symboliques (dossier, rapport, mp4) et accepte JSON clôturé', async () => {
  const dir = nouveauDossier();
  const videosDir = join(dir, 'videos');
  mkdirSync(videosDir);
  const reelMp4 = join(dir, 'reel.mp4');
  writeFileSync(reelMp4, Buffer.from('mp4'));
  symlinkSync(reelMp4, join(videosDir, 'lien.mp4'));
  const rapportLien = join(dir, 'rapport-lien.json');
  writeFileSync(join(dir, 'cible.json'), '{}');
  symlinkSync(join(dir, 'cible.json'), rapportLien);
  const dossierLien = join(dir, 'videos-lien');
  symlinkSync(videosDir, dossierLien);

  try {
    const sousReel = join(videosDir, 'sous');
    mkdirSync(sousReel);
    await assert.rejects(
      () => pretriVisuelLot({ dossierVideos: dossierLien, rapport: join(dir, 'r1.json') }),
      /lien symbolique/i
    );
    await assert.rejects(
      () => pretriVisuelLot({ dossierVideos: `${dossierLien}/`, rapport: join(dir, 'r1.json') }),
      /lien symbolique/i
    );
    await assert.rejects(
      () => pretriVisuelLot({ dossierVideos: `${dossierLien}/.`, rapport: join(dir, 'r1.json') }),
      /lien symbolique/i
    );
    await assert.rejects(
      () => pretriVisuelLot({ dossierVideos: `${dossierLien}/sous`, rapport: join(dir, 'r1.json') }),
      /lien symbolique/i
    );
    await assert.rejects(
      () => pretriVisuelLot({ dossierVideos: videosDir, rapport: rapportLien }),
      /lien symbolique/i
    );
    const res = await pretriVisuelLot({
      dossierVideos: videosDir,
      rapport: join(dir, 'r2.json'),
      extracteur: async () => [],
    });
    assert.equal(res.total, 1);
    assert.equal(res.erreurs, 1);
    assert.equal(res.items[0].verdict, 'erreur');

    // JSON entouré de backticks Markdown
    writeFileSync(join(videosDir, 'ok.mp4'), Buffer.from('mp4'));
    const serve = http.createServer((_req, resHttp) => {
      resHttp.writeHead(200, { 'content-type': 'application/json' });
      resHttp.end(JSON.stringify({
        choices: [{ message: { content: '```json\n{"verdict":"ok","anomalies":[]}\n```' } }],
      }));
    });
    await new Promise((r) => serve.listen(0, '127.0.0.1', r));
    const { port } = serve.address();
    try {
      const rMd = await pretriVisuelLot({
        dossierVideos: videosDir,
        rapport: join(dir, 'r3.json'),
        urlVlm: `http://127.0.0.1:${port}/v1/chat/completions`,
        extracteur: async (_v, outDir) => {
          const p = join(outDir, 'debut.png');
          writeFileSync(p, Buffer.from('png'));
          return [p];
        },
      });
      assert.equal(rMd.ok, 1);
      assert.equal(rMd.erreurs, 1);
    } finally {
      serve.close();
    }
    // Remplacement TOCTOU du rapport par un symlink pendant le traitement -> refusé via O_NOFOLLOW !
    const cibleIntacte = join(dir, 'cible-intacte.json');
    writeFileSync(cibleIntacte, 'INTACT', 'utf8');
    const rapportToctou = join(dir, 'rapport-toctou.json');
    await assert.rejects(
      () => pretriVisuelLot({
        dossierVideos: videosDir,
        rapport: rapportToctou,
        extracteur: async () => {
          symlinkSync(cibleIntacte, rapportToctou);
          return [];
        },
      }),
      /ELOOP|lien symbolique|symlink/i
    );
    assert.equal(readFileSync(cibleIntacte, 'utf8'), 'INTACT');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
