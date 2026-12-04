import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { audio } from '../audio/audio'
import { BREACH_CONFIG } from '../breach.config'
import { Avatar, makePose } from '../components/Avatar'
import { useTextTexture } from '../components/canvasText'
import { Door } from '../components/Door'
import { Hologram } from '../components/Hologram'
import { Particles } from '../components/Particles'
import { SceneEnvironment } from '../components/SceneEnvironment'
import type { Body } from '../logic/platforms'
import { gameNow, serversIsolatedCount, SERVERS_REQUIRED, useBreach, type RackStatus } from '../state/store'
import { C3D } from '../theme'

const CFG = BREACH_CONFIG.serverRoom
const RACKS = CFG.racks
const CORE = new THREE.Vector3(CFG.core.x, 0, CFG.core.z)
const DAIS_TOP = CFG.platforms[CFG.platforms.length - 1].top
const RACK_RADIUS = 5.6
const BACK_Z = -8.6
const FRONT_Z = 10
const HALF_W = 11
const START = { x: 0, z: 7.4 }
/** Durée de la transition narrative avant l'entrée dans la Room 1 (s) */
export const ISOLATION_TO_ROOM1 = 7.5

interface RackLayout {
  id: string
  role: string
  compromised: boolean
  position: THREE.Vector3
  rotationY: number
  port: THREE.Vector3
  corePort: THREE.Vector3
}

function layoutRacks(): RackLayout[] {
  // Arc ouvert vers la caméra : aucun câble ne passe derrière le noyau
  const angles = [155, 195, 232, 308, 345, 25]
  return RACKS.map((r, i) => {
    const a = THREE.MathUtils.degToRad(angles[i])
    const position = new THREE.Vector3(CORE.x + Math.cos(a) * RACK_RADIUS, 0, CORE.z + Math.sin(a) * RACK_RADIUS)
    const toCore = CORE.clone().sub(position).setY(0).normalize()
    return {
      ...r,
      position,
      rotationY: Math.atan2(toCore.x, toCore.z),
      port: position.clone().addScaledVector(toCore, 0.56).setY(0.55),
      corePort: CORE.clone().addScaledVector(toCore, -0.92).setY(DAIS_TOP + 0.5),
    }
  })
}

const RACK_LAYOUT = layoutRacks()

/** Courbe du câble : port du rack → affaissement au sol → remontée vers le noyau sur l'estrade. */
function cableCurve(start: THREE.Vector3, end: THREE.Vector3): THREE.CatmullRomCurve3 {
  const a = start.clone().lerp(end, 0.3).setY(0.06)
  const b = start.clone().lerp(end, 0.72).setY(Math.max(0.06, end.y - 0.9))
  return new THREE.CatmullRomCurve3([start, a, b, end])
}

function Sparks({ at, startTime }: { at: THREE.Vector3; startTime: number }) {
  const n = 40
  const ref = useRef<THREE.Points>(null)
  const { pos, vel } = useMemo(() => {
    const pos = new Float32Array(n * 3)
    const vel = Array.from({ length: n }, () => new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 3 + 1, (Math.random() - 0.5) * 3))
    return { pos, vel }
  }, [])
  useFrame(() => {
    const p = ref.current
    if (!p) return
    const e = gameNow() - startTime
    const arr = p.geometry.attributes.position.array as Float32Array
    for (let i = 0; i < n; i++) {
      arr[i * 3] = at.x + vel[i].x * e
      arr[i * 3 + 1] = Math.max(0.02, at.y + vel[i].y * e - 4.9 * e * e)
      arr[i * 3 + 2] = at.z + vel[i].z * e
    }
    p.geometry.attributes.position.needsUpdate = true
    ;(p.material as THREE.PointsMaterial).opacity = Math.max(0, 1 - e / 0.8)
  })
  return (
    <points ref={ref}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[pos, 3]} />
      </bufferGeometry>
      <pointsMaterial color={C3D.amber} size={0.07} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
    </points>
  )
}

