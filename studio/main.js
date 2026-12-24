// Studio : choisir un exercice, régler le geste, contrôler, exporter.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import octets from '../moteur/corps.bin.gz';
import { FICHES, LES_MACHINES, CSV } from 'donnees';
import { lire } from '../moteur/corps.js'; import { Rendu } from '../moteur/rendu.js'; import { exporte, exporteImages } from '../moteur/video.js'; import { controle } from '../moteur/biomeca.js';
import { duree, val } from '../moteur/mouvement.js'; import { MATERIEL, MACHINES } from '../moteur/materiel.js'; import { CARTE, GROUPES, ZONES, ACTIONS, nomMuscle, attendus, connu } from '../moteur/muscles.js';
import { metEnPosition, deplacable, POSABLES } from '../moteur/position.js'; import { GESTE, CHARGE, DROITE } from './reglages.js'; import { copie, litCatalogue, sansAccent, lit, ecrit, regle, anime, brouillon, manque, vueDroite } from './atelier.js';

const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)], H = (nom, props = {}, ...enfants) => { const e = document.createElement(nom); for (const [k, v] of Object.entries(props)) if (k.startsWith('on')) e[k] = v; else if (k.startsWith('aria-')) e.setAttribute(k, String(v)); else if (v !== undefined && v !== false) e.setAttribute(k, v === true ? '' : v); e.append(...enfants.filter((x) => x !== undefined && x !== null && x !== false)); return e; };
for (const m of LES_MACHINES) MACHINES[m.cle] = m;
const CATALOGUE = litCatalogue(CSV), IDS = new Set(CATALOGUE.map((e) => e.id)), PRETES = new Map(), parFiche = new Map(), cleDe = (ex) => parFiche.get(ex.id) || ex.cle;
const range = (l) => { for (const f of l) { PRETES.set(f.cle, f); if (f.catalogue) parFiche.set(f.catalogue, f.cle); } }; range(FICHES);
const direct = { la: false, vu: new Map(), attend: new Map() }; // relié à l'atelier local : voir « Mode direct »
const CLE = 'phe.studio.1'; let garde = {}; try { garde = JSON.parse(localStorage.getItem(CLE)) || {}; } catch { /* stockage indisponible */ }
const sauve = () => { if (direct.la) return; try { localStorage.setItem(CLE, JSON.stringify(garde)); } catch { mot('Enregistrement impossible ici : télécharge la fiche pour la garder.'); } };
let minuteur; const mot = (t) => { const m = $('#mot'); m.textContent = t; m.classList.add('la'); clearTimeout(minuteur); minuteur = setTimeout(() => m.classList.remove('la'), 3200); };

const rendu = new Rendu(await lire(octets), $('#toile')), orbite = new OrbitControls(rendu.cam, $('#toile')); Object.assign(orbite, { enablePan: true, minDistance: 1, maxDistance: 14, maxPolarAngle: 1.62, zoomSpeed: 0.8 });
const E = { f: null, x: 0, pose: 0, joue: true, vitesse: 1, onglet: 'geste', sale: true, passe: [], futur: [], bilan: null, libre: false, export: false, mDroite: false };

/* ---------- Fiche ouverte ---------- */
function ouvre(f, { neuf = true } = {}) {
  E.f = copie(f); if (neuf) { E.passe = []; E.futur = []; E.x = 0; E.libre = false; E.joue = !matchMedia('(prefers-reduced-motion:reduce)').matches; }
  applique({ cadre: neuf }); titre(); volet(); if (neuf) liste(); E.f && history.replaceState(null, '', '#' + E.f.cle);
}
function choisit(ex) { if (ex.f) { ouvre(garde[ex.cle] || ex.f); if (innerWidth <= 900) ecran('vue'); return; } const c = cleDe(ex); ouvre(garde[c] || PRETES.get(c) || brouillon(ex, [...PRETES.values()], CATALOGUE)); if (innerWidth <= 900) ecran('vue'); }
/** Recalcule la posture après un changement. */
function applique({ cadre = false } = {}) {
  try { rendu.charge(E.f); if (cadre || !E.libre) vue('fiche'); montre(); } catch (e) { console.error(e); mot('Ce réglage rend le geste impossible. Annule avec ↶.'); }
  frisePhases(); clearTimeout(applique.t); applique.t = setTimeout(verifie, 220);
}
function verifie() { if (E.export) return; try { E.bilan = controle(rendu.mouvement, rendu.materiel, E.f); } catch (e) { console.error(e); E.bilan = null; } montre(); verdict(); if (E.onglet === 'controles' || E.onglet === 'muscles') volet(); }
/** Change la fiche : garde l'ancienne version pour « Annuler », enregistre, redessine. */
let serie = 0; function change(fn, { groupe, redessine = false } = {}) {
  const avant = copie(E.f); fn(E.f); if (JSON.stringify(avant) === JSON.stringify(E.f)) return;
  if (!groupe || groupe !== change.g || performance.now() - serie > 900) { E.passe.push(avant); if (E.passe.length > 100) E.passe.shift(); } change.g = groupe; serie = performance.now(); E.futur = []; consigne(); applique(); if (redessine) volet(); titre();
}
function consigne() { const nouveau = !garde[E.f.cle]; garde[E.f.cle] = copie(E.f); clearTimeout(consigne.t); consigne.t = setTimeout(sauve, 250); if (direct.la) envoie(E.f); if (nouveau) liste(); }
function recule(de, vers) { if (!de.length) return; vers.push(copie(E.f)); E.f = de.pop(); change.g = null; consigne(); applique(); titre(); volet(); }
const exo = () => CATALOGUE.find((e) => e.id === E.f.catalogue);

