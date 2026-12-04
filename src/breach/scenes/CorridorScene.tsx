import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { audio } from '../audio/audio'
import { BREACH_CONFIG } from '../breach.config'
import { Avatar, makePose } from '../components/Avatar'
import { C3D } from '../theme'
import { useTextTexture } from '../components/canvasText'
import { Door } from '../components/Door'
import { Particles } from '../components/Particles'
import { SceneEnvironment } from '../components/SceneEnvironment'
import { input } from '../input/input'
import {
  assertSolvable,
  buildCorridor,
  cellCenter,
  findSafePath,
  initialDetectionState,
  moveWithCollisions,
  overlappingHazards,
  stepDetection,
  type Rect,
} from '../logic/corridor'
import { isEndingSoon, sensorsActive, toolPhase } from '../logic/tools'
import { gameNow, useBreach } from '../state/store'

const C = BREACH_CONFIG.corridor
const T = BREACH_CONFIG.tools
const CORRIDOR = buildCorridor(C)

// Vérification de solvabilité exécutée en développement : erreur explicite si la disposition est invalide.
if (import.meta.env.DEV) assertSolvable(CORRIDOR.cells)
const SAFE_PATH = findSafePath(CORRIDOR.cells) ?? []

const S = C.tileSize
const W = CORRIDOR.width
const WALL_H = 3.4
/** Piliers bas : obstacle solide, mais la caméra voit par-dessus */
const PILLAR_H = 1.8
const END_Z = CORRIDOR.bounds.minZ
const START_Z = CORRIDOR.bounds.maxZ
const LENGTH = START_Z - END_Z
const MID_Z = (START_Z + END_Z) / 2

type Phase = 'play' | 'frozen' | 'teleport' | 'complete'

/** Emplacements de LED : 4 par rangée (mur gauche, mur droit, corniche gauche, corniche droite). */
interface Led {
  row: number
  position: [number, number, number]
  real: boolean
}

function buildLeds(): Led[] {
  const leds: Led[] = []
  for (let r = 0; r < CORRIDOR.rows; r++) {
    const z = -(r + 0.5) * S
    const hazards = CORRIDOR.hazards.filter((h) => h.row === r).length
    const slots: [number, number, number][] = [
      [-W / 2 + 0.06, 1.2, z],
      [W / 2 - 0.06, 1.2, z],
      [-W / 2 + 0.55, WALL_H - 0.12, z],
      [W / 2 - 0.55, WALL_H - 0.12, z],
    ]
    // Les capteurs réels correspondent aux pièges de la rangée ; les autres emplacements sont des leurres.
    // L'ordre est mélangé de façon déterministe pour que la position ne trahisse rien.
    const order = [0, 1, 2, 3].sort((a, b) => ((a * 7 + r * 3) % 5) - ((b * 7 + r * 3) % 5))
    const realCount = Math.min(4, hazards > 0 ? Math.max(1, Math.min(hazards, 4 - C.decoyLedsPerRow)) : 0)
    order.forEach((slot, i) => leds.push({ row: r, position: slots[slot], real: i < realCount }))
  }
  return leds
}

function rectOutline(r: Rect, y: number): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector3(r.minX, y, r.minZ),
    new THREE.Vector3(r.maxX, y, r.minZ),
    new THREE.Vector3(r.maxX, y, r.maxZ),
    new THREE.Vector3(r.minX, y, r.maxZ),
    new THREE.Vector3(r.minX, y, r.minZ),
  ]
  return new THREE.BufferGeometry().setFromPoints(pts)
}

