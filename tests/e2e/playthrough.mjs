/**
 * Parcours réel de THE MUSEUM BREACH dans Chromium (Playwright) : les quatre missions sont résolues
 * comme le ferait un joueur (filtres Wireshark, commandes dans xterm, script Python exécuté par Pyodide).
 * Usage : npm run dev, puis node tests/e2e/playthrough.mjs [baseUrl]. Captures : tests/screenshots/.
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const BASE = process.argv[2] ?? 'http://localhost:5173'
const OUT = 'tests/screenshots'
mkdirSync(OUT, { recursive: true })
const results = []
const errors = []
const check = (name, ok, detail = '') => {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
const page = await ctx.newPage()
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
page.on('pageerror', (e) => errors.push(String(e)))

const S = () => page.evaluate(() => window.__breach.getState())
const waitState = (st, timeout = 60000) => page.waitForFunction((x) => window.__breach?.getState().state === x, st, { timeout })
const waitPhase = (ph, timeout = 60000) => page.waitForFunction((x) => window.__breach?.getState().control.phase === x, ph, { timeout })
const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` })
const wait = (ms) => page.waitForTimeout(ms)

// ——— Musée et scènes d'approche (captures) ———
await page.goto(BASE + '/')
await shot('00-museum-home')
await page.getByRole('link', { name: 'Commencer l’enquête' }).click()
await waitState('EXTERIOR_ALERT')
await wait(2500)
await shot('01-exterior')
await page.getByRole('button', { name: 'Passer' }).click()
await page.getByRole('button', { name: 'Entrer dans le musée' }).click()
await waitState('LOBBY_DIALOGUE', 30000)
await wait(2500)
await shot('02-lobby-atrium')
for (let i = 0; i < 10; i++) {
  await page.keyboard.press('Space')
  await wait(500)
  if ((await S()).dialogueDone) break
}
await waitState('CORRIDOR', 30000)
await wait(2500)
await shot('03-corridor')
check('Extérieur → atrium → couloir', true)

// ——— Salle des serveurs : marcher, sauter, arrêter, débrancher ———
await page.goto(BASE + '/breach?scene=server-access')
await waitState('SERVER_ROOM_ACCESS')
await page.waitForFunction(() => !!window.__server)
await page.setViewportSize({ width: 640, height: 360 })
const body = () => page.evaluate(() => window.__server.body())
await page.keyboard.down('KeyW')
await page.waitForFunction(() => window.__server.body().z < 3.0, null, { timeout: 30000 })
for (let i = 0; i < 3; i++) {
  const y0 = (await body()).y
  await page.keyboard.press('Space')
  await page.waitForFunction((y) => { const b = window.__server.body(); return b.grounded && b.y > y + 0.3 }, y0, { timeout: 30000 }).catch(() => {})
}
await page.keyboard.up('KeyW')
const b = await body()
check('Saut jusqu’à l’estrade du serveur', b.y > 1.3, `y=${b.y.toFixed(2)} z=${b.z.toFixed(2)}`)
for (let i = 0; i < 60 && (await body()).z > -0.2; i++) {
  await page.keyboard.down('KeyW')
  await wait(60)
  await page.keyboard.up('KeyW')
}
await page.keyboard.press('KeyE')
await page.waitForFunction(() => window.__breach.getState().serverShutDown, null, { timeout: 10000 }).catch(() => {})
check('Serveur arrêté à la console (E)', (await S()).serverShutDown)
await page.setViewportSize({ width: 1280, height: 720 })
await wait(7000) // la caméra prend du recul pour cadrer les six câbles
await shot('04-server-room-dais')
for (const id of ['A-01', 'A-02', 'A-03', 'B-01', 'B-02', 'B-03']) {
  const pt = await page.evaluate((x) => window.__server.cableScreen(x), id)
  await page.mouse.move(pt.x, pt.y)
  await wait(400)
  await page.mouse.click(pt.x, pt.y)
  await wait(300)
}
await waitState('SERVER_ISOLATED', 30000).catch(() => {})
check('Tous les câbles débranchés → serveur isolé', (await S()).state === 'SERVER_ISOLATED')
await wait(2000)
await shot('05-server-isolated')

// ——— Salle de contrôle : cinématique d'entrée ———
await page.goto(BASE + '/breach?scene=control')
await waitState('CONTROL_INTRO')
await wait(3000)
await shot('06-cinematic-walk')
await wait(4500)
await shot('07-cinematic-door')
await wait(5000)
await shot('08-cinematic-locked')
await waitState('CONTROL_ROOM', 40000)
await wait(2500)
await shot('09-control-room')
check('Cinématique jouée jusqu’à l’exploration', (await S()).control.phase === 'explore')

async function openStation(i) {
  await page.evaluate((k) => { const s = window.__control.stand(k); window.__control.teleport(s.x, s.z) }, i)
  await wait(800)
  await page.keyboard.press('KeyE')
  await waitPhase('focus', 20000)
  await page.waitForFunction((k) => getComputedStyle(document.querySelector(`.station-overlay[data-station="${k}"]`)).display === 'block', i, { timeout: 30000 })
  await wait(1200)
}
async function answer(i, values) {
  const inputs = page.locator(`.station-overlay[data-station="${i}"] .station-field input`)
  for (let k = 0; k < values.length; k++) await inputs.nth(k).fill(values[k])
  await page.locator(`.station-overlay[data-station="${i}"] .station-submit`).click()
}
async function term(i, cmd, waitMs = 500) {
  await page.locator(`.station-overlay[data-station="${i}"] .term-host`).first().click()
  await page.keyboard.type(cmd, { delay: 4 })
  await page.keyboard.press('Enter')
  await wait(waitMs)
}
const termText = (i) => page.locator(`.station-overlay[data-station="${i}"] .xterm-rows`).first().innerText()

// ——— Poste verrouillé ———
await page.evaluate(() => { const s = window.__control.stand(1); window.__control.teleport(s.x, s.z) })
await wait(600)
await page.keyboard.press('KeyE')
await wait(500)
check('Poste 2 verrouillé avant la clé du poste 1', (await S()).control.phase === 'explore')

// ——— POSTE 1 : Wireshark ———
await openStation(0)
await shot('10-station1-wireshark')
const ws = page.locator('.station-overlay[data-station="0"]')
await ws.getByLabel('Filtre d’affichage').fill('dns && ip.src == 192.168.1.66')
await ws.getByLabel('Filtre d’affichage').press('Enter')
await wait(800)
const beaconRow = await ws.locator('.ws-row').first().innerText()
check('Filtre DNS de kiosk-07', beaconRow.includes('mnem0s.net'), beaconRow.replace(/\s+/g, ' ').slice(0, 90))
await ws.getByLabel('Filtre d’affichage').fill('ip.addr == 203.0.113.66 && http.request.method == "POST"')
await ws.getByLabel('Filtre d’affichage').press('Enter')
await wait(800)
await ws.locator('.ws-row').first().click()
await wait(600)
await ws.locator('.ws-node', { hasText: 'HTML Form URL Encoded' }).locator('.ws-twisty').click()
await ws.locator('.ws-node', { hasText: 'Form item: "blob"' }).locator('.ws-twisty').click()
await ws.locator('.ws-node', { hasText: /^Value: / }).last().click({ button: 'right' })
await ws.getByRole('button', { name: 'Afficher les octets du paquet…' }).click()
await ws.locator('.ws-bytes-opts select').first().selectOption('base64')
await wait(500)
const decoded = await ws.locator('.ws-bytes-out').innerText()
await shot('11-station1-show-bytes-base64')
check('Show Packet Bytes › Base64 révèle le message', decoded.includes('KEY=ARCHIVE_66'), decoded.slice(0, 80))
await ws.getByRole('button', { name: 'Fermer' }).click()
await answer(0, ['cdn-update.mnem0s.net', 'ARCHIVE_66'])
await page.waitForFunction(() => window.__breach.getState().control.solved[0], null, { timeout: 10000 })
await wait(1400)
await shot('12-station1-solved-key-flight')
await waitPhase('explore', 30000)
await wait(1500)
await shot('13-transition-next-station')
check('Poste 1 résolu, clé ARCHIVE_66 en inventaire', (await S()).control.inventory[0] === 'ARCHIVE_66')

// ——— POSTE 2 : journaux dans xterm ———
await openStation(1)
await term(1, 'grep "Accepted password for curator" /var/log/auth.log')
await term(1, 'grep "pass,out" /var/log/remote/fw01/filterlog.log | grep 203.0.113.66 | head -n 1')
await term(1, 'date -d "2046-03-12T02:16:02.481Z" +%T')
await term(1, 'grep CRON /var/log/syslog | grep "(curator)" | head -n 1')
await term(1, 'echo TUVNT1JZXzIwNDE= | base64 -d; echo')
const t2 = await termText(1)
await shot('14-station2-terminal')
check('Terminal : date convertit UTC → local', t2.includes('03:16:02'))
check('Terminal : base64 -d révèle la clé', t2.includes('MEMORY_2041'))
await term(1, 'less /var/log/auth.log', 800)
await shot('15-station2-less')
await page.keyboard.press('q')
await wait(400)
await answer(1, ['192.168.1.66', '03:16:02', 'MEMORY_2041'])
await page.waitForFunction(() => window.__breach.getState().control.solved[1], null, { timeout: 10000 })
check('Poste 2 résolu', true)
await waitPhase('explore', 30000)

// ——— POSTE 3 : reverse + Python (Pyodide) ———
await openStation(2)
await term(2, 'readelf -S kiosk_update.bin | grep mnemos')
await term(2, 'objdump -d -M intel --disassemble=mnemos_decrypt kiosk_update.bin | grep -E "0x46|0x7"', 800)
const t3 = await termText(2)
check('objdump montre la clé initiale 0x46', t3.includes('0x46'))
await page.waitForFunction(() => /hors ligne/.test(document.querySelector('.station-overlay[data-station="2"] .ide-status')?.textContent ?? ''), null, { timeout: 300000 })
const editor = page.locator('.station-overlay[data-station="2"] .cm-content')
await editor.click()
await page.keyboard.press('Control+A')
await page.keyboard.press('Backspace')
const code = [
  'import zlib',
  "d = open('/home/analyste/samples/kiosk_update.bin', 'rb').read()[0x3000:0x3100]",
  'k = [(0x46 + 7 * i) & 0xFF for i in range(len(d))]',
  'p = bytes(b ^ k[i] for i, b in enumerate(d))',
  'print(zlib.decompressobj().decompress(p).decode())',
]
for (const line of code) {
  await page.keyboard.type(line, { delay: 2 })
  await page.keyboard.press('Enter')
  await page.keyboard.press('Home')
}
await page.keyboard.press('Control+Enter')
await page.waitForFunction(() => /terminé/.test(document.querySelector('.station-overlay[data-station="2"] .ide-console')?.textContent ?? ''), null, { timeout: 60000 })
const pyOut = await page.locator('.station-overlay[data-station="2"] .ide-console').innerText()
await shot('16-station3-terminal-ide-python')
check('Script Python exécuté par Pyodide : clé déchiffrée', pyOut.includes('KEY=ECHO_1969'), pyOut.slice(-160))
await answer(2, ['0x46', 'ECHO_1969'])
await page.waitForFunction(() => window.__breach.getState().control.solved[2], null, { timeout: 10000 })
check('Poste 3 résolu', true)
await waitPhase('explore', 30000)

// ——— POSTE 4 : Volatility + strings ———
await openStation(3)
await term(3, 'vol -f memdump.raw windows.pstree | grep svchost', 800)
await term(3, 'vol -f memdump.raw windows.netscan | grep 2046', 800)
await term(3, 'vol -f memdump.raw windows.memmap --pid 2046 --dump', 800)
await term(3, 'strings -e l pid.2046.dmp | grep -i restore', 800)
const t4 = await termText(3)
await shot('17-station4-volatility')
check('Volatility + strings -e l : clé de restauration', t4.includes('RESTORE_KEY=LUX_2046'))
await answer(3, ['2046', '203.0.113.66:8443', 'LUX_2046'])
await page.waitForFunction(() => window.__breach.getState().control.solved[3], null, { timeout: 10000 })
check('Poste 4 résolu', true)

// ——— Finale ———
await waitState('FINALE', 40000)
await wait(4500)
await shot('18-finale-hologram')
await wait(6000)
await shot('19-finale-mnemos-dissolve')
await waitState('ARCHIVES_RESTORED', 40000)
await wait(1500)
await shot('20-archives-restored')
check('Finale → ARCHIVES DE L’HUMANITÉ RESTAURÉES', true)

await browser.close()
const relevant = errors.filter((e) => !/GPU stall|swiftshader|WebGL/i.test(e))
check('Aucune erreur console', relevant.length === 0, relevant.slice(0, 4).join(' || '))
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} vérifications réussies`)
process.exit(failed.length ? 1 : 0)
