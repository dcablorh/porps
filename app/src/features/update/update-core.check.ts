// Run: npx tsx src/features/update/update-core.check.ts
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { isAllowedApkUrl, isNewer, parseRemoteVersion, fetchRemoteVersion } from './update-core'

const apk = 'https://solgo-web.vercel.app/solgo.apk'
const ok = { versionCode: 7, versionName: '0.7.0', apk, notes: 'fake higher version' }

assert.deepEqual(parseRemoteVersion(ok), ok)
assert.deepEqual(parseRemoteVersion({ ...ok, versionCode: '7' }), { ...ok, versionCode: 7 })
assert.equal(parseRemoteVersion({ ...ok, versionCode: 6.5 }), null)
assert.equal(parseRemoteVersion({ ...ok, apk: 'http://evil.example/solgo.apk' }), null)
assert.equal(parseRemoteVersion({ ...ok, apk: 'https://evil.example/not-an-apk' }), null)
assert.equal(parseRemoteVersion({ versionCode: 7, versionName: '0.7.0' }), null)
assert.equal(parseRemoteVersion(null), null)
assert.ok(isAllowedApkUrl(apk))
assert.ok(!isAllowedApkUrl('https://solgo-web.vercel.app/version.json'))

assert.equal(isNewer(ok, 6), true)
assert.equal(isNewer(ok, 7), false)
assert.equal(isNewer(ok, 8), false)
assert.equal(isNewer({ versionCode: 6, versionName: '0.6.0', apk }, 6), false)

async function checkFetch() {
  // Local server with a fake higher version: fetch + cache-bust + parse, as the banner would.
  const payload = { versionCode: 99, versionName: '9.9.9', apk, notes: 'test' }
  const server = createServer((req, res) => {
    assert.match(req.url ?? '', /[?&]t=\d+/)
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify(payload))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as { port: number }
  const remote = await fetchRemoteVersion(`http://127.0.0.1:${port}/version.json`)
  server.close()
  assert.deepEqual(remote, payload)
  assert.equal(isNewer(remote!, 6), true)
  writeFileSync('/tmp/porps-update-check.ok', 'ok\n')
  console.log('update-core.check: ok (fake v9.9.9 is newer than installed 6)')
}

void checkFetch()
