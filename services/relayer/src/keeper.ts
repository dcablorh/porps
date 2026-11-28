/**
 * Settlement keeper. Every KEEPER_INTERVAL_MS it lists OPEN positions past expiry
 * and calls the permissionless settle_position with the asset's Pyth price
 * account once that account holds a price published at/after expiry. If the
 * oracle stays stale past the refund grace window it calls refund_expired.
 */
import { getBase58Decoder, getBase64Encoder, type Address, type KeyPairSigner } from '@solana/kit'
import { config, log } from './config'
import { resolveNonce } from './nonce'
import { readPriceUpdate, type PriceUpdate } from './pyth'
import { rpc } from './rpc'
import { sendIxs } from './send'
import {
  fetchMaybeConfig,
  findConfigPda,
  getPositionDecoder,
  getRefundExpiredInstructionAsync,
  getSettlePositionInstructionAsync,
  POSITION_DISCRIMINATOR,
  SOLGO_PROGRAM_ADDRESS,
  type Config,
  type Position,
} from './solgo'

const STATUS_OPEN = 0
const STATUS_NAMES = ['OPEN', 'WON', 'LOST', 'REFUNDED']

export interface KeeperEvent {
  position: Address
  action: 'settle_position' | 'refund_expired'
  signature: string
  status: string
  payout: bigint
}

export async function listOpenPositions(): Promise<{ address: Address; data: Position }[]> {
  const res = await rpc
    .getProgramAccounts(SOLGO_PROGRAM_ADDRESS, {
      encoding: 'base64',
      commitment: 'confirmed',
      filters: [
        {
          memcmp: {
            offset: 0n,
            bytes: getBase58Decoder().decode(POSITION_DISCRIMINATOR) as never,
            encoding: 'base58',
          },
        },
      ],
    })
    .send()
  const decoder = getPositionDecoder()
  const out: { address: Address; data: Position }[] = []
  for (const acc of res) {
    try {
      const data = decoder.decode(new Uint8Array(getBase64Encoder().encode(acc.account.data[0])))
      if (data.status === STATUS_OPEN) out.push({ address: acc.pubkey, data })
    } catch {
      // Account layout from an older program version: skip.
    }
  }
  return out
}

export class Keeper {
  private inFlight = new Set<string>()
  private backoff = new Map<string, number>()
  private timer: NodeJS.Timeout | null = null
  private cfg: { at: number; value: Config } | null = null
  readonly events: KeeperEvent[] = []
  onEvent?: (e: KeeperEvent) => void

  constructor(private signer: KeyPairSigner) {}

  start() {
    log('info', 'keeper started', { signer: this.signer.address, intervalMs: config.keeperIntervalMs })
    const loop = async () => {
      try {
        await this.tick()
      } catch (e) {
        log('warn', 'keeper tick failed', { error: String(e) })
      }
      this.timer = setTimeout(loop, config.keeperIntervalMs)
    }
    void loop()
  }

  stop() {
    if (this.timer) clearTimeout(this.timer)
  }

  private async programConfig(): Promise<Config> {
    if (this.cfg && Date.now() - this.cfg.at < 30_000) return this.cfg.value
    const [pda] = await findConfigPda()
    const c = await fetchMaybeConfig(rpc, pda)
    if (!c.exists) throw new Error('SOLGO config not initialized on this cluster')
    this.cfg = { at: Date.now(), value: c.data }
    return c.data
  }

  async tick() {
    const now = Math.floor(Date.now() / 1000)
    const open = (await listOpenPositions()).filter((p) => Number(p.data.expiry) + config.settleDelaySecs <= now)
    if (open.length === 0) return
    const cfg = await this.programConfig()
    const prices = new Map<string, PriceUpdate | null>()
    for (const p of open) {
      if (this.inFlight.has(p.address)) continue
      if ((this.backoff.get(p.address) ?? 0) > Date.now()) continue
      const asset = cfg.assets[p.data.assetIndex]
      if (!asset) continue
      const feed = asset.pythFeed
      if (!prices.has(feed)) prices.set(feed, await readPriceUpdate(rpc, feed))
      const price = prices.get(feed) ?? null
      const expiry = Number(p.data.expiry)
      const maxAge = Number(asset.maxStalenessSecs)
      const fresh = !!price && price.verified && now - price.publishTime <= maxAge
      let action: KeeperEvent['action'] | null = null
      if (fresh && price!.publishTime >= expiry) action = 'settle_position'
      else if (!fresh && now >= expiry + config.refundGraceSecs) action = 'refund_expired'
      if (!action) {
        log('debug', 'waiting for a post-expiry price', {
          position: p.address,
          expiry,
          publishTime: price?.publishTime,
        })
        continue
      }
      this.inFlight.add(p.address)
      void this.execute(p.address, p.data, feed, action).finally(() => this.inFlight.delete(p.address))
    }
  }

  private async execute(position: Address, data: Position, feed: Address, action: KeeperEvent['action']) {
    try {
      const nonce = await resolveNonce(rpc, position, data.user)
      if (nonce === null) throw new Error('could not resolve position nonce')
      const args = { user: data.user, position, priceUpdate: feed, nonce }
      const ix =
        action === 'settle_position'
          ? await getSettlePositionInstructionAsync(args)
          : await getRefundExpiredInstructionAsync(args)
      const signature = await sendIxs(this.signer, [ix])
      const after = await rpc.getAccountInfo(position, { encoding: 'base64', commitment: 'confirmed' }).send()
      const settled = after.value
        ? getPositionDecoder().decode(new Uint8Array(getBase64Encoder().encode(after.value.data[0])))
        : null
      const ev: KeeperEvent = {
        position,
        action,
        signature,
        status: settled ? STATUS_NAMES[settled.status] ?? String(settled.status) : 'CLOSED',
        payout: settled?.payout ?? 0n,
      }
      this.events.push(ev)
      if (this.events.length > 200) this.events.shift()
      log('info', `keeper ${action}`, { ...ev })
      this.onEvent?.(ev)
    } catch (e) {
      // Usually NotYetExpired (clock skew) or StalePrice; retry soon.
      this.backoff.set(position, Date.now() + 10_000)
      log('warn', `keeper ${action} failed, retrying in 10s`, { position, error: String(e).slice(0, 400) })
    }
  }
}
