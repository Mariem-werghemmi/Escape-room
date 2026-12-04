import { useEffect, useMemo } from 'react'
import * as THREE from 'three'

export interface TextTextureOptions {
  width?: number
  height?: number
  font?: string
  color?: string
  background?: string
  align?: CanvasTextAlign
  lineHeight?: number
  glow?: string
  padding?: number
  /** Lignes de balayage décoratives */
  scanlines?: boolean
  border?: string
}

/**
 * Texture de texte dessinée sur un canvas 2D (pas de police réseau : on utilise les polices
 * déjà chargées par la page, avec repli système).
 */
export function makeTextTexture(lines: string[], o: TextTextureOptions = {}): THREE.CanvasTexture {
  const w = o.width ?? 1024
  const h = o.height ?? 256
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  if (o.background) {
    ctx.fillStyle = o.background
    ctx.fillRect(0, 0, w, h)
  }
  if (o.scanlines) {
    ctx.fillStyle = 'rgba(255,255,255,0.04)'
    for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1)
  }
  if (o.border) {
    ctx.strokeStyle = o.border
    ctx.lineWidth = 4
    ctx.strokeRect(6, 6, w - 12, h - 12)
  }
  ctx.font = o.font ?? "600 64px 'JetBrains Mono', ui-monospace, monospace"
  ctx.fillStyle = o.color ?? '#ffffff'
  ctx.textAlign = o.align ?? 'center'
  ctx.textBaseline = 'middle'
  if (o.glow) {
    ctx.shadowColor = o.glow
    ctx.shadowBlur = 24
  }
  const lh = o.lineHeight ?? h / (lines.length + 1)
  const pad = o.padding ?? 40
  const x = ctx.textAlign === 'left' ? pad : ctx.textAlign === 'right' ? w - pad : w / 2
  const top = h / 2 - ((lines.length - 1) * lh) / 2
  lines.forEach((line, i) => ctx.fillText(line, x, top + i * lh))
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

/** Hook : texture mémorisée, libérée au démontage. */
export function useTextTexture(lines: string[], o: TextTextureOptions = {}) {
  const key = JSON.stringify([lines, o])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const tex = useMemo(() => makeTextTexture(lines, o), [key])
  useEffect(() => () => tex.dispose(), [tex])
  return tex
}
