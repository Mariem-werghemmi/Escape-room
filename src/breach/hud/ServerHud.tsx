import { useEffect } from 'react'
import { audio } from '../audio/audio'
import { BREACH_CONFIG } from '../breach.config'
import { useBreach } from '../state/store'
import { useTypewriter } from './hooks'

const CFG = BREACH_CONFIG.serverRoom

/** Révélation de MNEMOS : ton froid, texte machine. */
function Reveal() {
  const tw = useTypewriter(CFG.revealLines, { charDelay: CFG.revealCharDelay, lineDelay: 0.5, onChar: () => audio.ready && audio.typeTick() })
  useEffect(() => {
    if (!tw.allDone) return
    const id = window.setTimeout(() => useBreach.getState().setRevealStage('done'), CFG.revealHold * 1000)
    return () => window.clearTimeout(id)
  }, [tw.allDone])
  return (
    <div className="reveal" role="alert">
      <span className="reveal-name">ALERTE SYSTÈME</span>
      {CFG.revealLines.slice(0, tw.line).map((l) => (
        <p key={l}>{l}</p>
      ))}
      <p>{tw.text}</p>
    </div>
  )
}

/** Transition : isolation réussie — l'enquête continue. */
function IsolationTransition() {
  return (
    <div className="transition-msg" role="status" aria-live="polite">
      <div className="center-msg ok">
        SERVER ISOLATION COMPLETED
        <small>ACCESS TO MUSEUM NETWORK RESTORED</small>
      </div>
    </div>
  )
}

export function ServerHud() {
  const state = useBreach((s) => s.state)
  const revealStage = useBreach((s) => s.revealStage)
  if (state === 'SERVER_ROOM_INTRO') return revealStage === 'typing' ? <Reveal /> : null
  if (state === 'SERVER_ISOLATED') return <IsolationTransition />
  return null
}
