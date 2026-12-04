import { Stars } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { audio } from '../audio/audio'
import { BREACH_CONFIG } from '../breach.config'
import { Avatar, makePose } from '../components/Avatar'
import { useTextTexture } from '../components/canvasText'
import { Door } from '../components/Door'
import { Banner, Column, Plant } from '../components/MuseumProps'
import { Particles } from '../components/Particles'
import { SceneEnvironment } from '../components/SceneEnvironment'
import { useBreach } from '../state/store'
import { C3D } from '../theme'

const CFG = BREACH_CONFIG.exterior
const DOOR_Z = -0.72
const AVATAR_END = 0.05

/** Façade néoclassique contemporaine : marches, colonnade, entablement gravé, fronton, ailes vitrées. */
function Facade({ openRef, glowRef }: { openRef: React.MutableRefObject<number>; glowRef: React.MutableRefObject<number> }) {
  const name = useTextTexture(['HUMANITY MUSEUM'], { width: 2048, height: 256, font: "600 150px 'Inter Variable', Inter, sans-serif", color: '#2a2a28' })
  const sub = useTextTexture(['MUSÉE DE LA MÉMOIRE HUMAINE'], { width: 2048, height: 160, font: "500 84px 'Inter Variable', Inter, sans-serif", color: '#55554f' })
  const pediment = useMemo(() => {
    const s = new THREE.Shape()
    s.moveTo(-8.6, 0)
    s.lineTo(8.6, 0)
    s.lineTo(0, 2.4)
    s.closePath()
    return new THREE.ExtrudeGeometry(s, { depth: 1.2, bevelEnabled: false })
  }, [])
  const stone = <meshStandardMaterial color={C3D.stone} roughness={0.6} />
  const columnsX = [-7.2, -5.2, -3.2, -1.2, 1.2, 3.2, 5.2, 7.2]

  return (
    <group>
      {/* Marches */}
      {[0, 1, 2, 3].map((i) => (
        <mesh key={i} position={[0, 0.11 + i * 0.22, 2.6 - i * 0.45]} receiveShadow castShadow>
          <boxGeometry args={[18 - i * 0.4, 0.22, 1.2]} />
          {stone}
        </mesh>
      ))}
      {/* Podium */}
      <mesh position={[0, 0.45, -2.6]} receiveShadow>
        <boxGeometry args={[18, 0.9, 6.4]} />
        {stone}
      </mesh>
      {/* Mur de fond avec vitrage chaud */}
      <mesh position={[0, 4.9, -1.0]} receiveShadow>
        <boxGeometry args={[16, 8.2, 0.5]} />
        <meshStandardMaterial color={C3D.stoneWarm} roughness={0.7} />
      </mesh>
      {[-5.2, 5.2].map((x) => (
        <mesh key={x} position={[x, 4.4, -0.74]}>
          <planeGeometry args={[3.2, 6]} />
          <meshStandardMaterial color="#2b2418" emissive={C3D.warm} emissiveIntensity={0.55} roughness={0.15} metalness={0.4} />
        </mesh>
      ))}
      {/* Colonnade */}
      {columnsX.map((x) => (
        <Column key={x} position={[x, 0.9, 0.6]} height={7.4} radius={0.38} />
      ))}
      {/* Entablement gravé */}
      <mesh position={[0, 8.75, -1.2]} castShadow>
        <boxGeometry args={[17.4, 1.4, 4.6]} />
        {stone}
      </mesh>
      <mesh position={[0, 8.85, 1.12]}>
        <planeGeometry args={[9, 1.12]} />
        <meshBasicMaterial map={name} transparent />
      </mesh>
      <mesh position={[0, 8.28, 1.12]}>
        <planeGeometry args={[6.5, 0.5]} />
        <meshBasicMaterial map={sub} transparent />
      </mesh>
      <mesh geometry={pediment} position={[0, 9.45, -0.1]} castShadow>
        <meshStandardMaterial color={C3D.stone} roughness={0.6} />
      </mesh>
      {/* Ailes modernes vitrées */}
      {[-1, 1].map((s) => (
        <group key={s} position={[s * 14, 0, -4]}>
          <mesh position={[0, 4, 0]} castShadow receiveShadow>
            <boxGeometry args={[10, 8, 8]} />
            <meshStandardMaterial color="#1e1e1c" roughness={0.35} metalness={0.6} />
          </mesh>
          {Array.from({ length: 5 }, (_, i) => (
            <mesh key={i} position={[-4 + i * 2, 4, 4.01]}>
              <planeGeometry args={[1.6, 7]} />
              <meshStandardMaterial color="#2b2418" emissive={C3D.warm} emissiveIntensity={0.25 + ((i * 7) % 3) * 0.12} roughness={0.15} metalness={0.4} />
            </mesh>
          ))}
        </group>
      ))}
      {/* Porte d'entrée vitrée */}
      <group position={[0, 0.9, DOOR_Z]}>
        <Door width={2.6} height={4} openRef={openRef} glowRef={glowRef} color={C3D.warm} />
      </group>
      {/* Bannières entre les colonnes */}
      <Banner position={[-4.2, 5.2, 0.9]} height={4.6} />
      <Banner position={[4.2, 5.2, 0.9]} height={4.6} />
    </group>
  )
}

