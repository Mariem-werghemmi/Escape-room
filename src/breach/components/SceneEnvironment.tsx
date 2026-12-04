import { Environment, Lightformer } from '@react-three/drei'

/**
 * Carte d'environnement générée localement (aucun fichier HDR, aucun réseau) :
 * des panneaux lumineux colorés donnent des reflets bleus / violets aux matériaux métalliques.
 */
export function SceneEnvironment({ intensity = 1, alert = 0 }: { intensity?: number; alert?: number }) {
  return (
    <Environment resolution={128} frames={1} environmentIntensity={0.9}>
      <color attach="background" args={['#121211']} />
      <Lightformer form="rect" intensity={2.2 * intensity} color="#7fa9d4" position={[0, 6, -6]} scale={[14, 2, 1]} />
      <Lightformer form="rect" intensity={1.6 * intensity} color="#ffd7a6" position={[-8, 2, 0]} rotation-y={Math.PI / 2} scale={[12, 3, 1]} />
      <Lightformer form="rect" intensity={1.4 * intensity} color="#7fa9d4" position={[8, 2, 2]} rotation-y={-Math.PI / 2} scale={[12, 3, 1]} />
      <Lightformer form="ring" intensity={1.2 * intensity} color="#fff1dc" position={[0, 8, 4]} rotation-x={Math.PI / 2} scale={4} />
      {alert > 0 && <Lightformer form="rect" intensity={1.5 * alert} color="#f26b6b" position={[0, 1, 8]} rotation-y={Math.PI} scale={[10, 2, 1]} />}
    </Environment>
  )
}
