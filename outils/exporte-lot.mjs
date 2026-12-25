// Export vidéo par lots accéléré GPU (ANGLE + Vulkan NVIDIA, repli --cpu explicite).
// Réutilise une seule instance Chromium headless pour tout le lot, puis assemble et vérifie chaque MP4 via exporte-video.mjs.
import { spawn } from 'node:child_process';
import {
  existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync,
  readdirSync, realpathSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { duree } from '../moteur/mouvement.js';
import { plan } from '../moteur/sequence.js';
import { assemble } from './exporte-video.mjs';
import { secondes } from './verifie-export.mjs';

const USAGE = `node outils/exporte-lot.mjs --sortie <dossier> [réglages] [fiche…]
Réglages :
  --format 1920x1080|1080x1920|1080x1080 (1080x1080)
  --ips 30|60 (30)
  --boucles <n> (1)
  --gpu vulkan|cpu (vulkan)
  --icd <fichier.json> (détection auto NVIDIA si présent, dossier ICD système uniquement)
  --navigateur <binaire> (auto : CHROME_BIN, chromium, google-chrome)
  --ffmpeg <programme> (ffmpeg)
  --dist <index.html> (dist/index.html, confiné à la racine projet ou courante)
  --ignorer-existants (saute les fichiers .mp4 ordinaires déjà présents)
  --parallele <n> (nombre d'ouvriers Chromium parallèles, entier 1..16, défaut 1)
Sans nom de fiche, exporte toutes les fiches du dossier exercices/.`;

const ICD_NVIDIA = '/usr/share/vulkan/icd.d/nvidia_icd.json';
const DOSSIERS_ICD_AUTORISES = ['/usr/share/vulkan/icd.d', '/etc/vulkan/icd.d'];
const NAVIGATEURS = ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome'];
const REGEX_IMAGE = /^image-\d{6}\.png$/;
const REGEX_BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const REGEX_LOGICIEL = /swiftshader|llvmpipe|softpipe|lavapipe|virtio|subzero|reference/i;
const REGEX_MATERIEL = /\b(nvidia|geforce|gtx|rtx|quadro|amd|radeon|intel|uhd|iris|arc|apple|adreno|mali)\b/i;
const RACINE_PROJET = fileURLToPath(new URL('..', import.meta.url));

/** Charge les clés et tempos des fiches d'exercices sans démarrer le moteur 3D. */
function chargeFiches(dossier = join(RACINE_PROJET, 'exercices')) {
  const o = {};
  if (!existsSync(dossier)) return o;
  for (const nom of readdirSync(dossier).filter((n) => n.endsWith('.json')).sort()) {
    const f = JSON.parse(readFileSync(join(dossier, nom), 'utf8'));
    if (f?.cle) o[f.cle] = f;
  }
  return o;
}

/** Valide strictement le nom d'une image PNG transmise par le navigateur. */
export const valideNomImage = (nom) => typeof nom === 'string' && REGEX_IMAGE.test(nom);

/** Refuse tout repli logiciel ou moteur générique/indéterminé lorsque le mode GPU Vulkan est demandé. */
export function verifieMoteur(renderer, gpu = 'vulkan') {
  if (gpu === 'cpu') return;
  if (typeof renderer !== 'string' || !renderer.trim()) {
    throw new Error('Moteur WebGL indétectable en mode vulkan');
  }
  if (REGEX_LOGICIEL.test(renderer)) {
    throw new Error(`Repli logiciel détecté en mode vulkan : ${renderer}`);
  }
  if (!REGEX_MATERIEL.test(renderer)) {
    throw new Error(`Moteur WebGL indéterminé ou générique en mode vulkan : ${renderer}`);
  }
}

/** Arguments de lancement Chromium headless pour Vulkan GPU ou repli CPU SwiftShader. */
export function argumentsNavigateur(gpu, profilDir) {
  const gl = gpu === 'cpu'
    ? ['--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader']
    : ['--use-gl=angle', '--use-angle=vulkan', '--enable-features=Vulkan'];
  return [
    '--headless=new', '--no-sandbox', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-background-networking', '--disable-breakpad',
    '--disable-dev-shm-usage', '--disable-gpu-sandbox', '--ignore-gpu-blocklist',
    '--enable-webgl', '--remote-debugging-port=0', '--window-size=1920,1080',
    `--user-data-dir=${profilDir}`, ...gl, 'about:blank',
  ];
}

/** Variables d'environnement transmises à Chromium selon le mode choisi. */
export function envNavigateur(gpu, envBase = process.env, icd) {
  const env = { ...envBase };
  if (gpu === 'cpu') {
    delete env.VK_ICD_FILENAMES;
    return env;
  }
  if (icd) env.VK_ICD_FILENAMES = icd;
  return env;
}

const estDansRacine = (base, cible) => {
  const rel = relative(base, cible);
  return !(rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel));
};