/** Câble d'un serveur : rouge pulsant (compromis), bleu stable (sain) ; se détache à l'isolation. */
function Cable({ rack, status }: { rack: RackLayout; status: RackStatus }) {
  const mesh = useRef<THREE.Mesh>(null)
  const mat = useRef<THREE.MeshStandardMaterial>(null)
  const packets = useRef<THREE.Group>(null)
  const disconnectAt = useRef<number | null>(null)
  const finished = useRef(false)
  const baseCurve = useMemo(() => cableCurve(rack.port, rack.corePort), [rack])
  const geometry = useMemo(() => new THREE.TubeGeometry(baseCurve, 56, 0.055, 8, false), [baseCurve])
  const currentGeo = useRef<THREE.TubeGeometry>(geometry)

  useEffect(
    () => () => {
      geometry.dispose()
      if (currentGeo.current !== geometry) currentGeo.current.dispose()
    },
    [geometry],
  )

  if (status === 'disconnecting' && disconnectAt.current === null) disconnectAt.current = gameNow()

  useFrame((s) => {
    const t = s.clock.elapsedTime
    const m = mat.current
    const live = status === 'connected'
    if (m) {
      if (!live) {
        m.color.set('#2a2a28')
        m.emissive.set('#000000')
        m.emissiveIntensity = 0
      } else if (rack.compromised) {
        m.color.set('#3a0d0d')
        m.emissive.set(C3D.redLight)
        m.emissiveIntensity = 1.2 + Math.max(0, Math.sin(t * 7)) * 2
      } else {
        m.color.set('#152432')
        m.emissive.set(C3D.blueLight)
        m.emissiveIntensity = 0.9
      }
    }
    if (packets.current) {
      packets.current.visible = live
      packets.current.children.forEach((c, i) => {
        const u = (t * (rack.compromised ? 0.5 : 0.2) + i / 3) % 1
        c.position.copy(baseCurve.getPointAt(rack.compromised ? 1 - u : u))
      })
    }
    // Isolation : la fiche se détache du port du rack et tombe au sol
    if (disconnectAt.current !== null && mesh.current) {
      const k = Math.min(1, (gameNow() - disconnectAt.current) / CFG.disconnectAnimDuration)
      const e = 1 - Math.pow(1 - k, 3)
      const dir = rack.corePort.clone().sub(rack.port).setY(0).normalize()
      const start = rack.port.clone().addScaledVector(dir, 0.9 * e)
      start.y = THREE.MathUtils.lerp(rack.port.y, 0.06, Math.min(1, k * 1.6))
      const g = new THREE.TubeGeometry(cableCurve(start, rack.corePort), 56, 0.055, 8, false)
      if (currentGeo.current !== geometry) currentGeo.current.dispose()
      currentGeo.current = g
      mesh.current.geometry = g
      if (k >= 1 && !finished.current) {
        finished.current = true
        useBreach.getState().finishRackIsolation(rack.id)
      }
    }
  })

  return (
    <group>
      <mesh ref={mesh} geometry={geometry} castShadow>
        <meshStandardMaterial ref={mat} metalness={0.4} roughness={0.35} toneMapped={false} />
      </mesh>
      <group ref={packets}>
        {[0, 1, 2].map((i) => (
          <mesh key={i}>
            <sphereGeometry args={[0.065, 10, 8]} />
            <meshBasicMaterial color={rack.compromised ? C3D.redLight : C3D.blueLight} toneMapped={false} />
          </mesh>
        ))}
      </group>
      {disconnectAt.current !== null && <Sparks at={rack.port} startTime={disconnectAt.current} />}
    </group>
  )
}

