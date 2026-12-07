import { useEffect, useState } from 'react'
import { useAppState, conn } from '../state'
import { fetchAudit, type AuditRecord, type PorpsMarket } from '../lib/markets'
import { BUILDER, PM_AMM_PROGRAM_ID, RESOLVER_AUTHORITY, RESOLVER_ID, addrUrl, txUrl } from '../lib/config'
import { fetchResolverAudit, type ResolverAudit } from '../lib/resolver'
import { resolvedRounds, awaitingRounds } from '../lib/derive'
import { AddrLink, AssetIcon, AssetTabs, day, Foot, hms, Ico, Link, num, RoundChart, short, TF, tf, windowText, roundId } from '../ui'
import { ResolvedRow, useAssetFilter } from './Markets'
import { usePositions } from './Positions'
import { go } from '../router'

const RESOLVE_GRACE_SECS = 600
const copyBtn = (t: string) => <span style={{ cursor: 'pointer' }} title="Copy" onClick={() => navigator.clipboard.writeText(t)}><Ico n="ticket" s={13} c="#5c6066" /></span>

export function ResolvedList({ m }: { m: boolean }) {
  const { markets, now } = useAppState()
  const [asset, setAsset] = useAssetFilter()
  const pick = (x: PorpsMarket) => asset === 'all' || x.asset.symbol === asset
  const list = resolvedRounds(markets || []).filter(pick)
  const waiting = awaitingRounds(markets || [], now).filter(pick)
  return (
    <div className="col gap24" style={{ marginTop: m ? 0 : 28 }}>
      <div className="row between" style={{ alignItems: 'flex-end', gap: 16, flexWrap: 'wrap' }}>
        <div className="col gap8"><div className="kicker">Settled by Pyth · every result has a receipt</div><h1 className="disp" style={{ fontSize: m ? 34 : 48, lineHeight: 1 }}>Resolved rounds</h1></div>
        <AssetTabs on={asset} setOn={setAsset} />
      </div>
      <div className="panel" style={{ padding: m ? '4px 16px' : '6px 20px' }}>
        {waiting.length > 0 && <div className="rrow"><span className="footnote">{waiting.length} round{waiting.length > 1 ? 's' : ''} closed and settling: the keeper uses the first Pyth print at or after close, or the latest print after a 10 minute grace window, marked late.</span></div>}
        {markets === null ? <div className="rrow footnote">Reading markets…</div> : list.length ? list.map((x) => <ResolvedRow key={x.pda.toBase58()} x={x} m={m} />) : <div className="rrow footnote">No resolved rounds yet.</div>}
      </div>
      <Foot m={m} />
    </div>
  )
}

interface Signer { payer: string; programs: string[]; slot: number; blockTime: number | null }