/** Vérifie qu'une racine autorisée existe, est un dossier ordinaire et n'est pas un lien symbolique (même avec `/` ou `/.` final). */
function verifieRacine(racine, etiquette) {
  const norm = resolve(racine);
  const st = lstatSync(norm, { throwIfNoEntry: false });
  if (!st || st.isSymbolicLink() || !st.isDirectory()) {
    throw new Error(`${etiquette} refusé : racine invalide ou lien symbolique (${racine})`);
  }
  return realpathSync(norm);
}

/** Vérifie qu'un chemin de dossier reste dans `racine` et ne traverse aucun lien symbolique existant. */
function verifieDossierSortie(sortie, racine) {
  const base = verifieRacine(racine, 'Dossier de sortie');
  const cible = resolve(base, sortie);
  if (!estDansRacine(base, cible)) {
    throw new Error(`Dossier de sortie hors du dossier autorisé (${base})`);
  }
  const rel = relative(base, cible);
  let courant = base;
  for (const part of rel ? rel.split(sep) : []) {
    courant = join(courant, part);
    const st = lstatSync(courant, { throwIfNoEntry: false });
    if (!st) break;
    if (st.isSymbolicLink()) throw new Error(`Dossier de sortie refusé : lien symbolique (${courant})`);
    if (!st.isDirectory()) throw new Error(`Dossier de sortie refusé : n’est pas un dossier (${courant})`);
  }
  return cible;
}

/** Vérifie un fichier existant (ni lien symbolique sur la racine, les parents ou le fichier final) confiné dans une des racines autorisées. */
function verifieFichierConfine(chemin, racines, etiquette) {
  const brut = resolve(chemin);
  for (const r of racines) {
    const norm = resolve(r);
    const stRacine = lstatSync(norm, { throwIfNoEntry: false });
    if (!stRacine) continue;
    if (stRacine.isSymbolicLink() || !stRacine.isDirectory()) {
      throw new Error(`${etiquette} refusé : racine invalide ou lien symbolique (${r})`);
    }
    const base = realpathSync(norm);
    if (!estDansRacine(base, brut)) continue;
    const rel = relative(base, brut);
    if (!rel) continue;
    let courant = base;
    const parts = rel.split(sep);
    for (let i = 0; i < parts.length; i++) {
      courant = join(courant, parts[i]);
      const st = lstatSync(courant, { throwIfNoEntry: false });
      if (!st) throw new Error(`${etiquette} introuvable : ${chemin}`);
      if (st.isSymbolicLink()) throw new Error(`${etiquette} refusé : lien symbolique (${courant})`);
      if (i < parts.length - 1 && !st.isDirectory()) {
        throw new Error(`${etiquette} refusé : parent invalide (${courant})`);
      }
      if (i === parts.length - 1 && !st.isFile()) {
        throw new Error(`${etiquette} refusé : doit être un fichier ordinaire (${courant})`);
      }
    }
    const reel = realpathSync(courant);
    if (!estDansRacine(base, reel)) throw new Error(`${etiquette} hors du dossier autorisé (${base})`);
    return reel;
  }
  throw new Error(`${etiquette} hors des dossiers autorisés : ${chemin}`);
}

