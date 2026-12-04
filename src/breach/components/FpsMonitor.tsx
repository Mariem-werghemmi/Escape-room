import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import { BREACH_CONFIG } from '../breach.config'
import { useBreach } from '../state/store'

/** Mesure le framerate pendant les premières secondes et bascule en LOW s'il reste bas. */
export function FpsMonitor() {
  const acc = useRef({ time: 0, frames: 0, done: false })
  useFrame((_, dt) => {
    const a = acc.current
    if (a.done) return
    // On ignore les toutes premières images (compilation des shaders)
    if (dt > 0.5) return
    a.time += dt
    a.frames++
    if (a.time >= BREACH_CONFIG.quality.autoDetectSeconds) {
      a.done = true
      const fps = a.frames / a.time
      if (fps < BREACH_CONFIG.quality.lowFpsThreshold && useBreach.getState().quality === 'HIGH') {
        // Bascule silencieuse : pas de message à l'écran
        useBreach.getState().setQuality('LOW')
      }
    }
  })
  return null
}
