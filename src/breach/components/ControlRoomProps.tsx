import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type MutableRefObject } from 'react'
import * as THREE from 'three'
import { STATIONS } from '../ctf/core/registry'
import { isStationUnlocked } from '../state/machine'
import { gameNow, useBreach } from '../state/store'
import { STATION_FRAMES, type StationFrame } from '../scenes/controlLayout'
import { C3D } from '../theme'
import { makeTextTexture, useTextTexture } from './canvasText'

// ——— Poste informatique ———

type StationStatus = 'locked' | 'ready' | 'solved'

/** Éclats de particules (cadenas brisé, visage de MNEMOS…). */
export function Burst({ at, start, color, count = 60, speed = 2.2, life = 1.2 }: { at: THREE.Vector3; start: number; color: string; count?: number; speed?: number; life?: number }) {
  const ref = useRef<THREE.Points>(null)
  const { pos, vel } = useMemo(() => {
    const pos = new Float32Array(count * 3)
    const vel = Array.from({ length: count }, () => new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.4 + Math.random() * 0.8)))
    return { pos, vel }
  }, [count, speed])
  useFrame(() => {
    const p = ref.current
    if (!p) return
    const e = gameNow() - start
    const arr = p.geometry.attributes.position.array as Float32Array
    for (let i = 0; i < count; i++) {
      arr[i * 3] = at.x + vel[i].x * e
      arr[i * 3 + 1] = at.y + vel[i].y * e - 1.2 * e * e
      arr[i * 3 + 2] = at.z + vel[i].z * e
    }
    p.geometry.attributes.position.needsUpdate = true
    const m = p.material as THREE.PointsMaterial
    m.opacity = Math.max(0, 1 - e / life)
    p.visible = e < life
  })
  return (
    <points ref={ref}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[pos, 3]} />
      </bufferGeometry>
      <pointsMaterial color={color} size={0.05} transparent depthWrite={false} toneMapped={false} />
    </points>
  )
}