function titre() {
  const f = E.f, ex = exo(), noms = (l) => l.map((g) => nomMuscle(g).toLowerCase()).join(', '), pret = PRETES.has(f.cle); $('#titre').textContent = f.nom; $('#sous').replaceChildren(...(f.muscles.principaux.length ? [H('span', { class: 'r' }, 'En rouge : '), noms(f.muscles.principaux)] : ['Aucun muscle choisi']));
  $('#annule').disabled = !E.passe.length; $('#refait').disabled = !E.futur.length; $('#efface').disabled = !garde[f.cle]; const b = $('#bandeau'); b.hidden = (pret && !(direct.la && garde[f.cle])) || f.etat !== 'brouillon';
  if (!b.hidden) b.replaceChildren(f.base ? `Brouillon : le geste vient de « ${f.base} » et reste à régler.` : 'Brouillon.', ex ? ` Muscles du catalogue : ${ex.muscles_principaux || 'non indiqués'}.` : '', H('button', { onclick: () => { if (!E.bilan?.ok) return mot('Corrige d’abord les erreurs de l’onglet Contrôles.'); if (direct.la) return termine(); change((g) => { g.etat = 'regle'; }); liste(); } }, 'Le geste est réglé'));
}

/* ---------- Image et temps ---------- */
const positionAuTemps = (p) => { const T = E.f.tempo, D = duree(E.f); return p === 0 ? 0 : p === 1 ? (T.depart + T.aller + T.arrivee / 2) / D : (T.depart + T.aller / 2) / D; };
function montre() { const k = rendu.instant(E.x); const p = k.p; E.pose = p < 0.25 ? 0 : p > 0.75 ? 1 : 0.5; $('#frise').value = E.x; $$('#poses button').forEach((b) => b.setAttribute('aria-pressed', !E.joue && Math.abs(+b.dataset.p - p) < 0.02)); $('#lecture').textContent = E.joue ? 'Pause' : 'Lire'; $('#vitesse').textContent = `× ${String(E.vitesse).replace('.', ',')}`; E.sale = true; }
function va(p) { E.joue = false; E.x = positionAuTemps(p); montre(); valeurs(); }
function frisePhases() { const T = E.f.tempo, D = duree(E.f); $('#phases').replaceChildren(...[['Pause', T.depart], ['Aller', T.aller], ['Pause', T.arrivee], ['Retour', T.retour]].map(([n, t]) => H('span', { style: `width:${(t / D) * 100}%` }, t / D > 0.12 ? `${n} ${t.toFixed(1).replace('.', ',')} s` : ''))); }
let niveau = 2, lent = 0, taille = ''; const dpr = () => Math.min(2, devicePixelRatio || 1);
function dimensionne(q) { const v = $('#vue'), w = Math.max(2, v.clientWidth), h = Math.max(2, v.clientHeight), r = q === 2 ? dpr() : q === 1 ? 1 : 0.75, s = [w, h, r].join(); if (s === taille) return; const ratio = taille.split(',').slice(0, 2).join() !== `${w},${h}`; taille = s; rendu.taille(w, h, r); if (ratio && !E.libre && E.f) { vue('fiche'); } }
let avant = performance.now(); function image(t) {
  requestAnimationFrame(image); const reel = (t - avant) / 1000, dt = Math.min(0.1, reel); avant = t; if (E.export || !E.f || !$('#vue').clientWidth) return;
  if (E.joue) { E.x = (E.x + (dt * E.vitesse) / duree(E.f)) % 1; rendu.instant(E.x); $('#frise').value = E.x; lent = lent * 0.9 + Math.min(reel, 1) * 0.1; if (lent > 0.045 && niveau > 0) { niveau--; lent = 0.02; } E.sale = true; }
  if (!E.sale) return; const q = E.joue ? niveau : bouge ? Math.min(niveau, 1) : 2; dimensionne(q); rendu.dessine(q); poignees(); E.sale = false;
}
let bouge = false, finBouge; const remue = () => { bouge = true; clearTimeout(finBouge); finBouge = setTimeout(() => { bouge = false; E.sale = true; }, 180); E.sale = true; };
orbite.addEventListener('start', () => { E.libre = true; }); orbite.addEventListener('change', remue); new ResizeObserver(() => { E.sale = true; }).observe($('#vue'));
function vue(v) { const c = v === 'fiche' ? E.f.camera : { azimut: +v, hauteur: 6 }; rendu.cam.aspect = $('#vue').clientWidth / Math.max(1, $('#vue').clientHeight) || 1; rendu.cam.updateProjectionMatrix(); const tel = innerWidth <= 900; orbite.target.copy(rendu.cadre(c, tel ? 1.26 : 1.12)); if (tel) { /* place pour les boutons de vue */ const d = rendu.cam.position.distanceTo(orbite.target) * 0.022; orbite.target.y -= d; rendu.cam.position.y -= d; } orbite.update(); E.libre = v !== 'fiche'; E.sale = true; }

