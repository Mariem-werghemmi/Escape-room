import { useFrame } from '@react-three/fiber'
import { forwardRef, useRef, type MutableRefObject } from 'react'
import * as THREE from 'three'
import { C3D } from '../theme'

/**
 * Pose de l'avatar : valeurs continues pilotées par le gameplay ou par les cinématiques (GSAP).
 * Toutes les animations sont procédurales (équivalent d'un Animator à blend tree).
 */
export interface AvatarPose {
  /** 0..1 — vitesse de marche (cycle jambes / bras) */
  walk: number
  /** 0..1 — bras droit tendu vers un panneau de contrôle */
  reach: number
  /** 0..1 — mains sur le clavier, frappe */
  typing: number
  /** 0..1 — jambes repliées (saut) */
  jump: number
  /** 0..1 — sursaut (épaules relevées, bras écartés) */
  startle: number
  /** Rotation de la tête (rad) */
  headYaw: number
  headPitch: number
  /** Torsion du buste (rad) */
  torsoYaw: number
  /** Échelle globale (téléportation) */
  scale: number
}

export const makePose = (): AvatarPose => ({
  walk: 0,
  reach: 0,
  typing: 0,
  jump: 0,
  startle: 0,
  headYaw: 0,
  headPitch: 0,
  torsoYaw: 0,
  scale: 1,
})

interface AvatarProps {
  pose: MutableRefObject<AvatarPose>
  castShadow?: boolean
}

const lerp = THREE.MathUtils.lerp

/** Matériaux partagés (créés une fois). */
const M = {
  jacket: new THREE.MeshStandardMaterial({ color: '#262624', roughness: 0.75, metalness: 0.05 }),
  jacketTrim: new THREE.MeshStandardMaterial({ color: '#3a3a37', roughness: 0.6 }),
  pants: new THREE.MeshStandardMaterial({ color: '#1b1b1a', roughness: 0.85 }),
  shoe: new THREE.MeshStandardMaterial({ color: '#f1f0ea', roughness: 0.5 }),
  sole: new THREE.MeshStandardMaterial({ color: '#2a2a28', roughness: 0.7 }),
  skin: new THREE.MeshStandardMaterial({ color: C3D.skin, roughness: 0.65 }),
  hair: new THREE.MeshStandardMaterial({ color: C3D.hair, roughness: 0.9 }),
  frame: new THREE.MeshStandardMaterial({ color: '#111110', roughness: 0.3, metalness: 0.6 }),
  lens: new THREE.MeshStandardMaterial({ color: '#0b1520', emissive: C3D.blueLight, emissiveIntensity: 0.9, roughness: 0.1, metalness: 0.3 }),
  headset: new THREE.MeshStandardMaterial({ color: '#2a2a28', roughness: 0.4, metalness: 0.5 }),
  copper: new THREE.MeshStandardMaterial({ color: C3D.copper, roughness: 0.35, metalness: 0.8 }),
  bag: new THREE.MeshStandardMaterial({ color: '#33332f', roughness: 0.8 }),
  badge: new THREE.MeshStandardMaterial({ color: '#f1f0ea', roughness: 0.5 }),
  amberScreen: new THREE.MeshStandardMaterial({ color: '#2a1a08', emissive: C3D.amber, emissiveIntensity: 1.2, toneMapped: false }),
  eye: new THREE.MeshStandardMaterial({ color: '#141413', roughness: 0.2 }),
}

/**
 * Analyste en cybersécurité : veste à capuche, lunettes AR, casque-micro, sac, badge,
 * tablette au poignet. Squelette articulé : hanches, genoux, épaules, coudes, cou.
 */
