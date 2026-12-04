import { useCallback, useEffect, useState } from 'react'
import { audio } from '../audio/audio'
import { BREACH_CONFIG } from '../breach.config'
import { useBreach } from '../state/store'
import { useTypewriter } from './hooks'

const CFG = BREACH_CONFIG.exterior

/** Scène 1 : lignes d'alerte (effet terminal / glitch), puis ENTER THE MUSEUM. */
export function AlertIntro() {
  const tick = useCallback(() => audio.ready && audio.typeTick(), [])
  const tw = useTypewriter(CFG.alertLines, { charDelay: CFG.charDelay, lineDelay: CFG.lineDelay, onChar: tick })
  const [showFinal, setShowFinal] = useState(false)
  const [skipped, setSkipped] = useState(false)

  useEffect(() => {
    if (!tw.allDone || showFinal) return
    const id = window.setTimeout(() => setShowFinal(true), (skipped ? 0 : CFG.finalPause) * 1000)
    return () => window.clearTimeout(id)
  }, [tw.allDone, showFinal, skipped])

  const finalTw = useTypewriter([CFG.finalLine], { charDelay: skipped ? 0.001 : CFG.charDelay * 2, enabled: showFinal })
  const ready = showFinal && finalTw.allDone

  const skip = () => {
    audio.unlock()
    setSkipped(true)
    tw.skipAll()
    setShowFinal(true)
    finalTw.skipAll()
  }

  const enter = () => {
    audio.unlock()
    audio.startAmbience()
    audio.uiClick()
    useBreach.getState().advance('EXTERIOR_ENTERING')
  }

  return (
    <div className="alert-intro">
      <div className="terminal" role="log" aria-live="polite">
        {CFG.alertLines.slice(0, tw.line).map((l, i) => (
          <p key={i} className={i === 0 ? 'terminal-head' : ''} data-text={l}>
            {l}
          </p>
        ))}
        <p className={tw.line === 0 ? 'terminal-head' : ''}>
          {tw.text}
          {!tw.allDone && <span className="caret">▌</span>}
        </p>
        {showFinal && (
          <p className="terminal-final">
            {finalTw.text}
          </p>
        )}
      </div>
      <div className="intro-actions">
        {ready ? (
          <button className="btn btn-amber" onClick={enter} autoFocus>
            Entrer dans le musée
          </button>
        ) : (
          <button className="btn btn-ghost" onClick={skip}>
            Passer
          </button>
        )}
      </div>
    </div>
  )
}
