import { MeshReflectorMaterial } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useBreach } from '../state/store'
import { C3D } from '../theme'

/**
 * Éléments de décor du musée (inspirés de l'atrium de référence) construits en primitives three.js :
 * sol en marbre, colonnes, bannières, squelette de T-rex, statue ailée, globe holographique,
 * carte du monde, vitrine avec amphore, bornes, bancs, plantes, lustre et coupole.
 */

// ——— Textures procédurales ———

function useCanvasTexture(draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, w = 1024, h = 1024, repeat?: [number, number]) {
  const tex = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    draw(c.getContext('2d')!, w, h)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 8
    if (repeat) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.repeat.set(...repeat)
    }
    return t
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => () => tex.dispose(), [tex])
  return tex
}

/** Marbre : dalles claires et sombres, veines fines. */
function drawMarble(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const n = 4
  const s = w / n
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const dark = (i + j) % 2 === 1
      ctx.fillStyle = dark ? '#5d5a55' : '#d9d5cc'
      ctx.fillRect(i * s, j * s, s, s)
      ctx.strokeStyle = dark ? 'rgba(220,215,205,0.25)' : 'rgba(90,85,78,0.25)'
      for (let v = 0; v < 6; v++) {
        ctx.lineWidth = 0.6 + rnd() * 1.6
        ctx.beginPath()
        let x = i * s + rnd() * s
        let y = j * s
        ctx.moveTo(x, y)
        for (let k = 0; k < 8; k++) {
          x += (rnd() - 0.5) * s * 0.35
          y += s / 8
          ctx.lineTo(Math.min(Math.max(x, i * s), i * s + s), y)
        }
        ctx.stroke()
      }
    }
  }
  ctx.strokeStyle = 'rgba(30,30,28,0.55)'
  ctx.lineWidth = 3
  for (let i = 0; i <= n; i++) {
    ctx.beginPath()
    ctx.moveTo(i * s, 0)
    ctx.lineTo(i * s, h)
    ctx.moveTo(0, i * s)
    ctx.lineTo(w, i * s)
    ctx.stroke()
  }
}

/** Sol en marbre poli avec reflets (reflets temps réel en qualité HIGH). */
export function MarbleFloor({ size = 40, radius }: { size?: number; radius?: number }) {
  const quality = useBreach((s) => s.quality)
  const map = useCanvasTexture(drawMarble, 1024, 1024, [size / 6, size / 6])
  const geo = radius ? <circleGeometry args={[radius, 96]} /> : <planeGeometry args={[size, size]} />
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      {geo}
      {quality === 'HIGH' ? (
        <MeshReflectorMaterial
          map={map}
          resolution={512}
          blur={[300, 80]}
          mixBlur={0.8}
          mixStrength={1.4}
          mirror={0.6}
          roughness={0.35}
          metalness={0.1}
          depthScale={0.4}
          minDepthThreshold={0.5}
          maxDepthThreshold={1.2}
          color="#bdb8ae"
        />
      ) : (
        <meshStandardMaterial map={map} roughness={0.25} metalness={0.05} color="#bdb8ae" />
      )}
    </mesh>
  )
}

/** Icône de temple (canvas), reprise de l'identité du musée. */
function drawTemple(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number, color: string) {
  ctx.strokeStyle = color
  ctx.lineWidth = s * 0.06
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(cx - s * 0.55, cy - s * 0.15)
  ctx.lineTo(cx, cy - s * 0.5)
  ctx.lineTo(cx + s * 0.55, cy - s * 0.15)
  ctx.closePath()
  ctx.stroke()
  for (let i = 0; i < 5; i++) {
    const x = cx - s * 0.4 + i * s * 0.2
    ctx.beginPath()
    ctx.moveTo(x, cy - s * 0.05)
    ctx.lineTo(x, cy + s * 0.38)
    ctx.stroke()
  }
  ctx.beginPath()
  ctx.moveTo(cx - s * 0.6, cy + s * 0.48)
  ctx.lineTo(cx + s * 0.6, cy + s * 0.48)
  ctx.stroke()
}

