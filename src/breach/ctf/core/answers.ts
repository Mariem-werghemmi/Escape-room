import { sha256 } from './encoding'
import type { AnswerField, AnswerKind } from './types'

/** Normalisation tolérante : casse, espaces, préfixes usuels, zéros de tête. */
export function normalizeAnswer(kind: AnswerKind, raw: string): string {
  const s = raw.trim()
  switch (kind) {
    case 'token':
      return s.toUpperCase().replace(/\s+/g, '').replace(/^(ACCESS_KEY|KEY|FRAGMENT_?\d|FRAG\d)\s*[:=]/i, '')
    case 'host':
      return s.toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/\.$/, '')
    case 'ip':
      return s.replace(/\s+/g, '')
    case 'endpoint':
      return s.toLowerCase().replace(/\s+/g, '').replace(/^tcp:\/\//, '')
    case 'time': {
      const m = /(\d{1,2}):(\d{2}):(\d{2})/.exec(s)
      return m ? `${m[1].padStart(2, '0')}:${m[2]}:${m[3]}` : s
    }
    case 'hex': {
      const m = /^(?:0x)?([0-9a-f]+)$/i.exec(s.replace(/\s+/g, ''))
      return m ? parseInt(m[1], 16).toString(16) : s.toLowerCase()
    }
    case 'int':
      return String(parseInt(s.replace(/\D+/g, ''), 10))
  }
}

export const answerHash = (kind: AnswerKind, raw: string) => sha256(normalizeAnswer(kind, raw))

export function checkField(field: AnswerField, raw: string): boolean {
  return answerHash(field.kind, raw) === field.sha256
}