function Rack({ rack, status }: { rack: RackLayout; status: RackStatus }) {
  const active = useTextTexture([rack.compromised ? 'COMPROMISED' : 'SECURE', rack.id], { width: 512, height: 256, color: rack.compromised ? '#ffb4b4' : '#c9f0e4', background: rack.compromised ? '#2a1212' : '#123028', border: rack.compromised ? '#f26b6b' : '#1f7a6b', font: "600 54px 'JetBrains Mono', monospace" })
  const isolated = useTextTexture(['ISOLATED', rack.id], { width: 512, height: 256, color: '#f1f0ea', background: '#152432', border: '#7fa9d4', font: "600 54px 'JetBrains Mono', monospace" })
  const leds = useRef<THREE.MeshStandardMaterial[]>([])
  const screen = useRef<THREE.MeshBasicMaterial>(null)
  useFrame((s) => {
    const t = s.clock.elapsedTime
    const live = status === 'connected'
    // Compromis : rouge clignotant · sain : vert stable · isolation : ambre puis voyants éteints (bleu faible)
    const color = live ? (rack.compromised ? C3D.redLight : '#8fd0bd') : status === 'disconnecting' ? C3D.amber : C3D.blueLight
    const intensity = live ? (rack.compromised ? (Math.sin(t * 6) > 0 ? 3 : 0.5) : 1.6) : status === 'disconnecting' ? 3 : 0.35
    leds.current.forEach((m, i) => {
      m.emissive.set(color)
      m.emissiveIntensity = intensity * (0.6 + 0.4 * Math.sin(t * 3 + i))
    })
    if (screen.current) screen.current.map = live ? active : isolated
  })
  return (
    <group position={rack.position} rotation={[0, rack.rotationY, 0]}>
      <mesh position={[0, 1.25, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.15, 2.5, 1]} />
        <meshStandardMaterial color="#232321" metalness={0.7} roughness={0.35} />
      </mesh>
      {Array.from({ length: 8 }, (_, i) => (
        <mesh key={i} position={[0, 0.5 + i * 0.24, 0.505]}>
          <boxGeometry args={[0.95, 0.16, 0.02]} />
          <meshStandardMaterial color="#2f2f2c" metalness={0.6} roughness={0.4} />
        </mesh>
      ))}
      {Array.from({ length: 8 }, (_, i) => (
        <mesh key={`l${i}`} position={[0.38, 0.5 + i * 0.24, 0.52]}>
          <boxGeometry args={[0.06, 0.04, 0.01]} />
          <meshStandardMaterial ref={(m) => void (m && (leds.current[i] = m))} color="#100" toneMapped={false} />
        </mesh>
      ))}
      <mesh position={[0, 2.75, 0.3]} rotation={[-0.2, 0, 0]}>
        <planeGeometry args={[1.1, 0.55]} />
        <meshBasicMaterial ref={screen} map={active} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0.55, 0.52]}>
        <boxGeometry args={[0.24, 0.16, 0.06]} />
        <meshStandardMaterial color={C3D.copper} metalness={0.9} roughness={0.25} />
      </mesh>
    </group>
  )
}

/** Estrade à trois niveaux (il faut sauter de l'un à l'autre), avec nez de marche ambrés. */
function Dais() {
  return (
    <group>
      {CFG.platforms.map((p) => {
        const w = p.maxX - p.minX
        const d = p.maxZ - p.minZ
        return (
          <group key={p.id}>
            <mesh position={[(p.minX + p.maxX) / 2, p.top / 2, (p.minZ + p.maxZ) / 2]} castShadow receiveShadow>
              <boxGeometry args={[w, p.top, d]} />
              <meshStandardMaterial color="#2f2d29" metalness={0.4} roughness={0.45} />
            </mesh>
            <mesh position={[(p.minX + p.maxX) / 2, p.top - 0.02, p.maxZ + 0.005]}>
              <boxGeometry args={[w, 0.04, 0.02]} />
              <meshStandardMaterial color="#000" emissive={C3D.amber} emissiveIntensity={1.6} toneMapped={false} />
            </mesh>
          </group>
        )
      })}
    </group>
  )
}