export default function ExteriorScene() {
  const state = useBreach((s) => s.state)
  const quality = useBreach((s) => s.quality)
  const avatar = useRef<THREE.Group>(null)
  const pose = useRef(makePose())
  const open = useRef(0)
  const glow = useRef(0.4)
  const t0 = useRef<number | null>(null)
  const doorSound = useRef(false)
  const done = useRef(false)
  const lookAt = useRef(new THREE.Vector3(0, 4, 0))
  const lastStep = useRef(0)
  const scanBar = useRef<THREE.Mesh>(null)

  useFrame((s, dt) => {
    const cam = s.camera
    const t = s.clock.elapsedTime
    const a = avatar.current
    if (!a) return

    if (state === 'EXTERIOR_ALERT') {
      // Travelling lent vers la façade
      const k = Math.min(1, t / 14)
      cam.position.set(THREE.MathUtils.lerp(6, 2.2, k), THREE.MathUtils.lerp(2.4, 3.2, k), THREE.MathUtils.lerp(18, 13, k))
      lookAt.current.set(0, 4.2, 0)
      cam.lookAt(lookAt.current)
      pose.current.walk = 0
      return
    }

    // Reconnaissance faciale (simulée) : gros plan sur le visage, barre de scan lumineuse
    const verified = useBreach.getState().entryVerified
    if (scanBar.current) {
      scanBar.current.visible = !verified
      scanBar.current.position.set(a.position.x, a.position.y + 1.62 + Math.sin(t * 3.2) * 0.17, a.position.z - 0.2)
    }
    if (!verified) {
      pose.current.walk = 0
      const face = new THREE.Vector3(a.position.x, a.position.y + 1.66, a.position.z)
      cam.position.lerp(new THREE.Vector3(face.x + 0.12, face.y + 0.02, face.z - 1.05), 1 - Math.exp(-dt * 3))
      lookAt.current.lerp(face, 1 - Math.exp(-dt * 4))
      cam.lookAt(lookAt.current)
      return
    }

    // EXTERIOR_ENTERING : identité vérifiée → 4 à 5 pas jusqu'à la porte, qui s'ouvre
    if (t0.current === null) t0.current = t
    const e = t - t0.current
    const walk = Math.min(1, e / CFG.walkDuration)
    a.position.z = THREE.MathUtils.lerp(CFG.avatarStartZ, AVATAR_END, THREE.MathUtils.smoothstep(walk, 0, 1))
    // Monter les marches : la hauteur suit le profil des marches
    a.position.y = THREE.MathUtils.clamp((2.9 - a.position.z) / 0.45, 0, 4) * 0.22
    pose.current.walk = walk < 1 ? 1 : Math.max(0, pose.current.walk - dt * 3)
    if (walk < 1 && t - lastStep.current > 0.36) {
      lastStep.current = t
      audio.step()
    }
    if (e > CFG.walkDuration * 0.35) {
      if (!doorSound.current) {
        doorSound.current = true
        audio.door()
      }
      open.current = Math.min(1, (e - CFG.walkDuration * 0.35) / CFG.doorOpenDuration)
      glow.current = 1
    }
    const target = new THREE.Vector3(1.4, a.position.y + 2.4, a.position.z + 4.6)
    cam.position.lerp(target, 1 - Math.exp(-dt * 2.5))
    lookAt.current.lerp(new THREE.Vector3(0, a.position.y + 1.8, a.position.z - 3), 1 - Math.exp(-dt * 3))
    cam.lookAt(lookAt.current)

    if (!done.current && e > CFG.walkDuration + 0.3) {
      done.current = true
      useBreach.getState().fadeAdvance('LOBBY_DIALOGUE')
    }
  })

  return (
    <>
      <color attach="background" args={['#0b0c12']} />
      <fog attach="fog" args={['#0b0c12', 22, 70]} />
      <SceneEnvironment alert={0.4} />
      <Stars radius={90} depth={40} count={quality === 'LOW' ? 1200 : 3000} factor={3} saturation={0} fade speed={0.3} />
      <ambientLight intensity={0.35} color="#9fb3cc" />
      <hemisphereLight args={['#5f7799', '#1b1712', 0.45]} />
      {/* Éclairage architectural chaud (projecteurs au sol vers la façade) */}
      <spotLight position={[0, 1, 12]} angle={0.55} penumbra={0.9} intensity={420} distance={40} color={C3D.warm} castShadow={quality === 'HIGH'} shadow-mapSize={[1024, 1024]} target-position={[0, 5, 0]} />
      <spotLight position={[-9, 0.5, 6]} angle={0.6} penumbra={1} intensity={180} distance={30} color={C3D.warm} />
      <spotLight position={[9, 0.5, 6]} angle={0.6} penumbra={1} intensity={180} distance={30} color={C3D.warm} />
      <pointLight position={[0, 3, 1.2]} intensity={30} distance={10} color={C3D.warmWhite} />
      {/* Scanner d'identité : barre lumineuse qui balaie le visage */}
      <mesh ref={scanBar} visible={false}>
        <boxGeometry args={[0.42, 0.012, 0.012]} />
        <meshBasicMaterial color={C3D.blueLight} toneMapped={false} />
      </mesh>

      {/* Esplanade en pierre */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[120, 120]} />
        <meshStandardMaterial color="#3d3a35" roughness={0.75} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 8]}>
        <planeGeometry args={[4, 12]} />
        <meshStandardMaterial color="#5a564e" roughness={0.6} />
      </mesh>

      <Facade openRef={open} glowRef={glow} />
      <Plant position={[-3, 0.9, 1.8]} scale={1.2} />
      <Plant position={[3, 0.9, 1.8]} scale={1.2} />
      <Particles count={120} area={[30, 10, 20]} center={[0, 5, 4]} color={C3D.warm} speed={0.05} size={0.04} />

      <group ref={avatar} position={[0, 0, CFG.avatarStartZ]} rotation={[0, Math.PI, 0]}>
        <Avatar pose={pose} castShadow={quality === 'HIGH'} />
      </group>
    </>
  )
}
