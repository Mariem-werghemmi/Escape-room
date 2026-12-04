import * as THREE from 'three'
import { BREACH_CONFIG } from '../breach.config'

const C = BREACH_CONFIG.control

/** Rayon intérieur des murs de la salle de contrôle. */
export const ROOM_R = C.roomRadius
/** Plan de la porte d'entrée (mur sud). */
export const DOOR_Z = ROOM_R - 0.25
/** Couloir sombre devant la porte (hors de la salle). */
export const CORRIDOR = { minX: -2.2, maxX: 2.2, minZ: DOOR_Z, maxZ: DOOR_Z + 8 }

export interface StationFrame {
  index: number
  /** Centre du bureau, au sol */
  position: THREE.Vector3
  /** Direction du bureau vers le centre de la salle (face avant du poste) */
  forward: THREE.Vector3
  right: THREE.Vector3
  rotationY: number
  /** Où l'avatar se tient debout pour utiliser le poste */
  stand: THREE.Vector3
  /** Pose du moniteur (là où le panneau holographique est « rangé ») */
  monitorPos: THREE.Vector3
  monitorQuat: THREE.Quaternion
  /** Caméra de focus (par-dessus l'épaule droite de l'avatar) */
  focusCam: THREE.Vector3
  focusTarget: THREE.Vector3
}

function frame(index: number): StationFrame {
  const a = THREE.MathUtils.degToRad(C.stationAngles[index])
  const position = new THREE.Vector3(Math.cos(a) * C.stationRadius, 0, Math.sin(a) * C.stationRadius)
  const forward = position.clone().negate().setY(0).normalize()
  const rotationY = Math.atan2(forward.x, forward.z)
  // Droite de l'avatar quand il fait face au poste (il regarde -forward)
  const right = new THREE.Vector3(forward.z, 0, -forward.x)
  const stand = position.clone().addScaledVector(forward, C.standDistance)
  const toWorld = (x: number, y: number, z: number) =>
    position.clone().add(new THREE.Vector3(x, y, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotationY))
  const monitorPos = toWorld(0, 1.27, -0.1)
  const monitorQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotationY)
  const focusCam = stand.clone().addScaledVector(forward, 0.62).add(right.clone().multiplyScalar(0.34)).setY(1.86)
  const focusTarget = toWorld(0, 1.42, 0.25)
  return { index, position, forward, right, rotationY, stand, monitorPos, monitorQuat, focusCam, focusTarget }
}

export const STATION_FRAMES: StationFrame[] = C.stationAngles.map((_, i) => frame(i))

/** Obstacles circulaires de la salle : hologramme central + bureaux. */
export const OBSTACLES = [
  { x: 0, z: 0, radius: C.hologramRadius },
  ...STATION_FRAMES.map((f) => ({ x: f.position.x, z: f.position.z, radius: 0.9 })),
]

/**
 * Chemin lumineux au sol : du point de départ au poste, en contournant l'hologramme central
 * par un point tangent si la ligne droite le traverse.
 */
export function guidePath(from: THREE.Vector3, to: THREE.Vector3, avoidRadius = C.hologramRadius + 0.7): THREE.Vector3[] {
  const a = new THREE.Vector2(from.x, from.z)
  const b = new THREE.Vector2(to.x, to.z)
  const ab = b.clone().sub(a)
  const t = THREE.MathUtils.clamp(-a.dot(ab) / Math.max(ab.lengthSq(), 1e-6), 0, 1)
  const closest = a.clone().addScaledVector(ab, t)
  if (closest.length() >= avoidRadius || t <= 0 || t >= 1) return [from.clone().setY(0), to.clone().setY(0)]
  const side = closest.lengthSq() < 1e-6 ? new THREE.Vector2(1, 0) : closest.clone().normalize()
  const via = side.multiplyScalar(avoidRadius)
  return [from.clone().setY(0), new THREE.Vector3(via.x, 0, via.y), to.clone().setY(0)]
}
