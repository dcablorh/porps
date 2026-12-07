import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Local dev reads /api/stats from the live deploy. /api/gas and /api/keeper are never proxied, so
// local previews and screenshots cannot spend sponsor SOL.
const LIVE = process.env.PORPS_API_ORIGIN || 'https://porps-markets.vercel.app'

export default defineConfig({
  plugins: [react()],
  define: { 'process.env': {} },
  resolve: { alias: { buffer: 'buffer/' } },
  build: { chunkSizeWarningLimit: 2000 },
  server: {
    proxy: {
      '^/api/(stats|phoenix)': { target: LIVE, changeOrigin: true },
      // Browser Solana RPC goes through the same-origin proxy in production.
      // Locally, forward to public devnet (the Vercel function is not running here).
      '/api/rpc': { target: 'https://api.devnet.solana.com', changeOrigin: true, rewrite: () => '/' },
    },
  },
})