/** Crée le dossier de sortie segment par segment en refusant tout lien symbolique et revérifie le confinement final. */
function prepareDossierSortie(sortie, racine) {
  const base = verifieRacine(racine, 'Dossier de sortie');
  const cible = verifieDossierSortie(sortie, base);
  const rel = relative(base, cible);
  let courant = base;
  for (const part of rel ? rel.split(sep) : []) {
    courant = join(courant, part);
    const st = lstatSync(courant, { throwIfNoEntry: false });
    if (!st) mkdirSync(courant);
    else if (st.isSymbolicLink()) throw new Error(`Dossier de sortie refusé : lien symbolique (${courant})`);
    else if (!st.isDirectory()) throw new Error(`Dossier de sortie refusé : n’est pas un dossier (${courant})`);
  }
  const reel = realpathSync(cible);
  if (!estDansRacine(base, reel)) {
    throw new Error(`Dossier de sortie hors du dossier autorisé après résolution (${base})`);
  }
  return reel;
}

/** Gère le binding CDP __pheSave : valide strictement la charge utile, écrit le PNG et propage immédiatement toute erreur. */
export function creerGestionnaireSauvegarde({ obtenirDossier, envoyerAck, envoyerRejet, ecrire = writeFileSync, onErreur = () => {}, abandonner = () => {} }) {
  const notifieAbandon = (e) => {
    const err = e instanceof Error ? e : new Error(String(e));
    onErreur(err);
    abandonner(err);
  };
  return (payloadBrut) => {
    let reqId = null;
    try {
      const data = JSON.parse(payloadBrut);
      reqId = data?.reqId;
      if (!Number.isInteger(reqId) || reqId <= 0) {
        throw new Error(`Identifiant de requête CDP invalide : ${String(reqId)}`);
      }
      if (typeof data.b64 !== 'string' || !data.b64.length || data.b64.length % 4 !== 0 || !REGEX_BASE64.test(data.b64)) {
        throw new Error('Contenu base64 d’image vide ou invalide.');
      }
      const dossier = obtenirDossier();
      if (!dossier) throw new Error('Aucun dossier de destination actif.');
      if (!valideNomImage(data.name)) throw new Error(`Nom d’image refusé : ${String(data.name)}`);
      const buf = Buffer.from(data.b64, 'base64');
      if (!buf.length) throw new Error(`Image PNG vide : ${data.name}`);
      ecrire(join(dossier, data.name), buf);
      Promise.resolve(envoyerAck(reqId, buf.length))
        .then((res) => {
          if (res?.exceptionDetails) {
            notifieAbandon(new Error(`Erreur JS __pheAck : ${res.exceptionDetails.text || 'exception'}`));
          }
        })
        .catch(notifieAbandon);
    } catch (e) {
      const err = e instanceof Error ? e : new Error(String(e));
      onErreur(err);
      if (Number.isInteger(reqId) && reqId > 0) {
        try {
          Promise.resolve(envoyerRejet(reqId, err.message))
            .then((res) => { if (res?.exceptionDetails) abandonner(err); })
            .catch(() => abandonner(err));
        } catch {
          abandonner(err);
        }
      } else {
        abandonner(err);
      }
    }
  };
}

