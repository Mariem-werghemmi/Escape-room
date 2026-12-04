/**
 * Partie 1 complète dans Chromium : 3D directe → reconnaissance faciale → atrium (sans MNEMOS)
 * → couloir au clavier → terminal des serveurs (vraies commandes) → fin de partie 1.
 * Usage : npm run dev, puis node tests/e2e/part1.mjs [baseUrl]. Captures : tests/screenshots/.
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const BASE = process.argv[2] ?? 'http://localhost:5173'
mkdirSync('tests/screenshots', { recursive: true })
const results = []
const errors = []
const check = (n, ok, d = '') => (results.push(ok), console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? ` — ${d}` : ''}`))
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
page.on('pageerror', (e) => errors.push(String(e)))
const shot = (n) => page.screenshot({ path: `tests/screenshots/${n}.png` })
const S = () => page.evaluate(() => window.__breach.getState())
const waitState = (st, t = 90000) => page.waitForFunction((x) => window.__breach?.getState().state === x, st, { timeout: t })
const wait = (ms) => page.waitForTimeout(ms)

// 1-3 · Ouverture directe de la 3D
await page.goto(BASE + '/')
await waitState('EXTERIOR_ALERT')
check('Ouverture directe de l’expérience 3D (pas de page intermédiaire)', !(await page.content()).includes('Commencer l’enquête'))
await wait(6000)
await shot('p1-exterior-humanity-museum')
// 4-6 · Entrée et reconnaissance faciale
await page.getByRole('button', { name: 'Passer' }).click()
await page.getByRole('button', { name: 'Entrer dans le musée' }).click()
await page.waitForSelector('.face-scan')
check('Reconnaissance faciale affichée', true)
await page.waitForFunction(() => window.__breach.getState().entryVerified, null, { timeout: 20000 })
// 7-8 · Atrium vivant, pas de MNEMOS guide, direction le couloir
await waitState('LOBBY_DIALOGUE')
await wait(2500)
await shot('p2-lobby-tour')
check('Pas de dialogue de MNEMOS dans l’atrium', (await page.$('.dialogue')) === null)
await waitState('CORRIDOR', 60000)
check('Orientation automatique vers le couloir', true)
// 9 · Couloir au clavier, chemin sûr
await page.waitForFunction(() => !!window.__corridor)
await page.setViewportSize({ width: 480, height: 270 })
const { path, tileSize, cols, exitZ } = await page.evaluate(() => window.__corridor)
const wps = [{ x: (path[0].col - (cols - 1) / 2) * tileSize, z: 0.3 }, ...path.map((c) => ({ x: (c.col - (cols - 1) / 2) * tileSize, z: -(c.row + 0.5) * tileSize })), { x: (path.at(-1).col - (cols - 1) / 2) * tileSize, z: exitZ - 0.6 }]
for (const wp of wps) {
  for (let i = 0; i < 400; i++) {
    const p = await page.evaluate(() => ({ ...window.__corridor.pos }))
    const dx = wp.x - p.x
    const dz = wp.z - p.z
    if ((Math.abs(dx) < 0.08 && Math.abs(dz) < 0.08) || (await S()).state !== 'CORRIDOR') break
    const key = Math.abs(dx) >= 0.08 ? (dx > 0 ? 'KeyD' : 'KeyA') : dz < 0 ? 'KeyW' : 'KeyS'
    await page.keyboard.down(key)
    await page.waitForFunction(([x, z]) => window.__corridor.pos.x !== x || window.__corridor.pos.z !== z, [p.x, p.z], { timeout: 5000, polling: 'raf' }).catch(() => {})
    await page.keyboard.up(key)
  }
  if ((await S()).state !== 'CORRIDOR') break
}
check('Couloir traversé sans détection', (await S()).detections === 0, `détections=${(await S()).detections}`)
await page.setViewportSize({ width: 1280, height: 720 })
// 11 · Salle des serveurs : alerte puis terminal
await waitState('SERVER_ROOM_INTRO', 60000)
await page.waitForFunction(() => window.__breach.getState().revealStage === 'typing', null, { timeout: 60000 })
await wait(3500)
await shot('p3-server-alert')
await waitState('SERVER_ROOM_ACCESS', 60000)
await page.waitForSelector('.server-terminal .xterm-rows')
await wait(2500)
const term = async (cmd, ms = 700) => {
  await page.locator('.server-terminal .term-host').click()
  await page.keyboard.type(cmd, { delay: 4 })
  await page.keyboard.press('Enter')
  await wait(ms)
}
const text = () => page.locator('.server-terminal .xterm-rows').innerText()
await term('help')
await term('server-list')
check('server-list affiche les serveurs compromis et sains', /server-01.*COMPROMISED/.test(await text()) && /server-03.*SECURE/.test(await text()))
await term('status')
check('status détecte 3 serveurs compromis', (await text()).includes('3 compromised servers detected.'))
await term('reboot')
check('Commande inconnue refusée', (await text()).includes('commande introuvable'))
await term('shutdown server-03')
check('Serveur sain non arrêté', (await text()).includes('SECURE') && (await S()).racks['server-03'] === 'connected')
await term('shutdown server-01', 2600)
await term('shutdown server-02', 2600)
await shot('p4-terminal-two-isolated')
const s2 = await S()
check('Deux serveurs isolés, mission non terminée', s2.racks['server-01'] === 'isolated' && s2.racks['server-02'] === 'isolated' && s2.state === 'SERVER_ROOM_ACCESS')
await term('shutdown server-05', 2600)
await waitState('SERVER_ISOLATED', 30000)
check('Mission validée après le dernier serveur compromis', true)
await wait(1500)
await shot('p5-server-isolation-completed')
check('Transition (réseau restauré)', (await page.locator('.transition-msg').innerText()).includes('ACCESS TO MUSEUM NETWORK RESTORED'))
check('Pas d’écran de fin intermédiaire', !(await page.content()).includes('FIN DE LA PREMIÈRE PARTIE'))
await waitState('CONTROL_INTRO', 30000)
await wait(2500)
await shot('p7-control-intro')
const keep = await S()
check('Progression conservée (serveurs isolés, pas de retour au début)', keep.racks['server-01'] === 'isolated' && keep.racks['server-05'] === 'isolated' && keep.entryVerified)
await waitState('CONTROL_ROOM', 60000)
await page.evaluate(() => { const s = window.__control.stand(0); window.__control.teleport(s.x, s.z) })
await wait(800)
await page.keyboard.press('KeyE')
await page.waitForFunction(() => getComputedStyle(document.querySelector('.station-overlay[data-station="0"]') ?? document.body).display === 'block' && !!document.querySelector('.station-overlay[data-station="0"] .ws-row'), null, { timeout: 60000 })
await wait(1500)
await shot('p9-room1-wireshark')
check('Room 1 accessible : analyseur réseau ouvert', (await page.locator('.station-overlay[data-station="0"] .ws-row').count()) > 10)
await browser.close()
check('Aucune erreur JavaScript', errors.length === 0, errors.slice(0, 3).join(' | '))
console.log(`\n${results.filter(Boolean).length}/${results.length} vérifications réussies`)
process.exit(results.every(Boolean) ? 0 : 1)