/* ---------- Poignées à tirer dans la vue ---------- */
const CHARGE_LIBRE = ['libre', 'tronc', 'bassin', 'bras'], rayon = new THREE.Raycaster();
function poignees() { const e = rendu.mouvement.etat, w = $('#vue').clientWidth, h = $('#vue').clientHeight; for (const [id, p, la] of [['#pBassin', rendu.corps.pos('root'), E.f.charge?.sur !== 'bras'], ['#pCharge', e.charge, CHARGE_LIBRE.includes(E.f.charge?.sur)]]) { const b = $(id); b.hidden = E.joue || !la || E.export; if (b.hidden) continue; const q = p.clone().project(rendu.cam); b.style.transform = `translate(${((q.x + 1) / 2) * w}px,${((1 - q.y) / 2) * h}px)`; } }
for (const [id, bloc] of [['#pBassin', 'bassin'], ['#pCharge', 'charge']]) {
  const b = $(id); let plan, p0, v0, cote;
  const point = (ev) => { const r = $('#vue').getBoundingClientRect(); rayon.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, 1 - ((ev.clientY - r.top) / r.height) * 2), rendu.cam); return rayon.ray.intersectPlane(plan, new THREE.Vector3()); };
  const deplace = (dy, dz, base) => change((f) => { regle(f, bloc + '.y', E.pose, base[0] + dy); if (dz && !(bloc === 'bassin' && f.equilibre) && f.charge?.sur !== 'bras') regle(f, bloc + '.z', E.pose, base[1] + dz); }, { groupe: id });
  const base = () => [val(lit(E.f, bloc + '.y'), E.pose), val(lit(E.f, bloc + '.z'), E.pose)];
  b.onpointerdown = (ev) => { ev.preventDefault(); b.focus(); b.setPointerCapture(ev.pointerId); const o = bloc === 'bassin' ? rendu.corps.pos('root') : rendu.mouvement.etat.charge.clone(), d = rendu.cam.position.clone().sub(o).normalize(); cote = Math.abs(d.x) > 0.3; E.libre = true; plan = new THREE.Plane().setFromNormalAndCoplanarPoint(cote ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1), o); p0 = point(ev); v0 = base(); };
  b.onpointermove = (ev) => { if (!p0 || !b.hasPointerCapture(ev.pointerId)) return; const p = point(ev); if (!p) return; remue(); deplace(p.y - p0.y, cote ? p.z - p0.z : 0, v0); valeurs(); }; b.onpointerup = b.onpointercancel = () => { p0 = null; };
  b.onkeydown = (ev) => { const k = { ArrowUp: [0.005, 0], ArrowDown: [-0.005, 0], ArrowRight: [0, 0.005], ArrowLeft: [0, -0.005] }[ev.key]; if (!k) return; ev.preventDefault(); ev.stopPropagation(); E.libre = true; deplace(...k, base()); valeurs(); };
}

