import { useAppState } from '../state'
import { K } from '../design/kit'
import { ASSETS } from '../lib/assets'
import { liveRounds, resolvedRounds } from '../lib/derive'
import { marketState, quoteSwap } from '../lib/pm-amm-helpers'
import type { PorpsMarket } from '../lib/markets'
import { AssetIcon, clock, Foot, Html, Ico, Lead, num, OddsRow, RoundChart, Sec, short, TF, tf, windowText } from '../ui'
import { go } from '../router'
import { PriceTicker } from './Markets'

const STAKE = 25

/** The device render with a live Porps round on its screen (590x1246 base art, scaled). */
function Device({ w, x, rot = 0 }: { w: number; x?: PorpsMarket; rot?: number }) {
  const { prints, now } = useAppState()
  const s = w / 590, h = Math.round(1246 * s)
  const a = x?.asset || ASSETS[0]
  const print = prints[a.symbol]
  const st = x ? marketState(x.account, now) : null
  let shares = 0
  try { if (x && x.endTs - now > 60) shares = quoteSwap(x.account, 'usdcToYes', STAKE * 1e6, now).out / 1e6 } catch { /* closed */ }
  const lead = x && print ? print.usd >= x.strike : true
  return (
    <div className="device" style={{ width: w, height: h, transform: `rotate(${rot}deg)` }}><div className="dev-in" style={{ transform: `scale(${s})` }}>
      <img src="/device-porps.jpg" width={590} height={1246} alt="" />
      <div className="lcd">
        <div className="row between" style={{ padding: '2px 4px 0' }}><span className="row gap8 mono dim" style={{ fontSize: 13, letterSpacing: '.08em' }}><span className="dot" />SOLANA DEVNET</span><span className="chip yellow" style={{ fontSize: 11, padding: '3px 10px' }}>mUSDC</span></div>
        <div className="row between" style={{ marginTop: 12 }}><span className="disp" style={{ fontSize: 36, lineHeight: 1 }}>UP / DOWN</span>
          <span className="seg" style={{ padding: 3 }}>{['1h', '15m'].map((k) => <span key={k} className={x?.horizon === k ? 'on' : ''} style={{ height: 34, minWidth: 58, padding: '0 12px', fontSize: 12 }}>{k.toUpperCase()}</span>)}</span></div>
        <div style={{ marginTop: 14, position: 'relative' }}>
          {x ? <RoundChart asset={a} from={x.startTs} to={x.endTs} strike={x.strike} print={print} height={436} id="dv" padTop={110} labelSide="left" /> : <div className="chart" style={{ height: 436 }} />}
          <div style={{ position: 'absolute', left: 16, top: 12, zIndex: 2 }}><div className="mono dim" style={{ fontSize: 12, letterSpacing: '.08em' }}>{a.symbol}/USD · PYTH</div><div className="disp num glow-gs" style={{ fontSize: print && print.usd >= 1000 ? 40 : 52, lineHeight: 1.05 }}>{print ? `$${num(print.usd, 2)}` : '…'}</div></div>
          <div style={{ position: 'absolute', right: 14, top: 16, zIndex: 2 }}><span className={`ribbon ${lead ? 'matcha' : 'red'}`} style={{ fontSize: 13, padding: '4px 12px' }}><Ico n={lead ? 'up' : 'down'} s={11} /> {lead ? 'UP LEADS' : 'DOWN LEADS'}</span></div>
        </div>
        <div className="payout"><div><div className="mono dim" style={{ fontSize: 12, letterSpacing: '.1em' }}>STAKE · {STAKE} mUSDC</div><div className="disp num" style={{ fontSize: 36, lineHeight: 1.1 }}>{st ? st.price.toFixed(2) : '0.50'}<span className="mono dim" style={{ fontSize: 14 }}> / share</span></div></div><div style={{ textAlign: 'right' }}><div className="mono dim" style={{ fontSize: 12, letterSpacing: '.1em' }}>PAYS IF UP</div><div className="disp num green glow-g" style={{ fontSize: 36, lineHeight: 1.1 }}>{shares ? num(shares, 2) : '—'}</div></div></div>
        <div className="mono dim" style={{ textAlign: 'center', fontSize: 12, letterSpacing: '.08em', marginTop: 12 }}>PYTH PRICE DECIDES · MOCK USDC · DEVNET ONLY</div>
      </div>
      <div className="lcd2"><div style={{ fontSize: 18, lineHeight: '24px', fontWeight: 600 }}>Press ▲ or ▼ to call {a.symbol} in {x ? tf(x.horizon) : '1H'}.</div><div className="row gap12" style={{ marginTop: 34 }}><span className="chip" style={{ borderColor: 'rgba(61,255,154,.6)', color: '#3dff9a', fontSize: 12, borderRadius: 8 }}>LIVE</span><span className="mono dim" style={{ fontSize: 12, lineHeight: '16px', letterSpacing: '.04em' }}>STAKE {STAKE} mUSDC = {shares ? num(shares, 2) : '—'} SHARES<br />DEVNET · NO CASH VALUE</span></div></div>
      <div className="redkey" style={{ cursor: 'pointer' }} onClick={() => go(x ? `/trade/${x.pda.toBase58()}?side=up` : '/markets')}>TRADE</div>
    </div></div>
  )
}

