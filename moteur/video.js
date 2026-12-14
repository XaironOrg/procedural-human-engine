// Export vidéo : encodage par le navigateur (WebCodecs) puis assemblage du fichier MP4, sans serveur ni outil externe.
import { duree } from './mouvement.js';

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

const CODECS = ['avc1.64002a', 'avc1.4d002a', 'avc1.42002a', 'vp09.00.41.08'];
export async function encodeur(w, h, ips, debit) {
  if (typeof VideoEncoder === 'undefined') throw new Error('Ce navigateur ne sait pas créer de vidéo. Essaie avec Chrome ou Edge.');
  for (const codec of CODECS) { const c = { codec, width: w, height: h, framerate: ips, bitrate: debit, ...(codec.startsWith('avc1') ? { avc: { format: 'avc' } } : {}) }; try { if ((await VideoEncoder.isConfigSupported(c)).supported) return c; } catch { /* format inconnu du navigateur */ } }
  throw new Error('Aucun format vidéo disponible dans ce navigateur.');
}

/** Exporte `boucles` répétitions de la fiche affichée. Renvoie { fichier, codec, images }. */
export async function exporte(rendu, { w = 1920, h = 1080, ips = 30, boucles = 1, debit = 14e6, avance = () => {}, arret = () => false, camera } = {}) {
  const conf = await encodeur(w, h, ips, debit), images = []; let description, erreur;
  const enc = new VideoEncoder({ output: (c, m) => { const d = new Uint8Array(c.byteLength); c.copyTo(d); images.push({ data: d, cle: c.type === 'key' }); if (m?.decoderConfig?.description) description = new Uint8Array(m.decoderConfig.description instanceof ArrayBuffer ? m.decoderConfig.description : m.decoderConfig.description.buffer.slice(m.decoderConfig.description.byteOffset, m.decoderConfig.description.byteOffset + m.decoderConfig.description.byteLength)); }, error: (e) => (erreur = e) });
  enc.configure(conf); const n = Math.max(2, Math.round(duree(rendu.f) * ips)), total = n * boucles; rendu.taille(w, h, 1); rendu.ombres(2048); camera ? camera() : rendu.cadre();
  try {
    for (let i = 0; i < total; i++) {
      if (arret()) throw new Error('Export arrêté'); if (erreur) throw erreur;
      rendu.instant((i % n) / n); rendu.dessine(2); const f = new VideoFrame(rendu.renderer.domElement, { timestamp: Math.round((i * 1e6) / ips), duration: Math.round(1e6 / ips) }); enc.encode(f, { keyFrame: i % (ips * 2) === 0 }); f.close();
      while (enc.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 4)); avance((i + 1) / total); if (i % 3 === 0) await new Promise((r) => setTimeout(r));
    }
    await enc.flush(); if (erreur) throw erreur;
  } finally { if (enc.state !== 'closed') enc.close(); }
  return { fichier: new Blob([mp4({ images, w, h, ips, codec: conf.codec, description })], { type: 'video/mp4' }), codec: conf.codec, images: images.length };
}
