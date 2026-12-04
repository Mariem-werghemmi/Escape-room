import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { gameNow, useBreach } from '../state/store'

/**
 * Visiteurs de l'atrium : modèle léger réutilisable (≈ 10 maillages, matériaux partagés par couleur)
 * et comportements variés — marcher, observer une œuvre, discuter, consulter une borne.
 * Les positions et trajets évitent le chemin de l'avatar, l'axe caméra → MNEMOS et les objets exposés.
 */

type Behavior =
  | { kind: 'walk'; path: [number, number][]; speed: number }
  | { kind: 'look'; at: [number, number] }
  | { kind: 'talk'; at: [number, number]; speaker?: boolean }

interface VisitorDef {
  pos: [number, number]
  coat: string
  pants: string
  skin: string
  hair: string
  height: number
  behavior: Behavior
}

const SKINS = ['#e3b796', '#c99a7a', '#8d5a3b', '#5a3a28', '#f1c9a5']
const HAIRS = ['#2b211b', '#5b4636', '#d8c7a3', '#1b1b1a', '#8f8a7f']
const COATS = ['#2f5d8c', '#6b5a3e', '#b84a5e', '#1f7a6b', '#3c3c39', '#c47a12', '#55554f', '#8f3f4f']
const PANTS = ['#1b1b1a', '#2a2a28', '#3c3c39', '#2f3a4a']

/** Où se trouve MNEMOS (les visiteurs se tournent vers elle quand elle glitche). */
const HOLO: [number, number] = [-0.6, 2.6]

function defs(): VisitorDef[] {
  const v = (pos: [number, number], i: number, behavior: Behavior, height = 1): VisitorDef => ({
    pos,
    coat: COATS[i % COATS.length],
    pants: PANTS[(i * 3) % PANTS.length],
    skin: SKINS[(i * 7) % SKINS.length],
    hair: HAIRS[(i * 5) % HAIRS.length],
    height,
    behavior,
  })
  return [
    // Observateurs devant le squelette de T-rex
    v([-3.4, -1.4], 0, { kind: 'look', at: [0.5, -4.2] }, 1.02),
    v([4.1, -1.9], 1, { kind: 'look', at: [0.5, -4.2] }, 0.96),
    v([3.4, -1.1], 2, { kind: 'look', at: [0.5, -4.2] }, 0.72), // enfant
    // Statue ailée, carte du monde, globe, vitrine
    v([-6.2, 3.4], 3, { kind: 'look', at: [-8.2, 1.5] }, 0.98),
    v([-7.0, -3.0], 4, { kind: 'look', at: [-9.4, -5] }, 1.03),
    v([6.3, -1.4], 5, { kind: 'look', at: [8.2, -3.2] }),
    v([7.3, 2.6], 6, { kind: 'look', at: [8.6, 1.2] }, 0.95),
    // Borne interactive
    v([-2.2, 0.4], 7, { kind: 'look', at: [-2, -0.5] }, 0.99),
    // Petit groupe qui discute (gauche, devant)
    v([-4.6, 7.8], 8, { kind: 'talk', at: [-3.8, 8.6], speaker: true }),
    v([-3.0, 8.0], 9, { kind: 'talk', at: [-3.8, 8.6] }, 0.97),
    v([-3.9, 9.4], 10, { kind: 'talk', at: [-3.8, 8.6] }, 1.04),
    // Visiteurs qui circulent (trajets dans des zones libres)
    v([-7, -5.6], 11, { kind: 'walk', path: [[-7, -5.6], [-3.5, -8.4], [3.5, -8.4], [7.2, -5.9]], speed: 0.65 }),
    v([7.6, -6.5], 12, { kind: 'walk', path: [[7.6, -6.5], [4.0, -9.0], [-2.5, -9.3]], speed: 0.55 }, 0.98),
    v([-9.7, -0.4], 13, { kind: 'walk', path: [[-9.7, -0.4], [-9.8, 3.8], [-8.6, 5.6]], speed: 0.5 }, 1.01),
  ]
}

const matCache = new Map<string, THREE.MeshStandardMaterial>()
function mat(color: string, rough = 0.75) {
  const key = `${color}:${rough}`
  let m = matCache.get(key)
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: rough })
    matCache.set(key, m)
  }
  return m
}