export function Station({ frame, onUse }: { frame: StationFrame; onUse: (index: number) => void }) {
  const i = frame.index
  const info = STATIONS[i]
  const solved = useBreach((s) => s.control.solved)
  const phase = useBreach((s) => s.control.phase)
  const current = useBreach((s) => s.control.station)
  const unlocked = isStationUnlocked(i, solved)
  const status: StationStatus = solved[i] ? 'solved' : unlocked ? 'ready' : 'locked'
  const inUse = current === i && (phase === 'approach' || phase === 'focus' || phase === 'closing')

  const texLocked = useTextTexture(['VERROUILLÉ', info.code, 'CLÉ REQUISE'], { width: 512, height: 300, color: '#ffb4b4', background: '#0d0d0c', border: '#f26b6b', font: "600 40px 'Inter Variable', sans-serif" })
  const texReady = useTextTexture([info.code, info.title, 'Appuyez sur E'], { width: 512, height: 300, color: '#f1f0ea', background: '#2a1212', border: '#f26b6b', font: "600 38px 'Inter Variable', sans-serif" })
  const reward = useBreach((s) => s.control.inventory[i]) ?? ''
  const texSolved = useTextTexture([info.code, 'TERMINÉ', `${info.rewardLabel} ${reward}`], { width: 512, height: 300, color: '#f1f0ea', background: '#152432', border: '#7fa9d4', font: "600 34px 'Inter Variable', sans-serif" })
  const bigTex = useTextTexture([info.title.toUpperCase(), info.discipline], { width: 1024, height: 512, color: '#f1f0ea', background: '#141413', border: '#3a3a37', font: "600 64px 'Inter Variable', sans-serif" })
  const monitor = useRef<THREE.MeshBasicMaterial>(null)
  const frameMat = useRef<THREE.MeshStandardMaterial>(null)
  const lock = useRef<THREE.Group>(null)
  const beam = useRef<THREE.Mesh>(null)
  const unlockAt = useRef<number | null>(null)
  const wasUnlocked = useRef(unlocked)
  const bootAt = useRef<number | null>(null)

  // Le cadenas se brise quand le poste précédent est résolu
  if (unlocked && !wasUnlocked.current) {
    wasUnlocked.current = true
    unlockAt.current = gameNow()
  }
  if (inUse && bootAt.current === null) bootAt.current = gameNow()
  if (!inUse) bootAt.current = null

  useFrame((s) => {
    const t = s.clock.elapsedTime
    if (monitor.current) {
      monitor.current.map = status === 'locked' ? texLocked : status === 'solved' ? texSolved : texReady
      // Effet de démarrage (flash puis stabilisation)
      const b = bootAt.current !== null ? gameNow() - bootAt.current : 99
      monitor.current.opacity = b < 0.5 ? 0.3 + Math.abs(Math.sin(b * 40)) * 0.7 : 1
    }
    if (frameMat.current) {
      const c = status === 'solved' ? C3D.blueLight : C3D.redLight
      frameMat.current.emissive.set(c)
      frameMat.current.emissiveIntensity = status === 'locked' ? 0.4 : status === 'ready' ? 1.2 + Math.sin(t * 3) * 0.4 : 1
    }
    if (lock.current) {
      const e = unlockAt.current !== null ? gameNow() - unlockAt.current : -1
      lock.current.visible = status === 'locked' || (e >= 0 && e < 0.15)
      lock.current.rotation.y = t * 0.8
      lock.current.position.y = 1.95 + Math.sin(t * 2) * 0.04
    }
    if (beam.current) {
      beam.current.visible = status === 'ready' && !inUse
      ;(beam.current.material as THREE.MeshBasicMaterial).opacity = 0.1 + Math.sin(t * 2) * 0.03
    }
  })

  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    onUse(i)
  }
  const lockWorld = useMemo(() => frame.position.clone().add(new THREE.Vector3(0, 1.95, 0.15).applyAxisAngle(new THREE.Vector3(0, 1, 0), frame.rotationY)), [frame])

  return (
    <group>
      <group position={frame.position} rotation={[0, frame.rotationY, 0]}>
        {/* Bureau */}
        <mesh position={[0, 0.9, 0]} castShadow receiveShadow onClick={click}>
          <boxGeometry args={[1.9, 0.07, 0.85]} />
          <meshStandardMaterial color="#2a2a28" metalness={0.5} roughness={0.35} />
        </mesh>
        <mesh position={[0, 0.45, -0.2]} castShadow>
          <boxGeometry args={[1.7, 0.9, 0.35]} />
          <meshStandardMaterial color="#1e1e1c" metalness={0.4} roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.937, 0.425]}>
          <boxGeometry args={[1.9, 0.012, 0.012]} />
          <meshStandardMaterial ref={frameMat} color="#000" toneMapped={false} />
        </mesh>
        {/* Clavier */}
        <mesh position={[0, 0.95, 0.18]}>
          <boxGeometry args={[0.6, 0.025, 0.2]} />
          <meshStandardMaterial color="#141413" roughness={0.6} />
        </mesh>
        {/* Moniteur */}
        <group position={[0, 1.27, -0.12]}>
          <mesh position={[0, 0, -0.03]} castShadow onClick={click}>
            <boxGeometry args={[0.98, 0.6, 0.04]} />
            <meshStandardMaterial color="#141413" metalness={0.6} roughness={0.3} />
          </mesh>
          <mesh onClick={click}>
            <planeGeometry args={[0.92, 0.54]} />
            <meshBasicMaterial ref={monitor} map={texLocked} transparent toneMapped={false} />
          </mesh>
          <mesh position={[0, -0.36, -0.05]}>
            <boxGeometry args={[0.08, 0.16, 0.06]} />
            <meshStandardMaterial color="#2a2a28" metalness={0.6} />
          </mesh>
        </group>
        {/* Grand écran au-dessus du poste */}
        <group position={[0, 2.75, -0.55]} rotation={[0.08, 0, 0]}>
          <mesh position={[0, 0, -0.04]}>
            <boxGeometry args={[2.5, 1.35, 0.06]} />
            <meshStandardMaterial color="#141413" metalness={0.6} roughness={0.3} />
          </mesh>
          <mesh>
            <planeGeometry args={[2.4, 1.25]} />
            <meshBasicMaterial map={bigTex} toneMapped={false} />
          </mesh>
        </group>
        {/* Cadenas holographique rouge */}
        <group ref={lock} position={[0, 1.95, 0.15]}>
          <mesh position={[0, 0.12, 0]}>
            <torusGeometry args={[0.1, 0.022, 8, 24, Math.PI]} />
            <meshBasicMaterial color={C3D.redLight} transparent opacity={0.85} toneMapped={false} />
          </mesh>
          <mesh>
            <boxGeometry args={[0.28, 0.22, 0.06]} />
            <meshBasicMaterial color={C3D.redLight} transparent opacity={0.55} toneMapped={false} />
          </mesh>
        </group>
        {/* Faisceau lumineux sur le poste actif */}
        <mesh ref={beam} position={[0, 2.6, 0.6]}>
          <cylinderGeometry args={[0.35, 1.1, 5.2, 32, 1, true]} />
          <meshBasicMaterial color={C3D.amber} transparent opacity={0.12} side={THREE.DoubleSide} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
        </mesh>
      </group>
      {unlockAt.current !== null && <Burst at={lockWorld} start={unlockAt.current} color={C3D.redLight} count={80} />}
    </group>
  )
}