export function Receipt({ pda, m }: { pda: string; m: boolean }) {
  const { markets, allMarkets, claim } = useAppState()
  const positions = usePositions()
  const x = (allMarkets || markets)?.find((k) => k.pda.toBase58() === pda)
  const [audit, setAudit] = useState<AuditRecord[] | null>(null)
  const [signer, setSigner] = useState<Signer | null>(null)
  const [ra, setRa] = useState<ResolverAudit | null>(null)
  useEffect(() => { if (x) fetchAudit(conn, x.pda).then(setAudit).catch(() => setAudit([])) }, [pda, !!x])
  useEffect(() => { if (x?.viaResolver && x.account.resolved) fetchResolverAudit(conn, x.pda).then(setRa).catch(() => {}) }, [pda, !!x?.viaResolver, x?.account.resolved])
  const r = audit?.find((a) => a.t === 'resolve')
  const o = audit?.find((a) => a.t === 'open')
  useEffect(() => {
    if (!r) return
    conn.getParsedTransaction(r.sig, { maxSupportedTransactionVersion: 0 }).then((tx) => {
      if (!tx) return
      setSigner({ payer: tx.transaction.message.accountKeys[0].pubkey.toBase58(), programs: tx.transaction.message.instructions.map((i) => i.programId.toBase58()), slot: tx.slot, blockTime: tx.blockTime ?? null })
    }).catch(() => {})
  }, [r?.sig])
  if (!markets) return <div className="panel footnote" style={{ padding: 24, marginTop: 24 }}>Reading the round from Solana devnet…</div>
  if (!x) return <div className="panel footnote" style={{ padding: 24, marginTop: 24 }}>Round not found.</div>
  if (!x.account.resolved) return <div className="panel footnote" style={{ padding: 24, marginTop: 24 }}>This round has not settled yet. <a className="plink" onClick={() => go(`/trade/${pda}`)}>Open it</a></div>
  const up = x.account.winningSide === 1
  const a = x.asset
  const p = (rec?: AuditRecord) => (rec ? Number(rec.px) * 10 ** rec.ex : NaN)
  const c = (rec?: AuditRecord) => (rec?.c ? Number(rec.c) * 10 ** rec.ex : NaN)
  const settle = r ? Number(r.s) : NaN
  const strike = x.strike
  const move = settle - strike
  const mine = positions.filter((q) => q.m.pda.toBase58() === pda)
  const rawTxt = (rec: AuditRecord) => `raw ${rec.px} × 10^${rec.ex}`
  const late = !!r?.stale || (r ? r.pt < r.end : false)
  const viaR = !!x.viaResolver
  const raPx = ra ? Number(ra.price) * 10 ** ra.expo : NaN
  const checks: { ok: boolean; text: string }[] = viaR && r ? [
    { ok: !!ra && ra.feedId === a.feedId && r.fid === a.feedId, text: ra ? `Audit PDA feed ID matches Porps' ${a.symbol}/USD feed` : 'Reading the porps_resolver Audit account…' },
    { ok: !!signer && signer.programs.includes(RESOLVER_ID.toBase58()), text: signer ? 'Settle tx calls porps_resolver resolve, which checks the Pyth print on chain and resolves pm-AMM as its PDA' : 'Checking the settle transaction…' },
    { ok: !!ra && ra.publishTime >= x.endTs, text: ra ? `Print published ${ra.publishTime - x.endTs}s after close, accepted by the program's settle window` : 'Checking the publish time…' },
    { ok: !!ra && (ra.outcome === 'up') === up, text: 'Audit outcome (Up wins at or above the strike) matches the on-chain result' },
  ] : r ? [
    { ok: r.feed === a.account.toBase58() && r.fid === a.feedId, text: `Feed account and feed ID match Porps' ${a.symbol}/USD config` },
    { ok: !!signer && signer.payer === BUILDER.toBase58() && signer.programs.includes(PM_AMM_PROGRAM_ID.toBase58()), text: signer ? 'Settle tx signed by the Porps keeper (the market authority) and calls pm-AMM resolve' : 'Checking the settle transaction signer…' },
    { ok: !late && r.pt - r.end <= RESOLVE_GRACE_SECS, text: late ? `Late print: no Pyth update at or after close within ${RESOLVE_GRACE_SECS / 60} minutes, so the latest print settled it` : 'Print published at or after close, inside the 10 minute settle window' },
    { ok: (Number(r.s) >= Number(r.k)) === (r.w === 'yes') && (r.w === 'yes') === up, text: 'Outcome follows the rule (Up wins at or above the strike) and matches the on-chain result' },
  ] : []
  const verified = checks.length > 0 && checks.every((k) => k.ok)
  const row = (l: string, v: React.ReactNode, sub?: React.ReactNode) => <div className="rrow2" key={l}><span className="label">{l}</span><div className="col gap4">{v}{sub ? <span className="footnote num" style={{ fontSize: 12.5, lineHeight: '17px' }}>{sub}</span> : null}</div></div>
  const mono = (t: React.ReactNode, cls = '') => <span className={`mono num ${cls}`} style={{ fontSize: 15 }}>{t}</span>
  const addr = (t: string, href: string) => <span className="row gap8 addr" style={{ wordBreak: 'normal' }}><a href={href} target="_blank" rel="noreferrer" style={{ color: 'inherit' }}>{short(t)}</a> {copyBtn(t)}</span>
  const verdict = <span className="verdict" style={{ ...(m ? { fontSize: 24 } : {}), ...(up ? {} : { background: 'var(--color-down)' }) }}><span className="vi"><Ico n={up ? 'up' : 'down'} s={m ? 16 : 20} c="#ffffff" /></span>{up ? 'Up won' : 'Down won'}</span>
  const left = (
    <div className="plate" style={{ padding: m ? 18 : 28, display: 'flex', flexDirection: 'column', gap: m ? 16 : 20 }}>
      <div className="row between" style={{ alignItems: 'flex-start', gap: 16 }}>
        <div className="col gap10">
          <div className="row gap8"><AssetIcon a={a} size={22} /><TF h={x.horizon} /><span className="pill neutral">Resolved</span>{m ? null : <span className="pill neutral num">{short(pda, 4)}</span>}</div>
          <div className="disp" style={{ fontSize: m ? 28 : 40, lineHeight: 1 }}>{a.symbol} up or down</div>
          <div className="mono dim num" style={{ fontSize: m ? 12 : 14, letterSpacing: '.04em' }}>{day(x.endTs)} · {windowText(x)} · ROUND {roundId(x)}</div>
        </div>
        {m ? null : verdict}
      </div>
      {m ? <div>{verdict}</div> : null}
      <div style={{ display: 'grid', gridTemplateColumns: m ? '1fr 1fr' : '1fr 1fr 1fr', gap: m ? 10 : 14 }}>
        <div className="panel2 pbox"><span className="label">Strike · open price</span><span className="disp num" style={{ fontSize: m ? 26 : 32, lineHeight: 1.05 }}>${num(strike, 2)}</span><span className="mono num dim" style={{ fontSize: 12.5 }}>{o ? `Pyth ${hms(o.pt)} UTC` : `${hms(x.startTs)} UTC`}</span></div>
        <div className="panel2 pbox"><span className="label">Close price</span><span className="disp num glow-gs" style={{ fontSize: m ? 26 : 32, lineHeight: 1.05 }}>{r ? `$${num(settle, 2)}` : '…'}</span><span className="mono num dim" style={{ fontSize: 12.5 }}>{r ? `Pyth ${hms(r.pt)} UTC` : ''}</span></div>
        <div className="panel2 pbox" style={{ ...(m ? { gridColumn: '1/-1' } : {}), borderColor: up ? 'var(--color-up-line)' : 'var(--color-down-line)' }}><span className="label">Move</span><span className={`disp num row gap8 ${move >= 0 ? 'green' : 'red'}`} style={{ fontSize: m ? 26 : 32, lineHeight: 1.05 }}><Ico n={move >= 0 ? 'up' : 'down'} s={18} />{r ? num(Math.abs(move), 2) : '…'}</span><span className="mono num dim" style={{ fontSize: 12.5 }}>{r ? `${move >= 0 ? '+' : '−'}${num(Math.abs(move / strike) * 100, 2)}% · close ${move >= 0 ? 'at or above' : 'below'} strike` : ''}</span></div>
      </div>
      <div>
        <RoundChart asset={a} from={x.startTs} to={x.endTs} strike={strike} height={m ? 190 : 400} id="rc" padTop={44} kicker={<>{a.symbol} / USD · {windowText(x, false)} · chart: Coinbase 1m reference · Pyth settled</>} />
        <div className="row between mono num" style={{ fontSize: 12, letterSpacing: '.06em', marginTop: 8 }}><span className="row gap6"><span className="dot yellow" />OPEN {hms(x.startTs)}</span><span className="row gap6">CLOSE {hms(x.endTs)}<span className="dot yellow" /></span></div>
      </div>
      <div className="panel2 row gap12" style={{ padding: '14px 16px', borderRadius: 16, alignItems: 'flex-start' }}><Ico n="info" s={18} c="#5c6066" /><div className="footnote" style={{ fontSize: 14, lineHeight: '20px' }}><span style={{ color: 'var(--color-lcd-text)' }}>How it was decided.</span> Up wins when the close price is at or above the strike. {r ? <>Here ${num(settle, a.dp)} is {settle >= strike ? 'at or above' : 'below'} ${r.k}, so every {up ? 'Up' : 'Down'} share pays 1.00 USDC and {up ? 'Down' : 'Up'} pays 0.</> : null}</div></div>
      {mine.map((q) => (
        <div key={q.side} className="row between" style={{ padding: '16px 18px', borderRadius: 16, background: q.kind === 'lost' ? 'var(--color-down-tint)' : 'var(--color-up-tint)', border: `1.5px solid ${q.kind === 'lost' ? 'var(--color-down-line)' : 'var(--color-up-line)'}`, gap: 14, ...(m ? { flexDirection: 'column', alignItems: 'stretch' } : {}) }}>
          <div className="row gap12"><span className={`avatar ${q.side}`} style={{ width: 42, height: 42 }}><Ico n={q.side} s={15} c="#312f27" /></span><div className="col gap4"><span className="mono" style={{ fontSize: 15 }}>You called {q.side === 'up' ? 'Up' : 'Down'} · {num(q.cost, 2)} USDC</span><span className="footnote num" style={{ fontSize: 13 }}>{num(q.bought, 2)} shares · {q.kind === 'lost' ? 'payout 0.00' : `payout ${num(q.kind === 'claimed' ? q.paid : q.shares, 2)} USDC`}</span></div></div>
          {q.kind === 'won' ? <div className="cbtn" style={{ cursor: 'pointer', ...(m ? {} : { width: 190 }) }} onClick={() => q.holding && claim([q.holding])}><Ico n="check" s={14} /> Claim {num(q.shares, 2)}</div> : q.kind === 'claimed' ? <div className="cdone" style={m ? undefined : { width: 190 }}><Ico n="check" s={14} /> Claimed</div> : <div className="cdone" style={{ color: 'var(--color-lcd-dim)', ...(m ? {} : { width: 190 }) }}>Nothing to claim</div>}
        </div>
      ))}
    </div>
  )
  const receipt = (
    <div className="receipt" style={m ? { padding: '20px 18px' } : undefined}>
      <div className="row between" style={{ alignItems: 'flex-start', gap: 12 }}>
        <div className="col gap6"><span className="row gap8 kicker" style={{ color: 'var(--color-lcd-green)' }}><Ico n="oracle" s={14} /> Pyth price audit</span><div className="disp" style={{ fontSize: m ? 24 : 28, lineHeight: 1 }}>Settlement receipt</div></div>
        {audit === null ? <span className="pill neutral">Loading</span> : verified ? <span className="pill win" style={{ marginTop: 2 }}><Ico n="check" s={10} /> Verified</span> : late && r ? <span className="pill band">Late print</span> : <span className="pill neutral">{r ? 'Checking' : 'No record'}</span>}
      </div>
      <div className="footnote num" style={{ fontSize: 12.5, margin: '8px 0 14px' }}>Round {short(pda, 4)}{signer?.blockTime ? ` · resolved ${day(signer.blockTime)} ${hms(signer.blockTime)} UTC` : ''} · rebuilt from the audit memo in the settle transaction</div>
      {audit !== null && !r && <div className="footnote">No Porps audit memo found for this round.</div>}
      {r && <>
        {row('Outcome', <span className={`row gap8 mono ${up ? 'green' : 'red'}`} style={{ fontSize: 15 }}><Ico n={up ? 'up' : 'down'} s={12} /> {up ? 'UP · close at or above strike' : 'DOWN · close below strike'}</span>)}
        {o ? row('Strike (open)', mono(<>${num(p(o), Math.max(a.dp, 4))} {Number.isFinite(c(o)) ? <span className="dim">± {num(c(o), Math.max(a.dp, 4))}</span> : null}</>), <>Published {hms(o.pt)} UTC · {rawTxt(o)} · strike ${o.k} · <a className="plink nu" href={txUrl(o.sig)} target="_blank" rel="noreferrer" style={{ fontSize: 11 }}>open tx</a></>)
          : row('Strike (open)', mono(`$${x.strikeText}`), 'From the market name the keeper wrote at open')}
        {row('Close price', mono(<>${num(p(r), Math.max(a.dp, 4))} {Number.isFinite(c(r)) ? <span className="dim">± {num(c(r), Math.max(a.dp, 4))}</span> : null}</>), `Published ${hms(r.pt)} UTC · ${rawTxt(r)} · settle $${r.s}`)}
        {row('Feed', mono(`${a.symbol}/USD`), `Crypto.${a.symbol}/USD · Pyth Network sponsored push feed`)}
        {row('Feed ID', <span className="addr" style={{ fontSize: 13 }}>0x{r.fid}</span>)}
        {Number.isFinite(c(r)) ? row('Confidence', mono(`± $${num(c(r), Math.max(a.dp, 4))}`), `${num((c(r) / p(r)) * 100, 3)}% of price, as published by Pyth`) : null}
        {row('Publish time', mono(`${hms(r.pt)} UTC`), r.pt >= r.end ? `${r.pt - r.end}s after the ${hms(r.end)} close, inside the settle window` : `Before the ${hms(r.end)} close: late fallback after the 10 minute grace window`)}
        {row('Round account', addr(pda, addrUrl(pda)), viaR ? `pm-AMM market, authority = porps_resolver PDA ${short(RESOLVER_AUTHORITY.toBase58(), 4)}` : 'pm-AMM market, authority = Porps keeper')}
        {viaR && ra ? row('Audit account', addr(ra.account, addrUrl(ra.account)), <>porps_resolver Audit PDA · price {num(raPx, Math.max(a.dp, 4))} · slot {ra.resolvedSlot.toLocaleString('en-US')} · resolver {short(ra.resolver, 4)}</>) : null}
        {row('Audit record', <span className="row gap8 addr" style={{ wordBreak: 'normal' }}>SPL Memo in the settle tx</span>, signer ? `Same transaction as the resolve · slot ${signer.slot.toLocaleString('en-US')}` : 'Same transaction as the resolve')}
        {row('Price account', addr(r.feed, addrUrl(r.feed)), `Pyth ${a.symbol}/USD push feed on devnet`)}
        {row('Settlement tx', <span className="row gap8 addr" style={{ wordBreak: 'normal' }}>{short(r.sig, 6)} <Link href={txUrl(r.sig)} small>View on Explorer</Link></span>, signer && viaR ? `Sent by ${short(signer.payer, 4)} · resolve is permissionless` : `Signed by the keeper ${short(BUILDER.toBase58(), 4)}`)}
        <div className="col gap10" style={{ padding: '14px 0 6px', borderTop: '1px dashed var(--color-lcd-line)' }}>
          <span className="label" style={{ color: 'var(--color-lcd-text)' }}>Checks this page ran on chain data</span>
          {checks.map((k) => <div className="check" key={k.text}><span className="ok" style={k.ok ? undefined : { background: 'var(--color-lcd-yellow)' }}><Ico n={k.ok ? 'check' : 'info'} s={12} c="#312f27" /></span><span>{k.text}</span></div>)}
        </div>
      </>}
      <div className="col gap12" style={{ paddingTop: 16, borderTop: '1px dashed var(--color-lcd-line)', marginTop: 10 }}>
        <div className="row between" style={{ gap: 14, ...(m ? { flexDirection: 'column', alignItems: 'stretch', gap: 12 } : {}) }}>
          <a className="btn ghost" style={{ padding: '12px 20px', fontSize: 13, color: 'var(--color-lcd-green)' }} href={`https://www.pyth.network/price-feeds/crypto-${a.symbol.toLowerCase()}-usd`} target="_blank" rel="noreferrer">View on Pyth <Ico n="ext" s={12} /></a>
          {r ? <Link href={txUrl(r.sig)} small>Solana Explorer</Link> : <AddrLink a={pda}>Solana Explorer</AddrLink>}
        </div>
        <span className="footnote num" style={{ fontSize: 12, textAlign: 'center' }}>{viaR ? 'Trust model: the porps_resolver program checks the Pyth print on chain (feed, verification, confidence, publish window) and is the only key that can resolve this market. Anyone can call it. Cluster: devnet.' : 'Trust model: the Porps keeper wallet resolves from Pyth and writes this record in the same transaction. Cluster: devnet.'}</span>
      </div>
    </div>
  )
  const crumb = <div className="row gap12" style={{ margin: m ? 0 : '22px 0 16px' }}><span className="xbtn" style={{ width: 36, height: 36, cursor: 'pointer' }} onClick={() => go('/resolved')}><Ico n="back" s={15} /></span><span className="mono dim" style={{ fontSize: 13, letterSpacing: '.06em', cursor: 'pointer' }} onClick={() => go('/resolved')}>RESOLVED</span><span className="dim">/</span><span className="mono" style={{ fontSize: 13, letterSpacing: '.06em' }}>{a.symbol} UP OR DOWN · {tf(x.horizon)}</span></div>
  return m ? <div className="col gap16">{crumb}{left}{receipt}<Foot m /></div> : <>{crumb}<div className="rgrid">{left}{receipt}</div><Foot m={false} /></>
}
