/**
 * Drop-in for `useMobileWallet()` in bet code: while a session is active, `account` is the
 * session key (positions, PDAs, balance and history follow it); otherwise it is the MWA wallet.
 * `mainAccount` is always the MWA wallet.
 */
import { getAddressEncoder, type Address } from '@solana/kit'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useMemo } from 'react'
import { useSession } from './session-store'

function toBase64(bytes: Uint8Array) {
  let bin = ''
  bytes.forEach((b) => (bin += String.fromCharCode(b)))
  return globalThis.btoa(bin)
}

export function usePlayerWallet() {
  const mw = useMobileWallet()
  const mwAccount = mw.account
  const session = useSession()
  const active = session.status === 'active' ? session.record : null
  const account = useMemo(() => {
    if (!active) return mwAccount
    return {
      ...(mwAccount ?? {}),
      address: active.address,
      addressBase64: toBase64(new Uint8Array(getAddressEncoder().encode(active.address))),
      label: 'SESSION',
    } as NonNullable<typeof mwAccount>
  }, [active, mwAccount])
  return { ...mw, account, mainAccount: mw.account, session: active }
}

/** Every address whose rounds count as "mine": session key, main wallet, earlier session keys. */
export function usePlayerAddresses(): Address[] {
  const mw = useMobileWallet()
  const s = useSession()
  return useMemo(() => {
    const out: Address[] = []
    const add = (a?: Address | null) => {
      if (a && !out.includes(a)) out.push(a)
    }
    add(s.record?.address)
    add(mw.account?.address)
    s.past.forEach(add)
    return out
  }, [mw.account?.address, s.record?.address, s.past])
}