// ——— Grand écran holographique (focus) ———

/** Proportions du grand écran (largeur / hauteur). */
export const PANEL_ASPECT = 1.62

/**
 * Rectangle écran (px) du panneau en focus, publié chaque image par la 3D et lu par l'interface DOM
 * qui s'y superpose exactement : le panneau reste un objet de la salle, l'outil reste un vrai DOM.
 */
export const focusOverlay: { rect: { x: number; y: number; w: number; h: number } | null } = { rect: null }

/**
 * Panneau holographique incurvé : rangé dans le moniteur (progress = 0), il s'en détache, s'agrandit et
 * se place face à la caméra (progress = 1) en laissant voir la salle, le bureau et l'épaule de l'avatar.
 */
export function FocusPanel({ frame, progress, current }: { frame: StationFrame; progress: MutableRefObject<number>; current: boolean }) {
  const group = useRef<THREE.Group>(null)
  const screen = useRef<THREE.MeshBasicMaterial>(null)
  const { camera, size } = useThree()
  const info = STATIONS[frame.index]
  const boot = useTextTexture([`${info.code} — ${info.title.toUpperCase()}`, 'Ouverture de la session…'], { width: 1024, height: 632, color: '#ffd7a6', background: '#141413', border: '#f0a04b', font: "600 48px 'Inter Variable', sans-serif" })

  const focusPose = useMemo(() => {
    const dir = frame.focusTarget.clone().sub(frame.focusCam).normalize()
    const distance = 1.15
    const pos = frame.focusCam.clone().addScaledVector(dir, distance)
    const m = new THREE.Matrix4().lookAt(frame.focusCam, pos, new THREE.Vector3(0, 1, 0))
    return { pos, quat: new THREE.Quaternion().setFromRotationMatrix(m), distance }
  }, [frame])

  const bezelGeo = useMemo(() => {
    const radius = 2.2
    const width = 1.05
    const g = new THREE.CylinderGeometry(radius, radius, 1.07, 48, 1, true, Math.PI - width / radius / 2, width / radius)
    g.translate(0, 0, radius)
    return g
  }, [])
  useEffect(() => () => bezelGeo.dispose(), [bezelGeo])
  const corners = useMemo(() => [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], [])

  useFrame(() => {
    const g = group.current
    if (!g) return
    const p = current ? progress.current : 0
    g.visible = p > 0.01
    if (!g.visible) {
      if (current) focusOverlay.rect = null
      return
    }
    const cam = camera as THREE.PerspectiveCamera
    const visH = 2 * focusPose.distance * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))
    const visW = visH * cam.aspect
    // Grand écran : ~84 % de la hauteur, sans dépasser 88 % de la largeur (écrans étroits)
    const focusW = Math.min(0.84 * visH * PANEL_ASPECT, 0.88 * visW)
    const w = THREE.MathUtils.lerp(0.9, focusW, p)
    g.position.lerpVectors(frame.monitorPos, focusPose.pos, p)
    g.quaternion.slerpQuaternions(frame.monitorQuat, focusPose.quat, p)
    g.scale.set(w, w / PANEL_ASPECT, w)
    if (screen.current) screen.current.opacity = Math.min(1, p * 3)
    if (current && p > 0.985) {
      g.updateMatrixWorld()
      corners[0].set(-0.5, 0.5, 0)
      corners[1].set(0.5, 0.5, 0)
      corners[2].set(-0.5, -0.5, 0)
      corners[3].set(0.5, -0.5, 0)
      let minX = Infinity
      let minY = Infinity
      let maxX = -Infinity
      let maxY = -Infinity
      for (const c of corners) {
        c.applyMatrix4(g.matrixWorld).project(cam)
        const x = ((c.x + 1) / 2) * size.width
        const y = ((1 - c.y) / 2) * size.height
        minX = Math.min(minX, x)
        maxX = Math.max(maxX, x)
        minY = Math.min(minY, y)
        maxY = Math.max(maxY, y)
      }
      focusOverlay.rect = { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
    } else if (current) focusOverlay.rect = null
  })

  return (
    <group ref={group} visible={false}>
      <mesh geometry={bezelGeo} position={[0, 0, -0.012]}>
        <meshStandardMaterial color="#141413" emissive={C3D.amber} emissiveIntensity={0.25} metalness={0.6} roughness={0.3} side={THREE.DoubleSide} />
      </mesh>
      <mesh>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial ref={screen} map={boot} transparent toneMapped={false} />
      </mesh>
    </group>
  )
}