/* ---------- Réglages ---------- */
let lignes = []; // [rafraîchit] de chaque réglage affiché
const valeurs = () => lignes.forEach((l) => l());
/** Un réglage à l'écran. Avec la racine « droite. », il ne change que le côté droit et montre la valeur des deux côtés tant qu'il n'est pas réglé. */
function ligne(r, f = E.f, racine = '') {
  const c = racine + r.c, id = 'r-' + c.replaceAll('.', '-'), lu = (g) => lit(g, c) ?? (racine ? lit(g, r.c) : undefined), part = (g) => { if (racine && lit(g, c) === undefined && lit(g, r.c) !== undefined) ecrit(g, c, copie(lit(g, r.c))); };
  if (r.options) return H('div', { class: 'g' }, H('div', { class: 'h' }, H('label', { for: id }, r.n), (() => { const s = H('select', { id, onchange: () => change((g) => ecrit(g, c, s.value || undefined), { redessine: true }) }, ...r.options.map(([v, n]) => H('option', { value: v }, n))); s.value = lu(f) ?? r.options[0][0]; return s; })()));
  if (r.bascule) return H('div', { class: 'g' }, H('label', { class: 'coche' }, (() => { const i = H('input', { type: 'checkbox', onchange: () => change((g) => ecrit(g, c, i.checked || undefined), { redessine: true }) }); i.checked = !!lu(f); return i; })(), r.n));
  const met = (v) => { if (!Number.isFinite(v)) return; if (E.joue) va(E.pose); change((g) => { part(g); regle(g, c, E.pose, v); }, { groupe: c }); rafraichit(); }, curseur = H('input', { type: 'range', min: r.min, max: r.max, step: r.pas, 'aria-label': r.n, oninput: () => { remue(); met(+curseur.value); } }), nombre = H('input', { type: 'number', id, step: r.pas, onchange: () => met(+nombre.value) });
  const b = r.fixe ? null : H('button', { class: 'm', title: 'Le réglage change entre le départ et l’arrivée', onclick: () => { change((g) => { part(g); anime(g, c, !Array.isArray(lit(g, c)), E.pose, r.d || 0); }); rafraichit(); } });
  const rafraichit = () => { const x = lu(E.f), v = val(x, Array.isArray(x) ? E.pose : 0, r.d || 0); curseur.value = v; if (document.activeElement !== nombre || E.joue) nombre.value = +v.toFixed(r.pas < 0.01 ? 3 : 2); if (b) { b.setAttribute('aria-pressed', Array.isArray(x)); b.textContent = Array.isArray(x) ? 'Bouge' : 'Fixe'; } };
  rafraichit(); lignes.push(rafraichit); return H('div', { class: 'g' }, H('div', { class: 'h' }, H('label', { for: id }, r.n), nombre, H('span', { class: 'u' }, r.u), b), curseur);
}
const bloc = (s) => [H('h2', {}, s.titre), ...s.l.filter((r) => !r.si || r.si(E.f)).map((r) => ligne(r))];
/** Côté droit : à contretemps, main libre, et bras et jambe réglés à part (un bras, alterné, fente). */
const sansVide = (f) => { for (const k of ['mains', 'jambes', 'muscles']) if (f.droite?.[k] && !Object.keys(f.droite[k]).length) delete f.droite[k]; if (f.droite && !Object.keys(f.droite).length) delete f.droite; };
function blocDroite() {
  const v = vueDroite(E.f), propre = !!(E.f.droite?.mains || E.f.droite?.jambes), ouvert = propre || deplie.has('droite');
  return [H('h2', {}, DROITE.titre), H('p', { class: 'aide' }, 'Pour un exercice à un bras, alterné ou une fente. Sans réglage ici, le côté droit fait comme le gauche.'), ...DROITE.l.map((r) => ligne(r)),
    H('details', { class: 'fines', open: ouvert, ontoggle: (e) => { e.target.open ? deplie.add('droite') : deplie.delete('droite'); } }, H('summary', {}, 'Régler le bras et la jambe droite à part'),
      ...GESTE.filter((s) => ['Bras', 'Jambes'].includes(s.titre)).flatMap((s) => [H('h3', {}, `${s.titre}, côté droit`), ...s.l.filter((r) => !r.si || r.si(v)).map((r) => ligne(r, E.f, 'droite.'))]),
      propre && H('button', { class: 'pareil', onclick: () => change((f) => { delete f.droite.mains; delete f.droite.jambes; sansVide(f); }, { redessine: true }) }, 'Comme le côté gauche'))];
}
const deplie = new Set(), nb = (x) => Math.abs(x).toLocaleString('fr-FR');
const ONGLETS = {
  geste: () => [H('p', { class: 'aide' }, 'Choisis Départ, Milieu ou Arrivée sous la vue, puis règle. « Bouge » : la valeur change pendant le geste.'), H('h2', {}, 'Famille'), ...[['geste', 'Geste', CARTE.gestes], ['position', 'Position', CARTE.positions]].map(([c, n, o]) => ligne({ c, n, options: [['', 'À choisir'], ...Object.entries(o).map(([k, x]) => [k, x.nom])] })), ...(deplacable(E.f) ? [H('p', { class: 'aide' }, 'Déplacer le corps, les mains et la charge suivent :'), H('div', { class: 'place' }, ...POSABLES().map((k) => H('button', { onclick: () => change((f) => { const r = metEnPosition(f, k, rendu.mouvement); if (r) mot(`Impossible ici : ${r}.`); }, { redessine: true }) }, CARTE.positions[k].nom)))] : []), ...GESTE.flatMap(bloc), ...blocDroite()],
  materiel: () => {
    const s = H('select', { 'aria-label': 'Ajouter un matériel', onchange: () => { const [t, cle] = s.value.split(':'); if (t) change((f) => { (f.materiel ||= []).push(cle ? { type: t, cle } : { type: t }); if ((t === 'barre' || t === 'halteres') && !f.charge) f.charge = { sur: t === 'barre' ? 'libre' : 'mains', kg: 20, ...(t === 'barre' ? { y: 1, z: 0.3 } : {}) }; }, { redessine: true }); } }, H('option', { value: '' }, 'Ajouter un matériel'), H('optgroup', { label: 'Matériel réglable' }, ...Object.entries(MATERIEL).map(([t, m]) => H('option', { value: t }, m.nom))), H('optgroup', { label: 'Machines' }, ...Object.values(MACHINES).map((m) => H('option', { value: `machine:${m.cle}` }, m.nom))));
    return [...(E.f.charge ? bloc(CHARGE) : []), H('h2', {}, 'Matériel'), ...(E.f.materiel || []).map((m, i) => H('div', { class: 'piece' }, H('div', { class: 'h' }, H('b', {}, m.type === 'machine' ? m.nom || MACHINES[m.cle]?.nom || m.cle : MATERIEL[m.type]?.nom || m.type), H('button', { onclick: () => change((f) => { f.materiel.splice(i, 1); }, { redessine: true }) }, 'Retirer')), ...Object.entries(MATERIEL[m.type]?.champs || {}).map(([k, [n, d, min, max, pas]]) => ligne({ c: `materiel.${i}.${k}`, n, min, max, pas, d, u: pas === 1 ? '°' : 'm', fixe: true })))), H('div', { class: 'piece' }, s)];
  },
  muscles: () => {
    const propre = !!E.f.droite?.muscles, droite = propre && E.mDroite, cible = (f) => (droite ? f.droite.muscles : f.muscles), { principaux: P = [], secondaires: S = [] } = cible(E.f), dit = (l) => l.map((g) => nomMuscle(g).toLowerCase()).join(', ') || 'aucun', prend = (m) => change((f) => { if (droite) f.droite.muscles = copie(m); else f.muscles = copie(m); }, { redessine: true });
    const separe = H('input', { type: 'checkbox', onchange: () => { E.mDroite = separe.checked; change((f) => { if (separe.checked) (f.droite ||= {}).muscles = copie(f.muscles); else { delete f.droite.muscles; sansVide(f); } }, { redessine: true }); } }); separe.checked = propre;
    const cotes = [H('div', { class: 'g' }, H('label', { class: 'coche' }, separe, 'Le côté droit a ses propres muscles (un bras, une jambe)')), propre && H('div', { class: 'segments cotes', role: 'group', 'aria-label': 'Côté réglé' }, ...[[false, 'Côté gauche'], [true, 'Côté droit']].map(([d, t]) => H('button', { 'aria-pressed': droite === d, onclick: () => { E.mDroite = d; volet(); } }, t)))];
    const rang = (g, nom, fin) => { const n = P.includes(g) ? 2 : S.includes(g) ? 1 : 0; return H('div', { class: fin ? 'mus fin' : 'mus' }, H('span', {}, nom), H('div', { class: 'segments', role: 'group', 'aria-label': nom }, ...[[0, 'Non'], [1, 'Aide'], [2, 'Principal']].map(([v, t]) => H('button', { 'data-s': v, 'aria-pressed': n === v, onclick: () => change((f) => { const m = cible(f); for (const k of ['principaux', 'secondaires']) m[k] = (m[k] || []).filter((y) => y !== g); if (v) m[v === 2 ? 'principaux' : 'secondaires'].push(g); }, { redessine: true }) }, t)))); };
    const idees = [[`Muscles connus pour ce geste`, E.f.geste && attendus(E.f.geste)], ['Muscles calculés', !droite && E.bilan?.muscles]].filter(([, m]) => m && m.principaux.length); // le calcul proposé vaut pour le côté qui travaille le plus
    return [H('p', { class: 'aide' }, 'Rouge : muscle principal. Rose : muscle qui aide.'), ...cotes.filter(Boolean), ...idees.map(([n, m]) => H('div', { class: 'idee' }, H('div', {}, H('b', {}, n), H('small', {}, `${dit(m.principaux)}${m.secondaires.length ? `. Aident : ${dit(m.secondaires)}` : ''}`)), H('button', { onclick: () => prend(m) }, 'Utiliser'))),
      ...Object.entries(GROUPES).flatMap(([g, { nom, zones }]) => { const fines = zones.filter((z) => ZONES[z]), la = fines.filter((z) => P.includes(z) || S.includes(z)); return [rang(g, nom), fines.length > 1 && H('details', { class: 'fines', open: la.length > 0 || deplie.has(g), ontoggle: (e) => { e.target.open ? deplie.add(g) : deplie.delete(g); } }, H('summary', {}, 'Choisir une partie'), ...fines.map((z) => rang(z, ZONES[z], true)))].filter(Boolean); })];
  },
  controles: () => { const b = E.bilan; if (!b) return [H('p', { class: 'aide' }, 'Calcul en cours…')]; const rang = { erreur: 0, attention: 1, ok: 2 }, max = Math.max(1, ...b.efforts.map((x) => x.valeur));
    return [H('h2', {}, b.ok ? 'Le geste est possible' : 'À corriger'), H('ul', { class: 'ctl' }, ...[...b.controles].sort((x, y) => rang[x.niveau] - rang[y.niveau]).map((c) => H('li', { class: c.niveau }, c.titre, H('small', {}, c.detail)))), H('h2', {}, 'Mouvement vu par le moteur'), H('p', { class: 'vu' }, Object.entries(b.actions).map(([k, v]) => `${ACTIONS[k]} ${Math.round(v)}°`).join(', ') || 'Aucun mouvement net'), H('h2', {}, 'Travail par répétition'), H('dl', { class: 'travail' }, ...[['Charge', `${nb(E.f.charge?.kg || 0)} kg`], ['Pour la charge', `${nb(b.travail.charge)} J`], ['Pour le corps', `${nb(b.travail.corps)} J`], ['Puissance', `${nb(b.travail.puissance)} W`]].map(([n, v]) => H('div', {}, H('dt', {}, n), H('dd', {}, v)))), H('h2', {}, 'Effort estimé par muscle'), H('div', { class: 'eff' }, ...b.efforts.filter((x) => x.valeur > 0.03).flatMap((x) => [H('span', {}, GROUPES[x.groupe].nom), H('div', { class: x.maintien ? 'tient' : '', title: `${Math.round(x.valeur * 100)}` }, H('i', { style: `width:${Math.min(100, (x.valeur / max) * 100)}%` }))])), H('p', { class: 'aide' }, 'Rouge : le muscle bouge. Gris : il maintient. C’est un calcul simplifié, sans élan, pour comparer les muscles entre eux. Ce n’est pas une mesure.')]; },
};
function volet() { const c = $('#contenu'), y = c.scrollTop, meme = c.dataset.o === E.onglet; lignes = []; c.replaceChildren(...ONGLETS[E.onglet]()); c.dataset.o = E.onglet; c.scrollTop = meme ? y : 0; $$('.onglets button').forEach((b) => b.setAttribute('aria-selected', b.dataset.o === E.onglet)); }
function verdict() { const v = $('#verdict'), b = E.bilan; if (!b) { v.textContent = 'Geste impossible'; v.className = 'non'; return; } const e = b.controles.filter((c) => c.niveau === 'erreur').length, a = b.controles.filter((c) => c.niveau === 'attention').length; v.className = e ? 'non' : a ? 'att' : 'ok'; v.textContent = e ? `${e} erreur${e > 1 ? 's' : ''} à corriger` : a ? `Valide, ${a} point${a > 1 ? 's' : ''} à vérifier` : 'Geste valide'; }