export function Landing({ m }: { m: boolean }) {
  const { markets, now, prints, stats, kp, balances } = useAppState()
  const live = liveRounds(markets || [], now)
  const first = live.find((x) => x.asset.symbol === 'SOL') || live[0]
  const last = resolvedRounds(markets || [])[0]
  const cta = (t: string) => <span className="btn" style={{ cursor: 'pointer', ...(m ? { width: '100%' } : {}) }} onClick={() => go('/markets')}>{t} <Ico n="ext" s={12} c="#fff" /></span>
  const sp = first ? prints[first.asset.symbol] : prints.SOL
  const hero = (
    <div className="plate hero">
      <Html h={K.synth('100%', m ? 150 : 240, { id: 'hg', opacity: 0.22 })} />
      <div className={`col ${m ? '' : 'gap20'}`} style={{ position: 'relative', ...(m ? { alignItems: 'stretch', width: '100%', gap: 16 } : {}) }}>
        <span className="chip yellow">Mock USDC · Solana devnet</span>
        <div className="disp h1">Call crypto<br /><span className="green glow-g">up or down.</span></div>
        <div className="dim" style={{ maxWidth: 520, fontSize: m ? 16 : 18, lineHeight: m ? '24px' : '27px' }}>Rolling 1 hour and 15 minute rounds on {ASSETS.map((a) => a.symbol).join(', ')}. Press <Ico n="up" s={13} c="#3dff9a" /> Up or <Ico n="down" s={13} c="#ff4d4d" /> Down, see your payout first, and a live Pyth price settles the round. No install, no wallet setup.</div>
        <div className={m ? 'col gap10' : 'row gap12'} style={{ marginTop: m ? 0 : 6 }}>{cta('Open markets')}<a className="btn ghost" style={m ? { width: '100%' } : undefined} href="#how">How it works</a></div>
        <div className={m ? 'col gap10' : 'row gap12'} style={{ marginTop: m ? 4 : 14 }}>
          <div className="plate" style={{ background: 'var(--color-lcd)', borderRadius: 18, padding: '14px 18px', borderWidth: 1.5, ...(m ? { width: '100%' } : { minWidth: 292 }) }}>
            <div className="row gap8"><span className="dot" /><span className="kicker" style={{ fontSize: 11 }}>{first?.asset.symbol || 'SOL'} / USD · Pyth · live</span></div>
            <div className="row between" style={{ alignItems: 'flex-end', marginTop: 2 }}><span className="disp num glow-gs" style={{ fontSize: 36, lineHeight: 1.1 }}>{sp ? `$${num(sp.usd, 2)}` : '…'}</span>{first && <span style={{ marginBottom: 6 }}><Lead m={first} print={sp} /></span>}</div>
          </div>
          {first && <div className="plate" style={{ background: 'var(--color-lcd)', borderRadius: 18, padding: '14px 18px', borderWidth: 1.5, ...(m ? { width: '100%' } : { flex: 1 }) }}>
            <div className="row between" style={{ marginBottom: 10 }}><span className="row gap8"><TF h={first.horizon} /><span className="kicker" style={{ fontSize: 11 }}>Live round · closes in <span className="num" style={{ color: 'var(--color-lcd-text)' }}>{clock(first.endTs - now)}</span></span></span></div>
            <OddsRow up={marketState(first.account, now).price} />
          </div>}
        </div>
      </div>
      <div style={{ position: 'relative', display: 'flex', justifyContent: 'center', ...(m ? { marginTop: 36, paddingBottom: 6 } : {}) }}><Device w={m ? 280 : 340} x={first} rot={4} /></div>
    </div>
  )
  const ticker = ['▲ Up or ▼ Down', '15M and 1H rounds', 'Burner wallet · no install', 'Pyth settles', 'Mock USDC · no cash value', 'Devnet only']
  const cols = ['var(--color-lcd-green)', 'var(--color-lcd-sky)', 'var(--color-lcd-yellow)', 'var(--color-lcd-pink)', 'var(--color-lcd-yellow)', 'var(--color-lcd-green)']
  const ru = last?.account.winningSide === 1
  const steps = (
    <div className="col gap20" id="how">
      <Sec kicker="How it works" title="Three steps. One price." />
      <div className="steps">
        <div className="panel step">
          <div className="stepno" style={{ background: 'var(--color-lcd-yellow)' }}>1</div>
          <div className="col gap6"><div className="mono" style={{ fontSize: 20 }}>Pick a round</div><div className="dim" style={{ fontSize: 16, lineHeight: '23px' }}>Choose a 1 hour or 15 minute round on SOL, BTC or ETH. The strike is the Pyth price when the round opens.</div></div>
          <div className="mini col gap10">{live.slice(0, 3).map((x) => <div className="row between" key={x.pda.toBase58()}><span className="row gap8"><AssetIcon a={x.asset} size={18} /><TF h={x.horizon} /><span className="mono num" style={{ fontSize: 13 }}>{windowText(x, false)}</span></span><span className="mono num dim" style={{ fontSize: 13 }}>{clock(x.endTs - now)}</span></div>)}{!live.length && <span className="footnote">Next rounds open on the hour.</span>}</div>
        </div>
        <div className="panel step">
          <div className="stepno" style={{ background: 'var(--color-lcd-green)' }}>2</div>
          <div className="col gap6"><div className="mono" style={{ fontSize: 20 }}>Make the call</div><div className="dim" style={{ fontSize: 16, lineHeight: '23px' }}>Press Up or Down, set an amount, and see shares, price, fee and payout before you confirm.</div></div>
          {first && <div className="mini col gap10">
            <div className="row gap10"><div className="key up fill f1" style={{ height: 44 }}><span className="row gap8"><Ico n="up" s={13} /> Up</span><span className="px num">{marketState(first.account, now).price.toFixed(2)}</span></div><div className="key down f1" style={{ height: 44 }}><span className="row gap8"><Ico n="down" s={13} /> Down</span><span className="px num">{(1 - marketState(first.account, now).price).toFixed(2)}</span></div></div>
            <div className="row between"><span className="label">{STAKE} mUSDC on Up pays</span><span className="mono num green">{(() => { try { return num(quoteSwap(first.account, 'usdcToYes', STAKE * 1e6, now).out / 1e6, 2) } catch { return '—' } })()} <small className="dim">mUSDC</small></span></div>
          </div>}
        </div>
        <div className="panel step">
          <div className="stepno" style={{ background: 'var(--color-lcd-pink)' }}>3</div>
          <div className="col gap6"><div className="mono" style={{ fontSize: 20 }}>Pyth settles it</div><div className="dim" style={{ fontSize: 16, lineHeight: '23px' }}>The first Pyth print at or after close decides. Up wins at or above the strike. Winners claim from their positions page.</div></div>
          {last && <div className="mini col gap8" style={{ cursor: 'pointer' }} onClick={() => go(`/r/${last.pda.toBase58()}`)}>
            <div className="row between"><span className="label">Last round</span><span className="mono num">{last.asset.symbol} {tf(last.horizon)} · {windowText(last, false)}</span></div>
            <div className="row between"><span className="label">Strike</span><span className="mono num">${num(last.strike, 2)}</span></div>
            <div className="row between"><span className="label">Result</span><span className={`pill ${ru ? 'win' : 'lose'}`}><Ico n={ru ? 'up' : 'down'} s={9} /> {ru ? 'Up' : 'Down'} won</span></div>
          </div>}
        </div>
      </div>
    </div>
  )
  const feats = (
    <div className="feats">
      <div className="panel feat" style={{ borderColor: 'var(--color-up-line)' }}>
        <div className="row between"><span className="chip panel2" style={{ color: 'var(--color-lcd-green)' }}><Ico n="wallet" s={14} /> No install</span></div>
        <div className="disp" style={{ fontSize: m ? 26 : 32, lineHeight: 1 }}>Trade with a burner wallet</div>
        <div className="dim" style={{ fontSize: 16, lineHeight: '23px' }}>Open the site and a throwaway wallet is made in your browser. No extension, no seed phrase to set up, no signup.</div>
        <div className="mini col" style={{ gap: 0, marginTop: 4 }}>
          <div className="kv"><span className="dim">Wallet</span><span className="mono num">Burner · {kp ? short(kp.publicKey.toBase58(), 4) : '…'}</span></div>
          <div className="kv"><span className="dim">Network</span><span className="mono row gap8"><span className="dot" />Solana devnet</span></div>
          <div className="kv"><span className="dim">Balance</span><span className="mono num">{balances ? num(balances.usdc, 2) : '…'} <small className="dim">mUSDC</small></span></div>
          <div className="kv"><span className="dim">Starter funds</span><span className="mono num">1,000.00 <small className="dim">mUSDC from the faucet</small></span></div>
        </div>
        <div className="footnote" style={{ fontSize: 13, lineHeight: '18px' }}>Burner wallets are for testing and live in this browser. Never send real funds to one.</div>
      </div>
      <div className="panel feat">
        <span className="chip panel2" style={{ color: 'var(--color-lcd-yellow)' }}>$ Devnet and mUSDC</span>
        <div className="disp" style={{ fontSize: m ? 26 : 28, lineHeight: 1 }}>Play money on devnet</div>
        <div className="dim" style={{ fontSize: 16, lineHeight: '23px' }}>Every amount is mock USDC (mUSDC) on Solana devnet. It has no cash value and cannot be bought or cashed out.</div>
        <div className="col" style={{ gap: 0, marginTop: 'auto' }}><div className="kv"><span className="dim">Network</span><span className="mono">Devnet</span></div><div className="kv"><span className="dim">Currency</span><span className="mono">mUSDC</span></div><div className="kv"><span className="dim">Cash value</span><span className="mono">None</span></div></div>
      </div>
      <div className="panel feat">
        <span className="chip panel2" style={{ color: 'var(--color-lcd-pink)' }}><Ico n="oracle" s={14} /> Pyth settlement</span>
        <div className="disp" style={{ fontSize: m ? 26 : 28, lineHeight: 1 }}>Every result has a receipt</div>
        <div className="dim" style={{ fontSize: 16, lineHeight: '23px' }}>Each resolved round shows both Pyth prices, publish times, the feed ID, confidence and the settle transaction with its audit memo.</div>
        <div className="mini col" style={{ gap: 0 }}><PriceTicker compact /></div>
        {last && <div><a className="plink" style={{ cursor: 'pointer' }} onClick={() => go(`/r/${last.pda.toBase58()}`)}>See the latest receipt <Ico n="ext" s={12} /></a></div>}
      </div>
    </div>
  )
  const liveSec = (
    <div className="col gap20">
      <div className="row between" style={{ alignItems: 'flex-end', gap: 12 }}><Sec kicker="Live on devnet" title="Open now" />{m ? null : <a className="plink" style={{ cursor: 'pointer' }} onClick={() => go('/markets')}>All markets <Ico n="ext" s={12} /></a>}</div>
      <div style={{ display: 'grid', gridTemplateColumns: m ? '1fr' : '1fr 1fr', gap: 16 }}>{live.slice(0, 4).map((x) => (
        <div className="panel" key={x.pda.toBase58()} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14, cursor: 'pointer' }} onClick={() => go(`/trade/${x.pda.toBase58()}`)}>
          <div className="row between"><span className="row gap8"><AssetIcon a={x.asset} size={22} /><TF h={x.horizon} /><span className="mono num dim" style={{ fontSize: 13 }}>{windowText(x, !m)}</span></span><Lead m={x} print={prints[x.asset.symbol]} /></div>
          <div className="row between"><div className="col gap4"><span className="label">Strike</span><span className="disp num" style={{ fontSize: 24, lineHeight: 1 }}>${num(x.strike, 2)}</span></div><div className="col gap4" style={{ alignItems: 'center' }}><span className="label">Closes in</span><span className="disp num" style={{ fontSize: 24, lineHeight: 1 }}>{clock(x.endTs - now)}</span></div><div className="col gap4" style={{ alignItems: 'flex-end' }}><span className="label">Volume · <span className="nu">mUSDC</span></span><span className="disp num" style={{ fontSize: 24, lineHeight: 1 }}>{num(stats?.byMarket?.[x.pda.toBase58()]?.volume ?? 0, 2)}</span></div></div>
          <OddsRow up={marketState(x.account, now).price} />
        </div>))}
        {!live.length && <div className="panel footnote" style={{ padding: 20 }}>{markets ? 'The next rounds open on the hour.' : 'Reading markets…'}</div>}
      </div>
    </div>
  )
  const safe = (
    <div className="panel" style={{ padding: m ? 22 : 32, borderRadius: 'var(--radius-lg)', display: 'flex', ...(m ? { flexDirection: 'column', gap: 18 } : { alignItems: 'center', gap: 40 }) }}>
      <div className="f1"><div className="disp" style={{ fontSize: m ? 28 : 40, lineHeight: 1 }}>Play money. Devnet only.</div><div className="dim" style={{ fontSize: 16, lineHeight: '24px', marginTop: 12 }}>Porps runs on Solana devnet with mock USDC. Nothing here can be bought, sold or cashed out, and no round promises a return. Check the Pyth receipt on any result.</div></div>
      <div className="row gap8" style={{ flexWrap: 'wrap', ...(m ? {} : { width: 380 }) }}>{['No cash value', 'Devnet only', 'Mock USDC', 'Burner wallets', 'Pyth settled', 'Not financial advice'].map((t) => <span key={t} className="chip panel2">{t}</span>)}</div>
    </div>
  )
  const final = (
    <div className="cta-final">
      <div className="disp glow-y yellow" style={{ fontSize: m ? 36 : 60, lineHeight: 1.02 }}>Open the markets</div>
      <div className="dim" style={{ maxWidth: 600, margin: '14px auto 0', fontSize: 16, lineHeight: '24px' }}>Pick Up or Down on SOL, BTC or ETH in your browser. It takes a few clicks, with nothing to install.</div>
      <div className={m ? 'col gap10' : 'row gap12'} style={{ marginTop: 24, justifyContent: 'center' }}>{cta('Open markets')}<a className="btn ghost" style={m ? { width: '100%' } : undefined} onClick={() => go('/stats')}>See live stats</a></div>
    </div>
  )
  return (
    <div className="col" style={{ gap: m ? 20 : 48 }}>
      {hero}
      <div className="ticker">{ticker.map((t, i) => <span key={t} className="sticker" style={{ color: cols[i], ...(m ? { fontSize: 11 } : {}) }}>{t}</span>)}</div>
      {steps}{feats}{liveSec}{safe}{final}<Foot m={m} />
    </div>
  )
}