// ——— Hologramme central de la mémoire de l'humanité ———

const ARCHIVES = [
  '1969 · Premiers pas sur la Lune',
  '1989 · Naissance du Web',
  '2003 · Génome humain séquencé',
  '2020 · Vaccins à ARN messager',
  '2030 · Solaire majoritaire',
  '2038 · Fusion contrôlée',
  '2041 · Organes imprimés',
  '2046 · Archive universelle',
]

export function MemoryHologram({ restoreRef }: { restoreRef: MutableRefObject<number> }) {
  const solved = useBreach((s) => s.control.solved)
  const g = useRef<THREE.Group>(null)
  const core = useRef<THREE.MeshStandardMaterial>(null)
  const segMats = useRef<THREE.MeshBasicMaterial[]>([])
  const cards = useRef<THREE.Group>(null)
  const textures = useMemo(
    () =>
      STATIONS.map((s, i) =>
        makeTextTexture([s.segment], { width: 512, height: 256, color: '#f1f0ea', font: "600 72px 'Inter Variable', sans-serif", background: `${C3D.domains[i]}55` }),
      ),
    [],
  )
  const cardTex = useMemo(() => ARCHIVES.map((a) => makeTextTexture([a], { width: 1024, height: 160, color: '#f1f0ea', background: '#1e1e1cdd', border: '#7fa9d4', font: "500 54px 'Inter Variable', sans-serif" })), [])
  useEffect(() => () => [...textures, ...cardTex].forEach((t) => t.dispose()), [textures, cardTex])

  const segGeo = useMemo(() => new THREE.CylinderGeometry(1.4, 1.4, 1.6, 32, 1, true, 0, Math.PI / 2 - 0.12), [])
  useEffect(() => () => segGeo.dispose(), [segGeo])

  useFrame((s, dt) => {
    const t = s.clock.elapsedTime
    const r = restoreRef.current
    if (g.current) g.current.rotation.y += dt * (0.15 + r * 0.5)
    segMats.current.forEach((m, i) => {
      const on = solved[i] || r > 0.2
      m.opacity = on ? 0.75 + Math.sin(t * 2 + i) * 0.1 : 0.1
      m.color.set(on ? C3D.domains[i] : '#55554f')
    })
    if (core.current) {
      const n = solved.filter(Boolean).length / 4
      core.current.emissiveIntensity = 0.2 + n * 1.2 + r * 2
    }
    if (cards.current) {
      cards.current.visible = r > 0.05
      cards.current.rotation.y = -t * 0.25
      cards.current.children.forEach((c, i) => {
        const k = THREE.MathUtils.clamp(r * 1.5 - i * 0.06, 0, 1)
        c.scale.setScalar(k)
        c.position.y = 1.4 + Math.sin(t + i) * 0.15 + (i % 3) * 0.35
      })
    }
  })

  return (
    <group>
      <mesh position={[0, 0.25, 0]} receiveShadow>
        <cylinderGeometry args={[1.7, 1.9, 0.5, 64]} />
        <meshStandardMaterial color="#1e1e1c" metalness={0.7} roughness={0.25} />
      </mesh>
      <mesh position={[0, 0.51, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.45, 1.55, 64]} />
        <meshBasicMaterial color={C3D.blueLight} toneMapped={false} />
      </mesh>
      <group ref={g} position={[0, 1.55, 0]}>
        {STATIONS.map((_, i) => (
          <mesh key={i} geometry={segGeo} rotation={[0, (i * Math.PI) / 2, 0]}>
            <meshBasicMaterial ref={(m) => void (m && (segMats.current[i] = m))} map={textures[i]} transparent side={THREE.DoubleSide} depthWrite={false} toneMapped={false} />
          </mesh>
        ))}
        <mesh>
          <icosahedronGeometry args={[0.45, 2]} />
          <meshStandardMaterial ref={core} color="#152432" emissive={C3D.blueLight} emissiveIntensity={0.2} wireframe />
        </mesh>
      </group>
      <group ref={cards} visible={false}>
        {ARCHIVES.map((_, i) => {
          const a = (i / ARCHIVES.length) * Math.PI * 2
          return (
            <mesh key={i} position={[Math.cos(a) * 2.6, 1.6, Math.sin(a) * 2.6]} rotation={[0, -a + Math.PI / 2, 0]}>
              <planeGeometry args={[1.8, 0.28]} />
              <meshBasicMaterial map={cardTex[i]} transparent side={THREE.DoubleSide} toneMapped={false} />
            </mesh>
          )
        })}
      </group>
    </group>
  )
}

