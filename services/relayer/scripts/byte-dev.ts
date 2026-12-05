/** Local server for the Byte game API only:  BYTE_RUN_SECRET=... npx tsx scripts/byte-dev.ts  (port BYTE_PORT, default 8795) */
import { serve } from '@hono/node-server'
import { createByteRoutes } from '../src/byte/routes'
const port = Number(process.env.BYTE_PORT ?? 8795)
serve({ fetch: createByteRoutes().fetch, port, hostname: '0.0.0.0' })
console.log(`PORPS Byte API on http://localhost:${port}/byte/v1/health`)
