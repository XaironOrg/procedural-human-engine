// Vérifie un export, ou assemble une séquence d'images en MP4 avec ffmpeg. Mode d'emploi : USAGE, plus bas.
import { spawn } from 'node:child_process'; import { openSync, writeFileSync, closeSync, fstatSync, existsSync, lstatSync, realpathSync, mkdtempSync, rmSync, unlinkSync, constants } from 'node:fs';
import { tmpdir } from 'node:os'; import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'; import { pathToFileURL } from 'node:url'; import { parseArgs } from 'node:util';
import { plan } from '../moteur/sequence.js'; import { verifieMp4 } from '../moteur/video.js'; import { verifieSequence, verifieFilm, lisFichier, secondes } from './verifie-export.mjs';

const USAGE = `node outils/exporte-video.mjs verifier <dossier d’images ou film.mp4> --duree <secondes> [réglages]
node outils/exporte-video.mjs assembler <dossier d’images> --sortie <film.mp4> --duree <secondes> [réglages] [--ffmpeg <programme>]
Réglages : --ips 30|60 (30), --boucles <n> (1), --format 1920x1080|1080x1920|1080x1080 (1920x1080)
--duree est celle d’une seule répétition. La sortie reste dans le dossier courant et n’écrase jamais un fichier.`;

/** Fils d'exécution fixes et sortie « bitexact » : la même version de ffmpeg redonne le même fichier. ffmpeg tourne dans le dossier d'images, dont le nom n'est donc jamais interprété. */
export const argumentsFfmpeg = (p, sortie) => ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-protocol_whitelist', 'file', '-f', 'image2', '-framerate', String(p.ips), '-start_number', '0', '-i', 'image-%06d.png', '-frames:v', String(p.images),
  '-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-threads', '4', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
  '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:v', '+bitexact', '-movflags', '+faststart', '-f', 'mp4', sortie];

const encode = (programme, args, cwd) => new Promise((ok, non) => {
  const e = spawn(programme, args, { cwd, shell: false, stdio: ['ignore', 'ignore', 'pipe'] }); let dit = ''; e.stderr.on('data', (d) => (dit = (dit + d).slice(-2000)));
  e.on('error', (x) => non(new Error(x.code === 'ENOENT' ? `ffmpeg introuvable : ${programme}` : x.message))); e.on('close', (code, signal) => (code === 0 ? ok() : non(new Error(`ffmpeg a échoué (code ${code ?? signal})\n${dit.trim()}`))));
});

/** Chemin de sortie sûr : un .mp4 neuf, dans `racine`, sans aucun lien symbolique en chemin. */
function sortieSure(sortie, racine) {
  const base = realpathSync(racine), cible = resolve(base, sortie), rel = relative(base, cible); if (extname(cible) !== '.mp4') throw new Error('La sortie doit finir par .mp4'); if (rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel)) throw new Error(`Sortie hors du dossier autorisé (${base})`);
  let parent; try { parent = realpathSync(dirname(cible)); } catch { throw new Error('Le dossier de sortie n’existe pas'); } if (parent !== dirname(cible)) throw new Error('Sortie refusée : le chemin passe par un lien symbolique');
  const s = lstatSync(cible, { throwIfNoEntry: false }); if (s?.isSymbolicLink()) throw new Error('Sortie refusée : lien symbolique'); if (s) throw new Error(`La sortie existe déjà : ${basename(cible)}`); return cible;
}
/** Dépose le film dans le dossier ouvert avant l'encodage (`fd`). Un dossier remplacé entre-temps est refusé ; sous Linux, l'écriture passe par ce dossier ouvert et non par son chemin.
 *  O_EXCL et O_NOFOLLOW : un fichier ou un lien apparu entre-temps n'est ni écrasé ni suivi. */
