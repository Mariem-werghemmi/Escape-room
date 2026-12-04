import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { audio } from '../audio/audio'
import { BREACH_CONFIG } from '../breach.config'
import { Avatar, makePose } from '../components/Avatar'
import { useTextTexture } from '../components/canvasText'
import { Door } from '../components/Door'
import { Banner, Bench, Column, DisplayCase, DomeAndChandelier, HoloGlobe, Kiosk, MarbleFloor, Plant, TRexSkeleton, WingedStatue, WorldMapScreen } from '../components/MuseumProps'
import { Particles } from '../components/Particles'
import { SceneEnvironment } from '../components/SceneEnvironment'
import { Visitors } from '../components/Visitors'
import { useBreach } from '../state/store'
import { C3D } from '../theme'

const CFG = BREACH_CONFIG.lobby
const R = 13
/** Porte du couloir de sécurité, sur le côté est de l'atrium */
const DOOR = new THREE.Vector3(10.6, 0, 4.2)
const DOOR_ROT = Math.atan2(-DOOR.x, -DOOR.z) // face au centre de l’atrium
const AVATAR_START = new THREE.Vector3(2.6, 0, 6.6)
const HOLO = new THREE.Vector3(-0.6, 0, 2.6)
/** Durée de la présentation de l'atrium (s) */
const TOUR = 5

