// Export vidéo par lots accéléré GPU (ANGLE + Vulkan NVIDIA, repli --cpu explicite).
// Réutilise une seule instance Chromium headless pour tout le lot, puis assemble et vérifie chaque MP4 via exporte-video.mjs.
import { spawn } from 'node:child_process';
import {
  existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync,
  readdirSync, realpathSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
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
  --icd <fichier.json> (détection auto NVIDIA si présent)
  --navigateur <binaire> (auto : CHROME_BIN, chromium, google-chrome)
  --ffmpeg <programme> (ffmpeg)
  --dist <index.html> (dist/index.html)
  --ignorer-existants (saute les .mp4 déjà présents)
Sans nom de fiche, exporte toutes les fiches du dossier exercices/.`;

const ICD_NVIDIA = '/usr/share/vulkan/icd.d/nvidia_icd.json';
const NAVIGATEURS = ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome'];
const REGEX_IMAGE = /^image-\d{6}\.png$/;
const REGEX_LOGICIEL = /swiftshader|llvmpipe|softpipe/i;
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

/** Refuse tout repli logiciel silencieux lorsque le mode GPU Vulkan est demandé. */
export function verifieMoteur(renderer, gpu = 'vulkan') {
  if (gpu === 'cpu') return;
  if (typeof renderer !== 'string' || !renderer.trim()) {
    throw new Error('Moteur WebGL indétectable en mode vulkan');
  }
  if (REGEX_LOGICIEL.test(renderer)) {
    throw new Error(`Repli logiciel détecté en mode vulkan : ${renderer}`);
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

/** Vérifie qu'un chemin de dossier reste dans `racine` et ne traverse aucun lien symbolique existant. */
function verifieDossierSortie(sortie, racine) {
  const base = realpathSync(racine);
  const cible = resolve(base, sortie);
  const rel = relative(base, cible);
  if (rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel)) {
    throw new Error(`Dossier de sortie hors du dossier autorisé (${base})`);
  }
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

/** Crée le dossier de sortie segment par segment en refusant tout lien symbolique. */
function prepareDossierSortie(sortie, racine) {
  const cible = verifieDossierSortie(sortie, racine);
  const base = realpathSync(racine);
  const rel = relative(base, cible);
  let courant = base;
  for (const part of rel ? rel.split(sep) : []) {
    courant = join(courant, part);
    const st = lstatSync(courant, { throwIfNoEntry: false });
    if (!st) mkdirSync(courant);
    else if (st.isSymbolicLink()) throw new Error(`Dossier de sortie refusé : lien symbolique (${courant})`);
    else if (!st.isDirectory()) throw new Error(`Dossier de sortie refusé : n’est pas un dossier (${courant})`);
  }
  return realpathSync(cible);
}

/** Valide les arguments de la ligne de commande. */
export function demande(argv, { racine = process.cwd(), fichesDisponibles = chargeFiches() } = {}) {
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
    },
  });
  if (!v.sortie) throw new Error('Option --sortie obligatoire.');
  if (!/^\d+x\d+$/.test(v.format)) {
    throw new Error('Format refusé : largeur x hauteur attendues, par exemple 1080x1080.');
  }
  if (!['vulkan', 'cpu'].includes(v.gpu)) {
    throw new Error(`Mode --gpu inconnu : ${v.gpu} (attendu : vulkan ou cpu).`);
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
    const st = lstatSync(icd, { throwIfNoEntry: false });
    if (!st || st.isSymbolicLink() || !st.isFile()) {
      throw new Error(`Fichier --icd refusé ou introuvable : ${icd}`);
    }
    icd = realpathSync(icd);
  } else if (v.gpu === 'vulkan' && existsSync(ICD_NVIDIA) && !lstatSync(ICD_NVIDIA).isSymbolicLink()) {
    icd = ICD_NVIDIA;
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
    dist: v.dist ? resolve(racine, v.dist) : join(RACINE_PROJET, 'dist', 'index.html'),
    ignorerExistants: Boolean(v['ignorer-existants']),
    cles,
    fiches: fichesDisponibles,
  };
}

/** Détecte le binaire Chromium/Chrome local. */
function trouveNavigateur(explicit) {
  const candidats = [explicit, process.env.CHROME_BIN, ...NAVIGATEURS].filter(Boolean);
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
  async ouvrir() {
    await Promise.race([
      new Promise((ok, non) => {
        this.ws.addEventListener('open', ok, { once: true });
        this.ws.addEventListener('error', (e) => non(new Error(`Erreur WebSocket : ${e?.message || 'inconnue'}`)), { once: true });
      }),
      new Promise((_, non) => setTimeout(() => non(new Error('Délai WebSocket dépassé')), 10000)),
    ]);
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.enAttente.has(msg.id)) {
        const { ok, non } = this.enAttente.get(msg.id);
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
      this.enAttente.set(id, {
        ok: (v) => { clearTimeout(t); ok(v); },
        non: (e) => { clearTimeout(t); non(e); },
      });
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
  fermer() { try { this.ws.close(); } catch { /* déjà fermé */ } }
}

/** Ouvre une seule session Chromium headless sur dist/index.html et vérifie le GPU réel. */
async function ouvreSession({ gpu, icd, navigateur, dist, log }) {
  if (!existsSync(dist)) {
    throw new Error(`Page construite introuvable : ${dist}. Lance d’abord « npm run build ».`);
  }
  const binaire = trouveNavigateur(navigateur);
  const profilDir = mkdtempSync(join(tmpdir(), 'phe-lot-nav-'));
  const proc = spawn(binaire, argumentsNavigateur(gpu, profilDir), {
    shell: false,
    stdio: ['ignore', 'ignore', 'pipe'],
    env: envNavigateur(gpu, process.env, icd),
  });
  let cdp;
  let cibleDir = null;
  let erreurEcriture = null;

  const fermer = async () => {
    cdp?.fermer();
    if (proc.exitCode === null) {
      proc.kill('SIGTERM');
      await new Promise((ok) => {
        const t = setTimeout(() => { try { proc.kill('SIGKILL'); } catch { /* fini */ } ok(); }, 3000);
        proc.once('exit', () => { clearTimeout(t); ok(); });
      });
    }
    rmSync(profilDir, { recursive: true, force: true });
  };

  try {
    let stderr = '';
    const wsUrl = await new Promise((ok, non) => {
      const t = setTimeout(() => non(new Error(`Délai DevTools dépassé\n${stderr.slice(-800)}`)), 20000);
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

    cdp = new ClientCdp(page.webSocketDebuggerUrl, (params) => {
      if (params.name !== '__pheSave') return;
      try {
        const { name, b64, reqId } = JSON.parse(params.payload);
        if (!cibleDir) throw new Error('Aucun dossier de destination actif.');
        if (!valideNomImage(name)) throw new Error(`Nom d’image refusé : ${name}`);
        const buf = Buffer.from(b64, 'base64');
        writeFileSync(join(cibleDir, name), buf);
        cdp.envoie('Runtime.evaluate', { expression: `window.__pheAck(${JSON.stringify(reqId)}, ${buf.length})` }).catch(() => {});
      } catch (e) {
        erreurEcriture = e;
      }
    });
    await cdp.ouvrir();
    await cdp.envoie('Page.enable');
    await cdp.envoie('Runtime.enable');
    await cdp.envoie('Runtime.addBinding', { name: '__pheSave' });
    await cdp.envoie('Page.navigate', { url: pathToFileURL(dist).href }, 20000);

    const pret = await cdp.evalue(`(async () => {
      window.__phePending = new Map(); window.__pheSeq = 0;
      window.__pheAck = (id, b) => { const r = window.__phePending.get(id); if (r) { window.__phePending.delete(id); r(b); } };
      window.__pheWriteBlob = async (name, blob) => {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        const reqId = ++window.__pheSeq;
        return await new Promise((resolve) => { window.__phePending.set(reqId, resolve); window.__pheSave(JSON.stringify({ name, b64: btoa(bin), reqId })); });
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
  ignorerExistants = false, tmpBase = tmpdir(), rendreSequence, log = console.log,
}) {
  const dossierSortie = prepareDossierSortie(sortie, racine);
  const aFaire = [];
  let ignores = 0;

  for (const cle of cles) {
    const mp4Cible = join(dossierSortie, `${cle}.mp4`);
    if (ignorerExistants && existsSync(mp4Cible)) {
      log(`SKIP ${cle} (déjà présent : ${mp4Cible})`);
      ignores++;
      continue;
    }
    aFaire.push(cle);
  }
  if (!aFaire.length) return { ok: 0, ignores, echecs: 0 };

  let session = null;
  let renderer = rendreSequence;
  let ok = 0;
  let echecs = 0;

  try {
    if (!renderer) {
      session = await ouvreSession({ gpu, icd, navigateur, dist, log });
      renderer = session.rendreSequence;
    }
    for (const cle of aFaire) {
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
  } finally {
    await session?.fermer();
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
