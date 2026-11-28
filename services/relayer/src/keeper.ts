/**
 * Settlement keeper. Every KEEPER_INTERVAL_MS it lists live positions and calls
 * the permissionless instructions with the asset's Pyth price account:
 *  - UpDown / Range / revealed Lucky / Moonshot: settle_position once expired and
 *    the price account holds a price published at/after expiry;
 *  - Moonshot before expiry: settle_position early if the current price liquidates it;
 *  - Lucky still PENDING_REVEAL after the 30s reveal window: settle_position (forfeit).
 *    The reveal itself needs the player's secret, so the app does it;
 *  - oracle stale past the refund grace window: refund_expired.
 * Settled positions are closed on-chain, so outcomes go to the History index.
 */
import { getBase58Decoder, getBase64Encoder, type Address, type KeyPairSigner } from '@solana/kit'
import { config, log } from './config'
import type { History } from './history'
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
const STATUS_PENDING_REVEAL = 4
const MODE_LUCKY = 2
const MODE_MOONSHOT = 3
/** Mirrors constants.rs. */
const LUCKY_REVEAL_WINDOW_SECS = 30
const MOONSHOT_LIQ_REMAINING_BPS = 1_000n
const EXT_LEVERAGE = 0

/** Mirrors moonshot_value in settle.rs: is the position liquidated at `price`? */
export function moonshotLiquidated(p: Position, price: bigint): boolean {
  const leverage = BigInt(p.ext[EXT_LEVERAGE])
  const entry = p.strike
  if (entry <= 0n) return false
  let moveBps = ((price - entry) * 10_000n) / entry
  if (p.direction === 1) moveBps = -moveBps
  let valueBps = 10_000n + leverage * moveBps
  if (valueBps < 0n) valueBps = 0n
  if (valueBps > p.multiplier) valueBps = p.multiplier
  const value = (p.stake * valueBps) / 10_000n
  return value * 10_000n <= p.stake * MOONSHOT_LIQ_REMAINING_BPS
}

export interface KeeperEvent {
  position: Address
  action: 'settle_position' | 'refund_expired'
  reason: string
  signature: string
}

/** All live (not yet settled) positions. Settled ones are closed and disappear. */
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
      if (data.status === STATUS_OPEN || data.status === STATUS_PENDING_REVEAL) out.push({ address: acc.pubkey, data })
    } catch {
      // Account layout from an older program version: skip.
    }
  }
  return out
}

const UNPINNED = '11111111111111111111111111111111'
/**
 * Price account used to settle an asset: the asset's pinned pyth_feed if set,
 * else PRICE_ACCOUNTS ("0:<addr>,1:<addr>"), else the SOL/USD push feed for asset 0.
 */
export function priceAccountFor(assetIndex: number, pinned: Address): Address | null {
  if (pinned !== UNPINNED) return pinned
  const fromEnv = config.priceAccounts[assetIndex]
  if (fromEnv) return fromEnv as Address
  return assetIndex === 0 ? ('7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE' as Address) : null
}

export class Keeper {
  private inFlight = new Set<string>()
  private backoff = new Map<string, number>()
  private timer: NodeJS.Timeout | null = null
  private cfg: { at: number; value: Config } | null = null
  readonly events: KeeperEvent[] = []
  onEvent?: (e: KeeperEvent) => void

  constructor(
    private signer: KeyPairSigner,
    private history?: History,
  ) {}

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
    const live = await listOpenPositions()
    for (const p of live) this.history?.learnPosition(p.address, p.data)
    if (live.length === 0) return
    const cfg = await this.programConfig()
    const prices = new Map<string, PriceUpdate | null>()
    for (const p of live) {
      if (this.inFlight.has(p.address)) continue
      if ((this.backoff.get(p.address) ?? 0) > Date.now()) continue
      const d = p.data
      const asset = cfg.assets[d.assetIndex]
      if (!asset) continue
      const feed = priceAccountFor(d.assetIndex, asset.pythFeed)
      if (!feed) {
        log('warn', 'no price account for asset (unpinned and not in PRICE_ACCOUNTS)', { assetIndex: d.assetIndex })
        continue
      }
      const expiry = Number(d.expiry)
      let action: KeeperEvent['action'] | null = null
      let reason = ''

      if (d.status === STATUS_PENDING_REVEAL) {
        // Lucky never revealed by the app: forfeit once the reveal window is over.
        if (d.mode === MODE_LUCKY && now > Number(d.openedAt) + LUCKY_REVEAL_WINDOW_SECS + 1) {
          action = 'settle_position'
          reason = 'lucky reveal window over (forfeit)'
        }
      } else {
        const expired = now >= expiry + config.settleDelaySecs
        if (!expired && d.mode !== MODE_MOONSHOT) continue
        if (!prices.has(feed)) prices.set(feed, await readPriceUpdate(rpc, feed))
        const price = prices.get(feed) ?? null
        const maxAge = Number(asset.maxStalenessSecs)
        const fresh = !!price && price.verified && now - price.publishTime <= maxAge
        if (expired) {
          if (fresh && price!.publishTime >= expiry) {
            action = 'settle_position'
            reason = 'expired, post-expiry price available'
          } else if (!fresh && now >= expiry + config.refundGraceSecs) {
            action = 'refund_expired'
            reason = 'oracle stale past refund grace'
          }
        } else if (fresh && price!.publishTime >= Number(d.openedAt) && moonshotLiquidated(d, price!.price)) {
          action = 'settle_position'
          reason = 'moonshot liquidated before expiry'
        }
        if (!action) {
          if (expired) log('debug', 'waiting for a post-expiry price', { position: p.address, expiry, publishTime: price?.publishTime })
          continue
        }
      }
      if (!action) continue
      this.inFlight.add(p.address)
      void this.execute(p.address, d, feed, action, reason).finally(() => this.inFlight.delete(p.address))
    }
  }

  private async execute(position: Address, data: Position, feed: Address, action: KeeperEvent['action'], reason: string) {
    try {
      const nonce = await resolveNonce(rpc, position, data.user)
      if (nonce === null) throw new Error('could not resolve position nonce')
      const args = { user: data.user, position, priceUpdate: feed, nonce }
      const ix =
        action === 'settle_position'
          ? await getSettlePositionInstructionAsync(args)
          : await getRefundExpiredInstructionAsync(args)
      const signature = await sendIxs(this.signer, [ix])
      await this.history?.ingestSignature(rpc, signature).catch(() => undefined)
      const ev: KeeperEvent = { position, action, reason, signature }
      this.events.push(ev)
      if (this.events.length > 200) this.events.shift()
      log('info', `keeper ${action}`, { ...ev, user: data.user, mode: data.mode })
      this.onEvent?.(ev)
    } catch (e) {
      // Usually NotYetExpired (clock skew) or StalePrice; retry soon.
      this.backoff.set(position, Date.now() + 10_000)
      log('warn', `keeper ${action} failed, retrying in 10s`, { position, error: String(e).slice(0, 400) })
    }
  }
}
