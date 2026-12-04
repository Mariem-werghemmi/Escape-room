import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useBreach } from '../state/store'

interface ParticlesProps {
  count?: number
  area?: [number, number, number]
  center?: [number, number, number]
  color?: string
  size?: number
  speed?: number
}

/** Particules lentes (poussière lumineuse / données). Nombre réduit en qualité LOW. */
export function Particles({ count = 300, area = [20, 8, 20], center = [0, 4, 0], color = '#ffd7a6', size = 0.05, speed = 0.15 }: ParticlesProps) {
  const quality = useBreach((s) => s.quality)
  const n = quality === 'LOW' ? Math.floor(count / 4) : count
  const ref = useRef<THREE.Points>(null)
  const { positions, seeds } = useMemo(() => {
    const positions = new Float32Array(n * 3)
    const seeds = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      positions[i * 3] = (Math.random() - 0.5) * area[0]
      positions[i * 3 + 1] = (Math.random() - 0.5) * area[1]
      positions[i * 3 + 2] = (Math.random() - 0.5) * area[2]
      seeds[i] = Math.random() * 10
    }
    return { positions, seeds }
  }, [n, area])

  useFrame((state, dt) => {
    const pts = ref.current
    if (!pts) return
    const arr = pts.geometry.attributes.position.array as Float32Array
    const t = state.clock.elapsedTime
    for (let i = 0; i < n; i++) {
      arr[i * 3 + 1] += dt * speed * (0.4 + (seeds[i] % 1))
      arr[i * 3] += Math.sin(t * 0.3 + seeds[i]) * dt * 0.05
      if (arr[i * 3 + 1] > area[1] / 2) arr[i * 3 + 1] = -area[1] / 2
    }
    pts.geometry.attributes.position.needsUpdate = true
  })

  return (
    <points ref={ref} position={center}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial color={color} size={size} transparent opacity={0.7} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} sizeAttenuation />
    </points>
  )
}
