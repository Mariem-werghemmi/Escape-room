/**
 * Moteur audio procédural (WebAudio). Aucun fichier son : pas de licence ni de réseau.
 * Le contexte audio n'est créé qu'après le premier geste de l'utilisateur (règle d'autoplay).
 */

type Ctx = AudioContext

class AudioEngine {
  private ctx: Ctx | null = null
  private master: GainNode | null = null
  private ambience: { gain: GainNode; nodes: AudioScheduledSourceNode[] } | null = null
  private alarm: { gain: GainNode; osc: OscillatorNode; lfo: OscillatorNode } | null = null
  private muted = false
  private noiseBuffer: AudioBuffer | null = null

  /** À appeler dans un gestionnaire de clic / touche. */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (!AC) return
      this.ctx = new AC()
      this.master = this.ctx.createGain()
      this.master.gain.value = this.muted ? 0 : 0.8
      this.master.connect(this.ctx.destination)
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume()
  }

  get ready() {
    return !!this.ctx && this.ctx.state === 'running'
  }

  setMuted(m: boolean) {
    this.muted = m
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05)
  }

  private noise(): AudioBuffer | null {
    if (!this.ctx) return null
    if (!this.noiseBuffer) {
      const len = this.ctx.sampleRate * 2
      this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate)
      const d = this.noiseBuffer.getChannelData(0)
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
    }
    return this.noiseBuffer
  }

  /** Bip simple avec enveloppe. */
  private tone(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.15, endFreq?: number, delay = 0) {
    const ctx = this.ctx
    if (!ctx || !this.master) return
    const t = ctx.currentTime + delay
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, t)
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, t + dur)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    osc.connect(g).connect(this.master)
    osc.start(t)
    osc.stop(t + dur + 0.05)
  }

  private noiseBurst(dur: number, vol: number, filterFreq: number, type: BiquadFilterType = 'bandpass') {
    const ctx = this.ctx
    const buf = this.noise()
    if (!ctx || !buf || !this.master) return
    const src = ctx.createBufferSource()
    src.buffer = buf
    const f = ctx.createBiquadFilter()
    f.type = type
    f.frequency.value = filterFreq
    const g = ctx.createGain()
    const t = ctx.currentTime
    g.gain.setValueAtTime(vol, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(f).connect(g).connect(this.master)
    src.start(t, Math.random())
    src.stop(t + dur)
  }

  // ——— Ambiance ———
  startAmbience(level = 0.5) {
    const ctx = this.ctx
    if (!ctx || !this.master || this.ambience) return
    const gain = ctx.createGain()
    gain.gain.value = 0
    gain.gain.setTargetAtTime(0.12 * level, ctx.currentTime, 1.2)
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 420
    filter.connect(gain).connect(this.master)
    const nodes: AudioScheduledSourceNode[] = []
    for (const [f, type] of [
      [55, 'sawtooth'],
      [55.4, 'sawtooth'],
      [82.4, 'triangle'],
      [110.2, 'sine'],
    ] as [number, OscillatorType][]) {
      const o = ctx.createOscillator()
      o.type = type
      o.frequency.value = f
      o.connect(filter)
      o.start()
      nodes.push(o)
    }
    // Lente respiration du filtre
    const lfo = ctx.createOscillator()
    const lfoGain = ctx.createGain()
    lfo.frequency.value = 0.07
    lfoGain.gain.value = 180
    lfo.connect(lfoGain).connect(filter.frequency)
    lfo.start()
    nodes.push(lfo)
    this.ambience = { gain, nodes }
  }

  setAmbienceLevel(level: number) {
    if (this.ctx && this.ambience) this.ambience.gain.gain.setTargetAtTime(0.12 * level, this.ctx.currentTime, 0.8)
  }

  // ——— Alarme continue (salle des serveurs) ———
  setAlarm(level: number) {
    const ctx = this.ctx
    if (!ctx || !this.master) return
    if (!this.alarm && level > 0) {
      const gain = ctx.createGain()
      gain.gain.value = 0
      const osc = ctx.createOscillator()
      osc.type = 'square'
      osc.frequency.value = 660
      const lfo = ctx.createOscillator()
      const lfoGain = ctx.createGain()
      lfo.type = 'square'
      lfo.frequency.value = 1.4
      lfoGain.gain.value = 180
      lfo.connect(lfoGain).connect(osc.frequency)
      const f = ctx.createBiquadFilter()
      f.type = 'lowpass'
      f.frequency.value = 1500
      osc.connect(f).connect(gain).connect(this.master)
      osc.start()
      lfo.start()
      this.alarm = { gain, osc, lfo }
    }
    if (this.alarm) this.alarm.gain.gain.setTargetAtTime(0.035 * level, ctx.currentTime, level === 0 ? 0.9 : 0.2)
  }

  // ——— Effets ponctuels ———
  uiClick() {
    this.tone(1200, 0.06, 'square', 0.05)
  }
  typeTick() {
    this.tone(1800 + Math.random() * 400, 0.025, 'square', 0.018)
  }
  glitch() {
    this.noiseBurst(0.18, 0.25, 2400)
    this.tone(90, 0.15, 'sawtooth', 0.08, 40)
  }
  door() {
    this.noiseBurst(1.1, 0.18, 500, 'lowpass')
    this.tone(70, 1.0, 'sine', 0.2, 140)
  }
  detected() {
    for (let i = 0; i < 3; i++) this.tone(880, 0.16, 'sawtooth', 0.12, 440, i * 0.2)
    this.noiseBurst(0.3, 0.2, 1800)
  }
  teleport() {
    this.tone(200, 0.55, 'sine', 0.16, 1600)
    this.noiseBurst(0.5, 0.08, 3000, 'highpass')
  }
  scan() {
    this.tone(400, 0.6, 'sine', 0.12, 1400)
    this.tone(600, 0.6, 'triangle', 0.06, 2000, 0.05)
  }
  powerDown() {
    this.tone(900, 1.2, 'sawtooth', 0.1, 60)
  }
  powerUpWarning() {
    this.tone(80, 1.0, 'sawtooth', 0.1, 600)
    this.tone(1000, 0.08, 'square', 0.06, undefined, 0.5)
    this.tone(1000, 0.08, 'square', 0.06, undefined, 0.8)
  }
  warning() {
    this.tone(320, 0.22, 'square', 0.08)
    this.tone(240, 0.3, 'square', 0.08, undefined, 0.22)
  }
  disconnect() {
    this.noiseBurst(0.35, 0.35, 3500)
    this.tone(500, 0.5, 'sawtooth', 0.1, 60)
  }
  success() {
    ;[523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone(f, 0.9, 'sine', 0.08, undefined, i * 0.12))
  }
  step() {
    this.noiseBurst(0.06, 0.05, 250, 'lowpass')
  }

  // ——— Salle des serveurs / salle de contrôle ———
  jump() {
    this.tone(220, 0.18, 'triangle', 0.06, 420)
  }
  land() {
    this.noiseBurst(0.12, 0.12, 180, 'lowpass')
  }
  shutdown() {
    this.tone(320, 2.0, 'sawtooth', 0.12, 30)
    this.tone(160, 2.0, 'sine', 0.15, 20)
    this.noiseBurst(1.2, 0.06, 900, 'lowpass')
  }
  /** Lourde porte mécanique : grondement + cliquetis */
  heavyDoor() {
    this.tone(48, 1.8, 'sawtooth', 0.16, 70)
    this.noiseBurst(1.6, 0.16, 300, 'lowpass')
    ;[0, 0.45, 0.9].forEach((d) => this.tone(140, 0.09, 'square', 0.06, 90, d))
  }
  steam() {
    this.noiseBurst(1.4, 0.14, 4000, 'highpass')
  }
  slam() {
    this.noiseBurst(0.45, 0.45, 160, 'lowpass')
    this.tone(60, 0.5, 'square', 0.25, 30)
  }
  panelOk() {
    this.tone(880, 0.12, 'sine', 0.08)
    this.tone(1320, 0.18, 'sine', 0.08, undefined, 0.12)
  }
  panelDenied() {
    this.tone(220, 0.25, 'square', 0.1)
    this.tone(160, 0.35, 'square', 0.1, undefined, 0.22)
  }
  boot() {
    this.tone(300, 0.5, 'sine', 0.07, 900)
    this.tone(900, 0.08, 'square', 0.04, undefined, 0.55)
  }
  keyCollect() {
    ;[987.77, 1318.5, 1975.5].forEach((f, i) => this.tone(f, 0.35, 'sine', 0.07, undefined, i * 0.08))
  }
  lockShatter() {
    this.noiseBurst(0.6, 0.25, 5000, 'highpass')
    this.tone(1400, 0.4, 'triangle', 0.06, 300)
  }
  finale() {
    ;[261.63, 329.63, 392, 523.25, 659.25, 783.99].forEach((f, i) => this.tone(f, 2.4, 'sine', 0.06, undefined, i * 0.18))
  }

  stopAll() {
    if (!this.ctx) return
    this.ambience?.nodes.forEach((n) => n.stop())
    this.ambience = null
    if (this.alarm) {
      this.alarm.osc.stop()
      this.alarm.lfo.stop()
      this.alarm = null
    }
  }

  /** Libère toutes les ressources audio (sortie de l'expérience). */
  dispose() {
    this.stopAll()
    void this.ctx?.close()
    this.ctx = null
    this.master = null
    this.noiseBuffer = null
  }
}

export const audio = new AudioEngine()
