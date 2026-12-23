// Export vidéo : encodage par le navigateur (WebCodecs) puis assemblage du fichier MP4, sans serveur ni outil externe.
import { duree } from './mouvement.js'; import { plan, nomImage } from './sequence.js';

const u8 = (...a) => new Uint8Array(a), u16 = (v) => u8((v >> 8) & 255, v & 255), u32 = (v) => u8((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255), txt = (s) => new TextEncoder().encode(s), zero = (n) => new Uint8Array(n);
const colle = (l) => { const o = new Uint8Array(l.reduce((t, x) => t + x.length, 0)); let p = 0; for (const x of l) { o.set(x, p); p += x.length; } return o; };
const boite = (nom, ...c) => { const d = colle(c); return colle([u32(d.length + 8), txt(nom), d]); }, pleine = (nom, v, f, ...c) => boite(nom, u32((v << 24) | f), ...c);
const MATRICE = colle([u32(0x10000), zero(12), u32(0x10000), zero(12), u32(0x40000000)]);

/** images : [{ data, cle }] ; toutes de même durée. */
export function mp4({ images, w, h, ips, codec, description }) {
  const pas = 1000, ech = ips * pas, n = images.length, D = n * pas, tailles = images.map((i) => i.data.length);
  const ftyp = boite('ftyp', txt('isom'), u32(512), txt('isomiso2mp41'));
  const visuel = colle([zero(6), u16(1), zero(16), u16(w), u16(h), u32(0x480000), u32(0x480000), zero(4), u16(1), zero(32), u16(24), u16(0xffff)]);
  const entree = codec.startsWith('avc1') ? boite('avc1', visuel, boite('avcC', description)) : boite('vp09', visuel, pleine('vpcC', 1, 0, u8(0, +codec.split('.')[2], (8 << 4) | (1 << 1), 1, 1, 1), u16(0)));
  const moov = (debut) => boite('moov', pleine('mvhd', 0, 0, zero(8), u32(ech), u32(D), u32(0x10000), u16(0x100), zero(10), MATRICE, zero(24), u32(2)),
    boite('trak', pleine('tkhd', 0, 3, zero(8), u32(1), zero(4), u32(D), zero(8), zero(8), MATRICE, u32(w << 16 >>> 0), u32(h << 16 >>> 0)),
      boite('mdia', pleine('mdhd', 0, 0, zero(8), u32(ech), u32(D), u16(0x55c4), u16(0)), pleine('hdlr', 0, 0, zero(4), txt('vide'), zero(12), txt('Video\0')),
        boite('minf', pleine('vmhd', 0, 1, zero(8)), boite('dinf', pleine('dref', 0, 0, u32(1), pleine('url ', 0, 1))),
          boite('stbl', pleine('stsd', 0, 0, u32(1), entree), pleine('stts', 0, 0, u32(1), u32(n), u32(pas)), pleine('stss', 0, 0, u32(images.filter((i) => i.cle).length), ...images.flatMap((im, i) => (im.cle ? [u32(i + 1)] : []))),
            pleine('stsc', 0, 0, u32(1), u32(1), u32(n), u32(1)), pleine('stsz', 0, 0, u32(0), u32(n), ...tailles.map(u32)), pleine('stco', 0, 0, u32(1), u32(debut)))))));
  const debut = ftyp.length + moov(0).length + 8, corps = colle(images.map((i) => i.data)); return colle([ftyp, moov(debut), u32(corps.length + 8), txt('mdat'), corps]);
}

/** Contrôle un fichier MP4 (le nôtre ou celui de ffmpeg) face au plan : liste des fautes, vide si tout va bien. Ne décode pas les images. */
export function verifieMp4(octets, p) {
  const v = new DataView(octets.buffer, octets.byteOffset, octets.length), nom = (i) => String.fromCharCode(...octets.subarray(i, i + 4));
  const boites = (debut, fin) => { const l = []; while (debut < fin) { if (fin - debut < 8) throw new Error('boîte tronquée'); let n = v.getUint32(debut), tete = 8; if (n === 1 && fin - debut >= 16) { n = Number(v.getBigUint64(debut + 8)); tete = 16; } if (n < tete || n > fin - debut) throw new Error('boîte tronquée'); l.push({ nom: nom(debut + 4), debut: debut + tete, fin: debut + n }); debut += n; } return l; };
  const cherche = (l, n) => { const x = l.find((b) => b.nom === n); if (!x) throw new Error(`boîte ${n} absente`); return x; }, dans = (b, n) => cherche(boites(b.debut, b.fin), n);
  const entier = (b, i) => { if (b.debut + i + 4 > b.fin) throw new Error(`boîte ${b.nom} tronquée`); return v.getUint32(b.debut + i); };
  try {
    const fautes = [], tout = boites(0, octets.length); cherche(tout, 'ftyp'); const pistes = boites(cherche(tout, 'moov').debut, cherche(tout, 'moov').fin).filter((b) => b.nom === 'trak'); if (pistes.length !== 1) throw new Error(`${pistes.length} pistes au lieu d’une`);
    const tkhd = dans(pistes[0], 'tkhd'), mdia = dans(pistes[0], 'mdia'), mdhd = dans(mdia, 'mdhd'), stbl = dans(dans(mdia, 'minf'), 'stbl'), stts = dans(stbl, 'stts'), stsz = dans(stbl, 'stsz');
    const fin = tkhd.fin - tkhd.debut, w = entier(tkhd, fin - 8) / 65536, h = entier(tkhd, fin - 4) / 65536; if (w !== p.w || h !== p.h) fautes.push(`Dimensions ${w} × ${h} au lieu de ${p.w} × ${p.h}`);
    const echelle = entier(mdhd, octets[mdhd.debut] === 1 ? 20 : 12), pas = new Set(); let images = 0, temps = 0;
    for (let k = 0, n = entier(stts, 4); k < n; k++) { const combien = entier(stts, 8 + k * 8), delta = entier(stts, 12 + k * 8); images += combien; temps += combien * delta; pas.add(delta); }
    if (images !== p.images) fautes.push(`${images} images au lieu de ${p.images}`); if (pas.size > 1) fautes.push('Pas irrégulier entre les images');
    if (!(Math.abs(temps / echelle - p.duree) < 0.5 / p.ips)) fautes.push(`Durée de ${temps / echelle} s au lieu de ${p.duree} s`);
    const taille = entier(stsz, 4), n = entier(stsz, 8); let poids = taille * n; if (n !== images) fautes.push(`${n} images rangées pour ${images} annoncées`);
    if (!taille) for (let k = 0; k < n; k++) { const x = entier(stsz, 12 + k * 4); if (!x) fautes.push(`Image ${k} vide`); poids += x; }
    if (poids > tout.filter((b) => b.nom === 'mdat').reduce((t, b) => t + b.fin - b.debut, 0)) fautes.push('Données d’images incomplètes'); return fautes;
  } catch (e) { return [`Fichier MP4 illisible : ${e.message}`]; }
}

const CODECS = ['avc1.64002a', 'avc1.4d002a', 'avc1.42002a', 'vp09.00.41.08'];
export async function encodeur(w, h, ips, debit) {
  if (typeof VideoEncoder === 'undefined') throw new Error('Ce navigateur ne sait pas créer de vidéo. Essaie avec Chrome ou Edge.');
  for (const codec of CODECS) { const c = { codec, width: w, height: h, framerate: ips, bitrate: debit, ...(codec.startsWith('avc1') ? { avc: { format: 'avc' } } : {}) }; try { if ((await VideoEncoder.isConfigSupported(c)).supported) return c; } catch { /* format inconnu du navigateur */ } }
  throw new Error('Aucun format vidéo disponible dans ce navigateur.');
}

/** Dessine les images du plan une par une, dans l'ordre, et rend la main à la page de temps en temps. */
async function* dessine(rendu, p, { camera, arret = () => false, avance = () => {} }) {
  rendu.taille(p.w, p.h, 1); rendu.ombres(2048); camera ? camera() : rendu.cadre();
  for (let i = 0; i < p.images; i++) { if (arret()) throw new Error('Export arrêté'); rendu.instant(p.instant(i)); rendu.dessine(2); yield i; avance((i + 1) / p.images); if (i % 3 === 0) await new Promise((r) => setTimeout(r)); }
}
const planDe = (rendu, { w = 1920, h = 1080, ips = 30, boucles = 1 }) => plan({ w, h, ips, boucles, duree: duree(rendu.f) });

/** Exporte la fiche affichée en images PNG numérotées : `ecrit(nom, blob)` range chaque image. Renvoie les réglages à donner au vérificateur. */
export async function exporteImages(rendu, { ecrit, ...o }) {
  const p = planDe(rendu, o);
  for await (const i of dessine(rendu, p, o)) { const blob = await new Promise((r) => rendu.renderer.domElement.toBlob(r, 'image/png')); if (!blob) throw new Error(`Image vide : ${nomImage(i)}`); await ecrit(nomImage(i), blob); }
  return { images: p.images, duree: p.parCycle / p.ips, ips: p.ips, boucles: p.boucles, format: `${p.w}x${p.h}` };
}

/** Exporte `boucles` répétitions de la fiche affichée. Renvoie { fichier, codec, images }. */
export async function exporte(rendu, { debit = 14e6, ...o } = {}) {
  const p = planDe(rendu, o), { w, h, ips } = p, conf = await encodeur(w, h, ips, debit), images = []; let description, erreur;
  const enc = new VideoEncoder({ output: (c, m) => { const d = new Uint8Array(c.byteLength); c.copyTo(d); images.push({ data: d, cle: c.type === 'key' }); if (m?.decoderConfig?.description) description = new Uint8Array(m.decoderConfig.description instanceof ArrayBuffer ? m.decoderConfig.description : m.decoderConfig.description.buffer.slice(m.decoderConfig.description.byteOffset, m.decoderConfig.description.byteOffset + m.decoderConfig.description.byteLength)); }, error: (e) => (erreur = e) });
  enc.configure(conf);
  try {
    for await (const i of dessine(rendu, p, o)) {
      if (erreur) throw erreur; const debut = p.horodatage(i), f = new VideoFrame(rendu.renderer.domElement, { timestamp: debut, duration: p.horodatage(i + 1) - debut }); enc.encode(f, { keyFrame: i % (ips * 2) === 0 }); f.close();
      while (enc.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 4));
    }
    await enc.flush(); if (erreur) throw erreur;
  } finally { if (enc.state !== 'closed') enc.close(); }
  const octets = mp4({ images, w, h, ips, codec: conf.codec, description }), fautes = verifieMp4(octets, p); if (fautes.length) throw new Error(`Vidéo refusée au contrôle : ${fautes.join(' ; ')}`);
  return { fichier: new Blob([octets], { type: 'video/mp4' }), codec: conf.codec, images: images.length };
}
