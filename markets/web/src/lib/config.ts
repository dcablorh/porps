import { PublicKey } from '@solana/web3.js'

export const RPC_URL = (import.meta.env.VITE_RPC_URL as string | undefined) || 'https://api.devnet.solana.com'
export const PM_AMM_PROGRAM_ID = new PublicKey('GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y')
export const MUSDC_MINT = new PublicKey('3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ')
export const FAUCET_URL = 'https://pm-amm-devnet.vercel.app/api/faucet'
/** The Porps keeper wallet: it creates and resolves every Porps market. */
export const BUILDER = new PublicKey((import.meta.env.VITE_BUILDER as string | undefined) || 'AoZNpDaj1S1wTFwsr4g3qTEobti9knoKrpLmj3hRTWre')
export const PYTH_SOL_USD = new PublicKey('7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE')
export const PYTH_FEED_ID = 'ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d'
export const BURNER_KEY = 'porps-burner'
export const POLL_MS = 15_000

export const txUrl = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`
export const addrUrl = (a: string) => `https://explorer.solana.com/address/${a}?cluster=devnet`
/** Trading halts this long before each window closes, so nobody trades on a print they already see. */
export const HALT_SECS = 60
/** porps_resolver (markets/resolver): markets opened through it have its authority PDA as pm-AMM authority. */
export const RESOLVER_ID = new PublicKey((import.meta.env.VITE_RESOLVER_ID as string | undefined) || '7JpuEK24MHxXaDj76CLA5uPcxxAEC6nanF16fQpGqw5s')
export const RESOLVER_AUTHORITY = PublicKey.findProgramAddressSync([new TextEncoder().encode('authority')], RESOLVER_ID)[0]