export const Avatar = forwardRef<THREE.Group, AvatarProps>(function Avatar({ pose, castShadow = true }, ref) {
  const root = useRef<THREE.Group>(null)
  const hips = useRef<THREE.Group>(null)
  const upper = useRef<THREE.Group>(null)
  const head = useRef<THREE.Group>(null)
  const thighL = useRef<THREE.Group>(null)
  const thighR = useRef<THREE.Group>(null)
  const kneeL = useRef<THREE.Group>(null)
  const kneeR = useRef<THREE.Group>(null)
  const shL = useRef<THREE.Group>(null)
  const shR = useRef<THREE.Group>(null)
  const elL = useRef<THREE.Group>(null)
  const elR = useRef<THREE.Group>(null)
  const phase = useRef(0)

  useFrame((state, dt) => {
    const p = pose.current
    const t = state.clock.elapsedTime
    const w = Math.min(1, p.walk)
    phase.current += dt * 8.5 * Math.max(w, 0.0001)
    const s = Math.sin(phase.current)
    const c = Math.cos(phase.current)

    // Jambes : balancier + flexion du genou quand la jambe passe derrière
    const thighSwing = s * 0.55 * w
    const jumpTuck = p.jump
    if (thighL.current) thighL.current.rotation.x = lerp(-thighSwing, -0.95, jumpTuck)
    if (thighR.current) thighR.current.rotation.x = lerp(thighSwing, -0.6, jumpTuck)
    if (kneeL.current) kneeL.current.rotation.x = lerp(Math.max(0, -c) * 0.9 * w + 0.05, 1.5, jumpTuck)
    if (kneeR.current) kneeR.current.rotation.x = lerp(Math.max(0, c) * 0.9 * w + 0.05, 1.1, jumpTuck)

    // Bras : opposés aux jambes, puis postures (frappe, tendre le bras, saut, sursaut)
    const armSwing = s * 0.45 * w
    let lx = armSwing
    let rx = -armSwing
    let lel = -0.25 - 0.2 * w
    let rel = -0.25 - 0.2 * w
    lx = lerp(lx, -0.95, p.typing)
    rx = lerp(rx, -0.95, p.typing)
    lel = lerp(lel, -0.9 + Math.sin(t * 22) * 0.06 * p.typing, p.typing)
    rel = lerp(rel, -0.9 + Math.sin(t * 19 + 1) * 0.06 * p.typing, p.typing)
    rx = lerp(rx, -1.5, p.reach)
    rel = lerp(rel, -0.12, p.reach)
    lx = lerp(lx, -0.5, jumpTuck * 0.8)
    rx = lerp(rx, -0.5, jumpTuck * 0.8 * (1 - p.reach))
    if (shL.current) {
      shL.current.rotation.x = lx
      shL.current.rotation.z = -0.08 - p.startle * 0.7
    }
    if (shR.current) {
      shR.current.rotation.x = rx
      shR.current.rotation.z = 0.08 + p.startle * 0.7
    }
    if (elL.current) elL.current.rotation.x = lel - p.startle * 0.5
    if (elR.current) elR.current.rotation.x = rel - p.startle * 0.5

    // Bassin : rebond de marche, respiration, abaissement en frappe
    if (hips.current) {
      hips.current.position.y = 0.95 + Math.abs(s) * 0.045 * w + Math.sin(t * 1.8) * 0.006 - p.jump * 0.12 + p.startle * 0.05
    }
    if (upper.current) {
      upper.current.rotation.y = p.torsoYaw + s * 0.06 * w
      upper.current.rotation.x = 0.04 * w + 0.12 * p.typing - 0.08 * p.startle
    }
    if (head.current) {
      head.current.rotation.y = p.headYaw
      head.current.rotation.x = p.headPitch + 0.18 * p.typing - 0.15 * p.startle
    }
    if (root.current) {
      const k = Math.max(0.001, p.scale)
      root.current.scale.setScalar(k)
      root.current.visible = k > 0.01
    }
  })

  const cs = castShadow
  const leg = (side: 1 | -1) => (
    <group ref={side === -1 ? thighL : thighR} position={[0.1 * side, 0, 0]}>
      <mesh position={[0, -0.22, 0]} material={M.pants} castShadow={cs}>
        <capsuleGeometry args={[0.075, 0.32, 4, 10]} />
      </mesh>
      <group ref={side === -1 ? kneeL : kneeR} position={[0, -0.45, 0]}>
        <mesh position={[0, -0.21, 0]} material={M.pants} castShadow={cs}>
          <capsuleGeometry args={[0.062, 0.32, 4, 10]} />
        </mesh>
        {/* Baskets claires, semelle sombre */}
        <mesh position={[0, -0.45, 0.05]} material={M.shoe} castShadow={cs}>
          <boxGeometry args={[0.11, 0.08, 0.27]} />
        </mesh>
        <mesh position={[0, -0.49, 0.05]} material={M.sole}>
          <boxGeometry args={[0.115, 0.025, 0.28]} />
        </mesh>
      </group>
    </group>
  )

  const arm = (side: 1 | -1) => (
    <group ref={side === -1 ? shL : shR} position={[0.24 * side, 0.52, 0]}>
      <mesh position={[0, -0.15, 0]} material={M.jacket} castShadow={cs}>
        <capsuleGeometry args={[0.06, 0.2, 4, 8]} />
      </mesh>
      <group ref={side === -1 ? elL : elR} position={[0, -0.3, 0]}>
        <mesh position={[0, -0.13, 0]} material={M.jacket} castShadow={cs}>
          <capsuleGeometry args={[0.052, 0.18, 4, 8]} />
        </mesh>
        <mesh position={[0, -0.26, 0]} material={M.jacketTrim}>
          <cylinderGeometry args={[0.056, 0.056, 0.04, 10]} />
        </mesh>
        <mesh position={[0, -0.33, 0.01]} material={M.skin} castShadow={cs}>
          <boxGeometry args={[0.07, 0.1, 0.04]} />
        </mesh>
        {side === -1 && (
          // Tablette de poignet (outil d'analyse)
          <group position={[0, -0.2, 0.055]}>
            <mesh material={M.frame}>
              <boxGeometry args={[0.08, 0.1, 0.015]} />
            </mesh>
            <mesh position={[0, 0, 0.009]} material={M.amberScreen}>
              <planeGeometry args={[0.065, 0.085]} />
            </mesh>
          </group>
        )}
      </group>
    </group>
  )

  return (
    <group ref={ref}>
      <group ref={root}>
        <group ref={hips} position={[0, 0.95, 0]}>
          {leg(-1)}
          {leg(1)}
          {/* Ceinture */}
          <mesh position={[0, 0.02, 0]} material={M.sole}>
            <cylinderGeometry args={[0.17, 0.17, 0.05, 16]} />
          </mesh>
          <group ref={upper}>
            {/* Veste : buste + bas évasé */}
            <mesh position={[0, 0.3, 0]} scale={[1, 1, 0.66]} material={M.jacket} castShadow={cs}>
              <capsuleGeometry args={[0.19, 0.32, 6, 16]} />
            </mesh>
            <mesh position={[0, 0.07, 0]} scale={[1, 1, 0.72]} material={M.jacket} castShadow={cs}>
              <cylinderGeometry args={[0.2, 0.22, 0.16, 16]} />
            </mesh>
            {/* Fermeture éclair + col */}
            <mesh position={[0, 0.3, 0.128]} material={M.jacketTrim}>
              <boxGeometry args={[0.018, 0.5, 0.01]} />
            </mesh>
            <mesh position={[0, 0.58, 0]} rotation={[Math.PI / 2, 0, 0]} material={M.jacketTrim}>
              <torusGeometry args={[0.09, 0.03, 8, 20]} />
            </mesh>
            {/* Capuche rabattue */}
            <mesh position={[0, 0.57, -0.1]} rotation={[0.5, 0, 0]} scale={[1, 0.6, 1]} material={M.jacket}>
              <sphereGeometry args={[0.15, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
            </mesh>
            {/* Badge d'accès */}
            <group position={[-0.1, 0.38, 0.13]}>
              <mesh material={M.badge}>
                <boxGeometry args={[0.07, 0.09, 0.006]} />
              </mesh>
              <mesh position={[0, 0.03, 0.004]} material={M.copper}>
                <boxGeometry args={[0.07, 0.018, 0.004]} />
              </mesh>
            </group>
            {/* Sac à dos (ordinateur portable) */}
            <mesh position={[0, 0.32, -0.17]} material={M.bag} castShadow={cs}>
              <boxGeometry args={[0.3, 0.38, 0.12]} />
            </mesh>
            <mesh position={[0, 0.42, -0.235]} material={M.copper}>
              <boxGeometry args={[0.2, 0.012, 0.01]} />
            </mesh>
            {arm(-1)}
            {arm(1)}
            {/* Tête */}
            <group ref={head} position={[0, 0.69, 0]}>
              <mesh position={[0, -0.05, 0]} material={M.skin}>
                <cylinderGeometry args={[0.045, 0.05, 0.08, 10]} />
              </mesh>
              <mesh position={[0, 0.07, 0]} scale={[0.92, 1.05, 1]} material={M.skin} castShadow={cs}>
                <sphereGeometry args={[0.115, 24, 18]} />
              </mesh>
              {/* Cheveux courts */}
              <mesh position={[0, 0.1, -0.012]} scale={[0.96, 0.95, 1.02]} material={M.hair}>
                <sphereGeometry args={[0.118, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
              </mesh>
              {/* Yeux + lunettes AR */}
              {[-0.04, 0.04].map((x) => (
                <mesh key={x} position={[x, 0.08, 0.103]} material={M.eye}>
                  <sphereGeometry args={[0.011, 8, 6]} />
                </mesh>
              ))}
              <mesh position={[0, 0.085, 0.112]} material={M.frame}>
                <boxGeometry args={[0.19, 0.012, 0.012]} />
              </mesh>
              <mesh position={[0, 0.078, 0.118]} material={M.lens}>
                <boxGeometry args={[0.17, 0.035, 0.004]} />
              </mesh>
              {/* Casque-micro */}
              <mesh position={[0, 0.09, 0]} rotation={[0, 0, 0]} material={M.headset}>
                <torusGeometry args={[0.125, 0.012, 6, 24, Math.PI]} />
              </mesh>
              {[-1, 1].map((sd) => (
                <mesh key={sd} position={[0.122 * sd, 0.06, 0]} rotation={[0, 0, Math.PI / 2]} material={M.headset}>
                  <cylinderGeometry args={[0.04, 0.04, 0.03, 14]} />
                </mesh>
              ))}
              <mesh position={[0.1, 0.0, 0.07]} rotation={[0, -0.9, 0.2]} material={M.headset}>
                <boxGeometry args={[0.012, 0.012, 0.12]} />
              </mesh>
              <mesh position={[0.055, -0.005, 0.115]} material={M.copper}>
                <sphereGeometry args={[0.014, 8, 6]} />
              </mesh>
            </group>
          </group>
        </group>
      </group>
    </group>
  )
})