function Core({ shutRef }: { shutRef: React.MutableRefObject<number> }) {
  const rings = useRef<THREE.MeshStandardMaterial[]>([])
  const g = useRef<THREE.Group>(null)
  useFrame((s, dt) => {
    const t = s.clock.elapsedTime
    const k = shutRef.current
    if (g.current) g.current.rotation.y += dt * 0.6 * (1 - k)
    rings.current.forEach((m, i) => {
      m.emissive.set(k > 0.5 ? C3D.blueLight : C3D.redLight)
      m.emissiveIntensity = k > 0.5 ? 0.6 : 2 + Math.sin(t * 4 + i) * 1
    })
  })
  return (
    <group position={[CORE.x, DAIS_TOP, CORE.z]}>
      <mesh position={[0, 1.5, 0]} castShadow>
        <cylinderGeometry args={[0.8, 0.95, 3, 12]} />
        <meshStandardMaterial color="#232321" metalness={0.8} roughness={0.25} />
      </mesh>
      <group ref={g}>
        {[0.6, 1.4, 2.2].map((y, i) => (
          <mesh key={y} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.98, 0.04, 8, 48]} />
            <meshStandardMaterial ref={(m) => void (m && (rings.current[i] = m))} color="#000" toneMapped={false} />
          </mesh>
        ))}
      </group>
      <mesh position={[0, 3.05, 0]}>
        <cylinderGeometry args={[0.6, 0.8, 0.1, 32]} />
        <meshStandardMaterial color="#2f2f2c" metalness={0.8} roughness={0.25} />
      </mesh>
    </group>
  )
}

function ShutdownConsole({ shutRef }: { shutRef: React.MutableRefObject<number> }) {
  const on = useTextTexture(['CONSOLE DE CONTRÔLE', 'TERMINAL ACTIF'], { width: 512, height: 256, color: '#ffd7a6', background: '#3a2a14', border: '#f0a04b', font: "600 44px 'Inter Variable', sans-serif" })
  const off = useTextTexture(['INFRASTRUCTURE SÉCURISÉE'], { width: 512, height: 256, color: '#f1f0ea', background: '#152432', border: '#7fa9d4', font: "600 48px 'Inter Variable', sans-serif" })
  const screen = useRef<THREE.MeshBasicMaterial>(null)
  const lever = useRef<THREE.Group>(null)
  useFrame(() => {
    if (screen.current) screen.current.map = shutRef.current > 0.01 ? off : on
    if (lever.current) lever.current.rotation.x = -0.7 + shutRef.current * 1.4
  })
  return (
    <group position={[CFG.console.x, DAIS_TOP, CFG.console.z]}>
      <mesh position={[0, 0.5, 0]} castShadow>
        <boxGeometry args={[1, 1, 0.5]} />
        <meshStandardMaterial color="#2a2a28" metalness={0.6} roughness={0.35} />
      </mesh>
      <mesh position={[0, 1.05, 0.1]} rotation={[-0.6, 0, 0]}>
        <planeGeometry args={[0.9, 0.45]} />
        <meshBasicMaterial ref={screen} map={on} toneMapped={false} />
      </mesh>
      <group ref={lever} position={[0.38, 1.0, -0.1]}>
        <mesh position={[0, 0.2, 0]}>
          <cylinderGeometry args={[0.025, 0.025, 0.4, 8]} />
          <meshStandardMaterial color="#b5b4ac" metalness={0.8} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.42, 0]}>
          <sphereGeometry args={[0.06, 12, 10]} />
          <meshStandardMaterial color={C3D.redLight} emissive={C3D.redLight} emissiveIntensity={0.8} />
        </mesh>
      </group>
    </group>
  )
}