/** Bannière suspendue « Musée de la mémoire humaine · HUMANITY 2046 ». */
export function Banner({ position, rotationY = 0, height = 5 }: { position: [number, number, number]; rotationY?: number; height?: number }) {
  const map = useCanvasTexture(
    (ctx, w, h) => {
      ctx.fillStyle = '#1b1d26'
      ctx.fillRect(0, 0, w, h)
      ctx.strokeStyle = '#3a3a37'
      ctx.lineWidth = 6
      ctx.strokeRect(14, 14, w - 28, h - 28)
      drawTemple(ctx, w / 2, h * 0.16, w * 0.42, '#e9e5dc')
      ctx.fillStyle = '#f1f0ea'
      ctx.textAlign = 'center'
      ctx.font = `500 ${w * 0.1}px 'Inter Variable', Inter, sans-serif`
      ;['MUSÉE', 'DE LA MÉMOIRE', 'HUMAINE'].forEach((l, i) => ctx.fillText(l, w / 2, h * 0.36 + i * w * 0.13))
      ctx.font = `600 ${w * 0.1}px 'Inter Variable', Inter, sans-serif`
      ctx.fillText('HUMANITY', w / 2, h * 0.72)
      ctx.fillText('2046', w / 2, h * 0.72 + w * 0.13)
    },
    512,
    1280,
  )
  const w = height * 0.4
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh castShadow>
        <planeGeometry args={[w, height]} />
        <meshStandardMaterial map={map} roughness={0.85} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, height / 2 + 0.05, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.04, 0.04, w + 0.3, 10]} />
        <meshStandardMaterial color={C3D.copper} metalness={0.8} roughness={0.3} />
      </mesh>
    </group>
  )
}

export function Column({ position, height = 8, radius = 0.45 }: { position: [number, number, number]; height?: number; radius?: number }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.2, 0]} receiveShadow castShadow>
        <boxGeometry args={[radius * 2.6, 0.4, radius * 2.6]} />
        <meshStandardMaterial color={C3D.stoneWarm} roughness={0.6} />
      </mesh>
      <mesh position={[0, height / 2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[radius, radius * 1.08, height - 0.8, 24]} />
        <meshStandardMaterial color={C3D.stone} roughness={0.55} />
      </mesh>
      <mesh position={[0, height - 0.2, 0]} castShadow>
        <boxGeometry args={[radius * 2.6, 0.4, radius * 2.6]} />
        <meshStandardMaterial color={C3D.stoneWarm} roughness={0.6} />
      </mesh>
    </group>
  )
}