/* ---------- Liste des exercices ---------- */
const F = { t: '', muscle: '', materiel: '', etat: 'tous' }, etatDe = (ex) => { const c = ex.f ? ex.cle : cleDe(ex); if (direct.la && garde[c]) return 'brouillons'; return PRETES.has(c) || garde[c]?.etat === 'regle' ? 'prets' : garde[c] ? 'brouillons' : 'faire'; };
const options = (k) => [...new Set(CATALOGUE.flatMap((e) => e[k].split(/,\s*/)))].filter(Boolean).sort((a, b) => a.localeCompare(b, 'fr'));
for (const [id, k, n] of [['#fMuscle', 'muscles_principaux', 'Tous les muscles'], ['#fMateriel', 'materiel', 'Tout le matériel']]) { const s = $(id); s.append(H('option', { value: '' }, n), ...options(k).map((o) => H('option', {}, o))); if (s.options[0]) s.options[0].value = ''; s.onchange = () => { F[id === '#fMuscle' ? 'muscle' : 'materiel'] = s.value; liste(); }; }
const persos = () => [...new Map([...PRETES.values(), ...Object.values(garde)].filter((f) => !IDS.has(f.catalogue)).map((f) => [f.cle, f])).values()].map((f) => ({ f, cle: f.cle, nom_fr: f.nom, nom_en: '', muscles_principaux: f.muscles.principaux.map(nomMuscle).join(', '), materiel: 'Création' }));
function liste() {
  const TOUS = [...CATALOGUE, ...persos()];
  const mots = sansAccent(F.t).split(/\s+/).filter(Boolean), compte = { tous: TOUS.length, prets: 0, brouillons: 0 }; for (const e of TOUS) { const s = etatDe(e); if (s in compte) compte[s]++; }
  $('#fEtat').replaceChildren(...[['tous', 'Tous'], ['prets', `Prêts ${compte.prets}`], ['brouillons', `Brouillons ${compte.brouillons}`]].map(([v, n]) => H('button', { 'aria-pressed': F.etat === v, onclick: () => { F.etat = v; liste(); } }, n)));
  const a = { prets: 0, brouillons: 1, faire: 2 }, l = TOUS.filter((e) => (!F.muscle || e.muscles_principaux.split(/,\s*/).includes(F.muscle)) && (!F.materiel || e.materiel.split(/,\s*/).includes(F.materiel)) && (F.etat === 'tous' || etatDe(e) === F.etat) && mots.every((m) => (e.rech ??= sansAccent(`${e.nom_fr} ${e.nom_en}`)).includes(m))).sort((x, y) => a[etatDe(x)] - a[etatDe(y)] || x.nom_fr.localeCompare(y.nom_fr, 'fr'));
  $('#exos').replaceChildren(...(l.length ? l.map((e) => { const s = etatDe(e); return H('li', {}, H('button', { 'aria-current': E.f?.cle === (e.f ? e.cle : cleDe(e)), onclick: () => choisit(e) }, s === 'prets' ? H('i', {}, 'Prêt') : s === 'brouillons' ? H('i', { class: 'b' }, 'Brouillon') : null, H('b', {}, e.nom_fr), H('small', {}, [e.materiel, e.muscles_principaux].filter(Boolean).join(' · ')))); }) : [H('li', { class: 'vide' }, 'Aucun exercice ne correspond. Enlève un filtre.')]));
}
$('#cherche').oninput = (e) => { F.t = e.target.value; liste(); };

