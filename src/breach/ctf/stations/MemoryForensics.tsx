import { useMemo } from 'react'
import { createMemoryShell } from '../datasets/memory'
import { TerminalView } from '../terminal/TerminalView'

const BANNER = 'Station forensique — dossier ARCHIVE-WS01. Volatility 3 disponible : « vol ».\nTapez « help » ou « man vol ». Commencez par : cat chaine_de_preuve.txt\n\n'

/** Poste 4 — The Lost Memory : analyse d'un vidage mémoire (Volatility 3, strings). */
export default function MemoryForensics({ active }: { active: boolean }) {
  const shell = useMemo(() => createMemoryShell(), [])
  return <TerminalView shell={shell} banner={BANNER} active={active} />
}
