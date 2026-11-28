import { createSolanaRpc, createSolanaRpcSubscriptions } from '@solana/kit'
import { config } from './config'

export const rpc = createSolanaRpc(config.rpcUrl)
export type Rpc = typeof rpc
const wsUrl = config.wsUrl ?? config.rpcUrl.replace(/^http/, 'ws').replace(':8899', ':8900')
export const rpcSubscriptions = createSolanaRpcSubscriptions(wsUrl)