/** Overlay de debug : hitbox exactes utilisées par la logique de collision. */
function DebugHitboxes({ avatarPos }: { avatarPos: React.MutableRefObject<THREE.Vector3> }) {
  const debug = useBreach((s) => s.debug)
  const circle = useRef<THREE.Line>(null)
  const geos = useMemo(
    () => ({
      hazards: CORRIDOR.hazards.map((h) => rectOutline(h.rect, h.type === 'laser' ? C.laserHeight : 0.06)),
      pillars: CORRIDOR.pillars.map((p) => rectOutline(p, 0.07)),
      circle: new THREE.BufferGeometry().setFromPoints(
        Array.from({ length: 33 }, (_, i) => {
          const a = (i / 32) * Math.PI * 2
          return new THREE.Vector3(Math.cos(a) * C.avatarRadius, 0.08, Math.sin(a) * C.avatarRadius)
        }),
      ),
    }),
    [],
  )
  useEffect(() => () => [...geos.hazards, ...geos.pillars, geos.circle].forEach((g) => g.dispose()), [geos])
  useFrame(() => {
    if (circle.current) circle.current.position.set(avatarPos.current.x, 0, avatarPos.current.z)
  })
  if (!import.meta.env.DEV || !debug) return null
  return (
    <group>
      {geos.hazards.map((g, i) => (
        // @ts-expect-error -- <line> est l'élément three.js Line (conflit de nom avec SVG)
        <line key={i} geometry={g}>
          <lineBasicMaterial color={CORRIDOR.hazards[i].type === 'laser' ? '#ffcc00' : '#ff00ff'} />
        </line>
      ))}
      {geos.pillars.map((g, i) => (
        // @ts-expect-error -- élément three.js Line
        <line key={`p${i}`} geometry={g}>
          <lineBasicMaterial color="#00ffcc" />
        </line>
      ))}
      {/* @ts-expect-error -- élément three.js Line */}
      <line ref={circle} geometry={geos.circle}>
        <lineBasicMaterial color="#ffffff" />
      </line>
    </group>
  )
}

function Walls() {
  const panels = Math.ceil(LENGTH / 2)
  return (
    <group>
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh position={[side * (W / 2 + 0.2), WALL_H / 2, MID_Z]} receiveShadow>
            <boxGeometry args={[0.4, WALL_H, LENGTH]} />
            <meshStandardMaterial color={C3D.stoneWarm} roughness={0.75} />
          </mesh>
          {/* Panneaux biseautés et néons */}
          {Array.from({ length: panels }, (_, i) => (
            <group key={i} position={[side * (W / 2 - 0.02), 0, START_Z - 1 - i * 2]}>
              <mesh position={[0, 1.8, 0]}>
                <boxGeometry args={[0.06, 2.4, 1.7]} />
                <meshStandardMaterial color="#e2ddd2" roughness={0.6} />
              </mesh>
              <mesh position={[-side * 0.04, 0.35, 0]}>
                <boxGeometry args={[0.02, 0.04, 1.8]} />
                <meshStandardMaterial color="#000" emissive={C3D.warm} emissiveIntensity={1.6} toneMapped={false} />
              </mesh>
            </group>
          ))}
          {/* Corniche haute (supports des capteurs) */}
          <mesh position={[side * (W / 2 - 0.35), WALL_H, MID_Z]}>
            <boxGeometry args={[0.9, 0.16, LENGTH]} />
            <meshStandardMaterial color={C3D.graphite} metalness={0.5} roughness={0.4} />
          </mesh>
          <mesh position={[side * (W / 2 - 0.8), WALL_H - 0.09, MID_Z]}>
            <boxGeometry args={[0.03, 0.03, LENGTH]} />
            <meshStandardMaterial color="#000" emissive={C3D.warm} emissiveIntensity={2} toneMapped={false} />
          </mesh>
        </group>
      ))}
      {/* Barrière basse au départ (un mur plein masquerait l'avatar à la caméra) */}
      <mesh position={[0, 0.45, START_Z + 0.2]}>
        <boxGeometry args={[W + 0.8, 0.9, 0.4]} />
        <meshStandardMaterial color={C3D.stoneWarm} roughness={0.75} />
      </mesh>
      <mesh position={[0, 0.92, START_Z + 0.02]}>
        <boxGeometry args={[W + 0.8, 0.04, 0.04]} />
        <meshStandardMaterial color="#000" emissive={C3D.warm} emissiveIntensity={2} toneMapped={false} />
      </mesh>
    </group>
  )
}

