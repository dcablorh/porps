import { createSolanaRpc, createSolanaRpcSubscriptions } from '@solana/kit'
import { config } from './config'

export const rpc = createSolanaRpc(config.rpcUrl)
export type Rpc = typeof rpc
// Default WS endpoint: same host, RPC port + 1 (solana-test-validator convention; public RPCs use the same port).
function defaultWs(http: string) {
  const u = new URL(http.replace(/^http/, 'ws'))
  if (u.port) u.port = String(Number(u.port) + 1)
  return u.toString()
}
const wsUrl = config.wsUrl ?? defaultWs(config.rpcUrl)
export const rpcSubscriptions = createSolanaRpcSubscriptions(wsUrl)
export type RpcSubscriptions = typeof rpcSubscriptions
