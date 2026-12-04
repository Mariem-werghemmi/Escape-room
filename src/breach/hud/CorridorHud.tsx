import { useEffect } from 'react'
import { BREACH_CONFIG } from '../breach.config'
import { activeRemaining, cooldownRemaining, isEndingSoon, sensorsActive, toolPhase, type ToolTimer } from '../logic/tools'
import { useBreach } from '../state/store'
import { actions } from './actions'
import { useNow } from './hooks'

const T = BREACH_CONFIG.tools
const C = BREACH_CONFIG.corridor

function ToolButton({ label, keyHint, timer, duration, cooldown, onClick }: { label: string; keyHint: string; timer: ToolTimer; duration: number; cooldown: number; onClick: () => void }) {
  const now = useNow(true, 15)
  const phase = toolPhase(timer, now)
  const act = activeRemaining(timer, now)
  const cd = cooldownRemaining(timer, now)
  const ratio = phase === 'active' ? act / duration : phase === 'cooldown' ? 1 - cd / cooldown : 1
  const ring = phase === 'active' ? '#8fd0bd' : phase === 'cooldown' ? '#7fa9d4' : '#f1f0ea'
  return (
    <button
      className={`tool tool-${phase}`}
      onClick={onClick}
      disabled={phase !== 'ready'}
      aria-label={`${label} (${keyHint}) — ${phase === 'ready' ? 'prêt' : phase === 'active' ? `actif, ${act.toFixed(1)} s` : `recharge ${Math.ceil(cd)} s`}`}
    >
      <span className="tool-ring" style={{ background: `conic-gradient(${ring} ${Math.round(ratio * 360)}deg, #3a3a37 0)` }}>
        <span className="tool-ring-inner">{phase === 'active' ? act.toFixed(1) : phase === 'cooldown' ? Math.ceil(cd) : keyHint}</span>
      </span>
      <span className="tool-label">{label}</span>
      <span className="tool-state">{phase === 'active' ? 'ACTIF' : phase === 'cooldown' ? `RECHARGE ${Math.ceil(cd)} s` : 'PRÊT'}</span>
    </button>
  )
}

/** Couloir : état des capteurs, détections, outils. Les contrôles sont rappelés dans la ligne d'état. */
export function CorridorHud() {
  const state = useBreach((s) => s.state)
  const detections = useBreach((s) => s.detections)
  const lastDetectionAt = useBreach((s) => s.lastDetectionAt)
  const scan = useBreach((s) => s.scan)
  const disable = useBreach((s) => s.disable)
  const safePath = useBreach((s) => s.safePath)
  const reducedMotion = useBreach((s) => s.reducedMotion)
  const now = useNow(true, 15)
  const on = sensorsActive(disable, now)
  const warn = isEndingSoon(disable, now, T.reactivationWarning)
  const detected = now - lastDetectionAt < C.freezeDuration + C.teleportDuration
  const complete = state === 'CORRIDOR_COMPLETE'

  useEffect(() => {
    if (state === 'CORRIDOR') useBreach.getState().setPrompt('Flèches / ZQSD / WASD pour avancer · E scan · F coupure · P chemin sûr')
  }, [state])

  return (
    <div className="corridor-hud">
      {detected && <div className={`flash-red ${reducedMotion ? 'is-soft' : ''}`} aria-hidden />}
      {detected && (
        <div className="center-msg alert" role="alert">
          SÉCURITÉ DÉTECTÉE
        </div>
      )}
      {complete && (
        <div className="center-msg ok" role="status">
          COULOIR DE SÉCURITÉ FRANCHI
        </div>
      )}
      {!complete && (
        <>
          <div className="chips">
            <span className={`chip ${on ? '' : 'is-off'} ${warn ? 'is-warn' : ''}`} role="status">
              <span className="dot" />
              CAPTEURS : {on ? 'ACTIFS' : warn ? 'RÉACTIVATION…' : 'COUPÉS'}
              {!on && (
                <span className="bar" aria-hidden>
                  <span style={{ width: `${(activeRemaining(disable, now) / T.disable.duration) * 100}%` }} />
                </span>
              )}
            </span>
            <span className="chip">
              DÉTECTIONS <b>{detections}</b>
            </span>
          </div>
          <button className="btn btn-ghost btn-sm restart" onClick={actions.restart}>
            Recommencer le couloir
          </button>
          <div className="tools">
            <ToolButton label={T.scan.label} keyHint="E" timer={scan} duration={T.scan.duration} cooldown={T.scan.cooldown} onClick={actions.scan} />
            <ToolButton label={T.disable.label} keyHint="F" timer={disable} duration={T.disable.duration} cooldown={T.disable.cooldown} onClick={actions.disable} />
            <button className={`tool tool-toggle ${safePath ? 'is-on' : ''}`} onClick={actions.toggleSafePath} aria-pressed={safePath}>
              <span className="tool-ring">
                <span className="tool-ring-inner">P</span>
              </span>
              <span className="tool-label">{T.safePath.label}</span>
              <span className="tool-state">{safePath ? 'AFFICHÉ' : 'MASQUÉ'}</span>
            </button>
          </div>
        </>
      )}
    </div>
  )
}