/* ---------- Boutons ---------- */
$('#lecture').onclick = () => { E.joue = !E.joue; montre(); valeurs(); }; $('#vitesse').onclick = () => { E.vitesse = { 1: 0.5, 0.5: 0.25, 0.25: 1 }[E.vitesse]; montre(); }; $('#frise').oninput = (e) => { E.joue = false; E.x = Math.min(0.9999, +e.target.value); remue(); montre(); valeurs(); };
$$('#poses button').forEach((b) => (b.onclick = () => va(+b.dataset.p))); $$('#vues [data-v]').forEach((b) => (b.onclick = () => vue(b.dataset.v)));
$('#garde').onclick = () => { const s = new THREE.Spherical().setFromVector3(rendu.cam.position.clone().sub(orbite.target)), d = THREE.MathUtils.radToDeg; change((f) => { f.camera = { azimut: Math.round(d(s.theta)), hauteur: Math.round(90 - d(s.phi)) }; }); vue('fiche'); mot('La vidéo utilisera ce point de vue.'); };
$$('.onglets button').forEach((b) => (b.onclick = () => { E.onglet = b.dataset.o; volet(); })); $('#verdict').onclick = () => { E.onglet = 'controles'; volet(); if (innerWidth <= 900) ecran('volet'); };
function ecran(e) { document.body.dataset.volet = e; $$('#bas button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.e === e)); E.sale = true; } $$('#bas button').forEach((b) => (b.onclick = () => ecran(b.dataset.e))); ecran('vue');
$('#annule').onclick = () => recule(E.passe, E.futur); $('#refait').onclick = () => recule(E.futur, E.passe);
addEventListener('keydown', (e) => { if ($('#export').open) return; if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? recule(E.futur, E.passe) : recule(E.passe, E.futur); } else if (e.key === ' ' && !e.target.closest('button,input,select,summary')) { e.preventDefault(); $('#lecture').click(); } });
const telecharge = (blob, nom) => { const u = URL.createObjectURL(blob), a = H('a', { href: u, download: nom }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); }, ferme = () => $('.menu').removeAttribute('open');
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.menu')) ferme(); });
$('#enregistre').onclick = () => { ferme(); const f = copie(E.f); for (const m of f.materiel || []) if (m.type === 'machine' && !m.pieces) Object.assign(m, copie(MACHINES[m.cle])); /* la machine part avec la fiche */ telecharge(new Blob([JSON.stringify(f, null, 2) + '\n'], { type: 'application/json' }), E.f.cle + '.json'); }; $('#ouvre').onclick = () => { ferme(); $('#fichier').click(); };
$('#fichier').onchange = async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; let j; try { j = JSON.parse(await f.text()); } catch { return mot('Ce fichier n’est pas lisible.'); } const m = manque(j); if (m) return mot(m); j.muscles.principaux ||= []; j.muscles.secondaires ||= []; j.camera ||= { azimut: 45, hauteur: 10 }; ouvre(j); consigne(); titre(); liste(); };
$('#efface').onclick = () => { ferme(); const c = E.f.cle, av = copie(E.f); delete garde[c]; sauve(); if (direct.la) { clearTimeout(direct.attend.get(c)); direct.attend.delete(c); direct.vu.delete(c); poste('efface', { cle: c }).catch((x) => mot(x.message)); } const ex = exo(); ouvre(PRETES.get(c) || (ex ? brouillon(ex, [...PRETES.values()], CATALOGUE) : FICHES[0])); if (E.f.cle === c) { E.passe = [av]; titre(); mot('Changements effacés. ↶ pour les retrouver.'); } };