function depose(octets, cible, racine, fd) {
  sortieSure(cible, racine); const ouvert = fstatSync(fd, { bigint: true }), la = lstatSync(dirname(cible), { bigint: true }); if (la.dev !== ouvert.dev || la.ino !== ouvert.ino) throw new Error('Sortie refusée : le dossier a été remplacé pendant l’encodage');
  const tenu = `/proc/self/fd/${fd}`, chemin = join(existsSync(tenu) ? tenu : dirname(cible), basename(cible));
  let f; try { f = openSync(chemin, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o644); } catch (e) { throw e.code === 'EEXIST' || e.code === 'ELOOP' ? new Error(`La sortie existe déjà : ${basename(cible)}`) : e; }
  try { writeFileSync(f, octets); } catch (e) { unlinkSync(chemin); throw e; } finally { closeSync(f); }
}

/** Vérifie la séquence, l'encode dans un dossier temporaire privé, vérifie le film, puis seulement le dépose. */
export async function assemble({ dossier, sortie, racine = process.cwd(), ffmpeg = 'ffmpeg', ...reglages }) {
  const p = plan(reglages), base = realpathSync(racine), cible = sortieSure(sortie, base), fd = openSync(dirname(cible), constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW); let prive;
  try {
    const { fautes } = verifieSequence(dossier, reglages); if (fautes.length) throw new Error(`Séquence refusée :\n${fautes.join('\n')}`);
    prive = mkdtempSync(join(tmpdir(), 'phe-film-')); const film = join(prive, 'film.mp4'); await encode(ffmpeg, argumentsFfmpeg(p, film), dossier); const octets = lisFichier(film), f = verifieMp4(octets, p); if (f.length) throw new Error(`Film refusé :\n${f.join('\n')}`); depose(octets, cible, base, fd);
  } finally { closeSync(fd); if (prive) rmSync(prive, { recursive: true, force: true }); }
  return { sortie: cible, images: p.images, duree: p.duree };
}

function demande(argv) {
  const { values: v, positionals: [action, source, ...reste] } = parseArgs({ args: argv, allowPositionals: true, options: { duree: { type: 'string' }, ips: { type: 'string', default: '30' }, boucles: { type: 'string', default: '1' }, format: { type: 'string', default: '1920x1080' }, sortie: { type: 'string' }, ffmpeg: { type: 'string' } } });
  if (!['verifier', 'assembler'].includes(action) || !source || reste.length || v.duree === undefined || (action === 'assembler') !== (v.sortie !== undefined) || (action === 'verifier' && v.ffmpeg !== undefined)) throw new Error('Demande incomplète ou inconnue.');
  if (!/^\d+x\d+$/.test(v.format)) throw new Error('Format refusé : largeur x hauteur attendues, par exemple 1920x1080.'); const [w, h] = v.format.split('x').map(Number), reglages = { w, h, ips: Number(v.ips), duree: Number(v.duree), boucles: Number(v.boucles) }; plan(reglages); return { action, source, reglages, sortie: v.sortie, ffmpeg: v.ffmpeg };
}
async function commande(argv) {
  let d; try { d = demande(argv); } catch (e) { console.error(`${e.message}\n\n${USAGE}`); return 2; }
  try {
    if (d.action === 'assembler') { const r = await assemble({ ...d.reglages, dossier: resolve(d.source), sortie: d.sortie, ffmpeg: d.ffmpeg }); console.log(`OK  ${r.sortie} : ${r.images} images, ${secondes(r.duree)}`); return 0; }
    const r = (extname(d.source) === '.mp4' ? verifieFilm : verifieSequence)(d.source, d.reglages); if (r.fautes.length) { console.error(`NON ${d.source}\n    ${r.fautes.join('\n    ')}`); return 1; } console.log(`OK  ${d.source} : ${r.images} images, ${secondes(r.duree)}`); return 0;
  } catch (e) { console.error(`NON ${e.message}`); return 1; }
}
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) process.exitCode = await commande(process.argv.slice(2));
