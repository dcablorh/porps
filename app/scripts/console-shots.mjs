// Screenshot check for the console shell (web preview build with EXPO_PUBLIC_CONSOLE_PREVIEW=1).
// Usage: node scripts/console-shots.mjs <baseUrl> <outDir>   (needs google-chrome; no npm deps, raw CDP)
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
// Interaction check at 360x800: drag the lever to UP (latches), then tap the ModeDial's right half (→ RANGE on release).
if (!process.env.SKIP_INTERACT) {
  await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 800, deviceScaleFactor: 3, mobile: false })
  await send('Page.navigate', { url: `${base}/mode/updown` })
  await sleep(5000)
  const mouse = (type, x, y) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 })
  await mouse('mousePressed', 180, 640)
  for (let y = 636; y >= 592; y -= 4) await mouse('mouseMoved', 180, y)
  await mouse('mouseReleased', 180, 592)
  await sleep(800)
  let shot = await send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(`${out}/interact-1-lever-up-360x800.png`, Buffer.from(shot.result.data, 'base64'))
  await mouse('mousePressed', 100, 640)
  await mouse('mouseReleased', 100, 640)
  await sleep(4000)
  shot = await send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(`${out}/interact-2-modedial-to-range-360x800.png`, Buffer.from(shot.result.data, 'base64'))
  console.log('interaction shots written')
}
ws.close()
chrome.kill()
