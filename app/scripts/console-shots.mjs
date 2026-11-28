// Screenshot check for the console shell (web preview build with EXPO_PUBLIC_CONSOLE_PREVIEW=1).
// Usage: node scripts/console-shots.mjs <baseUrl> <outDir>   (needs google-chrome; no npm deps, raw CDP)
import { Buffer } from 'node:buffer'
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'

const base = process.argv[2] ?? 'http://127.0.0.1:8765'
const out = process.argv[3] ?? '/workspace/solgo-console-shots'
mkdirSync(out, { recursive: true })
const SIZES = [
  { name: '360x800', width: 360, height: 800, dpr: 3 },
  { name: 'seeker-1080x2400', width: 1080 / 2.75, height: 2400 / 2.75, dpr: 2.75 },
]
const MODES = (process.env.MODES ?? 'updown,range,lucky,moonshot,arcade').split(',')

const port = 9333
const chrome = spawn('google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${port}`, '--user-data-dir=/tmp/console-shots-profile', 'about:blank'], { stdio: 'ignore' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let target
for (let i = 0; i < 50 && !target; i++) {
  await sleep(200)
  try {
    const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
    target = list.find((t) => t.type === 'page')
  } catch {}
}
if (!target) throw new Error('chrome did not start')
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r))
let id = 0
const pending = new Map()
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data)
  if (m.id && pending.has(m.id)) {
    pending.get(m.id)(m)
    pending.delete(m.id)
  }
})
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })) })

await send('Page.enable')
for (const s of SIZES) {
  await send('Emulation.setDeviceMetricsOverride', { width: Math.round(s.width), height: Math.round(s.height), deviceScaleFactor: s.dpr, mobile: true })
  for (const mode of MODES) {
    await send('Page.navigate', { url: `${base}/mode/${mode}` })
    await sleep(Number(process.env.WAIT_MS ?? 6000))
    const shot = await send('Page.captureScreenshot', { format: 'png' })
    const file = `${out}/console-${mode}-${s.name}.png`
    writeFileSync(file, Buffer.from(shot.result.data, 'base64'))
    console.log(file)
  }
}
// Interaction check at 360x800 (TickBox v2 geometry: lever cx 177 mid y 624, ▲ at 578; mode knob cx 73 cy 624).
if (!process.env.SKIP_INTERACT) {
  await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 800, deviceScaleFactor: 3, mobile: false })
  await send('Page.navigate', { url: `${base}/mode/updown` })
  await sleep(5000)
  const mouse = (type, x, y) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 })
  await mouse('mousePressed', 177, 624)
  for (let y = 620; y >= 574; y -= 4) await mouse('mouseMoved', 177, y)
  await sleep(200)
  let shot = await send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(`${out}/interact-0-lever-held-360x800.png`, Buffer.from(shot.result.data, 'base64'))
  await mouse('mouseReleased', 177, 574)
  await sleep(800)
  shot = await send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(`${out}/interact-1-lever-up-360x800.png`, Buffer.from(shot.result.data, 'base64'))
  // PRESS key held (sink state): pill key spans x 74..284, y 704..756 at 360x800.
  await mouse('mousePressed', 179, 730)
  await sleep(250)
  shot = await send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(`${out}/interact-2-press-down-360x800.png`, Buffer.from(shot.result.data, 'base64'))
  // Release off the key (cancels the press) so the headless preview doesn't fire CONNECT WALLET (no wallet in web preview; it leaves the page unresponsive).
  await mouse('mouseMoved', 179, 500)
  await mouse('mouseReleased', 179, 500)
  await sleep(1500)
  // Mode knob: tap right half of the knob -> next mode on release.
  await mouse('mousePressed', 100, 624)
  await sleep(80)
  await mouse('mouseReleased', 100, 624)
  await sleep(4000)
  shot = await send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(`${out}/interact-3-modeknob-next-360x800.png`, Buffer.from(shot.result.data, 'base64'))
  console.log('interaction shots written')
}
// Low-data variant (lowData pref via the web AsyncStorage key): static shell asset, no gradients/fx.
{
  await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 800, deviceScaleFactor: 3, mobile: false })
  await send('Page.navigate', { url: `${base}/mode/updown` })
  await sleep(1500)
  await send('Runtime.evaluate', { expression: `localStorage.setItem('solgo.onboarding.v1', JSON.stringify({ done: true, prefs: { lowData: true } }))` })
  await send('Page.navigate', { url: `${base}/mode/updown` })
  await sleep(5000)
  const shot = await send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(`${out}/console-updown-lowdata-360x800.png`, Buffer.from(shot.result.data, 'base64'))
  await send('Runtime.evaluate', { expression: `localStorage.removeItem('solgo.onboarding.v1')` })
  console.log('lowdata shot written')
}
// Tilt (preview-only hook window.__solgoTilt(roll, pitch), ±1 = full ±0.3 g): sheen, key gloss, parallax, ±3° perspective.
{
  await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 800, deviceScaleFactor: 3, mobile: false })
  await send('Page.navigate', { url: `${base}/mode/updown` })
  await sleep(5000)
  for (const [name, roll, pitch] of [['right-down', 1, -0.6], ['left-up', -1, 0.6]]) {
    await send('Runtime.evaluate', { expression: `window.__solgoTilt && window.__solgoTilt(${roll}, ${pitch})` })
    await sleep(500)
    const shot = await send('Page.captureScreenshot', { format: 'png' })
    writeFileSync(`${out}/tilt-${name}-360x800.png`, Buffer.from(shot.result.data, 'base64'))
  }
  console.log('tilt shots written')
}
ws.close()
chrome.kill()
