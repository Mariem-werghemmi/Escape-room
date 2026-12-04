import { useEffect, useRef } from 'react'
import { STATIONS } from '../ctf/core/registry'
import { cinematic } from '../scenes/cinematic'
import { useBreach } from '../state/store'

export function KeyIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <circle cx="7.5" cy="12" r="3.5" />
      <path d="M11 12h10M17 12v3M20 12v2" />
    </svg>
  )
}

/** Fait voler une étiquette de clé d'un point de l'écran à un autre (GSAP-like, via Web Animations). */
function flyKey(text: string, from: DOMRect, to: DOMRect, delay = 0) {
  const el = document.createElement('div')
  el.className = 'key-flight'
  el.textContent = text
  document.body.appendChild(el)
  const anim = el.animate(
    [
      { left: `${from.left + from.width / 2}px`, top: `${from.top + from.height / 2}px`, transform: 'translate(-50%, -50%) scale(1.4)', opacity: 0 },
      { opacity: 1, offset: 0.15 },
      { left: `${to.left + to.width / 2}px`, top: `${to.top + to.height / 2}px`, transform: 'translate(-50%, -50%) scale(0.9)', opacity: 1 },
    ],
    { duration: 900, delay, easing: 'cubic-bezier(.6,0,.3,1)', fill: 'forwards' },
  )
  anim.onfinish = () => el.remove()
}

/** Salle de contrôle : inventaire des clés, bouton « Passer » de la cinématique, envols de clés. */
export function ControlHud() {
  const state = useBreach((s) => s.state)
  const inventory = useBreach((s) => s.control.inventory)
  const justSolved = useBreach((s) => s.control.justSolved)
  const slots = useRef<(HTMLDivElement | null)[]>([])

  // Poste résolu : la clé quitte l'écran et rejoint l'inventaire
  useEffect(() => {
    if (justSolved === null) return
    const id = window.setTimeout(() => {
      const screen = document.querySelector(`.station-overlay[data-station="${justSolved}"]`)?.getBoundingClientRect() ?? new DOMRect(innerWidth / 2, innerHeight / 2, 0, 0)
      const slot = slots.current[justSolved]?.getBoundingClientRect()
      if (slot) flyKey(inventory[justSolved] ?? '', screen, slot)
    }, 1200)
    return () => window.clearTimeout(id)
  }, [justSolved, inventory])

  // Finale : les quatre clés volent vers l'hologramme central
  useEffect(() => {
    if (state !== 'FINALE') return
    const id = window.setTimeout(() => {
      const target = new DOMRect(innerWidth / 2, innerHeight * 0.52, 0, 0)
      slots.current.forEach((s, i) => s && flyKey(inventory[i] ?? '', s.getBoundingClientRect(), target, i * 180))
    }, 1000)
    return () => window.clearTimeout(id)
  }, [state, inventory])

  return (
    <>
      <div className="inventory" aria-label="Inventaire des clés">
        {STATIONS.map((s, i) => (
          <div key={s.code} ref={(el) => void (slots.current[i] = el)} className={`slot ${inventory[i] ? 'is-full' : ''}`} title={`${s.code} — ${s.rewardLabel}`}>
            <KeyIcon />
            <span>{inventory[i] ?? s.rewardLabel}</span>
          </div>
        ))}
      </div>
      {state === 'CONTROL_INTRO' && (
        <button className="btn btn-ghost btn-sm skip" onClick={() => cinematic.skip?.()}>
          Passer la cinématique
        </button>
      )}
    </>
  )
}