/* ---------- Export ---------- */
const dlg = $('#export'); let stop = false; const format = () => dlg.querySelector('[name=format]:checked').value.split('x').map(Number);
$('#exporte').onclick = () => { $('#avance').hidden = true; dlg.showModal(); }; const occupe = (o) => { E.export = o; for (const b of ['#xVideo', '#xImage']) $(b).disabled = o; $('#xFerme').textContent = o ? 'Arrêter' : 'Fermer'; if (!o) { taille = ''; rendu.f && montre(); if (!E.libre) vue('fiche'); else { rendu.cam.position.copy(camAvant.p); orbite.target.copy(camAvant.t); orbite.update(); } } };
let camAvant; const retient = () => { camAvant = { p: rendu.cam.position.clone(), t: orbite.target.clone() }; stop = false; }; dlg.oncancel = (e) => { if (E.export) { e.preventDefault(); stop = true; } }; $('#xFerme').onclick = (e) => { if (E.export) { e.preventDefault(); stop = true; } };
const reglages = () => { const [w, h] = format(); return { w, h, ips: +$('#xIps').value, boucles: +$('#xBoucles').value, arret: () => stop, camera: () => rendu.cadre(E.f.camera, 1.06), avance: (v) => { $('#avance progress').value = v; $('#xTexte').textContent = `${Math.round(v * 100)} %`; } }; }, video = (o = {}) => exporte(rendu, { ...reglages(), ...o });
/** Images PNG numérotées, rangées dans un dossier choisi avec showDirectoryPicker, pour outils/exporte-video.mjs. */
async function sequence(dossier, o = {}) { retient(); occupe(true); try { return await exporteImages(rendu, { ...reglages(), ecrit: async (nom, blob) => { const f = await (await dossier.getFileHandle(nom, { create: true })).createWritable(); await f.write(blob); await f.close(); }, ...o }); } finally { occupe(false); } }
$('#xVideo').onclick = async () => { retient(); occupe(true); $('#avance').hidden = false; $('#avance progress').value = 0; $('#xTexte').textContent = 'Préparation…'; try { const r = await video(); telecharge(r.fichier, `${E.f.cle}.mp4`); $('#xTexte').textContent = `Vidéo prête : ${r.images} images, ${(r.fichier.size / 1e6).toFixed(1).replace('.', ',')} Mo.`; } catch (e) { $('#xTexte').textContent = e.message; } finally { occupe(false); } };
const photo = (w, h, p) => { rendu.taille(w, h, 1); rendu.cadre(E.f.camera, 1.06); if (p !== undefined) rendu.pose(p, 0.9); rendu.dessine(2); return new Promise((r) => $('#toile').toBlob(r, 'image/png')); };
$('#xImage').onclick = async () => { retient(); occupe(true); try { telecharge(await photo(...format()), `${E.f.cle}.png`); } finally { occupe(false); } };