// ——— Écran mural principal : visage de MNEMOS ———

const faceVertex = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`
const faceFragment = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uTime;
  uniform float uGlitch;
  uniform float uDissolve;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  void main() {
    vec2 uv = vUv;
    float band = floor(uv.y * 40.0 + uTime * 20.0);
    uv.x += (hash(vec2(band, floor(uTime * 12.0))) - 0.5) * 0.08 * uGlitch;
    vec4 c = texture2D(uMap, uv);
    float scan = 0.85 + 0.15 * sin(vUv.y * 400.0 + uTime * 8.0);
    float n = hash(floor(vUv * 90.0));
    if (n < uDissolve) discard;
    gl_FragColor = vec4(c.rgb * scan, c.a);
  }
`

function drawFace(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = '#0d0d0c'
  ctx.fillRect(0, 0, w, h)
  ctx.strokeStyle = '#f26b6b'
  ctx.lineWidth = 6
  const cx = w / 2
  const cy = h * 0.48
  ctx.beginPath()
  ctx.ellipse(cx, cy, w * 0.16, h * 0.36, 0, 0, Math.PI * 2)
  ctx.stroke()
  // Lignes de « maillage » du visage
  ctx.lineWidth = 2
  ctx.globalAlpha = 0.45
  for (let i = -3; i <= 3; i++) {
    ctx.beginPath()
    ctx.ellipse(cx, cy, Math.abs(i) * w * 0.045 + 2, h * 0.36, 0, 0, Math.PI * 2)
    ctx.stroke()
  }
  for (let j = -4; j <= 4; j++) {
    ctx.beginPath()
    ctx.moveTo(cx - w * 0.16 * Math.sqrt(1 - (j / 5) ** 2), cy + j * h * 0.07)
    ctx.lineTo(cx + w * 0.16 * Math.sqrt(1 - (j / 5) ** 2), cy + j * h * 0.07)
    ctx.stroke()
  }
  ctx.globalAlpha = 1
  ctx.fillStyle = '#f26b6b'
  ;[-1, 1].forEach((s) => ctx.fillRect(cx + s * w * 0.06 - w * 0.03, cy - h * 0.06, w * 0.06, h * 0.025))
  ctx.fillRect(cx - w * 0.05, cy + h * 0.17, w * 0.1, h * 0.012)
  ctx.font = `600 ${h * 0.07}px 'Inter Variable', sans-serif`
  ctx.textAlign = 'left'
  ctx.fillText('MNEMOS', w * 0.04, h * 0.1)
}

