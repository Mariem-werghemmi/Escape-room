import { useEffect, useState } from 'react'
import { audio } from '../audio/audio'
import { useBreach } from '../state/store'

/** Points du visage (en % du cadre), alignés sur le gros plan de l'avatar. */
const POINTS: [number, number][] = [
  [36, 44], [64, 44], [30, 40], [70, 40], [50, 52], [44, 60], [56, 60], [50, 72], [40, 70], [60, 70],
  [26, 54], [74, 54], [33, 80], [67, 80], [50, 88], [50, 30], [38, 26], [62, 26],
]
const LINKS: [number, number][] = [[0, 1], [0, 4], [1, 4], [4, 5], [4, 6], [5, 7], [6, 7], [8, 7], [9, 7], [2, 10], [3, 11], [10, 12], [11, 13], [12, 14], [13, 14], [15, 16], [15, 17], [16, 2], [17, 3]]

const T_INIT = 900
const T_SCAN = 2600
const T_DONE = 3900

/**
 * Reconnaissance faciale SIMULÉE (narrative) : aucune webcam, aucune donnée biométrique.
 * Le cadre se superpose au gros plan 3D du visage de l'avatar.
 */
export function FaceScan() {
  const verified = useBreach((s) => s.entryVerified)
  const [t, setT] = useState(0)

  useEffect(() => {
    if (verified) return
    const start = performance.now()
    audio.scan()
    let ok = false
    const id = window.setInterval(() => {
      const e = performance.now() - start
      setT(e)
      if (e > T_SCAN && !ok) {
        ok = true
        audio.panelOk()
      }
      if (e > T_DONE) {
        window.clearInterval(id)
        useBreach.getState().setEntryVerified()
      }
    }, 50)
    return () => window.clearInterval(id)
  }, [verified])

  if (verified) return null
  const phase = t < T_INIT ? 'init' : t < T_SCAN ? 'scan' : 'done'
  const progress = Math.min(1, Math.max(0, (t - T_INIT) / (T_SCAN - T_INIT)))
  const shown = phase === 'init' ? 0 : Math.ceil(progress * POINTS.length)

  return (
    <div className={`face-scan is-${phase}`} role="status" aria-live="polite">
      <div className="fs-head">
        <span className="fs-title">IDENTITY VERIFICATION</span>
        <span className="fs-sub">{phase === 'init' ? 'FACIAL RECOGNITION SYSTEM INITIALIZING…' : phase === 'scan' ? `SCANNING… ${Math.round(progress * 100)} %` : 'FACE RECOGNIZED'}</span>
      </div>
      <div className="fs-frame">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          {/* Coins du cadre holographique */}
          {[
            'M2 16 V2 H16', 'M84 2 H98 V16', 'M98 84 V98 H84', 'M16 98 H2 V84',
          ].map((d) => (
            <path key={d} d={d} className="fs-corner" />
          ))}
          <ellipse cx="50" cy="56" rx="27" ry="36" className="fs-oval" />
          {LINKS.filter(([a, b]) => a < shown && b < shown).map(([a, b]) => (
            <line key={`${a}-${b}`} x1={POINTS[a][0]} y1={POINTS[a][1]} x2={POINTS[b][0]} y2={POINTS[b][1]} className="fs-link" />
          ))}
          {POINTS.slice(0, shown).map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="1.1" className="fs-point" />
          ))}
          {phase === 'scan' && <line x1="6" x2="94" y1={8 + progress * 84} y2={8 + progress * 84} className="fs-line" />}
        </svg>
      </div>
      <div className="fs-bar">
        <span style={{ width: `${(phase === 'done' ? 1 : progress) * 100}%` }} />
      </div>
      {phase === 'done' && (
        <div className="fs-result">
          <b>FACE RECOGNIZED</b>
          <span>IDENTITY VERIFIED</span>
          <span>ACCESS AUTHORIZED</span>
        </div>
      )}
    </div>
  )
}
