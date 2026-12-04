/**
 * Palette 3D dérivée de la charte (mode sombre). Un seul endroit pour les couleurs des scènes.
 * Règles : pas de violet ; rouge = MNEMOS / alerte ; ambre = défis ; bleu « Technologies » = systèmes sains.
 */
export const C3D = {
  // Base
  night: '#0d0d0c',
  bg: '#141413',
  panel: '#1e1e1c',
  line: '#3a3a37',
  ink: '#f1f0ea',
  muted: '#b5b4ac',

  // Pierre du musée
  stone: '#e9e5dc',
  stoneWarm: '#d8d1c2',
  stoneDark: '#8f8a7f',
  marble: '#cfcac0',
  graphite: '#2a2a28',
  metal: '#3c3c39',

  // Lumières
  warm: '#ffd7a6', // lumière muséale chaude
  warmWhite: '#fff1dc',
  blue: '#2f5d8c', // Technologies
  blueLight: '#7fa9d4', // émissif bleu (écrans, systèmes sains)
  teal: '#1f7a6b', // Transport (restauré)

  // MNEMOS / alerte (chemin rouge)
  red: '#c81e1e',
  redLight: '#f26b6b',

  // Défis (ambre / cuivre)
  amber: '#f0a04b',
  amberDark: '#b45309',
  copper: '#b87333',

  // Domaines (segments de l'hologramme)
  domains: ['#2f5d8c', '#b84a5e', '#c47a12', '#1f7a6b'] as const,

  // Matières
  bone: '#d9cba8',
  terracotta: '#b5602b',
  leaf: '#3f6b46',
  leather: '#1c1b1a',
  skin: '#c99a7a',
  hair: '#2b211b',
} as const