/** Squelette de T-rex sur son socle (vertèbres, côtes, crâne, membres). */
export function TRexSkeleton({ position = [0, 0, 0] as [number, number, number], rotationY = 0, scale = 1 }) {
  const bone = useMemo(() => new THREE.MeshStandardMaterial({ color: C3D.bone, roughness: 0.75 }), [])
  const steel = useMemo(() => new THREE.MeshStandardMaterial({ color: '#4a4a46', metalness: 0.8, roughness: 0.3 }), [])
  useEffect(() => () => [bone, steel].forEach((m) => m.dispose()), [bone, steel])
  const spine = useMemo(
    () =>
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-4.2, 1.6, 0),
        new THREE.Vector3(-2.8, 2.1, 0),
        new THREE.Vector3(-1.2, 2.6, 0),
        new THREE.Vector3(0.2, 2.75, 0),
        new THREE.Vector3(1.3, 2.9, 0),
        new THREE.Vector3(1.9, 3.35, 0),
      ]),
    [],
  )
  const verts = useMemo(() => Array.from({ length: 34 }, (_, i) => i / 33), [])
  const leg = (z: number) => (
    <group position={[0.15, 2.45, z]}>
      <mesh position={[0.15, -0.5, 0]} rotation={[0, 0, -0.35]} material={bone} castShadow>
        <cylinderGeometry args={[0.13, 0.09, 1.1, 10]} />
      </mesh>
      <mesh position={[0.22, -1.45, 0]} rotation={[0, 0, 0.3]} material={bone} castShadow>
        <cylinderGeometry args={[0.08, 0.06, 1.0, 10]} />
      </mesh>
      <mesh position={[0.0, -2.05, 0]} rotation={[0, 0, -0.6]} material={bone} castShadow>
        <cylinderGeometry args={[0.06, 0.05, 0.5, 8]} />
      </mesh>
      <mesh position={[0.25, -2.32, 0]} material={bone} castShadow>
        <boxGeometry args={[0.6, 0.08, 0.3]} />
      </mesh>
    </group>
  )
  return (
    <group position={position} rotation={[0, rotationY, 0]} scale={scale}>
      {/* Socle : rocher + estrade ronde avec bordure lumineuse chaude */}
      <mesh position={[0, 0.25, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[3.6, 3.8, 0.5, 48]} />
        <meshStandardMaterial color="#2a2a28" roughness={0.5} metalness={0.3} />
      </mesh>
      <mesh position={[0, 0.51, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[3.45, 3.55, 64]} />
        <meshBasicMaterial color={C3D.warm} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0.55, 0]} scale={[2.6, 0.35, 1.6]} castShadow receiveShadow>
        <dodecahedronGeometry args={[1, 1]} />
        <meshStandardMaterial color="#6d675d" roughness={0.95} flatShading />
      </mesh>
      {/* Tiges de support */}
      {[-1.4, 0.6].map((x) => (
        <mesh key={x} position={[x, 1.5, 0]} material={steel}>
          <cylinderGeometry args={[0.03, 0.03, 2.2, 6]} />
        </mesh>
      ))}
      {/* Vertèbres */}
      {verts.map((t) => {
        const p = spine.getPointAt(t)
        const tan = spine.getTangentAt(t)
        const s = 0.35 + Math.sin(Math.min(1, t * 1.3) * Math.PI) * 0.65
        return (
          <mesh key={t} position={p} rotation={[0, 0, Math.atan2(tan.y, tan.x)]} material={bone} castShadow>
            <boxGeometry args={[0.13, 0.22 * s + 0.06, 0.16 * s + 0.04]} />
          </mesh>
        )
      })}
      {/* Côtes */}
      {Array.from({ length: 9 }, (_, i) => {
        const t = 0.48 + i * 0.035
        const p = spine.getPointAt(t)
        const r = 0.55 - Math.abs(i - 4) * 0.05
        return (
          <mesh key={i} position={[p.x, p.y - 0.05, 0]} rotation={[Math.PI, Math.PI / 2, 0.15]} material={bone} castShadow>
            <torusGeometry args={[r, 0.028, 6, 20, Math.PI]} />
          </mesh>
        )
      })}
      {/* Crâne + mâchoire */}
      <group position={[2.35, 3.45, 0]} rotation={[0, 0, -0.12]}>
        <mesh material={bone} castShadow>
          <boxGeometry args={[1.0, 0.42, 0.42]} />
        </mesh>
        <mesh position={[0.1, -0.32, 0]} rotation={[0, 0, -0.3]} material={bone} castShadow>
          <boxGeometry args={[0.95, 0.12, 0.34]} />
        </mesh>
        {[-0.2, 0.2].map((z) => (
          <mesh key={z} position={[-0.15, 0.06, z]}>
            <sphereGeometry args={[0.08, 10, 8]} />
            <meshStandardMaterial color="#1b1b1a" />
          </mesh>
        ))}
        {Array.from({ length: 6 }, (_, i) => (
          <mesh key={i} position={[0.45 - i * 0.12, -0.24, 0.15]} rotation={[Math.PI, 0, 0]} material={bone}>
            <coneGeometry args={[0.025, 0.1, 5]} />
          </mesh>
        ))}
      </group>
      {/* Petits bras */}
      {[-0.22, 0.22].map((z) => (
        <mesh key={z} position={[1.55, 2.6, z]} rotation={[0, 0, -0.9]} material={bone}>
          <cylinderGeometry args={[0.03, 0.025, 0.45, 6]} />
        </mesh>
      ))}
      {leg(-0.35)}
      {leg(0.35)}
    </group>
  )
}