/** Valide les arguments de la ligne de commande. */
export function demande(argv, { racine = process.cwd(), fichesDisponibles = chargeFiches(), dossiersIcd = DOSSIERS_ICD_AUTORISES } = {}) {
  const { values: v, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      sortie: { type: 'string' },
      format: { type: 'string', default: '1080x1080' },
      ips: { type: 'string', default: '30' },
      boucles: { type: 'string', default: '1' },
      gpu: { type: 'string', default: 'vulkan' },
      icd: { type: 'string' },
      navigateur: { type: 'string' },
      ffmpeg: { type: 'string' },
      dist: { type: 'string' },
      'ignorer-existants': { type: 'boolean', default: false },
      parallele: { type: 'string', default: '1' },
    },
  });
  if (!/^\d+$/.test(v.parallele)) {
    throw new Error(`Option --parallele invalide : ${v.parallele} (entier entre 1 et 16 attendu).`);
  }
  const parallele = Number(v.parallele);
  if (!Number.isInteger(parallele) || parallele < 1 || parallele > 16) {
    throw new Error(`Option --parallele hors plage : ${v.parallele} (entier entre 1 et 16 attendu).`);
  }
  if (!v.sortie) throw new Error('Option --sortie obligatoire.');
  if (!/^\d+x\d+$/.test(v.format)) {
    throw new Error('Format refusé : largeur x hauteur attendues, par exemple 1080x1080.');
  }
  if (!['vulkan', 'cpu'].includes(v.gpu)) {
    throw new Error(`Mode --gpu inconnu : ${v.gpu} (attendu : vulkan ou cpu).`);
  }
  if (v.navigateur !== undefined && !v.navigateur.trim()) {
    throw new Error('Option --navigateur vide.');
  }
  const [w, h] = v.format.split('x').map(Number);
  const ips = Number(v.ips);
  const boucles = Number(v.boucles);
  // Réutilise la validation de plan() (dimensions paires, format autorisé, cadence 30/60, boucles >= 1).
  plan({ w, h, ips, boucles, duree: 1 });
  const sortie = verifieDossierSortie(v.sortie, racine);

  const cles = positionals.length ? positionals : Object.keys(fichesDisponibles).sort();
  if (!cles.length) throw new Error('Aucune fiche d’exercice trouvée.');
  const inconnues = cles.filter((c) => !Object.hasOwn(fichesDisponibles, c));
  if (inconnues.length) throw new Error(`Fiche(s) inconnue(s) : ${inconnues.join(', ')}.`);

  let icd = v.icd;
  if (icd) {
    icd = verifieFichierConfine(resolve(racine, icd), dossiersIcd, 'Fichier --icd');
  } else if (v.gpu === 'vulkan' && existsSync(ICD_NVIDIA)) {
    icd = verifieFichierConfine(ICD_NVIDIA, dossiersIcd, 'Fichier ICD NVIDIA');
  }

  let dist = join(RACINE_PROJET, 'dist', 'index.html');
  if (v.dist) {
    dist = verifieFichierConfine(resolve(racine, v.dist), [racine, join(RACINE_PROJET, 'dist')], 'Page --dist');
  } else if (lstatSync(dist, { throwIfNoEntry: false })) {
    dist = verifieFichierConfine(dist, [join(RACINE_PROJET, 'dist')], 'Page dist');
  }

  return {
    sortie,
    racine,
    w,
    h,
    ips,
    boucles,
    gpu: v.gpu,
    icd,
    navigateur: v.navigateur,
    ffmpeg: v.ffmpeg,
    dist,
    ignorerExistants: Boolean(v['ignorer-existants']),
    parallele,
    cles,
    fiches: fichesDisponibles,
  };
}

/** Détecte le binaire Chromium/Chrome local. Refuse un repli silencieux si --navigateur est explicitement fourni. */
function trouveNavigateur(explicit) {
  if (explicit) {
    if (existsSync(explicit)) return explicit;
    throw new Error(`Navigateur --navigateur introuvable : ${explicit}`);
  }
  const candidats = [process.env.CHROME_BIN, ...NAVIGATEURS].filter(Boolean);
  for (const c of candidats) {
    if (existsSync(c)) return c;
  }
  throw new Error('Navigateur Chromium introuvable. Passe --navigateur <chemin> ou CHROME_BIN.');
}