export function MnemosScreen({ position, dissolveRef }: { position: [number, number, number]; dissolveRef: MutableRefObject<number> }) {
  const mnemos = useBreach((s) => s.mnemos)
  const restored = useBreach((s) => s.state === 'FINALE' || s.state === 'ARCHIVES_RESTORED')
  const faceTex = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 1024
    c.height = 512
    drawFace(c.getContext('2d')!, 1024, 512)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    return t
  }, [])
  useEffect(() => () => faceTex.dispose(), [faceTex])
  const uniforms = useMemo(() => ({ uMap: { value: faceTex }, uTime: { value: 0 }, uGlitch: { value: 0 }, uDissolve: { value: 0 } }), [faceTex])
  const message = useMemo(() => {
    const text = mnemos?.text ?? (restored ? 'MNEMOS — HORS LIGNE' : 'MNEMOS — CONTRÔLE TOTAL')
    const words = text.split(' ')
    const lines: string[] = []
    let cur = ''
    for (const w of words) {
      if ((cur + ' ' + w).trim().length > 46) {
        lines.push(cur.trim())
        cur = w
      } else cur += ' ' + w
    }
    lines.push(cur.trim())
    return makeTextTexture(lines.slice(0, 3), { width: 1536, height: 256, color: restored && !mnemos ? '#b5b4ac' : '#ffb4b4', background: '#141413', font: "500 52px 'Inter Variable', sans-serif" })
  }, [mnemos, restored])
  useEffect(() => () => message.dispose(), [message])
  const burstAt = useRef<number | null>(null)
  const burstPos = useMemo(() => new THREE.Vector3(position[0], position[1] + 0.4, position[2] + 0.3), [position])

  useFrame((s) => {
    uniforms.uTime.value = s.clock.elapsedTime
    const glitching = gameNow() < useBreach.getState().glitchUntil
    uniforms.uGlitch.value = glitching ? 1 : Math.sin(s.clock.elapsedTime * 3.1) > 0.92 ? 0.6 : 0.05
    uniforms.uDissolve.value = dissolveRef.current
    if (dissolveRef.current > 0.01 && burstAt.current === null) burstAt.current = gameNow()
  })

  return (
    <group position={position}>
      <mesh position={[0, 0, -0.06]}>
        <boxGeometry args={[6.4, 3.6, 0.1]} />
        <meshStandardMaterial color="#141413" metalness={0.6} roughness={0.3} />
      </mesh>
      <mesh position={[0, 0.35, 0]}>
        <planeGeometry args={[6, 2.6]} />
        <shaderMaterial vertexShader={faceVertex} fragmentShader={faceFragment} uniforms={uniforms} transparent />
      </mesh>
      <mesh position={[0, -1.28, 0.01]}>
        <planeGeometry args={[6, 0.9]} />
        <meshBasicMaterial map={message} toneMapped={false} />
      </mesh>
      {burstAt.current !== null && <Burst at={burstPos} start={burstAt.current} color={C3D.redLight} count={260} speed={1.6} life={3} />}
    </group>
  )
}

// ——— Vapeur à l'ouverture de la porte ———

