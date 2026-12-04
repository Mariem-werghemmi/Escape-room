import { useRef, useState } from 'react'
import { input } from '../input/input'

/** Joystick virtuel pour écrans tactiles (et utilisable à la souris). */
export function Joystick() {
  const base = useRef<HTMLDivElement>(null)
  const [knob, setKnob] = useState({ x: 0, y: 0 })
  const active = useRef<number | null>(null)
  const R = 48

  const update = (clientX: number, clientY: number) => {
    const el = base.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    let dx = clientX - (rect.left + rect.width / 2)
    let dy = clientY - (rect.top + rect.height / 2)
    const len = Math.hypot(dx, dy)
    if (len > R) {
      dx = (dx / len) * R
      dy = (dy / len) * R
    }
    setKnob({ x: dx, y: dy })
    input.setJoystick(dx / R, -dy / R)
  }
  const end = () => {
    active.current = null
    setKnob({ x: 0, y: 0 })
    input.setJoystick(0, 0)
  }

  return (
    <div
      ref={base}
      className="joystick"
      role="application"
      aria-label="Virtual joystick: drag to move"
      onPointerDown={(e) => {
        active.current = e.pointerId
        try {
          e.currentTarget.setPointerCapture(e.pointerId)
        } catch {
          // pointeur synthétique ou déjà relâché : on continue sans capture
        }
        update(e.clientX, e.clientY)
      }}
      onPointerMove={(e) => active.current === e.pointerId && update(e.clientX, e.clientY)}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <div className="joystick-knob" style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }} />
    </div>
  )
}
