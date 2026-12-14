// Réglages affichés par le studio. Ajouter une ligne ici suffit pour qu'un réglage apparaisse à l'écran.
// { c: chemin dans la fiche, n: nom, min, max, pas, u: unité, d: valeur par défaut, fixe: ne bouge pas pendant le geste, si: condition }
const cm = (c, n, min, max, o) => ({ c, n, min, max, pas: 0.005, u: 'm', ...o }), deg = (c, n, min, max, o) => ({ c, n, min, max, pas: 1, u: '°', ...o });
const choix = (c, n, options, o) => ({ c, n, options, ...o }), oui = (c, n, o) => ({ c, n, bascule: true, ...o });
const mode = (...m) => (f) => m.includes(f.mains.mode), pose = (f) => f.jambes.mode !== 'libre', libre = (f) => f.jambes.mode === 'libre', appui = (f) => pose(f) || f.jambes.ancre;
const genouPose = (f) => pose(f) && f.jambes.genou !== undefined; // pieds posés et genou imposé : le bassin se place tout seul en hauteur
const suitMain = (f) => ['dos', 'mains'].includes(f.charge?.sur);

export const GESTE = [
  { titre: 'Rythme', l: [
    { c: 'tempo.depart', n: 'Pause au départ', min: 0, max: 3, pas: 0.05, u: 's', fixe: true }, { c: 'tempo.aller', n: 'Aller', min: 0.4, max: 5, pas: 0.05, u: 's', fixe: true },
    { c: 'tempo.arrivee', n: 'Pause à l’arrivée', min: 0, max: 3, pas: 0.05, u: 's', fixe: true }, { c: 'tempo.retour', n: 'Retour', min: 0.4, max: 5, pas: 0.05, u: 's', fixe: true },
    choix('effort', 'On force pendant', [['aller', 'l’aller'], ['retour', 'le retour']]) ] },
  { titre: 'Bassin', l: [cm('bassin.y', 'Hauteur', 0, 1.8, { si: (f) => !genouPose(f) }), cm('bassin.z', 'Avant / arrière', -1, 1, { si: (f) => !f.equilibre }), deg('bassin.angle', 'Inclinaison', -100, 100), oui('equilibre', 'Garder l’équilibre tout seul'), oui('appuiDos', 'Le dos est soutenu')] },
  { titre: 'Dos et tête', l: [deg('dos.flexion', 'Dos (creux / rond)', -30, 45), deg('dos.tete', 'Tête', -50, 50), deg('dos.omoplates', 'Omoplates (serrées / ouvertes)', -20, 20)] },
  { titre: 'Bras', l: [
    choix('mains.mode', 'Les mains', [['prise', 'tiennent la charge'], ['angles', 'suivent les angles du bras'], ['paume', 'sont à plat au sol']]),
    cm('mains.largeur', 'Écart des mains', 0, 1, { d: 0.25, si: mode('prise', 'paume') }), cm('mains.y', 'Hauteur des mains', 0, 2.5, { si: (f) => f.mains.mode === 'paume' || (f.mains.mode === 'prise' && f.mains.y !== undefined) }), cm('mains.z', 'Mains avant / arrière', -1, 1.5, { si: (f) => f.mains.mode === 'paume' || (f.mains.mode === 'prise' && f.mains.z !== undefined) }),
    deg('mains.elevation', 'Élévation du bras', -60, 180, { si: mode('angles') }), deg('mains.plan', 'Direction (0 devant, 90 côté)', -60, 180, { d: 90, si: mode('angles') }), deg('mains.coude', 'Pli du coude', 0, 150, { d: 5, si: mode('angles') }), choix('mains.repere', 'Angles mesurés depuis', [['', 'le buste'], ['monde', 'la verticale']], { si: mode('angles') }),
    deg('mains.prise', 'Rotation de la prise', -180, 180, { si: mode('prise', 'angles') }), deg('mains.bascule', 'Poignée couchée (0) ou debout (90)', -90, 90, { si: mode('prise', 'angles') }), deg('mains.poignet', 'Poignet', -40, 40, { si: mode('prise') }), deg('mains.tourne', 'Mains tournées', -40, 60, { d: 8, si: mode('paume') }),
    { c: 'mains.coudes.x', n: 'Coudes vers l’extérieur', min: -1.5, max: 1.5, pas: 0.05, u: '', d: 1, si: mode('prise', 'paume') }, { c: 'mains.coudes.y', n: 'Coudes bas / haut', min: -1.5, max: 1.5, pas: 0.05, u: '', d: -0.5, si: mode('prise', 'paume') }, { c: 'mains.coudes.z', n: 'Coudes arrière / avant', min: -1.5, max: 1.5, pas: 0.05, u: '', si: mode('prise', 'paume') } ] },
  { titre: 'Jambes', l: [
    choix('jambes.mode', 'Les pieds', [['pose', 'sont posés'], ['libre', 'sont en l’air']]), cm('jambes.ecart', 'Écart des pieds', 0, 0.8, { si: pose }), oui('jambes.ancre', 'Corps porté par la pointe des pieds', { si: libre }), cm('jambes.avance', 'Pieds avant / arrière', -1.5, 1.5, { si: appui }), cm('jambes.hauteur', 'Hauteur de l’appui', 0, 1, { si: appui }),
    deg('jambes.pied', 'Semelle inclinée (0 sol, 90 mur)', 0, 170, { si: pose }), deg('jambes.ouverture', 'Pointes ouvertes', -20, 60, { d: 10, si: pose }), deg('jambes.genoux', 'Genoux ouverts', -30, 80, { d: 10, si: pose }), deg('jambes.talon', 'Talon levé', 0, 85, { si: pose }),
    deg('jambes.hanche', 'Hanche pliée', -30, 130, { si: libre }), deg('jambes.genou', 'Genou plié', 0, 150, { si: (f) => libre(f) || genouPose(f) }), deg('jambes.ecart', 'Cuisses écartées', -10, 60, { d: 4, si: libre }), deg('jambes.cheville', 'Cheville', -40, 60, { si: libre }), deg('jambes.orteils', 'Orteils pliés', 0, 95, { si: libre }) ] },
];
/** Côté droit réglé à part (un bras, alterné, fente). Ses réglages de bras et de jambes reprennent ceux de GESTE sous « droite. ». */
export const DROITE = { titre: 'Côté droit', l: [oui('droite.inverse', 'Fait le geste à contretemps (alterné)'), oui('droite.mainLibre', 'La main droite ne tient rien')] };
export const CHARGE = { titre: 'Charge', l: [
  { c: 'charge.kg', n: 'Poids total', min: 0, max: 250, pas: 2.5, u: 'kg', fixe: true },
  choix('charge.sur', 'La charge suit', [['libre', 'une trajectoire'], ['bras', 'les bras tendus'], ['dos', 'le haut du dos'], ['tronc', 'le buste'], ['bassin', 'le bassin'], ['arc', 'un arc de cercle'], ['mains', 'les mains'], ['fixe', 'rien, elle est fixe']]),
  choix('charge.cote', 'Posée', [['', 'derrière la nuque'], ['avant', 'devant, sur les épaules']], { si: (f) => f.charge?.sur === 'dos' }),
  choix('charge.resistance', 'La force vient', [['', 'du poids'], ['cable', 'd’un câble'], ['corps', 'du poids du corps'], ['tibia', 'd’un boudin qu’on pousse avec le tibia'], ['tibia-arriere', 'd’un boudin qu’on tire avec le mollet'], ['pieds', 'd’un plateau poussé avec les pieds'], ['bassin', 'd’un poids posé sur les hanches'], ['direction', 'd’une poignée de machine']]),
  cm('charge.y', 'Hauteur', -1, 2.5, { si: (f) => f.charge && !suitMain(f) && !(f.charge.sur === 'bras' && genouPose(f)) }), cm('charge.z', 'Avant / arrière', -1.5, 1.5, { si: (f) => f.charge && !suitMain(f) }), deg('charge.angle', 'Angle de l’arc', -90, 180, { si: (f) => f.charge?.sur === 'arc' }), deg('charge.pente', 'Pente du chariot', 0, 90, { d: 90, fixe: true, si: (f) => f.charge?.resistance === 'pieds' }), cm('charge.rayon', 'Rayon de l’arc', 0.1, 1, { d: 0.3, si: (f) => f.charge?.sur === 'arc' }) ] };