/** Tableaux encadrés le long de la galerie (peintures abstraites générées, aucun asset externe). */
function Paintings() {
  const textures = useMemo(() => {
    const palettes = [
      ['#2f5d8c', '#e9e5dc', '#c47a12'],
      ['#b84a5e', '#f1ebe0', '#2a2a28'],
      ['#1f7a6b', '#f8eed9', '#6b5a3e'],
      ['#c47a12', '#1b1b1a', '#e8f0f7'],
    ]
    return palettes.map((pal, k) => {
      const c = document.createElement('canvas')
      c.width = 256
      c.height = 320
      const ctx = c.getContext('2d')!
      ctx.fillStyle = pal[1]
      ctx.fillRect(0, 0, 256, 320)
      let seed = 11 + k * 7
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
      for (let i = 0; i < 7; i++) {
        ctx.fillStyle = pal[i % 3 === 1 ? 2 : 0]
        ctx.globalAlpha = 0.55 + rnd() * 0.4
        if (i % 2) ctx.fillRect(rnd() * 200, rnd() * 260, 40 + rnd() * 120, 30 + rnd() * 120)
        else {
          ctx.beginPath()
          ctx.arc(rnd() * 256, rnd() * 320, 20 + rnd() * 70, 0, Math.PI * 2)
          ctx.fill()
        }
      }
      ctx.globalAlpha = 1
      const t = new THREE.CanvasTexture(c)
      t.colorSpace = THREE.SRGBColorSpace
      return t
    })
  }, [])
  useEffect(() => () => textures.forEach((t) => t.dispose()), [textures])
  const spots: { side: number; z: number; tex: number }[] = []
  for (let z = START_Z - 1.5, i = 0; z > END_Z + 1; z -= 3, i++) {
    spots.push({ side: -1, z, tex: i % 4 }, { side: 1, z: z - 1.5, tex: (i + 2) % 4 })
  }
  return (
    <group>
      {spots.map((p, i) => (
        <group key={i} position={[p.side * (W / 2 - 0.1), 1.9, p.z]} rotation={[0, -p.side * (Math.PI / 2), 0]}>
          <mesh>
            <boxGeometry args={[0.9, 1.1, 0.05]} />
            <meshStandardMaterial color={C3D.copper} metalness={0.7} roughness={0.35} />
          </mesh>
          <mesh position={[0, 0, 0.03]}>
            <planeGeometry args={[0.76, 0.96]} />
            <meshStandardMaterial map={textures[p.tex]} roughness={0.8} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

function Pillars() {
  return (
    <group>
      {CORRIDOR.pillars.map((p, i) => {
        const x = (p.minX + p.maxX) / 2
        const z = (p.minZ + p.maxZ) / 2
        return (
          <group key={i} position={[x, 0, z]}>
            <mesh position={[0, PILLAR_H / 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[S, PILLAR_H, S]} />
              <meshStandardMaterial color={C3D.stone} roughness={0.55} />
            </mesh>
            {[-1, 1].map((s) => (
              <mesh key={s} position={[s * (S / 2 + 0.005), PILLAR_H / 2, 0]}>
                <boxGeometry args={[0.01, PILLAR_H * 0.8, 0.05]} />
                <meshStandardMaterial color="#000" emissive={C3D.warm} emissiveIntensity={1.5} toneMapped={false} />
              </mesh>
            ))}
            <mesh position={[0, PILLAR_H / 2, S / 2 + 0.005]}>
              <boxGeometry args={[S * 0.7, 0.04, 0.01]} />
              <meshStandardMaterial color="#000" emissive={C3D.warm} emissiveIntensity={1.5} toneMapped={false} />
            </mesh>
          </group>
        )
      })}
    </group>
  )
}

export default function CorridorScene() {
  const gameState = useBreach((s) => s.state)
  const restartId = useBreach((s) => s.corridorRestartId)
  const quality = useBreach((s) => s.quality)

  const avatar = useRef<THREE.Group>(null)
  const pos = useRef(new THREE.Vector3(CORRIDOR.startPosition.x, 0, CORRIDOR.startPosition.z))
  const pose = useRef(makePose())
  const heading = useRef(Math.PI)
  const phase = useRef<Phase>(gameState === 'CORRIDOR_COMPLETE' ? 'complete' : 'play')
  const phaseAt = useRef(0)
  const det = useRef(initialDetectionState())
  const shakeUntil = useRef(0)
  const lookAt = useRef(new THREE.Vector3())
  const camInit = useRef(false)
  const warned = useRef(false)
  const lastStep = useRef(0)
  const exitOpen = useRef(0)
  const exitGlow = useRef(0.5)
  const advanced = useRef(false)
  const teleportFx = useRef<THREE.MeshBasicMaterial>(null)

  // Matériaux partagés par toutes les dalles du chemin sûr / toutes les hitbox de pièges
  const pathMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({ color: '#1c3550', emissive: C3D.blueLight, emissiveIntensity: 1.6, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }),
    [],
  )
  const hitboxMaterial = useMemo(
    () => new THREE.MeshBasicMaterial({ color: C3D.redLight, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }),
    [],
  )
  useEffect(
    () => () => {
      pathMaterial.dispose()
      hitboxMaterial.dispose()
    },
    [pathMaterial, hitboxMaterial],
  )
  const ledMats = useRef<(THREE.MeshStandardMaterial | null)[]>([])
  const laserMats = useRef<(THREE.MeshStandardMaterial | null)[]>([])
  const emitterMats = useRef<(THREE.MeshStandardMaterial | null)[]>([])

  const leds = useMemo(buildLeds, [])
  const lasers = useMemo(() => CORRIDOR.hazards.filter((h) => h.type === 'laser'), [])
  const traps = useMemo(() => CORRIDOR.hazards.filter((h) => h.type === 'trap'), [])
  const exitSign = useTextTexture(['SORTIE SÉCURISÉE'], { width: 512, height: 128, font: "600 50px 'Inter Variable', sans-serif", color: '#f1f0ea', background: '#1e1e1c' })
  const startSign = useTextTexture(['DÉPART'], { width: 256, height: 64, font: "600 36px 'Inter Variable', sans-serif", color: '#f1f0ea' })

  // RESTART CORRIDOR : retour au départ, sans pénalité
  useEffect(() => {
    if (restartId === 0) return
    pos.current.set(CORRIDOR.startPosition.x, 0, CORRIDOR.startPosition.z)
    heading.current = Math.PI
    det.current = initialDetectionState()
    pose.current.scale = 1
    if (phase.current !== 'complete') phase.current = 'play'
  }, [restartId])

  // Accès de test (développement uniquement)
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const w = window as unknown as Record<string, unknown>
    w.__corridor = { pos: pos.current, path: SAFE_PATH, tileSize: S, cols: CORRIDOR.cols, exitZ: CORRIDOR.exitZ, phase: () => phase.current, move: () => input.moveVector() }
    return () => void delete w.__corridor
  }, [])

  // Les touches restent « enfoncées » si on change de scène : on vide les entrées au démontage.
  useEffect(() => () => input.clear(), [])

  useFrame((s, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1)
    const now = gameNow()
    const st = useBreach.getState()
    const t = s.clock.elapsedTime

    // ——— Outils : états visuels ———
    const scanOn = toolPhase(st.scan, now) === 'active'
    const disableOn = toolPhase(st.disable, now) === 'active'
    const sensors = sensorsActive(st.disable, now)
    const ending = isEndingSoon(st.disable, now, T.reactivationWarning)
    if (ending && !warned.current) {
      warned.current = true
      audio.powerUpWarning()
    }
    if (!disableOn) warned.current = false

    const disableStart = st.disable.activeUntil - T.disable.duration
    /** Niveau d'activité des capteurs d'une rangée (0 éteint, 1 actif), avec vague d'extinction et remontée */
    const rowLevel = (row: number) => {
      if (!disableOn) return 1
      const offAt = disableStart + (row / CORRIDOR.rows) * T.disableWaveDuration
      if (now < offAt) return 1
      if (ending) return 1 - (st.disable.activeUntil - now) / T.reactivationWarning // la lumière remonte
      return 0
    }
    const blink = Math.sin(t * 5) > 0 ? 1 : 0.15

    leds.forEach((led, i) => {
      const m = ledMats.current[i]
      if (!m) return
      const lvl = rowLevel(led.row)
      let intensity: number
      if (scanOn) intensity = led.real ? 6 : 0 // les leurres s'éteignent
      else intensity = 3 * blink // au repos : tous identiques
      m.emissiveIntensity = intensity * lvl
    })
    lasers.forEach((l, i) => {
      const lvl = rowLevel(l.row)
      const m = laserMats.current[i]
      if (m) {
        m.opacity = lvl * (scanOn ? 1 : 0.55 + Math.sin(t * 30 + i) * 0.1)
        m.emissiveIntensity = (scanOn ? 8 : 4) * lvl
      }
      for (const k of [i * 2, i * 2 + 1]) {
        const em = emitterMats.current[k]
        if (em) em.emissiveIntensity = (scanOn ? 6 : 3 * blink) * lvl
      }
    })
    const showPath = scanOn || st.safePath
    pathMaterial.opacity = THREE.MathUtils.lerp(pathMaterial.opacity, showPath ? 0.9 : 0, 1 - Math.exp(-dt * 10))
    pathMaterial.emissiveIntensity = 1.6 + Math.sin(t * 3) * 0.4
    hitboxMaterial.opacity = THREE.MathUtils.lerp(hitboxMaterial.opacity, scanOn && sensors ? 0.55 : 0, 1 - Math.exp(-dt * 10))

    // ——— Boucle de jeu ———
    const p = pos.current
    if (phase.current === 'play' && st.state === 'CORRIDOR' && !st.fading) {
      const v = input.moveVector()
      const mag = Math.hypot(v.x, v.z)
      if (mag > 0.05) {
        const next = moveWithCollisions(p.x, p.z, v.x * C.moveSpeed * dt, v.z * C.moveSpeed * dt, C.avatarRadius, CORRIDOR)
        p.x = next.x
        p.z = next.z
        heading.current = Math.atan2(v.x, v.z)
        if (t - lastStep.current > 0.32) {
          lastStep.current = t
          audio.step()
        }
      }
      pose.current.walk = mag

      const overlapping = overlappingHazards(p.x, p.z, C.avatarRadius, CORRIDOR.hazards)
      const r = stepDetection(det.current, { overlapping, sensorsActive: sensors, frozen: false, now, graceDuration: C.reactivationGrace })
      det.current = r.state
      if (r.detected) {
        phase.current = 'frozen'
        phaseAt.current = now
        pose.current.walk = 0
        st.registerDetection()
        audio.detected()
        if (!st.reducedMotion) shakeUntil.current = now + 0.35
      } else if (p.z < CORRIDOR.exitZ) {
        phase.current = 'complete'
        phaseAt.current = now
        st.advance('CORRIDOR_COMPLETE')
        audio.success()
      }
    } else if (phase.current === 'frozen') {
      // Gel des contrôles : aucune nouvelle détection n'est comptée
      det.current = stepDetection(det.current, { overlapping: [], sensorsActive: sensors, frozen: true, now, graceDuration: C.reactivationGrace }).state
      if (now - phaseAt.current > C.freezeDuration) {
        phase.current = 'teleport'
        phaseAt.current = now
        audio.teleport()
      }
    } else if (phase.current === 'teleport') {
      const k = (now - phaseAt.current) / C.teleportDuration
      if (k < 0.5) pose.current.scale = 1 - k * 2
      else {
        if (p.z !== CORRIDOR.startPosition.z) {
          p.set(CORRIDOR.startPosition.x, 0, CORRIDOR.startPosition.z)
          heading.current = Math.PI
          lookAt.current.set(p.x, 0, p.z - C.camera.lookAhead)
        }
        pose.current.scale = Math.min(1, (k - 0.5) * 2)
      }
      if (teleportFx.current) teleportFx.current.opacity = Math.sin(Math.min(1, k) * Math.PI) * 0.8
      if (k >= 1) {
        pose.current.scale = 1
        phase.current = 'play'
        det.current = { ...initialDetectionState(), sensorsWereActive: sensors }
        if (teleportFx.current) teleportFx.current.opacity = 0
      }
    } else if (phase.current === 'complete') {
      // SECURITY CORRIDOR COMPLETED → ouverture de la porte → avance automatique
      const e = now - phaseAt.current
      exitGlow.current = 1
      const cfg = BREACH_CONFIG.serverRoom
      if (e > cfg.corridorCompleteDelay * 0.5) {
        if (exitOpen.current === 0) audio.door()
        exitOpen.current = Math.min(1, (e - cfg.corridorCompleteDelay * 0.5) / 1.2)
      }
      if (e > cfg.corridorCompleteDelay) {
        const target = new THREE.Vector3(0, 0, END_Z - 1)
        const d = target.clone().sub(p)
        if (d.length() > 0.05) {
          d.normalize()
          p.addScaledVector(d, C.moveSpeed * 0.8 * dt)
          heading.current = Math.atan2(d.x, d.z)
          pose.current.walk = 0.8
        }
        if (!advanced.current && (p.z < END_Z + 0.4 || e > cfg.corridorCompleteDelay + cfg.autoWalkDuration)) {
          advanced.current = true
          st.fadeAdvance('SERVER_ROOM_INTRO')
        }
      }
    }

    // Avatar
    const a = avatar.current
    if (a) {
      a.position.copy(p)
      const diff = Math.atan2(Math.sin(heading.current - a.rotation.y), Math.cos(heading.current - a.rotation.y))
      a.rotation.y += diff * (1 - Math.exp(-dt * 12))
    }

    // Caméra : troisième personne, plongée légère, suivi amorti, plusieurs rangées visibles devant
    const cam = s.camera
    const desired = new THREE.Vector3(p.x * 0.55, C.camera.height, p.z + C.camera.distance)
    const look = new THREE.Vector3(p.x * 0.4, 0, p.z - C.camera.lookAhead)
    if (!camInit.current) {
      camInit.current = true
      cam.position.copy(desired)
      lookAt.current.copy(look)
    }
    const k = 1 - Math.exp(-dt * C.camera.damping)
    cam.position.lerp(desired, k)
    lookAt.current.lerp(look, k)
    if (now < shakeUntil.current) {
      const amp = (shakeUntil.current - now) * 0.4
      cam.position.x += (Math.random() - 0.5) * amp
      cam.position.y += (Math.random() - 0.5) * amp
    }
    cam.lookAt(lookAt.current)
  })

  const tileSize = S - 0.08
  return (
    <>
      <color attach="background" args={['#14130f']} />
      <fog attach="fog" args={['#14130f', 10, 30]} />
      <SceneEnvironment intensity={0.8} alert={0.4} />
      <ambientLight intensity={0.35} color="#d8cbb4" />
      <hemisphereLight args={['#fff1dc', '#2a241c', 0.35]} />
      {/* Néons bleus et rouges le long du couloir */}
      {Array.from({ length: 5 }, (_, i) => (
        <pointLight key={i} position={[i % 2 ? 2 : -2, 3, START_Z - 2 - i * (LENGTH / 5)]} intensity={14} distance={9} color={C3D.warm} />
      ))}
      <pointLight position={[0, 2.6, END_Z + 1.5]} intensity={20} distance={10} color={C3D.warmWhite} />
      <pointLight position={[0, 3, MID_Z]} intensity={8} distance={14} color={C3D.redLight} />

      {/* Zones de départ et de sortie */}
      <mesh position={[0, -0.05, (START_Z + 0) / 2]} receiveShadow>
        <boxGeometry args={[W, 0.1, START_Z]} />
        <meshStandardMaterial color="#3d3a35" roughness={0.5} />
      </mesh>
      <mesh position={[0, -0.05, (CORRIDOR.gridEndZ + END_Z) / 2]} receiveShadow>
        <boxGeometry args={[W, 0.1, CORRIDOR.gridEndZ - END_Z]} />
        <meshStandardMaterial color="#3d3a35" roughness={0.5} />
      </mesh>
      <mesh position={[CORRIDOR.startPosition.x, 0.01, CORRIDOR.startPosition.z]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.45, 0.55, 48]} />
        <meshBasicMaterial color={C3D.warm} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0.012, START_Z - 0.35]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1.2, 0.3]} />
        <meshBasicMaterial map={startSign} transparent toneMapped={false} />
      </mesh>
      {/* Effet de téléportation au départ */}
      <mesh position={[CORRIDOR.startPosition.x, 1.4, CORRIDOR.startPosition.z]}>
        <cylinderGeometry args={[0.5, 0.5, 2.8, 32, 1, true]} />
        <meshBasicMaterial ref={teleportFx} color={C3D.warmWhite} transparent opacity={0} side={THREE.DoubleSide} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>

      {/* Dalles : toutes identiques au repos */}
      {CORRIDOR.cells.flat().map((cell) => {
        if (cell.kind === 'pillar') return null
        const { x, z } = cellCenter(cell.row, cell.col, CORRIDOR.cols, S)
        return (
          <group key={`${cell.row}-${cell.col}`} position={[x, 0, z]}>
            <mesh position={[0, -0.05, 0]} receiveShadow>
              <boxGeometry args={[tileSize, 0.1, tileSize]} />
              <meshStandardMaterial color="#2f2d29" metalness={0.2} roughness={0.3} />
            </mesh>
            <mesh position={[0, 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[tileSize * 0.34, tileSize * 0.36, 4, 1, Math.PI / 4]} />
              <meshBasicMaterial color="#55554f" transparent opacity={0.6} />
            </mesh>
          </group>
        )
      })}
      {/* Joints lumineux de la grille */}
      {Array.from({ length: CORRIDOR.rows + 1 }, (_, r) => (
        <mesh key={`gz${r}`} position={[0, 0.003, -r * S]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[W, 0.03]} />
          <meshBasicMaterial color="#8f8a7f" transparent opacity={0.5} />
        </mesh>
      ))}

      {/* Chemin sûr (SCAN / SHOW SAFE PATH) */}
      {SAFE_PATH.map((cell) => {
        const { x, z } = cellCenter(cell.row, cell.col, CORRIDOR.cols, S)
        return (
          <mesh key={`p${cell.row}-${cell.col}`} position={[x, 0.006, z]} rotation={[-Math.PI / 2, 0, 0]} material={pathMaterial}>
            <planeGeometry args={[tileSize * 0.92, tileSize * 0.92]} />
          </mesh>
        )
      })}
      {/* Hitbox des dalles piégées, révélées par SCAN (mêmes rectangles que la logique) */}
      {traps.map((h) => (
        <mesh key={h.id} position={[(h.rect.minX + h.rect.maxX) / 2, 0.008, (h.rect.minZ + h.rect.maxZ) / 2]} rotation={[-Math.PI / 2, 0, 0]} material={hitboxMaterial}>
          <planeGeometry args={[h.rect.maxX - h.rect.minX, h.rect.maxZ - h.rect.minZ]} />
        </mesh>
      ))}

      {/* Faisceaux laser à hauteur de cheville */}
      {lasers.map((l, i) => {
        const len = l.rect.maxX - l.rect.minX
        const cx = (l.rect.minX + l.rect.maxX) / 2
        const cz = (l.rect.minZ + l.rect.maxZ) / 2
        return (
          <group key={l.id}>
            <mesh position={[cx, C.laserHeight, cz]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.022, 0.022, len, 8]} />
              <meshStandardMaterial ref={(m) => void (laserMats.current[i] = m)} color={C3D.redLight} emissive={C3D.redLight} emissiveIntensity={4} transparent toneMapped={false} />
            </mesh>
            {[l.rect.minX, l.rect.maxX].map((x, k) => (
              <group key={k} position={[x + (k ? -0.06 : 0.06), 0, cz]}>
                <mesh position={[0, 0.3, 0]} castShadow>
                  <boxGeometry args={[0.12, 0.6, 0.18]} />
                  <meshStandardMaterial color={C3D.graphite} metalness={0.7} roughness={0.3} />
                </mesh>
                <mesh position={[k ? -0.065 : 0.065, C.laserHeight, 0]}>
                  <sphereGeometry args={[0.04, 10, 8]} />
                  <meshStandardMaterial ref={(m) => void (emitterMats.current[i * 2 + k] = m)} color="#300" emissive={C3D.redLight} emissiveIntensity={3} toneMapped={false} />
                </mesh>
              </group>
            ))}
          </group>
        )
      })}

      {/* LED des capteurs (réels et leurres, identiques au repos) */}
      {leds.map((led, i) => (
        <mesh key={i} position={led.position}>
          <sphereGeometry args={[0.06, 10, 8]} />
          <meshStandardMaterial ref={(m) => void (ledMats.current[i] = m)} color="#200" emissive={C3D.redLight} emissiveIntensity={3} toneMapped={false} />
        </mesh>
      ))}

      <Walls />
      <Paintings />
      <Pillars />

      {/* Porte de sortie, bien visible et éclairée */}
      <group position={[0, 0, END_Z]}>
        <mesh position={[0, WALL_H / 2, -0.25]}>
          <boxGeometry args={[W + 0.8, WALL_H, 0.4]} />
          <meshStandardMaterial color={C3D.stoneWarm} roughness={0.75} />
        </mesh>
        <Door width={2.4} height={2.9} openRef={exitOpen} glowRef={exitGlow} />
        <mesh position={[0, 3.15, 0.1]}>
          <planeGeometry args={[1.8, 0.45]} />
          <meshBasicMaterial map={exitSign} transparent toneMapped={false} />
        </mesh>
      </group>

      <Particles count={140} area={[W, 3, LENGTH]} center={[0, 1.6, MID_Z]} color={C3D.warm} speed={0.06} size={0.035} />

      <group ref={avatar} position={[pos.current.x, 0, pos.current.z]} rotation={[0, Math.PI, 0]}>
        <Avatar pose={pose} castShadow={quality === 'HIGH'} />
      </group>

      <DebugHitboxes avatarPos={pos} />
    </>
  )
}
