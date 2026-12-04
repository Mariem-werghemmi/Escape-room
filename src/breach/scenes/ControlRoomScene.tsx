import { MeshReflectorMaterial } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import gsap from 'gsap'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { audio } from '../audio/audio'
import { BREACH_CONFIG } from '../breach.config'
import { Avatar, makePose } from '../components/Avatar'
import { useTextTexture } from '../components/canvasText'
import { FocusPanel, GuidePath, MemoryHologram, MnemosScreen, ServerWalls, Station, Steam, WallScreens } from '../components/ControlRoomProps'
import { Door } from '../components/Door'
import { Particles } from '../components/Particles'
import { SceneEnvironment } from '../components/SceneEnvironment'
import { STATIONS } from '../ctf/core/registry'
import { terminalState } from '../ctf/terminal/TerminalView'
import { input } from '../input/input'
import { moveInRoom } from '../logic/space'
import { gameNow, useBreach } from '../state/store'
import { C3D } from '../theme'
import { cinematic, nearAngle } from './cinematic'
import { CORRIDOR, DOOR_Z, guidePath, OBSTACLES, ROOM_R, STATION_FRAMES } from './controlLayout'

const C = BREACH_CONFIG.control
// Les cinématiques suivent le temps réel, même si une image est lente (sinon GSAP « lisse » et ralentit tout)
gsap.ticker.lagSmoothing(0)
const PANEL_OUT = new THREE.Vector3(-1.75, 1.45, DOOR_Z + 0.14)
const PANEL_IN = new THREE.Vector3(1.75, 1.45, DOOR_Z - 0.14)
const SKIP_TAGS = (target: EventTarget | null) => target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || (target instanceof HTMLElement && target.isContentEditable)

type CamMode = 'script' | 'follow'

