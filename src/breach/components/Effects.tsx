import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing'
import { useBreach } from '../state/store'

/** Post-processing (bloom maîtrisé + vignette), désactivé en qualité LOW. */
export function Effects() {
  const quality = useBreach((s) => s.quality)
  if (quality === 'LOW') return null
  return (
    <EffectComposer multisampling={0}>
      <Bloom intensity={0.55} luminanceThreshold={0.8} luminanceSmoothing={0.2} mipmapBlur />
      <Vignette offset={0.3} darkness={0.6} />
    </EffectComposer>
  )
}
