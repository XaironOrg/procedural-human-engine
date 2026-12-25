// Pré-tri visuel local d'un lot de clips MP4 via un VLM strictement local/privé (ex. Qwen 4 Vision sur Desktop).
// Extrait 3 images clés (début, milieu, fin) par vidéo et produit un rapport JSON (ok / a_verifier / erreur).
// Aucune URL Internet publique n'est acceptée (zéro dépense API, zéro fuite hors réseau privé).
import { spawn } from 'node:child_process';
import { constants, existsSync, fstatSync, lstatSync, mkdirSync, mkdtempSync, openSync, closeSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const HOTES_LOCAUX = new Set(['127.0.0.1', 'localhost', '::1', '[::1]', '10.77.0.1', '10.77.0.2']);

/** Valide strictement qu'une URL VLM pointe vers loopback ou le câble direct privé (jamais de wildcard ts.net). */
export function validerUrlLocale(urlBrute) {
  let u;
  try {
    u = new URL(urlBrute);
  } catch {
    throw new Error(`URL VLM invalide : ${urlBrute}`);
  }
  if (!['http:', 'https:'].includes(u.protocol)) {
    throw new Error(`Protocole URL VLM interdit (non local) : ${u.protocol}`);
  }
  if (u.username || u.password) {
    throw new Error('Identifiants interdits dans l’URL VLM.');
  }
  const hote = u.hostname.toLowerCase();
  if (!HOTES_LOCAUX.has(hote)) {
    throw new Error(`URL VLM non locale interdite : ${hote} (seuls loopback et 10.77.0.1/10.77.0.2 sont autorisés)`);
  }
  return urlBrute;
}

/** Vérifie qu'aucun composant existant (y compris avant résolution de '..') n'est un lien symbolique. */
function verifieParentsSansLien(cheminBrut) {
  if (/(^|[\\/])\.\.([\\/]|$)/.test(cheminBrut)) {
    throw new Error(`Chemin --rapport avec ".." refusé : ${cheminBrut}`);
  }
  const cible = resolve(cheminBrut);
  const parent = dirname(cible);
  let courant = parent;
  while (true) {
    const st = lstatSync(courant, { throwIfNoEntry: false });
    if (st?.isSymbolicLink()) {
      throw new Error(`Dossier parent de --rapport refusé : lien symbolique (${courant})`);
    }
    const suivant = dirname(courant);
    if (suivant === courant) break;
    courant = suivant;
  }
  return cible;
}

/** Écrit le rapport JSON de façon atomique (O_EXCL + O_NOFOLLOW + rename), refusant symlink, dossier et lien physique. */
function ecrireRapportSur(rapport, contenu) {
  const cible = verifieParentsSansLien(rapport);
  const stEx = lstatSync(cible, { throwIfNoEntry: false });
  if (stEx?.isSymbolicLink() || stEx?.isDirectory()) {
    throw new Error(`Fichier --rapport interdit (symlink ou dossier) : ${cible}`);
  }
  if (stEx && stEx.nlink > 1) {
    throw new Error(`Fichier --rapport refusé : lien physique détecté (${cible})`);
  }
  const tmp = join(dirname(cible), `.phe-pretri-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.tmp`);
  const flags = constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW || 0);
  const fd = openSync(tmp, flags, 0o644);
  try {
    const st = fstatSync(fd);
    if (!st.isFile()) {
      throw new Error(`Fichier temporaire non ordinaire refusé : ${tmp}`);
    }
    writeFileSync(fd, contenu, 'utf8');
    closeSync(fd);
    renameSync(tmp, cible);
  } catch (err) {
    try { closeSync(fd); } catch { /* déjà fermé */ }
    try { unlinkSync(tmp); } catch { /* absent */ }
    throw err;
  }
}

