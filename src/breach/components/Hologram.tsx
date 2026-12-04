import { useFrame } from '@react-three/fiber'
import { useMemo, useRef, type MutableRefObject } from 'react'
import * as THREE from 'three'
import { gameNow, useBreach } from '../state/store'
import { C3D } from '../theme'

const vertex = /* glsl */ `
  uniform float uTime;
  uniform float uGlitch;
  varying vec3 vNormal;
  varying vec3 vView;
  varying vec3 vPos;
  float hash(float n) { return fract(sin(n) * 43758.5453); }
  void main() {
    vec3 p = position;
    // Décalage horizontal par bandes pendant un glitch
    float band = floor(p.y * 14.0 + uTime * 30.0);
    p.x += (hash(band) - 0.5) * 0.35 * uGlitch;
    p.z += (hash(band + 3.1) - 0.5) * 0.15 * uGlitch;
    vec4 world = modelMatrix * vec4(p, 1.0);
    vPos = world.xyz;
    vNormal = normalize(normalMatrix * normal);
    vec4 mv = viewMatrix * world;
    vView = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`

const fragment = /* glsl */ `
  uniform float uTime;
  uniform float uGlitch;
  uniform float uOpacity;
  uniform vec3 uColor;
  uniform vec3 uColor2;
  varying vec3 vNormal;
  varying vec3 vView;
  varying vec3 vPos;
  void main() {
    float fres = pow(1.0 - abs(dot(vNormal, vView)), 2.0);
    float scan = 0.55 + 0.45 * sin(vPos.y * 90.0 - uTime * 6.0);
    float sweep = smoothstep(0.0, 0.08, abs(fract(vPos.y * 0.35 - uTime * 0.25) - 0.5));
    vec3 col = mix(uColor, uColor2, clamp(vPos.y * 0.35, 0.0, 1.0));
    col = mix(col, vec3(0.95, 0.42, 0.42), uGlitch * 0.8);
    float flicker = 0.92 + 0.08 * sin(uTime * 37.0) + uGlitch * (sin(uTime * 180.0) * 0.4);
    float a = (0.18 + fres * 0.9) * scan * (0.75 + 0.25 * sweep) * flicker * uOpacity;
    gl_FragColor = vec4(col * (1.2 + fres * 2.0), a);
  }
`

interface HologramProps {
  color?: string
  color2?: string
  /** Glitch permanent supplémentaire (0..1) */
  baseGlitch?: number
  opacity?: number
  scale?: number
  hostile?: boolean
  /** Pilotage image par image (prioritaire sur opacity / baseGlitch) */
  opacityRef?: MutableRefObject<number>
  glitchRef?: MutableRefObject<number>
}

/**
 * MNEMOS : silhouette abstraite (buste en tour, tête, anneaux de données),
 * shader translucide à scanlines et effet de Fresnel.
 */
export function Hologram({ color = C3D.blueLight, color2 = C3D.warm, baseGlitch = 0, opacity = 1, scale = 1, hostile = false, opacityRef, glitchRef }: HologramProps) {
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uGlitch: { value: 0 },
      uOpacity: { value: opacity },
      uColor: { value: new THREE.Color(color) },
      uColor2: { value: new THREE.Color(color2) },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  const group = useRef<THREE.Group>(null)
  const rings = useRef<THREE.Group>(null)
  const ringMats = useRef<THREE.MeshBasicMaterial[]>([])
  const beamMat = useRef<THREE.MeshBasicMaterial>(null)

  // Silhouette : profil de révolution (robe / buste)
  const bodyGeo = useMemo(() => {
    const pts = [
      [0.0, 0], [0.55, 0], [0.5, 0.25], [0.38, 0.8], [0.3, 1.3], [0.36, 1.6],
      [0.4, 1.85], [0.3, 2.0], [0.12, 2.08], [0.1, 2.2], [0.0, 2.2],
    ].map(([x, y]) => new THREE.Vector2(x, y))
    return new THREE.LatheGeometry(pts, 48)
  }, [])

  useFrame((state) => {
    const t = state.clock.elapsedTime
    const glitchUntil = useBreach.getState().glitchUntil
    const glitching = gameNow() < glitchUntil ? 1 : 0
    const op = opacityRef ? opacityRef.current : opacity
    const bg = glitchRef ? glitchRef.current : baseGlitch
    uniforms.uTime.value = t
    uniforms.uGlitch.value = Math.min(1, glitching + bg * (Math.sin(t * 3.3) > 0.7 || Math.random() > 0.9 ? 1 : 0.15))
    uniforms.uOpacity.value = op
    ringMats.current.forEach((m) => (m.opacity = 0.55 * op))
    if (beamMat.current) beamMat.current.opacity = 0.05 * op
    uniforms.uColor.value.set(color)
    uniforms.uColor2.value.set(color2)
    if (group.current) group.current.position.y = Math.sin(t * 1.2) * 0.05
    if (rings.current) {
      rings.current.rotation.y = t * 0.6
      rings.current.children.forEach((c, i) => (c.rotation.x = Math.PI / 2 + Math.sin(t * 0.8 + i) * 0.25))
    }
  })

  const mat = (
    <shaderMaterial
      vertexShader={vertex}
      fragmentShader={fragment}
      uniforms={uniforms}
      transparent
      depthWrite={false}
      blending={THREE.AdditiveBlending}
      side={THREE.DoubleSide}
    />
  )

  return (
    <group scale={scale}>
      <group ref={group}>
        <mesh geometry={bodyGeo} position={[0, 0.15, 0]}>
          {mat}
        </mesh>
        <mesh position={[0, 2.62, 0]}>
          <sphereGeometry args={[0.26, 32, 24]} />
          {mat}
        </mesh>
        {/* « Regard » : deux fentes lumineuses */}
        {[-0.08, 0.08].map((x) => (
          <mesh key={x} position={[x, 2.64, 0.24]}>
            <boxGeometry args={[0.07, 0.018, 0.01]} />
            <meshBasicMaterial color={hostile ? C3D.redLight : C3D.ink} toneMapped={false} />
          </mesh>
        ))}
        <group ref={rings} position={[0, 1.7, 0]}>
          {[0.75, 0.95, 1.15].map((r, i) => (
            <mesh key={r} position={[0, i * 0.35 - 0.6, 0]}>
              <torusGeometry args={[r, 0.008, 6, 96]} />
              <meshBasicMaterial ref={(m) => void (m && (ringMats.current[i] = m))} color={hostile ? C3D.redLight : color} transparent opacity={0.55 * opacity} toneMapped={false} />
            </mesh>
          ))}
        </group>
      </group>
      {/* Faisceau du projecteur */}
      <mesh position={[0, 1.4, 0]}>
        <cylinderGeometry args={[0.5, 0.9, 2.8, 32, 1, true]} />
        <meshBasicMaterial ref={beamMat} color={color} transparent opacity={0.05 * opacity} side={THREE.DoubleSide} depthWrite={false} blending={THREE.AdditiveBlending} />
      </mesh>
    </group>
  )
}