export function Steam({ at, startRef }: { at: THREE.Vector3; startRef: MutableRefObject<number | null> }) {
  const n = 160
  const ref = useRef<THREE.Points>(null)
  const { pos, vel } = useMemo(() => {
    const pos = new Float32Array(n * 3)
    const vel = Array.from({ length: n }, () => new THREE.Vector3((Math.random() - 0.5) * 2.4, Math.random() * 0.8, (Math.random() - 0.2) * 1.4))
    return { pos, vel }
  }, [])
  useFrame(() => {
    const p = ref.current
    if (!p) return
    const s = startRef.current
    const e = s === null ? -1 : gameNow() - s
    p.visible = e >= 0 && e < 2.6
    if (!p.visible) return
    const arr = p.geometry.attributes.position.array as Float32Array
    for (let i = 0; i < n; i++) {
      const k = Math.min(e, 2.5)
      arr[i * 3] = at.x + vel[i].x * k * (1 - k * 0.15)
      arr[i * 3 + 1] = at.y + (i % 10) * 0.25 + vel[i].y * k
      arr[i * 3 + 2] = at.z + vel[i].z * k
    }
    p.geometry.attributes.position.needsUpdate = true
    ;(p.material as THREE.PointsMaterial).opacity = Math.max(0, 0.55 - e * 0.22)
  })
  return (
    <points ref={ref} visible={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[pos, 3]} />
      </bufferGeometry>
      <pointsMaterial color="#e9e5dc" size={0.22} transparent opacity={0.5} depthWrite={false} sizeAttenuation />
    </points>
  )
}

// ——— Chemin lumineux au sol vers le poste actif ———

const DASHES = 48
export function GuidePath({ pointsRef, visibleRef }: { pointsRef: MutableRefObject<THREE.Vector3[]>; visibleRef: MutableRefObject<boolean> }) {
  const mesh = useRef<THREE.InstancedMesh>(null)
  const dummy = useMemo(() => new THREE.Object3D(), [])
  useFrame((s) => {
    const m = mesh.current
    if (!m) return
    const pts = pointsRef.current
    m.visible = visibleRef.current && pts.length > 1
    if (!m.visible) return
    // Longueur cumulée de la polyligne
    const segs: { a: THREE.Vector3; b: THREE.Vector3; len: number }[] = []
    let total = 0
    for (let i = 1; i < pts.length; i++) {
      const len = pts[i].distanceTo(pts[i - 1])
      segs.push({ a: pts[i - 1], b: pts[i], len })
      total += len
    }
    const spacing = 0.42
    const offset = (s.clock.elapsedTime * 0.8) % spacing
    for (let k = 0; k < DASHES; k++) {
      let d = 0.6 + offset + k * spacing
      if (d > total - 0.3) {
        dummy.scale.setScalar(0)
        dummy.updateMatrix()
        m.setMatrixAt(k, dummy.matrix)
        continue
      }
      let seg = segs[0]
      for (const sg of segs) {
        if (d <= sg.len) {
          seg = sg
          break
        }
        d -= sg.len
        seg = sg
      }
      const t = seg.len > 0 ? Math.min(1, d / seg.len) : 0
      dummy.position.lerpVectors(seg.a, seg.b, t).setY(0.02)
      dummy.rotation.set(-Math.PI / 2, 0, Math.atan2(seg.b.z - seg.a.z, seg.b.x - seg.a.x) * -1)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      m.setMatrixAt(k, dummy.matrix)
    }
    m.instanceMatrix.needsUpdate = true
  })
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, DASHES]} frustumCulled={false}>
      <planeGeometry args={[0.26, 0.09]} />
      <meshBasicMaterial color={C3D.amber} transparent opacity={0.9} toneMapped={false} />
    </instancedMesh>
  )
}

// ——— Écrans muraux et serveurs en arrière-plan ———

const WALL_SCREENS: { lines: string[]; alert?: boolean }[] = [
  { lines: ['CARTE RÉSEAU', '10.0.8.0/24  ·  192.168.1.0/24', 'NŒUDS : 46  ·  ALERTES : 3'] },
  { lines: ['ALERTE', 'EFFACEMENT ARCHIVES', 'SECTEUR 7 · 82 %'], alert: true },
  { lines: ['ARCHIVES DU MUSÉE', 'Technologies · Santé', 'Énergie · Transport · Société'] },
  { lines: ['FLUX', '4d 4e 45 4d 4f 53 20 32 30 34 36', 'a5 0f 2e 66 06 20 46 1c 9e'] },
  { lines: ['ALERTE', 'ACCÈS VERROUILLÉ', 'PAR MNEMOS'], alert: true },
  { lines: ['JOURNAL', 'curator · 03:14:37 · ssh', 'purge.sh · 03:18:00 · cron'] },
]