/** Statue ailée en marbre (silhouette inspirée de la Victoire de Samothrace). */
export function WingedStatue({ position, rotationY = 0 }: { position: [number, number, number]; rotationY?: number }) {
  const marble = useMemo(() => new THREE.MeshStandardMaterial({ color: '#ebe7df', roughness: 0.45 }), [])
  useEffect(() => () => marble.dispose(), [marble])
  const robe = useMemo(() => {
    const pts = [[0, 0], [0.62, 0], [0.55, 0.4], [0.42, 1.2], [0.34, 1.7], [0.4, 2.1], [0.32, 2.45], [0.16, 2.6], [0, 2.62]].map(([x, y]) => new THREE.Vector2(x, y))
    return new THREE.LatheGeometry(pts, 32)
  }, [])
  const wing = useMemo(() => {
    const s = new THREE.Shape()
    s.moveTo(0, 0)
    s.bezierCurveTo(0.4, 0.6, 1.0, 1.3, 1.6, 1.6)
    s.bezierCurveTo(1.2, 1.0, 1.1, 0.4, 1.3, -0.2)
    s.bezierCurveTo(0.9, -0.1, 0.5, -0.3, 0.2, -0.6)
    s.lineTo(0, 0)
    return new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 })
  }, [])
  useEffect(() => () => [robe, wing].forEach((g) => g.dispose()), [robe, wing])
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh position={[0, 0.7, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.8, 1.4, 1.8]} />
        <meshStandardMaterial color="#232321" roughness={0.3} metalness={0.2} />
      </mesh>
      <mesh position={[0, 1.42, 0]}>
        <boxGeometry args={[1.9, 0.06, 1.9]} />
        <meshStandardMaterial color={C3D.warm} emissive={C3D.warm} emissiveIntensity={0.6} />
      </mesh>
      <group position={[0, 1.45, 0]}>
        <mesh geometry={robe} material={marble} castShadow rotation={[0.08, 0, 0]} />
        <mesh position={[0.18, 2.3, 0.2]} rotation={[0, 0, -0.9]} material={marble} castShadow>
          <capsuleGeometry args={[0.07, 0.5, 4, 8]} />
        </mesh>
        <mesh geometry={wing} material={marble} position={[0.1, 2.0, -0.2]} rotation={[0.1, -2.4, 0.2]} castShadow />
        <mesh geometry={wing} material={marble} position={[-0.1, 2.0, -0.2]} rotation={[0.1, -0.7, 0.2]} scale={[-1, 1, 1]} castShadow />
      </group>
    </group>
  )
}

/** Globe holographique (fil de fer bleu, points de données) dans une arche. */
export function HoloGlobe({ position, radius = 1.4 }: { position: [number, number, number]; radius?: number }) {
  const g = useRef<THREE.Group>(null)
  const points = useMemo(() => {
    const arr = new Float32Array(600 * 3)
    for (let i = 0; i < 600; i++) {
      const u = Math.random() * 2 - 1
      const a = Math.random() * Math.PI * 2
      const r = Math.sqrt(1 - u * u) * radius * 1.01
      arr.set([Math.cos(a) * r, u * radius * 1.01, Math.sin(a) * r], i * 3)
    }
    return arr
  }, [radius])
  useFrame((_, dt) => {
    if (g.current) g.current.rotation.y += dt * 0.15
  })
  return (
    <group position={position}>
      <mesh position={[0, radius + 0.6, 0]} rotation={[0, 0, 0]}>
        <torusGeometry args={[radius + 0.5, 0.08, 10, 64, Math.PI]} />
        <meshStandardMaterial color={C3D.stone} roughness={0.4} metalness={0.2} />
      </mesh>
      <group ref={g} position={[0, radius + 0.6, 0]}>
        <mesh>
          <sphereGeometry args={[radius * 0.98, 48, 32]} />
          <meshStandardMaterial color="#0f1a26" roughness={0.3} metalness={0.4} transparent opacity={0.85} />
        </mesh>
        <mesh>
          <icosahedronGeometry args={[radius, 4]} />
          <meshBasicMaterial color={C3D.blueLight} wireframe transparent opacity={0.35} toneMapped={false} />
        </mesh>
        <points>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[points, 3]} />
          </bufferGeometry>
          <pointsMaterial color="#bcd6ef" size={0.035} toneMapped={false} />
        </points>
      </group>
      <mesh position={[0, 0.3, 0]}>
        <cylinderGeometry args={[0.9, 1.1, 0.6, 32]} />
        <meshStandardMaterial color="#232321" roughness={0.35} metalness={0.4} />
      </mesh>
    </group>
  )
}

