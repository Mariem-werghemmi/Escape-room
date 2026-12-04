import { useFrame } from '@react-three/fiber'
import { useRef, type MutableRefObject } from 'react'
import * as THREE from 'three'
import { C3D } from '../theme'

interface DoorProps {
  width?: number
  height?: number
  /** Ouverture 0..1, lue à chaque image */
  openRef: MutableRefObject<number>
  /** Intensité de l'illumination du cadre 0..1 */
  glowRef?: MutableRefObject<number>
  color?: string
  lightColor?: string
}

/** Porte coulissante à deux panneaux, cadre lumineux, lumière qui s'échappe à l'ouverture. */
export function Door({ width = 3, height = 4, openRef, glowRef, color = C3D.blueLight, lightColor = C3D.warmWhite }: DoorProps) {
  const left = useRef<THREE.Mesh>(null)
  const right = useRef<THREE.Mesh>(null)
  const frameMat = useRef<THREE.MeshStandardMaterial>(null)
  const spill = useRef<THREE.MeshBasicMaterial>(null)
  const light = useRef<THREE.PointLight>(null)
  const pw = width / 2

  useFrame((state) => {
    const o = THREE.MathUtils.smoothstep(openRef.current, 0, 1)
    if (left.current) left.current.position.x = -pw / 2 - o * pw * 0.98
    if (right.current) right.current.position.x = pw / 2 + o * pw * 0.98
    const g = glowRef ? glowRef.current : 1
    if (frameMat.current) frameMat.current.emissiveIntensity = 0.4 + g * 3.5 + Math.sin(state.clock.elapsedTime * 3) * 0.2 * g
    if (spill.current) spill.current.opacity = o * 0.95
    if (light.current) light.current.intensity = o * 30
  })

  return (
    <group>
      {/* Lumière derrière la porte */}
      <mesh position={[0, height / 2, -0.25]}>
        <planeGeometry args={[width, height]} />
        <meshBasicMaterial ref={spill} color={lightColor} transparent opacity={0} toneMapped={false} />
      </mesh>
      <pointLight ref={light} position={[0, height / 2, 1.2]} color={lightColor} intensity={0} distance={12} decay={2} />
      {/* Panneaux */}
      {[left, right].map((r, i) => (
        <mesh key={i} ref={r} position={[(i ? 1 : -1) * (pw / 2), height / 2, 0]} castShadow>
          <boxGeometry args={[pw, height, 0.12]} />
          <meshStandardMaterial color="#2a2a28" metalness={0.85} roughness={0.3} />
        </mesh>
      ))}
      {/* Cadre */}
      {[
        [0, height + 0.1, width + 0.4, 0.2],
        [-(width / 2 + 0.1), height / 2, 0.2, height + 0.2],
        [width / 2 + 0.1, height / 2, 0.2, height + 0.2],
      ].map(([x, y, w, h], i) => (
        <mesh key={i} position={[x, y, 0.05]}>
          <boxGeometry args={[w, h, 0.3]} />
          <meshStandardMaterial ref={i === 0 ? frameMat : undefined} color="#1b1b1a" emissive={color} emissiveIntensity={1} metalness={0.6} roughness={0.3} toneMapped={false} />
        </mesh>
      ))}
    </group>
  )
}
