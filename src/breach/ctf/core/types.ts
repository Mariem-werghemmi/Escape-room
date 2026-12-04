import type { ComponentType } from 'react'

/** Façon dont une réponse est normalisée avant comparaison (tolérance de saisie). */
export type AnswerKind = 'token' | 'host' | 'ip' | 'endpoint' | 'time' | 'hex' | 'int'

export interface AnswerField {
  id: string
  label: string
  placeholder: string
  kind: AnswerKind
  /** SHA-256 de la réponse normalisée : la réponse n'apparaît pas en clair dans le code */
  sha256: string
}

/** Outil affiché dans l'écran du poste (Wireshark, terminal, IDE…). */
export type StationTool = ComponentType<{ active: boolean }>

export interface StationDef {
  index: number
  code: string
  title: string
  discipline: string
  /** La question de la mission, affichée en permanence en haut de l'écran */
  question: string
  fields: AnswerField[]
  /** Champ dont la valeur devient la clé de l'inventaire (et déverrouille le poste suivant) */
  rewardField: string
  rewardLabel: string
  /** Segment de l'hologramme central rallumé */
  segment: string
  hints: [string, string, string]
  mnemos: { open: string; wrong: string; done: string }
  load: () => Promise<{ default: StationTool }>
}
