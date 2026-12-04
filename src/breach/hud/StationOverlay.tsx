import { useEffect, useRef, useState } from 'react'
import { focusOverlay } from '../components/ControlRoomProps'
import { StationScreen } from '../ctf/core/StationScreen'
import { STATIONS } from '../ctf/core/registry'
import { useBreach } from '../state/store'

const exit = () => window.dispatchEvent(new Event('breach:exit-station'))

/**
 * Interface DOM des postes, superposée exactement au grand panneau 3D (rectangle projeté publié par la 3D).
 * Chaque écran reste monté après sa première ouverture : la progression est conservée.
 */
export function StationOverlay() {
  const state = useBreach((s) => s.state)
  const phase = useBreach((s) => s.control.phase)
  const station = useBreach((s) => s.control.station)
  const [opened, setOpened] = useState<number[]>([])
  const refs = useRef<(HTMLDivElement | null)[]>([])

  useEffect(() => {
    if (station !== null && !opened.includes(station)) setOpened((o) => [...o, station])
  }, [station, opened])

  // Positionnement à chaque image sur le panneau 3D
  useEffect(() => {
    let raf = 0
    const loop = () => {
      const r = focusOverlay.rect
      const show = (useBreach.getState().control.phase === 'focus' || useBreach.getState().control.phase === 'transition') && r !== null
      refs.current.forEach((el, i) => {
        if (!el) return
        const visible = show && i === useBreach.getState().control.station
        el.style.display = visible ? 'block' : 'none'
        if (visible && r) {
          el.style.left = `${r.x}px`
          el.style.top = `${r.y}px`
          el.style.width = `${r.w}px`
          el.style.height = `${r.h}px`
        }
      })
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])

  if (state !== 'CONTROL_ROOM' && state !== 'FINALE') return null
  return (
    <>
      {STATIONS.map((s, i) =>
        opened.includes(i) ? (
          <div key={s.code} className="station-overlay" data-station={i} ref={(el) => void (refs.current[i] = el)}>
            <StationScreen index={i} active={phase === 'focus' && station === i} onExit={exit} />
          </div>
        ) : null,
      )}
    </>
  )
}
