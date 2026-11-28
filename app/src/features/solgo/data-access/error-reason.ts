import { formatError } from '../../../utils/format-error'

export type FailKind = 'rejected' | 'funds' | 'moved' | 'paused' | 'limit' | 'rate' | 'network' | 'other'

/** Map a send/open error to the short human reason used by the Tx-failed sheet (spec §25 S4). */
export function errorReason(e: unknown): { kind: FailKind; title: string; detail: string; raw: string } {
  const raw = formatError(e)
  const m = raw.toLowerCase()
  if (/daily loss limit/i.test(m))
    return {
      kind: 'limit',
      title: 'Daily limit reached',
      detail: 'Games unlock at 00:00 Accra. Arcade stays open.',
      raw,
    }
  if (/wallet request is already open/.test(m))
    return {
      kind: 'other',
      title: 'Wallet request already open',
      detail: 'Finish or close it in your wallet, then tap again.',
      raw,
    }
  if (/cancellationexception|wallet closed|session already closed|cancelled by user/.test(m))
    return {
      kind: 'rejected',
      title: 'You closed the wallet request',
      detail: 'Nothing was signed. Tap again to retry.',
      raw,
    }
  if (/timed out waiting for the wallet/.test(m))
    return {
      kind: 'other',
      title: 'The wallet did not answer',
      detail: 'Open your wallet, unlock it, then tap again.',
      raw,
    }
  if (/cancel|declin|reject|user denied|authoriz/.test(m))
    return { kind: 'rejected', title: 'You cancelled in the wallet', detail: 'Nothing was signed.', raw }
  if (/insufficient|lamports|0x1\b|debit an account|not enough/.test(m))
    return {
      kind: 'funds',
      title: 'Not enough devnet SOL',
      detail: 'Your stake plus a little refundable rent must be in the wallet.',
      raw,
    }
  if (/badbounds|bad price bounds|stale|price too|feed/.test(m))
    return { kind: 'moved', title: 'The price moved', detail: 'Try again at the live price.', raw }
  if (/paused/.test(m))
    return { kind: 'paused', title: 'New calls are paused', detail: 'Open calls still settle normally.', raw }
  if (/rate limit/.test(m))
    return { kind: 'rate', title: 'Slow down a tick', detail: 'Too many calls this minute. Try again shortly.', raw }
  if (/network|fetch|timeout|failed to fetch/.test(m))
    return { kind: 'network', title: 'No connection', detail: 'Check your data and try again.', raw }
  return { kind: 'other', title: "Call didn't go through", detail: 'No PLAY was taken.', raw }
}