/** Grand écran de carte du monde en points (continents approximés). */
export function WorldMapScreen({ position, rotationY = 0, width = 5 }: { position: [number, number, number]; rotationY?: number; width?: number }) {
  const map = useCanvasTexture(
    (ctx, w, h) => {
      ctx.fillStyle = '#0d1520'
      ctx.fillRect(0, 0, w, h)
      // Continents approximés par des ellipses (pas de données géographiques réelles)
      const blobs = [
        [0.2, 0.3, 0.13, 0.14], [0.27, 0.62, 0.06, 0.15], [0.48, 0.28, 0.07, 0.08], [0.5, 0.55, 0.08, 0.16],
        [0.66, 0.3, 0.17, 0.12], [0.75, 0.52, 0.05, 0.06], [0.83, 0.7, 0.06, 0.05], [0.35, 0.15, 0.05, 0.04],
      ]
      for (let x = 0; x < w; x += 9) {
        for (let y = 0; y < h; y += 9) {
          const u = x / w
          const v = y / h
          const inside = blobs.some(([cx, cy, rx, ry]) => ((u - cx) / rx) ** 2 + ((v - cy) / ry) ** 2 < 1)
          if (inside) {
            ctx.fillStyle = Math.random() > 0.94 ? '#f0a04b' : '#7fa9d4'
            ctx.fillRect(x, y, 4, 4)
          }
        }
      }
      ctx.strokeStyle = 'rgba(127,169,212,0.15)'
      for (let i = 1; i < 6; i++) {
        ctx.beginPath()
        ctx.moveTo(0, (h * i) / 6)
        ctx.lineTo(w, (h * i) / 6)
        ctx.stroke()
      }
    },
    1024,
    512,
  )
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh position={[0, 0, -0.06]}>
        <boxGeometry args={[width + 0.2, width / 2 + 0.2, 0.1]} />
        <meshStandardMaterial color="#1b1b1a" metalness={0.6} roughness={0.3} />
      </mesh>
      <mesh>
        <planeGeometry args={[width, width / 2]} />
        <meshBasicMaterial map={map} toneMapped={false} />
      </mesh>
    </group>
  )
}

/** Vitrine en verre avec amphore à figures. */
export function DisplayCase({ position }: { position: [number, number, number] }) {
  const body = useMemo(() => {
    const pts = [[0, 0], [0.16, 0], [0.12, 0.08], [0.28, 0.35], [0.3, 0.6], [0.2, 0.85], [0.11, 0.95], [0.13, 1.05], [0.15, 1.08], [0, 1.08]].map(([x, y]) => new THREE.Vector2(x, y))
    return new THREE.LatheGeometry(pts, 32)
  }, [])
  useEffect(() => () => body.dispose(), [body])
  return (
    <group position={position}>
      <mesh position={[0, 0.5, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.1, 1, 1.1]} />
        <meshStandardMaterial color="#232321" roughness={0.35} />
      </mesh>
      <mesh position={[0, 1.0, 0]} geometry={body} castShadow>
        <meshStandardMaterial color={C3D.terracotta} roughness={0.6} />
      </mesh>
      {[1.38, 1.55].map((y) => (
        <mesh key={y} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.285, 0.018, 6, 32]} />
          <meshStandardMaterial color="#1b1b1a" roughness={0.6} />
        </mesh>
      ))}
      {/* Anses */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[0.17 * s, 1.95, 0]} rotation={[0, 0, (Math.PI / 2) * s]}>
          <torusGeometry args={[0.1, 0.015, 6, 16, Math.PI]} />
          <meshStandardMaterial color={C3D.terracotta} roughness={0.6} />
        </mesh>
      ))}
      <mesh position={[0, 1.65, 0]}>
        <boxGeometry args={[1.05, 1.3, 1.05]} />
        <meshStandardMaterial color="#cfe3f5" transparent opacity={0.1} roughness={0.05} metalness={0.1} depthWrite={false} />
      </mesh>
      <pointLight position={[0, 2.2, 0]} intensity={2} distance={2.5} color={C3D.warm} />
    </group>
  )
}

/** Borne interactive inclinée. */
export function Kiosk({ position, rotationY = 0 }: { position: [number, number, number]; rotationY?: number }) {
  const map = useCanvasTexture(
    (ctx, w, h) => {
      ctx.fillStyle = '#0d1520'
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = '#7fa9d4'
      ctx.fillRect(24, 24, w - 48, 40)
      ctx.fillStyle = '#e9e5dc'
      ctx.font = "600 34px 'Inter Variable', sans-serif"
      ctx.fillText('Collections', 30, 120)
      ctx.fillStyle = '#2f5d8c'
      for (let i = 0; i < 3; i++) ctx.fillRect(30 + i * 150, 160, 130, 110)
      ctx.fillStyle = '#b5b4ac'
      ctx.font = "400 24px 'Inter Variable', sans-serif"
      ctx.fillText('Technologies · Santé · Énergie', 30, 320)
    },
    512,
    352,
  )
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh position={[0, 0.5, 0]} castShadow>
        <boxGeometry args={[0.35, 1, 0.3]} />
        <meshStandardMaterial color="#1e1e1c" roughness={0.4} metalness={0.4} />
      </mesh>
      <group position={[0, 1.08, 0.05]} rotation={[-0.6, 0, 0]}>
        <mesh>
          <boxGeometry args={[0.9, 0.62, 0.06]} />
          <meshStandardMaterial color="#141413" roughness={0.3} metalness={0.5} />
        </mesh>
        <mesh position={[0, 0, 0.032]}>
          <planeGeometry args={[0.82, 0.56]} />
          <meshBasicMaterial map={map} toneMapped={false} />
        </mesh>
      </group>
      <mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.45, 0.5, 40]} />
        <meshBasicMaterial color={C3D.warm} transparent opacity={0.6} />
      </mesh>
    </group>
  )
}

