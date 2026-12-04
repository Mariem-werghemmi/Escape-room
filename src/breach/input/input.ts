/**
 * Entrées de déplacement partagées entre le clavier et le joystick tactile.
 * On utilise event.code (position physique) : WASD en QWERTY correspond à ZQSD en AZERTY,
 * les deux dispositions fonctionnent donc sans configuration.
 */

const FORWARD = new Set(['ArrowUp', 'KeyW'])
const BACK = new Set(['ArrowDown', 'KeyS'])
const LEFT = new Set(['ArrowLeft', 'KeyA'])
const RIGHT = new Set(['ArrowRight', 'KeyD'])
export const MOVE_CODES = new Set([...FORWARD, ...BACK, ...LEFT, ...RIGHT])

const pressed = new Set<string>()
let jumpRequested = false
/** Vecteur du joystick virtuel, x : droite, y : avant, dans [-1, 1] */
const joystick = { x: 0, y: 0 }

export const input = {
  press(code: string) {
    pressed.add(code)
  },
  release(code: string) {
    pressed.delete(code)
  },
  /** Demande de saut (Espace ou bouton tactile), consommée par la boucle de jeu */
  requestJump() {
    jumpRequested = true
  },
  consumeJump(): boolean {
    const j = jumpRequested
    jumpRequested = false
    return j
  },
  clear() {
    jumpRequested = false
    pressed.clear()
    joystick.x = 0
    joystick.y = 0
  },
  setJoystick(x: number, y: number) {
    joystick.x = x
    joystick.y = y
  },
  /** Direction monde (x, z), -z = avancer. Longueur ≤ 1. */
  moveVector(): { x: number; z: number } {
    let x = joystick.x
    let z = -joystick.y
    for (const c of pressed) {
      if (FORWARD.has(c)) z -= 1
      if (BACK.has(c)) z += 1
      if (LEFT.has(c)) x -= 1
      if (RIGHT.has(c)) x += 1
    }
    const len = Math.hypot(x, z)
    return len > 1 ? { x: x / len, z: z / len } : { x, z }
  },
}