/** Géométries partagées par tous les visiteurs. */
const G = {
  leg: new THREE.CapsuleGeometry(0.065, 0.72, 4, 8),
  body: new THREE.CapsuleGeometry(0.17, 0.42, 4, 10),
  arm: new THREE.CapsuleGeometry(0.05, 0.5, 4, 6),
  head: new THREE.SphereGeometry(0.11, 14, 10),
  hair: new THREE.SphereGeometry(0.115, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
}

function Visitor({ def, index }: { def: VisitorDef; index: number }) {
  const root = useRef<THREE.Group>(null)
  const head = useRef<THREE.Group>(null)
  const legL = useRef<THREE.Group>(null)
  const legR = useRef<THREE.Group>(null)
  const armL = useRef<THREE.Group>(null)
  const armR = useRef<THREE.Group>(null)
  const state = useRef({ x: def.pos[0], z: def.pos[1], seg: 0, dir: 1, pause: 0, phase: index * 1.7, yaw: 0 })

  useFrame((s, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1)
    const t = s.clock.elapsedTime + index * 3.1
    const st = state.current
    const b = def.behavior
    let moving = 0
    let faceTo: [number, number]

    if (b.kind === 'walk') {
      // Marche lente d'un point d'intérêt à l'autre, avec de courtes pauses
      const next = b.path[st.seg + st.dir] ?? b.path[st.seg - st.dir]
      if (st.pause > 0) {
        st.pause -= dt
        faceTo = [st.x + Math.sin(st.yaw), st.z + Math.cos(st.yaw)]
      } else {
        const dx = next[0] - st.x
        const dz = next[1] - st.z
        const d = Math.hypot(dx, dz)
        if (d < 0.05) {
          st.seg += st.dir
          if (st.seg <= 0 || st.seg >= b.path.length - 1) st.dir *= -1
          st.pause = 1.5 + ((index * 13) % 5) * 0.6
        } else {
          const step = Math.min(d, b.speed * dt)
          st.x += (dx / d) * step
          st.z += (dz / d) * step
          moving = 1
        }
        faceTo = [next[0], next[1]]
      }
    } else faceTo = b.at

    // Orientation douce vers la cible (déplacement, œuvre, interlocuteur)
    const targetYaw = Math.atan2(faceTo[0] - st.x, faceTo[1] - st.z)
    let diff = targetYaw - st.yaw
    while (diff > Math.PI) diff -= Math.PI * 2
    while (diff < -Math.PI) diff += Math.PI * 2
    st.yaw += diff * (1 - Math.exp(-dt * 3))
    st.phase += dt * 6.5 * moving

    if (root.current) {
      root.current.position.set(st.x, 0, st.z)
      root.current.rotation.y = st.yaw
      // Transfert de poids discret à l'arrêt
      root.current.position.y = moving ? Math.abs(Math.sin(st.phase)) * 0.025 : 0
      root.current.rotation.z = moving ? 0 : Math.sin(t * 0.4) * 0.015
    }
    const swing = Math.sin(st.phase) * 0.45 * moving
    if (legL.current) legL.current.rotation.x = swing
    if (legR.current) legR.current.rotation.x = -swing
    let armSwingL = -swing * 0.8
    let armSwingR = swing * 0.8
    if (b.kind === 'talk' && b.speaker) {
      // Celui qui parle gesticule
      armSwingR = -0.7 + Math.sin(t * 2.2) * 0.35
      armSwingL = -0.2 + Math.sin(t * 1.7 + 1) * 0.15
    }
    if (armL.current) armL.current.rotation.x = armSwingL
    if (armR.current) armR.current.rotation.x = armSwingR

    // Tête : regards occasionnels ; au glitch de MNEMOS, tous se tournent vers elle
    let headYaw = Math.sin(t * 0.35) * 0.35 * (moving ? 0.3 : 1)
    let headPitch = b.kind === 'look' ? -0.08 + Math.sin(t * 0.21) * 0.05 : 0
    const sinceGlitch = gameNow() - useBreach.getState().glitchUntil
    if (sinceGlitch > -0.3 && sinceGlitch < 1.8 && Math.hypot(st.x - HOLO[0], st.z - HOLO[1]) < 12) {
      const toHolo = Math.atan2(HOLO[0] - st.x, HOLO[1] - st.z) - st.yaw
      headYaw = Math.atan2(Math.sin(toHolo), Math.cos(toHolo))
      headYaw = Math.max(-1.2, Math.min(1.2, headYaw))
      headPitch = 0.05
    }
    if (head.current) {
      head.current.rotation.y += (headYaw - head.current.rotation.y) * (1 - Math.exp(-dt * 5))
      head.current.rotation.x = headPitch
    }
  })

  const coat = mat(def.coat, 0.8)
  const pants = mat(def.pants, 0.85)
  const skin = mat(def.skin, 0.6)
  const hair = mat(def.hair, 0.9)
  const leg = (side: number, ref: React.RefObject<THREE.Group | null>) => (
    <group ref={ref} position={[0.09 * side, 0.86, 0]}>
      <mesh geometry={G.leg} material={pants} position={[0, -0.43, 0]} castShadow />
    </group>
  )
  const arm = (side: number, ref: React.RefObject<THREE.Group | null>) => (
    <group ref={ref} position={[0.22 * side, 1.38, 0]}>
      <mesh geometry={G.arm} material={coat} position={[0, -0.27, 0]} castShadow />
    </group>
  )
  return (
    <group ref={root} scale={def.height}>
      {leg(-1, legL)}
      {leg(1, legR)}
      <mesh geometry={G.body} material={coat} position={[0, 1.13, 0]} scale={[1, 1, 0.7]} castShadow />
      {arm(-1, armL)}
      {arm(1, armR)}
      <group ref={head} position={[0, 1.62, 0]}>
        <mesh geometry={G.head} material={skin} castShadow />
        <mesh geometry={G.hair} material={hair} position={[0, 0.02, -0.01]} />
      </group>
    </group>
  )
}

export function Visitors() {
  const list = useMemo(defs, [])
  return (
    <group>
      {list.map((d, i) => (
        <Visitor key={i} def={d} index={i} />
      ))}
    </group>
  )
}