export function Bench({ position, rotationY = 0 }: { position: [number, number, number]; rotationY?: number }) {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh position={[0, 0.32, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.2, 0.28, 0.7]} />
        <meshStandardMaterial color={C3D.leather} roughness={0.55} />
      </mesh>
      {[-0.9, 0.9].map((x) => (
        <mesh key={x} position={[x, 0.1, 0]}>
          <boxGeometry args={[0.08, 0.2, 0.6]} />
          <meshStandardMaterial color="#3c3c39" metalness={0.8} roughness={0.3} />
        </mesh>
      ))}
    </group>
  )
}

export function Plant({ position, scale = 1 }: { position: [number, number, number]; scale?: number }) {
  const leaves = useMemo(() => Array.from({ length: 9 }, (_, i) => ({ a: (i / 9) * Math.PI * 2, tilt: 0.5 + (i % 3) * 0.2, h: 0.8 + (i % 4) * 0.15 })), [])
  return (
    <group position={position} scale={scale}>
      <mesh position={[0, 0.3, 0]} castShadow>
        <cylinderGeometry args={[0.32, 0.25, 0.6, 20]} />
        <meshStandardMaterial color="#2a2a28" roughness={0.5} />
      </mesh>
      {leaves.map((l, i) => (
        <mesh key={i} position={[Math.cos(l.a) * 0.18, 0.6 + l.h / 2, Math.sin(l.a) * 0.18]} rotation={[Math.sin(l.a) * l.tilt, 0, -Math.cos(l.a) * l.tilt]} scale={[0.18, l.h, 0.05]} castShadow>
          <sphereGeometry args={[1, 10, 8]} />
          <meshStandardMaterial color={C3D.leaf} roughness={0.7} />
        </mesh>
      ))}
    </group>
  )
}

/** Coupole vitrée avec anneau lumineux et lustre de cristaux. */
export function DomeAndChandelier({ y = 9, radius = 6 }: { y?: number; radius?: number }) {
  const crystals = useMemo(
    () =>
      Array.from({ length: 70 }, (_, i) => {
        const a = i * 2.399
        const r = Math.sqrt(i / 70) * radius * 0.55
        return { x: Math.cos(a) * r, z: Math.sin(a) * r, len: 1.2 + ((i * 37) % 23) / 10 }
      }),
    [radius],
  )
  const g = useRef<THREE.Group>(null)
  useFrame((s) => {
    if (g.current) g.current.rotation.y = s.clock.elapsedTime * 0.03
  })
  return (
    <group position={[0, y, 0]}>
      <mesh>
        <sphereGeometry args={[radius, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color="#1d2c44" transparent opacity={0.55} side={THREE.DoubleSide} roughness={0.1} metalness={0.5} />
      </mesh>
      <mesh>
        <sphereGeometry args={[radius * 1.001, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshBasicMaterial color="#8f8a7f" wireframe />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -0.3, 0]}>
        <torusGeometry args={[radius * 0.75, 0.12, 12, 96]} />
        <meshStandardMaterial color={C3D.warmWhite} emissive={C3D.warmWhite} emissiveIntensity={2.2} toneMapped={false} />
      </mesh>
      <group ref={g} position={[0, -0.6, 0]}>
        {crystals.map((c, i) => (
          <group key={i} position={[c.x, -c.len / 2, c.z]}>
            <mesh>
              <cylinderGeometry args={[0.006, 0.006, c.len, 4]} />
              <meshBasicMaterial color="#b5b4ac" />
            </mesh>
            <mesh position={[0, -c.len / 2, 0]}>
              <octahedronGeometry args={[0.06, 0]} />
              <meshStandardMaterial color="#ffffff" emissive={C3D.warmWhite} emissiveIntensity={1.4} toneMapped={false} />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  )
}