/* ---------- Mode direct : relié à l'atelier local (npm start), donc au LLM ---------- */
const trie = (o) => (Array.isArray(o) ? o.map(trie) : o && typeof o === 'object' ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, trie(o[k])])) : o), empreinte = (f) => JSON.stringify(trie({ ...f, etat: 0 }));
async function poste(quoi, o) { const r = await fetch(`/api/${quoi}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(o) }), j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.erreur || 'L’atelier ne répond pas.'); return j; }
/** Enregistre dans l'atelier, au calme : un seul envoi après une série de réglages. */
function envoie(f) { const g = copie(f); clearTimeout(direct.attend.get(g.cle)); direct.attend.set(g.cle, setTimeout(async () => { direct.vu.set(g.cle, empreinte(g)); try { await poste('fiche', g); } catch (e) { mot(`Non enregistré : ${e.message}`); } finally { direct.attend.delete(g.cle); } }, 300)); }
async function termine() { const cle = E.f.cle; try { clearTimeout(direct.attend.get(cle)); direct.attend.delete(cle); await poste('fiche', E.f); await poste('outil/valider', { cle }); await synchro(); ouvre(PRETES.get(cle), { neuf: false }); liste(); mot('Exercice terminé et rangé.'); } catch (e) { mot(e.message.split('\n')[0]); } }
async function synchro(debut) {
  const a = await (await fetch('/api/etat')).json(), machines = JSON.stringify(a.machines); range(a.exercices); for (const m of a.machines) MACHINES[m.cle] = m;
  const la = new Set(a.brouillons.map((f) => f.cle)); let neuf; for (const k of Object.keys(garde)) if (!la.has(k) && !direct.attend.has(k)) { delete garde[k]; direct.vu.delete(k); }
  for (const f of a.brouillons) { const e = empreinte(f); if (direct.attend.has(f.cle) || direct.vu.get(f.cle) === e) continue; direct.vu.set(f.cle, e); garde[f.cle] = f; neuf = f; }
  const refait = direct.machines && direct.machines !== machines; direct.machines = machines; if (refait) rendu.sig = ''; if (debut) return;
  if (neuf && E.f?.cle === neuf.cle) { E.passe.push(copie(E.f)); E.futur = []; ouvre(neuf, { neuf: false }); mot('Fiche mise à jour par l’atelier.'); } else if (neuf) { ouvre(neuf); mot(`Nouveau brouillon : ${neuf.nom}`); } else if (refait) { applique(); volet(); } liste();
}
if (['127.0.0.1', 'localhost'].includes(location.hostname)) try {
  const r = await fetch('/api/etat'); if (r.ok && /json/.test(r.headers.get('content-type'))) { garde = {}; direct.la = true; await synchro(true); let file = Promise.resolve(); const s = new EventSource('/api/suivi'); s.onmessage = () => { file = file.then(() => synchro()).catch(() => mot('L’atelier ne répond pas.')); }; $('#direct').hidden = false; }
} catch { direct.la = false; }

// Utilisé par la recette visuelle automatique
window.studio = { direct, E, rendu, FICHES, CATALOGUE, va, vue, ouvre, choisit, video, sequence, photo, retient, occupe };
const debut = decodeURIComponent(location.hash.slice(1)), ex0 = CATALOGUE.find((e) => cleDe(e) === debut); if (ex0) choisit(ex0); else ouvre(garde[debut] || PRETES.get(debut) || PRETES.get('squat-barre')); requestAnimationFrame(image);