class ClientCdp {
  constructor(wsUrl, surBinding) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.enAttente = new Map();
    this.surBinding = surBinding;
  }
  rejetteTout(raison) {
    const err = new Error(raison);
    for (const { non, t } of this.enAttente.values()) {
      clearTimeout(t);
      non(err);
    }
    this.enAttente.clear();
  }
  async ouvrir() {
    await Promise.race([
      new Promise((ok, non) => {
        this.ws.addEventListener('open', ok, { once: true });
        this.ws.addEventListener('error', (e) => non(new Error(`Erreur WebSocket : ${e?.message || 'inconnue'}`)), { once: true });
      }),
      new Promise((_, non) => setTimeout(() => non(new Error('Délai WebSocket dépassé')), 10000)),
    ]);
    this.ws.addEventListener('close', () => this.rejetteTout('Connexion CDP fermée'));
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.enAttente.has(msg.id)) {
        const { ok, non, t } = this.enAttente.get(msg.id);
        clearTimeout(t);
        this.enAttente.delete(msg.id);
        if (msg.error) non(new Error(JSON.stringify(msg.error)));
        else ok(msg.result);
      } else if (msg.method === 'Runtime.bindingCalled' && this.surBinding) {
        this.surBinding(msg.params);
      }
    });
  }
  envoie(method, params = {}, timeoutMs = 15000) {
    const id = ++this.id;
    return new Promise((ok, non) => {
      const t = setTimeout(() => {
        if (this.enAttente.has(id)) {
          this.enAttente.delete(id);
          non(new Error(`Délai CDP dépassé sur ${method} (${timeoutMs} ms)`));
        }
      }, timeoutMs);
      this.enAttente.set(id, { ok, non, t });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async evalue(expression, timeoutMs = 900000) {
    const res = await this.envoie('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, timeoutMs);
    if (res.exceptionDetails) {
      throw new Error(`Erreur page : ${res.exceptionDetails.text} ${res.exceptionDetails.exception?.description || ''}`);
    }
    return res.result?.value;
  }
  fermer() {
    this.rejetteTout('Connexion CDP fermée');
    try { this.ws.close(); } catch { /* déjà fermé */ }
  }
}

/** Ouvre une seule session Chromium headless sur dist/index.html et vérifie le GPU réel. */
export async function ouvreSession({ gpu, icd, navigateur, dist, racine = process.cwd(), log = console.log, tmpBase = tmpdir() }) {
  if (!existsSync(dist)) {
    throw new Error(`Page construite introuvable : ${dist}. Lance d’abord « npm run build ».`);
  }
  dist = verifieFichierConfine(dist, [racine, join(RACINE_PROJET, 'dist')], 'Page dist');
  const binaire = trouveNavigateur(navigateur);
  const profilDir = mkdtempSync(join(tmpBase, 'phe-lot-nav-'));
  let proc = null;
  let cdp = null;
  let cibleDir = null;
  let erreurEcriture = null;

  const fermer = async () => {
    cdp?.fermer();
    if (proc && proc.exitCode === null && proc.pid) {
      proc.kill('SIGTERM');
      await new Promise((ok) => {
        const t = setTimeout(() => { try { proc.kill('SIGKILL'); } catch { /* fini */ } ok(); }, 3000);
        proc.once('exit', () => { clearTimeout(t); ok(); });
        proc.once('error', () => { clearTimeout(t); ok(); });
      });
    }
    rmSync(profilDir, { recursive: true, force: true });
  };

  try {
    proc = spawn(binaire, argumentsNavigateur(gpu, profilDir), {
      shell: false,
      stdio: ['ignore', 'ignore', 'pipe'],
      env: envNavigateur(gpu, process.env, icd),
    });

    let stderr = '';
    const wsUrl = await new Promise((ok, non) => {
      const t = setTimeout(() => non(new Error(`Délai DevTools dépassé\n${stderr.slice(-800)}`)), 20000);
      proc.once('error', (err) => {
        clearTimeout(t);
        non(new Error(`Impossible de lancer Chromium (${binaire}) : ${err.message}`));
      });
      proc.stderr.on('data', (chunk) => {
        stderr += chunk.toString();
        const m = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
        if (m) { clearTimeout(t); ok(m[1]); }
      });
      proc.once('exit', (code) => { clearTimeout(t); non(new Error(`Chromium fermé (${code})\n${stderr.slice(-800)}`)); });
    });
    const port = new URL(wsUrl).port;
    const cibles = await (await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(10000) })).json();
    const page = cibles.find((t) => t.type === 'page' && t.url === 'about:blank') || cibles.find((t) => t.type === 'page');
    if (!page) throw new Error('Onglet Chromium introuvable.');

    const abandonner = (err) => {
      erreurEcriture ??= err;
      cdp?.rejetteTout(err.message);
    };
    const gereSauvegarde = creerGestionnaireSauvegarde({
      obtenirDossier: () => cibleDir,
      envoyerAck: (reqId, octets) => cdp.evalue(`window.__pheAck(${JSON.stringify(reqId)}, ${octets})`, 15000),
      envoyerRejet: (reqId, message) => cdp.evalue(`window.__pheReject(${JSON.stringify(reqId)}, ${JSON.stringify(message)})`, 15000),
      onErreur: (err) => { erreurEcriture ??= err; },
      abandonner,
    });

    cdp = new ClientCdp(page.webSocketDebuggerUrl, (params) => {
      if (params.name === '__pheSave') gereSauvegarde(params.payload);
    });
    await cdp.ouvrir();
    await cdp.envoie('Page.enable');
    await cdp.envoie('Runtime.enable');
    await cdp.envoie('Runtime.addBinding', { name: '__pheSave' });
    await cdp.envoie('Page.navigate', { url: pathToFileURL(dist).href }, 20000);

    const pret = await cdp.evalue(`(async () => {
      window.__phePending = new Map(); window.__pheSeq = 0;
      window.__pheAck = (id, b) => { const r = window.__phePending.get(id); if (r) { window.__phePending.delete(id); r.resolve(b); } };
      window.__pheReject = (id, m) => { const r = window.__phePending.get(id); if (r) { window.__phePending.delete(id); r.reject(new Error(m)); } };
      window.__pheWriteBlob = async (name, blob) => {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        const reqId = ++window.__pheSeq;
        return await new Promise((resolve, reject) => {
          window.__phePending.set(reqId, { resolve, reject });
          window.__pheSave(JSON.stringify({ name, b64: btoa(bin), reqId }));
        });
      };
      const t0 = Date.now();
      while (Date.now() - t0 < 30000) {
        if (window.studio?.sequence && window.studio?.FICHES) {
          const toile = document.querySelector('#toile');
          const gl = toile?.getContext('webgl2') || toile?.getContext('webgl');
          const ext = gl?.getExtension('WEBGL_debug_renderer_info');
          const renderer = gl ? (ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) : '';
          return { ok: true, fiches: window.studio.FICHES.length, renderer };
        }
        await new Promise((r) => setTimeout(r, 100));
      }
      return { ok: false, renderer: '' };
    })()`, 45000);

    if (!pret?.ok) throw new Error('Le studio 3D ne s’est pas chargé.');
    verifieMoteur(pret.renderer, gpu);
    log(`Moteur WebGL actif (${gpu}) : ${pret.renderer}`);

    const rendreSequence = async (fiche, dossierPng, reg) => {
      cibleDir = dossierPng;
      erreurEcriture = null;
      try {
        const meta = await cdp.evalue(`(async () => {
          const f = window.studio.FICHES.find((x) => x.cle === ${JSON.stringify(fiche.cle)});
          if (!f) throw new Error('Fiche absente du studio : ' + ${JSON.stringify(fiche.cle)});
          window.studio.ouvre(f);
          window.studio.E.joue = false;
          const dossier = {
            async getFileHandle(nom) {
              return { async createWritable() { let blob = null; return { async write(b) { blob = b; }, async close() { await window.__pheWriteBlob(nom, blob); } }; } };
            },
          };
          return await window.studio.sequence(dossier, { w: ${reg.w}, h: ${reg.h}, ips: ${reg.ips}, boucles: ${reg.boucles} });
        })()`, 900000);
        if (erreurEcriture) throw erreurEcriture;
        return meta;
      } finally {
        cibleDir = null;
      }
    };
    return { rendreSequence, fermer };
  } catch (e) {
    await fermer();
    throw e;
  }
}

/** Exporte un lot de fiches en MP4 vérifiés, en nettoyant chaque dossier temporaire PNG. */
export async function exporteLot({
  cles, fiches, sortie, racine = process.cwd(), w = 1080, h = 1080, ips = 30, boucles = 1,
  gpu = 'vulkan', icd, navigateur, ffmpeg, dist = join(RACINE_PROJET, 'dist', 'index.html'),
  ignorerExistants = false, parallele = 1, tmpBase = tmpdir(), rendreSequence,
  ouvrirSessionImpl = ouvreSession, log = console.log,
}) {
  if (!Number.isInteger(parallele) || parallele < 1 || parallele > 16) {
    throw new Error(`Paramètre parallele invalide : ${parallele} (entier entre 1 et 16 attendu).`);
  }
  const dossierSortie = prepareDossierSortie(sortie, racine);
  const aFaire = [];
  let ignores = 0;

  for (const cle of cles) {
    const mp4Cible = join(dossierSortie, `${cle}.mp4`);
    const st = lstatSync(mp4Cible, { throwIfNoEntry: false });
    if (ignorerExistants && st?.isFile() && !st.isSymbolicLink()) {
      log(`SKIP ${cle} (déjà présent : ${mp4Cible})`);
      ignores++;
      continue;
    }
    aFaire.push(cle);
  }
  if (!aFaire.length) return { ok: 0, ignores, echecs: 0 };

  const nbOuvriers = Math.min(parallele, aFaire.length);
  const sessions = [];
  const renderers = [];
  let ok = 0;
  let echecs = 0;
  let curseur = 0;

  const traiterAvec = async (renderer) => {
    while (curseur < aFaire.length) {
      const idx = curseur++;
      const cle = aFaire[idx];
      const fiche = fiches[cle];
      const mp4Cible = join(dossierSortie, `${cle}.mp4`);
      const t0 = Date.now();
      const dossierPng = mkdtempSync(join(tmpBase, 'phe-lot-'));
      try {
        await renderer(fiche, dossierPng, { w, h, ips, boucles });
        const d = duree(fiche);
        const r = await assemble({ dossier: dossierPng, sortie: mp4Cible, racine: dossierSortie, w, h, ips, boucles, duree: d, ffmpeg });
        const ko = Math.round(statSync(r.sortie).size / 1024);
        const ms = ((Date.now() - t0) / 1000).toFixed(1).replace('.', ',');
        log(`OK   ${cle} : ${r.images} images, ${secondes(r.duree)}, ${ko} Ko (${ms} s)`);
        ok++;
      } catch (e) {
        log(`NON  ${cle} : ${e.message}`);
        echecs++;
      } finally {
        rmSync(dossierPng, { recursive: true, force: true });
      }
    }
  };

  let erreurPrincipale = null;
  try {
    // 1. Ouvrir TOUTES les sessions avant de distribuer la moindre fiche (aucune fermeture pendant un rendu).
    for (let i = 0; i < nbOuvriers; i++) {
      if (rendreSequence) {
        renderers.push(rendreSequence);
      } else {
        const session = await ouvrirSessionImpl({ gpu, icd, navigateur, dist, racine, log, tmpBase });
        sessions.push(session);
        renderers.push(session.rendreSequence);
      }
    }
    // 2. Attendre la terminaison complète de TOUS les ouvriers avant la fermeture des sessions.
    const resultats = await Promise.allSettled(renderers.map((r) => traiterAvec(r)));
    const rejet = resultats.find((r) => r.status === 'rejected');
    if (rejet) throw rejet.reason;
  } catch (err) {
    erreurPrincipale = err;
    throw err;
  } finally {
    const fermetures = await Promise.allSettled(sessions.map((s) => s.fermer()));
    const echecFermeture = fermetures.find((r) => r.status === 'rejected');
    if (echecFermeture && !erreurPrincipale) {
      throw new Error(`Échec de fermeture de session Chromium : ${echecFermeture.reason?.message || String(echecFermeture.reason)}`);
    }
  }
  log(`Bilan lot : ${ok} réussis, ${ignores} ignorés, ${echecs} échecs.`);
  return { ok, ignores, echecs };
}

async function commande(argv) {
  let d;
  try {
    d = demande(argv);
  } catch (e) {
    console.error(`${e.message}\n\n${USAGE}`);
    return 2;
  }
  try {
    const r = await exporteLot(d);
    return r.echecs ? 1 : 0;
  } catch (e) {
    console.error(`NON ${e.message}`);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  process.exitCode = await commande(process.argv.slice(2));
}
