// Groupes musculaires : noms simples, zones du corps 3D, correspondance avec le catalogue.
export const GROUPES = {
  pectoraux: { nom: 'Pectoraux', zones: ['pec-bas', 'pec-haut'] },
  'epaules-avant': { nom: 'Avant des épaules', zones: ['delt-ant'] },
  'epaules-cote': { nom: 'Côté des épaules', zones: ['delt-lat'] },
  'epaules-arriere': { nom: 'Arrière des épaules', zones: ['delt-post'] },
  dorsaux: { nom: 'Grand dorsal', zones: ['dorsal', 'teres'] },
  'haut-dos': { nom: 'Coiffe arrière (sous-épineux)', zones: ['infra'] },
  trapezes: { nom: 'Trapèzes', zones: ['trapeze'] },
  lombaires: { nom: 'Lombaires', zones: ['lombaire'] },
  biceps: { nom: 'Biceps', zones: ['biceps-long', 'biceps-court', 'brachial'] },
  triceps: { nom: 'Triceps', zones: ['triceps-lat', 'triceps-long', 'triceps-med'] },
  'avant-bras': { nom: 'Avant-bras', zones: ['brachioradial', 'extenseurs', 'cubital-post', 'flechisseurs', 'cubital-ant'] },
  abdos: { nom: 'Abdominaux', zones: ['abdo1', 'abdo2', 'abdo3', 'abdo4'] },
  obliques: { nom: 'Obliques', zones: ['oblique'] },
  dentele: { nom: 'Dentelé antérieur', zones: ['dentele0', 'dentele1', 'dentele2', 'dentele3'] },
  fessiers: { nom: 'Fessiers', zones: ['fessier', 'fessier-moyen'] },
  quadriceps: { nom: 'Quadriceps', zones: ['droit-fem', 'vaste-lat', 'vaste-med'] },
  ischios: { nom: 'Ischio-jambiers', zones: ['biceps-fem', 'semi-tend'] },
  adducteurs: { nom: 'Adducteurs', zones: ['adducteurs'] },
  'flechisseurs-hanche': { nom: 'Fléchisseurs de hanche', zones: ['couturier', 'tfl'] },
  mollets: { nom: 'Mollets', zones: ['jumeau-ext', 'jumeau-int', 'soleaire-ext', 'soleaire-int'] },
  tibial: { nom: 'Tibial antérieur', zones: ['tibial', 'peroniers'] },
  cou: { nom: 'Cou', zones: ['sterno'] },
};
export const DU_CATALOGUE = {
  Quadriceps: ['quadriceps'], Fessiers: ['fessiers'], 'Épaules': ['epaules-avant', 'epaules-cote', 'epaules-arriere'], Dos: ['dorsaux', 'haut-dos'], Pectoraux: ['pectoraux'],
  'Sangle abdominale': ['abdos', 'obliques'], 'Ischio-jambiers': ['ischios'], 'Trapèzes': ['trapezes'], Triceps: ['triceps'], Biceps: ['biceps'], Mollets: ['mollets'],
  'Avant-bras': ['avant-bras'], Lombaires: ['lombaires'], Adducteurs: ['adducteurs'], 'Tibial antérieur': ['tibial'], Cou: ['cou'],
};
export const PRINCIPAL = 1, SECONDAIRE = 0.3;
export function activation(m) {
  const a = {};
  for (const g of m.secondaires || []) for (const z of GROUPES[g].zones) a[z] = SECONDAIRE;
  for (const g of m.principaux || []) for (const z of GROUPES[g].zones) a[z] = PRINCIPAL;
  return a;
}
