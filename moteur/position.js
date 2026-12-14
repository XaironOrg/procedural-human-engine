// Met un geste dans une autre position : le bas du corps vient de l'ontologie, les mains et la charge suivent les épaules.
import { CARTE } from './muscles.js';

const SOLS = ['banc', 'machine', 'supports-banc'];
/** Positions que l'on sait poser directement. */
export const POSABLES = () => Object.keys(CARTE.positions).filter((k) => CARTE.positions[k].pose);
/** Le geste peut-il changer de position sans être redessiné ? Seulement si le bassin et les jambes ne bougent pas, et si la jambe droite n'est pas réglée à part. */
export const deplacable = (f) => f.jambes?.mode === 'pose' && !f.droite?.jambes && ![f.bassin.y, f.bassin.angle, f.jambes.genou].some(Array.isArray) && !['dos', 'bassin'].includes(f.charge?.sur);

/** Change la fiche sur place. Renvoie une explication si ce n'est pas possible. `garde` : ne touche pas au matériel. */
export function metEnPosition(f, position, mouvement, garde) {
  const pose = CARTE.positions[position]?.pose; if (!pose) return `pas de pose prête pour « ${position} » (prêtes : ${POSABLES().join(', ')})`;
  if (!deplacable(f)) return 'les jambes ou le bassin travaillent dans ce geste';
  const ep = (p) => { const e = mouvement.pose(p).cotes['.L'].epaule; return [e.y, e.z]; }, trois = () => { mouvement.charge(f); return [0, 0.5, 1].map(ep); }, avant = trois(), K = f.charge;
  Object.assign(f, { position, bassin: { ...pose.bassin }, jambes: { ...pose.jambes } }); f.dos = { ...f.dos, flexion: pose.dos }; for (const k of ['equilibre', 'appuiDos']) if (pose[k]) f[k] = true; else delete f[k];
  const r = (x) => Math.round(x * 1e3) / 1e3, suivis = [[K, 'y', 0], [K, 'z', 1], [f.mains, 'y', 0], [f.mains, 'z', 1]].filter(([o, k, axe]) => o?.[k] !== undefined && (o === K ? K.sur !== 'mains' && !(axe && ['tronc', 'arc'].includes(K.sur)) : f.mains.mode === 'prise')).map(([o, k, axe]) => [o, k, axe, o[k]]);
  // Trois passes : avec l'équilibre, la charge déplacée fait à son tour bouger les épaules.
  for (let n = 0; n < 3 && suivis.length; n++) { const apres = trois(); for (const [o, k, axe, v] of suivis) { const d = avant.map((x, i) => apres[i][axe] - x[axe]); o[k] = Array.isArray(v) ? v.map((x, i) => r(x + d[v.length === 3 ? i : i * 2])) : r(v + d[0]); } }
  if (!garde) f.materiel = [...(f.materiel || []).filter((m) => !SOLS.includes(m.type)), ...(pose.materiel || []).map((m) => ({ ...m }))];
  return '';
}
