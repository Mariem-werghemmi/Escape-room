import { useEffect, useState } from 'react'
import { gameNow } from '../state/store'

/** Re-rendu périodique pour les jauges (horloge du jeu). */
export function useNow(active = true, hz = 20): number {
  const [now, setNow] = useState(gameNow)
  useEffect(() => {
    if (!active) return
    const id = window.setInterval(() => setNow(gameNow()), 1000 / hz)
    return () => window.clearInterval(id)
  }, [active, hz])
  return now
}

/**
 * Effet machine à écrire sur une suite de lignes.
 * Renvoie les lignes déjà affichées, la ligne en cours (partielle) et l'indice courant.
 */
export function useTypewriter(lines: readonly string[], opts: { charDelay: number; lineDelay?: number; auto?: boolean; enabled?: boolean; onChar?: (line: number, text: string) => void }) {
  const { charDelay, lineDelay = 0, auto = true, enabled = true, onChar } = opts
  const [line, setLine] = useState(0)
  const [chars, setChars] = useState(0)
  const current = lines[line] ?? ''
  const lineComplete = chars >= current.length
  const allDone = line >= lines.length - 1 && lineComplete

  useEffect(() => {
    if (!enabled || line >= lines.length) return
    if (!lineComplete) {
      const id = window.setTimeout(() => {
        setChars((c) => c + 1)
        onChar?.(line, current.slice(0, chars + 1))
      }, charDelay * 1000)
      return () => window.clearTimeout(id)
    }
    if (auto && line < lines.length - 1) {
      const id = window.setTimeout(() => {
        setLine((l) => l + 1)
        setChars(0)
      }, lineDelay * 1000)
      return () => window.clearTimeout(id)
    }
  }, [enabled, line, chars, lineComplete, auto, charDelay, lineDelay, lines.length, current, onChar])

  return {
    line,
    text: current.slice(0, chars),
    lineComplete,
    allDone,
    /** Termine la ligne courante, ou passe à la suivante */
    advance: () => {
      if (!lineComplete) setChars(current.length)
      else if (line < lines.length - 1) {
        setLine(line + 1)
        setChars(0)
      }
    },
    skipAll: () => {
      setLine(lines.length - 1)
      setChars(lines[lines.length - 1]?.length ?? 0)
    },
  }
}