export function WallScreens({ radius }: { radius: number }) {
  const textures = useMemo(
    () =>
      WALL_SCREENS.map((s) =>
        makeTextTexture(s.lines, {
          width: 1024,
          height: 512,
          color: s.alert ? '#ffb4b4' : '#dbe7f3',
          background: s.alert ? '#2a1212' : '#101a24',
          border: s.alert ? '#f26b6b' : '#2f5d8c',
          font: "500 54px 'JetBrains Mono', monospace",
        }),
      ),
    [],
  )
  useEffect(() => () => textures.forEach((t) => t.dispose()), [textures])
  const placements = [-160, -125, -55, -20, 30, 150].map((deg, i) => ({ deg, i }))
  const floating = useRef<THREE.Group>(null)
  useFrame((s) => {
    floating.current?.children.forEach((c, i) => (c.position.y = 4.6 + Math.sin(s.clock.elapsedTime * 0.6 + i) * 0.12))
  })
  return (
    <group>
      {placements.map(({ deg, i }) => {
        const a = THREE.MathUtils.degToRad(deg)
        const r = radius - 0.15
        return (
          <mesh key={i} position={[Math.cos(a) * r, 3.4, Math.sin(a) * r]} rotation={[0, -a - Math.PI / 2, 0]}>
            <planeGeometry args={[2.6, 1.3]} />
            <meshBasicMaterial map={textures[i]} toneMapped={false} />
          </mesh>
        )
      })}
      <group ref={floating}>
        {[
          [-4.5, 3.5, 0],
          [4.5, 4.2, 0],
          [-2, 1.6, 0],
        ].map(([x, z, tex], i) => (
          <mesh key={i} position={[x, 4.6, z]} rotation={[0, x < 0 ? 0.6 : -0.6, 0]}>
            <planeGeometry args={[1.6, 0.8]} />
            <meshBasicMaterial map={textures[(tex + i * 2) % textures.length]} transparent opacity={0.7} side={THREE.DoubleSide} depthWrite={false} toneMapped={false} />
          </mesh>
        ))}
      </group>
    </group>
  )
}

/** Rangées de serveurs derrière des vitres (est et ouest). */
export function ServerWalls({ radius }: { radius: number }) {
  const leds = useRef<THREE.MeshStandardMaterial[]>([])
  const calm = useBreach((s) => s.state === 'FINALE' || s.state === 'ARCHIVES_RESTORED')
  useFrame((s) => {
    const t = s.clock.elapsedTime
    leds.current.forEach((m, i) => {
      m.emissive.set(calm ? C3D.blueLight : i % 4 === 0 ? C3D.redLight : C3D.blueLight)
      m.emissiveIntensity = Math.sin(t * (2 + (i % 5)) + i) > 0.2 ? 2 : 0.3
    })
  })
  const racks: { a: number }[] = []
  for (const base of [175, 5]) for (let k = -2; k <= 2; k++) racks.push({ a: base + k * 7 })
  return (
    <group>
      {racks.map(({ a }, i) => {
        const rad = THREE.MathUtils.degToRad(a)
        const r = radius - 0.6
        return (
          <group key={i} position={[Math.cos(rad) * r, 0, Math.sin(rad) * r]} rotation={[0, -rad - Math.PI / 2, 0]}>
            <mesh position={[0, 1.3, 0]}>
              <boxGeometry args={[0.8, 2.6, 0.7]} />
              <meshStandardMaterial color="#1e1e1c" metalness={0.7} roughness={0.35} />
            </mesh>
            {Array.from({ length: 5 }, (_, j) => (
              <mesh key={j} position={[0.25, 0.5 + j * 0.42, 0.36]}>
                <boxGeometry args={[0.08, 0.04, 0.01]} />
                <meshStandardMaterial ref={(m) => void (m && (leds.current[i * 5 + j] = m))} color="#000" toneMapped={false} />
              </mesh>
            ))}
          </group>
        )
      })}
    </group>
  )
}

export { STATION_FRAMES }
