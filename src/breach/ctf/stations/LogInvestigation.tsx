import { useMemo } from 'react'
import { createLogShell } from '../datasets/logs'
import { TerminalView } from '../terminal/TerminalView'

const BANNER = 'Connexion à archive-srv — copie figée des journaux (12/03/2046 06:00).\nTapez « help » pour les commandes, « man <cmd> » pour l’aide. Commencez par : cat ~/LISEZMOI.txt\n\n'

/** Poste 2 — The Digital Crime Scene : investigation de journaux dans un terminal. */
export default function LogInvestigation({ active }: { active: boolean }) {
  const shell = useMemo(() => createLogShell(), [])
  return <TerminalView shell={shell} banner={BANNER} active={active} />
}