/** Atrium : colonnade circulaire, balcon, coupole, bannières. */
function Atrium() {
  const cols = useMemo(() => Array.from({ length: 16 }, (_, i) => (i / 16) * Math.PI * 2), [])
  return (
    <group>
      <MarbleFloor radius={R + 1} />
      {/* Mur extérieur en pierre claire */}
      <mesh position={[0, 6, 0]}>
        <cylinderGeometry args={[R + 1, R + 1, 12, 64, 1, true]} />
        <meshStandardMaterial color={C3D.stoneWarm} roughness={0.8} side={THREE.BackSide} />
      </mesh>
      {cols.map((a, i) => {
        // Laisser libre l'ouverture de la porte du couloir
        const x = Math.cos(a) * (R - 1.6)
        const z = Math.sin(a) * (R - 1.6)
        if (Math.hypot(x - DOOR.x, z - DOOR.z) < 2.2) return null
        return <Column key={i} position={[x, 0, z]} height={5.2} radius={0.36} />
      })}
      {/* Balcon de l'étage, bandeau lumineux chaud dessous */}
      <mesh position={[0, 5.35, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[R - 2.3, R + 1, 96]} />
        <meshStandardMaterial color={C3D.stone} roughness={0.6} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 5.2, 0]}>
        <cylinderGeometry args={[R - 2.3, R - 2.3, 0.3, 96, 1, true]} />
        <meshStandardMaterial color={C3D.stoneWarm} roughness={0.6} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 5.04, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[R - 2.32, 0.035, 8, 160]} />
        <meshStandardMaterial color={C3D.warm} emissive={C3D.warm} emissiveIntensity={2.4} toneMapped={false} />
      </mesh>
      {/* Garde-corps vitré */}
      <mesh position={[0, 5.85, 0]}>
        <cylinderGeometry args={[R - 2.3, R - 2.3, 0.9, 96, 1, true]} />
        <meshStandardMaterial color="#c9d6e2" transparent opacity={0.16} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <mesh position={[0, 6.3, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[R - 2.3, 0.03, 6, 160]} />
        <meshStandardMaterial color={C3D.copper} metalness={0.8} roughness={0.3} />
      </mesh>
      {/* Plafond */}
      <mesh position={[0, 10, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <ringGeometry args={[7, R + 1, 96]} />
        <meshStandardMaterial color={C3D.stone} roughness={0.7} side={THREE.DoubleSide} />
      </mesh>
      <DomeAndChandelier y={10} radius={7} />
      <Banner position={[-4.6, 7.3, -9.6]} rotationY={0.35} height={4.8} />
      <Banner position={[4.6, 7.3, -9.6]} rotationY={-0.35} height={4.8} />
    </group>
  )
}

export default function LobbyScene() {
  const dialogueDone = useBreach((s) => s.dialogueDone)
  const quality = useBreach((s) => s.quality)
  const avatar = useRef<THREE.Group>(null)
  const pose = useRef(makePose())
  const open = useRef(0)
  const glow = useRef(0.15)
  const tDone = useRef<number | null>(null)
  const advanced = useRef(false)
  const lookAt = useRef(new THREE.Vector3(-0.5, 2.6, 0))
  const lastStep = useRef(0)
  const tourStart = useRef<number | null>(null)
  const sign = useTextTexture(['COULOIR DE SÉCURITÉ'], { width: 1024, height: 128, font: "600 64px 'Inter Variable', sans-serif", color: '#f1f0ea', background: '#1e1e1c' })

  useFrame((s, dt) => {
    const t = s.clock.elapsedTime
    const cam = s.camera
    const a = avatar.current
    if (!a) return
    const faceHolo = Math.atan2(HOLO.x - a.position.x, HOLO.z - a.position.z)

    if (!dialogueDone) {
      // Présentation de l'intérieur : la caméra balaie l'atrium et ses visiteurs, puis direction le couloir
      if (tourStart.current === null) {
        tourStart.current = t
        useBreach.getState().setPrompt('Direction : le couloir de sécurité')
      }
      const k = Math.min(1, (t - tourStart.current) / TOUR)
      const ang = THREE.MathUtils.lerp(0.55, -0.35, THREE.MathUtils.smoothstep(k, 0, 1))
      a.rotation.y = faceHolo
      cam.position.lerp(new THREE.Vector3(Math.sin(ang) * 9.4, 2.8, Math.cos(ang) * 9.4), 1 - Math.exp(-dt * 2))
      lookAt.current.lerp(new THREE.Vector3(THREE.MathUtils.lerp(-3, 4, k), 2.2, THREE.MathUtils.lerp(-3, -1, k)), 1 - Math.exp(-dt * 2))
      cam.lookAt(lookAt.current)
      if (k >= 1) useBreach.getState().setDialogueDone()
      return
    }

    // Fin du dialogue : la porte s'illumine et s'ouvre, l'avatar fait quelques pas vers elle
    if (tDone.current === null) {
      tDone.current = t
      audio.door()
    }
    const e = t - tDone.current
    glow.current = Math.min(1, e / 0.5)
    open.current = Math.min(1, Math.max(0, (e - 0.3) / CFG.doorOpenDuration))
    const toDoor = Math.atan2(DOOR.x - AVATAR_START.x, DOOR.z - AVATAR_START.z)
    const turn = Math.min(1, e / 0.5)
    a.rotation.y = THREE.MathUtils.lerp(faceHolo, toDoor, turn)
    const walkStart = 0.5
    const w = Math.min(1, Math.max(0, (e - walkStart) / CFG.walkToCorridor))
    const target = AVATAR_START.clone().lerp(DOOR, 0.45)
    a.position.lerpVectors(AVATAR_START, target, THREE.MathUtils.smoothstep(w, 0, 1))
    pose.current.walk = w > 0 && w < 1 ? 1 : 0
    if (pose.current.walk && t - lastStep.current > 0.36) {
      lastStep.current = t
      audio.step()
    }
    cam.position.lerp(new THREE.Vector3(a.position.x - 3.5, 2.6, a.position.z + 4.5), 1 - Math.exp(-dt * 2))
    lookAt.current.lerp(new THREE.Vector3(DOOR.x, 2, DOOR.z), 1 - Math.exp(-dt * 2))
    cam.lookAt(lookAt.current)

    if (!advanced.current && w >= 1) {
      advanced.current = true
      useBreach.getState().fadeAdvance('CORRIDOR')
    }
  })

  return (
    <>
      <color attach="background" args={['#14130f']} />
      <fog attach="fog" args={['#14130f', 18, 46]} />
      <SceneEnvironment />
      <ambientLight intensity={0.45} color="#d8cbb4" />
      <hemisphereLight args={['#fff1dc', '#3b342a', 0.5]} />
      {/* Lumière zénithale de la coupole + projecteurs muséographiques chauds */}
      <spotLight position={[0, 9.5, 0]} angle={0.75} penumbra={0.8} intensity={380} distance={30} color={C3D.warmWhite} castShadow={quality === 'HIGH'} shadow-mapSize={[1024, 1024]} />
      <spotLight position={[0, 9, 4]} angle={0.35} penumbra={0.7} intensity={240} distance={20} color={C3D.warm} target-position={[0, 0, -3]} />
      <pointLight position={[-8, 3.5, 0]} intensity={20} distance={9} color={C3D.warm} />
      <pointLight position={[8, 4, -2]} intensity={16} distance={9} color={C3D.blueLight} />

      <Atrium />
      <TRexSkeleton position={[0.5, 0, -4.2]} rotationY={0.25} />
      <WingedStatue position={[-8.2, 0, 1.5]} rotationY={0.9} />
      <HoloGlobe position={[8.2, 0, -3.2]} radius={1.3} />
      <WorldMapScreen position={[-9.4, 3.1, -5]} rotationY={0.9} width={5.2} />
      <DisplayCase position={[8.6, 0, 1.2]} />
      <Kiosk position={[-4.5, 0, 4.5]} rotationY={0.6} />
      <Kiosk position={[-2, 0, -0.5]} rotationY={0.2} />
      <Kiosk position={[5.2, 0, -0.5]} rotationY={-0.5} />
      <Bench position={[4.8, 0, 7.4]} rotationY={-0.4} />
      <Bench position={[-6.4, 0, 6.6]} rotationY={0.7} />
      <Plant position={[-10, 0, -1.8]} scale={1.4} />
      <Plant position={[-5.6, 0, -8.4]} scale={1.2} />
      <Plant position={[9.6, 0, 6.6]} scale={1.3} />
      <Plant position={[6.4, 0, -8.6]} scale={1.2} />

      {/* Porte du couloir de sécurité */}
      <group position={DOOR} rotation={[0, DOOR_ROT, 0]}>
        <mesh position={[0, 2.6, -0.3]}>
          <boxGeometry args={[4.2, 5.2, 0.4]} />
          <meshStandardMaterial color={C3D.stoneWarm} roughness={0.7} />
        </mesh>
        <Door width={2.4} height={3.6} openRef={open} glowRef={glow} color={C3D.blueLight} />
        <mesh position={[0, 4.15, 0.05]}>
          <planeGeometry args={[2.6, 0.32]} />
          <meshBasicMaterial map={sign} />
        </mesh>
      </group>

      {/* Le musée est encore vivant : visiteurs */}
      <Visitors />

      <Particles count={160} area={[24, 9, 24]} center={[0, 4.5, 0]} color={C3D.warm} speed={0.05} size={0.03} />

      <group ref={avatar} position={AVATAR_START}>
        <Avatar pose={pose} castShadow={quality === 'HIGH'} />
      </group>
    </>
  )
}