export default function ServerRoomScene() {
  const state = useBreach((s) => s.state)
  const racksStatus = useBreach((s) => s.racks)
  const revealStage = useBreach((s) => s.revealStage)
  const quality = useBreach((s) => s.quality)

  const avatar = useRef<THREE.Group>(null)
  const pose = useRef(makePose())
  const body = useRef<Body>({ x: START.x, y: 0, z: 11, vy: 0, grounded: true })
  const heading = useRef(Math.PI)
  const t0 = useRef<number | null>(null)
  const revealDoneAt = useRef<number | null>(null)
  const isolatedAt = useRef<number | null>(null)
  const calm = useRef(state === 'SERVER_ISOLATED' ? 1 : 0)
  const shut = useRef(0)
  const holo = useRef<THREE.Group>(null)
  const holoOpacity = useRef(0)
  const holoGlitch = useRef(0)
  const lookAt = useRef(new THREE.Vector3(0, 1, -2))
  const redLights = useRef<THREE.PointLight[]>([])
  const blueLight = useRef<THREE.PointLight>(null)
  const wave = useRef<THREE.Mesh>(null)
  const exitOpen = useRef(0)
  const exitGlow = useRef(0)
  const ended = useRef(false)
  const { camera, size } = useThree()

  // Phase terminal : l'avatar se tient à la console de contrôle, face au noyau
  useEffect(() => {
    if (state === 'SERVER_ROOM_ACCESS' || state === 'SERVER_ISOLATED') {
      body.current = { x: CFG.console.x, y: DAIS_TOP, z: CFG.console.z + 0.75, vy: 0, grounded: true }
      heading.current = Math.PI
      pose.current.typing = 1
    }
  }, [state])

  useEffect(() => {
    if (state === 'SERVER_ROOM_INTRO' || state === 'SERVER_ROOM_ACCESS') audio.setAlarm(1)
  }, [state])
  useEffect(() => () => audio.setAlarm(0), [])

  // Validation : tous les serveurs compromis isolés (animations terminées) → SERVER_ISOLATED
  useEffect(() => {
    if (state !== 'SERVER_ROOM_ACCESS') return
    const all = RACKS.filter((r) => r.compromised).every((r) => racksStatus[r.id] === 'isolated')
    if (all && serversIsolatedCount(racksStatus) >= SERVERS_REQUIRED) useBreach.getState().advance('SERVER_ISOLATED')
  }, [racksStatus, state])

  // Retour sonore de chaque isolation
  const prevIsolating = useRef(0)
  useEffect(() => {
    const n = RACKS.filter((r) => racksStatus[r.id] === 'disconnecting').length
    if (n > prevIsolating.current) audio.disconnect()
    prevIsolating.current = n
  }, [racksStatus])

  // Accès de test (développement uniquement)
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const w = window as unknown as Record<string, unknown>
    w.__server = {
      body: () => ({ ...body.current }),
      rackScreen: (id: string) => {
        const r = RACK_LAYOUT.find((x) => x.id === id)
        if (!r) return null
        const p = r.position.clone().setY(2.7).project(camera)
        return { x: ((p.x + 1) / 2) * size.width, y: ((1 - p.y) / 2) * size.height }
      },
    }
    return () => void delete w.__server
  }, [camera, size])

  useFrame((s, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1)
    const t = s.clock.elapsedTime
    const cam = s.camera
    const st = useBreach.getState()
    if (t0.current === null) t0.current = t
    const e = t - t0.current
    const a = avatar.current
    const b = body.current
    const share = serversIsolatedCount(st.racks) / SERVERS_REQUIRED
    shut.current = THREE.MathUtils.lerp(shut.current, share >= 1 ? 1 : 0, 1 - Math.exp(-dt * 2))

    if (state === 'SERVER_ROOM_INTRO') {
      // Arrivée : avance automatique, travelling, alerte de sécurité (MNEMOS apparaît puis se distord)
      const w = Math.min(1, e / CFG.autoWalkDuration)
      b.z = THREE.MathUtils.lerp(11, START.z, THREE.MathUtils.smoothstep(w, 0, 1))
      pose.current.walk = w < 1 ? 1 : 0
      const p = Math.min(1, e / CFG.presentationDuration)
      const ang = THREE.MathUtils.lerp(-0.9, 0, THREE.MathUtils.smoothstep(p, 0, 1))
      const r = THREE.MathUtils.lerp(15, 12, p)
      cam.position.set(Math.sin(ang) * r, THREE.MathUtils.lerp(8, 6.5, p), CORE.z + Math.cos(ang) * r)
      lookAt.current.lerp(new THREE.Vector3(0, revealStage !== 'idle' ? 4.5 : 1.5, CORE.z), 1 - Math.exp(-dt * 2))
      cam.lookAt(lookAt.current)
      if (p >= 1 && st.revealStage === 'idle' && revealDoneAt.current === null) st.setRevealStage('typing')
      if (st.revealStage !== 'idle') holoOpacity.current = Math.min(1, holoOpacity.current + dt * 1.5)
      if (st.revealStage === 'done') {
        if (revealDoneAt.current === null) {
          revealDoneAt.current = t
          audio.glitch()
        }
        const d = (t - revealDoneAt.current) / CFG.distortionDuration
        holoGlitch.current = 1
        holoOpacity.current = Math.max(0, 1 - d)
        if (holo.current) holo.current.scale.set(1.3 * (1 - d * 0.8), 1.3 * (1 + d * 1.5), 1.3 * (1 - d * 0.8))
        if (d >= 1) {
          st.setRevealStage('idle')
          st.advance('SERVER_ROOM_ACCESS')
        }
      } else holoGlitch.current = 0.6
    } else {
      holoOpacity.current = 0
      pose.current.walk = 0
      // Vue d'ensemble de la salle : les six racks réagissent aux commandes du terminal
      cam.position.lerp(new THREE.Vector3(-1.2, 8.6, 9.4), 1 - Math.exp(-dt * 2))
      lookAt.current.lerp(new THREE.Vector3(0.9, 0.6, CORE.z + 0.2), 1 - Math.exp(-dt * 2))
      cam.lookAt(lookAt.current)
    }

    if (a) {
      a.position.set(b.x, b.y, b.z)
      const diff = Math.atan2(Math.sin(heading.current - a.rotation.y), Math.cos(heading.current - a.rotation.y))
      a.rotation.y += diff * (1 - Math.exp(-dt * 12))
    }
    if (holo.current) holo.current.visible = holoOpacity.current > 0.01

    // Isolation terminée : alarme coupée, rouge → bleu, onde lumineuse, porte ouverte, fin de la partie 1
    if (state === 'SERVER_ISOLATED') {
      if (isolatedAt.current === null) {
        isolatedAt.current = t
        audio.setAlarm(0)
        audio.success()
      }
      const k = (t - isolatedAt.current) / CFG.isolationSequence
      calm.current = Math.min(1, k * 1.4)
      if (wave.current) {
        const wk = Math.min(1, (t - isolatedAt.current) / 1.8)
        wave.current.scale.setScalar(0.1 + wk * 22)
        ;(wave.current.material as THREE.MeshBasicMaterial).opacity = (1 - wk) * 0.7
      }
      exitGlow.current = Math.min(1, k * 2)
      if (k > 0.4) exitOpen.current = Math.min(1, exitOpen.current + dt * 0.8)
      // Après la transition narrative (≈ 7 s), l'enquête continue : direction la salle de contrôle (Room 1)
      if (!ended.current && t - isolatedAt.current > ISOLATION_TO_ROOM1) {
        ended.current = true
        st.fadeAdvance('CONTROL_INTRO')
      }
    } else {
      // Les alertes diminuent à chaque serveur isolé
      calm.current = THREE.MathUtils.lerp(calm.current, share * 0.6, 1 - Math.exp(-dt * 2))
      audio.setAlarm(1 - share * 0.7)
    }
    const pulse = 0.5 + 0.5 * Math.sin(t * 3.2)
    redLights.current.forEach((l) => (l.intensity = (1 - calm.current) * (8 + pulse * 18)))
    if (blueLight.current) blueLight.current.intensity = 12 + calm.current * 40
  })

  return (
    <>
      <color attach="background" args={['#0f0f0e']} />
      <fog attach="fog" args={['#0f0f0e', 14, 40]} />
      <SceneEnvironment intensity={0.7} alert={0.6} />
      <ambientLight intensity={0.3} color="#b8c4d2" />
      <pointLight ref={blueLight} position={[0, 7, CORE.z]} intensity={12} distance={26} color={C3D.blueLight} castShadow={quality === 'HIGH'} />
      <spotLight position={[0, 8, 6]} angle={0.5} penumbra={0.8} intensity={140} distance={24} color={C3D.warmWhite} target-position={[0, 1, -1]} />
      {[
        [-7, 4, -5],
        [7, 4, -5],
        [0, 5, 5],
      ].map((p, i) => (
        <pointLight key={i} ref={(l) => void (l && (redLights.current[i] = l))} position={p as [number, number, number]} distance={18} color={C3D.redLight} />
      ))}

      {/* Sol technique et murs */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[HALF_W * 2 + 2, FRONT_Z - BACK_Z + 2]} />
        <meshStandardMaterial color="#232321" metalness={0.5} roughness={0.45} />
      </mesh>
      <gridHelper args={[24, 24, '#3a3a37', '#2a2a28']} position={[0, 0.005, 0]} />
      {[
        [0, 3.5, BACK_Z, HALF_W * 2 + 2, 7, 0.4],
        [-HALF_W - 0.4, 3.5, 0.7, 0.4, 7, FRONT_Z - BACK_Z],
        [HALF_W + 0.4, 3.5, 0.7, 0.4, 7, FRONT_Z - BACK_Z],
      ].map(([x, y, z, w, h, d], i) => (
        <mesh key={i} position={[x, y, z]} receiveShadow>
          <boxGeometry args={[w, h, d]} />
          <meshStandardMaterial color="#1e1e1c" metalness={0.5} roughness={0.5} />
        </mesh>
      ))}
      {[-4.5, 4.5].map((x) => (
        <mesh key={x} position={[x, 6.3, 0]}>
          <boxGeometry args={[0.6, 0.12, 18]} />
          <meshStandardMaterial color="#2a2a28" metalness={0.8} roughness={0.3} />
        </mesh>
      ))}

      <Dais />
      <Core shutRef={shut} />
      <ShutdownConsole shutRef={shut} />
      {RACK_LAYOUT.map((r) => (
        <Rack key={r.id} rack={r} status={racksStatus[r.id]} />
      ))}
      {RACK_LAYOUT.map((r) => (
        <Cable key={r.id} rack={r} status={racksStatus[r.id]} />
      ))}

      {/* MNEMOS hostile au-dessus du noyau */}
      <group ref={holo} position={[CORE.x, DAIS_TOP + 3.2, CORE.z]} scale={1.3} visible={false}>
        <Hologram color={C3D.redLight} color2={C3D.amber} hostile opacityRef={holoOpacity} glitchRef={holoGlitch} />
      </group>

      <mesh ref={wave} position={[CORE.x, 0.03, CORE.z]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.95, 1, 96]} />
        <meshBasicMaterial color={C3D.blueLight} transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>

      {/* Porte vers la salle de contrôle (fond) */}
      <group position={[0, 0, BACK_Z + 0.25]}>
        <Door width={2.6} height={3.6} openRef={exitOpen} glowRef={exitGlow} color={C3D.blueLight} />
      </group>

      <Particles count={200} area={[20, 6, 16]} center={[0, 3, 0]} color={C3D.redLight} speed={0.2} size={0.035} />

      <group ref={avatar} position={[START.x, 0, 11]} rotation={[0, Math.PI, 0]}>
        <Avatar pose={pose} castShadow={quality === 'HIGH'} />
      </group>
    </>
  )
}
