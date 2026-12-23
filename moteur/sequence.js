// Plan d'un export : réglages contrôlés, puis position de chaque image calculée depuis son seul numéro, jamais depuis l'horloge.
export const FORMATS = [[1920, 1080], [1080, 1920], [1080, 1080]], CADENCES = [30, 60];
export const nomImage = (i) => `image-${String(i).padStart(6, '0')}.png`;

/** duree : secondes d'une répétition. Lève une erreur lisible au premier réglage interdit. */
export function plan({ w, h, ips, duree, boucles = 1 }) {
  if (![w, h].every((v) => Number.isInteger(v) && v > 0)) throw new Error('Dimensions refusées : deux nombres entiers positifs attendus.');
  if (w % 2 || h % 2) throw new Error(`Dimensions ${w} × ${h} refusées : elles doivent être paires (H.264, yuv420p).`);
  if (!FORMATS.some(([a, b]) => a === w && b === h)) throw new Error(`Format ${w} × ${h} refusé : choisir ${FORMATS.map((f) => f.join(' × ')).join(', ')}.`);
  if (!CADENCES.includes(ips)) throw new Error('Cadence refusée : 30 ou 60 images par seconde.');
  if (!Number.isFinite(duree) || duree <= 0) throw new Error('Durée refusée : un nombre de secondes positif est attendu.');
  if (!Number.isInteger(boucles) || boucles < 1) throw new Error('Répétitions refusées : un nombre entier positif est attendu.');
  const parCycle = Math.round(duree * ips), images = parCycle * boucles; if (parCycle < 2) throw new Error('Durée trop courte : il faut au moins deux images par répétition.');
  return { w, h, ips, boucles, parCycle, images, duree: images / ips,
    /** Place de l'image i dans le cycle, 0 compris, 1 exclu : la dernière image enchaîne sur la première sans doublon. */
    instant: (i) => (i % parCycle) / parCycle,
    /** Début de l'image i, en microsecondes. */
    horodatage: (i) => Math.round((i * 1e6) / ips) };
}