/** Salle de contrôle (escape room) : cinématique, exploration, focus sur les postes, finale. */
export default function ControlRoomScene() {
  const state = useBreach((s) => s.state)
  const quality = useBreach((s) => s.quality)
  const current = useBreach((s) => s.control.station)
  const justSolved = useBreach((s) => s.control.justSolved)

  const avatar = useRef<THREE.Group>(null)
  const pose = useRef(makePose())
  const av = useRef({ x: 0, z: DOOR_Z + 7, rotY: Math.PI })
  const cam = useRef({ pos: new THREE.Vector3(0.7, 1.9, DOOR_Z + 10), target: new THREE.Vector3(0, 1.5, DOOR_Z) })
  const camMode = useRef<CamMode>('script')
  const doorOpen = useRef(0)
  const doorGlow = useRef(1)
  const panelOut = useRef<'red' | 'green'>('red')
  const panelIn = useRef<'off' | 'locked' | 'open'>('off')
  const steamStart = useRef<number | null>(null)
  const shakeUntil = useRef(0)
  const focusProgress = useRef(0)
  const restore = useRef(0)
  const dissolve = useRef(0)
  const calm = useRef(0)
  const guidePts = useRef<THREE.Vector3[]>([])
  const guideVisible = useRef(false)
  const redLights = useRef<THREE.PointLight[]>([])
  const blueLights = useRef<THREE.PointLight[]>([])
  const tls = useRef<gsap.core.Timeline[]>([])
  const lastStep = useRef(0)
  const opened = useRef(new Set<number>())

  const texOutRed = useTextTexture(['PRÉSENTEZ', 'VOTRE BADGE'], { width: 256, height: 256, color: '#ffb4b4', background: '#2a1212', border: '#f26b6b', font: "600 34px 'Inter Variable', sans-serif" })
  const texOutGreen = useTextTexture(['ACCÈS', 'AUTORISÉ'], { width: 256, height: 256, color: '#c9f0e4', background: '#123028', border: '#1f7a6b', font: "600 38px 'Inter Variable', sans-serif" })
  const texInOff = useTextTexture(['PORTE C-01'], { width: 256, height: 256, color: '#b5b4ac', background: '#141413', border: '#3a3a37', font: "600 34px 'Inter Variable', sans-serif" })
  const texInLocked = useTextTexture(['ACCÈS', 'VERROUILLÉ', 'PAR MNEMOS'], { width: 256, height: 256, color: '#ffb4b4', background: '#2a1212', border: '#f26b6b', font: "600 30px 'Inter Variable', sans-serif" })
  const texInOpen = useTextTexture(['PORTE', 'DÉVERROUILLÉE'], { width: 256, height: 256, color: '#c9f0e4', background: '#123028', border: '#1f7a6b', font: "600 30px 'Inter Variable', sans-serif" })
  const panelOutMat = useRef<THREE.MeshBasicMaterial>(null)
  const panelInMat = useRef<THREE.MeshBasicMaterial>(null)

  const track = (tl: gsap.core.Timeline) => {
    tls.current.push(tl)
    return tl
  }
  useEffect(
    () => () => {
      tls.current.forEach((t) => t.kill())
      cinematic.skip = null
      audio.setAlarm(0)
    },
    [],
  )

  /** Pose de caméra à la troisième personne, derrière l'avatar (côté sud), maintenue dans la salle. */
  const followPose = useCallback(() => {
    const a = av.current
    const pos = new THREE.Vector3(a.x * 0.85, C.camera.height, a.z + C.camera.distance)
    const r = Math.hypot(pos.x, pos.z)
    if (r > ROOM_R - 0.6) pos.multiplyScalar((ROOM_R - 0.6) / r).setY(C.camera.height)
    return { pos, target: new THREE.Vector3(a.x * 0.85, 1.1, a.z - 2.2) }
  }, [])

  // ——— 1. Cinématique d'entrée (8 plans) ———
  useEffect(() => {
    if (state !== 'CONTROL_INTRO') return
    const I = C.intro
    const a = av.current
    const p = pose.current
    const cp = cam.current
    Object.assign(a, { x: 0, z: DOOR_Z + 7, rotY: Math.PI })
    cp.pos.set(0.7, 1.9, DOOR_Z + 10)
    cp.target.set(0, 1.5, DOOR_Z)
    camMode.current = 'script'
    useBreach.getState().setControlPhase('intro', null)

    const finish = () => {
      Object.assign(a, { x: 0, z: DOOR_Z - 2.6, rotY: Math.PI })
      Object.assign(p, { walk: 0, reach: 0, startle: 0, headYaw: 0 })
      doorOpen.current = 0
      panelOut.current = 'green'
      panelIn.current = 'locked'
      camMode.current = 'follow'
      cinematic.skip = null
      audio.setAlarm(0.25)
      useBreach.getState().setControlPhase('explore', null)
      useBreach.getState().advance('CONTROL_ROOM')
    }

    const tl = track(gsap.timeline({ onComplete: finish }))
    // Plan 1 — l'avatar marche vers la grande porte, caméra de dos
    const walkTo = { x: -1.1, z: DOOR_Z + 0.95 }
    tl.to(a, { x: walkTo.x, z: walkTo.z, duration: I.walk, ease: 'none' }, 0)
    tl.to(p, { walk: 1, duration: 0.25 }, 0).to(p, { walk: 0, duration: 0.3 }, I.walk - 0.3)
    tl.to(cp.pos, { x: 0.4, y: 1.85, z: DOOR_Z + 3.9, duration: I.walk, ease: 'power1.inOut' }, 0)
    tl.to(cp.target, { x: -0.6, y: 1.55, z: DOOR_Z - 0.5, duration: I.walk, ease: 'power1.inOut' }, 0)
    for (let t = 0.2; t < I.walk - 0.2; t += 0.42) tl.call(() => audio.step(), [], t)
    // Plan 2 — il lève la main vers le panneau de contrôle
    const t1 = I.walk
    const face = nearAngle(Math.atan2(PANEL_OUT.x - walkTo.x, PANEL_OUT.z - walkTo.z), Math.PI)
    tl.to(a, { rotY: face, duration: 0.4, ease: 'power2.out' }, t1)
    tl.to(p, { reach: 1, duration: 0.5, ease: 'power2.out' }, t1 + 0.15)
    tl.to(cp.pos, { x: -2.9, y: 1.75, z: DOOR_Z + 2.4, duration: 0.7, ease: 'power2.inOut' }, t1)
    tl.to(cp.target, { x: -1.5, y: 1.45, z: DOOR_Z + 0.3, duration: 0.7, ease: 'power2.inOut' }, t1)
    // Plan 3 — le panneau passe au vert, la porte s'ouvre (vapeur, lumière, son lourd)
    const t2 = t1 + I.raiseHand
    tl.call(() => {
      panelOut.current = 'green'
      audio.panelOk()
    }, [], t2)
    tl.to(p, { reach: 0, duration: 0.4 }, t2 + 0.15)
    tl.to(a, { rotY: Math.PI, duration: 0.5 }, t2 + 0.2)
    tl.call(() => {
      audio.heavyDoor()
      audio.steam()
      steamStart.current = gameNow()
    }, [], t2 + 0.3)
    tl.to(doorOpen, { current: 1, duration: I.doorOpen - 0.4, ease: 'power2.inOut' }, t2 + 0.3)
    tl.to(cp.pos, { x: 0.3, y: 1.8, z: DOOR_Z + 4.6, duration: 1.1, ease: 'power2.inOut' }, t2 + 0.2)
    tl.to(cp.target, { x: 0, y: 1.7, z: DOOR_Z - 3, duration: 1.1, ease: 'power2.inOut' }, t2 + 0.2)
    // Plan 4 — il entre ; la caméra passe devant lui et montre son visage éclairé par les écrans
    const t3 = t2 + I.doorOpen
    tl.to(a, { x: 0, z: DOOR_Z - 2.6, duration: I.walkIn, ease: 'none' }, t3)
    tl.to(p, { walk: 1, duration: 0.2 }, t3).to(p, { walk: 0, duration: 0.25 }, t3 + I.walkIn - 0.25)
    for (let t = t3 + 0.2; t < t3 + I.walkIn - 0.2; t += 0.42) tl.call(() => audio.step(), [], t)
    tl.to(cp.pos, { x: 1.7, y: 3.1, z: DOOR_Z - 0.6, duration: I.walkIn * 0.45, ease: 'power1.in' }, t3)
    tl.to(cp.pos, { x: 0.45, y: 1.72, z: DOOR_Z - 5.4, duration: I.walkIn * 0.55, ease: 'power1.out' }, t3 + I.walkIn * 0.45)
    tl.to(cp.target, { x: 0, y: 1.62, z: DOOR_Z - 2.6, duration: I.walkIn, ease: 'power1.inOut' }, t3)
    // Plan 5 — la porte se referme brutalement
    const t4 = t3 + I.walkIn
    tl.to(doorOpen, { current: 0, duration: I.slam, ease: 'power4.in' }, t4)
    tl.call(() => {
      audio.slam()
      if (!useBreach.getState().reducedMotion) shakeUntil.current = gameNow() + 0.35
    }, [], t4 + I.slam)
    // Plan 6 — sursaut, il se retourne vers la porte
    const t5 = t4 + I.slam
    tl.to(p, { startle: 1, duration: 0.1, ease: 'power3.out' }, t5)
    tl.to(p, { startle: 0.25, duration: 0.6 }, t5 + 0.15)
    tl.to(a, { rotY: nearAngle(0, Math.PI), duration: 0.75, ease: 'power2.inOut' }, t5 + 0.15)
    tl.to(p, { headYaw: 0.35, duration: 0.25 }, t5 + 0.1).to(p, { headYaw: 0, duration: 0.5 }, t5 + 0.5)
    tl.to(cp.pos, { x: 1.9, y: 1.8, z: DOOR_Z - 6.0, duration: 0.8, ease: 'power2.inOut' }, t5)
    tl.to(cp.target, { x: 0, y: 1.7, z: DOOR_Z, duration: 0.8, ease: 'power2.inOut' }, t5)
    // Plan 7 — le panneau de la porte devient rouge : ACCÈS VERROUILLÉ PAR MNEMOS
    const t6 = t5 + I.startle
    tl.call(() => {
      panelIn.current = 'locked'
      audio.panelDenied()
      useBreach.getState().setGlitch(0.4)
    }, [], t6)
    tl.to(cp.pos, { x: 1.0, y: 1.65, z: DOOR_Z - 2.2, duration: 0.9, ease: 'power2.inOut' }, t6)
    tl.to(cp.target, { x: 1.75, y: 1.5, z: DOOR_Z - 0.1, duration: 0.9, ease: 'power2.inOut' }, t6)
    // Plan 8 — il se retourne lentement ; la caméra recule et révèle la salle
    const t7 = t6 + I.lockedHold
    tl.to(a, { rotY: nearAngle(Math.PI, nearAngle(0, Math.PI)), duration: 1.6, ease: 'power1.inOut' }, t7)
    tl.to(p, { startle: 0, duration: 0.8 }, t7)
    tl.to(cp.pos, { x: 0, y: 4.6, z: DOOR_Z - 0.7, duration: I.reveal, ease: 'power2.inOut' }, t7)
    tl.to(cp.target, { x: 0, y: 1.6, z: -3, duration: I.reveal, ease: 'power2.inOut' }, t7)
    tl.call(() => useBreach.getState().say(C.welcome), [], t7 + 0.8)

    cinematic.skip = () => {
      tl.progress(1, true)
      tl.kill()
      useBreach.getState().say(C.welcome)
      finish()
    }
  }, [state])

  // Arrivée directe (dev) dans la salle jouable ou la finale
  useEffect(() => {
    if (state === 'CONTROL_INTRO') return
    Object.assign(av.current, { x: 0, z: DOOR_Z - 2.6, rotY: Math.PI })
    panelOut.current = 'green'
    panelIn.current = 'locked'
    camMode.current = 'follow'
    const f = followPose()
    cam.current.pos.copy(f.pos)
    cam.current.target.copy(f.target)
    if (state === 'CONTROL_ROOM') audio.setAlarm(0.25)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ——— 2. Utiliser un poste : placement, frappe, focus sur l'écran ———
  const startApproach = useCallback(
    (i: number) => {
      const f = STATION_FRAMES[i]
      const a = av.current
      const p = pose.current
      const cp = cam.current
      const faceDesk = nearAngle(Math.atan2(-f.forward.x, -f.forward.z), a.rotY)
      const tl = track(gsap.timeline())
      tl.to(a, { x: f.stand.x, z: f.stand.z, duration: C.approachDuration, ease: 'power1.inOut' }, 0)
      tl.to(a, { rotY: faceDesk, duration: C.approachDuration * 0.8, ease: 'power2.out' }, 0)
      tl.to(p, { walk: 0.7, duration: 0.15 }, 0).to(p, { walk: 0, duration: 0.2 }, C.approachDuration - 0.2)
      tl.to(p, { typing: 1, duration: 0.35, ease: 'power2.out' }, C.approachDuration)
      tl.call(() => audio.boot(), [], C.approachDuration + 0.1)
      tl.call(
        () => {
          camMode.current = 'script'
          useBreach.getState().setControlPhase('focus', i)
          if (!opened.current.has(i)) {
            opened.current.add(i)
            useBreach.getState().say(STATIONS[i].mnemos.open)
          }
        },
        [],
        C.approachDuration + 0.3,
      )
      // La caméra quitte la troisième personne et avance vers l'écran qui se détache et s'agrandit
      tl.to(focusProgress, { current: 1, duration: C.focusDuration, ease: 'power2.inOut' }, C.approachDuration + 0.3)
      tl.to(cp.pos, { x: f.focusCam.x, y: f.focusCam.y, z: f.focusCam.z, duration: C.focusDuration, ease: 'power2.inOut' }, C.approachDuration + 0.3)
      tl.to(cp.target, { x: f.focusTarget.x, y: f.focusTarget.y, z: f.focusTarget.z, duration: C.focusDuration, ease: 'power2.inOut' }, C.approachDuration + 0.3)
    },
    [],
  )

  /** Échap / Quitter : le panneau retourne dans le moniteur, la caméra revient derrière l'avatar. */
  const exitFocus = useCallback(
    (onDone?: () => void) => {
      const st = useBreach.getState()
      const i = st.control.station
      if (i === null || (st.control.phase !== 'focus' && st.control.phase !== 'transition')) return
      st.setControlPhase(st.control.phase === 'transition' ? 'transition' : 'closing', i)
      const f = STATION_FRAMES[i]
      const back = { x: f.stand.x + f.forward.x * 0.5, z: f.stand.z + f.forward.z * 0.5 }
      const target = { ...followPose() }
      const tl = track(
        gsap.timeline({
          onComplete: () => {
            camMode.current = 'follow'
            if (onDone) onDone()
            else useBreach.getState().setControlPhase('explore', null)
          },
        }),
      )
      tl.to(focusProgress, { current: 0, duration: 0.9, ease: 'power2.inOut' }, 0)
      tl.to(cam.current.pos, { x: target.pos.x, y: target.pos.y, z: target.pos.z, duration: 0.9, ease: 'power2.inOut' }, 0)
      tl.to(cam.current.target, { x: target.target.x, y: target.target.y, z: target.target.z, duration: 0.9, ease: 'power2.inOut' }, 0)
      // L'avatar se redresse et recule du bureau
      tl.to(pose.current, { typing: 0, duration: 0.35 }, 0.55)
      tl.to(av.current, { x: back.x, z: back.z, duration: 0.45, ease: 'power1.out' }, 0.75)
    },
    [followPose],
  )

  const tryUse = useCallback(
    (i: number) => {
      const st = useBreach.getState()
      const near = Math.hypot(av.current.x - STATION_FRAMES[i].stand.x, av.current.z - STATION_FRAMES[i].stand.z) <= C.interactRadius
      if (st.control.phase !== 'explore') return
      if (!near) {
        st.notify('Approchez-vous du poste', 'info', 1800)
        return
      }
      const r = st.requestStation(i)
      if (r === 'ok') startApproach(i)
      else if (r === 'locked') audio.panelDenied()
    },
    [startApproach],
  )

  // Clavier : E pour utiliser, Échap pour quitter l'écran
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const st = useBreach.getState()
      if (st.state !== 'CONTROL_ROOM') return
      if (e.code === 'Escape' && st.control.phase === 'focus' && !terminalState.pagerOpen) {
        e.preventDefault()
        exitFocus()
        return
      }
      if (SKIP_TAGS(e.target)) return
      if (e.code === 'KeyE' && !e.repeat && st.control.phase === 'explore') {
        const a = av.current
        const near = STATION_FRAMES.find((f) => Math.hypot(a.x - f.stand.x, a.z - f.stand.z) <= C.interactRadius)
        if (near) tryUse(near.index)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [exitFocus, tryUse])

  // Bouton « Quitter » de l'écran (événement émis par l'interface DOM)
  useEffect(() => {
    const onExit = () => exitFocus()
    window.addEventListener('breach:exit-station', onExit)
    return () => window.removeEventListener('breach:exit-station', onExit)
  }, [exitFocus])

  // ——— 3. Poste résolu : clé, retour de l'écran, réaction de MNEMOS, poste suivant ———
  useEffect(() => {
    if (justSolved === null) return
    const st = useBreach.getState()
    st.setControlPhase('transition', justSolved)
    const t1 = window.setTimeout(() => audio.keyCollect(), 1300)
    const t2 = window.setTimeout(() => {
      exitFocus(() => {
        const s = useBreach.getState()
        s.say(STATIONS[justSolved].mnemos.done)
        s.clearJustSolved()
        if (s.control.solved.every(Boolean)) window.setTimeout(() => useBreach.getState().advance('FINALE'), 1800)
        else {
          audio.lockShatter()
          s.setControlPhase('explore', null)
        }
      })
    }, 2300)
    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
    }
  }, [justSolved, exitFocus])

  // ——— 4. Finale ———
  useEffect(() => {
    if (state !== 'FINALE') return
    const st = useBreach.getState()
    st.setControlPhase('finale', null)
    camMode.current = 'script'
    const a = av.current
    const p = pose.current
    const cp = cam.current
    const tl = track(gsap.timeline({ onComplete: () => useBreach.getState().advance('ARCHIVES_RESTORED') }))
    tl.to(cp.pos, { x: 0, y: 4.2, z: 7.6, duration: 1.6, ease: 'power2.inOut' }, 0)
    tl.to(cp.target, { x: 0, y: 1.8, z: 0, duration: 1.6, ease: 'power2.inOut' }, 0)
    // Les clés volent vers l'hologramme (animation DOM dans le HUD), qui se reconstruit
    tl.call(() => audio.finale(), [], 1.9)
    tl.to(restore, { current: 1, duration: 3, ease: 'power2.inOut' }, 1.9)
    tl.call(() => useBreach.getState().say(C.finaleMessage), [], 5)
    tl.to(cp.pos, { x: 0, y: 3.6, z: -2.4, duration: 1.3, ease: 'power2.inOut' }, 6)
    tl.to(cp.target, { x: 0, y: 4.0, z: -ROOM_R, duration: 1.3, ease: 'power2.inOut' }, 6)
    tl.call(() => audio.glitch(), [], 7)
    tl.to(dissolve, { current: 1, duration: 2.4, ease: 'power1.in' }, 7)
    // La salle passe au bleu, les alarmes s'arrêtent
    tl.to(calm, { current: 1, duration: 1.4 }, 9.4)
    tl.call(() => audio.setAlarm(0), [], 9.4)
    // La porte se déverrouille et s'ouvre
    tl.call(() => {
      panelIn.current = 'open'
      audio.panelOk()
    }, [], 10.6)
    tl.call(() => {
      audio.heavyDoor()
      audio.steam()
      steamStart.current = gameNow()
    }, [], 11)
    tl.to(doorOpen, { current: 1, duration: 1.6, ease: 'power2.inOut' }, 11)
    // L'avatar se retourne vers la sortie et marche dans la lumière, filmé de dos
    const turn = nearAngle(Math.atan2(0 - a.x, DOOR_Z - 1 - a.z), a.rotY)
    tl.to(a, { rotY: turn, duration: 0.8, ease: 'power2.inOut' }, 11)
    tl.to(cp.pos, { x: a.x * 0.5 + 0.6, y: 2.2, z: (a.z + DOOR_Z) / 2 - 4.5, duration: 1.4, ease: 'power2.inOut' }, 11)
    tl.to(cp.target, { x: 0, y: 1.6, z: DOOR_Z + 4, duration: 1.4, ease: 'power2.inOut' }, 11)
    tl.to(a, { x: 0, z: DOOR_Z - 1, duration: 2.4, ease: 'none' }, 11.8)
    tl.to(a, { rotY: nearAngle(0, turn), duration: 0.6 }, 13.6)
    tl.to(a, { z: DOOR_Z + 4.5, duration: 2.6, ease: 'none' }, 14.2)
    tl.to(p, { walk: 1, duration: 0.2 }, 11.8).to(p, { walk: 0, duration: 0.3 }, 16.5)
    for (let t = 12; t < 16.6; t += 0.42) tl.call(() => audio.step(), [], t)
    tl.to(cp.pos, { x: 0.4, y: 1.9, z: DOOR_Z - 4.2, duration: 2.4, ease: 'none' }, 12.6)
    tl.to(cp.pos, { x: 0.3, y: 1.9, z: DOOR_Z - 0.6, duration: 2.6, ease: 'none' }, 15)
    tl.to({}, { duration: 0.8 }, 17.4)
  }, [state])

  // Accès de test (développement uniquement)
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const w = window as unknown as Record<string, unknown>
    w.__control = {
      av: () => ({ ...av.current }),
      stand: (i: number) => ({ x: STATION_FRAMES[i].stand.x, z: STATION_FRAMES[i].stand.z }),
      teleport: (x: number, z: number) => Object.assign(av.current, { x, z }),
      use: (i: number) => tryUse(i),
    }
    return () => void delete w.__control
  }, [tryUse])

  // ——— Boucle de jeu ———
  useFrame((s, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1)
    const t = s.clock.elapsedTime
    const st = useBreach.getState()
    const a = av.current
    const phase = st.control.phase

    if (st.state === 'CONTROL_ROOM' && phase === 'explore' && !st.fading) {
      const v = input.moveVector()
      const mag = Math.hypot(v.x, v.z)
      if (mag > 0.05) {
        const n = moveInRoom(a.x, a.z, v.x * C.moveSpeed * dt, v.z * C.moveSpeed * dt, C.avatarRadius, ROOM_R - 0.35, OBSTACLES)
        a.x = n.x
        a.z = n.z
        a.rotY += (nearAngle(Math.atan2(v.x, v.z), a.rotY) - a.rotY) * (1 - Math.exp(-dt * 12))
        if (t - lastStep.current > 0.36) {
          lastStep.current = t
          audio.step()
        }
      }
      pose.current.walk = mag
      // Poste le plus proche : invite contextuelle
      const near = STATION_FRAMES.find((f) => Math.hypot(a.x - f.stand.x, a.z - f.stand.z) <= C.interactRadius)
      const solved = st.control.solved
      const next = solved.indexOf(false)
      if (near) {
        const i = near.index
        st.setPrompt(solved[i] ? `${STATIONS[i].code} — mission accomplie` : i === next ? `Appuyez sur E pour utiliser le ${STATIONS[i].code.toLowerCase()}` : `${STATIONS[i].code} — ${C.lockedMessage.toLowerCase()}`)
      } else st.setPrompt(next >= 0 ? `Rejoignez le ${STATIONS[next].code.toLowerCase()} en suivant le chemin lumineux` : null)
      // Chemin lumineux vers le poste actif
      if (next >= 0) {
        const f = STATION_FRAMES[next]
        guidePts.current = guidePath(new THREE.Vector3(a.x, 0, a.z), f.stand)
        guideVisible.current = Math.hypot(a.x - f.stand.x, a.z - f.stand.z) > 0.9
      } else guideVisible.current = false
    } else {
      guideVisible.current = false
      if (st.prompt && phase !== 'explore') st.setPrompt(null)
    }

    // Avatar
    if (avatar.current) {
      avatar.current.position.set(a.x, 0, a.z)
      avatar.current.rotation.y = a.rotY
    }

    // Caméra : scriptée (GSAP) ou suivi amorti
    const cp = cam.current
    if (camMode.current === 'follow') {
      const f = followPose()
      const k = 1 - Math.exp(-dt * C.camera.damping)
      cp.pos.lerp(f.pos, k)
      cp.target.lerp(f.target, k)
    }
    s.camera.position.copy(cp.pos)
    const now = gameNow()
    if (now < shakeUntil.current) {
      const amp = (shakeUntil.current - now) * 0.25
      s.camera.position.x += (Math.random() - 0.5) * amp
      s.camera.position.y += (Math.random() - 0.5) * amp
    }
    s.camera.lookAt(cp.target)

    // Panneaux de la porte
    if (panelOutMat.current) panelOutMat.current.map = panelOut.current === 'green' ? texOutGreen : texOutRed
    if (panelInMat.current) panelInMat.current.map = panelIn.current === 'locked' ? texInLocked : panelIn.current === 'open' ? texInOpen : texInOff

    // Lumières : rouge MNEMOS → bleu restauré
    const pulse = 0.5 + 0.5 * Math.sin(t * 2.4)
    redLights.current.forEach((l) => (l.intensity = (1 - calm.current) * (6 + pulse * 10)))
    blueLights.current.forEach((l, i) => (l.intensity = (i === 0 ? 22 : 10) + calm.current * 30))
  })

  const doorFrameMat = <meshStandardMaterial color="#232321" metalness={0.8} roughness={0.3} />
  const wallGeo = useMemo(() => {
    const gap = 0.24
    return new THREE.CylinderGeometry(ROOM_R, ROOM_R, 7, 96, 1, true, gap, Math.PI * 2 - gap * 2)
  }, [])
  useEffect(() => () => wallGeo.dispose(), [wallGeo])

  return (
    <>
      <color attach="background" args={['#0d0d0c']} />
      <fog attach="fog" args={['#0d0d0c', 12, 40]} />
      <SceneEnvironment intensity={0.7} alert={0.5} />
      <ambientLight intensity={0.22} color="#a9bfd6" />
      {/* Lumières bleues des systèmes ; rouges pour ce que contrôle MNEMOS */}
      <pointLight ref={(l) => void (l && (blueLights.current[0] = l))} position={[0, 5.5, -1]} distance={24} color={C3D.blueLight} castShadow={quality === 'HIGH'} />
      <pointLight ref={(l) => void (l && (blueLights.current[1] = l))} position={[0, 2.2, DOOR_Z - 4]} distance={7} color={C3D.blueLight} />
      <pointLight ref={(l) => void (l && (redLights.current[0] = l))} position={[0, 4.5, -ROOM_R + 1.5]} distance={14} color={C3D.redLight} />
      <pointLight ref={(l) => void (l && (redLights.current[1] = l))} position={[-7, 3, 2]} distance={10} color={C3D.redLight} />
      <pointLight ref={(l) => void (l && (redLights.current[2] = l))} position={[7, 3, 2]} distance={10} color={C3D.redLight} />
      {/* Couloir sombre devant la porte, lumière chaude au loin */}
      <pointLight position={[0, 2.6, DOOR_Z + 4]} intensity={6} distance={8} color={C3D.blueLight} />
      <pointLight position={[0, 2.4, CORRIDOR.maxZ - 0.5]} intensity={14} distance={9} color={C3D.warm} />

      {/* Sol réfléchissant */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[ROOM_R, 96]} />
        {quality === 'HIGH' ? (
          <MeshReflectorMaterial resolution={512} blur={[300, 80]} mixBlur={0.9} mixStrength={1.2} mirror={0.5} roughness={0.4} metalness={0.3} color="#1b1b1a" depthScale={0.3} minDepthThreshold={0.6} maxDepthThreshold={1.2} />
        ) : (
          <meshStandardMaterial color="#1b1b1a" metalness={0.5} roughness={0.35} />
        )}
      </mesh>
      {[3.2, 6.2, 9.2].map((r) => (
        <mesh key={r} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]}>
          <ringGeometry args={[r, r + 0.025, 128]} />
          <meshBasicMaterial color="#2f5d8c" transparent opacity={0.5} />
        </mesh>
      ))}
      {/* Murs (ouverture de la porte au sud), plafond, bandeaux bleus */}
      <mesh geometry={wallGeo} position={[0, 3.5, 0]}>
        <meshStandardMaterial color="#1e1e1c" metalness={0.5} roughness={0.55} side={THREE.BackSide} />
      </mesh>
      <mesh position={[0, 7, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <circleGeometry args={[ROOM_R, 64]} />
        <meshStandardMaterial color="#141413" side={THREE.DoubleSide} />
      </mesh>
      {[0.6, 6.4].map((y) => (
        <mesh key={y} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[ROOM_R - 0.05, 0.025, 6, 160]} />
          <meshStandardMaterial color="#000" emissive={C3D.blueLight} emissiveIntensity={1.4} toneMapped={false} />
        </mesh>
      ))}
      <ServerWalls radius={ROOM_R} />
      <WallScreens radius={ROOM_R} />
      <MnemosScreen position={[0, 4.0, -ROOM_R + 0.35]} dissolveRef={dissolve} />
      <MemoryHologram restoreRef={restore} />

      {STATION_FRAMES.map((f) => (
        <Station key={f.index} frame={f} onUse={tryUse} />
      ))}
      {STATION_FRAMES.map((f) => (
        <FocusPanel key={`p${f.index}`} frame={f} progress={focusProgress} current={current === f.index} />
      ))}
      <GuidePath pointsRef={guidePts} visibleRef={guideVisible} />

      {/* Porte d'entrée : cadre, panneaux de contrôle, couloir */}
      <group position={[0, 0, DOOR_Z]}>
        <Door width={2.6} height={3.4} openRef={doorOpen} glowRef={doorGlow} color={C3D.blueLight} lightColor={C3D.warmWhite} />
        {[-1, 1].map((sd) => (
          <mesh key={sd} position={[sd * 2.25, 3.5, 0]}>
            <boxGeometry args={[1.7, 7, 0.5]} />
            {doorFrameMat}
          </mesh>
        ))}
        <mesh position={[0, 5.3, 0]}>
          <boxGeometry args={[2.8, 3.4, 0.5]} />
          {doorFrameMat}
        </mesh>
      </group>
      <mesh position={PANEL_OUT}>
        <planeGeometry args={[0.36, 0.36]} />
        <meshBasicMaterial ref={panelOutMat} map={texOutRed} toneMapped={false} />
      </mesh>
      <mesh position={PANEL_IN} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[0.5, 0.5]} />
        <meshBasicMaterial ref={panelInMat} map={texInOff} toneMapped={false} />
      </mesh>
      <group>
        <mesh position={[0, 0, (CORRIDOR.minZ + CORRIDOR.maxZ) / 2]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[CORRIDOR.maxX - CORRIDOR.minX, CORRIDOR.maxZ - CORRIDOR.minZ]} />
          <meshStandardMaterial color="#232321" metalness={0.5} roughness={0.4} />
        </mesh>
        {[-1, 1].map((sd) => (
          <mesh key={sd} position={[sd * (CORRIDOR.maxX + 0.2), 2, (CORRIDOR.minZ + CORRIDOR.maxZ) / 2]}>
            <boxGeometry args={[0.4, 4, CORRIDOR.maxZ - CORRIDOR.minZ]} />
            <meshStandardMaterial color="#1e1e1c" metalness={0.6} roughness={0.4} />
          </mesh>
        ))}
        <mesh position={[0, 4, (CORRIDOR.minZ + CORRIDOR.maxZ) / 2]}>
          <boxGeometry args={[CORRIDOR.maxX * 2 + 0.8, 0.2, CORRIDOR.maxZ - CORRIDOR.minZ]} />
          <meshStandardMaterial color="#141413" />
        </mesh>
        {[-1, 1].map((sd) => (
          <mesh key={`s${sd}`} position={[sd * CORRIDOR.maxX, 0.25, (CORRIDOR.minZ + CORRIDOR.maxZ) / 2]}>
            <boxGeometry args={[0.03, 0.03, CORRIDOR.maxZ - CORRIDOR.minZ]} />
            <meshStandardMaterial color="#000" emissive={C3D.blueLight} emissiveIntensity={1.5} toneMapped={false} />
          </mesh>
        ))}
      </group>
      <Steam at={new THREE.Vector3(0, 0.1, DOOR_Z + 0.3)} startRef={steamStart} />

      <Particles count={180} area={[20, 6, 20]} center={[0, 3, 0]} color={C3D.blueLight} speed={0.08} size={0.03} />

      <group ref={avatar}>
        <Avatar pose={pose} castShadow={quality === 'HIGH'} />
      </group>
    </>
  )
}