function executerProgramme(cmd, args) {
  return new Promise((resolve, reject) => {
    const proc = spawn(cmd, args, { shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    proc.stdout.on('data', (d) => { stdout += d.toString(); });
    proc.stderr.on('data', (d) => { stderr += d.toString(); });
    proc.once('error', reject);
    proc.once('exit', (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${cmd} a échoué (${code}) : ${stderr.slice(-400)}`));
    });
  });
}

/** Extrait 3 images clés (début, milieu, fin) d'un MP4 via ffmpeg/ffprobe. */
export async function extraireImagesCles(videoPath, dossierSortie, { ffmpeg = 'ffmpeg', ffprobe = 'ffprobe' } = {}) {
  if (!existsSync(videoPath)) {
    throw new Error(`Vidéo introuvable : ${videoPath}`);
  }
  mkdirSync(dossierSortie, { recursive: true });
  const { stdout } = await executerProgramme(ffprobe, [
    '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', videoPath,
  ]);
  const duree = Number(stdout.trim());
  const instants = Number.isFinite(duree) && duree > 0.2
    ? [
      ['debut.png', Math.min(0.05, duree * 0.1)],
      ['milieu.png', duree * 0.5],
      ['fin.png', Math.max(0, duree - 0.1)],
    ]
    : [['debut.png', 0], ['milieu.png', 0.5], ['fin.png', 1]];
  const chemins = [];
  for (const [nom, ts] of instants) {
    const cible = join(dossierSortie, nom);
    await executerProgramme(ffmpeg, [
      '-y', '-v', 'error', '-ss', ts.toFixed(3), '-i', videoPath, '-frames:v', '1', cible,
    ]);
    chemins.push(cible);
  }
  return chemins;
}

/** Appelle le VLM local avec les 3 images clés en data-URI base64 et normalise le verdict. */
async function analyserAvecVlm({ urlVlm, modele, cle, images, fetchImpl = fetch }) {
  const contenu = [
    {
      type: 'text',
      text: `Analyse ces 3 images clés (début, milieu, fin) de l'exercice 3D "${cle}". `
        + 'Réponds uniquement en JSON : {"verdict":"ok"|"a_verifier","anomalies":["..."]}. '
        + 'Signale toute posture impossible, pénétration de membre ou matériel mal placé.',
    },
    ...images.map((chemin) => ({
      type: 'image_url',
      image_url: { url: `data:image/png;base64,${readFileSync(chemin).toString('base64')}` },
    })),
  ];
  const reponse = await fetchImpl(urlVlm, {
    method: 'POST',
    redirect: 'error',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model: modele,
      temperature: 0,
      messages: [{ role: 'user', content: contenu }],
    }),
    signal: AbortSignal.timeout(120000),
  });
  if (!reponse.ok) {
    throw new Error(`HTTP ${reponse.status} depuis le VLM local`);
  }
  const data = await reponse.json();
  const brut = data?.choices?.[0]?.message?.content;
  if (typeof brut !== 'string') {
    throw new Error('Réponse VLM vide ou non textuelle');
  }
  const nettoye = brut.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  const parsed = JSON.parse(nettoye);
  const verdict = parsed?.verdict === 'ok' ? 'ok' : 'a_verifier';
  const anomalies = Array.isArray(parsed?.anomalies) ? parsed.anomalies.map(String) : [];
  return { verdict, anomalies };
}

/** Exécute le pré-tri visuel local sur tous les fichiers .mp4 d'un dossier et écrit un rapport JSON. */
export async function pretriVisuelLot({
  dossierVideos,
  rapport,
  urlVlm = 'http://127.0.0.1:18040/v1/chat/completions',
  modele = 'qwen4-35b-a3b',
  extracteur = extraireImagesCles,
  fetchImpl = fetch,
  tmpBase = tmpdir(),
}) {
  validerUrlLocale(urlVlm);
  if (/(^|[\\/])\.\.([\\/]|$)/.test(dossierVideos)) {
    throw new Error(`Dossier vidéos avec ".." refusé : ${dossierVideos}`);
  }
  const dossierVideosNormalise = resolve(dossierVideos);
  const stVideos = lstatSync(dossierVideosNormalise, { throwIfNoEntry: false });
  if (!stVideos || stVideos.isSymbolicLink() || !stVideos.isDirectory()) {
    throw new Error(`Dossier vidéos invalide ou lien symbolique refusé : ${dossierVideos}`);
  }
  let courantVideos = dirname(dossierVideosNormalise);
  while (true) {
    const stAncetre = lstatSync(courantVideos, { throwIfNoEntry: false });
    if (stAncetre?.isSymbolicLink()) {
      throw new Error(`Dossier vidéos invalide ou lien symbolique refusé : ${dossierVideos}`);
    }
    const suivant = dirname(courantVideos);
    if (suivant === courantVideos) break;
    courantVideos = suivant;
  }
  const videosReel = realpathSync.native(dossierVideosNormalise);
  const rapportNormalise = verifieParentsSansLien(rapport);
  const relRapport = relative(videosReel, rapportNormalise);
  if (relRapport === '' || (!(relRapport === '..' || relRapport.startsWith(`..${sep}`)) && !isAbsolute(relRapport))) {
    throw new Error(`Fichier --rapport interdit dans le dossier des vidéos sources : ${rapportNormalise}`);
  }
  const stRapport = lstatSync(rapportNormalise, { throwIfNoEntry: false });
  if (stRapport?.isSymbolicLink()) {
    throw new Error(`Fichier --rapport refusé : lien symbolique (${rapportNormalise})`);
  }
  if (stRapport && stRapport.nlink > 1) {
    throw new Error(`Fichier --rapport refusé : lien physique détecté (${rapportNormalise})`);
  }
  const fichiers = readdirSync(videosReel).filter((n) => n.endsWith('.mp4')).sort();
  const items = [];
  let ok = 0;
  let aVerifier = 0;
  let erreurs = 0;

  for (const nom of fichiers) {
    const cle = basename(nom, '.mp4');
    const cheminVideo = join(videosReel, nom);
    const stItem = lstatSync(cheminVideo, { throwIfNoEntry: false });
    if (!stItem || stItem.isSymbolicLink() || !stItem.isFile()) {
      items.push({ cle, verdict: 'erreur', anomalies: ['lien symbolique ou fichier non ordinaire refusé'] });
      erreurs++;
      continue;
    }
    const tempDir = mkdtempSync(join(tmpBase, 'phe-pretri-img-'));
    try {
      const images = await extracteur(cheminVideo, tempDir);
      const r = await analyserAvecVlm({ urlVlm, modele, cle, images, fetchImpl });
      items.push({ cle, verdict: r.verdict, anomalies: r.anomalies });
      if (r.verdict === 'ok') ok++;
      else aVerifier++;
    } catch (e) {
      items.push({ cle, verdict: 'erreur', anomalies: [e.message] });
      erreurs++;
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  }

  const bilan = {
    total: fichiers.length,
    ok,
    a_verifier: aVerifier,
    erreurs,
    modele,
    url_vlm: urlVlm,
    items,
  };
  ecrireRapportSur(rapportNormalise, `${JSON.stringify(bilan, null, 2)}\n`);
  return bilan;
}

async function main(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      videos: { type: 'string' },
      rapport: { type: 'string' },
      url: { type: 'string', default: 'http://127.0.0.1:18040/v1/chat/completions' },
      modele: { type: 'string', default: 'qwen4-35b-a3b' },
    },
  });
  if (!values.videos || !values.rapport) {
    console.error('Usage : node outils/pretri-visuel-local.mjs --videos <dossier> --rapport <sortie.json> [--url <locale>] [--modele <nom>]');
    return 2;
  }
  const bilan = await pretriVisuelLot({
    dossierVideos: values.videos,
    rapport: values.rapport,
    urlVlm: values.url,
    modele: values.modele,
  });
  console.log(`Pré-tri visuel : ${bilan.ok} ok, ${bilan.a_verifier} à vérifier, ${bilan.erreurs} erreurs (total ${bilan.total}).`);
  return bilan.erreurs ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  process.exitCode = await main(process.argv.slice(2));
}
